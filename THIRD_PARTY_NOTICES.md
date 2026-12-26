# Third-party notices

Aurisail is independent and unaffiliated with Spotify AB, Spicetify and Chroma. Trademarks identify compatibility and references only. Original source is under [AGPL-3.0-only](LICENSE).

The [reference and license register](doc/DEPENDENCIES.md) identifies design research separately from shipped components. No Chroma code, brand, shader, Workshop item, stylesheet, cover, logo or customer data is included. Spotify and Spicetify must be independently acquired where authorized. No JamesDSP code, preset database, model weights, media catalog or commercial audio is distributed.

Before shipping, regenerate third-party attributions from the locked dependency graph and include the corresponding license texts, any required notices and source access alongside the artifact.

## JavaScript and typography

The lockfile is authoritative for versions. Direct frontend dependencies include React and React DOM (MIT), Base UI (MIT), Zod (MIT), idb (ISC), Lucide React (ISC with retained Feather notices), AMLL core (AGPL-3.0-only), QRCode (MIT), SimpleWebAuthn (MIT), ws (MIT) and Tauri API (MIT or Apache-2.0). Manrope and Newsreader variable fonts via Fontsource are SIL OFL 1.1. Keep the upstream license files with the fonts. No trademarks or names confer endorsement.

- RustFFT 6.4.1 and the num, transpose, primal-check and strength_reduce support crates supply transform math. Serde 1.0.230, serde_json 1.0.157 and their supporting crates supply serialization. See Cargo.lock for exact versions. Preserve the MIT terms and the additional Unicode-3.0 data notice on unicode-ident. [Review](doc/DEPENDENCIES.md).
- rtrb 0.4.1 supplies bounded control queues under MIT or Apache-2.0 terms. Preserve the selected notices in distributions.
- Native build helpers cc 1.16.0, find-msvc-tools 0.1.18 and shlex 2.0.1 have MIT or Apache-2.0 terms. Apple Core Audio and Foundation are system APIs. No BlackHole binary is included.
- Linux expects installed PipeWire and PulseAudio client libraries as documented in [dependencies](doc/DEPENDENCIES.md). Windows uses system WASAPI interfaces. No installer for virtual audio endpoints, sound server, device firmware or plugin is included.
- The private desktop profile store uses rusqlite and libsqlite3-sys (MIT), bundled SQLite (public domain dedication), sha2 and base64 (MIT or Apache-2.0). See Cargo.lock.
- ONNX Runtime Web 1.31.1 and common, copyright Microsoft Corporation, [MIT](public/notices/onnxruntime-LICENSE.txt), [third-party notices](public/notices/onnxruntime-ThirdPartyNotices.txt). Light and Focus are original Aurisail weights with source at [scripts/voice](scripts/voice/).
- Linux system media support uses [dbus-rs](https://github.com/diwic/dbus-rs), dbus-crossroads and libdbus-sys, MIT or Apache-2.0. The installed libdbus is a separate system dependency with [its own license](https://dbus.freedesktop.org/doc/COPYING).

The companion uses Tauri and its dialog, global shortcut and opener plugins under their MIT options. See [the desktop dependency review](doc/DEPENDENCIES.md) for additional transitives, including MPL-covered files. The desktop lockfile is separate. Distribution notices are pending before any binary release.
