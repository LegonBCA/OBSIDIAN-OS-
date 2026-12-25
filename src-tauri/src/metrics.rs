use crate::system::hidden;
use serde_json::{json, Value};
use std::{
    sync::Mutex,
    time::{Duration, Instant},
};
use windows::Win32::Graphics::Dxgi::*;
fn dxgi() -> Vec<Value> {
    let mut cards = vec![];
    unsafe {
        let Ok(factory) = CreateDXGIFactory1::<IDXGIFactory1>() else {
            return cards;
        };
        for index in 0..16 {
            let Ok(adapter) = factory.EnumAdapters1(index) else {
                break;
            };
            let Ok(info) = adapter.GetDesc1() else {
                continue;
            };
            if info.Flags & DXGI_ADAPTER_FLAG_SOFTWARE.0 as u32 != 0 {
                continue;
            }
            let name = String::from_utf16_lossy(&info.Description)
                .trim_end_matches('\0')
                .to_string();
            cards.push(json!({"name":name,"vram":info.DedicatedVideoMemory,"source":"DXGI"}))
        }
    }
    cards
}
pub fn gpu() -> Vec<Value> {
    static LAST: Mutex<Option<(Instant, Vec<Value>)>> = Mutex::new(None);
    let Ok(mut cache) = LAST.lock() else {
        return vec![];
    };
    if let Some((when, list)) = &*cache {
        if when.elapsed() < Duration::from_secs(5) {
            return list.clone();
        }
    }
    let mut cards = dxgi();
    if let Ok(output) = hidden("nvidia-smi.exe")
        .args([
            "--query-gpu=name,memory.total,memory.used,temperature.gpu,utilization.gpu",
            "--format=csv,noheader,nounits",
        ])
        .output()
    {
        for line in String::from_utf8_lossy(&output.stdout).lines() {
            let parts = line.split(',').map(str::trim).collect::<Vec<_>>();
            if parts.len() != 5 || !output.status.success() {
                continue;
            }
            let number = |n: usize| parts[n].parse::<f64>().ok().filter(|v| v.is_finite());
            let item = json!({"name":parts[0],"vram":number(1).map(|n|n*1048576.),"used":number(2).map(|n|n*1048576.),"temperature":number(3),"load":number(4),"source":"NVIDIA"});
            if let Some(card) = cards.iter_mut().find(|c| c["name"] == parts[0]) {
                *card = item
            } else {
                cards.push(item)
            }
        }
    }
    cards.sort_by_key(|c| c["temperature"].is_null());
    *cache = Some((Instant::now(), cards.clone()));
    cards
}
#[tauri::command]
pub async fn presentmon_status() -> bool {
    let Some(path) = crate::support::tool("PresentMon.exe") else {
        return false;
    };
    hidden(&path.to_string_lossy())
        .arg("--help")
        .output()
        .is_ok_and(|v| {
            v.status.success()
                || String::from_utf8_lossy(&v.stdout).contains("process_id")
                || String::from_utf8_lossy(&v.stderr).contains("process_id")
        })
}
#[cfg(test)]
pub fn analyze(csv: &str) -> Option<Value> {
    let mut rows = csv.lines();
    let column =
        rows.find_map(|row| row.split(',').position(|v| v.trim() == "MsBetweenPresents"))?;
    let frames: Vec<f64> = rows
        .filter_map(|row| row.split(',').nth(column)?.trim().parse().ok())
        .filter(|v: &f64| v.is_finite() && *v > 0.)
        .collect();
    summary(frames)
}
pub fn summary(mut frames: Vec<f64>) -> Option<Value> {
    if frames.is_empty() {
        return None;
    }
    frames.sort_by(|a, b| b.total_cmp(a));
    let mean = |samples: &[f64]| samples.iter().sum::<f64>() / samples.len() as f64;
    let average = mean(&frames);
    let worst = &frames[..frames.len().div_ceil(100)];
    Some(json!({"fps":(1000./average).round(),"ms":average,"low":(1000./mean(worst)).round()}))
}
#[cfg(test)]
mod tests {
    #[test]
    fn slowest_one_percent() {
        let csv =
            "Application,MsBetweenPresents\n".to_string() + &"game,10\n".repeat(99) + "game,40\n";
        let result = super::analyze(&csv).unwrap();
        assert_eq!(result["low"].as_f64(), Some(25.0));
        assert_eq!(result["fps"].as_f64(), Some(97.0));
        assert!(super::analyze("no samples").is_none());
    }
}
