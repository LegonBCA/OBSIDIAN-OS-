use crate::{games, storage::*};
use serde_json::Value;
use std::{sync::Mutex, time::Duration};
use tauri::{
    menu::MenuBuilder,
    tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent},
    AppHandle, Emitter, Manager,
};

#[derive(Default)]
pub struct ModeState {
    desktop: bool,
    session: Option<Value>,
}
impl ModeState {
    fn label(&self) -> &str {
        if self.session.is_some() {
            "Gaming"
        } else if self.desktop {
            "Desktop"
        } else {
            "Console"
        }
    }
}
#[tauri::command]
pub fn get_system_mode(app: AppHandle) -> Result<Value> {
    let mode = app.state::<Mutex<ModeState>>();
    let current = mode.lock().map_err(err)?;
    Ok(serde_json::json!({"mode":current.label(),"session":current.session}))
}
#[tauri::command(rename_all = "camelCase")]
pub fn show_console(app: AppHandle) -> Result<()> {
    restore(&app)
}
pub fn restore(app: &AppHandle) -> Result<()> {
    let win = app
        .get_webview_window("main")
        .ok_or("Ventana no disponible")?;
    let mode = app.state::<Mutex<ModeState>>();
    let label = {
        let mut state = mode.lock().map_err(err)?;
        state.desktop = false;
        state.label().to_owned()
    };
    win.set_always_on_top(false).map_err(err)?;
    win.show().map_err(err)?;
    win.unminimize().map_err(err)?;
    win.set_fullscreen(true).map_err(err)?;
    win.set_focus().map_err(err)?;
    app.emit("system-mode", label).map_err(err)?;
    app.emit("console-visible", ()).map_err(err)
}
pub fn desktop(app: &AppHandle) -> Result<()> {
    let win = app
        .get_webview_window("main")
        .ok_or("Ventana no disponible")?;
    win.set_always_on_top(false).map_err(err)?;
    win.hide().map_err(err)?;
    let mode = app.state::<Mutex<ModeState>>();
    let mut state = mode.lock().map_err(err)?;
    state.desktop = true;
    let _ = app.emit("system-mode", state.label());
    Ok(())
}
pub fn start(app: AppHandle, id: String) {
    crate::support::log(&app, "INFO", "game.start", &id);
    let initial =
        serde_json::json!({"id":id,"seconds":0,"pending":true,"running":false,"failed":false});
    if let Ok(mut mode) = app.state::<Mutex<ModeState>>().lock() {
        mode.session = Some(initial);
    }
    let _ = app.emit("system-mode", "Gaming");
    if let Some(win) = app.get_webview_window("main") {
        let _ = win.minimize();
    }
    // The native clock keeps ticking while WebView2 is suspended or occluded.
    std::thread::spawn(move || {
        let mut failures = 0;
        let mut ticks = 0;
        loop {
            std::thread::sleep(Duration::from_millis(750));
            let snapshot =
                match std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| games::tick(&app)))
                    .unwrap_or_else(|_| Err("Interrupción del monitor de sesión".into()))
                {
                    Ok(v) => {
                        failures = 0;
                        v
                    }
                    Err(e) => {
                        failures += 1;
                        crate::support::log(&app, "ERROR", "session", &e);
                        if failures == 1 {
                            let _ = app.emit("system-error", e);
                        }
                        if failures < 5 {
                            continue;
                        }
                        games::abandon(&app);
                        serde_json::json!({"id":id,"failed":true,"seconds":0})
                    }
                };
            let active = snapshot["running"] == true || snapshot["pending"] == true;
            let state = app.state::<Mutex<ModeState>>();
            if let Ok(mut mode) = state.lock() {
                mode.session = active.then_some(snapshot.clone())
            }
            crate::frames::hud(&app, &snapshot["frame"]);
            if active {
                ticks += 1;
                if ticks % 6 == 1 {
                    let _ = app.emit("game-heartbeat", ());
                }
            }
            if !active {
                crate::support::log(
                    &app,
                    "INFO",
                    "game.end",
                    &format!("{} · {} s", id, snapshot["seconds"]),
                );
                let recording = app.clone();
                std::thread::spawn(move || crate::media::stop(&recording));
                if let Err(error) = restore(&app) {
                    crate::support::log(&app, "ERROR", "console", &error);
                    let _ = restore(&app);
                    let _ = app.emit("system-error", error);
                }
                let _ = app.emit("session-ended", snapshot);
                break;
            }
        }
    });
}
pub fn tray(app: &AppHandle) -> tauri::Result<()> {
    let menu = MenuBuilder::new(app)
        .text("console", "Abrir OBSIDIAN OS")
        .text("exit", "Salir…")
        .build()?;
    let mut builder = TrayIconBuilder::new()
        .tooltip("OBSIDIAN OS 3.0 RC")
        .menu(&menu)
        .show_menu_on_left_click(false)
        .on_menu_event(|app, event| {
            let _ = restore(app);
            if event.id().as_ref() == "exit" {
                let _ = app.emit("exit-request", ());
            }
        })
        .on_tray_icon_event(|tray, event| {
            if matches!(
                event,
                TrayIconEvent::Click {
                    button: MouseButton::Left,
                    button_state: MouseButtonState::Up,
                    ..
                }
            ) {
                let _ = restore(tray.app_handle());
            }
        });
    if let Some(icon) = app.default_window_icon() {
        builder = builder.icon(icon.clone())
    }
    builder.build(app)?;
    Ok(())
}

pub fn gaming(app: &AppHandle) -> bool {
    app.state::<Mutex<ModeState>>()
        .lock()
        .is_ok_and(|state| state.session.is_some())
}
