use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::fs;
use std::path::{Path, PathBuf};
use tauri::{AppHandle, Manager};

#[cfg(windows)]
use windows::Win32::Foundation::LocalFree;
#[cfg(windows)]
use windows::Win32::Security::Cryptography::{
    CryptProtectData, CryptUnprotectData, CRYPTPROTECT_UI_FORBIDDEN, CRYPT_INTEGER_BLOB,
};

#[derive(Serialize, Deserialize, Clone)]
pub struct PermissionEntry {
    pub id: String,
    pub name: String,
    pub reason: String,
    pub granted: bool,
}

#[derive(Serialize, Deserialize, Clone)]
pub struct SecurityEvent {
    pub timestamp_ms: u128,
    pub severity: String,
    pub category: String,
    pub message: String,
}

#[derive(Serialize)]
pub struct SecurityOverview {
    pub csp_enabled: bool,
    pub dpapi_available: bool,
    pub permissions: Vec<PermissionEntry>,
    pub events: Vec<SecurityEvent>,
}

fn default_permissions() -> Vec<PermissionEntry> {
    vec![
        PermissionEntry {
            id: "app_launcher".into(),
            name: "Application Launcher & Split Snapper".into(),
            reason: "Allows the Right-Edge Notch to launch pinned apps and snap windows".into(),
            granted: true,
        },
        PermissionEntry {
            id: "window_capture".into(),
            name: "Window Thumbnail Capture".into(),
            reason: "Allows Task Deck Switcher to capture open window previews".into(),
            granted: true,
        },
        PermissionEntry {
            id: "system_cleaner".into(),
            name: "Temp Cleaner & Quarantine".into(),
            reason: "Allows scanning and moving temporary files to Quarantine".into(),
            granted: true,
        },
        PermissionEntry {
            id: "registry_tweaks".into(),
            name: "User Registry Tweaks & Folder Icon".into(),
            reason: "Allows reversible HKCU registry tweaks and translucent folder icons".into(),
            granted: true,
        },
        PermissionEntry {
            id: "notion_network".into(),
            name: "Notion External API".into(),
            reason: "Allows Notion Widget to connect to api.notion.com using your token".into(),
            granted: false,
        },
        PermissionEntry {
            id: "updater_network".into(),
            name: "GitHub & Winget Update Checks".into(),
            reason: "Allows on-demand update checks via GitHub API and winget".into(),
            granted: false,
        },
    ]
}

fn now_ms() -> u128 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_millis())
        .unwrap_or(0)
}

fn sec_file(app: &AppHandle, name: &str) -> Result<PathBuf, String> {
    let dir = app
        .path()
        .app_data_dir()
        .map_err(|e| format!("Failed to resolve app data dir: {e}"))?;
    fs::create_dir_all(&dir).map_err(|e| format!("Failed to create app data dir: {e}"))?;
    Ok(dir.join(name))
}

fn read_permissions_map(app: &AppHandle) -> HashMap<String, bool> {
    let Ok(path) = sec_file(app, "permissions.json") else {
        return HashMap::new();
    };
    fs::read_to_string(path)
        .ok()
        .and_then(|s| serde_json::from_str(&s).ok())
        .unwrap_or_default()
}

fn write_permissions_map(app: &AppHandle, map: &HashMap<String, bool>) -> Result<(), String> {
    let path = sec_file(app, "permissions.json")?;
    let body = serde_json::to_string_pretty(map).map_err(|e| e.to_string())?;
    fs::write(path, body).map_err(|e| format!("Failed to save permissions: {e}"))
}

pub fn log_security_event(app: &AppHandle, severity: &str, category: &str, message: &str) {
    let Ok(path) = sec_file(app, "security_events.json") else {
        return;
    };
    let mut events: Vec<SecurityEvent> = fs::read_to_string(&path)
        .ok()
        .and_then(|s| serde_json::from_str(&s).ok())
        .unwrap_or_default();

    events.insert(
        0,
        SecurityEvent {
            timestamp_ms: now_ms(),
            severity: severity.to_string(),
            category: category.to_string(),
            message: message.to_string(),
        },
    );
    events.truncate(100);
    if let Ok(body) = serde_json::to_string_pretty(&events) {
        let _ = fs::write(path, body);
    }
}

