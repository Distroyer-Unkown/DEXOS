use serde::{Deserialize, Serialize};
use std::collections::HashSet;
use std::fs;
use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, Ordering};
use std::time::{Duration, Instant};
use tauri::{AppHandle, Manager};

#[cfg(windows)]
use windows::core::BOOL;
#[cfg(windows)]
use windows::Win32::Foundation::{COLORREF, HWND, LPARAM, POINT, RECT};
#[cfg(windows)]
use windows::Win32::UI::Shell::{SHChangeNotify, SHCNE_ASSOCCHANGED, SHCNF_IDLIST};
#[cfg(windows)]
use windows::Win32::UI::WindowsAndMessaging::{
    EnumWindows, GetClassNameW, GetCursorPos, GetWindowLongW, GetWindowRect, GetWindowTextLengthW,
    IsIconic, IsWindowVisible, IsZoomed, SetLayeredWindowAttributes, SetWindowLongW, SetWindowPos,
    GWL_EXSTYLE, LWA_ALPHA, SWP_NOACTIVATE, SWP_NOZORDER, WS_EX_LAYERED, WS_EX_TOOLWINDOW,
};
#[cfg(windows)]
use winreg::{enums::HKEY_CURRENT_USER, RegKey};

const FOLDER_ICO_BYTES: &[u8] = include_bytes!("../icons/dexos-folder.ico");
const SHELL_ICONS_KEY: &str = r"Software\Microsoft\Windows\CurrentVersion\Explorer\Shell Icons";

static FOLDER_ANIM_ENABLED: AtomicBool = AtomicBool::new(true);

#[derive(Serialize)]
pub struct FolderFxStatus {
    pub translucent_icon_applied: bool,
    pub has_icon_backup: bool,
    pub stretch_anim_enabled: bool,
}

#[derive(Serialize, Deserialize, Default)]
struct FolderIconBackup {
    had_3: bool,
    val_3: Option<String>,
    had_4: bool,
    val_4: Option<String>,
}

fn app_file(app: &AppHandle, name: &str) -> Result<PathBuf, String> {
    let dir = app
        .path()
        .app_data_dir()
        .map_err(|e| format!("Failed to resolve app data dir: {e}"))?;
    fs::create_dir_all(&dir).map_err(|e| format!("Failed to create app data dir: {e}"))?;
    Ok(dir.join(name))
}

fn is_translucent_icon_applied(app: &AppHandle) -> bool {
    #[cfg(windows)]
    {
        let Ok(ico_path) = app_file(app, "dexos-folder.ico") else {
            return false;
        };
        let expected = format!("{},0", ico_path.to_string_lossy());
        let hkcu = RegKey::predef(HKEY_CURRENT_USER);
        if let Ok(key) = hkcu.open_subkey(SHELL_ICONS_KEY) {
            if let Ok(val) = key.get_value::<String, _>("3") {
                return val.eq_ignore_ascii_case(&expected);
            }
        }
        false
    }
    #[cfg(not(windows))]
    {
        let _ = app;
        false
    }
}

#[cfg(windows)]
fn notify_shell_icons_changed() {
    unsafe {
        SHChangeNotify(SHCNE_ASSOCCHANGED, SHCNF_IDLIST, None, None);
    }
}

#[tauri::command]
pub fn get_folder_fx_status(app: AppHandle) -> FolderFxStatus {
    let has_backup = app_file(&app, "folder_icon_backup.json")
        .map(|p| p.exists())
        .unwrap_or(false);
    FolderFxStatus {
        translucent_icon_applied: is_translucent_icon_applied(&app),
        has_icon_backup: has_backup,
        stretch_anim_enabled: FOLDER_ANIM_ENABLED.load(Ordering::Relaxed),
    }
}

