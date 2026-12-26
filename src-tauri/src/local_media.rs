use serde::Serialize;
use std::{
    collections::{HashMap, HashSet},
    fs::{self, File},
    io::{Read, Seek, SeekFrom},
    path::{Path, PathBuf},
    sync::{Mutex, OnceLock},
};
use tauri::{
    http::{header, Method, Request, Response, StatusCode},
    AppHandle, Manager,
};

pub const PROTOCOL_SCHEME: &str = "flozen-local";

const AUDIO_EXTENSIONS: &[&str] = &[
    "mp3", "flac", "m4a", "aac", "ogg", "oga", "opus", "wav", "wma", "webm",
];
const IMAGE_EXTENSIONS: &[&str] = &["jpg", "jpeg", "png", "webp", "bmp", "gif"];
const COVER_NAME_PRIORITY: &[&str] = &["cover", "folder", "front", "album", "artwork", "thumb"];
const MAX_SCAN_FILES: usize = 5000;
const MAX_SCAN_DEPTH: usize = 12;

struct LocalMediaState {
    allowed: HashSet<String>,
    cover_dir_key: Option<String>,
}

static STATE: OnceLock<Mutex<LocalMediaState>> = OnceLock::new();

fn state() -> &'static Mutex<LocalMediaState> {
    STATE.get_or_init(|| {
        Mutex::new(LocalMediaState {
            allowed: HashSet::new(),
            cover_dir_key: None,
        })
    })
}

fn canonical_key(path: &Path) -> Option<String> {
    fs::canonicalize(path)
        .ok()
        .map(|p| p.to_string_lossy().to_string())
}

fn allow_path(path: &Path) -> Option<String> {
    let key = canonical_key(path)?;
    if let Ok(mut guard) = state().lock() {
        guard.allowed.insert(key.clone());
    }
    Some(key)
}

fn is_allowed(key: &str) -> bool {
    let Ok(guard) = state().lock() else {
        return false;
    };
    if guard.allowed.contains(key) {
        return true;
    }
    if let Some(dir) = guard.cover_dir_key.as_deref() {
        let separator = std::path::MAIN_SEPARATOR;
        let prefix = if dir.ends_with(separator) {
            dir.to_string()
        } else {
            format!("{dir}{separator}")
        };
        if key.starts_with(&prefix) {
            return true;
        }
    }
    false
}

pub fn setup(app: &AppHandle) {
    let Ok(base) = app.path().app_data_dir() else {
        return;
    };
    let dir = base.join("local-covers");
    let _ = fs::create_dir_all(&dir);
    let dir_key = canonical_key(&dir);
    if let Ok(mut guard) = state().lock() {
        guard.cover_dir_key = dir_key;
    }
}

fn extension_lower(path: &Path) -> String {
    path.extension()
        .and_then(|ext| ext.to_str())
        .map(|ext| ext.to_ascii_lowercase())
        .unwrap_or_default()
}

fn is_audio_file(path: &Path) -> bool {
    let ext = extension_lower(path);
    AUDIO_EXTENSIONS.contains(&ext.as_str())
}

fn is_image_file(path: &Path) -> bool {
    let ext = extension_lower(path);
    IMAGE_EXTENSIONS.contains(&ext.as_str())
}

fn path_dedup_key(path: &Path) -> String {
    let value = path.to_string_lossy().to_string();
    if cfg!(windows) {
        value.to_ascii_lowercase()
    } else {
        value
    }
}

fn push_unique(out: &mut Vec<PathBuf>, seen: &mut HashSet<String>, path: &Path) -> bool {
    if !seen.insert(path_dedup_key(path)) {
        return false;
    }
    out.push(path.to_path_buf());
    true
}

