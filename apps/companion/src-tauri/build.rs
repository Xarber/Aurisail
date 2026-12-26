// SPDX-License-Identifier: AGPL-3.0-only
fn main() {
    let manifest = tauri_build::AppManifest::new().commands(&[
        "desktop_audio",
        "export_file",
        "system_change",
        "panel_snapshot",
        "panel_close",
        "panel_transport",
        "open_link",
    ]);
    tauri_build::try_build(tauri_build::Attributes::new().app_manifest(manifest))
        .expect("desktop config and capability validation");
}
