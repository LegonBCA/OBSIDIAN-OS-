use serde_json::Value;
use std::{fs, path::PathBuf, sync::Mutex};
use tauri::{AppHandle, Manager};
use windows::{
    core::HSTRING,
    Win32::Storage::FileSystem::{MoveFileExW, MOVEFILE_REPLACE_EXISTING, MOVEFILE_WRITE_THROUGH},
};

pub type Result<T> = std::result::Result<T, String>;
pub fn err(e: impl std::fmt::Display) -> String {
    e.to_string()
}
pub fn data(app: &AppHandle) -> Result<PathBuf> {
    let dir = app.path().app_data_dir().map_err(err)?;
    fs::create_dir_all(&dir).map_err(err)?;
    Ok(dir)
}
pub fn read(app: &AppHandle, name: &str) -> Result<Value> {
    let path = data(app)?.join(name);
    if !path.exists() {
        return Ok(Value::Null);
    }
    serde_json::from_slice(&fs::read(path).map_err(err)?).map_err(err)
}
pub fn write(app: &AppHandle, name: &str, value: &Value) -> Result<()> {
    static LOCK: Mutex<()> = Mutex::new(());
    let _guard = LOCK.lock().map_err(err)?;
    let path = data(app)?.join(name);
    let temp = path.with_extension("json.tmp");
    fs::write(&temp, serde_json::to_vec_pretty(value).map_err(err)?).map_err(err)?;
    unsafe {
        MoveFileExW(
            &HSTRING::from(temp.as_os_str()),
            &HSTRING::from(path.as_os_str()),
            MOVEFILE_REPLACE_EXISTING | MOVEFILE_WRITE_THROUGH,
        )
        .map_err(err)
    }
}
#[tauri::command]
pub fn load_state(app: AppHandle) -> Result<Value> {
    read(&app, "state.json")
}
#[tauri::command]
pub fn save_state(app: AppHandle, value: Value) -> Result<()> {
    write(&app, "state.json", &value)?;
    crate::frames::configure(&value);
    Ok(())
}
fn profile(id: &str) -> Result<String> {
    if id.is_empty() || !id.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'-') {
        return Err("Identificador de juego inválido".into());
    }
    Ok(format!("profile-{}.json", id))
}
#[tauri::command]
pub fn save_controller_profile(app: AppHandle, id: String, value: Value) -> Result<()> {
    write(&app, &profile(&id)?, &value)
}
#[tauri::command]
pub fn load_controller_profile(app: AppHandle, id: String) -> Result<Value> {
    read(&app, &profile(&id)?)
}
