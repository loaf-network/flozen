use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::{
    collections::{HashMap, VecDeque},
    path::PathBuf,
    process::Stdio,
    sync::Mutex,
    time::Duration,
};
use tauri::{async_runtime, path::BaseDirectory, App, AppHandle, Manager, State};
use tokio::{
    io::{AsyncBufReadExt, AsyncWriteExt, BufReader},
    process::{Child, ChildStdin, ChildStdout, Command},
    sync::{mpsc, oneshot},
    time::{self, Instant},
};

const IDLE_TIMEOUT: Duration = Duration::from_secs(60);
const REQUEST_TIMEOUT: Duration = Duration::from_secs(30);
const MAX_IN_FLIGHT: usize = 8;
const MAX_REQUEST_BYTES: usize = 256 * 1024;
const MAX_REPLY_BYTES: usize = 16 * 1024 * 1024;

#[derive(Clone, Copy, Debug, Serialize)]
#[serde(rename_all = "snake_case")]
pub(super) enum RequestError {
    Unavailable, // 未提交给 API，调用方可对公开读取降级
    Interrupted, // 可能已经提交，不允许重放写操作
    Failed,
    Busy,
}

#[derive(Clone, Debug)]
struct CallError {
    code: RequestError,
    detail: Option<String>,
}

impl CallError {
    fn new(code: RequestError) -> Self {
        Self { code, detail: None }
    }

    fn message(&self) -> String {
        self.detail.clone().unwrap_or_else(|| {
            match self.code {
                RequestError::Unavailable => "unavailable",
                RequestError::Interrupted => "interrupted",
                RequestError::Failed => "failed",
                RequestError::Busy => "busy",
            }
            .to_string()
        })
    }
}

#[derive(Deserialize, Serialize)]
pub(super) struct Response {
    status: u16,
    body: Value,
    #[serde(rename = "cookie", skip_serializing_if = "Option::is_none")]
    cookie_jar: Option<Value>,
}

#[derive(Deserialize)]
struct HostReply {
    id: u64,
    #[serde(default)]
    ok: bool,
    #[serde(default)]
    result: Value,
    #[serde(default)]
    code: Option<String>,
    #[serde(default)]
    error: Option<String>,
}

type ReplySender = oneshot::Sender<Result<Value, CallError>>;

struct Job {
    method: String,
    plugin_id: Option<String>,
    action: Option<String>,
    params: Option<Value>,
    deadline: Instant,
    reply: ReplySender,
}

struct Service {
    jobs: mpsc::Sender<Job>,
    shutdown: Mutex<Option<(oneshot::Sender<()>, async_runtime::JoinHandle<()>)>>,
}

pub(super) struct PluginRuntime(Option<Service>);

struct PluginPaths {
    node: PathBuf,
    script: PathBuf,
    temp: PathBuf,
    user: PathBuf,
    state: PathBuf,
}

impl PluginPaths {
    fn resolve(app: &App) -> Option<Self> {
        let exe = tauri::utils::platform::current_exe().ok()?;
        let node = exe.parent()?.join(if cfg!(windows) {
            "plugin-runtime.exe"
        } else {
            "plugin-runtime"
        });
        let script = app
            .path()
            .resolve("plugin-host/plugin-host.cjs", BaseDirectory::Resource);
        #[cfg(dev)]
        let script = script.ok().filter(|path| path.is_file()).or_else(|| {
            Some(
                PathBuf::from(env!("CARGO_MANIFEST_DIR"))
                    .join("plugin-host-runtime/plugin-host.cjs"),
            )
        })?;
        #[cfg(not(dev))]
        let script = script.ok()?;

        let user = app.path().app_data_dir().ok()?.join("plugins");
        let state = app.path().app_config_dir().ok()?.join("plugins.json");
        let temp = app.path().app_cache_dir().ok()?.join("plugin-host");
        Some(Self {
            node,
            script,
            temp,
            user,
            state,
        })
    }

