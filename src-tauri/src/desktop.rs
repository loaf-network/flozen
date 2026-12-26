use std::sync::{
    atomic::{AtomicBool, Ordering},
    Mutex, OnceLock,
};
use tauri::{
    menu::{Menu, MenuItem, PredefinedMenuItem},
    tray::{MouseButton, MouseButtonState, TrayIcon, TrayIconBuilder, TrayIconEvent},
    App, AppHandle, Emitter, Manager, Wry, WindowEvent,
};

struct TrayState {
    track: MenuItem<Wry>,
    toggle: MenuItem<Wry>,
    tray: TrayIcon<Wry>,
}

#[derive(Default)]
pub struct DesktopState {
    close_to_tray: AtomicBool,
    tray: Mutex<Option<TrayState>>,
}

fn truncate_chars(value: &str, max: usize) -> String {
    if value.chars().count() <= max {
        return value.to_string();
    }
    let mut out: String = value.chars().take(max.saturating_sub(1)).collect();
    out.push('…');
    out
}

pub fn setup(app: &App) -> Result<(), Box<dyn std::error::Error>> {
    let track = MenuItem::with_id(app, "now-playing", "未在播放", false, None::<&str>)?;
    let show = MenuItem::with_id(app, "show", "显示主窗口", true, None::<&str>)?;
    let toggle = MenuItem::with_id(app, "toggle", "播放", true, None::<&str>)?;
    let prev = MenuItem::with_id(app, "prev", "上一首", true, None::<&str>)?;
    let next = MenuItem::with_id(app, "next", "下一首", true, None::<&str>)?;
    let separator = PredefinedMenuItem::separator(app)?;
    let separator_end = PredefinedMenuItem::separator(app)?;
    let quit = MenuItem::with_id(app, "quit", "退出 Flozen", true, None::<&str>)?;
    let menu = Menu::with_items(
        app,
        &[
            &track,
            &separator,
            &show,
            &toggle,
            &prev,
            &next,
            &separator_end,
            &quit,
        ],
    )?;

    let mut tray = TrayIconBuilder::with_id("flozen-tray")
        .menu(&menu)
        .show_menu_on_left_click(false)
        .tooltip("Flozen")
        .on_menu_event(|app, event| match event.id.as_ref() {
            "show" => show_main_window(app),
            "toggle" => emit_to_player(app, "flozen:tray-toggle"),
            "prev" => emit_to_player(app, "flozen:tray-prev"),
            "next" => emit_to_player(app, "flozen:tray-next"),
            "quit" => app.exit(0),
            _ => {}
        })
        .on_tray_icon_event(|tray, event| {
            if let TrayIconEvent::Click {
                button: MouseButton::Left,
                button_state: MouseButtonState::Up,
                ..
            } = event
            {
                show_main_window(tray.app_handle());
            }
        });

    if let Some(icon) = app.default_window_icon() {
        tray = tray.icon(icon.clone());
    }
    let tray_icon = tray.build(app)?;
    if let Some(state) = app.try_state::<DesktopState>() {
        if let Ok(mut guard) = state.tray.lock() {
            *guard = Some(TrayState {
                track,
                toggle,
                tray: tray_icon,
            });
        }
    }

    if let Some(window) = app.get_webview_window("main") {
        mark_main_window(&window);
        let app_handle = app.handle().clone();
        let hidden_window = window.clone();
        window.on_window_event(move |event| {
            if let WindowEvent::CloseRequested { api, .. } = event {
                let state = app_handle.state::<DesktopState>();
                if state.close_to_tray.load(Ordering::Relaxed) {
                    api.prevent_close();
                    let _ = hidden_window.hide();
                }
            }
        });
    }

    Ok(())
}

#[cfg(target_os = "windows")]
fn mark_main_window(window: &tauri::WebviewWindow) {
    use windows::{
        core::w,
        Win32::{
            Foundation::HANDLE,
            UI::WindowsAndMessaging::SetPropW,
        },
    };
    if let Ok(hwnd) = window.hwnd() {
        unsafe {
            let _ = SetPropW(
                hwnd,
                w!("FlozenMainWindow"),
                Some(HANDLE(1 as *mut core::ffi::c_void)),
            );
        }
    }
}

#[cfg(not(target_os = "windows"))]
fn mark_main_window(_window: &tauri::WebviewWindow) {}

