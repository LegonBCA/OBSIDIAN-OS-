use crate::{modes, storage::*};
use serde_json::{json, Value};
use std::{sync::Mutex, time::Duration};
use tauri::{AppHandle, Emitter, Manager};
use windows::{
    Gaming::Input::{Gamepad, GamepadVibration, RawGameController},
    Win32::System::WinRT::{RoInitialize, RoUninitialize, RO_INIT_MULTITHREADED},
};
use winreg::{
    enums::{HKEY_CURRENT_USER, KEY_READ, KEY_SET_VALUE},
    RegKey,
};

pub type Pads = Mutex<Vec<Value>>;
fn pads() -> windows::core::Result<Vec<Value>> {
    let list = RawGameController::RawGameControllers()?;
    let mut found = Vec::new();
    for i in 0..list.Size()? {
        let item = list.GetAt(i)?;
        if item.AxisCount()? < 2 || item.ButtonCount()? < 6 {
            continue;
        }
        let name = item.DisplayName().unwrap_or_default().to_string();
        let charge = item.TryGetBatteryReport().ok().and_then(|report| {
            let max = report
                .FullChargeCapacityInMilliwattHours()
                .ok()?
                .Value()
                .ok()?;
            let now = report
                .RemainingCapacityInMilliwattHours()
                .ok()?
                .Value()
                .ok()?;
            (max > 0 && now >= 0)
                .then(|| ((now as f64 * 100. / max as f64).round() as i32).min(100))
        });
        let vendor = item.HardwareVendorId().unwrap_or_default();
        let product = item.HardwareProductId().unwrap_or_default();
        found.push(json!({"vendor":vendor,"product":product,"id":item.NonRoamableId().unwrap_or_default().to_string(),"name":name,"battery":charge}));
    }
    Ok(found)
}
#[tauri::command]
pub fn get_pads(state: tauri::State<Pads>) -> Result<Vec<Value>> {
    Ok(state.lock().map_err(err)?.clone())
}
pub fn watch(app: AppHandle) {
    std::thread::spawn(move || {
        if unsafe { RoInitialize(RO_INIT_MULTITHREADED) }.is_err() {
            return;
        }
        let mut first = true;
        while app.get_webview_window("main").is_some() {
            if let Ok(current) = pads() {
                let state = app.state::<Pads>();
                let (changed, added) = {
                    let Ok(mut last) = state.lock() else { break };
                    let changed = *last != current;
                    let added = current
                        .iter()
                        .any(|p| !last.iter().any(|old| old["id"] == p["id"]));
                    *last = current.clone();
                    (changed, added)
                };
                if changed {
                    let _ = app.emit("pads-changed", &current);
                    if added
                        && !first
                        && modes::get_system_mode(app.clone()).is_ok_and(|s| s["mode"] != "Gaming")
                        && read(&app, "state.json").is_ok_and(|s| s["settings"]["wake"] == true)
                    {
                        let _ = modes::restore(&app);
                    }
                }
                first = false;
            }
            std::thread::sleep(Duration::from_millis(1500));
        }
        unsafe { RoUninitialize() }
    });
}
#[tauri::command]
pub async fn pulse_pad() {
    let _ = tauri::async_runtime::spawn_blocking(|| {
        if unsafe { RoInitialize(RO_INIT_MULTITHREADED) }.is_err() {
            return;
        }
        if let Ok(pad) = Gamepad::Gamepads().and_then(|list| list.GetAt(0)) {
            if let Ok(previous) = pad.Vibration() {
                let vibration = GamepadVibration {
                    LeftMotor: 0.11,
                    RightMotor: 0.18,
                    ..Default::default()
                };
                if pad.SetVibration(vibration).is_ok() {
                    std::thread::sleep(Duration::from_millis(80));
                    if pad.Vibration().ok() == Some(vibration) {
                        let _ = pad.SetVibration(previous);
                    }
                }
            }
        }
        unsafe { RoUninitialize() }
    })
    .await;
}
#[tauri::command]
pub fn startup(enabled: Option<bool>) -> Result<bool> {
    let sub = r"Software\Microsoft\Windows\CurrentVersion\Run";
    let name = "ObsidianGamingHub";
    let root = RegKey::predef(HKEY_CURRENT_USER);
    match enabled {
        Some(true) => {
            let (key, _) = root.create_subkey(sub).map_err(err)?;
            let exe = std::env::current_exe().map_err(err)?;
            key.set_value(name, &format!("\"{}\" --tray", exe.display()))
                .map_err(err)?;
        }
        Some(false) => {
            if let Ok(key) = root.open_subkey_with_flags(sub, KEY_SET_VALUE | KEY_READ) {
                if key.get_raw_value(name).is_ok() {
                    key.delete_value(name).map_err(err)?
                }
            }
        }
        None => {}
    }
    Ok(root
        .open_subkey(sub)
        .and_then(|key| key.get_value::<String, _>(name))
        .is_ok())
}
#[tauri::command]
pub fn monitors(window: tauri::WebviewWindow) -> Result<Vec<Value>> {
    let main = window.primary_monitor().map_err(err)?;
    Ok(window.available_monitors().map_err(err)?.iter().map(|m|json!({
 "id":m.name().cloned().unwrap_or_default(),"width":m.size().width,"height":m.size().height,
 "primary":main.as_ref().is_some_and(|mon|mon.position()==m.position())
 })).collect())
}
pub fn display(app: &AppHandle, id: &str) -> Result<()> {
    let win = app.get_webview_window("main").ok_or("No hay ventana")?;
    let target = if id.is_empty() {
        win.primary_monitor().map_err(err)?
    } else {
        win.available_monitors()
            .map_err(err)?
            .into_iter()
            .find(|m| m.name().is_some_and(|v| v == id))
    }
    .ok_or("Pantalla desconectada")?;
    if win
        .current_monitor()
        .map_err(err)?
        .as_ref()
        .is_some_and(|m| m.position() == target.position())
    {
        return Ok(());
    }
    win.set_fullscreen(false).map_err(err)?;
    let result = win
        .set_position(*target.position())
        .and_then(|_| win.set_size(*target.size()));
    win.set_fullscreen(true).map_err(err)?;
    result.map_err(err)
}
#[tauri::command]
pub fn set_display(app: AppHandle, id: String) -> Result<()> {
    display(&app, &id)
}

