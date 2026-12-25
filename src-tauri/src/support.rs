use crate::{media::stamp, storage::*};
use serde_json::{json, Map, Value};
use std::{
    env, fs,
    io::Write,
    path::{Path, PathBuf},
    sync::Mutex,
};
use tauri::{AppHandle, Manager};
use tauri_plugin_dialog::DialogExt;
use tauri_plugin_updater::UpdaterExt;
use winreg::{enums::HKEY_LOCAL_MACHINE, RegKey};

static LOG: Mutex<()> = Mutex::new(());
fn logfile(app: &AppHandle) -> Result<PathBuf> {
    let dir = data(app)?.join("logs");
    fs::create_dir_all(&dir).map_err(err)?;
    Ok(dir.join("obsidian.log"))
}
pub fn log(app: &AppHandle, level: &str, event: &str, detail: &str) {
    let Ok(_guard) = LOG.lock() else { return };
    let Ok(path) = logfile(app) else { return };
    if path.metadata().is_ok_and(|m| m.len() > 2_000_000) {
        let _ = fs::rename(&path, path.with_extension("log.1"));
    }
    let detail: String = detail
        .split('?')
        .next()
        .unwrap_or("")
        .chars()
        .take(800)
        .collect();
    if let Ok(mut f) = fs::OpenOptions::new().create(true).append(true).open(path) {
        let _ = writeln!(
            f,
            "{}",
            json!({"time":stamp(),"level":level,"event":event,"detail":detail})
        );
    }
}
#[tauri::command]
pub fn log_event(app: AppHandle, error: bool, detail: String) {
    log(&app, if error { "ERROR" } else { "INFO" }, "ui", &detail)
}
#[tauri::command]
pub async fn diagnostics(app: AppHandle, clear: bool) -> Result<Value> {
    let path = logfile(&app)?;
    let lines = {
        let _guard = LOG.lock().map_err(err)?;
        if clear {
            fs::write(&path, []).map_err(err)?;
            let _ = fs::remove_file(path.with_extension("log.1"));
        }
        fs::read_to_string(&path)
            .unwrap_or_default()
            .lines()
            .rev()
            .take(200)
            .filter_map(|l| serde_json::from_str::<Value>(l).ok())
            .collect::<Vec<_>>()
    };
    let service = RegKey::predef(HKEY_LOCAL_MACHINE)
        .open_subkey(r"SYSTEM\CurrentControlSet\Services\ViGEmBus")
        .ok();
    let vigem = service
        .as_ref()
        .is_some_and(|s| s.get_value::<u32, _>("Start").unwrap_or(4) != 4);
    let pads = app
        .state::<crate::devices::Pads>()
        .lock()
        .map_err(err)?
        .clone();
    let xinput = env::var_os("SystemRoot")
        .is_some_and(|r| PathBuf::from(r).join("System32/xinput1_4.dll").is_file());
    let check = |name: &str, flag: &str| {
        tool(name).filter(|p| {
            crate::system::hidden(&p.to_string_lossy())
                .arg(flag)
                .output()
                .is_ok_and(|v| {
                    v.status.success()
                        || String::from_utf8_lossy(&v.stdout).contains("process_id")
                        || String::from_utf8_lossy(&v.stderr).contains("process_id")
                })
        })
    };
    Ok(
        json!({"trace":trace_membership(),"file":path,"lines":lines,"vigem":vigem,"installed":service.is_some(),"xinput":xinput,"pads":pads,
 "ffmpeg":check("ffmpeg.exe","-version"),"present":check("PresentMon.exe","--help")}),
    )
}
fn trace_membership() -> Option<bool> {
    use windows::Win32::Security::{
        CheckTokenMembership, CreateWellKnownSid, WinBuiltinAdministratorsSid,
        WinBuiltinPerfLoggingUsersSid, PSID, SECURITY_MAX_SID_SIZE,
    };
    for kind in [WinBuiltinPerfLoggingUsersSid, WinBuiltinAdministratorsSid] {
        let mut storage = [0u32; 17];
        let mut len = SECURITY_MAX_SID_SIZE;
        let sid = PSID(storage.as_mut_ptr().cast());
        let mut enabled = windows::core::BOOL::default();
        unsafe {
            CreateWellKnownSid(kind, None, Some(sid), &mut len).ok()?;
            CheckTokenMembership(None, sid, &mut enabled).ok()?;
        }
        if enabled.as_bool() {
            return Some(true);
        }
    }
    Some(false)
}
pub fn tool(name: &str) -> Option<PathBuf> {
    let mut dirs = vec![];
    #[cfg(debug_assertions)]
    dirs.push(
        PathBuf::from(env!("CARGO_MANIFEST_DIR"))
            .parent()?
            .join("resources/bin"),
    );
    if let Ok(exe) = env::current_exe() {
        if let Some(root) = exe.parent() {
            dirs.push(root.join("resources/bin"));
            dirs.push(root.join("bin"));
        }
    }
    dirs.extend(
        env::split_paths(&env::var_os("PATH").unwrap_or_default()).filter(|p| p.is_absolute()),
    );
    dirs.into_iter().map(|p| p.join(name)).find(|p| p.is_file())
}
fn profile_file(name: &str) -> bool {
    name.strip_prefix("profile-")
        .and_then(|s| s.strip_suffix(".json"))
        .is_some_and(|id| {
            !id.is_empty()
                && id.len() < 150
                && id.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'-')
        })
}
fn snapshot(app: &AppHandle) -> Result<Value> {
    let mut docs = Map::new();
    for item in fs::read_dir(data(app)?).map_err(err)?.flatten() {
        let name = item.file_name().to_string_lossy().to_string();
        if matches!(
            name.as_str(),
            "state.json" | "library.json" | "trailers.json" | "captures.json"
        ) || profile_file(&name)
        {
            docs.insert(name.clone(), read(app, &name)?);
        }
    }
    docs.entry("library.json")
        .or_insert(json!({"manual":[],"profiles":{}}));
    Ok(json!({"format":"obsidian/3","created":stamp(),"files":docs}))
}
fn validate(v: &Value) -> Result<&Map<String, Value>> {
    let docs = v["files"]
        .as_object()
        .filter(|_| v["format"] == "obsidian/3")
        .ok_or("Respaldo incompatible")?;
    let journal = &v["files"]["library.json"];
    if !journal["active"].is_null() {
        return Err("La copia contiene una partida sin finalizar".into());
    }
    if !journal["profiles"].is_null() {
        for games in journal["profiles"]
            .as_object()
            .ok_or("Perfiles del historial inválidos")?
            .values()
        {
            for entry in games
                .as_object()
                .ok_or("Historial de perfil inválido")?
                .values()
            {
                if !entry.is_object()
                    || !entry["sessions"].is_null()
                        && !entry["sessions"].as_array().is_some_and(|list| {
                            list.iter().all(|v| {
                                v["started"].is_u64() && v["last"].is_u64() && v["session"].is_u64()
                            })
                        })
                {
                    return Err("Historial de partidas inválido".into());
                }
            }
        }
    }
    for (k, obj) in docs {
        let valid = match k.as_str() {
            "state.json" => {
                obj["players"]
                    .as_array()
                    .is_some_and(|p| p.iter().any(|v| v["id"] == obj["player"]))
                    && obj["stats"].is_object()
                    && obj["settings"].is_object()
                    && obj["games"].is_array()
            }
            "library.json" => obj
                .as_array()
                .or_else(|| obj["manual"].as_array())
                .is_some_and(|arr| {
                    arr.iter().all(|g| {
                        g["id"].as_str().is_some_and(|id| id.starts_with("pc-"))
                            && g["name"].is_string()
                            && g["steam"].as_str().unwrap_or("").is_empty()
                            && g["path"]
                                .as_str()
                                .is_some_and(|s| local(s) && s.to_lowercase().ends_with(".exe"))
                    })
                }),
            "captures.json" => obj
                .as_str()
                .is_some_and(|s| local(s) && Path::new(s).ends_with("ObsidianCaptures")),
            "trailers.json" => obj.as_array().is_some_and(|files| {
                files.iter().all(|p| {
                    p.as_str()
                        .is_some_and(|s| local(s) && matches!(ext(s).as_str(), "mp4" | "webm"))
                })
            }),
            _ => {
                profile_file(k)
                    && obj["keys"].as_array().is_some_and(|a| {
                        a.len() == 17 && a.iter().all(|i| i.as_u64().is_some_and(|n| n < 17))
                    })
            }
        };
        if !valid {
            return Err(format!("Dato inválido en {k}"));
        }
    }
    if !docs.contains_key("state.json") || !docs.contains_key("library.json") {
        return Err("El respaldo está incompleto".into());
    }
    Ok(docs)
}
fn local(s: &str) -> bool {
    Path::new(s).is_absolute() && s.as_bytes().get(1) == Some(&b':') && !s[2..].contains(':')
}
fn apply(app: &AppHandle, docs: &Map<String, Value>) -> Result<()> {
    for (n, v) in docs {
        write(app, n, v)?;
    }
    for item in fs::read_dir(data(app)?).map_err(err)?.flatten() {
        let name = item.file_name().to_string_lossy().to_string();
        if (profile_file(&name) || matches!(name.as_str(), "trailers.json" | "captures.json"))
            && !docs.contains_key(&name)
        {
            fs::remove_file(item.path()).map_err(err)?
        }
    }
    Ok(())
}
#[tauri::command]
pub async fn save_document(app: AppHandle, kind: String, value: Option<Value>) -> Result<bool> {
    let doc = match kind.as_str() {
        "respaldo" => {
            if crate::modes::gaming(&app) {
                return Err("Finaliza la partida para incluir su duración en la copia".into());
            }
            let doc = snapshot(&app)?;
            validate(&doc)?;
            doc
        }
        "tema" | "mando" => value.ok_or("Documento vacío")?,
        _ => return Err("Tipo desconocido".into()),
    };
    let Some(file) = app
        .dialog()
        .file()
        .set_file_name(format!("Obsidian-{kind}-{}.json", stamp()))
        .add_filter("JSON", &["json"])
        .blocking_save_file()
    else {
        return Ok(false);
    };
    let path = file.into_path().map_err(err)?;
    if path.starts_with(data(&app)?) || ext(&path.to_string_lossy()) != "json" {
        return Err("Guarda un JSON fuera de la carpeta de configuración".into());
    }
    let bytes = serde_json::to_vec(&doc).map_err(err)?;
    if bytes.len() > 32 * 1024 * 1024 {
        return Err("La copia supera 32 MB. No se ha sobrescrito el archivo.".into());
    }
    fs::write(path, bytes).map_err(err)?;
    log(&app, "INFO", "export", &kind);
    Ok(true)
}
#[tauri::command]
pub async fn read_document(app: AppHandle) -> Result<Option<Value>> {
    let Some(file) = app
        .dialog()
        .file()
        .add_filter("JSON", &["json"])
        .blocking_pick_file()
    else {
        return Ok(None);
    };
    let path = file.into_path().map_err(err)?;
    if path.metadata().map_err(err)?.len() > 32 * 1024 * 1024 {
        return Err("El archivo supera 32 MB".into());
    }
    let raw = fs::read(path).map_err(err)?;
    serde_json::from_slice(raw.strip_prefix(&[0xef, 0xbb, 0xbf]).unwrap_or(&raw))
        .map(Some)
        .map_err(err)
}
#[tauri::command]
pub fn restore_document(app: AppHandle, value: Value) -> Result<()> {
    if crate::modes::gaming(&app)
        || app
            .state::<crate::media::Recorder>()
            .lock()
            .map_err(err)?
            .is_some()
    {
        return Err("Finaliza la partida y la grabación".into());
    }
    let docs = validate(&value)?;
    let before = snapshot(&app)?;
    write(&app, "pre-import.json", &before)?;
    if let Err(e) = apply(&app, docs) {
        apply(&app, before["files"].as_object().unwrap())?;
        return Err(e);
    }
    log(&app, "INFO", "import", "Respaldo restaurado");
    Ok(())
}
#[tauri::command]
pub async fn check_release(
    app: AppHandle,
    url: String,
    key: String,
    install: Option<String>,
) -> Result<Option<String>> {
    let endpoint = tauri::Url::parse(&url).map_err(err)?;
    if endpoint.scheme() != "https" || key.trim().is_empty() {
        return Err("Introduce una URL HTTPS y la clave pública del editor".into());
    }
    let Some(update) = app
        .updater_builder()
        .endpoints(vec![endpoint])
        .map_err(err)?
        .pubkey(key.trim())
        .build()
        .map_err(err)?
        .check()
        .await
        .map_err(err)?
    else {
        return Ok(None);
    };
    if install.as_ref() == Some(&update.version) {
        if crate::modes::gaming(&app)
            || app
                .state::<crate::media::Recorder>()
                .lock()
                .map_err(err)?
                .is_some()
        {
            return Err("Finaliza la partida y la grabación antes de actualizar".into());
        }
        update
            .download_and_install(|_, _| {}, || {})
            .await
            .map_err(err)?;
    }
    Ok(Some(update.version))
}