fn walk_dir(dir: &Path, depth: usize, out: &mut Vec<PathBuf>, seen: &mut HashSet<String>) {
    if depth > MAX_SCAN_DEPTH || out.len() >= MAX_SCAN_FILES {
        return;
    }
    let Ok(entries) = fs::read_dir(dir) else {
        return;
    };
    let mut items: Vec<PathBuf> = entries.filter_map(|entry| entry.ok().map(|e| e.path())).collect();
    items.sort_by_key(|path| path.file_name().map(|n| n.to_string_lossy().to_lowercase()));
    for path in items {
        if out.len() >= MAX_SCAN_FILES {
            break;
        }
        if path.is_dir() {
            let name = path
                .file_name()
                .and_then(|n| n.to_str())
                .unwrap_or_default()
                .to_ascii_lowercase();
            if name.starts_with('.')
                || matches!(
                    name.as_str(),
                    "node_modules" | "$recycle.bin" | "system volume information"
                )
            {
                continue;
            }
            walk_dir(&path, depth + 1, out, seen);
        } else if path.is_file() && is_audio_file(&path) {
            push_unique(out, seen, &path);
        }
    }
}

fn collect_audio_files(inputs: &[String]) -> Vec<PathBuf> {
    let mut out = Vec::new();
    let mut seen = HashSet::new();
    for input in inputs {
        if out.len() >= MAX_SCAN_FILES {
            break;
        }
        let path = PathBuf::from(input);
        if path.is_file() {
            if is_audio_file(&path) {
                push_unique(&mut out, &mut seen, &path);
            }
        } else if path.is_dir() {
            walk_dir(&path, 0, &mut out, &mut seen);
        }
    }
    out
}

struct DirIndex {
    lrc_by_stem: HashMap<String, PathBuf>,
    images: Vec<(String, String, PathBuf)>,
}

fn read_dir_index<'a>(dir: &Path, cache: &'a mut HashMap<PathBuf, DirIndex>) -> &'a DirIndex {
    cache.entry(dir.to_path_buf()).or_insert_with(|| {
        let mut index = DirIndex {
            lrc_by_stem: HashMap::new(),
            images: Vec::new(),
        };
        let Ok(entries) = fs::read_dir(dir) else {
            return index;
        };
        for entry in entries.flatten() {
            let path = entry.path();
            if !path.is_file() {
                continue;
            }
            let Some(stem) = path.file_stem().and_then(|s| s.to_str()) else {
                continue;
            };
            let stem_lower = stem.to_ascii_lowercase();
            let ext = extension_lower(&path);
            if ext == "lrc" {
                index.lrc_by_stem.entry(stem_lower).or_insert(path);
            } else if is_image_file(&path) {
                index.images.push((stem_lower, ext, path));
            }
        }
        index
    })
}

fn find_sibling_lyric(index: &DirIndex, stem_lower: &str) -> Option<PathBuf> {
    index.lrc_by_stem.get(stem_lower).cloned()
}

