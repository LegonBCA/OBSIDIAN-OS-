use crate::{
    devices,
    storage::*,
    system::{get_set_audio_volume, hidden},
};
use serde_json::{json, Value};
use std::sync::Mutex;
use tauri::{AppHandle, Emitter, Manager};
use windows::Win32::{
    Foundation::{HWND, LPARAM},
    UI::WindowsAndMessaging::*,
};
const RECOVERY: &str = "session-restore.json";
static CHANGE: Mutex<()> = Mutex::new(());
fn current_plan() -> Result<String> {
    let output = hidden("powercfg.exe")
        .arg("/getactivescheme")
        .output()
        .map_err(err)?;
    String::from_utf8_lossy(&output.stdout)
        .split_whitespace()
        .find(|part| part.len() == 36 && part.bytes().all(|b| b.is_ascii_hexdigit() || b == b'-'))
        .map(String::from)
        .ok_or("No se pudo leer el plan de energía".into())
}
fn activate(scheme: &str) -> Result<()> {
    if !scheme
        .bytes()
        .all(|b| b.is_ascii_alphanumeric() || b == b'_' || b == b'-')
    {
        return Err("Plan no válido".into());
    }
    if hidden("powercfg.exe")
        .args(["/setactive", scheme])
        .status()
        .map_err(err)?
        .success()
    {
        Ok(())
    } else {
        Err("Plan de energía no disponible".into())
    }
}
fn restore(app: &AppHandle) -> Result<()> {
    let prior = read(app, RECOVERY)?;
    if prior.is_null() {
        return Ok(());
    }
    let mut errors = vec![];
    if let Some(plan) = prior["plan"].as_str() {
        if let Err(e) = activate(plan) {
            errors.push(e)
        }
    }
    if let Some(volume) = prior["volume"].as_f64() {
        if let Err(e) = get_set_audio_volume(Some(volume as f32)) {
            errors.push(e)
        }
    }
    if let Some(display) = prior["display"].as_str() {
        if devices::display(app, display).is_err() {
            if let Err(e) = devices::display(app, "") {
                errors.push(e)
            }
        }
    }
    if !errors.is_empty() {
        return Err(errors.join(" · "));
    }
    write(app, RECOVERY, &Value::Null)
}
pub fn reset(app: &AppHandle) {
    let Ok(_lock) = CHANGE.lock() else { return };
    if let Err(e) = restore(app) {
        crate::support::log(app, "ERROR", "power.restore", &e);
        let _ = app.emit("system-error", format!("Error de restauración: {e}"));
    }
}
pub fn apply(app: &AppHandle, id: &str) -> Result<Value> {
    let _lock = CHANGE.lock().map_err(err)?;
    restore(app)?;
    let state = read(app, "state.json")?;
    let config = &state["stats"][id]["performance"];
    if config.is_null() {
        return Ok(Value::Null);
    }
    let plan = match config["plan"].as_str() {
        Some("Equilibrado") => Some("SCHEME_BALANCED"),
        Some("Ahorro") => Some("SCHEME_MAX"),
        Some("Alto rendimiento") => Some("SCHEME_MIN"),
        _ => None,
    };
    let limit = config["volume"]
        .as_u64()
        .filter(|v| *v < 100)
        .map(|v| v as f32);
    let display = config["display"].as_str().filter(|id| !id.is_empty());
    let mut prior = json!({});
    if plan.is_some() {
        prior["plan"] = json!(current_plan()?)
    }
    if limit.is_some() {
        prior["volume"] = json!(get_set_audio_volume(None)?)
    }
    if display.is_some() {
        let win = app
            .get_webview_window("main")
            .ok_or("Ventana no disponible")?;
        prior["display"] = json!(win
            .current_monitor()
            .map_err(err)?
            .and_then(|m| m.name().cloned())
            .unwrap_or_default());
    }
    if prior == json!({}) {
        return Ok(config.clone());
    }
    write(app, RECOVERY, &prior)?;
    let result = (|| -> Result<()> {
        if let Some(scheme) = plan {
            activate(scheme)?;
        }
        if let Some(max) = limit {
            cap(max)?;
        }
        if let Some(target) = display {
            devices::display(app, target)?;
        }
        Ok(())
    })();
    if let Err(error) = result {
        restore(app)?;
        return Err(error);
    }
    Ok(config.clone())
}
fn cap(max: f32) -> Result<()> {
    let actual = get_set_audio_volume(None)?;
    if actual > max {
        get_set_audio_volume(Some(max))?;
    }
    Ok(())
}
pub fn enforce(config: &Value) {
    if let Some(max) = config["volume"].as_u64().filter(|v| *v < 100) {
        let _ = cap(max as f32);
    }
}
struct WindowSearch {
    pid: u32,
    hwnd: Option<HWND>,
}
unsafe extern "system" fn find_game(hwnd: HWND, ctx: LPARAM) -> windows::core::BOOL {
    let search = &mut *(ctx.0 as *mut WindowSearch);
    let mut pid = 0;
    GetWindowThreadProcessId(hwnd, Some(&mut pid));
    if pid == search.pid && IsWindowVisible(hwnd).as_bool() && GetWindow(hwnd, GW_OWNER).is_err() {
        search.hwnd = Some(hwnd);
        return false.into();
    }
    true.into()
}
pub fn position_game(app: &AppHandle, config: &Value, pid: u32) -> bool {
    let Some(display) = config["display"].as_str().filter(|id| !id.is_empty()) else {
        return true;
    };
    let Some(window) = app.get_webview_window("main") else {
        return false;
    };
    let Some(m) = window
        .available_monitors()
        .unwrap_or_default()
        .into_iter()
        .find(|m| m.name().is_some_and(|v| v == display))
    else {
        return false;
    };
    let mut search = WindowSearch { pid, hwnd: None };
    unsafe {
        let _ = EnumWindows(Some(find_game), LPARAM(&mut search as *mut _ as isize));
        let Some(hwnd) = search.hwnd else {
            return false;
        };
        SetWindowPos(
            hwnd,
            None,
            m.position().x,
            m.position().y,
            0,
            0,
            SWP_NOZORDER | SWP_NOSIZE | SWP_NOACTIVATE,
        )
        .is_ok()
    }
}
