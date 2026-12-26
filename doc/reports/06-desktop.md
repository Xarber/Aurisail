# Desktop and remote evidence

## System library after f329e1e

2026-12-26 on macOS ARM64. Six library tests passed including bounded event handling, capability and stale-item checks, simulated orientation, format validation and a no-device ABI lifecycle check. Clippy all targets with warnings denied passed. Apple SDK 27.3 syntax checks passed with a macOS 12 deployment target for x86_64 and ARM64, including checks guarding 14+ motion APIs. No real media targets, motion, haptics, screen assertions or audio routes were activated. Tauri and paired player checks remain separate.

[Desktop library run 51933617997](https://github.com/Xarber/Aurisail/actions/runs/51933617997) passed on 939e1df. Windows Server 2025 x64, Windows 11 ARM64 and Ubuntu 24.04 x64 and ARM64 all passed strict platform library Clippy, ABI and ordinary DSP, audio, inference and system tests. Both Linux jobs passed a second isolated D-Bus round trip, including remote seek, command receipt and withdrawal. The optimized benchmark remains an explicit separate check. No real desktop player or media keys were used.

## Paused desktop integration after e38274a

On macOS ARM64, strict Clippy and seven system library tests passed including same-user socket delivery and cleanup. The separate Tauri test harness passed three checks for origin and link boundaries, display input limits and refusing to replace an existing export. Tauri generated its capabilities and plutil accepted Info.plist. A local-only Cargo lookup lacked errno. Normal locked retrieval resolved it. Four TypeScript cases cover media state, stale requests, lyrics and haptic filtering. A first async export callback lacked async and lint rejected unchecked test assumptions and effect dependencies. Corrected before checkpoint.

No desktop application build, installation or live media authorization. The four-platform library run above predates the Tauri host. Remaining work includes the actual Tauri session, tray and device tests, simulated panel browser coverage, display typography, artwork, sensor and feedback settings, remote pairing and native shader fallback.
The final local npm run quality passed including 71 TypeScript tests, 2,337 of 2,434 instrumented lines and 1,897 of 2,091 branch outcomes against 35f6061. npm audit reported zero advisories. This excludes React UI, Rust and platform execution from coverage percentages.
