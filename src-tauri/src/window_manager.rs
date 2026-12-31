use serde::Serialize;
use std::collections::{HashMap, HashSet};
use std::sync::Mutex;
use std::time::{Duration, Instant};
use tauri::{
    AppHandle, Emitter, LogicalPosition, LogicalSize, Manager, WebviewUrl, WebviewWindow,
    WebviewWindowBuilder,
};

#[cfg(windows)]
use windows::Win32::Foundation::RECT;
#[cfg(windows)]
use windows::Win32::UI::WindowsAndMessaging::{
    SystemParametersInfoW, SPI_GETCLIENTAREAANIMATION, SPI_GETWORKAREA,
    SYSTEM_PARAMETERS_INFO_UPDATE_FLAGS,
};

#[derive(Clone, Copy)]
pub struct SavedBounds {
    pub x: f64,
    pub y: f64,
    pub w: f64,
    pub h: f64,
}

#[derive(Clone, Copy, PartialEq, Eq, Serialize)]
#[allow(dead_code)]
pub enum WindowLifecycle {
    Created,
    Mounting,
    Ready,
    Opening,
    Open,
    Closing,
    Closed,
    Minimizing,
    Minimized,
    Restoring,
}

#[derive(Default)]
pub struct WindowManagerState {
    pub lifecycle: Mutex<HashMap<String, WindowLifecycle>>,
    pub saved_bounds: Mutex<HashMap<String, SavedBounds>>,
    pub maximized: Mutex<HashSet<String>>,
    pub busy: Mutex<HashSet<String>>,
}

#[derive(Serialize, Clone)]
pub struct WindowAnimPayload {
    pub action: String,
    pub origin_dx: f64,
    pub origin_dy: f64,
}

pub fn widget_label(id: &str) -> Option<&'static str> {
    match id {
        "focus" => Some("widget-focus"),
        "notion" => Some("widget-notion"),
        _ => None,
    }
}

pub fn is_os_reduced_motion() -> bool {
    #[cfg(windows)]
    {
        let mut enabled: i32 = 1;
        let ok = unsafe {
            SystemParametersInfoW(
                SPI_GETCLIENTAREAANIMATION,
                0,
                Some(&mut enabled as *mut i32 as *mut _),
                SYSTEM_PARAMETERS_INFO_UPDATE_FLAGS(0),
            )
        };
        if ok.is_ok() {
            return enabled == 0;
        }
    }
    false
}

#[tauri::command]
pub fn get_reduced_motion() -> bool {
    is_os_reduced_motion()
}

/// Safe offsets strictly inside the 18px transparent padding so WebView2 never clips content.
fn safe_origin_vector(origin: Option<&str>) -> (f64, f64) {
    match origin {
        Some("dock") => (14.0, 0.0),
        Some("island") => (0.0, -14.0),
        _ => (-12.0, 12.0),
    }
}

fn get_lifecycle(app: &AppHandle, id: &str) -> WindowLifecycle {
    app.try_state::<WindowManagerState>()
        .and_then(|s| s.lifecycle.lock().ok().and_then(|m| m.get(id).copied()))
        .unwrap_or(WindowLifecycle::Closed)
}

fn set_lifecycle(app: &AppHandle, id: &str, state_val: WindowLifecycle) {
    if let Some(state) = app.try_state::<WindowManagerState>() {
        if let Ok(mut map) = state.lifecycle.lock() {
            map.insert(id.to_string(), state_val);
        }
    }
}

fn ensure_widget_window(app: &AppHandle, id: &str) -> Option<(WebviewWindow, bool)> {
    let label = widget_label(id)?;
    if let Some(existing) = app.get_webview_window(label) {
        return Some((existing, false));
    }

    let (title, url, w, h, min_w, min_h) = match id {
        "focus" => ("DEXOS Focus Widget", "/?view=focus", 320.0, 330.0, 280.0, 300.0),
        "notion" => ("DEXOS Notion Widget", "/?view=notion", 344.0, 360.0, 280.0, 260.0),
        _ => return None,
    };

    let win = WebviewWindowBuilder::new(app, label, WebviewUrl::App(url.into()))
        .title(title)
        .inner_size(w, h)
        .min_inner_size(min_w, min_h)
        .visible(false)
        .decorations(false)
        .transparent(true)
        .always_on_top(false)
        .skip_taskbar(true)
        .resizable(true)
        .shadow(false)
        .build()
        .ok()?;

    Some((win, true))
}

