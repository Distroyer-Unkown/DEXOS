use serde::{Deserialize, Serialize};
use std::fs;
use std::path::PathBuf;
use tauri::{AppHandle, Manager};

#[cfg(windows)]
use winreg::{enums::HKEY_CURRENT_USER, RegKey};

#[derive(Serialize, Clone)]
pub struct TweakStatus {
    pub id: String,
    pub name: String,
    pub description: String,
    pub applied: bool,
    pub has_backup: bool,
}

#[derive(Serialize, Deserialize, Clone)]
struct TweakBackup {
    tweak_id: String,
    had_original: bool,
    original_dword: Option<u32>,
    original_str: Option<String>,
    applied_at_ms: u128,
}

#[derive(Serialize, Deserialize, Clone)]
pub struct AuditEntry {
    pub timestamp_ms: u128,
    pub tweak_id: String,
    pub tweak_name: String,
    pub action: String,
}

enum RegValueSpec {
    Dword(u32),
    Sz(&'static str),
}

struct TweakDef {
    id: &'static str,
    name: &'static str,
    description: &'static str,
    subkey: &'static str,
    value_name: &'static str,
    target_value: RegValueSpec,
    delete_subkey_on_rollback_if_missing: bool,
}

const TWEAKS: &[TweakDef] = &[
    TweakDef {
        id: "show_file_ext",
        name: "Show File Extensions",
        description: "Always display file extensions in File Explorer",
        subkey: r"Software\Microsoft\Windows\CurrentVersion\Explorer\Advanced",
        value_name: "HideFileExt",
        target_value: RegValueSpec::Dword(0),
        delete_subkey_on_rollback_if_missing: false,
    },
    TweakDef {
        id: "show_hidden_files",
        name: "Show Hidden Files",
        description: "Display hidden files and folders in File Explorer",
        subkey: r"Software\Microsoft\Windows\CurrentVersion\Explorer\Advanced",
        value_name: "Hidden",
        target_value: RegValueSpec::Dword(1),
        delete_subkey_on_rollback_if_missing: false,
    },
    TweakDef {
        id: "classic_context_menu",
        name: "Classic Context Menu",
        description: "Restore full Windows 10 right-click menu (restart Explorer to see)",
        subkey: r"Software\Classes\CLSID\{86ca1aa0-34aa-4e8b-a509-50c905bae2a2}\InprocServer32",
        value_name: "",
        target_value: RegValueSpec::Sz(""),
        delete_subkey_on_rollback_if_missing: true,
    },
    TweakDef {
        id: "disable_bing_search",
        name: "Disable Bing Start Search",
        description: "Keep Windows Start menu search local without web results",
        subkey: r"Software\Policies\Microsoft\Windows\Explorer",
        value_name: "DisableSearchBoxSuggestions",
        target_value: RegValueSpec::Dword(1),
        delete_subkey_on_rollback_if_missing: false,
    },
    TweakDef {
        id: "disable_lock_tips",
        name: "Disable Lock Screen Tips",
        description: "Remove promotional tips and tricks on the lock screen",
        subkey: r"Software\Microsoft\Windows\CurrentVersion\ContentDeliveryManager",
        value_name: "SubscribedContent-338387Enabled",
        target_value: RegValueSpec::Dword(0),
        delete_subkey_on_rollback_if_missing: false,
    },
    TweakDef {
        id: "snappy_menus",
        name: "Snappy Menu Delay",
        description: "Reduce menu hover open delay to 50ms for faster UI feel",
        subkey: r"Control Panel\Desktop",
        value_name: "MenuShowDelay",
        target_value: RegValueSpec::Sz("50"),
        delete_subkey_on_rollback_if_missing: false,
    },
];

fn now_ms() -> u128 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_millis())
        .unwrap_or(0)
}

fn data_file(app: &AppHandle, name: &str) -> Result<PathBuf, String> {
    let dir = app
        .path()
        .app_data_dir()
        .map_err(|e| format!("Failed to resolve app data dir: {e}"))?;
    fs::create_dir_all(&dir).map_err(|e| format!("Failed to create app data dir: {e}"))?;
    Ok(dir.join(name))
}

fn read_backups(app: &AppHandle) -> Vec<TweakBackup> {
    let Ok(path) = data_file(app, "tweaks_backup.json") else {
        return Vec::new();
    };
    fs::read_to_string(path)
        .ok()
        .and_then(|s| serde_json::from_str(&s).ok())
        .unwrap_or_default()
}

fn write_backups(app: &AppHandle, list: &[TweakBackup]) -> Result<(), String> {
    let path = data_file(app, "tweaks_backup.json")?;
    let body = serde_json::to_string_pretty(list).map_err(|e| e.to_string())?;
    fs::write(path, body).map_err(|e| format!("Failed to save tweak backups: {e}"))
}

fn read_audit(app: &AppHandle) -> Vec<AuditEntry> {
    let Ok(path) = data_file(app, "tweaks_audit.json") else {
        return Vec::new();
    };
    fs::read_to_string(path)
        .ok()
        .and_then(|s| serde_json::from_str(&s).ok())
        .unwrap_or_default()
}

fn append_audit(app: &AppHandle, tweak_id: &str, tweak_name: &str, action: &str) {
    let Ok(path) = data_file(app, "tweaks_audit.json") else {
        return;
    };
    let mut entries = read_audit(app);
    entries.insert(
        0,
        AuditEntry {
            timestamp_ms: now_ms(),
            tweak_id: tweak_id.to_string(),
            tweak_name: tweak_name.to_string(),
            action: action.to_string(),
        },
    );
    entries.truncate(50);
    if let Ok(body) = serde_json::to_string_pretty(&entries) {
        let _ = fs::write(path, body);
    }
}

