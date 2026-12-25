use crate::storage::*;
use serde_json::{json, Value};
use std::{
    env, fs, net::UdpSocket, os::windows::process::CommandExt, path::PathBuf, process::Command,
    sync::Mutex,
};
use sysinfo::{Disks, System};
use tauri::{Manager, State};
use windows::Win32::{
    Media::Audio::{Endpoints::IAudioEndpointVolume, *},
    System::{Com::*, Power::SetSuspendState},
};

pub fn hidden(exe: &str) -> Command {
    let mut cmd = Command::new(exe);
    cmd.creation_flags(0x08000000);
    cmd
}
fn ip() -> Option<String> {
    let socket = UdpSocket::bind("0.0.0.0:0").ok()?;
    socket.connect("192.0.2.1:80").ok()?;
    Some(socket.local_addr().ok()?.ip().to_string())
}
#[tauri::command]
pub async fn get_system_metrics(state: State<'_, Mutex<System>>) -> Result<Value> {
    let mut sys = state.lock().map_err(err)?;
    sys.refresh_cpu_usage();
    sys.refresh_memory();
    let id = sysinfo::Pid::from_u32(std::process::id());
    sys.refresh_processes(sysinfo::ProcessesToUpdate::Some(&[id]), true);
    let own = sys
        .process(id)
        .map(|p| json!({"ram":p.memory(),"cpu":p.cpu_usage()/sys.cpus().len().max(1) as f32}));
    let disks:Vec<_>=Disks::new_with_refreshed_list().iter().filter(|d|d.total_space()>0).map(|d|json!({
 "name":d.mount_point(),"free":d.available_space(),"total":d.total_space(),"used":d.total_space()-d.available_space()
 })).collect();
    Ok(
        json!({"own":own,"gpu":crate::metrics::gpu(),"cpu":sys.global_cpu_usage(),"ram":sys.used_memory(),"total":sys.total_memory(),"uptime":System::uptime(),"host":System::host_name(),"disks":disks,"ip":ip()}),
    )
}
#[tauri::command]
pub fn get_set_audio_volume(value: Option<f32>) -> Result<f32> {
    unsafe {
        let initialized = CoInitializeEx(None, COINIT_APARTMENTTHREADED).is_ok();
        let result = (|| -> windows::core::Result<f32> {
            let devices: IMMDeviceEnumerator =
                CoCreateInstance(&MMDeviceEnumerator, None, CLSCTX_ALL)?;
            let endpoint: IAudioEndpointVolume = devices
                .GetDefaultAudioEndpoint(eRender, eConsole)?
                .Activate(CLSCTX_ALL, None)?;
            if let Some(v) = value {
                endpoint.SetMasterVolumeLevelScalar((v / 100.).clamp(0., 1.), std::ptr::null())?
            }
            Ok((endpoint.GetMasterVolumeLevelScalar()? * 100.).round())
        })();
        if initialized {
            CoUninitialize()
        }
        result.map_err(err)
    }
}
#[tauri::command]
pub async fn set_power_plan(plan: String) -> Result<()> {
    let scheme = match plan.as_str() {
        "Equilibrado" => "SCHEME_BALANCED",
        "Alto rendimiento" => "SCHEME_MIN",
        "Ahorro" => "SCHEME_MAX",
        _ => return Err("Plan no válido".into()),
    };
    let output = hidden("powercfg.exe")
        .args(["/setactive", scheme])
        .output()
        .map_err(err)?;
    if output.status.success() {
        Ok(())
    } else {
        Err("Windows no tiene disponible ese plan de energía".into())
    }
}
#[tauri::command]
pub fn system_power_action(window: tauri::WebviewWindow, action: String) -> Result<()> {
    match action.as_str() {
        "desktop" => crate::modes::desktop(window.app_handle()),
        "exit" => window.destroy().map_err(err),
        "sleep" => {
            if unsafe { SetSuspendState(false, false, false) } {
                Ok(())
            } else {
                Err("Windows no pudo suspender".into())
            }
        }
        "restart" | "shutdown" => {
            let ok = hidden("shutdown.exe")
                .args([if action == "restart" { "/r" } else { "/s" }, "/t", "0"])
                .status()
                .map_err(err)?
                .success();
            if ok {
                Ok(())
            } else {
                Err("Windows rechazó la operación".into())
            }
        }
        _ => Err("Acción desconocida".into()),
    }
}
fn tool_path(tool: &str) -> Option<PathBuf> {
    let relative = match tool {
        "Moonlight" => vec![
            "Moonlight Game Streaming/Moonlight.exe",
            "Moonlight/Moonlight.exe",
            "Programs/Moonlight Game Streaming/Moonlight.exe",
        ],
        "Sunshine" => vec!["Sunshine/sunshine.exe"],
        "Parsec" => vec!["Parsec/parsecd.exe", "Parsec/parsec.exe"],
        "Discord" => vec!["Discord/Update.exe"],
        _ => return None,
    };
    for base in [
        "ProgramFiles",
        "ProgramFiles(x86)",
        "LOCALAPPDATA",
        "APPDATA",
    ] {
        if let Some(root) = env::var_os(base) {
            for rel in &relative {
                let path = PathBuf::from(&root).join(rel);
                if path.is_file() {
                    return Some(path);
                }
            }
        }
    }
    None
}
#[tauri::command]
pub async fn tools_status() -> Value {
    let mut system = System::new();
    system.refresh_processes(sysinfo::ProcessesToUpdate::All, true);
    let mut info = json!({});
    for name in ["Moonlight", "Sunshine", "Parsec", "Discord"] {
        let running = system.processes().values().any(|p| {
            p.name()
                .to_string_lossy()
                .eq_ignore_ascii_case(&format!("{name}.exe"))
        });
        info[name] = json!({"installed":tool_path(name).is_some(),"running":running});
    }
    info
}
#[tauri::command]
pub async fn open_external_tool(
    tool: String,
    host: Option<String>,
    resolution: Option<u32>,
    fps: Option<u32>,
    bitrate: Option<u32>,
) -> Result<()> {
    let path = tool_path(&tool).ok_or(format!(
        "No se encontró {tool} en las carpetas de instalación"
    ))?;
    let mut command = Command::new(&path);
    command.current_dir(path.parent().unwrap());
    if tool == "Discord" {
        command.args(["--processStart", "Discord.exe"]);
    }
    if let ("Moonlight", Some(ip)) = (tool.as_str(), host.filter(|s| !s.is_empty())) {
        let addr = ip
            .parse::<std::net::Ipv4Addr>()
            .map_err(|_| "IP de host inválida")?;
        if !addr.is_private() && !addr.is_loopback() {
            return Err("Usa una IP privada de tu red".into());
        }
        command.args([
            "stream",
            &addr.to_string(),
            "Desktop",
            match resolution {
                Some(720) => "-720",
                Some(1440) => "-1440",
                Some(2160) => "-4K",
                _ => "-1080",
            },
            "-fps",
            &fps.unwrap_or(60).to_string(),
            "-bitrate",
            &bitrate.unwrap_or(20000).to_string(),
        ]);
    }
    command.spawn().map_err(err)?;
    Ok(())
}
#[tauri::command]
pub async fn catalog_feed() -> Result<Value> {
    let output = hidden("curl.exe")
        .args([
            "--fail",
            "--silent",
            "--max-time",
            "15",
            "--max-filesize",
            "4000000",
            "https://store.steampowered.com/api/featuredcategories?l=spanish",
        ])
        .output()
        .map_err(err)?;
    let data: Value = serde_json::from_slice(&output.stdout)
        .map_err(|_| "Steam no respondió. Se conserva el catálogo local.")?;
    let mut items = vec![];
    for key in ["specials", "new_releases"] {
        if let Some(list) = data[key]["items"].as_array() {
            for game in list {
                if game["type"] != 0 || !game["id"].is_number() {
                    continue;
                }
                items.push(json!({"steam":game["id"].to_string(),"name":game["name"],"genre":if key=="specials"{"Ofertas"}else{"Lanzamientos"},"price":game["final_price"],"currency":game["currency"],"discount":game["discount_percent"],"cover":game["header_image"]}));
            }
        }
    }
    if items.is_empty() {
        Err("Steam no devolvió ofertas o estrenos".into())
    } else {
        Ok(json!(items))
    }
}
#[tauri::command]
pub async fn choose_art(app: tauri::AppHandle) -> Result<Option<String>> {
    use tauri_plugin_dialog::DialogExt;
    let Some(file) = app
        .dialog()
        .file()
        .add_filter("Imagen", &["jpg", "jpeg", "png", "webp"])
        .blocking_pick_file()
    else {
        return Ok(None);
    };
    let path = file.into_path().map_err(err)?;
    let ext = path
        .extension()
        .unwrap_or_default()
        .to_string_lossy()
        .to_ascii_lowercase();
    if !["jpg", "jpeg", "png", "webp"].contains(&ext.as_str())
        || fs::metadata(&path).map_err(err)?.len() > 25_000_000
    {
        return Err("Usa una imagen de hasta 25 MB".into());
    }
    let dir = data(&app)?.join("art");
    fs::create_dir_all(&dir).map_err(err)?;
    let dest = dir.join(format!("{}.{}", crate::media::stamp(), ext));
    fs::copy(path, &dest).map_err(err)?;
    Ok(Some(dest.to_string_lossy().into_owned()))
}