pub fn is_permission_granted(app: &AppHandle, perm_id: &str) -> bool {
    let saved = read_permissions_map(app);
    if let Some(&val) = saved.get(perm_id) {
        return val;
    }
    default_permissions()
        .into_iter()
        .find(|p| p.id == perm_id)
        .map(|p| p.granted)
        .unwrap_or(false)
}

pub fn require_permission(app: &AppHandle, perm_id: &str) -> Result<(), String> {
    if is_permission_granted(app, perm_id) {
        return Ok(());
    }
    log_security_event(
        app,
        "Warning",
        "PermissionDenied",
        &format!("Blocked action requiring '{perm_id}' permission."),
    );
    Err(format!(
        "Permission '{perm_id}' is currently revoked. Enable it in DEXOS Security Settings."
    ))
}

#[tauri::command]
pub fn get_security_overview(app: AppHandle) -> SecurityOverview {
    let saved = read_permissions_map(&app);
    let permissions = default_permissions()
        .into_iter()
        .map(|mut p| {
            if let Some(&val) = saved.get(&p.id) {
                p.granted = val;
            }
            p
        })
        .collect();

    let events = sec_file(&app, "security_events.json")
        .ok()
        .and_then(|p| fs::read_to_string(p).ok())
        .and_then(|s| serde_json::from_str(&s).ok())
        .unwrap_or_default();

    SecurityOverview {
        csp_enabled: true,
        dpapi_available: cfg!(windows),
        permissions,
        events,
    }
}

#[tauri::command]
pub fn set_permission(app: AppHandle, id: String, granted: bool) -> Result<SecurityOverview, String> {
    let valid = default_permissions().iter().any(|p| p.id == id);
    if !valid {
        return Err("Unknown permission ID.".to_string());
    }
    let mut map = read_permissions_map(&app);
    map.insert(id.clone(), granted);
    write_permissions_map(&app, &map)?;
    log_security_event(
        &app,
        "Info",
        "PermissionChange",
        &format!(
            "Permission '{id}' {}.",
            if granted { "granted" } else { "revoked" }
        ),
    );
    Ok(get_security_overview(app))
}

#[tauri::command]
pub fn clear_security_events(app: AppHandle) -> Result<SecurityOverview, String> {
    let path = sec_file(&app, "security_events.json")?;
    if path.exists() {
        fs::remove_file(path).map_err(|e| e.to_string())?;
    }
    Ok(get_security_overview(app))
}

// --- Input & Path Validation Helpers ---

pub fn validate_notion_id(raw: &str) -> Result<String, String> {
    let clean = raw.trim();
    if clean.is_empty() || clean.len() > 64 {
        return Err("Invalid Notion ID length.".to_string());
    }
    if !clean.chars().all(|c| c.is_ascii_hexdigit() || c == '-') {
        return Err("Notion ID contains invalid characters.".to_string());
    }
    Ok(clean.to_string())
}

pub fn validate_batch_id(raw: &str) -> Result<String, String> {
    let clean = raw.trim();
    if !clean.starts_with("batch-") || clean.len() > 48 {
        return Err("Invalid quarantine batch ID.".to_string());
    }
    if !clean
        .chars()
        .all(|c| c.is_ascii_alphanumeric() || c == '-')
    {
        return Err("Quarantine batch ID contains invalid characters.".to_string());
    }
    Ok(clean.to_string())
}

pub fn ensure_contained_path(root: &Path, candidate: &Path) -> Result<(), String> {
    let canon_root = root
        .canonicalize()
        .map_err(|e| format!("Failed to canonicalize root: {e}"))?;
    let canon_cand = candidate
        .canonicalize()
        .map_err(|e| format!("Failed to canonicalize path: {e}"))?;
    if !canon_cand.starts_with(&canon_root) {
        return Err("Path traversal attempt blocked.".to_string());
    }
    Ok(())
}

