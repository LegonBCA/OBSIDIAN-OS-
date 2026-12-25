use super::*;
use std::collections::HashMap;
fn parse(raw: &str) -> HashMap<String, (u64, u64)> {
    let mut stack = Vec::<&str>::new();
    let mut next = "";
    let mut out = HashMap::new();
    for line in raw.lines() {
        let line = line.trim();
        if line.starts_with('{') {
            stack.push(next);
            next = "";
            continue;
        }
        if line.starts_with('}') {
            stack.pop();
            continue;
        }
        if !line.starts_with('"') {
            continue;
        }
        let mut fields = line.split('"').skip(1);
        let Some(key) = fields.next() else { continue };
        let Some(value) = fields.nth(1) else {
            next = key;
            continue;
        };
        if stack.len() < 2 || !stack[stack.len() - 2].eq_ignore_ascii_case("apps") {
            continue;
        }
        let id = stack.last().unwrap();
        if id.parse::<u32>().is_err() {
            continue;
        }
        let Ok(n) = value.parse::<u64>() else {
            continue;
        };
        let pair = out.entry(id.to_string()).or_insert((0, 0));
        if key.eq_ignore_ascii_case("Playtime") && n < 100_000_000 {
            pair.0 = n * 60
        }
        if key.eq_ignore_ascii_case("LastPlayed") && n < 4_000_000_000 {
            pair.1 = n * 1000
        }
    }
    out
}
pub(super) fn load(app: &AppHandle, root: &Path) -> HashMap<String, (u64, u64)> {
    let state = read(app, "state.json").unwrap_or_default();
    let user = state["settings"]["steamId"]
        .as_str()
        .and_then(|v| v.parse::<u64>().ok())
        .map(|v| v as u32);
    if user.is_none() && state["player"].as_str().is_some_and(|v| v != "default") {
        return HashMap::new();
    }
    let account = user.or_else(|| {
        RegKey::predef(HKEY_CURRENT_USER)
            .open_subkey(r"Software\Valve\Steam\ActiveProcess")
            .and_then(|k| k.get_value::<u32, _>("ActiveUser"))
            .ok()
            .filter(|n| *n != 0)
    });
    let file = entries(&root.join("userdata"))
        .filter(|p| {
            p.file_name()
                .and_then(|s| s.to_str())
                .and_then(|v| v.parse::<u32>().ok())
                .is_some_and(|id| account.is_none_or(|a| a == id))
        })
        .map(|p| p.join("config/localconfig.vdf"))
        .filter(|p| p.is_file())
        .max_by_key(|p| p.metadata().ok().and_then(|m| m.modified().ok()));
    file.and_then(|p| fs::read_to_string(p).ok())
        .map(|raw| parse(&raw))
        .unwrap_or_default()
}
#[cfg(test)]
mod tests {
    #[test]
    fn historical_time() {
        let sample="\"apps\"\n{\n\"42\"\n{\n\"Playtime\"\t\"130\"\n\"LastPlayed\" \"122\"\n\"Playtime2wks\" \"20\"\n}\n}";
        assert_eq!(super::parse(sample)["42"], (7800, 122000));
    }
}
