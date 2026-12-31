use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::fs;
use std::path::PathBuf;
use tauri::{AppHandle, Manager};

const NOTION_VERSION: &str = "2022-06-28";

#[derive(Serialize, Deserialize, Default, Clone)]
struct NotionConfigFile {
    #[serde(default)]
    encrypted_token: String,
    #[serde(default)]
    token: String,
    database_id: String,
}

#[derive(Serialize)]
pub struct NotionConfigStatus {
    pub configured: bool,
    pub database_id: String,
}

#[derive(Serialize)]
pub struct NotionTask {
    pub id: String,
    pub title: String,
    pub completed: bool,
    pub check_prop_name: String,
    pub check_prop_type: String,
}

fn config_path(app: &AppHandle) -> Result<PathBuf, String> {
    let dir = app
        .path()
        .app_data_dir()
        .map_err(|e| format!("Failed to resolve app data dir: {e}"))?;
    fs::create_dir_all(&dir).map_err(|e| format!("Failed to create app data dir: {e}"))?;
    Ok(dir.join("notion.json"))
}

fn read_config_raw(app: &AppHandle) -> Result<NotionConfigFile, String> {
    let path = config_path(app)?;
    if !path.exists() {
        return Ok(NotionConfigFile::default());
    }
    let raw = fs::read_to_string(&path).map_err(|e| format!("Failed to read config: {e}"))?;
    serde_json::from_str(&raw).map_err(|e| format!("Invalid config JSON: {e}"))
}

fn resolve_token(cfg: &NotionConfigFile) -> Result<String, String> {
    if !cfg.encrypted_token.is_empty() {
        return crate::security::unprotect_secret(&cfg.encrypted_token);
    }
    if !cfg.token.is_empty() {
        return Ok(cfg.token.clone());
    }
    Err("Notion token is not configured.".to_string())
}

#[tauri::command]
pub fn save_notion_config(
    app: AppHandle,
    token: String,
    database_id: String,
) -> Result<NotionConfigStatus, String> {
    let clean_token = token.trim().to_string();
    let clean_db = crate::security::validate_notion_id(&database_id)?;
    let encrypted_token = if clean_token.is_empty() {
        String::new()
    } else {
        crate::security::protect_secret(&clean_token)?
    };

    let cfg = NotionConfigFile {
        encrypted_token,
        token: String::new(),
        database_id: clean_db.clone(),
    };
    let path = config_path(&app)?;
    let body = serde_json::to_string_pretty(&cfg).map_err(|e| e.to_string())?;
    fs::write(path, body).map_err(|e| format!("Failed to save config: {e}"))?;
    crate::security::log_security_event(
        &app,
        "Info",
        "SecretStored",
        "Notion integration token encrypted with Windows DPAPI.",
    );
    Ok(NotionConfigStatus {
        configured: !clean_token.is_empty() && !clean_db.is_empty(),
        database_id: clean_db,
    })
}

#[tauri::command]
pub fn get_notion_config(app: AppHandle) -> NotionConfigStatus {
    match read_config_raw(&app) {
        Ok(cfg) => NotionConfigStatus {
            configured: (!cfg.encrypted_token.is_empty() || !cfg.token.is_empty())
                && !cfg.database_id.is_empty(),
            database_id: cfg.database_id,
        },
        Err(_) => NotionConfigStatus {
            configured: false,
            database_id: String::new(),
        },
    }
}

fn extract_title(props: &serde_json::Map<String, Value>) -> String {
    for val in props.values() {
        if val.get("type").and_then(|v| v.as_str()) == Some("title") {
            if let Some(arr) = val.get("title").and_then(|v| v.as_array()) {
                let text: String = arr
                    .iter()
                    .filter_map(|item| item.get("plain_text").and_then(|t| t.as_str()))
                    .collect::<Vec<_>>()
                    .join("");
                if !text.is_empty() {
                    return text;
                }
            }
        }
    }
    "Untitled".to_string()
}

fn extract_check_state(props: &serde_json::Map<String, Value>) -> (bool, String, String) {
    for (name, val) in props {
        if val.get("type").and_then(|v| v.as_str()) == Some("checkbox") {
            let checked = val
                .get("checkbox")
                .and_then(|v| v.as_bool())
                .unwrap_or(false);
            return (checked, name.clone(), "checkbox".to_string());
        }
    }
    for (name, val) in props {
        if val.get("type").and_then(|v| v.as_str()) == Some("status") {
            let status_name = val
                .get("status")
                .and_then(|s| s.get("name"))
                .and_then(|n| n.as_str())
                .unwrap_or("");
            let done = matches!(
                status_name.to_lowercase().as_str(),
                "done" | "complete" | "completed"
            );
            return (done, name.clone(), "status".to_string());
        }
    }
    (false, String::new(), String::new())
}