pub fn validate_winget_id(raw: &str) -> Result<String, String> {
    let clean = raw.trim();
    if clean.is_empty() || clean.len() > 128 || clean.starts_with('-') {
        return Err("Invalid package ID.".to_string());
    }
    if !clean
        .chars()
        .all(|c| c.is_ascii_alphanumeric() || matches!(c, '.' | '_' | '-'))
    {
        return Err("Package ID contains disallowed characters.".to_string());
    }
    Ok(clean.to_string())
}

#[derive(PartialEq, Eq, Debug)]
pub enum SafeLaunchKind {
    HttpsUrl,
    SettingsUri,
    Executable,
}

pub fn validate_launch_target(raw: &str) -> Result<(SafeLaunchKind, String), String> {
    let clean = raw.trim();
    if clean.is_empty() || clean.len() > 260 {
        return Err("Invalid launch target.".to_string());
    }
    // Block all shell metacharacters & control chars
    if clean.chars().any(|c| {
        c.is_control() || matches!(c, '&' | '|' | ';' | '<' | '>' | '^' | '%' | '`' | '$')
    }) {
        return Err("Launch target contains disallowed shell characters.".to_string());
    }
    if clean.starts_with("https://") {
        return Ok((SafeLaunchKind::HttpsUrl, clean.to_string()));
    }
    if clean == "ms-settings:" || clean.starts_with("ms-settings:") {
        if clean
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || matches!(c, ':' | '-'))
        {
            return Ok((SafeLaunchKind::SettingsUri, clean.to_string()));
        }
        return Err("Invalid ms-settings URI.".to_string());
    }
    let lower = clean.to_lowercase();
    if lower.ends_with(".exe") || !clean.contains(':') {
        return Ok((SafeLaunchKind::Executable, clean.to_string()));
    }
    Err("Only .exe paths, https:// URLs, or ms-settings: URIs are permitted.".to_string())
}

// --- Windows DPAPI Encryption at Rest ---

pub fn protect_secret(plaintext: &str) -> Result<String, String> {
    #[cfg(windows)]
    {
        let mut bytes = plaintext.as_bytes().to_vec();
        let in_blob = CRYPT_INTEGER_BLOB {
            cbData: bytes.len() as u32,
            pbData: bytes.as_mut_ptr(),
        };
        let mut out_blob = CRYPT_INTEGER_BLOB::default();
        let ok = unsafe {
            CryptProtectData(
                &in_blob,
                None,
                None,
                None,
                None,
                CRYPTPROTECT_UI_FORBIDDEN,
                &mut out_blob,
            )
        };
        if ok.is_err() || out_blob.pbData.is_null() {
            return Err("Failed to encrypt secret with Windows DPAPI.".to_string());
        }
        let enc_slice =
            unsafe { std::slice::from_raw_parts(out_blob.pbData, out_blob.cbData as usize) };
        let b64 = base64_encode(enc_slice);
        unsafe {
            let _ = LocalFree(Some(windows::Win32::Foundation::HLOCAL(
                out_blob.pbData as *mut _,
            )));
        }
        Ok(b64)
    }
    #[cfg(not(windows))]
    {
        let _ = plaintext;
        Err("DPAPI protection is only available on Windows.".to_string())
    }
}

pub fn unprotect_secret(b64: &str) -> Result<String, String> {
    #[cfg(windows)]
    {
        let mut enc = base64_decode(b64)?;
        let in_blob = CRYPT_INTEGER_BLOB {
            cbData: enc.len() as u32,
            pbData: enc.as_mut_ptr(),
        };
        let mut out_blob = CRYPT_INTEGER_BLOB::default();
        let ok = unsafe {
            CryptUnprotectData(
                &in_blob,
                None,
                None,
                None,
                None,
                CRYPTPROTECT_UI_FORBIDDEN,
                &mut out_blob,
            )
        };
        if ok.is_err() || out_blob.pbData.is_null() {
            return Err("Failed to decrypt secret with Windows DPAPI.".to_string());
        }
        let dec_slice =
            unsafe { std::slice::from_raw_parts(out_blob.pbData, out_blob.cbData as usize) };
        let res = String::from_utf8(dec_slice.to_vec())
            .map_err(|_| "Decrypted secret is not valid UTF-8.".to_string());
        unsafe {
            let _ = LocalFree(Some(windows::Win32::Foundation::HLOCAL(
                out_blob.pbData as *mut _,
            )));
        }
        res
    }
    #[cfg(not(windows))]
    {
        let _ = b64;
        Err("DPAPI protection is only available on Windows.".to_string())
    }
}