/// 更新托盘菜单中的当前歌曲与播放状态。
#[tauri::command]
pub fn set_tray_state(
    app: AppHandle,
    title: Option<String>,
    artist: Option<String>,
    playing: bool,
) -> Result<(), String> {
    let state = app
        .try_state::<DesktopState>()
        .ok_or_else(|| "desktop state unavailable".to_string())?;
    let guard = state.tray.lock().map_err(|error| error.to_string())?;
    let Some(tray) = guard.as_ref() else {
        return Ok(());
    };
    let clean_title = title.as_deref().map(str::trim).filter(|v| !v.is_empty());
    let clean_artist = artist.as_deref().map(str::trim).filter(|v| !v.is_empty());
    let (track_text, tooltip) = match (clean_title, clean_artist) {
        (Some(title), Some(artist)) => (
            truncate_chars(&format!("{title} - {artist}"), 48),
            truncate_chars(&format!("Flozen · {title} - {artist}"), 80),
        ),
        (Some(title), None) => (
            truncate_chars(title, 48),
            truncate_chars(&format!("Flozen · {title}"), 80),
        ),
        _ => ("未在播放".to_string(), "Flozen".to_string()),
    };
    let _ = tray.track.set_text(track_text);
    let _ = tray.toggle.set_text(if playing { "暂停" } else { "播放" });
    let _ = tray.tray.set_tooltip(Some(tooltip.as_str()));
    Ok(())
}

/// Windows 下利用命名互斥量实现单实例：重复启动时唤起已有主窗口并直接退出。
#[cfg(target_os = "windows")]
pub fn ensure_single_instance() -> bool {
    use windows::{
        core::w,
        Win32::{
            Foundation::{GetLastError, ERROR_ALREADY_EXISTS},
            System::Threading::CreateMutexW,
        },
    };
    static MUTEX: OnceLock<isize> = OnceLock::new();
    let handle = unsafe { CreateMutexW(None, false, w!("Local\\FlozenSingleInstance")) };
    if unsafe { GetLastError() } == ERROR_ALREADY_EXISTS {
        activate_existing_window();
        return false;
    }
    if let Ok(handle) = handle {
        let _ = MUTEX.set(handle.0 as isize);
    }
    true
}

#[cfg(not(target_os = "windows"))]
pub fn ensure_single_instance() -> bool {
    true
}

#[cfg(target_os = "windows")]
fn activate_existing_window() {
    use windows::{
        core::{w, BOOL},
        Win32::{
            Foundation::{HWND, LPARAM},
            UI::WindowsAndMessaging::{
                EnumWindows, GetPropW, SetForegroundWindow, ShowWindow, SW_RESTORE,
            },
        },
    };

    unsafe extern "system" fn find_main_window(hwnd: HWND, lparam: LPARAM) -> BOOL {
        let found = &mut *(lparam.0 as *mut Option<HWND>);
        let prop = unsafe { GetPropW(hwnd, w!("FlozenMainWindow")) };
        if prop.0 as usize == 1 {
            *found = Some(hwnd);
            return BOOL(0);
        }
        BOOL(1)
    }

    let mut found: Option<HWND> = None;
    unsafe {
        let _ = EnumWindows(
            Some(find_main_window),
            LPARAM(&mut found as *mut Option<HWND> as isize),
        );
    }
    if let Some(hwnd) = found {
        unsafe {
            let _ = ShowWindow(hwnd, SW_RESTORE);
            let _ = SetForegroundWindow(hwnd);
        }
    }
}

fn emit_to_player(app: &AppHandle, event: &str) {
    let _ = app.emit(event, ());
}

fn show_main_window(app: &AppHandle) {
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.show();
        let _ = window.unminimize();
        let _ = window.set_focus();
    }
}

#[tauri::command]
pub fn set_close_to_tray(state: tauri::State<'_, DesktopState>, enabled: bool) {
    state.close_to_tray.store(enabled, Ordering::Relaxed);
}

#[tauri::command]
pub fn get_autostart_enabled() -> Result<bool, String> {
    autostart::is_enabled()
}

#[tauri::command]
pub fn set_autostart_enabled(enabled: bool) -> Result<(), String> {
    autostart::set_enabled(enabled)
}

mod autostart {
    #[cfg(any(target_os = "macos", target_os = "linux"))]
    use std::path::PathBuf;

    #[cfg(target_os = "windows")]
    pub fn is_enabled() -> Result<bool, String> {
        use std::os::windows::process::CommandExt;

        let status = std::process::Command::new("reg")
            .args([
                "query",
                r"HKCU\Software\Microsoft\Windows\CurrentVersion\Run",
                "/v",
                "Flozen",
            ])
            .creation_flags(super::CREATE_NO_WINDOW)
            .status()
            .map_err(|error| error.to_string())?;
        Ok(status.success())
    }

