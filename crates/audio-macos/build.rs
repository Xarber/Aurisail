// SPDX-License-Identifier: AGPL-3.0-only
fn main() {
    #[cfg(target_os = "macos")]
    if std::env::var("CARGO_CFG_TARGET_OS").as_deref() == Ok("macos") {
        println!("cargo:rerun-if-changed=src/device.m");
        println!("cargo:rerun-if-changed=../audio-io/include/aurisail.h");
        cc::Build::new()
            .file("src/device.m")
            .include("../audio-io/include")
            .flag("-fobjc-arc")
            .flag("-std=gnu17")
            .flag("-Werror=unguarded-availability-new")
            .warnings_into_errors(true)
            .compile("aurisail_coreaudio");
        for framework in ["CoreAudio", "Foundation"] {
            println!("cargo:rustc-link-lib=framework={framework}");
        }
        println!("cargo:rustc-link-lib=objc");
    }
}