#[tauri::command]
pub fn audio_outputs(id: Option<String>) -> Result<Value> {
    use audio_win::{
        core::{HSTRING, PWSTR},
        Win32::{
            Devices::FunctionDiscovery::PKEY_Device_FriendlyName,
            Media::Audio::*,
            System::Com::{
                StructuredStorage::{PropVariantClear, PropVariantToStringAlloc},
                *,
            },
        },
    };
    use com_policy_config::{IPolicyConfig, PolicyConfigClient};
    unsafe fn take(value: PWSTR) -> String {
        let text = value.to_string().unwrap_or_default();
        CoTaskMemFree(Some(value.0.cast()));
        text
    }
    unsafe {
        let initialized = CoInitializeEx(None, COINIT_APARTMENTTHREADED).is_ok();
        let result = (|| -> Result<Value> {
            let enumerator: IMMDeviceEnumerator =
                CoCreateInstance(&MMDeviceEnumerator, None, CLSCTX_ALL).map_err(err)?;
            let devices = enumerator
                .EnumAudioEndpoints(eRender, DEVICE_STATE_ACTIVE)
                .map_err(err)?;
            let mut list = vec![];
            for index in 0..devices.GetCount().map_err(err)? {
                let device = devices.Item(index).map_err(err)?;
                let key = take(device.GetId().map_err(err)?);
                let mut value = device
                    .OpenPropertyStore(STGM_READ)
                    .and_then(|s| s.GetValue(&PKEY_Device_FriendlyName))
                    .map_err(err)?;
                let name = PropVariantToStringAlloc(&value)
                    .map(|v| take(v))
                    .unwrap_or_else(|_| format!("Audio {}", index + 1));
                let _ = PropVariantClear(&mut value);
                list.push(json!({"id":key,"name":name}));
            }
            let current = |role| {
                enumerator
                    .GetDefaultAudioEndpoint(eRender, role)
                    .and_then(|d| d.GetId())
                    .map(|v| take(v))
                    .unwrap_or_default()
            };
            if let Some(ref new_id) = id {
                if !list.iter().any(|device| device["id"] == *new_id) {
                    return Err("Salida desconectada".into());
                }
                let config: IPolicyConfig =
                    CoCreateInstance(&PolicyConfigClient, None, CLSCTX_ALL).map_err(err)?;
                let old = current(eConsole);
                config
                    .SetDefaultEndpoint(&HSTRING::from(new_id), eConsole)
                    .map_err(err)?;
                if let Err(e) = config.SetDefaultEndpoint(&HSTRING::from(new_id), eMultimedia) {
                    let _ = config.SetDefaultEndpoint(&HSTRING::from(old), eConsole);
                    return Err(err(e));
                }
            }
            Ok(json!({"devices":list,"active":current(eConsole)}))
        })();
        if initialized {
            CoUninitialize()
        }
        result
    }
}

