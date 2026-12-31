use serde::Serialize;
use std::sync::Mutex;
use tauri::{AppHandle, LogicalPosition, LogicalSize, Manager};

#[cfg(windows)]
use windows::{
    Media::Control::{
        GlobalSystemMediaTransportControlsSessionManager,
        GlobalSystemMediaTransportControlsSessionPlaybackStatus,
    },
    Win32::Foundation::FILETIME,
    Win32::System::SystemInformation::{GlobalMemoryStatusEx, MEMORYSTATUSEX},
    Win32::System::Threading::GetSystemTimes,
};

const COMPACT_WIDTH: f64 = 216.0;
const COMPACT_HEIGHT: f64 = 42.0;
const EXPANDED_WIDTH: f64 = 408.0;
const EXPANDED_HEIGHT: f64 = 168.0;
const TOP_MARGIN: f64 = 10.0;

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

pub fn position_island(app: &AppHandle, expanded: bool) {
    let Some(window) = app.get_webview_window("island") else {
        return;
    };

    let (width, height) = if expanded {
        (EXPANDED_WIDTH, EXPANDED_HEIGHT)
    } else {
        (COMPACT_WIDTH, COMPACT_HEIGHT)
    };

    let _ = window.set_size(LogicalSize::new(width, height));

    if let Ok(Some(monitor)) = window.primary_monitor() {
        let scale = monitor.scale_factor();
        let monitor_width = monitor.size().width as f64 / scale;
        let x = ((monitor_width - width) / 2.0).max(0.0);
        let _ = window.set_position(LogicalPosition::new(x, TOP_MARGIN));
    }
}

#[tauri::command]
pub fn set_island_expanded(app: AppHandle, expanded: bool) {
    position_island(&app, expanded);
}

#[tauri::command]
pub fn set_island_visible(app: AppHandle, visible: bool) -> bool {
    let Some(window) = app.get_webview_window("island") else {
        return false;
    };
    if visible {
        position_island(&app, false);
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