    #[cfg(target_os = "windows")]
    pub fn set_enabled(enabled: bool) -> Result<(), String> {
        use std::os::windows::process::CommandExt;

        if enabled {
            let exe = std::env::current_exe().map_err(|error| error.to_string())?;
            let value = format!("\"{}\"", exe.display());
            let status = std::process::Command::new("reg")
                .args([
                    "add",
                    r"HKCU\Software\Microsoft\Windows\CurrentVersion\Run",
                    "/v",
                    "Flozen",
                    "/t",
                    "REG_SZ",
                    "/d",
                    &value,
                    "/f",
                ])
                .creation_flags(super::CREATE_NO_WINDOW)
                .status()
                .map_err(|error| error.to_string())?;
            if status.success() {
                Ok(())
            } else {
                Err("写入开机启动项失败".to_string())
            }
        } else {
            let _ = std::process::Command::new("reg")
                .args([
                    "delete",
                    r"HKCU\Software\Microsoft\Windows\CurrentVersion\Run",
                    "/v",
                    "Flozen",
                    "/f",
                ])
                .creation_flags(super::CREATE_NO_WINDOW)
                .status();
            Ok(())
        }
    }

    #[cfg(target_os = "macos")]
    fn launch_agent_path() -> Result<PathBuf, String> {
        let home = std::env::var_os("HOME").ok_or_else(|| "无法读取 HOME 目录".to_string())?;
        Ok(PathBuf::from(home)
            .join("Library")
            .join("LaunchAgents")
            .join("com.loaf.network.flozen.plist"))
    }

    #[cfg(target_os = "macos")]
    fn xml_escape(value: &str) -> String {
        value
            .replace('&', "&amp;")
            .replace('<', "&lt;")
            .replace('>', "&gt;")
    }

    #[cfg(target_os = "macos")]
    pub fn is_enabled() -> Result<bool, String> {
        Ok(launch_agent_path()?.is_file())
    }

    #[cfg(target_os = "macos")]
    pub fn set_enabled(enabled: bool) -> Result<(), String> {
        let path = launch_agent_path()?;
        if !enabled {
            if path.exists() {
                std::fs::remove_file(&path).map_err(|error| error.to_string())?;
            }
            return Ok(());
        }
        let exe = std::env::current_exe().map_err(|error| error.to_string())?;
        if let Some(parent) = path.parent() {
            std::fs::create_dir_all(parent).map_err(|error| error.to_string())?;
        }
        let content = format!(
            r#"<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
    <key>Label</key>
    <string>com.loaf.network.flozen</string>
    <key>ProgramArguments</key>
    <array>
        <string>{}</string>
    </array>
    <key>RunAtLoad</key>
    <true/>
</dict>
</plist>
"#,
            xml_escape(&exe.display().to_string())
        );
        std::fs::write(path, content).map_err(|error| error.to_string())
    }

    #[cfg(target_os = "linux")]
    fn desktop_entry_path() -> Result<PathBuf, String> {
        let base = std::env::var_os("XDG_CONFIG_HOME")
            .map(PathBuf::from)
            .or_else(|| {
                std::env::var_os("HOME").map(|home| PathBuf::from(home).join(".config"))
            })
            .ok_or_else(|| "无法读取配置目录".to_string())?;
        Ok(base
            .join("autostart")
            .join("com.loaf.network.flozen.desktop"))
    }

    #[cfg(target_os = "linux")]
    pub fn is_enabled() -> Result<bool, String> {
        Ok(desktop_entry_path()?.is_file())
    }

    #[cfg(target_os = "linux")]
    pub fn set_enabled(enabled: bool) -> Result<(), String> {
        let path = desktop_entry_path()?;
        if !enabled {
            if path.exists() {
                std::fs::remove_file(&path).map_err(|error| error.to_string())?;
            }
            return Ok(());
        }
        let exe = std::env::current_exe().map_err(|error| error.to_string())?;
        if let Some(parent) = path.parent() {
            std::fs::create_dir_all(parent).map_err(|error| error.to_string())?;
        }
        let content = format!(
            "[Desktop Entry]\nType=Application\nName=Flozen\nExec=\"{}\"\nX-GNOME-Autostart-enabled=true\n",
            exe.display()
        );
        std::fs::write(path, content).map_err(|error| error.to_string())
    }

    #[cfg(not(any(target_os = "windows", target_os = "macos", target_os = "linux")))]
    pub fn is_enabled() -> Result<bool, String> {
        Ok(false)
    }

    #[cfg(not(any(target_os = "windows", target_os = "macos", target_os = "linux")))]
    pub fn set_enabled(_enabled: bool) -> Result<(), String> {
        Err("当前平台暂不支持开机自启".to_string())
    }
}

#[cfg(target_os = "windows")]
const CREATE_NO_WINDOW: u32 = 0x0800_0000;
