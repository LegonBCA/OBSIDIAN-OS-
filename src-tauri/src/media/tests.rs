use super::*;
// Optional integration test. Inputs are generated entirely in memory and never access a display or a microphone.
#[test]
#[ignore = "requires FFmpeg and ffprobe in PATH"]
fn synthetic_recordings() {
    for duration in [30, 0] {
        let dir = std::env::temp_dir().join(format!(
            "obsidian-synthetic-{}-{}",
            std::process::id(),
            stamp()
        ));
        fs::create_dir(&dir).unwrap();
        let target = dir.join("OB-synthetic.mp4");
        let limit = 300_000_000;
        let mut cmd = ffmpeg().unwrap();
        cmd.args([
            "-hide_banner",
            "-loglevel",
            "error",
            "-f",
            "lavfi",
            "-i",
            "testsrc2=size=160x96:rate=30",
        ]);
        let segments = configure(&mut cmd, &dir, &target, limit, duration, true).unwrap();
        let mut child = cmd.stdin(Stdio::piped()).spawn().unwrap();
        let mut pipe = child.stdin.take().unwrap();
        let seconds = if duration == 30 { 37 } else { 3 };
        let wave: Vec<_> = (0..48000)
            .flat_map(|n| {
                let a = ((n as f32 * 0.04).sin() * 10000.0) as i16;
                [a.to_le_bytes(), a.to_le_bytes()].concat()
            })
            .collect();
        for _ in 0..seconds {
            pipe.write_all(&wave).unwrap()
        }
        drop(pipe);
        finish(Recording {
            child,
            target: target.clone(),
            segments,
            duration,
            limit,
            audio: None,
        })
        .unwrap();
        let probe = hidden("ffprobe.exe")
            .args([
                "-v",
                "error",
                "-show_entries",
                "format=duration:stream=codec_name",
                "-of",
                "json",
            ])
            .arg(&target)
            .output()
            .unwrap();
        let report: Value = serde_json::from_slice(&probe.stdout).unwrap();
        println!("Sample · {report}");
        let seconds = report["format"]["duration"]
            .as_str()
            .unwrap()
            .parse::<f64>()
            .unwrap();
        assert!((seconds - if duration == 30 { 30.0 } else { 3.0 }).abs() < 0.25);
        assert_eq!(report["streams"][0]["codec_name"], "h264");
        assert_eq!(report["streams"][1]["codec_name"], "aac");
        fs::remove_file(&target).unwrap();
        fs::remove_dir(dir).unwrap();
    }
}
