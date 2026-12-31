use serde::{Deserialize, Serialize};
use std::fs;
use std::path::{Path, PathBuf};
use tauri::{AppHandle, Manager};

#[derive(Serialize, Clone)]
pub struct CleanCategory {
    pub id: String,
    pub name: String,
    pub description: String,
    pub file_count: usize,
    pub total_bytes: u64,
}

#[derive(Serialize, Deserialize, Clone)]
struct QuarantineItem {
    original_path: String,
    quarantined_path: String,
    size: u64,
}

#[derive(Serialize, Deserialize, Clone)]
struct QuarantineBatch {
    batch_id: String,
    created_at_ms: u128,
    total_bytes: u64,
    file_count: usize,
    items: Vec<QuarantineItem>,
}

#[derive(Serialize)]
pub struct QuarantineBatchSummary {
    pub batch_id: String,
    pub created_at_ms: u128,
    pub total_bytes: u64,
    pub file_count: usize,
}

#[derive(Serialize)]
pub struct CleanReport {
    pub moved_files: usize,
    pub moved_bytes: u64,
    pub skipped_locked: usize,
    pub batch_id: String,
}

fn category_paths(id: &str) -> Vec<PathBuf> {
    match id {
        "user_temp" => std::env::var_os("TEMP")
            .map(|p| vec![PathBuf::from(p)])
            .unwrap_or_default(),
        "shader_crash" => {
            let mut list = Vec::new();
            if let Some(local) = std::env::var_os("LOCALAPPDATA") {
                let base = PathBuf::from(local);
                list.push(base.join("D3DSCache"));
                list.push(base.join("CrashDumps"));
            }
            list
        }
        "windows_temp" => vec![PathBuf::from(r"C:\Windows\Temp")],
        _ => Vec::new(),
    }
}

fn collect_files(dir: &Path, out: &mut Vec<(PathBuf, u64)>) {
    let Ok(entries) = fs::read_dir(dir) else {
        return;
    };
    for entry in entries.flatten() {
        let path = entry.path();
        let Ok(meta) = entry.metadata() else {
            continue;
        };
        if meta.is_file() {
            out.push((path, meta.len()));
        } else if meta.is_dir() {
            collect_files(&path, out);
        }
    }
}

fn quarantine_root(app: &AppHandle) -> Result<PathBuf, String> {
    let dir = app
        .path()
        .app_data_dir()
        .map_err(|e| format!("Failed to resolve app data dir: {e}"))?
        .join("quarantine");
    fs::create_dir_all(&dir).map_err(|e| format!("Failed to create quarantine dir: {e}"))?;
    Ok(dir)
}

fn manifest_path(app: &AppHandle) -> Result<PathBuf, String> {
    Ok(quarantine_root(app)?.join("manifest.json"))
}

fn read_manifest(app: &AppHandle) -> Vec<QuarantineBatch> {
    let Ok(path) = manifest_path(app) else {
        return Vec::new();
    };
    if !path.exists() {
        return Vec::new();
    }
    fs::read_to_string(path)
        .ok()
        .and_then(|s| serde_json::from_str(&s).ok())
        .unwrap_or_default()
}

fn write_manifest(app: &AppHandle, batches: &[QuarantineBatch]) -> Result<(), String> {
    let path = manifest_path(app)?;
    let body = serde_json::to_string_pretty(batches).map_err(|e| e.to_string())?;
    fs::write(path, body).map_err(|e| format!("Failed to write quarantine manifest: {e}"))
}

#[tauri::command]
pub async fn scan_clean_targets(app: AppHandle) -> Result<Vec<CleanCategory>, String> {
    crate::security::require_permission(&app, "system_cleaner")?;
    let defs = [
        (
            "user_temp",
            "User Temp Files",
            "Temporary files in %TEMP% safe to clear",
        ),
        (
            "shader_crash",
            "Shader & Crash Caches",
            "Direct3D shader cache & local crash dumps",
        ),
        (
            "windows_temp",
            "Windows Temp",
            "System temporary files (skips locked/protected files)",
        ),
    ];

    Ok(defs
        .into_iter()
        .map(|(id, name, desc)| {
            let mut files = Vec::new();
            for p in category_paths(id) {
                if p.exists() {
                    collect_files(&p, &mut files);
                }
            }
            let total_bytes = files.iter().map(|(_, sz)| *sz).sum();
            CleanCategory {
                id: id.to_string(),
                name: name.to_string(),
                description: desc.to_string(),
                file_count: files.len(),
                total_bytes,
            }
        })
        .collect())
}

