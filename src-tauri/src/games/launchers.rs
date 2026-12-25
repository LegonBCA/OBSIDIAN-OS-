use super::*;
use winreg::enums::HKEY_LOCAL_MACHINE;

fn game_binary(root: &Path) -> Option<PathBuf> {
    if !root.is_dir() {
        return None;
    }
    let config = fs::read_to_string(root.join("MicrosoftGame.config")).unwrap_or_default();
    if let Ok(xml) = roxmltree::Document::parse(&config) {
        for attr in xml
            .descendants()
            .filter(|node| node.has_tag_name("Executable"))
            .filter_map(|n| n.attribute("Name"))
        {
            if Path::new(attr).components().all(|c| {
                matches!(
                    c,
                    std::path::Component::Normal(_) | std::path::Component::CurDir
                )
            }) {
                let path = root.join(attr);
                if is_exe(&path) {
                    return Some(path);
                }
            }
        }
    }
    let folder = root.file_name()?.to_string_lossy().to_lowercase();
    let mut candidates = Vec::new();
    let mut pending = vec![(root.to_path_buf(), 0)];
    while let Some((dir, depth)) = pending.pop() {
        for path in entries(&dir) {
            let lower = path
                .file_stem()
                .unwrap_or_default()
                .to_string_lossy()
                .to_lowercase();
            if [
                "unins",
                "setup",
                "crash",
                "reporter",
                "helper",
                "updater",
                "redist",
                "installer",
                "anti-cheat",
                "anticheat",
                "diagnostic",
                "vc_redist",
                "unitycrash",
                "support",
                "prereq",
                "service",
                "overlay",
                "benchmark",
                "webhelper",
                "uplay",
                "directx",
            ]
            .iter()
            .any(|w| lower.contains(w))
            {
                continue;
            }
            if is_exe(&path) {
                let score = if lower == folder || lower.ends_with("-win64-shipping") {
                    5
                } else if lower.contains("launcher") {
                    1
                } else if depth == 0 {
                    3
                } else {
                    2
                };
                candidates.push((
                    score,
                    path.metadata().ok().map(|m| m.len()).unwrap_or(0),
                    path,
                ));
            } else if depth < 3
                && path.is_dir()
                && !path.is_symlink()
                && (depth > 0
                    || matches!(
                        lower.as_str(),
                        "bin" | "bin64" | "x64" | "binaries" | "win64" | "_retail_" | "game"
                    ))
            {
                pending.push((path, depth + 1))
            }
        }
    }
    candidates.into_iter().max().map(|v| v.2)
}
fn add_folder(games: &mut Vec<Game>, folder: PathBuf, source: &str, name: String) {
    if games
        .iter()
        .any(|g| !g.path.is_empty() && Path::new(&g.path).starts_with(&folder))
    {
        return;
    }
    let search = if source == "Xbox" && folder.join("Content").is_dir() {
        folder.join("Content")
    } else {
        folder
    };
    if let Some(path) = game_binary(&search) {
        games.push(direct(name, path, source))
    }
}
fn riot(root: &Path, games: &mut Vec<Game>) {
    for (folder, exe, name) in [
        ("League of Legends", "LeagueClient.exe", "League of Legends"),
        ("VALORANT", "live/VALORANT.exe", "VALORANT"),
        (
            "Legends of Runeterra",
            "live/LoR.exe",
            "Legends of Runeterra",
        ),
    ] {
        let path = root.join(folder).join(exe);
        if is_exe(&path) {
            let mut game = direct(name.into(), path, "Riot");
            if folder == "League of Legends" {
                game.cover =
                    "https://ddragon.leagueoflegends.com/cdn/img/champion/loading/Ashe_0.jpg"
                        .into();
                game.hero =
                    "https://ddragon.leagueoflegends.com/cdn/img/champion/splash/Ashe_0.jpg".into();
            }
            games.push(game)
        }
    }
}
pub(super) fn scan(games: &mut Vec<Game>) {
    let riot_config = PathBuf::from(env::var_os("PROGRAMDATA").unwrap_or_default())
        .join("Riot Games/RiotClientInstalls.json");
    if let Ok(manifest) =
        serde_json::from_slice::<Value>(&fs::read(riot_config).unwrap_or_default())
    {
        if let Some(locations) = manifest["associated_client"].as_object() {
            for key in locations.keys() {
                if let Some(root) = Path::new(key).parent() {
                    riot(root, games)
                }
            }
        }
    }
    for base in [
        r"SOFTWARE\Microsoft\Windows\CurrentVersion\Uninstall",
        r"SOFTWARE\WOW6432Node\Microsoft\Windows\CurrentVersion\Uninstall",
    ] {
        let Ok(key) = RegKey::predef(HKEY_LOCAL_MACHINE).open_subkey(base) else {
            continue;
        };
        for entry in key.enum_keys().flatten() {
            let Ok(item) = key.open_subkey(entry) else {
                continue;
            };
            let Ok(publisher) = item.get_value::<String, _>("Publisher") else {
                continue;
            };
            let source = match publisher.to_lowercase().as_str() {
                p if p.contains("ubisoft") => "Ubisoft",
                p if p.contains("electronic arts") => "EA",
                p if p.contains("blizzard") => "Battle.net",
                _ => continue,
            };
            let (Ok(name), Ok(folder)) = (
                item.get_value::<String, _>("DisplayName"),
                item.get_value::<String, _>("InstallLocation"),
            ) else {
                continue;
            };
            if folder.trim().len() < 4
                || [
                    "ubisoft connect",
                    "ubisoft game launcher",
                    "ea app",
                    "ea desktop",
                    "battle.net",
                    "blizzard battle.net",
                    "origin",
                ]
                .contains(&name.to_lowercase().as_str())
            {
                continue;
            }
            add_folder(games, PathBuf::from(folder.trim_matches('"')), source, name);
        }
    }
    for path in [
        r"SOFTWARE\Ubisoft\Launcher\Installs",
        r"SOFTWARE\WOW6432Node\Ubisoft\Launcher\Installs",
        r"SOFTWARE\WOW6432Node\EA Games",
        r"SOFTWARE\EA Games",
        r"SOFTWARE\WOW6432Node\Blizzard Entertainment",
    ] {
        let Ok(base) = RegKey::predef(HKEY_LOCAL_MACHINE).open_subkey(path) else {
            continue;
        };
        let source = if path.contains("Ubisoft") {
            "Ubisoft"
        } else if path.contains("EA Games") {
            "EA"
        } else {
            "Battle.net"
        };
        for key in base.enum_keys().flatten() {
            let Ok(sub) = base.open_subkey(&key) else {
                continue;
            };
            if let Some(raw) = [
                "InstallDir",
                "Install Dir",
                "InstallLocation",
                "InstallPath",
            ]
            .iter()
            .find_map(|k| sub.get_value::<String, _>(k).ok())
            {
                let folder = PathBuf::from(raw.trim_matches('"'));
                if !folder.is_absolute() || folder.parent().is_none() || !folder.is_dir() {
                    continue;
                }
                let name = folder
                    .file_name()
                    .unwrap_or_default()
                    .to_string_lossy()
                    .into_owned();
                if name.to_lowercase().contains("battle.net") {
                    continue;
                }
                add_folder(games, folder, source, name);
            }
        }
    }
    for disk in sysinfo::Disks::new_with_refreshed_list()
        .iter()
        .filter(|d| !d.is_removable())
    {
        scan_root(disk.mount_point(), games);
    }
}
fn scan_root(root: &Path, games: &mut Vec<Game>) {
    riot(&root.join("Riot Games"), games);
    for (relative, source) in [
        ("XboxGames", "Xbox"),
        ("EA Games", "EA"),
        ("Program Files/EA Games", "EA"),
        ("Program Files (x86)/Origin Games", "EA"),
        ("Ubisoft Game Launcher/games", "Ubisoft"),
        (
            "Program Files (x86)/Ubisoft/Ubisoft Game Launcher/games",
            "Ubisoft",
        ),
        ("Battle.net/Games", "Battle.net"),
        ("Blizzard", "Battle.net"),
    ] {
        for folder in entries(&root.join(relative)).filter(|p| p.is_dir()) {
            let name = folder.file_name().unwrap().to_string_lossy().into_owned();
            add_folder(games, folder, source, name);
        }
    }
    for relative in ["", "Program Files (x86)", "Program Files", "Games"] {
        for folder in entries(&root.join(relative)).filter(|p| p.join(".build.info").is_file()) {
            let name = folder.file_name().unwrap().to_string_lossy().into_owned();
            if !name.to_lowercase().contains("battle.net") {
                add_folder(games, folder, "Battle.net", name)
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn launcher_paths() {
        let root = std::env::temp_dir().join(format!(
            "obsidian-scan-{}-{}",
            std::process::id(),
            crate::media::stamp()
        ));
        fs::create_dir(&root).unwrap();
        for path in [
            "Riot Games/League of Legends/LeagueClient.exe",
            "XboxGames/Orbit/Content/sub/Main.exe",
            "EA Games/Sky/Sky.exe",
            "EA Games/Sky/setup.exe",
            "Ubisoft Game Launcher/games/Snow/bin/Snow.exe",
            "Blizzard/Space/_retail_/Game.exe",
            "Epic/Test.exe",
        ] {
            let file = root.join(path);
            fs::create_dir_all(file.parent().unwrap()).unwrap();
            fs::write(file, []).unwrap();
        }
        fs::write(root.join("XboxGames/Orbit/Content/MicrosoftGame.config"),r#"<Game><ExecutableList><Executable Id="Game" Name="sub/Main.exe"/></ExecutableList></Game>"#).unwrap();
        fs::write(root.join("one.item"),json!({"DisplayName":"Test","InstallLocation":root.join("Epic"),"LaunchExecutable":"Test.exe"}).to_string()).unwrap();
        let mut games = vec![];
        scan_root(&root, &mut games);
        epic_folder(&root, &mut games);
        for source in ["Riot", "EA", "Ubisoft", "Xbox", "Epic", "Battle.net"] {
            assert_eq!(
                games.iter().filter(|g| g.source == source).count(),
                1,
                "{source}"
            )
        }
        assert!(games.iter().all(|g| !g.path.ends_with("setup.exe")));
        assert_eq!(field(r#""appid" "555""#, "appid"), Some("555"));
        fs::remove_dir_all(&root).unwrap();
    }
}
