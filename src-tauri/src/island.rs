use serde::Serialize;
use std::sync::{
    atomic::{AtomicBool, Ordering},
    Mutex,
};
use std::time::{Duration, Instant};
use tauri::{AppHandle, Emitter, LogicalPosition, LogicalSize, Manager};

#[cfg(windows)]
use windows::{
    Media::Control::{
        GlobalSystemMediaTransportControlsSessionManager,
        GlobalSystemMediaTransportControlsSessionPlaybackStatus,
    },
    Win32::Foundation::{FILETIME, POINT},
    Win32::System::SystemInformation::{GlobalMemoryStatusEx, MEMORYSTATUSEX},
    Win32::System::Threading::GetSystemTimes,
    Win32::UI::WindowsAndMessaging::GetCursorPos,
};

const ISLAND_WINDOW_WIDTH: f64 = 468.0;
const ISLAND_WINDOW_HEIGHT: f64 = 216.0;
const TOP_TRIGGER_Y: f64 = 5.0;
const TOP_TRIGGER_HALF_W: f64 = 135.0;
const EXPANDED_HALF_W: f64 = 212.0;
const EXPANDED_H: f64 = 180.0;

static ISLAND_ENABLED: AtomicBool = AtomicBool::new(true);

#[derive(Default)]
pub struct CpuState {
    prev_idle: u64,
    prev_kernel: u64,
    prev_user: u64,
}

pub struct TelemetryState(pub Mutex<CpuState>);

#[derive(Serialize)]
pub struct MediaStatus {
    pub has_session: bool,
    pub title: String,
    pub artist: String,
    pub is_playing: bool,
}

#[derive(Serialize)]
pub struct QuickTelemetry {
    pub cpu_percent: u8,
    pub ram_percent: u8,
}

#[cfg(windows)]
fn filetime_to_u64(ft: FILETIME) -> u64 {
    ((ft.dwHighDateTime as u64) << 32) | (ft.dwLowDateTime as u64)
}

#[tauri::command]
pub fn get_quick_telemetry(state: tauri::State<'_, TelemetryState>) -> QuickTelemetry {
    #[cfg(windows)]
    {
        let mut cpu_percent: u8 = 0;
        let mut idle = FILETIME::default();
        let mut kernel = FILETIME::default();
        let mut user = FILETIME::default();

        if unsafe { GetSystemTimes(Some(&mut idle), Some(&mut kernel), Some(&mut user)) }.is_ok() {
            let idle_u = filetime_to_u64(idle);
            let kernel_u = filetime_to_u64(kernel);
            let user_u = filetime_to_u64(user);

            if let Ok(mut prev) = state.0.lock() {
                if prev.prev_kernel > 0 || prev.prev_user > 0 {
                    let idle_diff = idle_u.saturating_sub(prev.prev_idle);
                    let total_diff = kernel_u
                        .saturating_sub(prev.prev_kernel)
                        .saturating_add(user_u.saturating_sub(prev.prev_user));

                    if total_diff > 0 {
                        let busy = total_diff.saturating_sub(idle_diff);
                        cpu_percent = ((busy * 100) / total_diff).min(100) as u8;
                    }
                }
                prev.prev_idle = idle_u;
                prev.prev_kernel = kernel_u;
                prev.prev_user = user_u;
            }
        }

        let mut mem = MEMORYSTATUSEX {
            dwLength: std::mem::size_of::<MEMORYSTATUSEX>() as u32,
            ..Default::default()
        };
        let ram_percent = if unsafe { GlobalMemoryStatusEx(&mut mem) }.is_ok() {
            mem.dwMemoryLoad.min(100) as u8
        } else {
            0
        };

        return QuickTelemetry {
            cpu_percent,
            ram_percent,
        };
    }

    #[cfg(not(windows))]
    {
        let _ = state;
        QuickTelemetry {
            cpu_percent: 0,
            ram_percent: 0,
        }
    }
}

#[tauri::command]
pub fn get_media_status() -> MediaStatus {
    #[cfg(windows)]
    {
        let Ok(op) = GlobalSystemMediaTransportControlsSessionManager::RequestAsync() else {
            return empty_media();
        };
        let Ok(manager) = op.join() else {
            return empty_media();
        };
        let Ok(session) = manager.GetCurrentSession() else {
            return empty_media();
        };

        let is_playing = session
            .GetPlaybackInfo()
            .and_then(|info| info.PlaybackStatus())
            .map(|status| status == GlobalSystemMediaTransportControlsSessionPlaybackStatus::Playing)
            .unwrap_or(false);

        let (title, artist) = session
            .TryGetMediaPropertiesAsync()
            .ok()
            .and_then(|op| op.join().ok())
            .map(|props| {
                let t = props.Title().map(|s| s.to_string_lossy()).unwrap_or_default();
                let a = props.Artist().map(|s| s.to_string_lossy()).unwrap_or_default();
                (t, a)
            })
            .unwrap_or_default();

        return MediaStatus {
            has_session: !title.is_empty() || !artist.is_empty(),
            title: if title.is_empty() {
                "Media Active".to_string()
            } else {
                title
            },
            artist,
            is_playing,
        };
    }

    #[cfg(not(windows))]
    {
        empty_media()
    }
}

fn empty_media() -> MediaStatus {
    MediaStatus {
        has_session: false,
        title: String::new(),
        artist: String::new(),
        is_playing: false,
    }
}

