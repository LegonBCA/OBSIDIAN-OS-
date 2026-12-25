use super::*;
static LIBRARY_LOCK: Mutex<()> = Mutex::new(());
fn load(app: &AppHandle) -> Result<Value> {
    let value = read(app, "library.json")?;
    match value {
        Value::Array(_) => Ok(json!({"manual":value,"profiles":{}})),
        Value::Null => Ok(json!({"manual":[],"profiles":{}})),
        Value::Object(_) if value["manual"].is_array() => Ok(value),
        _ => Err("No se reconoce el formato de library.json".into()),
    }
}
pub(super) fn manual(app: &AppHandle) -> Result<Vec<Game>> {
    serde_json::from_value(load(app)?["manual"].take()).map_err(err)
}
pub(super) fn shortcut(app: &AppHandle, id: &str, game: Option<&Game>) -> Result<()> {
    let _lock = LIBRARY_LOCK.lock().map_err(err)?;
    let mut library = load(app)?;
    let list = library["manual"]
        .as_array_mut()
        .ok_or("Biblioteca inválida")?;
    list.retain(|g| g["id"] != id);
    if let Some(g) = game {
        list.push(json!(g))
    }
    write(app, "library.json", &library)
}

fn finish(library: &mut Value, elapsed_ms: Option<u64>) -> Result<Option<Value>> {
    let current = library["active"].take();
    if current.is_null() || current["confirmed"] != true {
        return Ok(None);
    }
    let id = current["id"].as_str().ok_or("Sesión sin juego")?;
    let player = current["player"].as_str().ok_or("Sesión sin perfil")?;
    let started = current["started"].as_u64().ok_or("Sesión sin fecha")?;
    let elapsed = elapsed_ms.unwrap_or_else(|| current["elapsedMs"].as_u64().unwrap_or(0));
    let prior = current["prior"].as_u64().unwrap_or_default();
    let entry = &mut library["profiles"][player][id];
    let old = entry["time"].as_u64().unwrap_or_default();
    let carry = if prior > old {
        0
    } else {
        entry["remainderMs"].as_u64().unwrap_or_default()
    };
    let combined = elapsed.saturating_add(carry);
    let total = old.max(prior).saturating_add(combined / 1000);
    let mut sessions = match entry["sessions"].take() {
        Value::Null => Vec::new(),
        Value::Array(entries) => entries,
        _ => return Err("Historial de sesiones inválido".into()),
    };
    // Older builds only recorded one previous interval. Preserve it when known.
    if sessions.is_empty() {
        if let (Some(start), Some(end), Some(seconds)) = (
            entry["started"].as_u64(),
            entry["last"].as_u64(),
            entry["session"].as_u64(),
        ) {
            sessions.push(json!({"started":start,"last":end,"session":seconds}));
        }
    }
    let end = started.saturating_add(elapsed);
    sessions.push(json!({"started":started,"last":end,"session":elapsed/1000,"elapsedMs":elapsed,"recovered":elapsed_ms.is_none()}));
    *entry = json!({"time":total,"last":end,"session":elapsed/1000,"started":started,"sessions":sessions,"remainderMs":combined%1000});
    Ok(Some(entry.clone()))
}

pub(super) fn begin(
    app: &AppHandle,
    player: &str,
    id: &str,
    started: u64,
    prior: u64,
) -> Result<()> {
    let _lock = LIBRARY_LOCK.lock().map_err(err)?;
    let mut library = load(app)?;
    finish(&mut library, None)?;
    library["active"] = json!({"player":player,"id":id,"started":started,"launched":started,"prior":prior,"elapsedMs":0,"confirmed":false});
    write(app, "library.json", &library)
}

pub(super) fn checkpoint(app: &AppHandle, s: &Session) -> Result<()> {
    let _lock = LIBRARY_LOCK.lock().map_err(err)?;
    let mut library = load(app)?;
    let active = &mut library["active"];
    if active["id"] != s.id || active["player"] != s.player {
        return Err("No se encontró la sesión en curso".into());
    }
    active["confirmed"] = json!(s.seen);
    active["started"] = json!(s.started);
    active["elapsedMs"] = json!(s.start.elapsed().as_millis() as u64);
    write(app, "library.json", &library)
}

// Consume the active entry in the same atomic write as the new total. A repeated
// close event has nothing left to add. Recovery uses the last measured duration.
pub(super) fn close(app: &AppHandle, elapsed_ms: Option<u64>) -> Result<Option<Value>> {
    let _lock = LIBRARY_LOCK.lock().map_err(err)?;
    let mut library = load(app)?;
    if library["active"].is_null() {
        return Ok(None);
    }
    let result = finish(&mut library, elapsed_ms)?;
    write(app, "library.json", &library)?;
    Ok(result)
}
pub(super) fn times(app: &AppHandle, player: &str) -> Result<Value> {
    Ok(load(app)?["profiles"][player].clone())
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn repeated_sessions_are_counted_once() {
        let mut lib = json!({"profiles":{"p":{"game":{"time":130,"session":30,"started":20000,"last":50000}}}});
        for start in [100000, 200000] {
            lib["active"] =
                json!({"player":"p","id":"game","confirmed":true,"started":start,"prior":150});
            finish(&mut lib, Some(60600)).unwrap();
            assert!(finish(&mut lib, Some(60600)).unwrap().is_none());
        }
        let g = &lib["profiles"]["p"]["game"];
        assert_eq!(g["time"], 271);
        assert_eq!(g["last"], 260600);
        assert_eq!(g["sessions"].as_array().unwrap().len(), 3);
        assert_eq!(g["sessions"][0]["session"], 30);
    }
    #[test]
    fn unconfirmed_launch_and_crash_recovery() {
        let mut lib = json!({"active":{"player":"p","id":"a","confirmed":false,"started":10}});
        assert_eq!(finish(&mut lib, None).unwrap(), None);
        assert!(lib["profiles"].is_null());
        lib["active"] =
            json!({"player":"p","id":"a","confirmed":true,"started":10,"elapsedMs":12500});
        let result = finish(&mut lib, None).unwrap().unwrap();
        assert_eq!(result["last"], 12510);
        assert_eq!(result["time"], 12);
        assert!(result["sessions"][0]["recovered"].as_bool().unwrap());
    }
}
