mod history;
mod journal;
mod launchers;
use crate::storage::*;
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::{
    collections::BTreeSet,
    env, fs,
    path::{Path, PathBuf},
    process::{Child, Command},
    sync::Mutex,
    time::Instant,
};
use tauri::Emitter;
use tauri::{AppHandle, Manager, State};
use tauri_plugin_dialog::DialogExt;
use tauri_plugin_shell::ShellExt;
use windows::Win32::{
    Foundation::{HWND, LPARAM, WPARAM},
    UI::WindowsAndMessaging::*,
};
use winreg::{enums::HKEY_CURRENT_USER, RegKey};

#[tauri::command]
pub fn install_steam(app: AppHandle, steam: u32) -> Result<()> {
    #[allow(deprecated)]
    app.shell()
        .open(format!("steam://install/{steam}"), None)
        .map_err(err)
}

#[derive(Deserialize, Serialize, Clone, Default)]
#[serde(default)]
pub struct Game {
    manual: bool,
    historical: u64,
    played: u64,
    id: String,
    name: String,
    source: String,
    path: String,
    cover: String,
    logo: String,
    hero: String,
    steam: String,
}
fn entries(dir: &Path) -> impl Iterator<Item = PathBuf> {
    fs::read_dir(dir)
        .into_iter()
        .flatten()
        .flatten()
        .map(|f| f.path())
}
fn pairs(s: &str) -> impl Iterator<Item = (&str, &str)> {
    s.lines().filter_map(|line| {
        let mut parts = line.split('"');
        let key = parts.nth(1)?;
        let value = parts.nth(1)?;
        Some((key, value))
    })
}
fn field<'a>(s: &'a str, key: &str) -> Option<&'a str> {
    pairs(s)
        .find(|(k, _)| k.eq_ignore_ascii_case(key))
        .map(|(_, v)| v)
}
fn permit_art(app: &AppHandle, path: PathBuf) -> String {
    if path.is_file() && app.asset_protocol_scope().allow_file(&path).is_ok() {
        path.to_string_lossy().into_owned()
    } else {
        String::new()
    }
}
pub(crate) fn steam_root() -> PathBuf {
    RegKey::predef(HKEY_CURRENT_USER)
        .open_subkey("Software\\Valve\\Steam")
        .and_then(|k| k.get_value::<String, _>("SteamPath"))
        .map(PathBuf::from)
        .unwrap_or_else(|_| {
            PathBuf::from(
                env::var_os("ProgramFiles(x86)")
                    .or_else(|| env::var_os("ProgramFiles"))
                    .unwrap_or_default(),
            )
            .join("Steam")
        })
}
fn steam(app: &AppHandle, games: &mut Vec<Game>) {
    let root = steam_root();
    let history = history::load(app, &root);
    let config = fs::read_to_string(root.join("steamapps/libraryfolders.vdf")).unwrap_or_default();
    let mut paths = BTreeSet::new();
    paths.insert(root.clone());
    for (k, v) in pairs(&config) {
        if k == "path" || k.parse::<u32>().is_ok() && v.contains(':') {
            paths.insert(PathBuf::from(v.replace("\\\\", "\\")));
        }
    }
    for folder in paths {
        for file in
            entries(&folder.join("steamapps")).filter(|p| p.extension().is_some_and(|x| x == "acf"))
        {
            let Ok(raw) = fs::read_to_string(&file) else {
                continue;
            };
            let (Some(id), Some(name)) = (field(&raw, "appid"), field(&raw, "name")) else {
                continue;
            };
            let flags = field(&raw, "StateFlags")
                .and_then(|v| v.parse::<u32>().ok())
                .unwrap_or(4);
            if flags & 4 == 0
                || id == "228980"
                || id.parse::<u32>().is_err()
                || games.iter().any(|g| g.steam == id)
            {
                continue;
            }
            let cache = root.join("appcache/librarycache");
            let mut art_dirs: Vec<_> = entries(&cache.join(id)).filter(|p| p.is_dir()).collect();
            art_dirs.push(cache.join(id));
            let art = |names: &[&str]| {
                for dir in &art_dirs {
                    for name in names {
                        let path = dir.join(name);
                        if path.is_file() {
                            return permit_art(app, path);
                        }
                    }
                }
                for name in names {
                    let path = cache.join(format!("{id}_{name}"));
                    if path.is_file() {
                        return permit_art(app, path);
                    }
                }
                String::new()
            };
            games.push(Game {
                manual: false,
                historical: history.get(id).map(|p| p.0).unwrap_or_default(),
                played: history.get(id).map(|p| p.1).unwrap_or_default(),
                id: format!("steam-{id}"),
                steam: id.into(),
                name: name.into(),
                source: "Steam".into(),
                path: folder
                    .join("steamapps/common")
                    .join(field(&raw, "installdir").unwrap_or(""))
                    .to_string_lossy()
                    .into_owned(),
                cover: art(&[
                    "library_capsule.jpg",
                    "library_600x900.jpg",
                    "library_header.jpg",
                ]),
                hero: art(&["library_hero.jpg"]),
                logo: art(&["logo.png"]),
            });
        }
    }
}
fn epic(games: &mut Vec<Game>) {
    let Some(dir) = env::var_os("PROGRAMDATA") else {
        return;
    };
    let base = PathBuf::from(dir).join("Epic/EpicGamesLauncher/Data/Manifests");
    epic_folder(&base, games);
}
fn epic_folder(base: &Path, games: &mut Vec<Game>) {
    for file in entries(base).filter(|f| f.extension().is_some_and(|x| x == "item")) {
        let Ok(value) = serde_json::from_slice::<Value>(&fs::read(&file).unwrap_or_default())
        else {
            continue;
        };
        let (Some(name), Some(folder), Some(exe)) = (
            value["DisplayName"].as_str(),
            value["InstallLocation"].as_str(),
            value["LaunchExecutable"].as_str(),
        ) else {
            continue;
        };
        if Path::new(exe).components().any(|p| {
            !matches!(
                p,
                std::path::Component::Normal(_) | std::path::Component::CurDir
            )
        }) {
            continue;
        }
        let path = Path::new(folder).join(exe);
        if !is_exe(&path) || value["bIsIncompleteInstall"] == true {
            continue;
        }
        games.push(direct(name.to_owned(), path, "Epic"));
    }
}
fn direct(name: String, path: PathBuf, source: &str) -> Game {
    let path = path.to_string_lossy().into_owned();
    let hash = path
        .to_lowercase()
        .bytes()
        .fold(14695981039346656037u64, |acc, b| {
            (acc ^ b as u64).wrapping_mul(1099511628211)
        });
    Game {
        id: format!("pc-{hash:x}"),
        name,
        source: source.into(),
        path,
        ..Default::default()
    }
}
#[tauri::command]
pub fn session_times(app: AppHandle, player: String) -> Result<Value> {
    journal::times(&app, &player)
}
#[tauri::command]
pub async fn scan_local_games(app: AppHandle) -> Result<Vec<Game>> {
    let mut games = journal::manual(&app)?;
    for game in &mut games {
        game.manual = true
    }
    steam(&app, &mut games);
    epic(&mut games);
    launchers::scan(&mut games);
    let mut seen = BTreeSet::new();
    let mut paths = BTreeSet::new();
    games.retain(|g| {
        seen.insert(g.id.clone())
            && (g.path.is_empty() || paths.insert(g.path.replace('/', "\\").to_lowercase()))
    });
    games.sort_by_key(|g| (g.logo.is_empty(), g.name.to_lowercase()));
    Ok(games)
}
#[tauri::command]
pub fn remove_shortcut(app: AppHandle, id: String) -> Result<()> {
    journal::shortcut(&app, &id, None)
}
#[tauri::command]
pub async fn open_file_dialog_exe(app: AppHandle, source: String) -> Result<Option<Game>> {
    let Some(file) = app
        .dialog()
        .file()
        .add_filter("Juegos", &["exe"])
        .blocking_pick_file()
    else {
        return Ok(None);
    };
    let path = file.into_path().map_err(err)?;
    if !is_exe(&path) {
        return Err("Elige un ejecutable de Windows".into());
    }
    let game = direct(
        path.file_stem()
            .unwrap_or_default()
            .to_string_lossy()
            .into_owned(),
        path,
        &source,
    );
    journal::shortcut(&app, &game.id, Some(&game))?;
    Ok(Some(game))
}
fn is_exe(path: &Path) -> bool {
    path.is_file()
        && path
            .extension()
            .is_some_and(|x| x.eq_ignore_ascii_case("exe"))
}
pub struct Session {
    feed: Option<crate::frames::Feed>,
    performance: Value,
    positioned: bool,
    player: String,
    started: u64,
    checkpoint: u64,
    id: String,
    steam: String,
    child: Option<Child>,
    start: Instant,
    seen: bool,
    folder: PathBuf,
    game_window: Option<(u32, isize)>,
}
impl Session {
    fn pid(&self) -> Option<u32> {
        self.child
            .as_ref()
            .map(Child::id)
            .or_else(|| self.game_window.map(|p| p.0))
    }
    // Attribute a Steam window only when its actual executable is under this title's directory.
    fn track_window(&mut self) {
        if self.child.is_some()
            || self.folder.file_name().is_none()
            || self.folder.ends_with("common")
        {
            return;
        }
        let foreground = unsafe { GetForegroundWindow() };
        if let Some((_, hwnd)) = self.game_window {
            if !unsafe { IsWindow(Some(HWND(hwnd as _))) }.as_bool() {
                self.game_window = None
            }
            if foreground.0 as isize == hwnd {
                return;
            }
        }
        let mut pid = 0;
        unsafe {
            GetWindowThreadProcessId(foreground, Some(&mut pid));
        }
        if pid == 0 || pid == std::process::id() {
            return;
        }
        let mut sys = sysinfo::System::new();
        let target = sysinfo::Pid::from_u32(pid);
        sys.refresh_processes(sysinfo::ProcessesToUpdate::Some(&[target]), true);
        if sys
            .process(target)
            .and_then(|p| p.exe())
            .is_some_and(|exe| {
                exe.to_string_lossy().to_lowercase().starts_with(
                    &(self
                        .folder
                        .to_string_lossy()
                        .replace('/', "\\")
                        .to_lowercase()
                        + "\\"),
                )
            })
        {
            self.game_window = Some((pid, foreground.0 as isize));
        }
    }
}