    fn spawn(&self) -> Option<Session> {
        if !self.node.is_file() || !self.script.is_file() {
            return None;
        }
        std::fs::create_dir_all(&self.temp).ok()?;
        std::fs::create_dir_all(&self.user).ok()?;
        let mut command = Command::new(&self.node);
        #[cfg(windows)]
        command
            .creation_flags(super::CREATE_NO_WINDOW)
            // Tauri 的资源路径可能带有 \\?\ 前缀；Node 对此类路径执行
            // realpathSync 会失败。安装包中的脚本和依赖无需解析符号链接。
            .args(["--preserve-symlinks", "--preserve-symlinks-main"]);
        let mut child = command
            .arg(&self.script)
            .current_dir(&self.temp)
            .env("TMPDIR", &self.temp)
            .env("TMP", &self.temp)
            .env("TEMP", &self.temp)
            .env("FLOZEN_PLUGIN_USER_DIR", &self.user)
            .env("FLOZEN_PLUGIN_STATE_FILE", &self.state)
            .env_remove("NODE_OPTIONS")
            .env_remove("NODE_PATH")
            .env_remove("NODE_TLS_REJECT_UNAUTHORIZED")
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .stderr(Stdio::null())
            .kill_on_drop(true)
            .spawn()
            .ok()?;
        Some(Session {
            input: child.stdin.take()?,
            output: BufReader::new(child.stdout.take()?),
            child,
            pending: HashMap::new(),
            outbound: VecDeque::new(),
            partial_reply: Vec::new(),
            id: 0,
        })
    }
}

struct Outbound {
    bytes: Vec<u8>,
    written: usize,
}

struct Session {
    input: ChildStdin,
    output: BufReader<ChildStdout>,
    child: Child,
    pending: HashMap<u64, (Instant, ReplySender)>,
    outbound: VecDeque<Outbound>,
    partial_reply: Vec<u8>,
    id: u64,
}

impl Session {
    fn enqueue(&mut self, job: Job) {
        if job.reply.is_closed() || job.deadline <= Instant::now() {
            return;
        }
        self.id += 1;
        #[derive(Serialize)]
        #[serde(rename_all = "camelCase")]
        struct Request<'a> {
            id: u64,
            method: &'a str,
            #[serde(skip_serializing_if = "Option::is_none")]
            plugin_id: Option<&'a str>,
            #[serde(skip_serializing_if = "Option::is_none")]
            action: Option<&'a str>,
            #[serde(skip_serializing_if = "Option::is_none")]
            params: Option<&'a Value>,
        }
        let Ok(mut bytes) = serde_json::to_vec(&Request {
            id: self.id,
            method: &job.method,
            plugin_id: job.plugin_id.as_deref(),
            action: job.action.as_deref(),
            params: job.params.as_ref(),
        }) else {
            let _ = job.reply.send(Err(CallError::new(RequestError::Failed)));
            return;
        };
        if bytes.len() > MAX_REQUEST_BYTES {
            let _ = job.reply.send(Err(CallError::new(RequestError::Failed)));
            return;
        }
        bytes.push(b'\n');
        self.pending.insert(self.id, (job.deadline, job.reply));
        self.outbound.push_back(Outbound { bytes, written: 0 });
    }

    // 请求和应答可以交错，写入只消费本轮已写的字节，不能在等待时阻塞读取。
    async fn exchange(
        &mut self,
        first: Job,
        jobs: &mut mpsc::Receiver<Job>,
        stop: &mut oneshot::Receiver<()>,
    ) -> bool {
        self.enqueue(first);
        let mut idle_deadline = Instant::now() + IDLE_TIMEOUT;
        loop {
            let deadline = self
                .pending
                .values()
                .map(|(deadline, _)| *deadline)
                .min()
                .unwrap_or(idle_deadline);
            let bytes = self
                .outbound
                .front()
                .map_or(&[][..], |frame| &frame.bytes[frame.written..]);
            tokio::select! {
                _ = &mut *stop => return true,
                _ = time::sleep_until(deadline) => return false,
                job = jobs.recv(), if self.pending.len() < MAX_IN_FLIGHT => {
                    match job {
                        Some(job) => self.enqueue(job),
                        None => return true,
                    }
                }
                result = self.input.write(bytes), if !bytes.is_empty() => {
                    let Ok(written) = result else { return false };
                    if written == 0 {
                        return false;
                    }
                    let frame = self.outbound.front_mut().expect("writing a queued request");
                    frame.written += written;
                    if frame.written == frame.bytes.len() {
                        self.outbound.pop_front();
                    }
                }
                reply = read_reply(&mut self.output, &mut self.partial_reply) => {
                    let Some(reply) = reply else { return false };
                    let Some((_, tx)) = self.pending.remove(&reply.id) else { return false };
                    let result = if reply.ok {
                        Ok(reply.result)
                    } else {
                        let code = match reply.code.as_deref() {
                            Some("unavailable") => RequestError::Unavailable,
                            Some("busy") => RequestError::Busy,
                            Some("interrupted") => RequestError::Interrupted,
                            _ => RequestError::Failed,
                        };
                        Err(CallError { code, detail: reply.error })
                    };
                    let _ = tx.send(result);
                    if self.pending.is_empty() {
                        idle_deadline = Instant::now() + IDLE_TIMEOUT;
                    }
                }
            }
        }
    }
}

