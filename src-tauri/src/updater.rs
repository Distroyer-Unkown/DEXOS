use serde::Serialize;
use serde_json::Value;

#[cfg(windows)]
use std::os::windows::process::CommandExt;

#[cfg(windows)]
const CREATE_NO_WINDOW: u32 = 0x08000000;

#[derive(Serialize)]
pub struct DexosUpdateInfo {
    pub current_version: String,
    pub latest_sha: String,
    pub latest_message: String,
    pub repo_url: String,
}

#[derive(Serialize)]
pub struct AppUpdateItem {
    pub name: String,
    pub id: String,
    pub current_version: String,
    pub available_version: String,
}

#[tauri::command]
pub async fn check_dexos_update() -> Result<DexosUpdateInfo, String> {
    let client = reqwest::Client::new();
    let resp = client
        .get("https://api.github.com/repos/Distroyer-Unkown/DEXOS/commits/main")
        .header("User-Agent", "DEXOS-Local-Updater")
        .send()
        .await
        .map_err(|e| format!("Network error: {e}"))?;

    if !resp.status().is_success() {
        return Err(format!("GitHub check returned {}", resp.status()));
    }

    let data: Value = resp
        .json()
        .await
        .map_err(|e| format!("Invalid GitHub response: {e}"))?;

    let full_sha = data
        .get("sha")
        .and_then(|v| v.as_str())
        .unwrap_or("")
        .to_string();
    let short_sha: String = full_sha.chars().take(7).collect();
    let message = data
        .get("commit")
        .and_then(|c| c.get("message"))
        .and_then(|m| m.as_str())
        .unwrap_or("")
        .lines()
        .next()
        .unwrap_or("")
        .to_string();

    Ok(DexosUpdateInfo {
        current_version: env!("CARGO_PKG_VERSION").to_string(),
        latest_sha: short_sha,
        latest_message: message,
        repo_url: "https://github.com/Distroyer-Unkown/DEXOS".to_string(),
    })
}

#[tauri::command]
pub async fn check_app_updates() -> Result<Vec<AppUpdateItem>, String> {
    #[cfg(windows)]
    {
        let output = std::process::Command::new("winget")
            .args(["upgrade", "--accept-source-agreements"])
            .creation_flags(CREATE_NO_WINDOW)
            .output()
            .map_err(|e| format!("Failed to run winget: {e}"))?;

        let stdout = String::from_utf8_lossy(&output.stdout);
        let mut lines = stdout.lines();
        let mut header_line: Option<String> = None;

        for line in lines.by_ref() {
            if line.contains("Name") && line.contains("Id") && line.contains("Available") {
                header_line = Some(line.to_string());
                break;
            }
        }

        let Some(header) = header_line else {
            return Ok(Vec::new());
        };

        // Skip separator line (---)
        let _ = lines.next();

        let id_col = header.find("Id").unwrap_or(0);
        let ver_col = header.find("Version").unwrap_or(0);
        let avail_col = header.find("Available").unwrap_or(0);
        let src_col = header.find("Source").unwrap_or(usize::MAX);

        if id_col == 0 || ver_col <= id_col || avail_col <= ver_col {
            return Ok(Vec::new());
        }

        let mut items = Vec::new();
        for line in lines {
            let trimmed = line.trim();
            if trimmed.is_empty()
                || trimmed.ends_with("upgrades available.")
                || trimmed.starts_with("The following packages")
            {
                continue;
            }
            let chars: Vec<char> = line.chars().collect();
            if chars.len() <= avail_col {
                continue;
            }
            let slice = |start: usize, end: usize| -> String {
                let e = end.min(chars.len());
                if start >= e {
                    return String::new();
                }
                chars[start..e].iter().collect::<String>().trim().to_string()
            };

            let name = slice(0, id_col);
            let id = slice(id_col, ver_col);
            let current_version = slice(ver_col, avail_col);
            let available_version = slice(avail_col, src_col);

            if !name.is_empty() && !id.is_empty() && !available_version.is_empty() {
                items.push(AppUpdateItem {
                    name,
                    id,
                    current_version,
                    available_version,
                });
            }
        }

        Ok(items)
    }

    #[cfg(not(windows))]
    {
        Ok(Vec::new())
    }
}

#[tauri::command]
pub async fn upgrade_app(id: String) -> Result<String, String> {
    #[cfg(windows)]
    {
        let clean_id = id.trim();
        if clean_id.is_empty() {
            return Err("Package ID is required.".to_string());
        }
        let output = std::process::Command::new("winget")
            .args([
                "upgrade",
                "--id",
                clean_id,
                "-e",
                "--accept-source-agreements",
                "--accept-package-agreements",
            ])
            .creation_flags(CREATE_NO_WINDOW)
            .output()
            .map_err(|e| format!("Failed to run winget upgrade: {e}"))?;

        if output.status.success() {
            Ok(format!("Updated {clean_id}."))
        } else {
            let err = String::from_utf8_lossy(&output.stderr);
            let out = String::from_utf8_lossy(&output.stdout);
            Err(format!(
                "Update failed for {clean_id}: {}",
                if !err.trim().is_empty() {
                    err.trim()
                } else {
                    out.trim()
                }
            ))
        }
    }

    #[cfg(not(windows))]
    {
        let _ = id;
        Err("App upgrades are only supported on Windows.".to_string())
    }
}
