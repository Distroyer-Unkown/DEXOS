use std::sync::atomic::{AtomicBool, Ordering};
use std::time::{Duration, Instant};
use tauri::{AppHandle, Emitter, LogicalPosition, LogicalSize, Manager};

#[cfg(windows)]
use windows::Win32::Foundation::POINT;
#[cfg(windows)]
use windows::Win32::UI::WindowsAndMessaging::GetCursorPos;

const TASKBAR_WINDOW_WIDTH: f64 = 760.0;
const TASKBAR_WINDOW_HEIGHT: f64 = 116.0;
const BOTTOM_TRIGGER_PX: f64 = 5.0;
const TRIGGER_HALF_W: f64 = 240.0;
const EXPANDED_HALF_W: f64 = 360.0;
const EXPANDED_H: f64 = 108.0;

static TASKBAR_ENABLED: AtomicBool = AtomicBool::new(true);

pub fn position_taskbar(app: &AppHandle) {
    let Some(window) = app.get_webview_window("taskbar") else {
        return;
    };

    let _ = window.set_size(LogicalSize::new(TASKBAR_WINDOW_WIDTH, TASKBAR_WINDOW_HEIGHT));

    if let Ok(Some(monitor)) = window.primary_monitor() {
        let scale = monitor.scale_factor();
        let mon_x = monitor.position().x as f64 / scale;
        let mon_y = monitor.position().y as f64 / scale;
        let mon_w = monitor.size().width as f64 / scale;
        let mon_h = monitor.size().height as f64 / scale;
        let x = mon_x + ((mon_w - TASKBAR_WINDOW_WIDTH) / 2.0).max(0.0);
        let y = mon_y + (mon_h - TASKBAR_WINDOW_HEIGHT).max(0.0);
        let _ = window.set_position(LogicalPosition::new(x, y));
    }

    let _ = window.set_ignore_cursor_events(true);
}

pub fn start_taskbar_cursor_watcher(app: AppHandle) {
    #[cfg(windows)]
    std::thread::spawn(move || {
        let mut is_expanded = false;
        let mut leave_since: Option<Instant> = None;
        let mut cached_mon: Option<(f64, f64, f64, f64, Instant)> = None;

        loop {
            if !TASKBAR_ENABLED.load(Ordering::Relaxed) {
                if is_expanded {
                    is_expanded = false;
                    if let Some(window) = app.get_webview_window("taskbar") {
                        let _ = window.set_ignore_cursor_events(true);
                        let _ = window.emit("taskbar-expand", false);
                    }
                }
                std::thread::sleep(Duration::from_millis(250));
                continue;
            }

            std::thread::sleep(Duration::from_millis(if is_expanded { 16 } else { 32 }));

            let Some(window) = app.get_webview_window("taskbar") else {
                continue;
            };

            let (mon_x, mon_y, mon_w, mon_h, scale) = {
                let needs_refresh = cached_mon
                    .map(|(_, _, _, _, t)| t.elapsed() >= Duration::from_secs(5))
                    .unwrap_or(true);
                if needs_refresh {
                    let Ok(Some(monitor)) = window.primary_monitor() else {
                        continue;
                    };
                    let sc = monitor.scale_factor();
                    let mx = monitor.position().x as f64 / sc;
                    let my = monitor.position().y as f64 / sc;
                    let mw = monitor.size().width as f64 / sc;
                    let mh = monitor.size().height as f64 / sc;
                    cached_mon = Some((mx, my, mw, mh, Instant::now()));
                    (mx, my, mw, mh, sc)
                } else {
                    let (mx, my, mw, mh, _) = cached_mon.unwrap();
                    let sc = window.scale_factor().unwrap_or(1.0);
                    (mx, my, mw, mh, sc)
                }
            };

            let mut pt = POINT::default();
            if unsafe { GetCursorPos(&mut pt) }.is_err() {
                continue;
            }

            let center_x = mon_x + mon_w / 2.0;
            let bottom_edge = mon_y + mon_h;
            let cur_x = pt.x as f64 / scale;
            let cur_y = pt.y as f64 / scale;
            let dist_x = (cur_x - center_x).abs();

            if !is_expanded {
                if cur_y >= bottom_edge - BOTTOM_TRIGGER_PX
                    && cur_y <= bottom_edge + 2.0
                    && dist_x <= TRIGGER_HALF_W
                {
                    is_expanded = true;
                    leave_since = None;
                    let _ = window.set_ignore_cursor_events(false);
                    let _ = window.emit("taskbar-expand", true);
                }
            } else {
                let inside = cur_y >= bottom_edge - EXPANDED_H
                    && cur_y <= bottom_edge + 2.0
                    && dist_x <= EXPANDED_HALF_W;
                if inside {
                    leave_since = None;
                } else {
                    let now = Instant::now();
                    let started = *leave_since.get_or_insert(now);
                    if now.duration_since(started) >= Duration::from_millis(260) {
                        is_expanded = false;
                        leave_since = None;
                        let _ = window.emit("taskbar-expand", false);
                        std::thread::sleep(Duration::from_millis(240));
                        let _ = window.set_ignore_cursor_events(true);
                    }
                }
            }
        }
    });

    #[cfg(not(windows))]
    {
        let _ = app;
    }
}

#[tauri::command]
pub fn set_taskbar_visible(app: AppHandle, visible: bool) -> bool {
    TASKBAR_ENABLED.store(visible, Ordering::Relaxed);
    let Some(window) = app.get_webview_window("taskbar") else {
        return false;
    };
    if visible {
        position_taskbar(&app);
        let _ = window.show();
    } else {
        let _ = window.hide();
    }
    window.is_visible().unwrap_or(visible)
}

#[tauri::command]
pub fn is_taskbar_visible(app: AppHandle) -> bool {
    app.get_webview_window("taskbar")
        .and_then(|w| w.is_visible().ok())
        .unwrap_or(false)
}
