use crate::{storage::*, system::hidden};
use serde_json::{json, Value};
use std::{
    fs,
    io::Write,
    path::{Path, PathBuf},
    process::{Child, Stdio},
    sync::Mutex,
    time::{SystemTime, UNIX_EPOCH},
};
use tauri::{AppHandle, Manager, State};
use tauri_plugin_dialog::DialogExt;
pub fn stamp() -> u128 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_millis()
}
fn folder(app: &AppHandle) -> Result<PathBuf> {
    let config = read(app, "captures.json")?;
    let path = if let Some(s) = config.as_str() {
        PathBuf::from(s)
    } else {
        app.path()
            .video_dir()
            .map_err(err)?
            .join("ObsidianCaptures")
    };
    fs::create_dir_all(&path).map_err(err)?;
    Ok(path)
}
pub struct Recording {
    child: Child,
    audio: Option<crate::soundtrack::Pump>,
    target: PathBuf,
    segments: Option<PathBuf>,
    duration: u32,
    limit: u64,
}
pub type Recorder = Mutex<Option<Recording>>;
#[tauri::command]
pub async fn choose_folder(app: AppHandle, state: State<'_, Recorder>) -> Result<()> {
    if state.lock().map_err(err)?.is_some() {
        return Err("Detén la grabación primero".into());
    }
    if let Some(dir) = app.dialog().file().blocking_pick_folder() {
        let path = dir.into_path().map_err(err)?.join("ObsidianCaptures");
        fs::create_dir_all(&path).map_err(err)?;
        write(&app, "captures.json", &json!(path))?;
    }
    Ok(())
}
fn files(dir: &Path) -> Vec<PathBuf> {
    fs::read_dir(dir)
        .into_iter()
        .flatten()
        .flatten()
        .map(|f| f.path())
        .filter(|p| {
            p.is_file()
                && p.file_name()
                    .unwrap_or_default()
                    .to_string_lossy()
                    .starts_with("OB-")
                && p.extension()
                    .is_some_and(|x| x == "png" || x == "mp4" || x == "ts")
        })
        .collect()
}
fn size(dir: &Path) -> u64 {
    files(dir)
        .iter()
        .filter_map(|p| p.metadata().ok())
        .map(|m| m.len())
        .sum()
}
fn ffmpeg() -> Result<std::process::Command> {
    let path = crate::support::tool("ffmpeg.exe").ok_or(NEED)?;
    Ok(hidden(&path.to_string_lossy()))
}
fn encoder() -> Result<std::process::Command> {
    let mut cmd = ffmpeg()?;
    cmd.args([
        "-hide_banner",
        "-loglevel",
        "error",
        "-f",
        "gdigrab",
        "-framerate",
        "30",
        "-i",
        "desktop",
    ]);
    Ok(cmd)
}
const NEED: &str = "Añade ffmpeg.exe a resources/bin o al PATH de Windows";
#[tauri::command]
pub async fn capture_screenshot(app: AppHandle, limit: u64) -> Result<()> {
    let dir = folder(&app)?;
    if size(&dir) >= limit {
        return Err("Límite de la galería alcanzado".into());
    }
    let file = dir.join(format!("OB-{}.png", stamp()));
    let status = encoder()?
        .args(["-frames:v", "1", "-update", "1"])
        .arg(&file)
        .status()
        .map_err(|_| NEED)?;
    if !status.success() {
        return Err("FFmpeg no pudo capturar la pantalla".into());
    }
    if size(&dir) > limit {
        fs::remove_file(file).map_err(err)?;
        return Err("Espacio insuficiente en la galería".into());
    }
    Ok(())
}
fn finish(mut rec: Recording) -> Result<()> {
    drop(rec.audio.take());
    if let Some(mut input) = rec.child.stdin.take() {
        let _ = input.write_all(b"q\n");
    }
    let deadline = std::time::Instant::now() + std::time::Duration::from_secs(12);
    let status = loop {
        if let Some(status) = rec.child.try_wait().map_err(err)? {
            break status;
        }
        if std::time::Instant::now() > deadline {
            let _ = rec.child.kill();
            let _ = rec.child.wait();
            return Err("FFmpeg no respondió al finalizar".into());
        }
        std::thread::sleep(std::time::Duration::from_millis(50));
    };
    if !status.success() {
        return Err("FFmpeg no pudo grabar el escritorio con libx264".into());
    }
    if let Some(dir) = rec.segments {
        let rows = fs::read_to_string(dir.join("sequence.csv")).map_err(err)?;
        let (parts, offset) = sequence(&dir, &rows, rec.duration)?;
        let names = parts
            .iter()
            .map(|p| format!("file '{}'\n", p.file_name().unwrap().to_string_lossy()))
            .collect::<String>();
        fs::write(dir.join("clips.txt"), names).map_err(err)?;
        let result = ffmpeg()?
            .current_dir(&dir)
            .args([
                "-loglevel",
                "error",
                "-f",
                "concat",
                "-i",
                "clips.txt",
                "-ss",
                &offset.to_string(),
                "-t",
                &rec.duration.to_string(),
                "-c:v",
                "libx264",
                "-preset",
                "ultrafast",
                "-crf",
                "19",
                "-c:a",
                "aac",
            ])
            .arg(&rec.target)
            .status()
            .map_err(err)?;
        if !result.success() {
            return Err("No se pudo unir el búfer de vídeo".into());
        }
        let _ = fs::remove_file(dir.join("sequence.csv"));
        for file in parts {
            let _ = fs::remove_file(file);
        }
        let _ = fs::remove_file(dir.join("clips.txt"));
        let _ = fs::remove_dir(dir);
    }
    if size(rec.target.parent().unwrap()) > rec.limit {
        fs::remove_file(rec.target).map_err(err)?;
        return Err("El clip excede el espacio configurado".into());
    }
    Ok(())
}
fn sequence(dir: &Path, rows: &str, duration: u32) -> Result<(Vec<PathBuf>, f64)> {
    let mut parts = vec![];
    let mut length = 0.0;
    for row in rows.lines() {
        let mut values = row.rsplitn(3, ',');
        let mut number = || {
            values
                .next()
                .and_then(|n| n.parse::<f64>().ok())
                .ok_or("Duración inválida")
        };
        let end = number()?;
        let start = number()?;
        let file = Path::new(values.next().ok_or("Segmento inválido")?.trim_matches('"'))
            .file_name()
            .ok_or("Ruta inválida")?;
        let name = file.to_string_lossy();
        if !name.starts_with("OB-") || !name.ends_with(".ts") || !dir.join(file).is_file() {
            return Err("Falta un segmento del replay".into());
        }
        parts.push(dir.join(file));
        length += end - start;
    }
    if parts.is_empty() {
        return Err("Búfer vacío".into());
    }
    Ok((parts, (length - duration as f64).max(0.)))
}
#[tauri::command]
pub async fn start_stop_recording(
    app: AppHandle,
    state: State<'_, Recorder>,
    start: bool,
    desktop: Option<bool>,
    microphone: Option<bool>,
    duration: u32,
    limit: u64,
) -> Result<()> {
    let mut guard = state.lock().map_err(err)?;
    if !start {
        if let Some(rec) = guard.take() {
            return finish(rec);
        }
        return Err("No hay grabación activa".into());
    }
    if guard.is_some() {
        return Err("Grabación ya iniciada".into());
    }
    let dir = folder(&app)?;
    let free = limit.saturating_sub(size(&dir));
    if free < 20_000_000 {
        return Err("Libera espacio en la galería".into());
    }
    let target = dir.join(format!("OB-{}.mp4", stamp()));
    let mut cmd = encoder()?;
    let (desktop, mic) = (desktop.unwrap_or(false), microphone.unwrap_or(false));
    let segments = configure(&mut cmd, &dir, &target, free, duration, desktop || mic)?;
    let mut child = cmd
        .stdin(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn()
        .map_err(|_| NEED)?;
    if let Some(errors) = child.stderr.take() {
        let handle = app.clone();
        std::thread::spawn(move || {
            use std::io::{BufRead, BufReader};
            for (i, line) in BufReader::new(errors)
                .lines()
                .map_while(std::result::Result::ok)
                .enumerate()
            {
                if i < 8 {
                    crate::support::log(&handle, "ERROR", "ffmpeg", &line)
                }
            }
        });
    }
    let audio = if desktop || mic {
        match crate::soundtrack::stream(
            app.clone(),
            child.stdin.take().ok_or("Sin entrada de audio")?,
            desktop,
            mic,
        ) {
            Ok(pump) => Some(pump),
            Err(e) => {
                let _ = child.kill();
                let _ = child.wait();
                return Err(e);
            }
        }
    } else {
        None
    };
    std::thread::sleep(std::time::Duration::from_millis(300));
    if child.try_wait().map_err(err)?.is_some() {
        return Err("FFmpeg no pudo empezar. Revisa Diagnóstico".into());
    }
    crate::support::log(
        &app,
        "INFO",
        "capture",
        &format!("buffer={duration} audio={desktop} mic={mic}"),
    );
    *guard = Some(Recording {
        audio,
        child,
        target,
        segments,
        duration,
        limit,
    });
    Ok(())
}
pub fn stop(app: &AppHandle) {
    let state = app.state::<Recorder>();
    let mut guard = state.lock().unwrap_or_else(|e| e.into_inner());
    if let Some(rec) = guard.take() {
        let result = finish(rec);
        if let Err(ref e) = result {
            crate::support::log(app, "ERROR", "capture", e)
        }
        let _ = tauri::Emitter::emit(app, "capture-finished", result);
    }
}
#[tauri::command]
pub async fn list_local_captures(app: AppHandle, state: State<'_, Recorder>) -> Result<Value> {
    let dir = folder(&app)?;
    let mut guard = state.lock().map_err(err)?;
    let mut ended = false;
    if let Some(rec) = guard.as_mut() {
        if rec.child.try_wait().map_err(err)?.is_some()
            || rec
                .segments
                .as_ref()
                .is_some_and(|tmp| size(tmp) + size(&dir) >= rec.limit)
        {
            let rec = guard.take().unwrap();
            finish(rec)?;
            ended = true
        }
    }
    let mut items = vec![];
    for file in files(&dir) {
        if guard.as_ref().is_some_and(|r| r.target == file) {
            continue;
        }
        app.asset_protocol_scope().allow_file(&file).map_err(err)?;
        items.push(json!({"path":file,"name":file.file_name().unwrap().to_string_lossy(),"bytes":file.metadata().map_err(err)?.len()}))
    }
    items.sort_by_key(|v| std::cmp::Reverse(v["name"].as_str().unwrap_or_default().to_string()));
    let available = ffmpeg().is_ok_and(|mut cmd| {
        cmd.arg("-version")
            .output()
            .is_ok_and(|o| o.status.success())
    });
    Ok(
        json!({"items":items,"folder":dir,"recording":guard.is_some(),"ffmpeg":available,"ended":ended}),
    )
}
#[tauri::command]
pub async fn delete_capture(
    app: AppHandle,
    state: State<'_, Recorder>,
    name: String,
) -> Result<()> {
    let dir = folder(&app)?;
    let file = files(&dir)
        .into_iter()
        .find(|p| p.file_name().unwrap() == name.as_str())
        .ok_or("Archivo fuera de la galería")?;
    let guard = state.lock().map_err(err)?;
    if guard.as_ref().is_some_and(|r| r.target == file) {
        return Err("Grabación en curso".into());
    }
    fs::remove_file(file).map_err(err)
}

fn configure(
    cmd: &mut std::process::Command,
    dir: &Path,
    target: &Path,
    free: u64,
    duration: u32,
    audio: bool,
) -> Result<Option<PathBuf>> {
    if audio {
        cmd.args([
            "-f",
            "s16le",
            "-ar",
            "48000",
            "-ac",
            "2",
            "-i",
            "pipe:0",
            "-map",
            "0:v",
            "-map",
            "1:a",
            "-c:a",
            "aac",
            "-b:a",
            "192k",
            "-shortest",
        ]);
    }
    cmd.args([
        "-vf",
        "pad=ceil(iw/2)*2:ceil(ih/2)*2",
        "-c:v",
        "libx264",
        "-pix_fmt",
        "yuv420p",
        "-preset",
        "ultrafast",
        "-b:v",
        "6000k",
        "-sc_threshold",
        "0",
        "-g",
        "30",
    ]);
    let segments = if matches!(duration, 30 | 120) {
        let temp = dir.join(format!("buffer-{}", stamp()));
        fs::create_dir_all(&temp).map_err(err)?;
        cmd.args([
            "-f",
            "segment",
            "-segment_time",
            "1",
            "-segment_wrap",
            &(duration + 1).to_string(),
            "-segment_list_size",
            &(duration + 1).to_string(),
            "-segment_list_type",
            "csv",
            "-segment_list",
        ])
        .arg(temp.join("sequence.csv"))
        .args(["-reset_timestamps", "1"])
        .arg(temp.join("OB-%03d.ts"));
        Some(temp)
    } else {
        cmd.args(["-fs", &(free - 2_000_000).to_string()])
            .arg(target);
        None
    };
    Ok(segments)
}

#[cfg(test)]
mod tests;