// 不用会无限读到换行的读法；跨 select! 轮次保留已读片段，同时限制单条响应大小。
async fn read_reply(
    output: &mut BufReader<ChildStdout>,
    partial: &mut Vec<u8>,
) -> Option<HostReply> {
    loop {
        let chunk = output.fill_buf().await.ok()?;
        let end = chunk.iter().position(|&byte| byte == b'\n');
        let take = end.map_or(chunk.len(), |index| index + 1);
        if take == 0 || partial.len() + take > MAX_REPLY_BYTES {
            return None;
        }
        partial.extend_from_slice(&chunk[..take]);
        output.consume(take);
        if end.is_some() {
            let response = serde_json::from_slice(partial).ok();
            partial.clear();
            if partial.capacity() > MAX_REQUEST_BYTES {
                partial.shrink_to(MAX_REQUEST_BYTES);
            }
            return response;
        }
    }
}

async fn supervise(
    paths: PluginPaths,
    mut jobs: mpsc::Receiver<Job>,
    mut stop: oneshot::Receiver<()>,
) {
    loop {
        let next = tokio::select! {
            biased;
            _ = &mut stop => return,
            job = jobs.recv() => job,
        };
        let Some(first) = next else { return };
        if first.reply.is_closed() {
            continue;
        }
        let Some(mut session) = paths.spawn() else {
            let _ = first
                .reply
                .send(Err(CallError::new(RequestError::Unavailable)));
            continue;
        };
        let stop_service = session.exchange(first, &mut jobs, &mut stop).await;
        // 超时、崩溃或退出时结束旧进程，已发出的请求不自动重新发送。
        session.pending.clear();
        let _ = session.child.kill().await;
        if stop_service {
            return;
        }
    }
}

pub(super) fn setup(app: &App) {
    let service = PluginPaths::resolve(app).map(|paths| {
        let (jobs, receiver) = mpsc::channel(MAX_IN_FLIGHT * 2);
        let (shutdown, stop) = oneshot::channel();
        let task = async_runtime::spawn(supervise(paths, receiver, stop));
        Service {
            jobs,
            shutdown: Mutex::new(Some((shutdown, task))),
        }
    });
    app.manage(PluginRuntime(service));
}

pub(super) fn shutdown(app: &AppHandle) {
    let Some(state) = app.try_state::<PluginRuntime>() else {
        return;
    };
    let Some(service) = &state.0 else { return };
    let Some((stop, task)) = service
        .shutdown
        .lock()
        .ok()
        .and_then(|mut task| task.take())
    else {
        return;
    };
    let _ = stop.send(());
    // 退出事件结束后运行时可能立即终止，短暂等待子进程被回收。
    async_runtime::block_on(async {
        let _ = time::timeout(Duration::from_millis(500), task).await;
    });
}

async fn send_job(
    state: &State<'_, PluginRuntime>,
    method: &str,
    plugin_id: Option<&str>,
    action: Option<&str>,
    params: Option<Value>,
    timeout: Duration,
) -> Result<Value, CallError> {
    let service = state
        .0
        .as_ref()
        .ok_or_else(|| CallError::new(RequestError::Unavailable))?;
    let deadline = Instant::now() + timeout;
    let (reply, response) = oneshot::channel();
    service
        .jobs
        .try_send(Job {
            method: method.to_string(),
            plugin_id: plugin_id.map(str::to_string),
            action: action.map(str::to_string),
            params,
            deadline,
            reply,
        })
        .map_err(|error| match error {
            mpsc::error::TrySendError::Full(_) => CallError::new(RequestError::Busy),
            mpsc::error::TrySendError::Closed(_) => CallError::new(RequestError::Unavailable),
        })?;
    time::timeout_at(deadline, response)
        .await
        .ok()
        .and_then(Result::ok)
        .ok_or_else(|| CallError::new(RequestError::Interrupted))?
}

