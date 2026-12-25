use std::sync::atomic::{AtomicBool, Ordering};
use tauri::{
    menu::{Menu, MenuItem, PredefinedMenuItem},
    tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent},
    App, AppHandle, Emitter, Manager, WindowEvent,
};

#[derive(Default)]
pub struct DesktopState {
    close_to_tray: AtomicBool,
}

pub fn setup(app: &App) -> Result<(), Box<dyn std::error::Error>> {
    let show = MenuItem::with_id(app, "show", "显示主窗口", true, None::<&str>)?;
    let toggle = MenuItem::with_id(app, "toggle", "播放 / 暂停", true, None::<&str>)?;
    let prev = MenuItem::with_id(app, "prev", "上一首", true, None::<&str>)?;
    let next = MenuItem::with_id(app, "next", "下一首", true, None::<&str>)?;
    let separator = PredefinedMenuItem::separator(app)?;
    let quit = MenuItem::with_id(app, "quit", "退出 Flozen", true, None::<&str>)?;
    let menu = Menu::with_items(app, &[&show, &toggle, &prev, &next, &separator, &quit])?;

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
    tray.build(app)?;

    if let Some(window) = app.get_webview_window("main") {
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