#[tauri::command]
pub fn animate_open_widget(app: AppHandle, id: String, origin: Option<String>) -> bool {
    let Some((window, newly_created)) = ensure_widget_window(&app, &id) else {
        return false;
    };

    let current = get_lifecycle(&app, &id);
    if matches!(current, WindowLifecycle::Opening | WindowLifecycle::Open) {
        let _ = window.set_focus();
        return true;
    }

    set_lifecycle(&app, &id, WindowLifecycle::Mounting);
    let (dx, dy) = safe_origin_vector(origin.as_deref());

    if !newly_created {
        let _ = window.emit(
            "window-anim",
            WindowAnimPayload {
                action: "prepare-open".to_string(),
                origin_dx: dx,
                origin_dy: dy,
            },
        );
    }

    // Fallback: wait longer for cold WebView mount if newly_created
    let app_clone = app.clone();
    let id_clone = id.clone();
    std::thread::spawn(move || {
        std::thread::sleep(Duration::from_millis(if newly_created { 260 } else { 90 }));
        if get_lifecycle(&app_clone, &id_clone) == WindowLifecycle::Mounting {
            window_ready(app_clone, id_clone);
        }
    });

    true
}

#[tauri::command]
pub fn window_ready(app: AppHandle, id: String) {
    let Some(label) = widget_label(&id) else {
        return;
    };
    let Some(window) = app.get_webview_window(label) else {
        return;
    };

    let current = get_lifecycle(&app, &id);
    if !matches!(
        current,
        WindowLifecycle::Mounting | WindowLifecycle::Ready | WindowLifecycle::Restoring
    ) {
        return;
    }

    let is_restore = current == WindowLifecycle::Restoring;
    set_lifecycle(
        &app,
        &id,
        if is_restore {
            WindowLifecycle::Restoring
        } else {
            WindowLifecycle::Opening
        },
    );

    let _ = window.show();
    let _ = window.set_focus();
    let _ = window.emit(
        "window-anim",
        WindowAnimPayload {
            action: "start-open".to_string(),
            origin_dx: 0.0,
            origin_dy: 0.0,
        },
    );
}

#[tauri::command]
pub fn mark_window_open(app: AppHandle, id: String) {
    let current = get_lifecycle(&app, &id);
    if matches!(
        current,
        WindowLifecycle::Opening | WindowLifecycle::Restoring | WindowLifecycle::Ready
    ) {
        set_lifecycle(&app, &id, WindowLifecycle::Open);
    }
}

#[tauri::command]
pub fn animate_close_widget(app: AppHandle, id: String, origin: Option<String>) -> bool {
    let Some(label) = widget_label(&id) else {
        return false;
    };
    let Some(window) = app.get_webview_window(label) else {
        return false;
    };

    let current = get_lifecycle(&app, &id);
    if matches!(current, WindowLifecycle::Closing | WindowLifecycle::Closed) {
        return false;
    }
    if !window.is_visible().unwrap_or(false) {
        set_lifecycle(&app, &id, WindowLifecycle::Closed);
        return false;
    }

    set_lifecycle(&app, &id, WindowLifecycle::Closing);
    let (dx, dy) = safe_origin_vector(origin.as_deref());
    let _ = window.emit(
        "window-anim",
        WindowAnimPayload {
            action: "close".to_string(),
            origin_dx: dx,
            origin_dy: dy,
        },
    );
    true
}

#[tauri::command]
pub fn finish_hide_widget(app: AppHandle, id: String, minimized: Option<bool>) {
    let Some(label) = widget_label(&id) else {
        return;
    };
    let is_min = minimized.unwrap_or(false);
    if let Some(window) = app.get_webview_window(label) {
        if is_min {
            let _ = window.hide();
        } else {
            // Destroy closed widget WebView2 process to free RAM completely
            let _ = window.close();
        }
    }
    set_lifecycle(
        &app,
        &id,
        if is_min {
            WindowLifecycle::Minimized
        } else {
            WindowLifecycle::Closed
        },
    );
}

#[tauri::command]
pub fn animate_minimize_widget(app: AppHandle, id: String) -> bool {
    let Some(label) = widget_label(&id) else {
        return false;
    };
    let Some(window) = app.get_webview_window(label) else {
        return false;
    };
    let current = get_lifecycle(&app, &id);
    if matches!(
        current,
        WindowLifecycle::Minimizing | WindowLifecycle::Minimized | WindowLifecycle::Closing
    ) {
        return false;
    }
    if !window.is_visible().unwrap_or(false) {
        return false;
    }
    set_lifecycle(&app, &id, WindowLifecycle::Minimizing);
    let _ = window.emit(
        "window-anim",
        WindowAnimPayload {
            action: "minimize".to_string(),
            origin_dx: 14.0,
            origin_dy: 8.0,
        },
    );
    true
}

