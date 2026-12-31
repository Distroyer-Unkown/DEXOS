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
use windows::Win32::Foundation::{HWND, LPARAM, POINT, RECT};
#[cfg(windows)]
use windows::Win32::UI::Shell::{SHChangeNotify, SHCNE_ASSOCCHANGED, SHCNF_IDLIST};
#[cfg(windows)]
use windows::Win32::UI::WindowsAndMessaging::{
    EnumWindows, GetClassNameW, GetCursorPos, GetWindow, GetWindowLongW, GetWindowRect,
    GetWindowThreadProcessId, IsIconic, IsWindowVisible, IsZoomed, SetWindowPos, GWL_EXSTYLE,
    GW_OWNER, SWP_ASYNCWINDOWPOS, SWP_NOACTIVATE, SWP_NOZORDER, WS_EX_TOOLWINDOW,
};
#[cfg(windows)]
use winreg::{enums::HKEY_CURRENT_USER, RegKey};

const FOLDER_ICO_BYTES: &[u8] = include_bytes!("../icons/dexos-folder.ico");
const SHELL_ICONS_KEY: &str = r"Software\Microsoft\Windows\CurrentVersion\Explorer\Shell Icons";

// Disabled by default so external Win32 apps/dialogs never suffer swapchain resize glitches.
static FOLDER_ANIM_ENABLED: AtomicBool = AtomicBool::new(false);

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
    crate::security::require_permission(&app, "registry_tweaks")?;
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
    crate::security::require_permission(&app, "registry_tweaks")?;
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
unsafe extern "system" fn collect_explorer_windows_cb(hwnd: HWND, lparam: LPARAM) -> BOOL {
    if !IsWindowVisible(hwnd).as_bool() || IsIconic(hwnd).as_bool() {
        return BOOL(1);
    }
    // Never touch owned/modal/file-dialog windows
    if GetWindow(hwnd, GW_OWNER).map(|h| !h.is_invalid()).unwrap_or(false) {
        return BOOL(1);
    }
    // Never touch DEXOS's own process windows
    let mut pid: u32 = 0;
    GetWindowThreadProcessId(hwnd, Some(&mut pid));
    if pid == std::process::id() {
        return BOOL(1);
    }
    let ex_style = GetWindowLongW(hwnd, GWL_EXSTYLE) as u32;
    if (ex_style & WS_EX_TOOLWINDOW.0) != 0 {
        return BOOL(1);
    }
    let mut cls = [0u16; 64];
    let len = GetClassNameW(hwnd, &mut cls);
    if len <= 0 {
        return BOOL(1);
    }
    let class_name = String::from_utf16_lossy(&cls[..len as usize]);
    if class_name != "CabinetWClass" {
        return BOOL(1);
    }
    let mut rect = RECT::default();
    if GetWindowRect(hwnd, &mut rect).is_err() {
        return BOOL(1);
    }
    if (rect.right - rect.left) < 280 || (rect.bottom - rect.top) < 200 {
        return BOOL(1);
    }
    let list = &mut *(lparam.0 as *mut Vec<isize>);
    list.push(hwnd.0 as isize);
    BOOL(1)
}

#[cfg(windows)]
fn list_explorer_hwnds() -> Vec<isize> {
    let mut list = Vec::new();
    unsafe {
        let _ = EnumWindows(
            Some(collect_explorer_windows_cb),
            LPARAM(&mut list as *mut _ as isize),
        );
    }
    list
}

#[cfg(windows)]
fn animate_explorer_gentle(hwnd: HWND) {
    unsafe {
        if IsZoomed(hwnd).as_bool() {
            return;
        }
        let mut target = RECT::default();
        if GetWindowRect(hwnd, &mut target).is_err() {
            return;
        }
        let target_w = (target.right - target.left).max(280);
        let target_h = (target.bottom - target.top).max(200);

        let mut pt = POINT::default();
        if GetCursorPos(&mut pt).is_err() {
            return;
        }

        // Gentle 88% -> 100% scale at 60fps so Explorer never suffers swapchain tearing
        let start_w = target_w as f64 * 0.88;
        let start_h = target_h as f64 * 0.88;
        let target_cx = target.left as f64 + target_w as f64 / 2.0;
        let target_cy = target.top as f64 + target_h as f64 / 2.0;
        let start_cx = pt.x as f64 * 0.2 + target_cx * 0.8;
        let start_cy = pt.y as f64 * 0.2 + target_cy * 0.8;

        let duration = Duration::from_millis(200);
        let started = Instant::now();

        loop {
            let p = (started.elapsed().as_secs_f64() / duration.as_secs_f64()).min(1.0);
            let inv = 1.0 - p;
            let ease = 1.0 - inv * inv * inv;

            let cur_w = (start_w + (target_w as f64 - start_w) * ease).round() as i32;
            let cur_h = (start_h + (target_h as f64 - start_h) * ease).round() as i32;
            let cur_cx = start_cx + (target_cx - start_cx) * ease;
            let cur_cy = start_cy + (target_cy - start_cy) * ease;
            let cur_x = (cur_cx - cur_w as f64 / 2.0).round() as i32;
            let cur_y = (cur_cy - cur_h as f64 / 2.0).round() as i32;

            let _ = SetWindowPos(
                hwnd,
                None,
                cur_x,
                cur_y,
                cur_w,
                cur_h,
                SWP_ASYNCWINDOWPOS | SWP_NOZORDER | SWP_NOACTIVATE,
            );

            if p >= 1.0 {
                break;
            }
            std::thread::sleep(Duration::from_millis(16));
        }

        let _ = SetWindowPos(
            hwnd,
            None,
            target.left,
            target.top,
            target_w,
            target_h,
            SWP_ASYNCWINDOWPOS | SWP_NOZORDER | SWP_NOACTIVATE,
        );
    }
}

pub fn start_explorer_animator() {
    #[cfg(windows)]
    std::thread::spawn(|| {
        let mut seen: HashSet<isize> = list_explorer_hwnds().into_iter().collect();

        loop {
            std::thread::sleep(Duration::from_millis(32));
            let current = list_explorer_hwnds();
            let current_set: HashSet<isize> = current.iter().copied().collect();

            if FOLDER_ANIM_ENABLED.load(Ordering::Relaxed)
                && !crate::window_manager::is_os_reduced_motion()
            {
                for raw_hwnd in current {
                    if !seen.contains(&raw_hwnd) {
                        std::thread::spawn(move || {
                            let hwnd = HWND(raw_hwnd as *mut core::ffi::c_void);
                            animate_explorer_gentle(hwnd);
                        });
                    }
                }
            }

            seen = current_set;
        }
    });
}
