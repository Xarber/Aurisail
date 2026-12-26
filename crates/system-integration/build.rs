// SPDX-License-Identifier: AGPL-3.0-only
fn main() {
    match std::env::var("CARGO_CFG_TARGET_OS").as_deref() {
        Ok("macos") => {
            println!("cargo:rerun-if-changed=src/mac.m");
            cc::Build::new()
                .file("src/mac.m")
                .flag("-fobjc-arc")
                .flag("-std=gnu17")
                .flag("-Werror=unguarded-availability-new")
                .warnings_into_errors(true)
                .compile("aurisail_mac_controls");
            for framework in ["AppKit", "MediaPlayer", "CoreMotion", "IOKit", "Foundation"] {
                println!("cargo:rustc-link-lib=framework={framework}");
            }
            println!("cargo:rustc-link-lib=objc");
        }
        Ok("windows") => {
            println!("cargo:rerun-if-changed=src/taskbar.cpp");
            cc::Build::new()
                .cpp(true)
                .file("src/taskbar.cpp")
                .std("c++17")
                .flag_if_supported("/EHsc")
                .flag_if_supported("/utf-8")
                .compile("aurisail_taskbar");
            for library in [
                "user32", "gdi32", "comctl32", "shell32", "ole32", "uuid", "kernel32",
            ] {
                println!("cargo:rustc-link-lib={library}");
            }
        }
        _ => {}
    }
}
