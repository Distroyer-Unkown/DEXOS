use serde::{Deserialize, Serialize};
use std::fs;
use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, Ordering};
use std::time::{Duration, Instant};
use tauri::{AppHandle, Emitter, LogicalPosition, LogicalSize, Manager};

#[cfg(windows)]
use std::os::windows::process::CommandExt;

#[cfg(windows)]
use windows::core::{BOOL, PCWSTR};
#[cfg(windows)]
use windows::Win32::Foundation::{HWND, LPARAM, POINT, RECT};
#[cfg(windows)]
use windows::Win32::UI::Shell::ShellExecuteW;
#[cfg(windows)]
use windows::Win32::UI::WindowsAndMessaging::{
    EnumWindows, GetCursorPos, GetWindowTextW, IsWindowVisible, SetWindowPos, ShowWindow,
    SystemParametersInfoW, HWND_TOP, SPI_GETWORKAREA, SWP_SHOWWINDOW, SW_RESTORE, SW_SHOWNORMAL,
    SYSTEM_PARAMETERS_INFO_UPDATE_FLAGS,
};

const DOCK_WINDOW_WIDTH: f64 = 360.0;
const DOCK_WINDOW_HEIGHT: f64 = 460.0;
const RIGHT_TRIGGER_PX: f64 = 4.0;
const TRIGGER_HALF_HEIGHT: f64 = 60.0;
const EXPANDED_W: f64 = 195.0;

#[cfg(windows)]
const CREATE_NO_WINDOW: u32 = 0x08000000;

static DOCK_ENABLED: AtomicBool = AtomicBool::new(true);

fn default_true() -> bool {
    true
}

#[derive(Serialize, Deserialize, Clone)]
pub struct FavoriteApp {
    pub id: String,
    pub name: String,
    pub target: String,
    #[serde(default = "default_true")]
    pub pinned: bool,
}

#[derive(Serialize, Clone)]
pub struct AvailableApp {
    pub name: String,
    pub target: String,
    pub category: String,
}

#[derive(Serialize, Deserialize, Clone)]
pub struct SplitView {
    pub id: String,
    pub name: String,
    pub left_target: String,
    pub left_hint: String,
    pub right_target: String,
    pub right_hint: String,
    pub left_ratio: u8,
}

#[derive(Serialize, Deserialize, Clone)]
pub struct DockConfig {
    pub favorites: Vec<FavoriteApp>,
    pub split_views: Vec<SplitView>,
}

impl Default for DockConfig {
    fn default() -> Self {
        Self {
            favorites: vec![
                FavoriteApp {
                    id: "fav-notepad".to_string(),
                    name: "Notepad".to_string(),
                    target: "notepad.exe".to_string(),
                    pinned: true,
                },
                FavoriteApp {
                    id: "fav-explorer".to_string(),
                    name: "Files".to_string(),
                    target: "explorer.exe".to_string(),
                    pinned: true,
                },
                FavoriteApp {
                    id: "fav-settings".to_string(),
                    name: "Settings".to_string(),
                    target: "ms-settings:".to_string(),
                    pinned: true,
                },
            ],
            split_views: vec![SplitView {
                id: "split-notes-files".to_string(),
                name: "Notes + Files".to_string(),
                left_target: "notepad.exe".to_string(),
                left_hint: "Notepad".to_string(),
                right_target: "explorer.exe".to_string(),
                right_hint: "File Explorer".to_string(),
                left_ratio: 50,
            }],
        }
    }
}

fn dock_config_path(app: &AppHandle) -> Result<PathBuf, String> {
    let dir = app
        .path()
        .app_data_dir()
        .map_err(|e| format!("Failed to resolve app data dir: {e}"))?;
    fs::create_dir_all(&dir).map_err(|e| format!("Failed to create app data dir: {e}"))?;
    Ok(dir.join("dock.json"))
}

fn read_dock_config(app: &AppHandle) -> DockConfig {
    let Ok(path) = dock_config_path(app) else {
        return DockConfig::default();
    };
    if !path.exists() {
        let def = DockConfig::default();
        let _ = write_dock_config(app, &def);
        return def;
    }
    fs::read_to_string(&path)
        .ok()
        .and_then(|raw| serde_json::from_str(&raw).ok())
        .unwrap_or_default()
}

fn write_dock_config(app: &AppHandle, cfg: &DockConfig) -> Result<(), String> {
    let path = dock_config_path(app)?;
    let body = serde_json::to_string_pretty(cfg).map_err(|e| e.to_string())?;
    fs::write(path, body).map_err(|e| format!("Failed to save dock config: {e}"))
}

