use crate::{storage::*, support, system};
use serde_json::Value;
use std::{
    collections::VecDeque,
    io::{BufRead, BufReader},
    process::{Child, Stdio},
    sync::{Arc, Mutex},
    time::{Duration, Instant},
};
use tauri::{AppHandle, Manager, PhysicalPosition, WebviewUrl, WebviewWindowBuilder};

static HUD: std::sync::atomic::AtomicBool = std::sync::atomic::AtomicBool::new(true);
pub fn configure(state: &Value) {
    HUD.store(
        state["settings"]["hud"] != false,
        std::sync::atomic::Ordering::Relaxed,
    );
}
pub fn enabled() -> bool {
    HUD.load(std::sync::atomic::Ordering::Relaxed)
}

#[derive(Default)]
struct Samples {
    column: Option<usize>,
    values: VecDeque<(Instant, f64)>,
}
impl Samples {
    fn push(&mut self, line: &str) {
        if let Some(index) = line.split(',').position(|v| {
            matches!(
                v.trim().trim_matches('"'),
                "MsBetweenPresents" | "FrameTime" | "CPUFrameTime"
            )
        }) {
            self.column = Some(index);
            return;
        }
        let Some(ms) = self
            .column
            .and_then(|i| line.split(',').nth(i))
            .and_then(|v| v.trim().trim_matches('"').parse::<f64>().ok())
            .filter(|ms| ms.is_finite() && *ms > 0.0)
        else {
            return;
        };
        let now = Instant::now();
        self.values.push_back((now, ms));
        while self.values.len() > 5000
            || self
                .values
                .front()
                .is_some_and(|(t, _)| t.elapsed() > Duration::from_secs(5))
        {
            self.values.pop_front();
        }
    }
    fn current(&self) -> Option<Value> {
        if self.values.back()?.0.elapsed() > Duration::from_secs(3) {
            return None;
        }
        crate::metrics::summary(self.values.iter().map(|v| v.1).collect())
    }
}
pub struct Feed {
    pid: u32,
    child: Option<Child>,
    samples: Arc<Mutex<Samples>>,
}
impl Drop for Feed {
    fn drop(&mut self) {
        if let Some(c) = self.child.as_mut() {
            let _ = c.kill();
            let _ = c.wait();
        }
    }
}
impl Feed {
    fn new(app: &AppHandle, pid: u32) -> Self {
        let samples = Arc::new(Mutex::new(Samples::default()));
        let mut feed = Self {
            pid,
            child: None,
            samples: samples.clone(),
        };
        let Some(path) = support::tool("PresentMon.exe") else {
            return feed;
        };
        let mut child = match system::hidden(&path.to_string_lossy())
            .args([
                "--process_id",
                &pid.to_string(),
                "--output_stdout",
                "--no_console_stats",
                "--v1_metrics",
                "--terminate_on_proc_exit",
                "--session_name",
                &format!("Obsidian-{pid}"),
            ])
            .stdout(Stdio::piped())
            .stderr(Stdio::piped())
            .spawn()
        {
            Ok(child) => child,
            Err(e) => {
                support::log(app, "ERROR", "presentmon", &err(e));
                return feed;
            }
        };
        let stdout = child.stdout.take().unwrap();
        let stderr = child.stderr.take().unwrap();
        let handle = app.clone();
        std::thread::spawn(move || {
            for (i, l) in BufReader::new(stderr)
                .lines()
                .map_while(std::result::Result::ok)
                .enumerate()
            {
                if i < 10 {
                    support::log(&handle, "WARN", "presentmon", &l)
                }
            }
        });
        std::thread::spawn(move || {
            for line in BufReader::new(stdout)
                .lines()
                .map_while(std::result::Result::ok)
            {
                if let Ok(mut s) = samples.lock() {
                    s.push(&line)
                }
            }
        });
        feed.child = Some(child);
        feed
    }
}
pub fn sample(app: &AppHandle, pid: Option<u32>, feed: &mut Option<Feed>) -> Option<Value> {
    let pid = pid?;
    if feed.as_ref().map(|v| v.pid) != Some(pid) {
        *feed = Some(Feed::new(app, pid));
    }
    let f = feed.as_mut()?;
    if let Some(status) = f.child.as_mut()?.try_wait().ok()? {
        support::log(app, "WARN", "presentmon", &format!("Finalizó · {status}"));
        f.child = None;
        return None;
    }
    f.samples.lock().ok()?.current()
}
pub fn hide(app: &AppHandle) {
    if let Some(w) = app.get_webview_window("telemetry") {
        let _ = w.destroy();
    }
}
pub fn hud(app: &AppHandle, frame: &Value) {
    if frame.is_null() {
        hide(app);
        return;
    }
    let handle = app.get_webview_window("telemetry").or_else(|| {
        let main = app.get_webview_window("main")?;
        let m = main.current_monitor().ok()??;
        let w = WebviewWindowBuilder::new(app, "telemetry", WebviewUrl::App("hud.html".into()))
            .inner_size(364., 46.)
            .decorations(false)
            .shadow(false)
            .transparent(true)
            .focused(false)
            .focusable(false)
            .skip_taskbar(true)
            .always_on_top(true)
            .visible(false)
            .build()
            .ok()?;
        let _ = w.set_position(PhysicalPosition::new(
            m.position().x + 18,
            m.position().y + 18,
        ));
        let _ = w.set_ignore_cursor_events(true);
        let _ = w.show();
        Some(w)
    });
    if let Some(w) = handle {
        let text = format!(
            "{:.0} FPS   ·   {:.1} ms   ·   1% LOW {:.0}",
            frame["fps"].as_f64().unwrap_or_default(),
            frame["ms"].as_f64().unwrap_or_default(),
            frame["low"].as_f64().unwrap_or_default()
        );
        let _ = w.eval(format!("document.body.textContent='{text}'"));
    }
}
#[cfg(test)]
mod tests {
    #[test]
    fn parse_stream() {
        let mut s = super::Samples::default();
        for line in [
            "PresentMon",
            "Application,MsBetweenPresents",
            "a,10",
            "a,NA",
            "a,NaN",
            "a,-7",
            "a,20",
        ] {
            s.push(line)
        }
        assert_eq!(s.current().unwrap()["low"], 50.0);
        assert_eq!(s.current().unwrap()["ms"], 15.0);
    }
}