#[tauri::command]
pub fn media_control(action: String) -> bool {
    #[cfg(windows)]
    {
        let Ok(op) = GlobalSystemMediaTransportControlsSessionManager::RequestAsync() else {
            return false;
        };
        let Ok(manager) = op.join() else {
            return false;
        };
        let Ok(session) = manager.GetCurrentSession() else {
            return false;
        };

        let result = match action.as_str() {
            "toggle" => session
                .TryTogglePlayPauseAsync()
                .ok()
                .and_then(|op| op.join().ok()),
            "next" => session
                .TrySkipNextAsync()
                .ok()
                .and_then(|op| op.join().ok()),
            "prev" => session
                .TrySkipPreviousAsync()
                .ok()
                .and_then(|op| op.join().ok()),
            _ => None,
        };

        return result.unwrap_or(false);
    }

    #[cfg(not(windows))]
    {
        let _ = action;
        false
    }
}

pub fn position_island(app: &AppHandle) {
    let Some(window) = app.get_webview_window("island") else {
        return;
    };

    let _ = window.set_size(LogicalSize::new(ISLAND_WINDOW_WIDTH, ISLAND_WINDOW_HEIGHT));

    if let Ok(Some(monitor)) = window.primary_monitor() {
        let scale = monitor.scale_factor();
        let monitor_width = monitor.size().width as f64 / scale;
        let monitor_x = monitor.position().x as f64 / scale;
        let monitor_y = monitor.position().y as f64 / scale;
        let x = monitor_x + ((monitor_width - ISLAND_WINDOW_WIDTH) / 2.0).max(0.0);
        let _ = window.set_position(LogicalPosition::new(x, monitor_y));
    }

    let _ = window.set_ignore_cursor_events(true);
}

pub fn start_cursor_watcher(app: AppHandle) {
    #[cfg(windows)]
    std::thread::spawn(move || {
        let mut is_expanded = false;
        let mut leave_since: Option<Instant> = None;
        let mut cached_mon: Option<(f64, f64, f64, Instant)> = None;

        loop {
            if !ISLAND_ENABLED.load(Ordering::Relaxed) {
                if is_expanded {
                    is_expanded = false;
                    if let Some(window) = app.get_webview_window("island") {
                        let _ = window.set_ignore_cursor_events(true);
                        let _ = window.emit("island-expand", false);
                    }
                }
                std::thread::sleep(Duration::from_millis(250));
                continue;
            }

            std::thread::sleep(Duration::from_millis(if is_expanded { 16 } else { 32 }));

            let Some(window) = app.get_webview_window("island") else {
                continue;
            };

            let (mon_x, mon_y, mon_w, scale) = {
                let needs_refresh = cached_mon
                    .map(|(_, _, _, t)| t.elapsed() >= Duration::from_secs(5))
                    .unwrap_or(true);
                if needs_refresh {
                    let Ok(Some(monitor)) = window.primary_monitor() else {
                        continue;
                    };
                    let sc = monitor.scale_factor();
                    let mx = monitor.position().x as f64 / sc;
                    let my = monitor.position().y as f64 / sc;
                    let mw = monitor.size().width as f64 / sc;
                    cached_mon = Some((mx, my, mw, Instant::now()));
                    (mx, my, mw, sc)
                } else {
                    let (mx, my, mw, _) = cached_mon.unwrap();
                    let sc = window.scale_factor().unwrap_or(1.0);
                    (mx, my, mw, sc)
                }
            };

            let mut pt = POINT::default();
            if unsafe { GetCursorPos(&mut pt) }.is_err() {
                continue;
            }

            let center_x = mon_x + mon_w / 2.0;

            let cur_x = pt.x as f64 / scale;
            let cur_y = pt.y as f64 / scale;
            let rel_y = cur_y - mon_y;
            let dist_x = (cur_x - center_x).abs();

            if !is_expanded {
                if rel_y >= 0.0 && rel_y <= TOP_TRIGGER_Y && dist_x <= TOP_TRIGGER_HALF_W {
                    is_expanded = true;
                    leave_since = None;
                    let _ = window.set_ignore_cursor_events(false);
                    let _ = window.emit("island-expand", true);
                }
            } else {
                let inside = rel_y >= 0.0 && rel_y <= EXPANDED_H && dist_x <= EXPANDED_HALF_W;
                if inside {
                    leave_since = None;
                } else {
                    let now = Instant::now();
                    let started = *leave_since.get_or_insert(now);
                    if now.duration_since(started) >= Duration::from_millis(220) {
                        is_expanded = false;
                        leave_since = None;
                        let _ = window.emit("island-expand", false);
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
pub fn set_island_visible(app: AppHandle, visible: bool) -> bool {
    ISLAND_ENABLED.store(visible, Ordering::Relaxed);
    let Some(window) = app.get_webview_window("island") else {
        return false;
    };
    if visible {
        position_island(&app);
        let _ = window.show();
    } else {
        let _ = window.hide();
    }
    window.is_visible().unwrap_or(visible)
}

#[tauri::command]
pub fn is_island_visible(app: AppHandle) -> bool {
    app.get_webview_window("island")
        .and_then(|w| w.is_visible().ok())
        .unwrap_or(false)
}

#[tauri::command]
pub fn open_main_window(app: AppHandle) {
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.show();
        let _ = window.set_focus();
    }
}