#[tauri::command]
pub async fn sample_game_fps(app: AppHandle, state: State<'_, Sessions>) -> Result<Option<Value>> {
    if !crate::frames::enabled() {
        return Ok(None);
    }
    let mut guard = state.lock().map_err(err)?;
    let Some(s) = guard.as_mut() else {
        return Ok(None);
    };
    Ok(crate::frames::sample(&app, s.pid(), &mut s.feed))
}
pub type Sessions = Mutex<Option<Session>>;
#[tauri::command]
pub async fn launch_game(app: AppHandle, state: State<'_, Sessions>, id: String) -> Result<()> {
    let outcome = launch_checked(app.clone(), state, id).await;
    if let Err(ref e) = outcome {
        crate::support::log(&app, "ERROR", "launch", e);
        if !crate::modes::gaming(&app) {
            crate::performance::reset(&app);
            let _ = crate::modes::restore(&app);
        }
    }
    outcome
}
async fn launch_checked(app: AppHandle, state: State<'_, Sessions>, id: String) -> Result<()> {
    let game = scan_local_games(app.clone())
        .await?
        .into_iter()
        .find(|g| g.id == id)
        .ok_or("Vuelve a escanear la biblioteca")?;
    let mut session = state.lock().map_err(err)?;
    if session.is_some() || crate::modes::gaming(&app) {
        return Err("Ya hay una sesión activa".into());
    }
    let saved = read(&app, "state.json")?;
    crate::frames::configure(&saved);
    let player = saved["player"].as_str().unwrap_or("default").to_owned();
    let prior = saved["stats"][&id]["time"]
        .as_u64()
        .unwrap_or_default()
        .max(game.historical);
    let config = crate::performance::apply(&app, &id)?;
    let launched = crate::media::stamp() as u64;
    journal::begin(&app, &player, &id, launched, prior)?;
    let spawn = (|| -> Result<Option<Child>> {
        let child = if !game.steam.is_empty() {
            #[allow(deprecated)]
            app.shell()
                .open(format!("steam://rungameid/{}", game.steam), None)
                .map_err(err)?;
            None
        } else {
            let path = Path::new(&game.path);
            if !is_exe(path) {
                return Err("Ejecutable no disponible".into());
            }
            Some(
                Command::new(path)
                    .current_dir(path.parent().unwrap())
                    .spawn()
                    .map_err(err)?,
            )
        };
        Ok(child)
    })();
    let child = match spawn {
        Ok(child) => child,
        Err(e) => {
            journal::close(&app, None)?;
            crate::performance::reset(&app);
            return Err(e);
        }
    };
    let direct = child.is_some();
    let current = Session {
        feed: None,
        performance: config,
        positioned: false,
        started: crate::media::stamp() as u64,
        checkpoint: 0,
        player,
        id: id.clone(),
        steam: game.steam,
        child,
        start: Instant::now(),
        seen: direct,
        folder: PathBuf::from(game.path),
        game_window: None,
    };
    if direct {
        if let Err(e) = journal::checkpoint(&app, &current) {
            let _ = app.emit("system-error", e);
        }
    }
    *session = Some(current);
    drop(session);
    crate::modes::start(app, id);
    Ok(())
}
#[tauri::command]
pub fn get_active_game_status(app: AppHandle) -> Result<Value> {
    Ok(crate::modes::get_system_mode(app)?["session"].clone())
}