fn find_sibling_cover(index: &DirIndex, stem_lower: &str) -> Option<PathBuf> {
    // 同名单曲封面优先。
    if let Some((_, _, path)) = index.images.iter().find(|(stem, _, _)| stem == stem_lower) {
        return Some(path.clone());
    }
    for name in COVER_NAME_PRIORITY {
        if let Some((_, _, path)) = index.images.iter().find(|(stem, _, _)| stem == name) {
            return Some(path.clone());
        }
    }
    None
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LocalScanEntry {
    pub path: String,
    pub file_name: String,
    pub format: String,
    pub size: u64,
    pub mtime_ms: u64,
    pub lyric_path: Option<String>,
    pub cover_path: Option<String>,
}

#[tauri::command]
pub fn register_local_paths(paths: Vec<String>) -> Result<(), String> {
    for raw in paths {
        let path = PathBuf::from(raw);
        if path.is_file() {
            allow_path(&path);
        }
    }
    Ok(())
}

#[tauri::command]
pub fn scan_local_music(paths: Vec<String>) -> Result<Vec<LocalScanEntry>, String> {
    let files = collect_audio_files(&paths);
    let mut dir_cache: HashMap<PathBuf, DirIndex> = HashMap::new();
    let mut entries = Vec::with_capacity(files.len());
    for path in files {
        let Ok(meta) = fs::metadata(&path) else {
            continue;
        };
        if !meta.is_file() {
            continue;
        }
        allow_path(&path);
        let parent = path.parent().unwrap_or_else(|| Path::new(""));
        let stem_lower = path
            .file_stem()
            .and_then(|s| s.to_str())
            .unwrap_or_default()
            .to_ascii_lowercase();
        let (lyric_path, cover_path) = if parent.as_os_str().is_empty() {
            (None, None)
        } else {
            let index = read_dir_index(parent, &mut dir_cache);
            (
                find_sibling_lyric(index, &stem_lower),
                find_sibling_cover(index, &stem_lower),
            )
        };
        if let Some(lrc) = lyric_path.as_deref() {
            allow_path(lrc);
        }
        if let Some(cover) = cover_path.as_deref() {
            allow_path(cover);
        }
        let mtime_ms = meta
            .modified()
            .ok()
            .and_then(|time| time.duration_since(std::time::UNIX_EPOCH).ok())
            .map(|duration| duration.as_millis() as u64)
            .unwrap_or(0);
        entries.push(LocalScanEntry {
            path: path.to_string_lossy().to_string(),
            file_name: path
                .file_name()
                .and_then(|name| name.to_str())
                .unwrap_or_default()
                .to_string(),
            format: extension_lower(&path),
            size: meta.len(),
            mtime_ms,
            lyric_path: lyric_path.map(|p| p.to_string_lossy().to_string()),
            cover_path: cover_path.map(|p| p.to_string_lossy().to_string()),
        });
    }
    Ok(entries)
}

#[tauri::command]
pub fn read_local_bytes(
    path: String,
    offset: u64,
    length: u32,
) -> Result<tauri::ipc::Response, String> {
    let key = canonical_key(Path::new(&path)).ok_or_else(|| "文件不存在".to_string())?;
    if !is_allowed(&key) {
        return Err("无权读取该文件".to_string());
    }
    let mut file = File::open(&key).map_err(|error| error.to_string())?;
    let total = file
        .metadata()
        .map_err(|error| error.to_string())?
        .len();
    if offset >= total || length == 0 {
        return Ok(tauri::ipc::Response::new(Vec::new()));
    }
    let max_len = 64 * 1024 * 1024u64;
    let take = (length as u64).min(total - offset).min(max_len) as usize;
    file.seek(SeekFrom::Start(offset))
        .map_err(|error| error.to_string())?;
    let mut buffer = vec![0u8; take];
    let mut filled = 0usize;
    while filled < take {
        let read = file
            .read(&mut buffer[filled..])
            .map_err(|error| error.to_string())?;
        if read == 0 {
            break;
        }
        filled += read;
    }
    buffer.truncate(filled);
    Ok(tauri::ipc::Response::new(buffer))
}

fn decode_base64(input: &str) -> Result<Vec<u8>, String> {
    fn value(byte: u8) -> Option<u8> {
        match byte {
            b'A'..=b'Z' => Some(byte - b'A'),
            b'a'..=b'z' => Some(byte - b'a' + 26),
            b'0'..=b'9' => Some(byte - b'0' + 52),
            b'+' | b'-' => Some(62),
            b'/' | b'_' => Some(63),
            _ => None,
        }
    }
    let mut out = Vec::with_capacity(input.len() * 3 / 4);
    let mut buffer = 0u32;
    let mut bits = 0u32;
    for byte in input.bytes() {
        if byte.is_ascii_whitespace() {
            continue;
        }
        if byte == b'=' {
            break;
        }
        let Some(v) = value(byte) else {
            continue;
        };
        buffer = (buffer << 6) | v as u32;
        bits += 6;
        if bits >= 8 {
            bits -= 8;
            out.push(((buffer >> bits) & 0xff) as u8);
        }
    }
    if out.is_empty() {
        return Err("封面数据为空".to_string());
    }
    Ok(out)
}

#[tauri::command]
pub fn save_local_cover(
    app: AppHandle,
    key: String,
    ext: String,
    data: String,
) -> Result<String, String> {
    let base = app.path().app_data_dir().map_err(|error| error.to_string())?;
    let dir = base.join("local-covers");
    fs::create_dir_all(&dir).map_err(|error| error.to_string())?;
    let safe_key: String = key
        .chars()
        .filter(|ch| ch.is_ascii_alphanumeric() || *ch == '-' || *ch == '_')
        .take(96)
        .collect();
    if safe_key.is_empty() {
        return Err("无效的封面键".to_string());
    }
    let safe_ext = match ext.to_ascii_lowercase().as_str() {
        "png" => "png",
        "webp" => "webp",
        "gif" => "gif",
        "bmp" => "bmp",
        _ => "jpg",
    };
    let path = dir.join(format!("{safe_key}.{safe_ext}"));
    if !path.exists() {
        let bytes = decode_base64(&data)?;
        fs::write(&path, bytes).map_err(|error| error.to_string())?;
    }
    allow_path(&path);
    Ok(path.to_string_lossy().to_string())
}

async fn run_picker(
    app: &AppHandle,
    folder_mode: bool,
    title: &'static str,
    filters: Vec<(&'static str, &'static str)>,
) -> Result<Vec<String>, String> {
    #[cfg(target_os = "windows")]
    {
        let owner_raw = app
            .get_webview_window("main")
            .and_then(|window| window.hwnd().ok())
            .map(|hwnd| hwnd.0 as isize)
            .unwrap_or(0);
        let (tx, rx) = tokio::sync::oneshot::channel();
        std::thread::spawn(move || {
            let result = picker::show_dialog(owner_raw, folder_mode, title, &filters);
            let _ = tx.send(result);
        });
        rx.await.map_err(|error| error.to_string())?
    }
    #[cfg(not(target_os = "windows"))]
    {
        let _ = (app, folder_mode, title, filters);
        Err("unsupported".to_string())
    }
}

#[tauri::command]
pub async fn pick_local_music(app: AppHandle, mode: String) -> Result<Vec<String>, String> {
    if mode == "folder" {
        return run_picker(&app, true, "选择本地音乐文件夹", Vec::new()).await;
    }
    run_picker(
        &app,
        false,
        "选择本地音乐文件",
        vec![
            (
                "音频文件",
                "*.mp3;*.flac;*.m4a;*.aac;*.ogg;*.oga;*.opus;*.wav;*.wma;*.webm",
            ),
            ("所有文件", "*.*"),
        ],
    )
    .await
}

#[tauri::command]
pub async fn pick_local_file(app: AppHandle, kind: String) -> Result<Option<String>, String> {
    let (title, filters): (&'static str, Vec<(&'static str, &'static str)>) = match kind.as_str() {
        "cover" => (
            "选择封面图片",
            vec![
                ("图片文件", "*.jpg;*.jpeg;*.png;*.webp;*.bmp;*.gif"),
                ("所有文件", "*.*"),
            ],
        ),
        "lyric" => (
            "选择歌词文件",
            vec![("LRC 歌词", "*.lrc;*.LRC"), ("文本文件", "*.txt"), ("所有文件", "*.*")],
        ),
        _ => (
            "选择音频文件",
            vec![
                (
                    "音频文件",
                    "*.mp3;*.flac;*.m4a;*.aac;*.ogg;*.oga;*.opus;*.wav;*.wma;*.webm",
                ),
                ("所有文件", "*.*"),
            ],
        ),
    };
    let paths = run_picker(&app, false, title, filters).await?;
    let Some(first) = paths.into_iter().next() else {
        return Ok(None);
    };
    allow_path(Path::new(&first));
    Ok(Some(first))
}

fn percent_decode(input: &str) -> Vec<u8> {
    fn hex(byte: u8) -> Option<u8> {
        match byte {
            b'0'..=b'9' => Some(byte - b'0'),
            b'a'..=b'f' => Some(byte - b'a' + 10),
            b'A'..=b'F' => Some(byte - b'A' + 10),
            _ => None,
        }
    }
    let bytes = input.as_bytes();
    let mut out = Vec::with_capacity(bytes.len());
    let mut i = 0;
    while i < bytes.len() {
        if bytes[i] == b'%' && i + 2 < bytes.len() {
            if let (Some(hi), Some(lo)) = (hex(bytes[i + 1]), hex(bytes[i + 2])) {
                out.push(hi * 16 + lo);
                i += 3;
                continue;
            }
        }
        out.push(bytes[i]);
        i += 1;
    }
    out
}

fn mime_for_path(path: &str) -> &'static str {
    let ext = Path::new(path)
        .extension()
        .and_then(|ext| ext.to_str())
        .map(|ext| ext.to_ascii_lowercase())
        .unwrap_or_default();
    match ext.as_str() {
        "mp3" => "audio/mpeg",
        "flac" => "audio/flac",
        "m4a" | "mp4" => "audio/mp4",
        "aac" => "audio/aac",
        "ogg" | "oga" | "opus" => "audio/ogg",
        "wav" => "audio/wav",
        "webm" => "audio/webm",
        "wma" => "audio/x-ms-wma",
        "jpg" | "jpeg" => "image/jpeg",
        "png" => "image/png",
        "webp" => "image/webp",
        "gif" => "image/gif",
        "bmp" => "image/bmp",
        "lrc" | "txt" => "text/plain; charset=utf-8",
        _ => "application/octet-stream",
    }
}