#[tauri::command]
pub fn get_dock_config(app: AppHandle) -> DockConfig {
    read_dock_config(&app)
}

#[tauri::command]
pub fn save_favorite_app(
    app: AppHandle,
    name: String,
    target: String,
) -> Result<DockConfig, String> {
    let mut cfg = read_dock_config(&app);
    let clean_name = name.trim().to_string();
    let clean_target = target.trim().to_string();
    if clean_name.is_empty() || clean_target.is_empty() {
        return Err("App name and target are required.".to_string());
    }
    let (_, validated_target) = crate::security::validate_launch_target(&clean_target)?;

    let norm_name = clean_name.to_lowercase();
    let norm_target = validated_target.to_lowercase();
    if cfg.favorites.iter().any(|f| {
        f.target.to_lowercase() == norm_target || f.name.to_lowercase() == norm_name
    }) {
        return Ok(cfg);
    }

    let id = format!(
        "fav-{}",
        std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .map(|d| d.as_millis())
            .unwrap_or(0)
    );
    cfg.favorites.push(FavoriteApp {
        id,
        name: clean_name,
        target: validated_target,
        pinned: true,
    });
    write_dock_config(&app, &cfg)?;
    let _ = app.emit("dock-config-updated", &cfg);
    Ok(cfg)
}

#[tauri::command]
pub fn toggle_pin_app(app: AppHandle, id: String) -> Result<DockConfig, String> {
    let mut cfg = read_dock_config(&app);
    if let Some(item) = cfg.favorites.iter_mut().find(|f| f.id == id) {
        item.pinned = !item.pinned;
    }
    write_dock_config(&app, &cfg)?;
    let _ = app.emit("dock-config-updated", &cfg);
    Ok(cfg)
}

#[tauri::command]
pub fn reorder_dock_apps(
    app: AppHandle,
    ordered_ids: Vec<String>,
) -> Result<DockConfig, String> {
    let mut cfg = read_dock_config(&app);
    let mut reordered = Vec::with_capacity(cfg.favorites.len());
    for id in ordered_ids {
        if let Some(pos) = cfg.favorites.iter().position(|f| f.id == id) {
            reordered.push(cfg.favorites.remove(pos));
        }
    }
    reordered.extend(cfg.favorites);
    cfg.favorites = reordered;
    write_dock_config(&app, &cfg)?;
    let _ = app.emit("dock-config-updated", &cfg);
    Ok(cfg)
}

#[tauri::command]
pub fn reset_dock_apps(app: AppHandle) -> Result<DockConfig, String> {
    let mut cfg = read_dock_config(&app);
    cfg.favorites = DockConfig::default().favorites;
    write_dock_config(&app, &cfg)?;
    let _ = app.emit("dock-config-updated", &cfg);
    Ok(cfg)
}

fn find_exe_on_system(exe_name: &str, extra_dirs: &[PathBuf]) -> Option<String> {
    if let Ok(path_var) = std::env::var("PATH") {
        for dir in std::env::split_paths(&path_var) {
            let candidate = dir.join(exe_name);
            if candidate.is_file() {
                return Some(candidate.to_string_lossy().to_string());
            }
        }
    }
    for dir in extra_dirs {
        let candidate = dir.join(exe_name);
        if candidate.is_file() {
            return Some(candidate.to_string_lossy().to_string());
        }
    }
    None
}