#[tauri::command]
pub fn apply_translucent_folder_icon(app: AppHandle) -> Result<FolderFxStatus, String> {
    let ico_path = app_file(&app, "dexos-folder.ico")?;
    fs::write(&ico_path, FOLDER_ICO_BYTES)
        .map_err(|e| format!("Failed to write folder icon: {e}"))?;

    #[cfg(windows)]
    {
        let backup_path = app_file(&app, "folder_icon_backup.json")?;
        let hkcu = RegKey::predef(HKEY_CURRENT_USER);

        if !backup_path.exists() {
            let mut backup = FolderIconBackup::default();
            if let Ok(existing) = hkcu.open_subkey(SHELL_ICONS_KEY) {
                if let Ok(v3) = existing.get_value::<String, _>("3") {
                    backup.had_3 = true;
                    backup.val_3 = Some(v3);
                }
                if let Ok(v4) = existing.get_value::<String, _>("4") {
                    backup.had_4 = true;
                    backup.val_4 = Some(v4);
                }
            }
            let body = serde_json::to_string_pretty(&backup).map_err(|e| e.to_string())?;
            fs::write(&backup_path, body).map_err(|e| format!("Failed to save backup: {e}"))?;
        }

        let (key, _) = hkcu
            .create_subkey(SHELL_ICONS_KEY)
            .map_err(|e| format!("Failed to open Shell Icons key: {e}"))?;
        let icon_ref = format!("{},0", ico_path.to_string_lossy());
        key.set_value("3", &icon_ref)
            .map_err(|e| format!("Failed to set closed folder icon: {e}"))?;
        key.set_value("4", &icon_ref)
            .map_err(|e| format!("Failed to set open folder icon: {e}"))?;

        notify_shell_icons_changed();
    }

    Ok(get_folder_fx_status(app))
}

#[tauri::command]
pub fn rollback_translucent_folder_icon(app: AppHandle) -> Result<FolderFxStatus, String> {
    let backup_path = app_file(&app, "folder_icon_backup.json")?;
    let backup: FolderIconBackup = if backup_path.exists() {
        let raw = fs::read_to_string(&backup_path).unwrap_or_default();
        serde_json::from_str(&raw).unwrap_or_default()
    } else {
        FolderIconBackup::default()
    };

    #[cfg(windows)]
    {
        let hkcu = RegKey::predef(HKEY_CURRENT_USER);
        if let Ok(key) = hkcu.open_subkey_with_flags(SHELL_ICONS_KEY, winreg::enums::KEY_SET_VALUE)
        {
            if backup.had_3 {
                if let Some(v) = backup.val_3 {
                    let _ = key.set_value("3", &v);
                }
            } else {
                let _ = key.delete_value("3");
            }
            if backup.had_4 {
                if let Some(v) = backup.val_4 {
                    let _ = key.set_value("4", &v);
                }
            } else {
                let _ = key.delete_value("4");
            }
        }
        notify_shell_icons_changed();
    }

    if backup_path.exists() {
        let _ = fs::remove_file(backup_path);
    }

    Ok(get_folder_fx_status(app))
}

#[tauri::command]
pub fn set_folder_anim_enabled(app: AppHandle, enabled: bool) -> FolderFxStatus {
    FOLDER_ANIM_ENABLED.store(enabled, Ordering::Relaxed);
    get_folder_fx_status(app)
}

#[cfg(windows)]
unsafe extern "system" fn collect_app_windows_cb(hwnd: HWND, lparam: LPARAM) -> BOOL {
    if !IsWindowVisible(hwnd).as_bool() || IsIconic(hwnd).as_bool() {
        return BOOL(1);
    }
    let ex_style = GetWindowLongW(hwnd, GWL_EXSTYLE) as u32;
    if (ex_style & WS_EX_TOOLWINDOW.0) != 0 {
        return BOOL(1);
    }
    if GetWindowTextLengthW(hwnd) <= 0 {
        return BOOL(1);
    }
    let mut cls = [0u16; 64];
    let len = GetClassNameW(hwnd, &mut cls);
    if len <= 0 {
        return BOOL(1);
    }
    let class_name = String::from_utf16_lossy(&cls[..len as usize]);
    if matches!(
        class_name.as_str(),
        "Progman" | "WorkerW" | "Shell_TrayWnd" | "Windows.UI.Core.CoreWindow"
    ) {
        return BOOL(1);
    }
    let mut rect = RECT::default();
    if GetWindowRect(hwnd, &mut rect).is_err() {
        return BOOL(1);
    }
    if (rect.right - rect.left) < 220 || (rect.bottom - rect.top) < 160 {
        return BOOL(1);
    }
    let list = &mut *(lparam.0 as *mut Vec<isize>);
    list.push(hwnd.0 as isize);
    BOOL(1)
}