enum ParsedRange {
    Ignore,
    Range(u64, u64),
    Unsatisfiable,
}

fn parse_range(value: &str, total: u64) -> ParsedRange {
    let value = value.trim();
    let Some(spec) = value.strip_prefix("bytes=") else {
        return ParsedRange::Ignore;
    };
    if spec.contains(',') || total == 0 {
        return ParsedRange::Ignore;
    }
    let Some((start_raw, end_raw)) = spec.split_once('-') else {
        return ParsedRange::Ignore;
    };
    if start_raw.is_empty() {
        let Ok(suffix) = end_raw.parse::<u64>() else {
            return ParsedRange::Ignore;
        };
        if suffix == 0 {
            return ParsedRange::Unsatisfiable;
        }
        let start = total.saturating_sub(suffix);
        return ParsedRange::Range(start, total - 1);
    }
    let Ok(start) = start_raw.parse::<u64>() else {
        return ParsedRange::Ignore;
    };
    if start >= total {
        return ParsedRange::Unsatisfiable;
    }
    let end = if end_raw.is_empty() {
        total - 1
    } else {
        match end_raw.parse::<u64>() {
            Ok(end) => end.min(total - 1),
            Err(_) => return ParsedRange::Ignore,
        }
    };
    if end < start {
        return ParsedRange::Unsatisfiable;
    }
    ParsedRange::Range(start, end)
}

