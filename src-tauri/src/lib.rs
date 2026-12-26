#[cfg(desktop)]
mod desktop;
#[cfg(desktop)]
mod local_media;
#[cfg(desktop)]
mod plugin_runtime;
#[cfg(desktop)]
mod taskbar_lyrics;
#[cfg(mobile)]
mod smtc_mobile;

#[cfg(not(desktop))]
#[tauri::command]
fn ncm_request() -> Result<(), &'static str> {
    Err("remote_only")
}

#[tauri::command]
fn get_platform() -> &'static str {
    if cfg!(target_os = "windows") {
        "windows"
    } else if cfg!(target_os = "macos") {
        "macos"
    } else if cfg!(target_os = "linux") {
        "linux"
    } else if cfg!(target_os = "android") {
        "android"
    } else if cfg!(target_os = "ios") {
        "ios"
    } else {
        "unknown"
    }
}

#[cfg(target_os = "windows")]
const CREATE_NO_WINDOW: u32 = 0x0800_0000;
#[cfg(target_os = "windows")]
const GPU_PREF_KEY: &str = r"HKCU\Software\Microsoft\DirectX\UserGpuPreferences";
#[cfg(target_os = "windows")]
const APP_USER_MODEL_ID: &str = "com.loaf.network.flozen";

/// Windows 的 SMTC 媒体卡片与任务栏依赖进程 AppUserModelID 解析应用名称。
/// 必须在创建任何窗口 / WebView2 之前调用，并补齐未安装场景下的显示名注册。
#[cfg(target_os = "windows")]
fn setup_windows_identity() {
    use windows::core::PCWSTR;
    use windows::Win32::UI::Shell::SetCurrentProcessExplicitAppUserModelID;

    let wide: Vec<u16> = APP_USER_MODEL_ID
        .encode_utf16()
        .chain(std::iter::once(0))
        .collect();
    unsafe {
        let _ = SetCurrentProcessExplicitAppUserModelID(PCWSTR(wide.as_ptr()));
    }
    register_app_user_model_id();
}

#[cfg(target_os = "windows")]
fn register_app_user_model_id() {
    use windows::core::{w, PCWSTR};
    use windows::Win32::Foundation::ERROR_SUCCESS;
    use windows::Win32::System::Registry::{
        RegCloseKey, RegCreateKeyW, RegSetValueExW, HKEY, HKEY_CURRENT_USER, REG_SZ,
    };

    let subkey: Vec<u16> = format!("Software\\Classes\\AppUserModelId\\{APP_USER_MODEL_ID}\0")
        .encode_utf16()
        .collect();
    let display_name: Vec<u16> = "Flozen\0".encode_utf16().collect();
    let mut key = HKEY::default();
    unsafe {
        let status = RegCreateKeyW(HKEY_CURRENT_USER, PCWSTR(subkey.as_ptr()), &mut key);
        if status == ERROR_SUCCESS {
            let bytes = std::slice::from_raw_parts(
                display_name.as_ptr() as *const u8,
                display_name.len() * std::mem::size_of::<u16>(),
            );
            let _ = RegSetValueExW(key, w!("DisplayName"), None, REG_SZ, Some(bytes));
            let _ = RegCloseKey(key);
        }
    }
}

#[cfg(target_os = "windows")]
#[tauri::command]
fn list_gpus() -> Result<Vec<String>, String> {
    use std::os::windows::process::CommandExt;
    let out = std::process::Command::new("powershell")
        .args([
            "-NoProfile",
            "-Command",
            "(Get-CimInstance Win32_VideoController).Name",
        ])
        .creation_flags(CREATE_NO_WINDOW)
        .output()
        .map_err(|e| e.to_string())?;
    let text = String::from_utf8_lossy(&out.stdout);
    Ok(text
        .lines()
        .map(|l| l.trim().to_string())
        .filter(|l| !l.is_empty())
        .collect())
}

#[cfg(target_os = "windows")]
fn read_gpu_pref_registry() -> u32 {
    use std::os::windows::process::CommandExt;
    let exe = match std::env::current_exe() {
        Ok(p) => p.to_string_lossy().to_string(),
        Err(_) => return 0,
    };
    let out = std::process::Command::new("reg")
        .args(["query", GPU_PREF_KEY, "/v", &exe])
        .creation_flags(CREATE_NO_WINDOW)
        .output();
    if let Ok(o) = out {
        let text = String::from_utf8_lossy(&o.stdout);
        if let Some(pos) = text.find("GpuPreference=") {
            if let Some(c) = text[pos + 14..].chars().next() {
                return c.to_digit(10).unwrap_or(0);
            }
        }
    }
    0
}

