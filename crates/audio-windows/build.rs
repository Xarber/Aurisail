// SPDX-License-Identifier: AGPL-3.0-only
fn main() {
    if std::env::var("CARGO_CFG_TARGET_OS").as_deref() != Ok("windows") {
        return;
    }
    println!("cargo:rerun-if-changed=src/device.cpp");
    println!("cargo:rerun-if-changed=src/drift.hpp");
    println!("cargo:rerun-if-changed=../audio-io/include/aurisail.h");
    cc::Build::new()
        .cpp(true)
        .file("src/device.cpp")
        .include("../audio-io/include")
        .std("c++17")
        .flag_if_supported("/EHsc")
        .flag_if_supported("/utf-8")
        .compile("aurisail_wasapi");
    for library in ["ole32", "uuid", "mmdevapi", "avrt", "propsys", "ksuser"] {
        println!("cargo:rustc-link-lib={library}");
    }
}
