use serde::Serialize;
use tauri::AppHandle;

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TaskbarLyricsSync {
    pub supported: bool,
    pub shown: bool,
    pub theme_light: bool,
}

#[tauri::command]
pub fn sync_taskbar_lyrics(
    app: AppHandle,
    visible: bool,
    position: String,
    width: u32,
) -> Result<TaskbarLyricsSync, String> {
    imp::sync(&app, visible, &position, width)
}

#[cfg(target_os = "windows")]
mod imp {
    use super::TaskbarLyricsSync;
    use tauri::{AppHandle, Manager, PhysicalPosition, PhysicalSize};
    use windows::{
        core::{w, PCWSTR},
        Win32::{
            Foundation::{HWND, ERROR_SUCCESS, RECT},
            System::Registry::{RegGetValueW, HKEY_CURRENT_USER, RRF_RT_REG_DWORD},
            UI::WindowsAndMessaging::{
                FindWindowExW, FindWindowW, GetWindowRect, SetWindowPos, ShowWindow, HWND_TOPMOST,
                SW_HIDE, SWP_NOACTIVATE, SWP_SHOWWINDOW, SW_SHOWNOACTIVATE,
            },
        },
    };

    fn hide_window(window: &tauri::WebviewWindow) {
        if let Ok(hwnd) = window.hwnd() {
            unsafe {
                let _ = ShowWindow(hwnd, SW_HIDE);
            }
        }
    }

    fn find_window_rect(class: PCWSTR, parent: Option<HWND>) -> Option<RECT> {
        let hwnd = match parent {
            Some(parent) => unsafe {
                FindWindowExW(Some(parent), None, class, PCWSTR::null())
                    .or_else(|_| FindWindowW(class, PCWSTR::null()))
            }
            .ok()?,
            None => unsafe { FindWindowW(class, PCWSTR::null()).ok()? },
        };
        let mut rect = RECT::default();
        unsafe { GetWindowRect(hwnd, &mut rect) }.ok()?;
        (rect.right > rect.left && rect.bottom > rect.top).then_some(rect)
    }

    fn taskbar_theme_light() -> bool {
        let mut value: u32 = 0;
        let mut size = std::mem::size_of::<u32>() as u32;
        let status = unsafe {
            RegGetValueW(
                HKEY_CURRENT_USER,
                w!("Software\\Microsoft\\Windows\\CurrentVersion\\Themes\\Personalize"),
                w!("SystemUsesLightTheme"),
                RRF_RT_REG_DWORD,
                None,
                Some(&mut value as *mut u32 as *mut core::ffi::c_void),
                Some(&mut size),
            )
        };
        status == ERROR_SUCCESS && value != 0
    }

    pub fn sync(
        app: &AppHandle,
        visible: bool,
        position: &str,
        width: u32,
    ) -> Result<TaskbarLyricsSync, String> {
        let window = app
            .get_webview_window("taskbar-lyrics")
            .ok_or_else(|| "任务栏歌词窗口尚未创建".to_string())?;
        let theme_light = taskbar_theme_light();
        if !visible {
            hide_window(&window);
            return Ok(TaskbarLyricsSync {
                supported: true,
                shown: false,
                theme_light,
            });
        }

        let taskbar = match find_window_rect(w!("Shell_TrayWnd"), None) {
            Some(rect) => rect,
            None => {
                hide_window(&window);
                return Ok(TaskbarLyricsSync {
                    supported: true,
                    shown: false,
                    theme_light,
                });
            }
        };
        let scale = window.scale_factor().unwrap_or(1.0);
        let taskbar_width = taskbar.right - taskbar.left;
        let taskbar_height = taskbar.bottom - taskbar.top;
        // 自动隐藏时任务栏高度会收缩到几个像素，此时不显示歌词层。
        if taskbar_height < (16.0 * scale).round() as i32 || taskbar_width <= 0 {
            hide_window(&window);
            return Ok(TaskbarLyricsSync {
                supported: true,
                shown: false,
                theme_light,
            });
        }

        let logical_width = width.clamp(200, 1200) as i32;
        let mut target_width = ((logical_width as f64) * scale).round() as i32;
        let max_width = ((taskbar_width as f64) * 0.7).round() as i32;
        if target_width > max_width {
            target_width = max_width.max(1);
        }
        let target_height = taskbar_height;
        let gap = (8.0 * scale).round() as i32;

        let mut x = match position {
            "left" => taskbar.left + (12.0 * scale).round() as i32,
            "center" => taskbar.left + (taskbar_width - target_width) / 2,
            _ => {
                let anchor = find_window_rect(
                    w!("TrayNotifyWnd"),
                    find_hwnd(w!("Shell_TrayWnd")),
                )
                .map(|rect| rect.left)
                .unwrap_or_else(|| taskbar.right - (220.0 * scale).round() as i32);
                anchor - gap - target_width
            }
        };
        let min_x = taskbar.left + (4.0 * scale).round() as i32;
        let max_x = taskbar.right - target_width - (4.0 * scale).round() as i32;
        if max_x >= min_x {
            x = x.clamp(min_x, max_x);
        }
        let y = taskbar.top;

        let _ = window.set_ignore_cursor_events(true);
        let _ = window.set_focusable(false);
        let _ = window.set_skip_taskbar(true);

        match window.hwnd() {
            Ok(hwnd) => unsafe {
                SetWindowPos(
                    hwnd,
                    Some(HWND_TOPMOST),
                    x,
                    y,
                    target_width,
                    target_height,
                    SWP_NOACTIVATE | SWP_SHOWWINDOW,
                )
                .map_err(|error| error.to_string())?;
                let _ = ShowWindow(hwnd, SW_SHOWNOACTIVATE);
            },
            Err(_) => {
                window
                    .set_position(PhysicalPosition::new(x, y))
                    .map_err(|error| error.to_string())?;
                window
                    .set_size(PhysicalSize::new(target_width as u32, target_height as u32))
                    .map_err(|error| error.to_string())?;
                window
                    .set_always_on_top(true)
                    .map_err(|error| error.to_string())?;
                let _ = window.show();
            }
        }

        Ok(TaskbarLyricsSync {
            supported: true,
            shown: true,
            theme_light,
        })
    }

    fn find_hwnd(class: PCWSTR) -> Option<HWND> {
        unsafe { FindWindowW(class, PCWSTR::null()).ok() }
    }
}

#[cfg(not(target_os = "windows"))]
mod imp {
    use super::TaskbarLyricsSync;
    use tauri::AppHandle;

    pub fn sync(
        _app: &AppHandle,
        _visible: bool,
        _position: &str,
        _width: u32,
    ) -> Result<TaskbarLyricsSync, String> {
        Ok(TaskbarLyricsSync {
            supported: false,
            shown: false,
            theme_light: false,
        })
    }
}