#[tauri::command]
pub fn web_click(window: tauri::WebviewWindow, x: i32, y: i32) -> Result<()> {
    use windows::Win32::{
        Foundation::{LPARAM, POINT, WPARAM},
        UI::WindowsAndMessaging::*,
    };
    let root = window.hwnd().map_err(err)?;
    unsafe {
        if GetForegroundWindow() != root {
            return Err("Activa la ventana primero".into());
        }
        let mut target = root;
        for _ in 0..8 {
            let child = ChildWindowFromPointEx(
                target,
                POINT { x, y },
                CWP_SKIPINVISIBLE | CWP_SKIPDISABLED,
            );
            if child == target || child.0.is_null() {
                break;
            }
            target = child;
        }
        if target == root {
            return Err("La página no admite el cursor".into());
        }
        let point = LPARAM(((y << 16) | (x & 0xffff)) as isize);
        PostMessageW(Some(target), WM_LBUTTONDOWN, WPARAM(1), point).map_err(err)?;
        PostMessageW(Some(target), WM_LBUTTONUP, WPARAM(0), point).map_err(err)
    }
}

#[tauri::command]
pub async fn choose_trailer(app: tauri::AppHandle) -> Result<Option<String>> {
    use tauri_plugin_dialog::DialogExt;
    let Some(file) = app
        .dialog()
        .file()
        .add_filter("Tráiler", &["mp4", "webm"])
        .blocking_pick_file()
    else {
        return Ok(None);
    };
    let path = file.into_path().map_err(err)?;
    let ext = path
        .extension()
        .unwrap_or_default()
        .to_string_lossy()
        .to_lowercase();
    if !path.is_file() || !matches!(ext.as_str(), "mp4" | "webm") {
        return Err("Elige un vídeo MP4 o WebM".into());
    }
    app.asset_protocol_scope().allow_file(&path).map_err(err)?;
    let mut files = read(&app, "trailers.json")?
        .as_array()
        .cloned()
        .unwrap_or_default();
    if !files.contains(&json!(path)) {
        files.push(json!(path));
        write(&app, "trailers.json", &json!(files))?
    }
    Ok(Some(path.to_string_lossy().into_owned()))
}
#[tauri::command]
pub fn restore_trailers(app: tauri::AppHandle) -> Result<()> {
    if let Some(files) = read(&app, "trailers.json")?.as_array() {
        for path in files.iter().filter_map(|v| v.as_str()) {
            if path.to_lowercase().ends_with(".mp4") || path.to_lowercase().ends_with(".webm") {
                let _ = app.asset_protocol_scope().allow_file(path);
            }
        }
    }
    Ok(())
}
