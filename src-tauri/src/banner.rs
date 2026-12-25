use crate::{modes, storage::*};
use tauri::{
    webview::PageLoadEvent, AppHandle, Manager, PhysicalPosition, WebviewUrl, WebviewWindowBuilder,
};
#[tauri::command]
pub async fn award_banner(app: AppHandle, title: String) -> Result<()> {
    if modes::get_system_mode(app.clone())?["mode"] != "Gaming" {
        return Ok(());
    }
    let main = app
        .get_webview_window("main")
        .ok_or("Ventana no disponible")?;
    let monitor = main
        .current_monitor()
        .map_err(err)?
        .or(main.primary_monitor().map_err(err)?)
        .ok_or("Sin pantalla")?;
    let x =
        monitor.position().x + monitor.size().width as i32 - (460. * monitor.scale_factor()) as i32;
    let y = monitor.position().y + (30. * monitor.scale_factor()) as i32;
    let text = serde_json::to_string(&title.chars().take(120).collect::<String>()).map_err(err)?;
    let name = format!("award-{}", crate::media::stamp());
    let banner = WebviewWindowBuilder::new(&app, name, WebviewUrl::App("award.html".into()))
        .inner_size(428., 112.)
        .decorations(false)
        .transparent(true)
        .shadow(false)
        .skip_taskbar(true)
        .focused(false)
        .focusable(false)
        .always_on_top(true)
        .visible(false)
        .on_page_load(move |window, payload| {
            if payload.event() == PageLoadEvent::Finished {
                let _ = window.eval(format!(
                    "document.querySelector('strong').textContent={text}"
                ));
                let _ = window.set_position(PhysicalPosition::new(x, y));
                let _ = window.set_ignore_cursor_events(true);
                let _ = window.show();
            }
        })
        .build()
        .map_err(err)?;
    std::thread::spawn(move || {
        std::thread::sleep(std::time::Duration::from_millis(3450));
        let _ = banner.destroy();
    });
    Ok(())
}