#[tauri::command]
pub async fn fetch_notion_tasks(app: AppHandle) -> Result<Vec<NotionTask>, String> {
    crate::security::require_permission(&app, "notion_network")?;
    let cfg = read_config_raw(&app)?;
    let token = resolve_token(&cfg)?;
    let db_id = crate::security::validate_notion_id(&cfg.database_id)?;

    let client = reqwest::Client::new();
    let url = format!("https://api.notion.com/v1/databases/{db_id}/query");
    let resp = client
        .post(&url)
        .bearer_auth(&token)
        .header("Notion-Version", NOTION_VERSION)
        .json(&json!({ "page_size": 12 }))
        .send()
        .await
        .map_err(|e| format!("Network error: {e}"))?;

    if !resp.status().is_success() {
        return Err(format!("Notion API returned status {}.", resp.status()));
    }

    let data: Value = resp
        .json()
        .await
        .map_err(|e| format!("Invalid Notion response: {e}"))?;
    let results = data
        .get("results")
        .and_then(|v| v.as_array())
        .cloned()
        .unwrap_or_default();

    let mut tasks = Vec::new();
    for page in results {
        let Some(id) = page.get("id").and_then(|v| v.as_str()) else {
            continue;
        };
        let Some(props) = page.get("properties").and_then(|v| v.as_object()) else {
            continue;
        };
        let title = extract_title(props);
        let (completed, check_prop_name, check_prop_type) = extract_check_state(props);
        tasks.push(NotionTask {
            id: id.to_string(),
            title,
            completed,
            check_prop_name,
            check_prop_type,
        });
    }

    Ok(tasks)
}

#[tauri::command]
pub async fn toggle_notion_task(
    app: AppHandle,
    page_id: String,
    prop_name: String,
    prop_type: String,
    completed: bool,
) -> Result<bool, String> {
    crate::security::require_permission(&app, "notion_network")?;
    let cfg = read_config_raw(&app)?;
    let token = resolve_token(&cfg)?;
    let clean_page = crate::security::validate_notion_id(&page_id)?;
    if prop_name.is_empty() {
        return Err("Missing checkbox/status property.".to_string());
    }

    let prop_payload = match prop_type.as_str() {
        "checkbox" => json!({ "checkbox": completed }),
        "status" => json!({ "status": { "name": if completed { "Done" } else { "Not started" } } }),
        _ => return Err("Task has no checkbox or status property.".to_string()),
    };

    let client = reqwest::Client::new();
    let url = format!("https://api.notion.com/v1/pages/{clean_page}");
    let resp = client
        .patch(&url)
        .bearer_auth(&token)
        .header("Notion-Version", NOTION_VERSION)
        .json(&json!({
            "properties": {
                prop_name: prop_payload
            }
        }))
        .send()
        .await
        .map_err(|e| format!("Network error: {e}"))?;

    if !resp.status().is_success() {
        return Err(format!("Notion API returned status {}.", resp.status()));
    }

    Ok(completed)
}

#[tauri::command]
pub async fn add_notion_task(app: AppHandle, title: String) -> Result<(), String> {
    crate::security::require_permission(&app, "notion_network")?;
    let cfg = read_config_raw(&app)?;
    let token = resolve_token(&cfg)?;
    let db_id = crate::security::validate_notion_id(&cfg.database_id)?;
    let clean_title = title.trim();
    if clean_title.is_empty() || clean_title.len() > 200 {
        return Err("Task title must be 1..200 characters.".to_string());
    }

    let client = reqwest::Client::new();
    let db_resp = client
        .get(format!("https://api.notion.com/v1/databases/{db_id}"))
        .bearer_auth(&token)
        .header("Notion-Version", NOTION_VERSION)
        .send()
        .await
        .map_err(|e| format!("Network error: {e}"))?;

    let db_json: Value = db_resp
        .json()
        .await
        .map_err(|e| format!("Failed to read database schema: {e}"))?;

    let title_prop_name = db_json
        .get("properties")
        .and_then(|p| p.as_object())
        .and_then(|props| {
            props.iter().find_map(|(k, v)| {
                if v.get("type").and_then(|t| t.as_str()) == Some("title") {
                    Some(k.clone())
                } else {
                    None
                }
            })
        })
        .unwrap_or_else(|| "Name".to_string());

    let resp = client
        .post("https://api.notion.com/v1/pages")
        .bearer_auth(&token)
        .header("Notion-Version", NOTION_VERSION)
        .json(&json!({
            "parent": { "database_id": db_id },
            "properties": {
                title_prop_name: {
                    "title": [{ "text": { "content": clean_title } }]
                }
            }
        }))
        .send()
        .await
        .map_err(|e| format!("Network error: {e}"))?;

    if !resp.status().is_success() {
        return Err(format!("Notion API returned status {}.", resp.status()));
    }

    Ok(())
}