#[tauri::command]
pub fn list_available_apps(app: AppHandle) -> Vec<AvailableApp> {
    let mut extra_dirs: Vec<PathBuf> = Vec::new();
    if let Ok(local) = std::env::var("LOCALAPPDATA") {
        let p = PathBuf::from(&local);
        extra_dirs.push(p.join("Programs").join("Microsoft VS Code"));
        extra_dirs.push(p.join("Programs").join("Notion"));
        extra_dirs.push(p.join("Programs").join("Obsidian"));
        extra_dirs.push(p.join("Microsoft").join("WindowsApps"));
    }
    if let Ok(pf) = std::env::var("ProgramFiles") {
        let p = PathBuf::from(&pf);
        extra_dirs.push(p.join("Google").join("Chrome").join("Application"));
        extra_dirs.push(p.join("Microsoft").join("Edge").join("Application"));
        extra_dirs.push(p.join("Mozilla Firefox"));
        extra_dirs.push(p.join("VideoLAN").join("VLC"));
        extra_dirs.push(p.join("7-Zip"));
    }
    if let Ok(pf86) = std::env::var("ProgramFiles(x86)") {
        let p = PathBuf::from(&pf86);
        extra_dirs.push(p.join("Microsoft").join("Edge").join("Application"));
        extra_dirs.push(p.join("Google").join("Chrome").join("Application"));
    }
    if let Ok(appdata) = std::env::var("APPDATA") {
        let p = PathBuf::from(&appdata);
        extra_dirs.push(p.join("Spotify"));
    }

    let mut apps: Vec<AvailableApp> = vec![
        AvailableApp {
            name: "Files".into(),
            target: "explorer.exe".into(),
            category: "System".into(),
        },
        AvailableApp {
            name: "Settings".into(),
            target: "ms-settings:".into(),
            category: "System".into(),
        },
        AvailableApp {
            name: "Notepad".into(),
            target: "notepad.exe".into(),
            category: "Utilities".into(),
        },
        AvailableApp {
            name: "Calculator".into(),
            target: "calc.exe".into(),
            category: "Utilities".into(),
        },
        AvailableApp {
            name: "Paint".into(),
            target: "mspaint.exe".into(),
            category: "Utilities".into(),
        },
        AvailableApp {
            name: "PowerShell".into(),
            target: "powershell.exe".into(),
            category: "Developer".into(),
        },
        AvailableApp {
            name: "Command Prompt".into(),
            target: "cmd.exe".into(),
            category: "Developer".into(),
        },
    ];

    let probe_list: &[(&str, &str, &str)] = &[
        ("Terminal", "wt.exe", "Developer"),
        ("VS Code", "Code.exe", "Developer"),
        ("Chrome", "chrome.exe", "Browser"),
        ("Edge", "msedge.exe", "Browser"),
        ("Firefox", "firefox.exe", "Browser"),
        ("Notion", "Notion.exe", "Productivity"),
        ("Obsidian", "Obsidian.exe", "Productivity"),
        ("Spotify", "Spotify.exe", "Media"),
        ("VLC", "vlc.exe", "Media"),
        ("7-Zip", "7zFM.exe", "Utilities"),
    ];

    for (name, exe, cat) in probe_list {
        if let Some(full_path) = find_exe_on_system(exe, &extra_dirs) {
            apps.push(AvailableApp {
                name: (*name).to_string(),
                target: full_path,
                category: (*cat).to_string(),
            });
        }
    }

    let cfg = read_dock_config(&app);
    for fav in cfg.favorites {
        let already = apps.iter().any(|a| {
            a.target.eq_ignore_ascii_case(&fav.target) || a.name.eq_ignore_ascii_case(&fav.name)
        });
        if !already {
            apps.push(AvailableApp {
                name: fav.name,
                target: fav.target,
                category: "Custom".into(),
            });
        }
    }

    apps
}

#[tauri::command]
pub fn remove_favorite_app(app: AppHandle, id: String) -> Result<DockConfig, String> {
    let mut cfg = read_dock_config(&app);
    cfg.favorites.retain(|f| f.id != id);
    write_dock_config(&app, &cfg)?;
    let _ = app.emit("dock-config-updated", &cfg);
    Ok(cfg)
}

#[tauri::command]
pub fn save_split_view(
    app: AppHandle,
    name: String,
    left_target: String,
    left_hint: String,
    right_target: String,
    right_hint: String,
    left_ratio: u8,
) -> Result<DockConfig, String> {
    let mut cfg = read_dock_config(&app);
    let clean_name = name.trim().to_string();
    if clean_name.is_empty() || left_target.trim().is_empty() || right_target.trim().is_empty() {
        return Err("Name, left app, and right app are required.".to_string());
    }
    let (_, valid_left) = crate::security::validate_launch_target(&left_target)?;
    let (_, valid_right) = crate::security::validate_launch_target(&right_target)?;
    let id = format!(
        "split-{}",
        std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .map(|d| d.as_millis())
            .unwrap_or(0)
    );
    cfg.split_views.push(SplitView {
        id,
        name: clean_name,
        left_target: valid_left,
        left_hint: left_hint.trim().to_string(),
        right_target: valid_right,
        right_hint: right_hint.trim().to_string(),
        left_ratio: left_ratio.clamp(25, 75),
    });
    write_dock_config(&app, &cfg)?;
    let _ = app.emit("dock-config-updated", &cfg);
    Ok(cfg)
}

#[tauri::command]
pub fn remove_split_view(app: AppHandle, id: String) -> Result<DockConfig, String> {
    let mut cfg = read_dock_config(&app);
    cfg.split_views.retain(|s| s.id != id);
    write_dock_config(&app, &cfg)?;
    let _ = app.emit("dock-config-updated", &cfg);
    Ok(cfg)
}