fn read_range(path: &str, start: u64, length: u64) -> Result<Vec<u8>, String> {
    let mut file = File::open(path).map_err(|error| error.to_string())?;
    file.seek(SeekFrom::Start(start))
        .map_err(|error| error.to_string())?;
    let take = length as usize;
    let mut buffer = vec![0u8; take];
    let mut filled = 0usize;
    while filled < take {
        let read = file
            .read(&mut buffer[filled..])
            .map_err(|error| error.to_string())?;
        if read == 0 {
            break;
        }
        filled += read;
    }
    buffer.truncate(filled);
    Ok(buffer)
}

fn empty_response(status: StatusCode) -> Response<Vec<u8>> {
    Response::builder()
        .status(status)
        .body(Vec::new())
        .unwrap_or_else(|_| Response::new(Vec::new()))
}

fn text_response(status: StatusCode, message: &str) -> Response<Vec<u8>> {
    Response::builder()
        .status(status)
        .header(header::CONTENT_TYPE, "text/plain; charset=utf-8")
        .body(message.as_bytes().to_vec())
        .unwrap_or_else(|_| Response::new(Vec::new()))
}

pub fn handle_protocol(
    _ctx: tauri::UriSchemeContext<'_, tauri::Wry>,
    request: Request<Vec<u8>>,
) -> Response<Vec<u8>> {
    let method = request.method();
    if method == Method::OPTIONS {
        return Response::builder()
            .status(StatusCode::NO_CONTENT)
            .header(header::ACCESS_CONTROL_ALLOW_ORIGIN, "*")
            .header(header::ACCESS_CONTROL_ALLOW_METHODS, "GET, HEAD, OPTIONS")
            .header(header::ACCESS_CONTROL_ALLOW_HEADERS, "Range")
            .body(Vec::new())
            .unwrap_or_else(|_| Response::new(Vec::new()));
    }
    if method != Method::GET && method != Method::HEAD {
        return text_response(StatusCode::METHOD_NOT_ALLOWED, "method not allowed");
    }
    let raw_path = request.uri().path().trim_start_matches('/');
    let decoded = percent_decode(raw_path);
    let path_str = match String::from_utf8(decoded) {
        Ok(value) => value,
        Err(_) => return text_response(StatusCode::BAD_REQUEST, "invalid path"),
    };
    let canonical = match canonical_key(Path::new(&path_str)) {
        Some(key) if is_allowed(&key) => key,
        _ => return text_response(StatusCode::FORBIDDEN, "forbidden"),
    };
    let total = match fs::metadata(&canonical) {
        Ok(meta) if meta.is_file() => meta.len(),
        _ => return text_response(StatusCode::NOT_FOUND, "not found"),
    };
    let content_type = mime_for_path(&canonical);
    let range_header = request
        .headers()
        .get(header::RANGE)
        .and_then(|value| value.to_str().ok());
    if let Some(range) = range_header {
        match parse_range(range, total) {
            ParsedRange::Range(start, end) => {
                let length = end.saturating_sub(start) + 1;
                let body = if method == Method::HEAD {
                    Vec::new()
                } else {
                    read_range(&canonical, start, length).unwrap_or_default()
                };
                return Response::builder()
                    .status(StatusCode::PARTIAL_CONTENT)
                    .header(header::CONTENT_TYPE, content_type)
                    .header(header::ACCEPT_RANGES, "bytes")
                    .header(
                        header::CONTENT_RANGE,
                        format!("bytes {start}-{end}/{total}"),
                    )
                    .header(header::CONTENT_LENGTH, length.to_string())
                    .header(header::CACHE_CONTROL, "no-cache")
                    .header(header::ACCESS_CONTROL_ALLOW_ORIGIN, "*")
                    .header(
                        header::ACCESS_CONTROL_EXPOSE_HEADERS,
                        "Content-Length, Content-Range, Accept-Ranges",
                    )
                    .body(body)
                    .unwrap_or_else(|_| empty_response(StatusCode::INTERNAL_SERVER_ERROR));
            }
            ParsedRange::Unsatisfiable => {
                return Response::builder()
                    .status(StatusCode::RANGE_NOT_SATISFIABLE)
                    .header(header::CONTENT_RANGE, format!("bytes */{total}"))
                    .header(header::ACCESS_CONTROL_ALLOW_ORIGIN, "*")
                    .body(Vec::new())
                    .unwrap_or_else(|_| empty_response(StatusCode::RANGE_NOT_SATISFIABLE));
            }
            ParsedRange::Ignore => {}
        }
    }
    let body = if method == Method::HEAD {
        Vec::new()
    } else {
        match fs::read(&canonical) {
            Ok(data) => data,
            Err(_) => return text_response(StatusCode::INTERNAL_SERVER_ERROR, "read failed"),
        }
    };
    Response::builder()
        .status(StatusCode::OK)
        .header(header::CONTENT_TYPE, content_type)
        .header(header::ACCEPT_RANGES, "bytes")
        .header(header::CONTENT_LENGTH, total.to_string())
        .header(header::CACHE_CONTROL, "no-cache")
        .header(header::ACCESS_CONTROL_ALLOW_ORIGIN, "*")
        .header(
            header::ACCESS_CONTROL_EXPOSE_HEADERS,
            "Content-Length, Content-Range, Accept-Ranges",
        )
        .body(body)
        .unwrap_or_else(|_| empty_response(StatusCode::INTERNAL_SERVER_ERROR))
}

