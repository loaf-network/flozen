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
    offset_x: i32,
    offset_y: i32,
    height: u32,
) -> Result<TaskbarLyricsSync, String> {
    imp::sync(&app, visible, &position, width, offset_x, offset_y, height)
}

#[cfg(not(target_os = "windows"))]
pub fn setup_hook() {}

#[cfg(target_os = "windows")]
pub fn setup_hook() {
    imp::setup_hook();
}

#[cfg(target_os = "windows")]
mod imp {
    use super::TaskbarLyricsSync;
    use std::sync::atomic::{AtomicBool, AtomicIsize, Ordering};
    use tauri::{AppHandle, Manager};
    use windows::{
        core::{w, BOOL, PCWSTR},
        Win32::{
            Foundation::{HWND, LPARAM, ERROR_SUCCESS, RECT},
            Graphics::Gdi::{
                GetMonitorInfoW, MonitorFromWindow, MONITORINFO, MONITOR_DEFAULTTONEAREST,
            },
            System::Registry::{RegGetValueW, HKEY_CURRENT_USER, RRF_RT_REG_DWORD},
            UI::{
                Accessibility::{SetWinEventHook, HWINEVENTHOOK},
                WindowsAndMessaging::{
                    EnumChildWindows, FindWindowW, GetClassNameW, GetForegroundWindow, GetWindow,
                    GetWindowRect, IsWindowVisible, SetWindowPos, ShowWindow, EVENT_OBJECT_REORDER,
                    EVENT_SYSTEM_FOREGROUND, GW_HWNDPREV, HWND_TOPMOST, SW_HIDE, SWP_NOACTIVATE,
                    SWP_NOMOVE, SWP_NOSIZE, SWP_SHOWWINDOW, SW_SHOWNOACTIVATE,
                    WINEVENT_OUTOFCONTEXT, WINEVENT_SKIPOWNPROCESS,
                },
            },
        },
    };

    static LYRICS_HWND: AtomicIsize = AtomicIsize::new(0);
    static TRAY_HWND: AtomicIsize = AtomicIsize::new(0);
    static HOOK_READY: AtomicBool = AtomicBool::new(false);

    fn hwnd_from_raw(raw: isize) -> HWND {
        HWND(raw as *mut core::ffi::c_void)
    }

    #[derive(Default)]
    struct TaskbarAreas {
        icon_left: Option<i32>,
        icon_right: Option<i32>,
        tray_left: Option<i32>,
    }

    #[derive(Clone, Copy)]
    struct LyricsLayout {
        x: i32,
        y: i32,
        width: i32,
        height: i32,
    }

    fn hide_window(window: &tauri::WebviewWindow) {
        LYRICS_HWND.store(0, Ordering::Relaxed);
        if let Ok(hwnd) = window.hwnd() {
            unsafe {
                let _ = ShowWindow(hwnd, SW_HIDE);
            }
        }
    }

    fn is_window_above(lyrics: HWND, tray: HWND) -> bool {
        let mut current = unsafe { GetWindow(tray, GW_HWNDPREV).ok() };
        let mut guard = 0;
        while let Some(hwnd) = current {
            if hwnd == lyrics {
                return true;
            }
            guard += 1;
            if guard >= 512 {
                break;
            }
            current = unsafe { GetWindow(hwnd, GW_HWNDPREV).ok() };
        }
        false
    }

    unsafe extern "system" fn on_win_event(
        _hook: HWINEVENTHOOK,
        event: u32,
        _hwnd: HWND,
        _id_object: i32,
        _id_child: i32,
        _event_thread: u32,
        _event_time: u32,
    ) {
        if event != EVENT_SYSTEM_FOREGROUND && event != EVENT_OBJECT_REORDER {
            return;
        }
        let lyrics_raw = LYRICS_HWND.load(Ordering::Relaxed);
        let tray_raw = TRAY_HWND.load(Ordering::Relaxed);
        if lyrics_raw == 0 || tray_raw == 0 {
            return;
        }
        let lyrics = hwnd_from_raw(lyrics_raw);
        let tray = hwnd_from_raw(tray_raw);
        if foreground_covers_monitor(tray) {
            let _ = ShowWindow(lyrics, SW_HIDE);
            return;
        }
        if is_window_above(lyrics, tray) {
            return;
        }
        // 任务栏被点击激活或自身重排到 topmost 顶端后，立即把歌词层抬回任务栏上方，
        // 避免先被任务栏盖住再等轮询恢复导致的闪现。
        let _ = unsafe {
            SetWindowPos(
                lyrics,
                Some(HWND_TOPMOST),
                0,
                0,
                0,
                0,
                SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE | SWP_SHOWWINDOW,
            )
        };
    }

