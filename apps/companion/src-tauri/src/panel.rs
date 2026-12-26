// SPDX-License-Identifier: AGPL-3.0-only
use crate::{boundary, hub::Bridge};
use aurisail_system_integration::{Now, Result, safe_text};
use base64::{Engine as _, prelude::BASE64_STANDARD};
use serde::{Deserialize, Serialize};
use std::sync::atomic::{AtomicBool, Ordering};
use tauri::{AppHandle, Manager, Monitor, WebviewWindow};
const UNAVAILABLE: &str = "Could not open this display. Refresh the list and try again.";
#[derive(Default, Debug, Deserialize, Serialize, Clone, Copy, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub enum Mode {
    #[default]
    Compact,
    Lyrics,
    Stage,
    Close,
}
#[derive(Clone, Debug, Deserialize, Serialize)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
pub struct DisplayText {
    pub line: Option<String>,
    pub ahead: Option<String>,
    pub up: Vec<String>,
    pub accent: String,
    pub light: bool,
    pub reduced: bool,
}
impl DisplayText {
    pub fn valid(&self) -> bool {
        self.accent.len() == 7
            && self.accent.starts_with('#')
            && self.accent[1..].bytes().all(|c| c.is_ascii_hexdigit())
            && self.up.len() <= 4
            && self.up.iter().all(|s| safe_text(s, 240))
            && self
                .line
                .iter()
                .chain(self.ahead.iter())
                .all(|s| safe_text(s, 800))
    }
}
/// Main view draws locally selected artwork onto an opaque 128px canvas.
pub fn photo(data: &str) -> bool {
    if data.len() > 131072 {
        return false;
    }
    let Some(encoded) = data.strip_prefix("data:image/png;base64,") else {
        return false;
    };
    let Ok(bytes) = BASE64_STANDARD.decode(encoded) else {
        return false;
    };
    bytes.starts_with(b"\x89PNG\r\n\x1a\n\0\0\0\rIHDR\0\0\0\x80\0\0\0\x80\x08")
        && bytes.ends_with(b"\0\0\0\0IEND\xae\x42\x60\x82")
}
#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Snapshot {
    pub mode: Mode,
    pub now: Option<Now>,
    pub text: Option<DisplayText>,
    pub image_id: u32,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub image: Option<String>,
}
#[derive(Debug, Serialize)]
pub struct Display {
    id: String,
    width: u32,
    height: u32,
    current: bool,
}
fn identity(m: &Monitor) -> String {
    let pos = m.position();
    let size = m.size();
    format!("{}x{}@{},{}", size.width, size.height, pos.x, pos.y)
}
pub fn displays(view: &WebviewWindow) -> Result<Vec<Display>> {
    let own = view.current_monitor().ok().flatten().map(|m| identity(&m));
    Ok(view
        .available_monitors()
        .map_err(|_| UNAVAILABLE)?
        .iter()
        .map(|m| {
            let id = identity(m);
            Display {
                current: own.as_ref() == Some(&id),
                id,
                width: m.size().width,
                height: m.size().height,
            }
        })
        .collect())
}
static OPENING: AtomicBool = AtomicBool::new(false);
pub fn present(app: &AppHandle, mode: Mode, display: Option<String>) -> Result<()> {
    if OPENING.swap(true, Ordering::AcqRel) {
        return Err("Display change in progress.");
    }
    let result = present_inner(app, mode, display);
    OPENING.store(false, Ordering::Release);
    result
}
fn present_inner(app: &AppHandle, mode: Mode, display: Option<String>) -> Result<()> {
    let current = app.get_webview_window("panel");
    if mode == Mode::Close {
        if let Some(window) = current {
            window.close().map_err(|_| UNAVAILABLE)?
        }
        return Ok(());
    }
    let display = if mode == Mode::Stage {
        let id = display.ok_or(UNAVAILABLE)?;
        Some(
            app.available_monitors()
                .map_err(|_| UNAVAILABLE)?
                .into_iter()
                .find(|m| identity(m) == id)
                .ok_or(UNAVAILABLE)?,
        )
    } else {
        None
    };
    let window = match current {
        Some(panel) => panel,
        None => boundary::window(app, "panel", "panel.html")
            .title("Aurisail · Listening panel")
            .incognito(true)
            .visible(false)
            .inner_size(416., 244.)
            .min_inner_size(298., 148.)
            .skip_taskbar(true)
            .build()
            .map_err(|_| UNAVAILABLE)?,
    };
    let apply = || -> tauri::Result<()> {
        if window.is_fullscreen()? {
            window.set_fullscreen(false)?;
        }
        window.set_always_on_top(display.is_none())?;
        if let Some(monitor) = display {
            window.set_position(*monitor.position())?;
            window.set_size(*monitor.size())?;
            window.set_fullscreen(true)?;
        } else {
            window.set_size(tauri::LogicalSize::new(
                416.,
                if mode == Mode::Compact { 244. } else { 368. },
            ))?;
            if !window.is_visible()? || window.current_monitor().ok().flatten().is_none() {
                window.center()?
            }
        }
        window.show()?;
        window.set_focus()?;
        Ok(())
    };
    app.state::<Bridge>().mode(mode)?;
    if apply().is_err() {
        let _ = window.close();
        return Err(UNAVAILABLE);
    }
    Ok(())
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn display_limits() {
        let mut text = DisplayText {
            line: Some("Any language 我".into()),
            ahead: None,
            up: vec![],
            accent: "#aa12EF".into(),
            light: false,
            reduced: true,
        };
        assert!(text.valid());
        text.line = Some("x\ny".into());
        assert!(!text.valid());
        text.line = None;
        text.accent = "#￠￠".into();
        assert!(!text.valid());
        assert!(!photo("data:image/svg+xml;base64,YQ=="));
        assert!(!photo("data:image/png;base64,YQ=="));
        let original = include_bytes!("../icons/128x128.png");
        assert!(photo(&format!(
            "data:image/png;base64,{}",
            BASE64_STANDARD.encode(original)
        )));
    }
}