/// WebView2 渲染在独立子进程，注册表 GpuPreference 只影响主进程；
/// 必须在 WebView 创建前给 WebView2 传 --force_high_performance_gpu（运行时 145+ 支持）
#[cfg(target_os = "windows")]
fn apply_gpu_preference_env() {
    if read_gpu_pref_registry() == 2 {
        let existing = std::env::var("WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS").unwrap_or_default();
        std::env::set_var(
            "WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS",
            format!("{existing} --force_high_performance_gpu")
                .trim()
                .to_string(),
        );
    }
}

#[cfg(target_os = "windows")]
#[tauri::command]
fn get_gpu_preference() -> u32 {
    read_gpu_pref_registry()
}

#[cfg(target_os = "windows")]
#[tauri::command]
fn set_gpu_preference(mode: u32) -> Result<(), String> {
    use std::os::windows::process::CommandExt;
    let exe = std::env::current_exe()
        .map_err(|e| e.to_string())?
        .to_string_lossy()
        .to_string();
    if mode == 0 {
        // 删除条目 = 恢复系统默认（值不存在时报错可忽略）
        let _ = std::process::Command::new("reg")
            .args(["delete", GPU_PREF_KEY, "/v", &exe, "/f"])
            .creation_flags(CREATE_NO_WINDOW)
            .status();
        return Ok(());
    }
    let status = std::process::Command::new("reg")
        .args([
            "add",
            GPU_PREF_KEY,
            "/v",
            &exe,
            "/t",
            "REG_SZ",
            "/d",
            &format!("GpuPreference={};", mode),
            "/f",
        ])
        .creation_flags(CREATE_NO_WINDOW)
        .status()
        .map_err(|e| e.to_string())?;
    if status.success() {
        Ok(())
    } else {
        Err("写入注册表失败".into())
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    #[cfg(desktop)]
    if !desktop::ensure_single_instance() {
        return;
    }

    #[cfg(target_os = "windows")]
    setup_windows_identity();

    #[cfg(target_os = "windows")]
    apply_gpu_preference_env();

    let builder = tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_store::Builder::new().build());

    #[cfg(desktop)]
    let builder = builder.register_uri_scheme_protocol(
        local_media::PROTOCOL_SCHEME,
        local_media::handle_protocol,
    );

    #[cfg(desktop)]
    let builder = builder.manage(desktop::DesktopState::default());

    #[cfg(mobile)]
    let builder = builder.plugin(tauri_plugin_media_session::init());

    builder
        .setup(|app| {
            #[cfg(desktop)]
            desktop::setup(app)?;
            #[cfg(desktop)]
            local_media::setup(app.handle());
            #[cfg(desktop)]
            taskbar_lyrics::setup_hook();
            #[cfg(desktop)]
            plugin_runtime::setup(app);
            #[cfg(mobile)]
            {
                use tauri_plugin_media_session::MediaSessionExt;
                let _ = app.media_session().initialize();
            }
            let _ = app;
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            get_platform,
            #[cfg(desktop)]
            plugin_runtime::ncm_request,
            #[cfg(desktop)]
            plugin_runtime::plugin_list,
            #[cfg(desktop)]
            plugin_runtime::plugin_set_enabled,
            #[cfg(desktop)]
            plugin_runtime::plugin_reload,
            #[cfg(desktop)]
            plugin_runtime::plugin_call,
            #[cfg(desktop)]
            plugin_runtime::plugin_read_ui,
            #[cfg(desktop)]
            plugin_runtime::plugin_read_account_ui,
            #[cfg(desktop)]
            plugin_runtime::plugin_install,
            #[cfg(desktop)]
            desktop::set_close_to_tray,
            #[cfg(desktop)]
            desktop::set_tray_state,
            #[cfg(desktop)]
            desktop::get_autostart_enabled,
            #[cfg(desktop)]
            desktop::set_autostart_enabled,
            #[cfg(desktop)]
            taskbar_lyrics::sync_taskbar_lyrics,
            #[cfg(desktop)]
            local_media::register_local_paths,
            #[cfg(desktop)]
            local_media::scan_local_music,
            #[cfg(desktop)]
            local_media::read_local_bytes,
            #[cfg(desktop)]
            local_media::save_local_cover,
            #[cfg(desktop)]
            local_media::pick_local_music,
            #[cfg(desktop)]
            local_media::pick_local_file,
            #[cfg(not(desktop))]
            ncm_request,
            #[cfg(target_os = "windows")]
            list_gpus,
            #[cfg(target_os = "windows")]
            get_gpu_preference,
            #[cfg(target_os = "windows")]
            set_gpu_preference,
            #[cfg(mobile)]
            smtc_mobile::smtc_update,
            #[cfg(mobile)]
            smtc_mobile::smtc_clear
        ])
        .build(tauri::generate_context!())
        .expect("error while building tauri application")
        .run(|_app, _event| {
            #[cfg(desktop)]
            if let tauri::RunEvent::Exit = _event {
                plugin_runtime::shutdown(_app);
            }
        });
}
