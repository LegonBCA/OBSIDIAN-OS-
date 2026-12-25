use crate::storage::*;
use serde_json::Value;
use std::{
    net::{IpAddr, UdpSocket},
    sync::{Arc, Mutex},
    time::Duration,
};
use tauri::{AppHandle, Emitter, State};
pub type Lan = Mutex<Option<Arc<UdpSocket>>>;
const PORT: u16 = 43916;
#[tauri::command]
pub fn lan_connect(app: AppHandle, state: State<Lan>, enabled: bool) -> Result<()> {
    let mut lock = state.lock().map_err(err)?;
    if !enabled {
        *lock = None;
        return Ok(());
    }
    if lock.is_some() {
        return Ok(());
    }
    let socket = Arc::new(UdpSocket::bind(("0.0.0.0", PORT)).map_err(err)?);
    socket.set_broadcast(true).map_err(err)?;
    socket
        .set_read_timeout(Some(Duration::from_millis(300)))
        .map_err(err)?;
    *lock = Some(socket.clone());
    std::thread::spawn(move || {
        let mut buf = [0u8; 16384];
        while Arc::strong_count(&socket) > 1 {
            let Ok((len, from)) = socket.recv_from(&mut buf) else {
                continue;
            };
            let IpAddr::V4(ip) = from.ip() else { continue };
            if !ip.is_private() && !ip.is_loopback() && !ip.is_link_local() {
                continue;
            }
            let Ok(mut packet) = serde_json::from_slice::<Value>(&buf[..len]) else {
                continue;
            };
            if !packet.is_object() || packet["app"] != "obsidian-lan-v1" {
                continue;
            }
            packet["ip"] = Value::String(ip.to_string());
            let _ = app.emit("lan-packet", packet);
        }
    });
    Ok(())
}
#[tauri::command]
pub fn lan_send(state: State<Lan>, packet: Value) -> Result<()> {
    let bytes = serde_json::to_vec(&packet).map_err(err)?;
    if bytes.len() > 16000 {
        return Err("Mensaje demasiado largo".into());
    }
    let lock = state.lock().map_err(err)?;
    lock.as_ref()
        .ok_or("Activa la sala LAN")?
        .send_to(&bytes, ("255.255.255.255", PORT))
        .map_err(err)?;
    Ok(())
}
