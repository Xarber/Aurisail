// SPDX-License-Identifier: AGPL-3.0-only
#![cfg_attr(
    all(not(debug_assertions), target_os = "windows"),
    windows_subsystem = "windows"
)]
#![forbid(unsafe_code)]
mod boundary;
mod controls;
mod exports;
mod hub;
mod panel;
use aurisail_daemon::{Desk, Reply, Request};
use aurisail_system_integration::{Action, Result};
use hub::{Bridge, Change, Response};
use tauri::{Manager, RunEvent, WebviewWindow, WindowEvent, webview::PageLoadEvent};
use tauri_plugin_dialog::{DialogExt, MessageDialogButtons, MessageDialogKind};
use tauri_plugin_opener::OpenerExt;

#[tauri::command]
async fn desktop_audio(window: WebviewWindow, request: Request) -> Result<Reply> {
    boundary::guard(&window, "main")?;
    tauri::async_runtime::spawn_blocking(move || {
        boundary::guard(&window, "main")?;
        window.state::<Desk>().dispatch(request, |consent| {
            if boundary::foreground(&window).is_err() {
                return false;
            }
            let approved = window
                .dialog()
                .message(consent.disclosure())
                .title("Allow local audio effects?")
                .parent(&window)
                .kind(MessageDialogKind::Warning)
                .buttons(MessageDialogButtons::OkCancelCustom(
                    "Allow once".into(),
                    "Cancel".into(),
                ))
                .blocking_show();
            approved && boundary::guard(&window, "main").is_ok()
        })
    })
    .await
    .map_err(|_| "Audio controller unavailable.")?
}

#[tauri::command]
async fn system_change(window: WebviewWindow, request: Change) -> Result<Response> {
    boundary::guard(&window, "main")?;
    match request {
        Change::Displays => panel::displays(&window).map(Response::Displays),
        Change::Panel { mode, display } => {
            boundary::foreground(&window)?;
            panel::present(window.app_handle(), mode, display)?;
            Ok(Response::Done)
        }
        request => hub::change(window, request).await,
    }
}
#[tauri::command]
async fn panel_close(window: WebviewWindow) -> Result<()> {
    boundary::guard(&window, "panel")?;
    window.close().map_err(|_| "Could not close the panel.")
}
#[tauri::command]
async fn panel_snapshot(window: WebviewWindow, known: u32) -> Result<panel::Snapshot> {
    boundary::guard(&window, "panel")?;
    window.state::<Bridge>().snapshot(known)
}
#[tauri::command]
async fn panel_transport(window: WebviewWindow, epoch: u32, action: Action) -> Result<()> {
    boundary::guard(&window, "panel")?;
    window
        .state::<Bridge>()
        .send(window.app_handle(), Some(epoch), action)
}
#[tauri::command]
async fn open_link(window: WebviewWindow, link: String) -> Result<()> {
    boundary::foreground(&window)?;
    let checked = boundary::link(&link)?;
    window
        .opener()
        .open_url(checked.as_str(), None::<&str>)
        .map_err(|_| "The system browser is unavailable.")
}
fn main() {
    #[cfg(target_os = "macos")]
    if std::env::args_os()
        .nth(1)
        .is_some_and(|s| s == "--transport")
    {
        let args = std::env::args_os()
            .skip(1)
            .take(3)
            .map(|s| s.to_string_lossy().into_owned())
            .collect::<Vec<_>>();
        if let Err(e) = aurisail_system_integration::shortcuts::send(&args) {
            eprintln!("{e}");
            std::process::exit(2)
        }
        return;
    }
    let app = tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(
            tauri_plugin_opener::Builder::new()
                .open_js_links_on_click(false)
                .build(),
        )
        .plugin(controls::shortcuts())
        .invoke_handler(tauri::generate_handler![
            exports::export_file,
            desktop_audio,
            system_change,
            panel_snapshot,
            panel_close,
            panel_transport,
            open_link
        ])
        .setup(|app| {
            let handle = app.handle();
            let desk = Desk::spawn(handle.path().app_local_data_dir().ok())
                .map_err(std::io::Error::other)?;
            handle.manage(desk);
            handle.manage(Bridge::default());
            let main = boundary::window(handle, "main", "desktop.html")
                .title("Aurisail")
                .inner_size(1230., 808.)
                .min_inner_size(370., 390.)
                .center()
                .on_page_load(|view, load| {
                    if load.event() == PageLoadEvent::Started {
                        hub::release(view.app_handle());
                    }
                })
                .build()?;
            controls::install(handle);
            hub::watch(handle.clone());
            main.on_window_event({
                let app = handle.clone();
                move |e| match e {
                    WindowEvent::Focused(false) => hub::suspend_sensor(&app),
                    WindowEvent::Destroyed => {
                        hub::release(&app);
                        app.exit(0);
                    }
                    _ => {}
                }
            });
            Ok(())
        })
        .build(tauri::generate_context!())
        .expect("Aurisail could not initialize its desktop window");
    app.run(|app, event| match event {
        RunEvent::Exit => hub::release(app),
        #[cfg(target_os = "macos")]
        RunEvent::Reopen { .. } => controls::reveal(app),
        _ => {}
    });
}
