use crate::{games::steam_root, storage::*};
use serde_json::{json, Map, Value};
use std::{fs, io::Write, path::Path, process::Stdio};
use tauri::AppHandle;
use tauri_plugin_dialog::DialogExt;
use windows::{
    core::{w, PWSTR},
    Win32::Security::Credentials::*,
};

// Steam's binary KeyValues cache stores one 32-bit bitfield per achievement group.
struct Reader<'a>(&'a [u8]);
impl Reader<'_> {
    fn take(&mut self, n: usize) -> Option<&[u8]> {
        let (head, tail) = self.0.split_at_checked(n)?;
        self.0 = tail;
        Some(head)
    }
    fn text(&mut self) -> Option<String> {
        let len = self.0.iter().position(|b| *b == 0)?;
        Some(String::from_utf8_lossy(&self.take(len + 1)?[..len]).into_owned())
    }
    fn object(&mut self, depth: u8) -> Option<Value> {
        if depth > 24 {
            return None;
        }
        let mut out = Map::new();
        loop {
            let kind = self.take(1)?[0];
            if kind == 8 || kind == 11 {
                return Some(Value::Object(out));
            }
            let key = self.text()?;
            let value = match kind {
                0 => self.object(depth + 1)?,
                1 => Value::String(self.text()?),
                2 | 3 | 4 | 6 => json!(u32::from_le_bytes(self.take(4)?.try_into().ok()?)),
                7 | 10 => {
                    self.take(8)?;
                    Value::Null
                }
                _ => return None,
            };
            out.insert(key, value);
        }
    }
}
fn binary(file: &Path) -> Option<Value> {
    if file.metadata().ok()?.len() > 32_000_000 {
        return None;
    }
    Reader(&fs::read(file).ok()?).object(0)
}
fn numeric(value: &str) -> bool {
    !value.is_empty() && value.bytes().all(|b| b.is_ascii_digit())
}
fn local(steam: &str, user: &str) -> Result<Vec<Value>> {
    if !numeric(steam) {
        return Err("ID de Steam inválido".into());
    }
    let root = steam_root().join("appcache/stats");
    let schema = binary(&root.join(format!("UserGameStatsSchema_{steam}.bin")))
        .ok_or("Steam aún no ha guardado el esquema de logros de este juego")?;
    let suffix = format!("_{steam}.bin");
    let mut files: Vec<_> = fs::read_dir(&root)
        .map_err(err)?
        .flatten()
        .filter(|f| {
            let name = f.file_name().to_string_lossy().into_owned();
            name.strip_prefix("UserGameStats_")
                .and_then(|s| s.strip_suffix(&suffix))
                .is_some_and(|account| numeric(account) && (user.is_empty() || account == user))
        })
        .collect();
    files.sort_by_key(|f| f.metadata().and_then(|m| m.modified()).ok());
    let file = files
        .last()
        .ok_or("No hay estadísticas de Steam de este jugador")?;
    let values =
        binary(&file.path()).ok_or("Steam está actualizando la caché o usa un formato distinto")?;
    let groups = schema[steam]["stats"]
        .as_object()
        .ok_or("Esquema sin estadísticas")?;
    let mut items = Vec::new();
    for (group, entry) in groups {
        let Some(bits) = entry["bits"].as_object() else {
            continue;
        };
        let flags = values["cache"][group]["data"].as_u64().unwrap_or(0);
        for (index, bit) in bits {
            let Ok(i) = index.parse::<u32>() else {
                continue;
            };
            let Some(key) = bit["name"].as_str() else {
                continue;
            };
            let label = &bit["display"]["name"];
            let name = label["spanish"]
                .as_str()
                .or(label["english"].as_str())
                .or(label.as_str())
                .unwrap_or(key);
            items.push(json!({"key":key,"name":name,"done":i<32&&flags&(1<<i)!=0}));
        }
    }
    if items.is_empty() {
        return Err("Steam no ofrece logros para este juego".into());
    }
    Ok(items)
}
fn normalize(value: Value) -> Result<Vec<Value>> {
    let list = value["playerstats"]["achievements"]
        .as_array()
        .or(value["achievements"].as_array())
        .or(value["ach"].as_array())
        .or(value.as_array())
        .ok_or("Usa una lista JSON con name y done")?;
    let mut result = Vec::new();
    for entry in list.iter().take(3000) {
        let Some(name) = entry["name"]
            .as_str()
            .or(entry["apiname"].as_str())
            .or(entry["strName"].as_str())
        else {
            continue;
        };
        let key = entry["apiname"]
            .as_str()
            .or(entry["key"].as_str())
            .unwrap_or(name);
        let done = entry["done"] == true
            || entry["achieved"] == 1
            || entry["achieved"] == true
            || entry["unlocked"] == true;
        result.push(json!({"name":name,"key":key,"done":done}))
    }
    if result.is_empty() {
        Err("El archivo no contiene logros".into())
    } else {
        Ok(result)
    }
}
fn credential() -> Result<String> {
    unsafe {
        let mut ptr = std::ptr::null_mut();
        CredReadW(
            w!("OBSIDIAN OS/SteamWebAPI"),
            CRED_TYPE_GENERIC,
            None,
            &mut ptr,
        )
        .map_err(|_| "Guarda primero tu clave de Steam")?;
        let bytes =
            std::slice::from_raw_parts((*ptr).CredentialBlob, (*ptr).CredentialBlobSize as usize);
        let value = String::from_utf8(bytes.to_vec()).map_err(err);
        CredFree(ptr.cast());
        value
    }
}
#[tauri::command]
pub fn steam_key(value: Option<String>) -> Result<bool> {
    if let Some(mut value) = value {
        if value.is_empty() {
            if credential().is_ok() {
                unsafe {
                    CredDeleteW(w!("OBSIDIAN OS/SteamWebAPI"), CRED_TYPE_GENERIC, None)
                        .map_err(err)?
                }
            }
            return Ok(false);
        }
        if value.len() != 32 || !value.bytes().all(|b| b.is_ascii_hexdigit()) {
            return Err("La clave debe tener 32 caracteres hexadecimales".into());
        }
        let record = CREDENTIALW {
            Type: CRED_TYPE_GENERIC,
            TargetName: PWSTR(w!("OBSIDIAN OS/SteamWebAPI").0.cast_mut()),
            UserName: PWSTR(w!("Steam").0.cast_mut()),
            Persist: CRED_PERSIST_LOCAL_MACHINE,
            CredentialBlobSize: value.len() as u32,
            CredentialBlob: value.as_mut_ptr(),
            ..Default::default()
        };
        unsafe { CredWriteW(&record, 0).map_err(err)? }
    }
    Ok(credential().is_ok())
}
#[tauri::command]
pub async fn import_achievements(
    app: AppHandle,
    source: String,
    steam: String,
    account: String,
) -> Result<Vec<Value>> {
    match source.as_str() {
        "file" => {
            let Some(file) = app
                .dialog()
                .file()
                .add_filter("Logros", &["json"])
                .blocking_pick_file()
            else {
                return Ok(vec![]);
            };
            let path = file.into_path().map_err(err)?;
            if fs::metadata(&path).map_err(err)?.len() > 16_000_000 {
                return Err("Archivo demasiado grande".into());
            }
            normalize(serde_json::from_slice(&fs::read(path).map_err(err)?).map_err(err)?)
        }
        "local" => {
            let local_id = if account.is_empty() {
                String::new()
            } else {
                account
                    .parse::<u64>()
                    .ok()
                    .and_then(|v| v.checked_sub(76561197960265728))
                    .ok_or("SteamID64 inválido")?
                    .to_string()
            };
            local(&steam, &local_id)
        }
        "web" => {
            if !numeric(&steam) || !numeric(&account) || account.len() != 17 {
                return Err("Se necesita tu SteamID64 en Ajustes".into());
            }
            let key = credential()?;
            if key.len() != 32 || !key.bytes().all(|b| b.is_ascii_hexdigit()) {
                return Err("Revisa tu clave en Ajustes".into());
            }
            // Pipe the key in memory. It never appears in launch arguments or the frontend state.
            let mut child = crate::system::hidden("curl.exe")
                .args([
                    "-q",
                    "--silent",
                    "--fail",
                    "--max-time",
                    "15",
                    "--config",
                    "-",
                ])
                .stdin(Stdio::piped())
                .stdout(Stdio::piped())
                .spawn()
                .map_err(err)?;
            writeln!(child.stdin.take().ok_or("Error al iniciar la petición")?,"url = \"https://api.steampowered.com/ISteamUserStats/GetPlayerAchievements/v1/?appid={steam}&steamid={account}&l=spanish&key={key}\"").map_err(err)?;
            let result = child.wait_with_output().map_err(err)?;
            if !result.status.success() {
                return Err(
                    "Steam rechazó la consulta. Revisa la clave y la visibilidad del perfil".into(),
                );
            }
            normalize(serde_json::from_slice(&result.stdout).map_err(err)?)
        }
        _ => Err("Origen inválido".into()),
    }
}
