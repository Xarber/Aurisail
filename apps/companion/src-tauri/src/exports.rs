// SPDX-License-Identifier: AGPL-3.0-only
use aurisail_system_integration::Result;
use base64::{Engine as _, prelude::BASE64_STANDARD};
use std::{io::Write, path::Path};
use tauri::WebviewWindow;
use tauri_plugin_dialog::DialogExt;

const REJECTED: &str = "Choose a supported export name and format.";
const SIZE: usize = 32 * 1024 * 1024;
const DISK: &str =
    "Could not save this export. Check permissions, free space and choose a new file name.";
fn extension(name: &str) -> Result<&str> {
    if name.is_empty()
        || name.len() > 165
        || name.starts_with('.')
        || !name
            .bytes()
            .all(|c| c.is_ascii_alphanumeric() || b" ._-".contains(&c))
    {
        return Err(REJECTED);
    }
    match name.rsplit_once('.') {
        Some((
            _,
            ext @ ("png" | "webp" | "jpg" | "json" | "md" | "txt" | "onnx" | "webm" | "zip"),
        )) => Ok(ext),
        _ => Err(REJECTED),
    }
}
fn write_new(path: &Path, ext: &str, bytes: &[u8]) -> Result<()> {
    if path
        .extension()
        .and_then(|v| v.to_str())
        .is_none_or(|s| !s.eq_ignore_ascii_case(ext))
    {
        return Err(REJECTED);
    }
    if bytes.is_empty() || bytes.len() > SIZE {
        return Err("Choose an export of up to 32 MiB.");
    }
    let mut tmp = tempfile::NamedTempFile::new_in(path.parent().ok_or(DISK)?).map_err(|_| DISK)?;
    tmp.write_all(bytes)
        .and_then(|_| tmp.as_file().sync_all())
        .map_err(|_| DISK)?;
    tmp.persist_noclobber(path).map_err(|_| DISK)?;
    Ok(())
}
#[tauri::command]
pub async fn export_file(window: WebviewWindow, name: String, data: String) -> Result<bool> {
    crate::boundary::foreground(&window)?;
    let ext = extension(&name)?.to_string();
    if data.len() > SIZE.div_ceil(3) * 4 {
        return Err("Export exceeds 32 MiB.");
    }
    tauri::async_runtime::spawn_blocking(move || {
        let bytes = BASE64_STANDARD.decode(data).map_err(|_| REJECTED)?;
        let Some(file) = window
            .dialog()
            .file()
            .set_parent(&window)
            .set_file_name(name)
            .add_filter("Aurisail export", &[&ext])
            .blocking_save_file()
        else {
            return Ok(false);
        };
        crate::boundary::guard(&window, "main")?;
        write_new(&file.into_path().map_err(|_| DISK)?, &ext, &bytes)?;
        Ok(true)
    })
    .await
    .map_err(|_| DISK)?
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn requires_specific_file_type_and_preserves_existing_data() {
        let folder = tempfile::tempdir().unwrap();
        let path = folder.path().join("export.json");
        for bad in [
            "../export.png",
            "/absolute.json",
            "private/link.json",
            "payload.exe",
            ".hidden.png",
            "note.json ",
        ] {
            assert!(extension(bad).is_err());
        }
        assert_eq!(extension("mix.package.json"), Ok("json"));
        assert!(write_new(&path, "png", b"data").is_err());
        write_new(&path, "json", b"first").unwrap();
        assert_eq!(write_new(&path, "json", b"second"), Err(DISK));
        assert_eq!(std::fs::read(path).unwrap(), b"first");
    }
}
