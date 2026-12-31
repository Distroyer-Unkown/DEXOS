use serde::{Deserialize, Serialize};
use std::fs;
use std::path::PathBuf;
use std::sync::{
    atomic::{AtomicBool, Ordering},
    Mutex, OnceLock,
};
use std::time::{Duration, Instant};
use tauri::{AppHandle, Emitter, LogicalPosition, LogicalSize, Manager};

#[cfg(windows)]
use windows::Win32::Foundation::POINT;
#[cfg(windows)]
use windows::Win32::UI::WindowsAndMessaging::GetCursorPos;

const TASKBAR_WINDOW_HEIGHT: f64 = 152.0;

static TASKBAR_ENABLED: AtomicBool = AtomicBool::new(true);
static LIVE_SETTINGS: OnceLock<Mutex<DockSettings>> = OnceLock::new();

#[derive(Serialize, Deserialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct DockSettings {
    // Size & Layout
    pub dock_scale: f64,
    pub icon_size: f64,
    pub icon_spacing: f64,
    pub padding_x: f64,
    pub padding_y: f64,
    pub bottom_offset: f64,
    pub corner_radius: f64,
    pub max_width: f64,
    // Glass Appearance
    pub bg_opacity: f64,
    pub bg_color: String,
    pub blur_intensity: f64,
    pub border_opacity: f64,
    pub border_width: f64,
    pub shadow_intensity: f64,
    pub shadow_blur: f64,
    pub highlight_intensity: f64,
    // Reflection
    pub reflection_enabled: bool,
    pub reflection_intensity: f64,
    pub reflection_blur: f64,
    pub reflection_width_pct: f64,
    pub reflection_offset_y: f64,
    pub reflection_color: String,
    pub reflection_fade: f64,
    // Animation
    pub appear_ms: u32,
    pub disappear_ms: u32,
    pub hover_scale: f64,
    pub hover_lift: f64,
    pub hover_enabled: bool,
    pub reveal_sensitivity_px: f64,
    pub auto_hide_delay_ms: u64,
    // Position & Behaviour
    pub alignment: String,
    pub auto_hide: bool,
    pub touch_tap_enabled: bool,
}

impl Default for DockSettings {
    fn default() -> Self {
        Self {
            dock_scale: 1.0,
            icon_size: 44.0,
            icon_spacing: 12.0,
            padding_x: 14.0,
            padding_y: 8.0,
            bottom_offset: 14.0,
            corner_radius: 17.0,
            max_width: 960.0,
            bg_opacity: 0.32,
            bg_color: "#0e121c".into(),
            blur_intensity: 18.0,
            border_opacity: 0.14,
            border_width: 1.0,
            shadow_intensity: 0.38,
            shadow_blur: 24.0,
            highlight_intensity: 0.14,
            reflection_enabled: true,
            reflection_intensity: 0.28,
            reflection_blur: 8.0,
            reflection_width_pct: 106.0,
            reflection_offset_y: 12.0,
            reflection_color: "#d2e2ff".into(),
            reflection_fade: 76.0,
            appear_ms: 240,
            disappear_ms: 200,
            hover_scale: 1.1,
            hover_lift: 4.0,
            hover_enabled: true,
            reveal_sensitivity_px: 5.0,
            auto_hide_delay_ms: 260,
            alignment: "center".into(),
            auto_hide: true,
            touch_tap_enabled: true,
        }
    }
}

fn sanitize_hex_color(raw: &str, fallback: &str) -> String {
    let clean = raw.trim();
    if clean.len() == 7
        && clean.starts_with('#')
        && clean[1..].chars().all(|c| c.is_ascii_hexdigit())
    {
        clean.to_string()
    } else {
        fallback.to_string()
    }
}