#[tauri::command]
pub(super) async fn ncm_request(
    state: State<'_, PluginRuntime>,
    path: String,
    params: HashMap<String, String>,
) -> Result<Response, RequestError> {
    if !path.starts_with('/')
        || path.len() > 96
        || params.len() > 16
        || params
            .iter()
            .map(|(key, value)| key.len().saturating_add(value.len()))
            .fold(0usize, usize::saturating_add)
            > 64 * 1024
    {
        return Err(RequestError::Failed);
    }
    let result = send_job(
        &state,
        "call",
        Some("netease"),
        Some("request"),
        Some(json!({ "path": path, "params": params })),
        Duration::from_secs(15),
    )
    .await
    .map_err(|error| error.code)?;
    serde_json::from_value(result).map_err(|_| RequestError::Failed)
}

#[tauri::command]
pub(super) async fn plugin_list(state: State<'_, PluginRuntime>) -> Result<Value, String> {
    send_job(&state, "list", None, None, None, Duration::from_secs(10))
        .await
        .map_err(|error| error.message())
}

#[tauri::command]
pub(super) async fn plugin_set_enabled(
    state: State<'_, PluginRuntime>,
    plugin_id: String,
    enabled: bool,
) -> Result<Value, String> {
    send_job(
        &state,
        "set_enabled",
        Some(&plugin_id),
        None,
        Some(json!({ "enabled": enabled })),
        Duration::from_secs(10),
    )
    .await
    .map_err(|error| error.message())
}

#[tauri::command]
pub(super) async fn plugin_reload(
    state: State<'_, PluginRuntime>,
    plugin_id: String,
) -> Result<Value, String> {
    send_job(
        &state,
        "reload",
        Some(&plugin_id),
        None,
        None,
        Duration::from_secs(10),
    )
    .await
    .map_err(|error| error.message())
}

#[tauri::command]
pub(super) async fn plugin_call(
    state: State<'_, PluginRuntime>,
    plugin_id: String,
    action: String,
    params: Value,
) -> Result<Value, String> {
    if plugin_id.len() > 64 || action.len() > 64 {
        return Err("invalid_request".to_string());
    }
    send_job(
        &state,
        "call",
        Some(&plugin_id),
        Some(&action),
        Some(params),
        REQUEST_TIMEOUT,
    )
    .await
    .map_err(|error| {
        if error.code_is_unavailable() {
            "unavailable".to_string()
        } else {
            error.message()
        }
    })
}

#[tauri::command]
pub(super) async fn plugin_read_ui(
    state: State<'_, PluginRuntime>,
    plugin_id: String,
) -> Result<Value, String> {
    send_job(
        &state,
        "read_ui",
        Some(&plugin_id),
        None,
        None,
        Duration::from_secs(10),
    )
    .await
    .map_err(|error| error.message())
}

#[tauri::command]
pub(super) async fn plugin_read_account_ui(
    state: State<'_, PluginRuntime>,
    plugin_id: String,
) -> Result<Value, String> {
    send_job(
        &state,
        "read_account_ui",
        Some(&plugin_id),
        None,
        None,
        Duration::from_secs(10),
    )
    .await
    .map_err(|error| error.message())
}

#[tauri::command]
pub(super) async fn plugin_install(
    state: State<'_, PluginRuntime>,
    url: String,
) -> Result<Value, String> {
    if url.len() > 2048 {
        return Err("invalid_request".to_string());
    }
    send_job(
        &state,
        "install",
        None,
        None,
        Some(json!({ "url": url })),
        Duration::from_secs(60),
    )
    .await
    .map_err(|error| error.message())
}

impl CallError {
    fn code_is_unavailable(&self) -> bool {
        matches!(self.code, RequestError::Unavailable)
    }
}