#[cfg(windows)]
fn is_tweak_currently_applied(def: &TweakDef) -> bool {
    let hkcu = RegKey::predef(HKEY_CURRENT_USER);
    let Ok(key) = hkcu.open_subkey(def.subkey) else {
        return false;
    };
    match def.target_value {
        RegValueSpec::Dword(target) => key
            .get_value::<u32, _>(def.value_name)
            .map(|v| v == target)
            .unwrap_or(false),
        RegValueSpec::Sz(target) => key
            .get_value::<String, _>(def.value_name)
            .map(|v| v == target)
            .unwrap_or(false),
    }
}

#[cfg(not(windows))]
fn is_tweak_currently_applied(_def: &TweakDef) -> bool {
    false
}

#[tauri::command]
pub fn list_tweaks(app: AppHandle) -> Vec<TweakStatus> {
    let backups = read_backups(&app);
    TWEAKS
        .iter()
        .map(|def| TweakStatus {
            id: def.id.to_string(),
            name: def.name.to_string(),
            description: def.description.to_string(),
            applied: is_tweak_currently_applied(def),
            has_backup: backups.iter().any(|b| b.tweak_id == def.id),
        })
        .collect()
}

#[tauri::command]
pub fn get_tweak_audit_log(app: AppHandle) -> Vec<AuditEntry> {
    read_audit(&app)
}

#[tauri::command]
pub fn apply_tweak(app: AppHandle, id: String) -> Result<Vec<TweakStatus>, String> {
    crate::security::require_permission(&app, "registry_tweaks")?;
    let def = TWEAKS
        .iter()
        .find(|t| t.id == id)
        .ok_or_else(|| "Unknown tweak ID.".to_string())?;

    #[cfg(windows)]
    {
        let hkcu = RegKey::predef(HKEY_CURRENT_USER);
        let mut backups = read_backups(&app);

        if !backups.iter().any(|b| b.tweak_id == def.id) {
            let (had_original, original_dword, original_str) =
                if let Ok(existing) = hkcu.open_subkey(def.subkey) {
                    match def.target_value {
                        RegValueSpec::Dword(_) => match existing.get_value::<u32, _>(def.value_name) {
                            Ok(v) => (true, Some(v), None),
                            Err(_) => (false, None, None),
                        },
                        RegValueSpec::Sz(_) => match existing.get_value::<String, _>(def.value_name) {
                            Ok(v) => (true, None, Some(v)),
                            Err(_) => (false, None, None),
                        },
                    }
                } else {
                    (false, None, None)
                };

            backups.push(TweakBackup {
                tweak_id: def.id.to_string(),
                had_original,
                original_dword,
                original_str,
                applied_at_ms: now_ms(),
            });
            write_backups(&app, &backups)?;
        }

        let (key, _) = hkcu
            .create_subkey(def.subkey)
            .map_err(|e| format!("Failed to open registry key: {e}"))?;
        match def.target_value {
            RegValueSpec::Dword(v) => key
                .set_value(def.value_name, &v)
                .map_err(|e| format!("Failed to set DWORD value: {e}"))?,
            RegValueSpec::Sz(v) => key
                .set_value(def.value_name, &v)
                .map_err(|e| format!("Failed to set string value: {e}"))?,
        }
    }

    append_audit(&app, def.id, def.name, "Applied");
    Ok(list_tweaks(app))
}

#[tauri::command]
pub fn rollback_tweak(app: AppHandle, id: String) -> Result<Vec<TweakStatus>, String> {
    crate::security::require_permission(&app, "registry_tweaks")?;
    let def = TWEAKS
        .iter()
        .find(|t| t.id == id)
        .ok_or_else(|| "Unknown tweak ID.".to_string())?;

    let mut backups = read_backups(&app);
    let pos = backups
        .iter()
        .position(|b| b.tweak_id == def.id)
        .ok_or_else(|| "No backup found for this tweak.".to_string())?;
    let backup = backups.remove(pos);

    #[cfg(windows)]
    {
        let hkcu = RegKey::predef(HKEY_CURRENT_USER);
        if backup.had_original {
            let (key, _) = hkcu
                .create_subkey(def.subkey)
                .map_err(|e| format!("Failed to open registry key: {e}"))?;
            if let Some(v) = backup.original_dword {
                key.set_value(def.value_name, &v)
                    .map_err(|e| format!("Failed to restore DWORD: {e}"))?;
            } else if let Some(v) = backup.original_str {
                key.set_value(def.value_name, &v)
                    .map_err(|e| format!("Failed to restore string: {e}"))?;
            }
        } else if def.delete_subkey_on_rollback_if_missing {
            let _ = hkcu.delete_subkey_all(
                r"Software\Classes\CLSID\{86ca1aa0-34aa-4e8b-a509-50c905bae2a2}",
            );
        } else if let Ok(key) = hkcu.open_subkey_with_flags(def.subkey, winreg::enums::KEY_SET_VALUE)
        {
            let _ = key.delete_value(def.value_name);
        }
    }

    write_backups(&app, &backups)?;
    append_audit(&app, def.id, def.name, "Rolled Back");
    Ok(list_tweaks(app))
}
