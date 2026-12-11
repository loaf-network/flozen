use serde::{Deserialize, Serialize};
use serde_json::Value;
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
const REQUEST_TIMEOUT: Duration = Duration::from_secs(15);
const MAX_IN_FLIGHT: usize = 8;
const MAX_REQUEST_BYTES: usize = 64 * 1024;
const MAX_REPLY_BYTES: usize = 16 * 1024 * 1024;

#[derive(Clone, Copy, Serialize)]
#[serde(rename_all = "snake_case")]
pub(super) enum RequestError {
    Unavailable, // 未提交给 API，调用方可对公开读取降级
    Interrupted, // 可能已经提交，不允许重放写操作
    Failed,
    Busy,
}

#[derive(Deserialize, Serialize)]
#[serde(untagged)]
enum Cookie {
    Text(String),
    Fields(Vec<String>),
}

#[derive(Deserialize, Serialize)]
pub(super) struct Response {
    status: u16,
    body: Value,
    #[serde(skip_serializing_if = "Option::is_none")]
    cookie: Option<Cookie>,
}

#[derive(Deserialize)]
#[serde(tag = "kind", rename_all = "snake_case")]
enum ReplyKind {
    Response(Response),
    Unavailable,
    Error,
}

#[derive(Deserialize)]
struct Reply {
    id: u64,
    #[serde(flatten)]
    kind: ReplyKind,
}

type ReplySender = oneshot::Sender<Result<Response, RequestError>>;

struct Job {
    path: String,
    params: HashMap<String, String>,
    deadline: Instant,
    reply: ReplySender,
}

struct Service {
    jobs: mpsc::Sender<Job>,
    shutdown: Mutex<Option<(oneshot::Sender<()>, async_runtime::JoinHandle<()>)>>,
}

pub(super) struct NcmWorker(Option<Service>);

struct WorkerPaths {
    node: PathBuf,
    script: PathBuf,
    temp: PathBuf,
}

impl WorkerPaths {
    fn resolve(app: &App) -> Option<Self> {
        let exe = tauri::utils::platform::current_exe().ok()?;
        let node = exe.parent()?.join(if cfg!(windows) {
            "ncm-node.exe"
        } else {
            "ncm-node"
        });
        let script = app
            .path()
            .resolve("ncm-worker/worker.cjs", BaseDirectory::Resource);
        #[cfg(dev)]
        let script = script.ok().filter(|path| path.is_file()).or_else(|| {
            Some(PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("ncm-worker-runtime/worker.cjs"))
        });
        #[cfg(not(dev))]
        let script = script.ok();
        let temp = app.path().app_cache_dir().ok()?.join("ncm-worker");
        Some(Self {
            node,
            script: script?,
            temp,
        })
    }

    fn spawn(&self) -> Option<Session> {
        if !self.node.is_file() || !self.script.is_file() {
            return None;
        }
        std::fs::create_dir_all(&self.temp).ok()?;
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
        struct Request<'a> {
            id: u64,
            path: &'a str,
            params: &'a HashMap<String, String>,
        }
        let Ok(mut bytes) = serde_json::to_vec(&Request {
            id: self.id,
            path: &job.path,
            params: &job.params,
        }) else {
            let _ = job.reply.send(Err(RequestError::Failed));
            return;
        };
        if bytes.len() > MAX_REQUEST_BYTES {
            let _ = job.reply.send(Err(RequestError::Failed));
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
                    let result = match reply.kind {
                        ReplyKind::Response(response) => Ok(response),
                        ReplyKind::Unavailable => Err(RequestError::Unavailable),
                        ReplyKind::Error => Err(RequestError::Failed),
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
async fn read_reply(output: &mut BufReader<ChildStdout>, partial: &mut Vec<u8>) -> Option<Reply> {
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
    paths: WorkerPaths,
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
            let _ = first.reply.send(Err(RequestError::Unavailable));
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
    let service = WorkerPaths::resolve(app).map(|paths| {
        let (jobs, receiver) = mpsc::channel(MAX_IN_FLIGHT * 2);
        let (shutdown, stop) = oneshot::channel();
        let task = async_runtime::spawn(supervise(paths, receiver, stop));
        Service {
            jobs,
            shutdown: Mutex::new(Some((shutdown, task))),
        }
    });
    app.manage(NcmWorker(service));
}

pub(super) fn shutdown(app: &AppHandle) {
    let Some(state) = app.try_state::<NcmWorker>() else {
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

#[tauri::command]
pub(super) async fn ncm_request(
    state: State<'_, NcmWorker>,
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
            > MAX_REQUEST_BYTES
    {
        return Err(RequestError::Failed);
    }
    let service = state.0.as_ref().ok_or(RequestError::Unavailable)?;
    let deadline = Instant::now() + REQUEST_TIMEOUT;
    let (reply, response) = oneshot::channel();
    service
        .jobs
        .try_send(Job {
            path,
            params,
            deadline,
            reply,
        })
        .map_err(|error| match error {
            mpsc::error::TrySendError::Full(_) => RequestError::Busy,
            mpsc::error::TrySendError::Closed(_) => RequestError::Unavailable,
        })?;
    time::timeout_at(deadline, response)
        .await
        .ok()
        .and_then(Result::ok)
        .ok_or(RequestError::Interrupted)?
}