fn validate_settings(mut s: DockSettings) -> DockSettings {
    s.dock_scale = s.dock_scale.clamp(0.75, 1.25);
    s.icon_size = s.icon_size.clamp(32.0, 56.0);
    s.icon_spacing = s.icon_spacing.clamp(6.0, 24.0);
    s.padding_x = s.padding_x.clamp(8.0, 32.0);
    s.padding_y = s.padding_y.clamp(4.0, 18.0);
    s.bottom_offset = s.bottom_offset.clamp(4.0, 36.0);
    s.corner_radius = s.corner_radius.clamp(6.0, 28.0);
    s.max_width = s.max_width.clamp(420.0, 1400.0);

    s.bg_opacity = s.bg_opacity.clamp(0.02, 0.85);
    s.bg_color = sanitize_hex_color(&s.bg_color, "#0e121c");
    s.blur_intensity = s.blur_intensity.clamp(0.0, 36.0);
    s.border_opacity = s.border_opacity.clamp(0.0, 0.65);
    s.border_width = s.border_width.clamp(0.0, 3.0);
    s.shadow_intensity = s.shadow_intensity.clamp(0.0, 0.85);
    s.shadow_blur = s.shadow_blur.clamp(4.0, 48.0);
    s.highlight_intensity = s.highlight_intensity.clamp(0.0, 0.45);

    s.reflection_intensity = s.reflection_intensity.clamp(0.0, 0.65);
    s.reflection_blur = s.reflection_blur.clamp(2.0, 22.0);
    s.reflection_width_pct = s.reflection_width_pct.clamp(80.0, 125.0);
    s.reflection_offset_y = s.reflection_offset_y.clamp(2.0, 22.0);
    s.reflection_color = sanitize_hex_color(&s.reflection_color, "#d2e2ff");
    s.reflection_fade = s.reflection_fade.clamp(30.0, 95.0);

    s.appear_ms = s.appear_ms.clamp(100, 500);
    s.disappear_ms = s.disappear_ms.clamp(100, 500);
    s.hover_scale = s.hover_scale.clamp(1.0, 1.25);
    s.hover_lift = s.hover_lift.clamp(0.0, 12.0);
    s.reveal_sensitivity_px = s.reveal_sensitivity_px.clamp(2.0, 16.0);
    s.auto_hide_delay_ms = s.auto_hide_delay_ms.clamp(80, 800);

    if !matches!(s.alignment.as_str(), "left" | "center" | "right") {
        s.alignment = "center".into();
    }
    s
}

fn settings_lock() -> &'static Mutex<DockSettings> {
    LIVE_SETTINGS.get_or_init(|| Mutex::new(DockSettings::default()))
}

fn settings_path(app: &AppHandle) -> Result<PathBuf, String> {
    let dir = app
        .path()
        .app_data_dir()
        .map_err(|e| format!("Failed to resolve app data dir: {e}"))?;
    fs::create_dir_all(&dir).map_err(|e| format!("Failed to create app data dir: {e}"))?;
    Ok(dir.join("dock_settings.json"))
}

pub fn load_dock_settings_on_startup(app: &AppHandle) {
    let loaded = settings_path(app)
        .ok()
        .and_then(|p| fs::read_to_string(p).ok())
        .and_then(|raw| serde_json::from_str::<DockSettings>(&raw).ok())
        .map(validate_settings)
        .unwrap_or_default();

    if let Ok(mut guard) = settings_lock().lock() {
        *guard = loaded;
    }
}

#[tauri::command]
pub fn get_dock_settings(app: AppHandle) -> DockSettings {
    if let Ok(p) = settings_path(&app) {
        if let Ok(raw) = fs::read_to_string(p) {
            if let Ok(parsed) = serde_json::from_str::<DockSettings>(&raw) {
                let valid = validate_settings(parsed);
                if let Ok(mut guard) = settings_lock().lock() {
                    *guard = valid.clone();
                }
                return valid;
            }
        }
    }
    settings_lock()
        .lock()
        .map(|g| g.clone())
        .unwrap_or_default()
}