fn base64_encode(data: &[u8]) -> String {
    const TABLE: &[u8; 64] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    let mut out = String::with_capacity(((data.len() + 2) / 3) * 4);
    for chunk in data.chunks(3) {
        let b0 = chunk[0] as u32;
        let b1 = if chunk.len() > 1 { chunk[1] as u32 } else { 0 };
        let b2 = if chunk.len() > 2 { chunk[2] as u32 } else { 0 };
        let n = (b0 << 16) | (b1 << 8) | b2;
        out.push(TABLE[((n >> 18) & 63) as usize] as char);
        out.push(TABLE[((n >> 12) & 63) as usize] as char);
        out.push(if chunk.len() > 1 {
            TABLE[((n >> 6) & 63) as usize] as char
        } else {
            '='
        });
        out.push(if chunk.len() > 2 {
            TABLE[(n & 63) as usize] as char
        } else {
            '='
        });
    }
    out
}

fn base64_decode(input: &str) -> Result<Vec<u8>, String> {
    let val = |b: u8| -> Option<u8> {
        match b {
            b'A'..=b'Z' => Some(b - b'A'),
            b'a'..=b'z' => Some(b - b'a' + 26),
            b'0'..=b'9' => Some(b - b'0' + 52),
            b'+' => Some(62),
            b'/' => Some(63),
            _ => None,
        }
    };
    let bytes = input.trim().as_bytes();
    if bytes.len() % 4 != 0 {
        return Err("Invalid base64 length.".to_string());
    }
    let mut out = Vec::with_capacity((bytes.len() / 4) * 3);
    for chunk in bytes.chunks(4) {
        let v0 = val(chunk[0]).ok_or("Invalid base64 char")?;
        let v1 = val(chunk[1]).ok_or("Invalid base64 char")?;
        out.push((v0 << 2) | (v1 >> 4));
        if chunk[2] != b'=' {
            let v2 = val(chunk[2]).ok_or("Invalid base64 char")?;
            out.push((v1 << 4) | (v2 >> 2));
            if chunk[3] != b'=' {
                let v3 = val(chunk[3]).ok_or("Invalid base64 char")?;
                out.push((v2 << 6) | v3);
            }
        }
    }
    Ok(out)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn blocks_command_injection_targets() {
        assert!(validate_launch_target("notepad.exe & calc.exe").is_err());
        assert!(validate_launch_target("cmd.exe | whoami").is_err());
        assert!(validate_launch_target("javascript:alert(1)").is_err());
        assert!(validate_launch_target("http://insecure.example.com").is_err());
        assert_eq!(
            validate_launch_target("notepad.exe").unwrap().0,
            SafeLaunchKind::Executable
        );
        assert_eq!(
            validate_launch_target("https://notion.so").unwrap().0,
            SafeLaunchKind::HttpsUrl
        );
    }

    #[test]
    fn blocks_path_traversal_batch_ids() {
        assert!(validate_batch_id("../outside").is_err());
        assert!(validate_batch_id("batch-12345/../../etc").is_err());
        assert!(validate_batch_id("batch-1700000000").is_ok());
    }

    #[test]
    fn validates_notion_ids_and_winget_ids() {
        assert!(validate_notion_id("../../users").is_err());
        assert!(validate_notion_id("1234abcd-5678-90ef-1234-567890abcdef").is_ok());
        assert!(validate_winget_id("--all").is_err());
        assert!(validate_winget_id("Microsoft.VisualStudioCode").is_ok());
    }

    #[cfg(windows)]
    #[test]
    fn dpapi_roundtrip_encrypts_secret() {
        let secret = "secret_notion_test_token_12345";
        let enc = protect_secret(secret).unwrap();
        assert_ne!(enc, secret);
        let dec = unprotect_secret(&enc).unwrap();
        assert_eq!(dec, secret);
    }
}