    pub fn setup_hook() {
        if HOOK_READY.swap(true, Ordering::Relaxed) {
            return;
        }
        unsafe {
            let _ = SetWinEventHook(
                EVENT_SYSTEM_FOREGROUND,
                EVENT_SYSTEM_FOREGROUND,
                None,
                Some(on_win_event),
                0,
                0,
                WINEVENT_OUTOFCONTEXT | WINEVENT_SKIPOWNPROCESS,
            );
            let _ = SetWinEventHook(
                EVENT_OBJECT_REORDER,
                EVENT_OBJECT_REORDER,
                None,
                Some(on_win_event),
                0,
                0,
                WINEVENT_OUTOFCONTEXT | WINEVENT_SKIPOWNPROCESS,
            );
        }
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

    unsafe extern "system" fn collect_taskbar_child(child: HWND, lparam: LPARAM) -> BOOL {
        let areas = &mut *(lparam.0 as *mut TaskbarAreas);
        let mut class_buf = [0u16; 64];
        let len = unsafe { GetClassNameW(child, &mut class_buf) };
        let class = String::from_utf16_lossy(
            &class_buf[..len.clamp(0, class_buf.len() as i32) as usize],
        );
        // 已知任务栏部件即使当前被 XAML 合成层隐藏（例如 Start 子窗口）也保留其占位矩形，
        // 避免把歌词放到开始按钮上方。
        if !matches!(
            class.as_str(),
            "TrayNotifyWnd" | "Start" | "ReBarWindow32" | "MSTaskSwWClass" | "MSTaskListWClass"
        ) {
            return BOOL(1);
        }
        let mut rect = RECT::default();
        if unsafe { GetWindowRect(child, &mut rect) }.is_err()
            || rect.right <= rect.left
            || rect.bottom <= rect.top
        {
            return BOOL(1);
        }
        match class.as_str() {
            "TrayNotifyWnd" => {
                areas.tray_left = Some(rect.left);
            }
            _ => {
                areas.icon_left = Some(areas.icon_left.map_or(rect.left, |v| v.min(rect.left)));
                areas.icon_right =
                    Some(areas.icon_right.map_or(rect.right, |v| v.max(rect.right)));
            }
        }
        BOOL(1)
    }

    fn collect_taskbar_areas(tray: HWND) -> TaskbarAreas {
        let mut areas = TaskbarAreas::default();
        unsafe {
            let _ = EnumChildWindows(
                Some(tray),
                Some(collect_taskbar_child),
                LPARAM(&mut areas as *mut TaskbarAreas as isize),
            );
        }
        areas
    }

    fn foreground_covers_monitor(tray: HWND) -> bool {
        let fg = unsafe { GetForegroundWindow() };
        if fg.0.is_null() || fg == tray {
            return false;
        }
        let mut class_buf = [0u16; 64];
        let len = unsafe { GetClassNameW(fg, &mut class_buf) };
        let class = String::from_utf16_lossy(
            &class_buf[..len.clamp(0, class_buf.len() as i32) as usize],
        );
        if matches!(
            class.as_str(),
            "Shell_TrayWnd"
                | "Shell_SecondaryTrayWnd"
                | "Progman"
                | "WorkerW"
                | "Windows.UI.Core.CoreWindow"
                | "XamlExplorerHostIslandWindow"
        ) {
            return false;
        }
        let mut rect = RECT::default();
        if unsafe { GetWindowRect(fg, &mut rect) }.is_err() {
            return false;
        }
        let monitor = unsafe { MonitorFromWindow(tray, MONITOR_DEFAULTTONEAREST) };
        if monitor.0.is_null() {
            return false;
        }
        let mut info = MONITORINFO {
            cbSize: std::mem::size_of::<MONITORINFO>() as u32,
            ..Default::default()
        };
        if !unsafe { GetMonitorInfoW(monitor, &mut info) }.as_bool() {
            return false;
        }
        let mon = info.rcMonitor;
        rect.left <= mon.left + 1
            && rect.top <= mon.top + 1
            && rect.right >= mon.right - 1
            && rect.bottom >= mon.bottom - 1
    }

    fn monitor_rect(window: HWND) -> Option<RECT> {
        let monitor = unsafe { MonitorFromWindow(window, MONITOR_DEFAULTTONEAREST) };
        if monitor.0.is_null() {
            return None;
        }
        let mut info = MONITORINFO {
            cbSize: std::mem::size_of::<MONITORINFO>() as u32,
            ..Default::default()
        };
        if !unsafe { GetMonitorInfoW(monitor, &mut info) }.as_bool() {
            return None;
        }
        Some(info.rcMonitor)
    }

    fn compute_layout(
        taskbar: &RECT,
        areas: &TaskbarAreas,
        monitor: &RECT,
        scale: f64,
        position: &str,
        width: u32,
        height: u32,
        offset_x: i32,
        offset_y: i32,
    ) -> Option<LyricsLayout> {
        let taskbar_width = taskbar.right - taskbar.left;
        let taskbar_height = taskbar.bottom - taskbar.top;
        let screen_width = monitor.right - monitor.left;
        let screen_height = monitor.bottom - monitor.top;
        if taskbar_width <= 0 || taskbar_height <= 0 || screen_width <= 0 || screen_height <= 0 {
            return None;
        }

        let margin = (8.0 * scale).round() as i32;
        let min_segment = (120.0 * scale).round() as i32;
        let content_left = taskbar.left + margin;
        let content_right = areas.tray_left.unwrap_or(taskbar.right) - margin;
        let requested = ((width.clamp(120, 1200) as f64) * scale).round() as i32;
        let target_width = requested.min(screen_width).max(1);
        let target_height = if height == 0 {
            taskbar_height
        } else {
            ((height.clamp(16, 120) as f64) * scale).round() as i32
        }
        .min(screen_height)
        .max(1);

        let has_icons = matches!((areas.icon_left, areas.icon_right), (Some(left), Some(right)) if right > left);

        let (left_seg, right_seg) = if has_icons {
            let icon_left = areas.icon_left.unwrap_or(content_right);
            let icon_right = areas.icon_right.unwrap_or(content_left);
            let left_end = (icon_left - margin).min(content_right);
            let right_start = (icon_right + margin).max(content_left);
            (
                (left_end - content_left >= min_segment).then_some((content_left, left_end)),
                (content_right - right_start >= min_segment).then_some((right_start, content_right)),
            )
        } else {
            (
                (content_right - content_left >= min_segment)
                    .then_some((content_left, content_right)),
                None,
            )
        };

        // 先用空白区作为默认锚点（保持默认不挡图标）；X/Y 偏移可越过锚点自由定位，最终只受屏幕边界限制。
        let picked = match position {
            "left" => left_seg.or(right_seg).map(|seg| (seg.0, seg.1, "left")),
            "center" => match (left_seg, right_seg) {
                (Some(left), Some(right)) => {
                    if right.1 - right.0 >= left.1 - left.0 {
                        Some((right.0, right.1, "center"))
                    } else {
                        Some((left.0, left.1, "center"))
                    }
                }
                (Some(left), None) => Some((left.0, left.1, "center")),
                (None, Some(right)) => Some((right.0, right.1, "center")),
                (None, None) => None,
            },
            _ => right_seg.or(left_seg).map(|seg| (seg.0, seg.1, "right")),
        };
        let (seg_left, seg_right, align) = picked.unwrap_or_else(|| {
            let align = if position == "left" {
                "left"
            } else if position == "center" {
                "center"
            } else {
                "right"
            };
            (taskbar.left, taskbar.right, align)
        });

        let seg_width = (seg_right - seg_left).max(1);
        let base_x = match align {
            "left" => seg_left,
            "center" => seg_left + (seg_width - target_width) / 2,
            _ => seg_right - target_width,
        };
        let x = base_x + (offset_x as f64 * scale).round() as i32;
        let max_x = (monitor.right - target_width).max(monitor.left);
        let x = x.clamp(monitor.left, max_x);

        let y = taskbar.top + (offset_y as f64 * scale).round() as i32;
        let max_y = (monitor.bottom - target_height).max(monitor.top);
        let y = y.clamp(monitor.top, max_y);

        Some(LyricsLayout {
            x,
            y,
            width: target_width,
            height: target_height,
        })
    }

    pub fn sync(
        app: &AppHandle,
        visible: bool,
        position: &str,
        width: u32,
        offset_x: i32,
        offset_y: i32,
        height: u32,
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

        let tray = match unsafe { FindWindowW(w!("Shell_TrayWnd"), PCWSTR::null()) } {
            Ok(tray) => tray,
            Err(_) => {
                hide_window(&window);
                return Ok(TaskbarLyricsSync {
                    supported: true,
                    shown: false,
                    theme_light,
                });
            }
        };
        let mut taskbar = RECT::default();
        if !unsafe { IsWindowVisible(tray) }.as_bool()
            || unsafe { GetWindowRect(tray, &mut taskbar) }.is_err()
        {
            hide_window(&window);
            return Ok(TaskbarLyricsSync {
                supported: true,
                shown: false,
                theme_light,
            });
        }

        let scale = window.scale_factor().unwrap_or(1.0);
        let taskbar_width = taskbar.right - taskbar.left;
        let taskbar_height = taskbar.bottom - taskbar.top;
        // 自动隐藏时任务栏高度会收缩到几个像素；全屏应用覆盖整个屏幕时同样隐藏歌词层。
        if taskbar_height < (16.0 * scale).round() as i32
            || taskbar_width <= 0
            || foreground_covers_monitor(tray)
        {
            hide_window(&window);
            return Ok(TaskbarLyricsSync {
                supported: true,
                shown: false,
                theme_light,
            });
        }

        let areas = collect_taskbar_areas(tray);
        let monitor = monitor_rect(tray).unwrap_or(taskbar);
        let Some(layout) = compute_layout(
            &taskbar, &areas, &monitor, scale, position, width, height, offset_x, offset_y,
        ) else {
            hide_window(&window);
            return Ok(TaskbarLyricsSync {
                supported: true,
                shown: false,
                theme_light,
            });
        };

        let hwnd = match window.hwnd() {
            Ok(hwnd) => hwnd,
            Err(_) => {
                hide_window(&window);
                return Ok(TaskbarLyricsSync {
                    supported: true,
                    shown: false,
                    theme_light,
                });
            }
        };

        // 事件钩子依赖最新窗口句柄；放在顶部显示前刷新，隐藏时由 hide_window 清空。
        LYRICS_HWND.store(hwnd.0 as isize, Ordering::Relaxed);
        TRAY_HWND.store(tray.0 as isize, Ordering::Relaxed);

        let mut current = RECT::default();
        let rect_ok = unsafe { GetWindowRect(hwnd, &mut current) }.is_ok();
        let currently_visible = unsafe { IsWindowVisible(hwnd) }.as_bool();
        let geometry_changed = !rect_ok
            || current.left != layout.x
            || current.top != layout.y
            || current.right - current.left != layout.width
            || current.bottom - current.top != layout.height;

        if geometry_changed || !currently_visible {
            let _ = window.set_ignore_cursor_events(true);
            let _ = window.set_focusable(false);
            let _ = window.set_skip_taskbar(true);
            unsafe {
                SetWindowPos(
                    hwnd,
                    Some(HWND_TOPMOST),
                    layout.x,
                    layout.y,
                    layout.width,
                    layout.height,
                    SWP_NOACTIVATE | SWP_SHOWWINDOW,
                )
                .map_err(|error| error.to_string())?;
                let _ = ShowWindow(hwnd, SW_SHOWNOACTIVATE);
            }
        } else if !is_window_above(hwnd, tray) {
            // 事件钩子未覆盖到的场景下由轮询兜底，确保歌词层始终位于任务栏上方。
            let _ = unsafe {
                SetWindowPos(
                    hwnd,
                    Some(HWND_TOPMOST),
                    0,
                    0,
                    0,
                    0,
                    SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE | SWP_SHOWWINDOW,
                )
            };
        }

        Ok(TaskbarLyricsSync {
            supported: true,
            shown: true,
            theme_light,
        })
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
        _offset_x: i32,
        _offset_y: i32,
        _height: u32,
    ) -> Result<TaskbarLyricsSync, String> {
        Ok(TaskbarLyricsSync {
            supported: false,
            shown: false,
            theme_light: false,
        })
    }
}