#[tauri::command]
pub fn save_dock_settings(app: AppHandle, settings: DockSettings) -> Result<DockSettings, String> {
    let valid = validate_settings(settings);
    let path = settings_path(&app)?;
    let body = serde_json::to_string_pretty(&valid).map_err(|e| e.to_string())?;
    fs::write(path, body).map_err(|e| format!("Failed to save dock settings: {e}"))?;

    if let Ok(mut guard) = settings_lock().lock() {
        *guard = valid.clone();
    }

    if let Some(win) = app.get_webview_window("taskbar") {
        let _ = win.emit("dock-settings-updated", &valid);
        if !valid.auto_hide {
            let _ = win.set_ignore_cursor_events(false);
            let _ = win.emit("taskbar-expand", true);
        }
    }

    Ok(valid)
}

#[tauri::command]
pub fn reset_dock_settings(app: AppHandle) -> Result<DockSettings, String> {
    save_dock_settings(app, DockSettings::default())
}

pub fn position_taskbar(app: &AppHandle) {
    let Some(window) = app.get_webview_window("taskbar") else {
        return;
    };

    if let Ok(Some(monitor)) = window.primary_monitor() {
        let scale = monitor.scale_factor();
        let mon_x = monitor.position().x as f64 / scale;
        let mon_y = monitor.position().y as f64 / scale;
        let mon_w = monitor.size().width as f64 / scale;
        let mon_h = monitor.size().height as f64 / scale;
        let _ = window.set_size(LogicalSize::new(mon_w, TASKBAR_WINDOW_HEIGHT));
        let _ = window.set_position(LogicalPosition::new(mon_x, mon_y + mon_h - TASKBAR_WINDOW_HEIGHT));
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

            let cfg = settings_lock()
                .lock()
                .map(|g| g.clone())
                .unwrap_or_default();

            let Some(window) = app.get_webview_window("taskbar") else {
                std::thread::sleep(Duration::from_millis(120));
                continue;
            };

            if !cfg.auto_hide {
                if !is_expanded {
                    is_expanded = true;
                    let _ = window.set_ignore_cursor_events(false);
                    let _ = window.emit("taskbar-expand", true);
                }
                std::thread::sleep(Duration::from_millis(120));
                continue;
            }

            std::thread::sleep(Duration::from_millis(if is_expanded { 16 } else { 32 }));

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

            let bottom_edge = mon_y + mon_h;
            let cur_x = pt.x as f64 / scale;
            let cur_y = pt.y as f64 / scale;

            let (zone_x_min, zone_x_max) = match cfg.alignment.as_str() {
                "left" => (mon_x, mon_x + cfg.max_width.min(mon_w * 0.75)),
                "right" => (mon_x + mon_w - cfg.max_width.min(mon_w * 0.75), mon_x + mon_w),
                _ => {
                    let cx = mon_x + mon_w / 2.0;
                    let half = (cfg.max_width / 2.0).min(mon_w * 0.48);
                    (cx - half, cx + half)
                }
            };

            let in_x = cur_x >= zone_x_min && cur_x <= zone_x_max;

            if !is_expanded {
                if cur_y >= bottom_edge - cfg.reveal_sensitivity_px
                    && cur_y <= bottom_edge + 2.0
                    && in_x
                {
                    is_expanded = true;
                    leave_since = None;
                    let _ = window.set_ignore_cursor_events(false);
                    let _ = window.emit("taskbar-expand", true);
                }
            } else {
                let inside = cur_y >= bottom_edge - TASKBAR_WINDOW_HEIGHT
                    && cur_y <= bottom_edge + 2.0
                    && in_x;
                if inside {
                    leave_since = None;
                } else {
                    let now = Instant::now();
                    let started = *leave_since.get_or_insert(now);
                    if now.duration_since(started) >= Duration::from_millis(cfg.auto_hide_delay_ms)
                    {
                        is_expanded = false;
                        leave_since = None;
                        let _ = window.emit("taskbar-expand", false);
                        std::thread::sleep(Duration::from_millis(cfg.disappear_ms as u64));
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
