// SPDX-License-Identifier: AGPL-3.0-only
use aurisail_system_integration::Result;
use tauri::{
    AppHandle, Url, WebviewUrl, WebviewWindow, WebviewWindowBuilder, Wry,
    webview::NewWindowResponse,
};
const DENIED: &str = "This request must come from the trusted local window.";
fn permitted(url: &Url, file: &str, development: bool) -> bool {
    if !url.username().is_empty()
        || url.password().is_some()
        || url.query().is_some()
        || url.path() != format!("/{file}")
    {
        return false;
    }
    match (url.scheme(), url.host_str(), url.port()) {
        ("tauri", Some("localhost"), None) | ("http" | "https", Some("tauri.localhost"), None) => {
            !development
        }
        ("http", Some("127.0.0.1"), Some(5183)) => development,
        _ => false,
    }
}
pub fn window<'a>(
    app: &'a AppHandle,
    label: &'static str,
    file: &'static str,
) -> WebviewWindowBuilder<'a, Wry, AppHandle> {
    WebviewWindowBuilder::new(app, label, WebviewUrl::App(file.into()))
        .disable_drag_drop_handler()
        .on_navigation(move |url| permitted(url, file, tauri::is_dev()))
        .on_new_window(|_, _| NewWindowResponse::Deny)
}
pub fn guard(view: &WebviewWindow, label: &str) -> Result<()> {
    let file = match label {
        "main" => "desktop.html",
        "panel" => "panel.html",
        _ => return Err(DENIED),
    };
    if view.label() != label
        || !view
            .url()
            .is_ok_and(|url| permitted(&url, file, tauri::is_dev()))
    {
        return Err(DENIED);
    }
    Ok(())
}
pub fn foreground(view: &WebviewWindow) -> Result<()> {
    guard(view, "main")?;
    if !view.is_focused().unwrap_or(false) || !view.is_visible().unwrap_or(false) {
        return Err("Focus the listening room to continue.");
    }
    Ok(())
}
pub fn link(text: &str) -> Result<Url> {
    let error = "Only regular HTTPS links can open in the system browser.";
    if text.len() > 2048 || text.chars().any(|c| c.is_control() || c == '\\') {
        return Err(error);
    }
    let url = Url::parse(text).map_err(|_| error)?;
    if url.scheme() != "https"
        || url.host_str().is_none()
        || !url.username().is_empty()
        || url.password().is_some()
        || url.port().is_some()
    {
        return Err(error);
    }
    Ok(url)
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn exact_window_origins_and_safe_links() {
        let ok = |s: &str, dev| permitted(&Url::parse(s).unwrap(), "desktop.html", dev);
        assert!(ok("tauri://localhost/desktop.html", false));
        assert!(ok("http://tauri.localhost/desktop.html#settings", false));
        assert!(ok("http://127.0.0.1:5183/desktop.html", true));
        for url in [
            "http://127.0.0.1:5183/desktop.html",
            "tauri://localhost/panel.html",
            "tauri://localhost/desktop.html?a=1",
            "https://tauri.localhost.test/desktop.html",
            "http://other@tauri.localhost/desktop.html",
            "file:///desktop.html",
        ] {
            assert!(!ok(url, false))
        }
        assert!(link("https://github.com/Xarber/Aurisail").is_ok());
        for url in [
            "https://example.net:1234",
            "javascript:print()",
            "http://example.net",
            "file:///file",
            "https://else@example.net",
            "https://example.net\n",
        ] {
            assert!(link(url).is_err())
        }
    }
}
