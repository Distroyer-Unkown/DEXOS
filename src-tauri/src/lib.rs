mod island;

use serde::Serialize;
use std::sync::Mutex;
use tauri::{
    menu::{Menu, MenuItem},
    tray::TrayIconBuilder,
    Manager,
};

#[derive(Serialize)]
struct SystemInfo {
    os_name: &'static str,
    arch: &'static str,
    app_version: &'static str,
}

#[tauri::command]
fn get_system_info() -> SystemInfo {
    SystemInfo {
        os_name: std::env::consts::OS,
        arch: std::env::consts::ARCH,
        app_version: env!("CARGO_PKG_VERSION"),
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .manage(island::TelemetryState(Mutex::new(
            island::CpuState::default(),
        )))
        .invoke_handler(tauri::generate_handler![
            get_system_info,
            island::get_quick_telemetry,
            island::get_media_status,
            island::media_control,
            island::set_island_expanded,
            island::set_island_visible,
            island::is_island_visible,
            island::open_main_window,
        ])
        .setup(|app| {
            island::position_island(app.handle(), false);

            let show_item = MenuItem::with_id(app, "show", "Show DEXOS", true, None::<&str>)?;
            let toggle_island_item = MenuItem::with_id(
                app,
                "toggle_island",
                "Toggle Motion Island",
                true,
                None::<&str>,
            )?;
            let quit_item = MenuItem::with_id(app, "quit", "Quit", true, None::<&str>)?;
            let menu = Menu::with_items(app, &[&show_item, &toggle_island_item, &quit_item])?;

            TrayIconBuilder::new()
                .menu(&menu)
                .tooltip("DEXOS")
                .on_menu_event(|app, event| match event.id.as_ref() {
                    "show" => {
                        island::open_main_window(app.clone());
                    }
                    "toggle_island" => {
                        if let Some(window) = app.get_webview_window("island") {
                            let visible = window.is_visible().unwrap_or(true);
                            if visible {
                                let _ = window.hide();
                            } else {
                                island::position_island(app, false);
                                let _ = window.show();
                            }
                        }
                    }
                    "quit" => {
                        app.exit(0);
                    }
                    _ => {}
                })
                .build(app)?;

            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("error while running DEXOS");
}
