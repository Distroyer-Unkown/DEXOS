use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::fs;
use std::path::PathBuf;
use tauri::{AppHandle, Manager};

const NOTION_VERSION: &str = "2022-06-28";

#[derive(Serialize, Deserialize, Default, Clone)]
struct NotionConfigFile {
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

fn read_config(app: &AppHandle) -> Result<NotionConfigFile, String> {
    let path = config_path(app)?;
    if !path.exists() {
        return Ok(NotionConfigFile::default());
    }
    let raw = fs::read_to_string(&path).map_err(|e| format!("Failed to read config: {e}"))?;
    serde_json::from_str(&raw).map_err(|e| format!("Invalid config JSON: {e}"))
}

#[tauri::command]
pub fn save_notion_config(
    app: AppHandle,
    token: String,
    database_id: String,
) -> Result<NotionConfigStatus, String> {
    let clean_token = token.trim().to_string();
    let clean_db = database_id.trim().to_string();
    let cfg = NotionConfigFile {
        token: clean_token.clone(),
        database_id: clean_db.clone(),
    };
    let path = config_path(&app)?;
    let body = serde_json::to_string_pretty(&cfg).map_err(|e| e.to_string())?;
    fs::write(path, body).map_err(|e| format!("Failed to save config: {e}"))?;
    Ok(NotionConfigStatus {
        configured: !clean_token.is_empty() && !clean_db.is_empty(),
        database_id: clean_db,
    })
}

#[tauri::command]
pub fn get_notion_config(app: AppHandle) -> NotionConfigStatus {
    match read_config(&app) {
        Ok(cfg) => NotionConfigStatus {
            configured: !cfg.token.is_empty() && !cfg.database_id.is_empty(),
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
            let done = matches!(status_name.to_lowercase().as_str(), "done" | "complete" | "completed");
            return (done, name.clone(), "status".to_string());
        }
    }
    (false, String::new(), String::new())
}

#[tauri::command]
pub async fn fetch_notion_tasks(app: AppHandle) -> Result<Vec<NotionTask>, String> {
    let cfg = read_config(&app)?;
    if cfg.token.is_empty() || cfg.database_id.is_empty() {
        return Err("Notion token and database ID are not configured.".to_string());
    }

    let client = reqwest::Client::new();
    let url = format!(
        "https://api.notion.com/v1/databases/{}/query",
        cfg.database_id
    );
    let resp = client
        .post(&url)
        .bearer_auth(&cfg.token)
        .header("Notion-Version", NOTION_VERSION)
        .json(&json!({ "page_size": 12 }))
        .send()
        .await
        .map_err(|e| format!("Network error: {e}"))?;

    if !resp.status().is_success() {
        let status = resp.status();
        let text = resp.text().await.unwrap_or_default();
        return Err(format!("Notion API error ({status}): {text}"));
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
    let cfg = read_config(&app)?;
    if cfg.token.is_empty() || prop_name.is_empty() {
        return Err("Missing Notion config or checkbox/status property.".to_string());
    }

    let prop_payload = match prop_type.as_str() {
        "checkbox" => json!({ "checkbox": completed }),
        "status" => json!({ "status": { "name": if completed { "Done" } else { "Not started" } } }),
        _ => return Err("Task has no checkbox or status property.".to_string()),
    };

    let client = reqwest::Client::new();
    let url = format!("https://api.notion.com/v1/pages/{page_id}");
    let resp = client
        .patch(&url)
        .bearer_auth(&cfg.token)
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
        let status = resp.status();
        let text = resp.text().await.unwrap_or_default();
        return Err(format!("Notion API error ({status}): {text}"));
    }

    Ok(completed)
}

#[tauri::command]
pub async fn add_notion_task(app: AppHandle, title: String) -> Result<(), String> {
    let cfg = read_config(&app)?;
    let clean_title = title.trim();
    if cfg.token.is_empty() || cfg.database_id.is_empty() || clean_title.is_empty() {
        return Err("Missing Notion config or task title.".to_string());
    }

    let client = reqwest::Client::new();
    let db_resp = client
        .get(format!(
            "https://api.notion.com/v1/databases/{}",
            cfg.database_id
        ))
        .bearer_auth(&cfg.token)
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
        .bearer_auth(&cfg.token)
        .header("Notion-Version", NOTION_VERSION)
        .json(&json!({
            "parent": { "database_id": cfg.database_id },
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
        let status = resp.status();
        let text = resp.text().await.unwrap_or_default();
        return Err(format!("Notion API error ({status}): {text}"));
    }

    Ok(())
}
