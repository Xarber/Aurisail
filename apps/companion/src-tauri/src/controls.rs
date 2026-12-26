// SPDX-License-Identifier: AGPL-3.0-only
use crate::{
    hub::Bridge,
    panel::{self, Mode},
};
use aurisail_system_integration::{Action, Now, Result};
use tauri::{
    AppHandle, Manager, Wry,
    menu::{Menu, MenuItem, PredefinedMenuItem},
    plugin::TauriPlugin,
    tray::TrayIconBuilder,
};
use tauri_plugin_global_shortcut::{Code, GlobalShortcutExt, Modifiers, Shortcut, ShortcutState};
pub fn reveal(app: &AppHandle) {
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.show();
        let _ = window.unminimize();
        let _ = window.set_focus();
    }
}
fn keys() -> [(Shortcut, Action); 3] {
    [
        (Code::KeyJ, Action::Previous),
        (Code::KeyK, Action::Toggle),
        (Code::KeyL, Action::Next),
    ]
    .map(|(key, action)| {
        (
            Shortcut::new(
                Some(Modifiers::CONTROL | Modifiers::SHIFT | Modifiers::ALT),
                key,
            ),
            action,
        )
    })
}
pub fn shortcuts() -> TauriPlugin<Wry> {
    tauri_plugin_global_shortcut::Builder::new()
        .with_handler(|app, shortcut, event| {
            if event.state == ShortcutState::Pressed
                && let Some((_, action)) = keys().into_iter().find(|(s, _)| s == shortcut)
                && let Some(bridge) = app.try_state::<Bridge>()
            {
                let _ = bridge.shortcut(app, action);
            }
        })
        .build()
}
pub fn bind(app: &AppHandle, on: bool) -> Result<()> {
    let owner = app.global_shortcut();
    const FAILED: &str =
        "A global key is unavailable. Check for conflicts or a desktop restriction.";
    if !on {
        return owner.unregister_all().map_err(|_| FAILED);
    }
    for (key, _) in keys() {
        if owner.register(key).is_err() {
            let _ = owner.unregister_all();
            return Err(FAILED);
        }
    }
    Ok(())
}
pub struct Tray {
    previous: MenuItem<Wry>,
    toggle: MenuItem<Wry>,
    next: MenuItem<Wry>,
    panel: MenuItem<Wry>,
}
impl Tray {
    fn new(app: &AppHandle) -> tauri::Result<Self> {
        let item =
            |id: &str, title: &str, on: bool| MenuItem::with_id(app, id, title, on, None::<&str>);
        let show = item("open", "Open Aurisail", true)?;
        let panel = item("panel", "Show listening panel", false)?;
        let previous = item("previous", "Previous", false)?;
        let toggle = item("toggle", "Play", false)?;
        let next = item("next", "Next", false)?;
        let quit = item("exit", "Quit Aurisail", true)?;
        let menu = Menu::with_items(
            app,
            &[
                &show,
                &panel,
                &PredefinedMenuItem::separator(app)?,
                &previous,
                &toggle,
                &next,
                &PredefinedMenuItem::separator(app)?,
                &quit,
            ],
        )?;
        let icon = tauri::image::Image::from_bytes(include_bytes!("../icons/32x32.png"))?;
        TrayIconBuilder::with_id("controls")
            .icon(icon)
            .tooltip("Aurisail")
            .menu(&menu)
            .show_menu_on_left_click(true)
            .on_menu_event(|app, event| {
                let action = match event.id().as_ref() {
                    "open" => return reveal(app),
                    "exit" => return app.exit(0),
                    "panel" => {
                        let handle = app.clone();
                        tauri::async_runtime::spawn(async move {
                            if panel::present(&handle, Mode::Compact, None).is_err() {
                                reveal(&handle)
                            }
                        });
                        return;
                    }
                    "previous" => Action::Previous,
                    "toggle" => Action::Toggle,
                    "next" => Action::Next,
                    _ => return,
                };
                let _ = app.state::<Bridge>().send(app, None, action);
            })
            .build(app)?;
        Ok(Self {
            previous,
            toggle,
            next,
            panel,
        })
    }
    pub fn update(&self, s: Option<&Now>) {
        let _ = self.previous.set_enabled(s.is_some_and(|s| s.previous));
        let _ = self.toggle.set_enabled(s.is_some_and(|s| s.toggle));
        let _ = self.toggle.set_text(if s.is_some_and(|s| s.playing) {
            "Pause"
        } else {
            "Play"
        });
        let _ = self.next.set_enabled(s.is_some_and(|s| s.next));
        let _ = self.panel.set_enabled(s.is_some());
    }
}
pub fn install(app: &AppHandle) {
    // A shell without a tray can still use the main window and floating panel.
    if let Ok(tray) = Tray::new(app) {
        app.manage(tray);
    }
}
