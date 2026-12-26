// SPDX-License-Identifier: AGPL-3.0-only
use std::process::Command;
fn main() {
    if std::env::var("CARGO_CFG_TARGET_OS").as_deref() != Ok("linux") {
        return;
    }
    println!("cargo:rerun-if-changed=src");
    println!("cargo:rerun-if-changed=../audio-io/include/aurisail.h");
    println!("cargo:rerun-if-env-changed=PKG_CONFIG_PATH");
    println!("cargo:rerun-if-env-changed=PKG_CONFIG_SYSROOT_DIR");
    let libs = ["libpipewire-0.3", "libpulse"];
    let output = Command::new("pkg-config")
        .arg("--cflags")
        .args(libs)
        .output()
        .expect("pkg-config required");
    assert!(
        output.status.success(),
        "Install the libpipewire-0.3 and libpulse development headers."
    );
    let mut build = cc::Build::new();
    for flag in String::from_utf8_lossy(&output.stdout).split_whitespace() {
        build.flag(flag);
    }
    build
        .include("../audio-io/include")
        .files(["src/device.c", "src/filter.c", "src/pulse.c"])
        .std("gnu17")
        .flag("-Werror=implicit-function-declaration")
        .flag("-Werror=incompatible-pointer-types")
        .compile("aurisail_linux");
    for lib in ["pipewire-0.3", "pulse", "pthread"] {
        println!("cargo:rustc-link-lib={lib}");
    }
}