fn ext(s: &str) -> String {
    Path::new(s)
        .extension()
        .unwrap_or_default()
        .to_string_lossy()
        .to_ascii_lowercase()
}
#[tauri::command]
pub async fn cache_media(
    app: AppHandle,
    kind: String,
    url: Option<String>,
) -> Result<Option<String>> {
    let types: &[&str] = match kind.as_str() {
        "music" => &["mp3", "ogg", "wav", "m4a", "flac"],
        "hero" => &["jpg", "jpeg", "png", "webp"],
        "trailer" => &["mp4", "webm"],
        _ => return Err("Tipo desconocido".into()),
    };
    let dir = data(&app)?.join("media");
    fs::create_dir_all(&dir).map_err(err)?;
    let limit = if kind == "trailer" {
        1_073_741_824
    } else {
        104_857_600
    };
    let base = dir.join(format!("{}-{}", kind, stamp()));
    let path = if let Some(link) = url {
        let url = reqwest::Url::parse(link.trim()).map_err(err)?;
        let suffix = ext(url.path());
        if url.scheme() != "https" || !types.contains(&suffix.as_str()) {
            return Err(format!(
                "Usa un enlace HTTPS directo · {}",
                types.join(", ")
            ));
        }
        let mut resp = reqwest::Client::builder()
            .https_only(true)
            .timeout(std::time::Duration::from_secs(300))
            .build()
            .map_err(err)?
            .get(url)
            .send()
            .await
            .map_err(err)?
            .error_for_status()
            .map_err(err)?;
        if resp.content_length().unwrap_or(0) > limit
            || resp
                .headers()
                .get("content-type")
                .is_some_and(|v| v.as_bytes().starts_with(b"text/"))
        {
            return Err("El recurso es demasiado grande o no es multimedia".into());
        }
        let tmp = base.with_extension("part");
        let save = async {
            let mut file = fs::File::create_new(&tmp).map_err(err)?;
            let mut bytes = 0;
            while let Some(chunk) = resp.chunk().await.map_err(err)? {
                bytes += chunk.len() as u64;
                if bytes > limit {
                    return Err("El archivo supera el límite local".to_string());
                }
                file.write_all(&chunk).map_err(err)?;
            }
            if bytes == 0 {
                return Err("Archivo vacío".to_string());
            }
            drop(file);
            let target = base.with_extension(suffix);
            fs::rename(&tmp, &target).map_err(err)?;
            Ok(target)
        }
        .await;
        if save.is_err() {
            let _ = fs::remove_file(tmp);
        }
        save?
    } else {
        let Some(f) = app
            .dialog()
            .file()
            .add_filter("Multimedia", types)
            .blocking_pick_file()
        else {
            return Ok(None);
        };
        let src = f.into_path().map_err(err)?;
        let suffix = ext(&src.to_string_lossy());
        if !types.contains(&suffix.as_str()) || src.metadata().map_err(err)?.len() > limit {
            return Err("Formato o tamaño no admitido".into());
        }
        let target = base.with_extension(suffix);
        fs::copy(src, &target).map_err(err)?;
        target
    };
    Ok(Some(path.to_string_lossy().into_owned()))
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn backup_scope() {
        let mut b = json!({"format":"obsidian/3","files":{"state.json":{"player":"p","players":[{"id":"p"}],"settings":{},"stats":{},"games":[]},"library.json":{"manual":[{"id":"pc-1","name":"Game","path":"C:\\games\\game.exe"}]}}});
        assert!(validate(&b).is_ok());
        b["files"]["../profile-a.json"] = json!({});
        assert!(validate(&b).is_err());
        assert!(!profile_file("profile-../../oops.json"));
        assert!(profile_file("profile-steam-12.json"));
    }
}
