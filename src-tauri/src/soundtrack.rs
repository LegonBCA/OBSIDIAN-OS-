use crate::storage::*;
use std::{
    collections::VecDeque,
    io::Write,
    process::ChildStdin,
    sync::{
        atomic::{AtomicBool, Ordering},
        mpsc, Arc,
    },
    time::{Duration, Instant},
};
use windows::Win32::{Media::Audio::*, System::Com::*};

struct Source {
    client: IAudioClient,
    capture: IAudioCaptureClient,
    queue: VecDeque<i16>,
}
impl Drop for Source {
    fn drop(&mut self) {
        unsafe {
            let _ = self.client.Stop();
        }
    }
}
impl Source {
    unsafe fn open(loopback: bool) -> windows::core::Result<Self> {
        let dev: IMMDeviceEnumerator = CoCreateInstance(&MMDeviceEnumerator, None, CLSCTX_ALL)?;
        let endpoint =
            dev.GetDefaultAudioEndpoint(if loopback { eRender } else { eCapture }, eConsole)?;
        let client: IAudioClient = endpoint.Activate(CLSCTX_ALL, None)?;
        let format = WAVEFORMATEX {
            wFormatTag: 1,
            nChannels: 2,
            nSamplesPerSec: 48000,
            nAvgBytesPerSec: 192000,
            nBlockAlign: 4,
            wBitsPerSample: 16,
            cbSize: 0,
        };
        let flags = AUDCLNT_STREAMFLAGS_AUTOCONVERTPCM
            | AUDCLNT_STREAMFLAGS_SRC_DEFAULT_QUALITY
            | if loopback {
                AUDCLNT_STREAMFLAGS_LOOPBACK
            } else {
                0
            };
        client.Initialize(AUDCLNT_SHAREMODE_SHARED, flags, 2_000_000, 0, &format, None)?;
        let capture = client.GetService::<IAudioCaptureClient>()?;
        client.Start()?;
        Ok(Self {
            client,
            capture,
            queue: VecDeque::new(),
        })
    }
    unsafe fn pull(&mut self) -> windows::core::Result<()> {
        while self.capture.GetNextPacketSize()? > 0 {
            let (mut raw, mut count, mut flags) = (std::ptr::null_mut(), 0, 0);
            self.capture
                .GetBuffer(&mut raw, &mut count, &mut flags, None, None)?;
            let n = count as usize * 2;
            if flags & AUDCLNT_BUFFERFLAGS_SILENT.0 as u32 != 0 || raw.is_null() {
                self.queue.resize(self.queue.len() + n, 0);
            } else {
                self.queue
                    .extend(std::slice::from_raw_parts(raw as *const i16, n));
            }
            self.capture.ReleaseBuffer(count)?;
            if self.queue.len() > 19_200 {
                self.queue.drain(..self.queue.len() - 19_200);
            }
        }
        Ok(())
    }
}
fn mix(samples: impl Iterator<Item = i16>) -> [u8; 2] {
    let sum: i32 = samples.map(i32::from).sum();
    (sum.clamp(-32768, 32767) as i16).to_le_bytes()
}
pub struct Pump(Arc<AtomicBool>);
impl Drop for Pump {
    fn drop(&mut self) {
        self.0.store(false, Ordering::Release)
    }
}
pub fn stream(
    app: tauri::AppHandle,
    mut pipe: ChildStdin,
    desktop: bool,
    microphone: bool,
) -> Result<Pump> {
    let (tx, rx) = mpsc::sync_channel(1);
    let flag = Arc::new(AtomicBool::new(true));
    let pump = Pump(flag.clone());
    std::thread::spawn(move || unsafe {
        let result = (|| -> Result<()> {
            CoInitializeEx(None, COINIT_MULTITHREADED)
                .ok()
                .map_err(err)?;
            struct Com;
            impl Drop for Com {
                fn drop(&mut self) {
                    unsafe { CoUninitialize() }
                }
            }
            let _com = Com;
            let mut inputs = vec![];
            if desktop {
                inputs.push(
                    Source::open(true)
                        .map_err(|e| format!("Salida de Windows no disponible · {e}"))?,
                )
            }
            if microphone {
                inputs.push(
                    Source::open(false).map_err(|e| format!("Micrófono no disponible · {e}"))?,
                )
            }
            let _ = tx.send(Ok(()));
            let mut next = Instant::now() + Duration::from_millis(30);
            let mut packet = [0u8; 1920];
            while flag.load(Ordering::Acquire) {
                std::thread::sleep(next.saturating_duration_since(Instant::now()));
                next += Duration::from_millis(10);
                for input in &mut inputs {
                    input.pull().map_err(err)?;
                }
                for sample in packet.chunks_exact_mut(2) {
                    sample.copy_from_slice(&mix(inputs
                        .iter_mut()
                        .map(|s| s.queue.pop_front().unwrap_or_default())))
                }
                if pipe.write_all(&packet).is_err() {
                    break;
                }
            }
            Ok(())
        })();
        if let Err(e) = result {
            crate::support::log(&app, "ERROR", "audio", &e);
            let _ = tx.try_send(Err(e));
        }
    });
    rx.recv_timeout(Duration::from_secs(5)).map_err(err)??;
    Ok(pump)
}
#[cfg(test)]
mod tests {
    #[test]
    fn levels() {
        assert_eq!(super::mix([1000, -400].into_iter()), 600i16.to_le_bytes());
        assert_eq!(
            super::mix([32000, 32000].into_iter()),
            32767i16.to_le_bytes()
        )
    }
}