#[cfg(target_os = "windows")]
mod picker {
    use windows::{
        core::{IUnknown, PCWSTR},
        Win32::{
            Foundation::HWND,
            System::Com::{
                CoCreateInstance, CoInitializeEx, CoTaskMemFree, CoUninitialize,
                CLSCTX_INPROC_SERVER, COINIT_APARTMENTTHREADED, COINIT_DISABLE_OLE1DDE,
            },
            UI::Shell::{
                Common::COMDLG_FILTERSPEC, FileOpenDialog, IFileOpenDialog, FILEOPENDIALOGOPTIONS,
                FOS_ALLOWMULTISELECT, FOS_FILEMUSTEXIST, FOS_FORCEFILESYSTEM, FOS_NOCHANGEDIR,
                FOS_PATHMUSTEXIST, FOS_PICKFOLDERS, SIGDN_FILESYSPATH,
            },
        },
    };

    pub fn show_dialog(
        owner_raw: isize,
        folder_mode: bool,
        title: &str,
        filters: &[(&str, &str)],
    ) -> Result<Vec<String>, String> {
        unsafe {
            let init = CoInitializeEx(None, COINIT_APARTMENTTHREADED | COINIT_DISABLE_OLE1DDE);
            let changed_mode = init.is_err() && init.0 == 0x8001_0106u32 as i32;
            if init.is_err() && !changed_mode {
                return Err(init.message());
            }
            let should_uninit = init.is_ok();
            let result = (|| -> Result<Vec<String>, String> {
                let dialog: IFileOpenDialog =
                    CoCreateInstance(&FileOpenDialog, None::<&IUnknown>, CLSCTX_INPROC_SERVER)
                        .map_err(|error| error.message())?;
                let current = dialog.GetOptions().map_err(|error| error.message())?;
                let mut options = current.0
                    | FOS_FORCEFILESYSTEM.0
                    | FOS_NOCHANGEDIR.0
                    | FOS_PATHMUSTEXIST.0;
                if folder_mode {
                    options |= FOS_PICKFOLDERS.0;
                } else {
                    options |= FOS_ALLOWMULTISELECT.0 | FOS_FILEMUSTEXIST.0;
                    if !filters.is_empty() {
                        let names: Vec<Vec<u16>> = filters
                            .iter()
                            .map(|(name, _)| {
                                name.encode_utf16().chain(std::iter::once(0)).collect()
                            })
                            .collect();
                        let specs: Vec<Vec<u16>> = filters
                            .iter()
                            .map(|(_, spec)| {
                                spec.encode_utf16().chain(std::iter::once(0)).collect()
                            })
                            .collect();
                        let filter_specs: Vec<COMDLG_FILTERSPEC> = names
                            .iter()
                            .zip(specs.iter())
                            .map(|(name, spec)| COMDLG_FILTERSPEC {
                                pszName: PCWSTR(name.as_ptr()),
                                pszSpec: PCWSTR(spec.as_ptr()),
                            })
                            .collect();
                        let _ = dialog.SetFileTypes(&filter_specs);
                        let _ = dialog.SetFileTypeIndex(1);
                    }
                }
                dialog
                    .SetOptions(FILEOPENDIALOGOPTIONS(options))
                    .map_err(|error| error.message())?;
                let title_wide: Vec<u16> =
                    title.encode_utf16().chain(std::iter::once(0)).collect();
                let _ = dialog.SetTitle(PCWSTR(title_wide.as_ptr()));
                let owner = if owner_raw != 0 {
                    Some(HWND(owner_raw as *mut core::ffi::c_void))
                } else {
                    None
                };
                if let Err(error) = dialog.Show(owner) {
                    if error.code().0 == 0x8007_04C7u32 as i32 {
                        return Ok(Vec::new());
                    }
                    return Err(error.message());
                }
                let results = dialog.GetResults().map_err(|error| error.message())?;
                let count = results.GetCount().map_err(|error| error.message())?;
                let mut paths = Vec::new();
                for index in 0..count {
                    let item = results.GetItemAt(index).map_err(|error| error.message())?;
                    let name = item
                        .GetDisplayName(SIGDN_FILESYSPATH)
                        .map_err(|error| error.message())?;
                    if let Ok(value) = name.to_string() {
                        paths.push(value);
                    }
                    CoTaskMemFree(Some(name.0 as *const core::ffi::c_void));
                }
                Ok(paths)
            })();
            if should_uninit {
                CoUninitialize();
            }
            result
        }
    }
}