#[cfg(windows)]
fn list_app_hwnds() -> Vec<isize> {
    let mut list = Vec::new();
    unsafe {
        let _ = EnumWindows(
            Some(collect_app_windows_cb),
            LPARAM(&mut list as *mut _ as isize),
        );
    }
    list
}

#[cfg(windows)]
fn animate_window_macos_spring(hwnd: HWND) {
    unsafe {
        if IsZoomed(hwnd).as_bool() {
            return;
        }
        let mut target = RECT::default();
        if GetWindowRect(hwnd, &mut target).is_err() {
            return;
        }
        let target_w = (target.right - target.left).max(240);
        let target_h = (target.bottom - target.top).max(180);

        let mut pt = POINT::default();
        if GetCursorPos(&mut pt).is_err() {
            return;
        }

        let orig_ex = GetWindowLongW(hwnd, GWL_EXSTYLE);
        let was_layered = (orig_ex as u32 & WS_EX_LAYERED.0) != 0;
        if !was_layered {
            let _ = SetWindowLongW(hwnd, GWL_EXSTYLE, orig_ex | WS_EX_LAYERED.0 as i32);
        }

        let start_w = target_w as f64 * 0.62;
        let start_h = target_h as f64 * 0.62;
        // Blend between cursor origin and target center for a natural macOS-like launch
        let target_cx = target.left as f64 + target_w as f64 / 2.0;
        let target_cy = target.top as f64 + target_h as f64 / 2.0;
        let start_cx = pt.x as f64 * 0.45 + target_cx * 0.55;
        let start_cy = pt.y as f64 * 0.45 + target_cy * 0.55;

        let duration = Duration::from_millis(230);
        let started = Instant::now();

        loop {
            let elapsed = started.elapsed();
            let p = (elapsed.as_secs_f64() / duration.as_secs_f64()).min(1.0);
            // Smooth macOS-like spring ease-out with subtle 1.5% overshoot
            let inv = 1.0 - p;
            let ease = 1.0 - inv * inv * inv * (1.0 - 0.18 * p);

            let cur_w = (start_w + (target_w as f64 - start_w) * ease).round() as i32;
            let cur_h = (start_h + (target_h as f64 - start_h) * ease).round() as i32;
            let cur_cx = start_cx + (target_cx - start_cx) * ease;
            let cur_cy = start_cy + (target_cy - start_cy) * ease;
            let cur_x = (cur_cx - cur_w as f64 / 2.0).round() as i32;
            let cur_y = (cur_cy - cur_h as f64 / 2.0).round() as i32;

            let alpha = (60.0 + 195.0 * (1.0 - inv * inv)).round().clamp(0.0, 255.0) as u8;
            let _ = SetLayeredWindowAttributes(hwnd, COLORREF(0), alpha, LWA_ALPHA);
            let _ = SetWindowPos(
                hwnd,
                None,
                cur_x,
                cur_y,
                cur_w,
                cur_h,
                SWP_NOZORDER | SWP_NOACTIVATE,
            );

            if p >= 1.0 {
                break;
            }
            std::thread::sleep(Duration::from_millis(8));
        }

        let _ = SetLayeredWindowAttributes(hwnd, COLORREF(0), 255, LWA_ALPHA);
        if !was_layered {
            let _ = SetWindowLongW(hwnd, GWL_EXSTYLE, orig_ex);
        }
        let _ = SetWindowPos(
            hwnd,
            None,
            target.left,
            target.top,
            target_w,
            target_h,
            SWP_NOZORDER | SWP_NOACTIVATE,
        );
    }
}

pub fn start_explorer_animator() {
    #[cfg(windows)]
    std::thread::spawn(|| {
        let mut seen: HashSet<isize> = list_app_hwnds().into_iter().collect();

        loop {
            std::thread::sleep(Duration::from_millis(10));
            let current = list_app_hwnds();
            let current_set: HashSet<isize> = current.iter().copied().collect();

            if FOLDER_ANIM_ENABLED.load(Ordering::Relaxed) {
                for raw_hwnd in current {
                    if !seen.contains(&raw_hwnd) {
                        std::thread::spawn(move || {
                            let hwnd = HWND(raw_hwnd as *mut core::ffi::c_void);
                            animate_window_macos_spring(hwnd);
                        });
                    }
                }
            }

            seen = current_set;
        }
    });
}