#[tauri::command]
pub fn animate_restore_widget(app: AppHandle, id: String) -> bool {
    let Some(label) = widget_label(&id) else {
        return false;
    };
    let Some(window) = app.get_webview_window(label) else {
        return false;
    };
    set_lifecycle(&app, &id, WindowLifecycle::Restoring);
    let _ = window.emit(
        "window-anim",
        WindowAnimPayload {
            action: "prepare-restore".to_string(),
            origin_dx: 14.0,
            origin_dy: 8.0,
        },
    );

    let app_clone = app.clone();
    let id_clone = id.clone();
    std::thread::spawn(move || {
        std::thread::sleep(Duration::from_millis(90));
        if get_lifecycle(&app_clone, &id_clone) == WindowLifecycle::Restoring {
            window_ready(app_clone, id_clone);
        }
    });

    true
}

#[tauri::command]
pub fn is_widget_minimized(app: AppHandle, id: String) -> bool {
    get_lifecycle(&app, &id) == WindowLifecycle::Minimized
}

#[tauri::command]
pub fn is_widget_maximized(app: AppHandle, id: String) -> bool {
    app.try_state::<WindowManagerState>()
        .and_then(|s| s.maximized.lock().ok().map(|set| set.contains(&id)))
        .unwrap_or(false)
}

#[cfg(windows)]
fn get_work_area_logical(scale: f64) -> Option<SavedBounds> {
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
        return None;
    }
    Some(SavedBounds {
        x: work.left as f64 / scale,
        y: work.top as f64 / scale,
        w: (work.right - work.left) as f64 / scale,
        h: (work.bottom - work.top) as f64 / scale,
    })
}

#[tauri::command]
pub async fn toggle_maximize_widget(app: AppHandle, id: String) -> Result<bool, String> {
    let Some(label) = widget_label(&id) else {
        return Err("Unknown widget id".to_string());
    };
    let Some(window) = app.get_webview_window(label) else {
        return Err("Widget window not found".to_string());
    };
    let state = app.state::<WindowManagerState>();

    {
        let mut busy = state.busy.lock().map_err(|_| "State lock failed")?;
        if busy.contains(&id) {
            return Ok(state
                .maximized
                .lock()
                .map(|m| m.contains(&id))
                .unwrap_or(false));
        }
        busy.insert(id.clone());
    }

    let is_currently_max = state
        .maximized
        .lock()
        .map(|m| m.contains(&id))
        .unwrap_or(false);

    let scale = window.scale_factor().unwrap_or(1.0);
    let cur_pos = window
        .outer_position()
        .map(|p| (p.x as f64 / scale, p.y as f64 / scale))
        .unwrap_or((100.0, 100.0));
    let cur_size = window
        .outer_size()
        .map(|s| (s.width as f64 / scale, s.height as f64 / scale))
        .unwrap_or((320.0, 330.0));

    let from = SavedBounds {
        x: cur_pos.0,
        y: cur_pos.1,
        w: cur_size.0,
        h: cur_size.1,
    };

    let target = if !is_currently_max {
        if let Ok(mut saved) = state.saved_bounds.lock() {
            saved.insert(id.clone(), from);
        }
        #[cfg(windows)]
        {
            get_work_area_logical(scale).unwrap_or(SavedBounds {
                x: 24.0,
                y: 24.0,
                w: 1200.0,
                h: 720.0,
            })
        }
        #[cfg(not(windows))]
        {
            SavedBounds {
                x: 24.0,
                y: 24.0,
                w: 1200.0,
                h: 720.0,
            }
        }
    } else {
        state
            .saved_bounds
            .lock()
            .ok()
            .and_then(|mut s| s.remove(&id))
            .unwrap_or(SavedBounds {
                x: 120.0,
                y: 120.0,
                w: 320.0,
                h: 330.0,
            })
    };

    let reduced = is_os_reduced_motion();
    if reduced {
        let _ = window.set_position(LogicalPosition::new(target.x, target.y));
        let _ = window.set_size(LogicalSize::new(target.w, target.h));
    } else {
        let duration = Duration::from_millis(280);
        let started = Instant::now();
        loop {
            let p = (started.elapsed().as_secs_f64() / duration.as_secs_f64()).min(1.0);
            let inv = 1.0 - p;
            let ease = 1.0 - inv * inv * inv;

            let x = from.x + (target.x - from.x) * ease;
            let y = from.y + (target.y - from.y) * ease;
            let w = from.w + (target.w - from.w) * ease;
            let h = from.h + (target.h - from.h) * ease;

            let _ = window.set_position(LogicalPosition::new(x, y));
            let _ = window.set_size(LogicalSize::new(w, h));

            if p >= 1.0 {
                break;
            }
            std::thread::sleep(Duration::from_millis(16));
        }
    }

    let next_max = !is_currently_max;
    if let Ok(mut max_set) = state.maximized.lock() {
        if next_max {
            max_set.insert(id.clone());
        } else {
            max_set.remove(&id);
        }
    }
    if let Ok(mut busy) = state.busy.lock() {
        busy.remove(&id);
    }

    Ok(next_max)
}
