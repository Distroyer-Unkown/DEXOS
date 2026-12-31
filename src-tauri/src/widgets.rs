use std::sync::atomic::{AtomicBool, Ordering};
use tauri::{AppHandle, Manager};

#[cfg(windows)]
use windows::{
    core::w,
    Win32::Foundation::HWND,
    Win32::UI::WindowsAndMessaging::{
        FindWindowExW, FindWindowW, ShowWindow, SW_HIDE, SW_SHOW,
    },
};

static DESKTOP_ICONS_HIDDEN: AtomicBool = AtomicBool::new(false);

fn widget_label(id: &str) -> Option<&'static str> {
    match id {
        "focus" => Some("widget-focus"),
        "notion" => Some("widget-notion"),
        _ => None,
    }
}

#[tauri::command]
pub fn set_widget_visible(app: AppHandle, id: String, visible: bool) -> bool {
    if visible {
        if crate::window_manager::is_widget_minimized(app.clone(), id.clone()) {
            crate::window_manager::animate_restore_widget(app, id)
        } else {
            crate::window_manager::animate_open_widget(app, id, Some("hub".to_string()))
        }
    } else {
        let was_open = crate::window_manager::animate_close_widget(app, id, Some("hub".to_string()));
        !was_open && false
    }
}

#[tauri::command]
pub fn is_widget_visible(app: AppHandle, id: String) -> bool {
    let Some(label) = widget_label(&id) else {
        return false;
    };
    app.get_webview_window(label)
        .and_then(|w| w.is_visible().ok())
        .unwrap_or(false)
}

#[cfg(windows)]
fn find_desktop_listview() -> Option<HWND> {
    unsafe {
        if let Ok(progman) = FindWindowW(w!("Progman"), None) {
            if !progman.is_invalid() {
                if let Ok(def_view) = FindWindowExW(Some(progman), None, w!("SHELLDLL_DefView"), None)
                {
                    if !def_view.is_invalid() {
                        return Some(def_view);
                    }
                }
            }
        }

        let mut worker = HWND::default();
        while let Ok(next_worker) = FindWindowExW(None, Some(worker), w!("WorkerW"), None) {
            if next_worker.is_invalid() {
                break;
            }
            if let Ok(def_view) =
                FindWindowExW(Some(next_worker), None, w!("SHELLDLL_DefView"), None)
            {
                if !def_view.is_invalid() {
                    return Some(def_view);
                }
            }
            worker = next_worker;
        }
    }
    None
}

#[tauri::command]
pub fn set_desktop_icons_visible(visible: bool) -> bool {
    #[cfg(windows)]
    {
        if let Some(hwnd) = find_desktop_listview() {
            unsafe {
                let _ = ShowWindow(hwnd, if visible { SW_SHOW } else { SW_HIDE });
            }
            DESKTOP_ICONS_HIDDEN.store(!visible, Ordering::Relaxed);
            return visible;
        }
        true
    }

    #[cfg(not(windows))]
    {
        visible
    }
}

#[tauri::command]
pub fn are_desktop_icons_visible() -> bool {
    !DESKTOP_ICONS_HIDDEN.load(Ordering::Relaxed)
}

pub fn restore_desktop_icons_if_hidden() {
    if DESKTOP_ICONS_HIDDEN.load(Ordering::Relaxed) {
        set_desktop_icons_visible(true);
    }
}
