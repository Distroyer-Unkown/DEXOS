mod cleaner;
mod connectivity;
mod dock;
mod folders;
mod island;
mod notion;
mod security;
mod startmenu;
mod switcher;
mod sysmon;
mod taskbar;
mod tweaks;
mod updater;
mod widgets;
mod window_manager;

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
        .manage(sysmon::SysMonState::default())
        .manage(window_manager::WindowManagerState::default())
        .invoke_handler(tauri::generate_handler![
            get_system_info,
            island::get_quick_telemetry,
            island::get_media_status,
            island::media_control,
            island::set_island_visible,
            island::is_island_visible,
            island::open_main_window,
            widgets::set_widget_visible,
            widgets::is_widget_visible,
            widgets::set_desktop_icons_visible,
            widgets::are_desktop_icons_visible,
            notion::save_notion_config,
            notion::get_notion_config,
            notion::fetch_notion_tasks,
            notion::toggle_notion_task,
            notion::add_notion_task,
            dock::get_dock_config,
            dock::save_favorite_app,
            dock::remove_favorite_app,
            dock::toggle_pin_app,
            dock::reorder_dock_apps,
            dock::reset_dock_apps,
            dock::list_available_apps,
            dock::save_split_view,
            dock::remove_split_view,
            dock::launch_app,
            dock::apply_split_view,
            dock::set_dock_visible,
            dock::is_dock_visible,
            cleaner::scan_clean_targets,
            cleaner::clean_categories,
            cleaner::list_quarantine,
            cleaner::restore_quarantine_batch,
            cleaner::purge_quarantine_batch,
            tweaks::list_tweaks,
            tweaks::get_tweak_audit_log,
            tweaks::apply_tweak,
            tweaks::rollback_tweak,
            updater::check_dexos_update,
            updater::check_app_updates,
            updater::upgrade_app,
            folders::get_folder_fx_status,
            folders::apply_translucent_folder_icon,
            folders::rollback_translucent_folder_icon,
            folders::set_folder_anim_enabled,
            window_manager::get_reduced_motion,
            window_manager::animate_open_widget,
            window_manager::window_ready,
            window_manager::mark_window_open,
            window_manager::animate_close_widget,
            window_manager::finish_hide_widget,
            window_manager::animate_minimize_widget,
            window_manager::animate_restore_widget,
            window_manager::is_widget_minimized,
            window_manager::is_widget_maximized,
            window_manager::toggle_maximize_widget,
            sysmon::get_hardware_specs,
            sysmon::get_live_system_metrics,
            sysmon::get_performance_config,
            sysmon::set_performance_config,
            switcher::list_open_windows,
            switcher::activate_window,
            switcher::close_external_window,
            switcher::toggle_minimize_external_window,
            switcher::open_task_switcher,
            switcher::close_task_switcher,
            security::get_security_overview,
            security::set_permission,
            security::clear_security_events,
            taskbar::set_taskbar_visible,
            taskbar::is_taskbar_visible,
            taskbar::get_dock_settings,
            taskbar::save_dock_settings,
            taskbar::reset_dock_settings,
            connectivity::get_wifi_status,
            connectivity::get_bluetooth_status,
            startmenu::toggle_start_menu,
            startmenu::close_start_menu,
        ])
        .setup(|app| {
            taskbar::load_dock_settings_on_startup(app.handle());
            island::position_island(app.handle());
            island::start_cursor_watcher(app.handle().clone());
            dock::position_dock(app.handle());
            dock::start_dock_cursor_watcher(app.handle().clone());
            taskbar::position_taskbar(app.handle());
            taskbar::start_taskbar_cursor_watcher(app.handle().clone());
            folders::start_explorer_animator();
            switcher::start_switcher_hotkey_listener(app.handle().clone());

            let show_item = MenuItem::with_id(app, "show", "Show DEXOS", true, None::<&str>)?;
            let switcher_item = MenuItem::with_id(
                app,
                "open_switcher",
                "Task Switcher (Alt+Q)",
                true,
                None::<&str>,
            )?;
            let toggle_island_item = MenuItem::with_id(
                app,
                "toggle_island",
                "Toggle Motion Island",
                true,
                None::<&str>,
            )?;
            let quit_item = MenuItem::with_id(app, "quit", "Quit", true, None::<&str>)?;
            let menu = Menu::with_items(
                app,
                &[&show_item, &switcher_item, &toggle_island_item, &quit_item],
            )?;

            TrayIconBuilder::new()
                .menu(&menu)
                .tooltip("DEXOS")
                .on_menu_event(|app, event| match event.id.as_ref() {
                    "show" => {
                        island::open_main_window(app.clone());
                    }
                    "open_switcher" => {
                        switcher::open_task_switcher(app.clone());
                    }
                    "toggle_island" => {
                        if let Some(window) = app.get_webview_window("island") {
                            let visible = window.is_visible().unwrap_or(true);
                            island::set_island_visible(app.clone(), !visible);
                        }
                    }
                    "quit" => {
                        widgets::restore_desktop_icons_if_hidden();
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