fn spawn_target(target: &str) -> Result<(), String> {
    let (kind, clean) = crate::security::validate_launch_target(target)?;
    #[cfg(windows)]
    {
        match kind {
            crate::security::SafeLaunchKind::Executable => {
                std::process::Command::new(&clean)
                    .creation_flags(CREATE_NO_WINDOW)
                    .spawn()
                    .map_err(|e| format!("Failed to launch {clean}: {e}"))?;
            }
            crate::security::SafeLaunchKind::HttpsUrl
            | crate::security::SafeLaunchKind::SettingsUri => {
                let wide_op: Vec<u16> = "open\0".encode_utf16().collect();
                let wide_target: Vec<u16> = clean.encode_utf16().chain(Some(0)).collect();
                unsafe {
                    ShellExecuteW(
                        None,
                        PCWSTR(wide_op.as_ptr()),
                        PCWSTR(wide_target.as_ptr()),
                        None,
                        None,
                        SW_SHOWNORMAL,
                    );
                }
            }
        }
        Ok(())
    }
    #[cfg(not(windows))]
    {
        let _ = (kind, clean);
        Err("Launching apps is only supported on Windows.".to_string())
    }
}

#[tauri::command]
pub fn launch_app(app: AppHandle, target: String) -> Result<(), String> {
    crate::security::require_permission(&app, "app_launcher")?;
    spawn_target(target.trim())
}

#[cfg(windows)]
struct FindWindowCtx {
    needle: String,
    found: Option<HWND>,
}

#[cfg(windows)]
unsafe extern "system" fn enum_windows_cb(hwnd: HWND, lparam: LPARAM) -> BOOL {
    if !IsWindowVisible(hwnd).as_bool() {
        return BOOL(1);
    }
    let mut buf = [0u16; 256];
    let len = GetWindowTextW(hwnd, &mut buf);
    if len <= 0 {
        return BOOL(1);
    }
    let title = String::from_utf16_lossy(&buf[..len as usize]).to_lowercase();
    let ctx = &mut *(lparam.0 as *mut FindWindowCtx);
    if !ctx.needle.is_empty() && title.contains(&ctx.needle) {
        ctx.found = Some(hwnd);
        return BOOL(0);
    }
    BOOL(1)
}

#[cfg(windows)]
fn find_window_by_hint(hint: &str) -> Option<HWND> {
    let clean = hint.trim().to_lowercase();
    if clean.is_empty() {
        return None;
    }
    let mut ctx = FindWindowCtx {
        needle: clean,
        found: None,
    };
    unsafe {
        let _ = EnumWindows(Some(enum_windows_cb), LPARAM(&mut ctx as *mut _ as isize));
    }
    ctx.found
}

#[cfg(windows)]
fn snap_window(hwnd: HWND, x: i32, y: i32, w: i32, h: i32) {
    unsafe {
        let _ = ShowWindow(hwnd, SW_RESTORE);
        let _ = SetWindowPos(hwnd, Some(HWND_TOP), x, y, w, h, SWP_SHOWWINDOW);
    }
}

#[tauri::command]
pub async fn apply_split_view(app: AppHandle, id: String) -> Result<(), String> {
    crate::security::require_permission(&app, "app_launcher")?;
    let cfg = read_dock_config(&app);
    let view = cfg
        .split_views
        .into_iter()
        .find(|v| v.id == id)
        .ok_or_else(|| "Split view not found.".to_string())?;

    #[cfg(windows)]
    {
        let left_hint = if view.left_hint.is_empty() {
            view.left_target
                .trim_end_matches(".exe")
                .split(['\\', '/'])
                .last()
                .unwrap_or("")
                .to_string()
        } else {
            view.left_hint.clone()
        };

        let right_hint = if view.right_hint.is_empty() {
            view.right_target
                .trim_end_matches(".exe")
                .split(['\\', '/'])
                .last()
                .unwrap_or("")
                .to_string()
        } else {
            view.right_hint.clone()
        };

        let mut launched_any = false;
        if find_window_by_hint(&left_hint).is_none() {
            let _ = spawn_target(&view.left_target);
            launched_any = true;
        }
        if find_window_by_hint(&right_hint).is_none() {
            let _ = spawn_target(&view.right_target);
            launched_any = true;
        }

        if launched_any {
            std::thread::sleep(Duration::from_millis(950));
        }

        let mut work = RECT::default();
        let ok = unsafe {
            SystemParametersInfoW(
                SPI_GETWORKAREA,
                0,
                Some(&mut work as *mut RECT as *mut _),
                SYSTEM_PARAMETERS_INFO_UPDATE_FLAGS(0),
            )
        };
        if ok.is_err() {
            return Err("Failed to read desktop work area.".to_string());
        }

        let total_w = work.right - work.left;
        let total_h = work.bottom - work.top;
        let left_w = (total_w * view.left_ratio as i32) / 100;
        let right_w = total_w - left_w;

        if let Some(left_hwnd) = find_window_by_hint(&left_hint) {
            snap_window(left_hwnd, work.left, work.top, left_w, total_h);
        }
        if let Some(right_hwnd) = find_window_by_hint(&right_hint) {
            snap_window(
                right_hwnd,
                work.left + left_w,
                work.top,
                right_w,
                total_h,
            );
        }
    }

    Ok(())
}