// Some XInput drivers report Guide only through the optional extended state call.
// Read just that bit when playing. Navigation and analog input remain suspended.
// Raw HID layout used by the Sony pads when Windows exposes the physical controller.
fn sony_quick() -> windows::core::Result<bool> {
    use windows::Gaming::Input::GameControllerSwitchPosition;
    let list = RawGameController::RawGameControllers()?;
    for i in 0..list.Size()? {
        let pad = list.GetAt(i)?;
        if pad.HardwareVendorId()? != 0x054c
            || !matches!(
                pad.HardwareProductId()?,
                0x05c4 | 0x09cc | 0x0ce6 | 0x0df2 | 0x0ba0
            )
        {
            continue;
        }
        let mut buttons = vec![false; pad.ButtonCount()? as usize];
        let mut axes = vec![0.0; pad.AxisCount()? as usize];
        let mut switches =
            vec![GameControllerSwitchPosition::default(); pad.SwitchCount()? as usize];
        pad.GetCurrentReading(&mut buttons, &mut switches, &mut axes)?;
        if buttons.len() > 9 && buttons[8] && buttons[9] {
            return Ok(true);
        }
    }
    Ok(false)
}
pub fn guide_listener(app: AppHandle) {
    use windows::{
        core::{w, PCSTR},
        Win32::System::LibraryLoader::{
            GetProcAddress, LoadLibraryExW, LOAD_LIBRARY_SEARCH_SYSTEM32,
        },
    };
    #[repr(C)]
    #[derive(Default)]
    struct InputState {
        packet: u32,
        buttons: u16,
        triggers: [u8; 2],
        thumbs: [i16; 4],
    }
    type GetState = unsafe extern "system" fn(u32, *mut InputState) -> u32;
    std::thread::spawn(move || {
        let Ok(module) =
            (unsafe { LoadLibraryExW(w!("xinput1_4.dll"), None, LOAD_LIBRARY_SEARCH_SYSTEM32) })
        else {
            return;
        };
        let Some(symbol) = (unsafe { GetProcAddress(module, PCSTR(100usize as *const u8)) }) else {
            return;
        };
        let get: GetState = unsafe { std::mem::transmute(symbol) };
        let mut held = false;
        let winrt = unsafe { RoInitialize(RO_INIT_MULTITHREADED) }.is_ok();
        while app.get_webview_window("main").is_some() {
            if !modes::gaming(&app) {
                held = false;
                std::thread::sleep(Duration::from_millis(450));
                continue;
            }
            let mut connected = false;
            let pressed = (0..4).any(|index| {
                let mut state = InputState::default();
                if unsafe { get(index, &mut state) } != 0 {
                    return false;
                }
                connected = true;
                state.buttons & 0x0400 != 0 || state.buttons & 0x0030 == 0x0030
            });
            let sony = winrt
                && app
                    .state::<Pads>()
                    .lock()
                    .is_ok_and(|pads| pads.iter().any(|p| p["vendor"] == 1356));
            let pressed = pressed || sony && sony_quick().unwrap_or(false);
            if pressed && !held {
                let _ = app.emit("guide-pressed", ());
            }
            held = pressed;
            std::thread::sleep(Duration::from_millis(if connected || sony {
                75
            } else {
                750
            }));
        }
        if winrt {
            unsafe { RoUninitialize() }
        }
    });
}