fn move_file_safe(src: &Path, dst: &Path) -> Result<(), std::io::Error> {
    if let Some(parent) = dst.parent() {
        fs::create_dir_all(parent)?;
    }
    match fs::rename(src, dst) {
        Ok(()) => Ok(()),
        Err(_) => {
            fs::copy(src, dst)?;
            fs::remove_file(src)?;
            Ok(())
        }
    }
}

#[tauri::command]
pub async fn clean_categories(app: AppHandle, ids: Vec<String>) -> Result<CleanReport, String> {
    crate::security::require_permission(&app, "system_cleaner")?;
    let now_ms = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_millis())
        .unwrap_or(0);
    let batch_id = format!("batch-{now_ms}");
    let batch_dir = quarantine_root(&app)?.join(&batch_id);
    fs::create_dir_all(&batch_dir).map_err(|e| format!("Failed to create batch dir: {e}"))?;

    let mut items = Vec::new();
    let mut moved_bytes = 0u64;
    let mut skipped_locked = 0usize;

    for id in ids {
        let mut files = Vec::new();
        for p in category_paths(&id) {
            if p.exists() {
                collect_files(&p, &mut files);
            }
        }
        for (idx, (src, size)) in files.into_iter().enumerate() {
            let file_name = src
                .file_name()
                .and_then(|n| n.to_str())
                .unwrap_or("file.bin");
            let dst = batch_dir.join(format!("{id}_{idx}_{file_name}"));
            if move_file_safe(&src, &dst).is_ok() {
                moved_bytes += size;
                items.push(QuarantineItem {
                    original_path: src.to_string_lossy().to_string(),
                    quarantined_path: dst.to_string_lossy().to_string(),
                    size,
                });
            } else {
                skipped_locked += 1;
            }
        }
    }

    let moved_files = items.len();
    if moved_files > 0 {
        let mut batches = read_manifest(&app);
        batches.insert(
            0,
            QuarantineBatch {
                batch_id: batch_id.clone(),
                created_at_ms: now_ms,
                total_bytes: moved_bytes,
                file_count: moved_files,
                items,
            },
        );
        write_manifest(&app, &batches)?;
    } else {
        let _ = fs::remove_dir_all(&batch_dir);
    }

    Ok(CleanReport {
        moved_files,
        moved_bytes,
        skipped_locked,
        batch_id,
    })
}

#[tauri::command]
pub fn list_quarantine(app: AppHandle) -> Vec<QuarantineBatchSummary> {
    read_manifest(&app)
        .into_iter()
        .map(|b| QuarantineBatchSummary {
            batch_id: b.batch_id,
            created_at_ms: b.created_at_ms,
            total_bytes: b.total_bytes,
            file_count: b.file_count,
        })
        .collect()
}

#[tauri::command]
pub async fn restore_quarantine_batch(
    app: AppHandle,
    batch_id: String,
) -> Result<usize, String> {
    crate::security::require_permission(&app, "system_cleaner")?;
    let clean_id = crate::security::validate_batch_id(&batch_id)?;
    let mut batches = read_manifest(&app);
    let Some(pos) = batches.iter().position(|b| b.batch_id == clean_id) else {
        return Err("Quarantine batch not found.".to_string());
    };
    let batch = batches.remove(pos);
    let mut restored = 0usize;

    for item in batch.items {
        let src = PathBuf::from(&item.quarantined_path);
        let dst = PathBuf::from(&item.original_path);
        if src.exists() && move_file_safe(&src, &dst).is_ok() {
            restored += 1;
        }
    }

    let root = quarantine_root(&app)?;
    let batch_dir = root.join(&clean_id);
    if batch_dir.exists() {
        crate::security::ensure_contained_path(&root, &batch_dir)?;
        let _ = fs::remove_dir_all(batch_dir);
    }
    write_manifest(&app, &batches)?;
    Ok(restored)
}

#[tauri::command]
pub async fn purge_quarantine_batch(app: AppHandle, batch_id: String) -> Result<(), String> {
    crate::security::require_permission(&app, "system_cleaner")?;
    let clean_id = crate::security::validate_batch_id(&batch_id)?;
    let mut batches = read_manifest(&app);
    batches.retain(|b| b.batch_id != clean_id);
    let root = quarantine_root(&app)?;
    let batch_dir = root.join(&clean_id);
    if batch_dir.exists() {
        crate::security::ensure_contained_path(&root, &batch_dir)?;
        fs::remove_dir_all(&batch_dir)
            .map_err(|e| format!("Failed to delete quarantine batch: {e}"))?;
    }
    write_manifest(&app, &batches)?;
    Ok(())
}