pub fn position_dock(app: &AppHandle) {
    let Some(window) = app.get_webview_window("dock") else {
        return;
    };

    let _ = window.set_size(LogicalSize::new(DOCK_WINDOW_WIDTH, DOCK_WINDOW_HEIGHT));

    if let Ok(Some(monitor)) = window.primary_monitor() {
        let scale = monitor.scale_factor();
        let mon_x = monitor.position().x as f64 / scale;
        let mon_y = monitor.position().y as f64 / scale;
        let mon_w = monitor.size().width as f64 / scale;
        let mon_h = monitor.size().height as f64 / scale;
        let x = mon_x + mon_w - DOCK_WINDOW_WIDTH;
        let y = mon_y + ((mon_h - DOCK_WINDOW_HEIGHT) / 2.0).max(0.0);
        let _ = window.set_position(LogicalPosition::new(x, y));
    }

    let _ = window.set_ignore_cursor_events(true);
}

pub fn start_dock_cursor_watcher(app: AppHandle) {
    #[cfg(windows)]
    std::thread::spawn(move || {
        let mut is_expanded = false;
        let mut leave_since: Option<Instant> = None;
        let mut cached_mon: Option<(f64, f64, f64, f64, Instant)> = None;

        loop {
            if !DOCK_ENABLED.load(Ordering::Relaxed) {
                if is_expanded {
                    is_expanded = false;
                    if let Some(window) = app.get_webview_window("dock") {
                        let _ = window.set_ignore_cursor_events(true);
                        let _ = window.emit("dock-expand", false);
                    }
                }
                std::thread::sleep(Duration::from_millis(250));
                continue;
            }

            std::thread::sleep(Duration::from_millis(if is_expanded { 16 } else { 32 }));

            let Some(window) = app.get_webview_window("dock") else {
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

            let right_edge = mon_x + mon_w;
            let mid_y = mon_y + mon_h / 2.0;
            let band_top = mon_y + ((mon_h - DOCK_WINDOW_HEIGHT) / 2.0).max(0.0);
            let band_bottom = band_top + DOCK_WINDOW_HEIGHT;

            let cur_x = pt.x as f64 / scale;
            let cur_y = pt.y as f64 / scale;
            let in_trigger_y = (cur_y - mid_y).abs() <= TRIGGER_HALF_HEIGHT;

            if !is_expanded {
                if cur_x >= right_edge - RIGHT_TRIGGER_PX
                    && cur_x <= right_edge + 2.0
                    && in_trigger_y
                {
                    is_expanded = true;
                    leave_since = None;
                    let _ = window.set_ignore_cursor_events(false);
                    let _ = window.emit("dock-expand", true);
                }
            } else {
                let inside = cur_x >= right_edge - EXPANDED_W
                    && cur_x <= right_edge + 2.0
                    && cur_y >= band_top + 45.0
                    && cur_y <= band_bottom - 45.0;
                if inside {
                    leave_since = None;
                } else {
                    let now = Instant::now();
                    let started = *leave_since.get_or_insert(now);
                    if now.duration_since(started) >= Duration::from_millis(240) {
                        is_expanded = false;
                        leave_since = None;
                        let _ = window.emit("dock-expand", false);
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
pub fn set_dock_visible(app: AppHandle, visible: bool) -> bool {
    DOCK_ENABLED.store(visible, Ordering::Relaxed);
    let Some(window) = app.get_webview_window("dock") else {
        return false;
    };
    if visible {
        position_dock(&app);
        let _ = window.show();
    } else {
        let _ = window.hide();
    }
    window.is_visible().unwrap_or(visible)
}

#[tauri::command]
pub fn is_dock_visible(app: AppHandle) -> bool {
    app.get_webview_window("dock")
        .and_then(|w| w.is_visible().ok())
        .unwrap_or(false)
}