pub fn recover_session(app: &AppHandle) {
    if let Err(e) = journal::close(app, None) {
        crate::support::log(app, "ERROR", "session.recover", &e);
    }
}

fn process_duration(child: &Child) -> Option<u64> {
    use std::os::windows::io::AsRawHandle;
    use windows::Win32::{
        Foundation::{FILETIME, HANDLE},
        System::Threading::GetProcessTimes,
    };
    let (mut birth, mut exit, mut kernel, mut user) = (
        FILETIME::default(),
        FILETIME::default(),
        FILETIME::default(),
        FILETIME::default(),
    );
    unsafe {
        GetProcessTimes(
            HANDLE(child.as_raw_handle()),
            &mut birth,
            &mut exit,
            &mut kernel,
            &mut user,
        )
        .ok()?;
    }
    let ticks = |v: FILETIME| ((v.dwHighDateTime as u64) << 32) | v.dwLowDateTime as u64;
    Some(ticks(exit).checked_sub(ticks(birth))? / 10_000)
}
pub fn abandon(app: &AppHandle) {
    crate::performance::reset(app);
    let state = app.state::<Sessions>();
    if let Some(s) = state.lock().unwrap_or_else(|e| e.into_inner()).take() {
        if let Err(e) = journal::close(app, Some(s.start.elapsed().as_millis() as u64)) {
            crate::support::log(app, "ERROR", "session.close", &e);
        }
    }
    state.clear_poison();
}
pub fn tick(app: &AppHandle) -> Result<Value> {
    let state = app.state::<Sessions>();
    let mut guard = state.lock().map_err(err)?;
    let Some(s) = guard.as_mut() else {
        return Ok(Value::Null);
    };
    let elapsed = s.start.elapsed().as_secs();
    let running = if let Some(child) = &mut s.child {
        child.try_wait().map_err(err)?.is_none()
    } else {
        RegKey::predef(HKEY_CURRENT_USER)
            .open_subkey(format!("Software\\Valve\\Steam\\Apps\\{}", s.steam))
            .and_then(|k| k.get_value::<u32, _>("Running"))
            .unwrap_or_default()
            == 1
    };
    let first = running && !s.seen;
    if first {
        s.start = Instant::now();
        s.started = crate::media::stamp() as u64;
        s.seen = true;
    }
    let now = s.start.elapsed().as_secs();
    if first || running && now.saturating_sub(s.checkpoint) >= 10 {
        journal::checkpoint(app, s)?;
        s.checkpoint = now;
    }
    if running {
        s.track_window();
        crate::performance::enforce(&s.performance);
        if !s.positioned {
            if let Some(pid) = s.pid() {
                s.positioned = crate::performance::position_game(app, &s.performance, pid)
            }
        }
    }
    let pending = !s.seen && !s.steam.is_empty() && elapsed < 90;
    let mut result = json!({"id":s.id,"pid":s.pid(),"running":running,"pending":pending,"seconds":s.start.elapsed().as_secs(),"failed":!s.seen&&!pending&&!running});
    if running && crate::frames::enabled() {
        result["frame"] = crate::frames::sample(app, s.pid(), &mut s.feed).unwrap_or_default();
    } else {
        s.feed = None;
    }
    if !pending && !running {
        let ms = s
            .child
            .as_ref()
            .and_then(process_duration)
            .unwrap_or_else(|| s.start.elapsed().as_millis() as u64);
        result["seconds"] = json!(ms / 1000);
        if let Some(saved) = journal::close(app, Some(ms))? {
            result["saved"] = saved;
        }
        crate::performance::reset(app);
        *guard = None
    }
    Ok(result)
}
#[tauri::command]
pub fn kill_active_game(state: State<Sessions>, id: String) -> Result<()> {
    let mut guard = state.lock().map_err(err)?;
    let s = guard
        .as_mut()
        .filter(|s| s.id == id)
        .ok_or("La sesión ya terminó")?;
    if let Some(child) = &mut s.child {
        child.kill().map_err(err)?;
        child.wait().map_err(err)?;
    } else if let Some((pid, hwnd)) = s.game_window {
        let window = HWND(hwnd as _);
        let mut current = 0;
        unsafe {
            GetWindowThreadProcessId(window, Some(&mut current));
            if current != pid {
                return Err("La ventana del juego cambió".into());
            }
            PostMessageW(Some(window), WM_CLOSE, WPARAM(0), LPARAM(0)).map_err(err)?;
        }
    } else {
        return Err("Cierra el juego desde Steam".into());
    }
    Ok(())
}
#[tauri::command]
pub fn return_to_game(window: tauri::WebviewWindow, state: State<Sessions>) -> Result<()> {
    use windows::core::BOOL;
    use windows::Win32::{
        Foundation::{HWND, LPARAM},
        UI::WindowsAndMessaging::*,
    };
    unsafe extern "system" fn activate(hwnd: HWND, p: LPARAM) -> BOOL {
        let mut pid = 0;
        GetWindowThreadProcessId(hwnd, Some(&mut pid));
        if pid == p.0 as u32 && IsWindowVisible(hwnd).as_bool() {
            if IsIconic(hwnd).as_bool() {
                let _ = ShowWindow(hwnd, SW_RESTORE);
            }
            let _ = SetForegroundWindow(hwnd);
            return false.into();
        }
        true.into()
    }
    let session = state.lock().map_err(err)?;
    window.minimize().map_err(err)?;
    if let Some(pid) = session.as_ref().and_then(Session::pid) {
        unsafe {
            let _ = EnumWindows(Some(activate), LPARAM(pid as isize));
        }
    }
    Ok(())
}
