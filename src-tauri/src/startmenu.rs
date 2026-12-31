use std::sync::atomic::{AtomicBool, Ordering};
use tauri::{AppHandle, Emitter, LogicalPosition, LogicalSize, Manager, WebviewUrl, WebviewWindowBuilder};

const START_MENU_W: f64 = 520.0;
const START_MENU_H: f64 = 540.0;

static START_MENU_OPEN: AtomicBool = AtomicBool::new(false);

fn ensure_start_menu_window(app: &AppHandle) -> Result<tauri::WebviewWindow, String> {
    if let Some(win) = app.get_webview_window("startmenu") {
        return Ok(win);
    }

    let win = WebviewWindowBuilder::new(app, "startmenu", WebviewUrl::App("/?view=startmenu".into()))
        .title("DEXOS Start Menu")
        .inner_size(START_MENU_W, START_MENU_H)
        .decorations(false)
        .transparent(true)
        .always_on_top(true)
        .skip_taskbar(true)
        .resizable(false)
        .shadow(false)
        .visible(false)
        .build()
        .map_err(|e| format!("Failed to create Start Menu window: {e}"))?;

    let app_clone = app.clone();
    win.on_window_event(move |event| {
        if let tauri::WindowEvent::Focused(false) = event {
            if START_MENU_OPEN.swap(false, Ordering::Relaxed) {
                if let Some(w) = app_clone.get_webview_window("startmenu") {
                    let _ = w.hide();
                }
                let _ = app_clone.emit("start-menu-state", false);
            }
        }
    });

    Ok(win)
}

#[tauri::command]
pub fn toggle_start_menu(app: AppHandle) -> Result<bool, String> {
    let win = ensure_start_menu_window(&app)?;

    if START_MENU_OPEN.load(Ordering::Relaxed) {
        START_MENU_OPEN.store(false, Ordering::Relaxed);
        let _ = win.hide();
        let _ = app.emit("start-menu-state", false);
        return Ok(false);
    }

    if let Ok(Some(mon)) = win.current_monitor().or_else(|_| app.primary_monitor()) {
        let scale = mon.scale_factor();
        let mon_w = mon.size().width as f64 / scale;
        let mon_h = mon.size().height as f64 / scale;
        let pos_x = mon.position().x as f64 / scale;
        let pos_y = mon.position().y as f64 / scale;

        let x = pos_x + (mon_w - START_MENU_W) / 2.0;
        let y = (pos_y + mon_h - START_MENU_H - 96.0).max(pos_y + 24.0);
        let _ = win.set_size(LogicalSize::new(START_MENU_W, START_MENU_H));
        let _ = win.set_position(LogicalPosition::new(x, y));
    }

    START_MENU_OPEN.store(true, Ordering::Relaxed);
    let _ = win.show();
    let _ = win.set_focus();
    let _ = app.emit("start-menu-state", true);
    Ok(true)
}

#[tauri::command]
pub fn close_start_menu(app: AppHandle) {
    START_MENU_OPEN.store(false, Ordering::Relaxed);
    if let Some(win) = app.get_webview_window("startmenu") {
        let _ = win.hide();
    }
    let _ = app.emit("start-menu-state", false);
}
