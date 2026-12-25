#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]
mod achievements;
mod banner;
mod devices;
mod frames;
mod games;
mod lan;
mod media;
mod metrics;
mod modes;
mod performance;
mod soundtrack;
mod storage;
mod support;
mod system;
use games::*;
use lan::*;
use media::*;
use std::sync::Mutex;
use storage::*;
use system::*;
use tauri::{Emitter, Manager};

fn main() {
    tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, _, _| {
            let _ = modes::restore(app);
        }))
        .manage(devices::Pads::default())
        .manage(Mutex::new(modes::ModeState::default()))
        .plugin(tauri_plugin_updater::Builder::new().build())
        .setup(|app| {
            support::log(app.handle(), "INFO", "boot", "OBSIDIAN OS 3.0 RC");
            games::recover_session(app.handle());
            performance::reset(app.handle());
            modes::tray(app.handle())?;
            devices::watch(app.handle().clone());
            devices::guide_listener(app.handle().clone());
            if std::env::args().any(|s| s == "--tray") {
                let _ = modes::desktop(app.handle());
            } else if let Ok(conf) = storage::read(app.handle(), "state.json") {
                if let Some(id) = conf["settings"]["display"].as_str() {
                    let _ = devices::display(app.handle(), id);
                }
            }
            Ok(())
        })
        .plugin(tauri_plugin_shell::init())
        .plugin(tauri_plugin_fs::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_global_shortcut::Builder::new().build())
        .manage(Mutex::new(sysinfo::System::new()))
        .manage(Sessions::default())
        .manage(Recorder::default())
        .manage(Lan::default())
        .on_window_event(|window, event| match event {
            tauri::WindowEvent::CloseRequested { api, .. } if window.label() == "main" => {
                api.prevent_close();
                let _ = window.emit("exit-request", ());
            }
            tauri::WindowEvent::Destroyed if window.label() == "main" => {
                frames::hide(window.app_handle());
                games::abandon(window.app_handle());
                media::stop(window.app_handle());
            }
            _ => {}
        })
        .invoke_handler(tauri::generate_handler![
            support::log_event,
            support::diagnostics,
            support::save_document,
            support::read_document,
            support::restore_document,
            support::cache_media,
            support::check_release,
            banner::award_banner,
            devices::audio_outputs,
            devices::get_pads,
            devices::pulse_pad,
            devices::set_display,
            devices::monitors,
            devices::startup,
            modes::get_system_mode,
            modes::show_console,
            achievements::import_achievements,
            achievements::steam_key,
            session_times,
            metrics::presentmon_status,
            load_state,
            save_state,
            save_controller_profile,
            load_controller_profile,
            scan_local_games,
            launch_game,
            install_steam,
            sample_game_fps,
            get_active_game_status,
            kill_active_game,
            return_to_game,
            open_file_dialog_exe,
            remove_shortcut,
            get_system_metrics,
            get_set_audio_volume,
            set_power_plan,
            system_power_action,
            open_external_tool,
            tools_status,
            catalog_feed,
            choose_art,
            choose_trailer,
            restore_trailers,
            capture_screenshot,
            start_stop_recording,
            list_local_captures,
            delete_capture,
            choose_folder,
            lan_connect,
            web_click,
            lan_send
        ])
        .run(tauri::generate_context!())
        .expect("Error al iniciar OBSIDIAN OS");
}
