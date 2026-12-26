# Desktop and remote evidence

## System library after f329e1e

2026-12-26 on macOS ARM64. Six library tests passed including bounded event handling, capability and stale-item checks, simulated orientation, format validation and a no-device ABI lifecycle check. Clippy all targets with warnings denied passed. Apple SDK 27.3 syntax checks passed with a macOS 12 deployment target for x86_64 and ARM64, including checks guarding 14+ motion APIs. No real media targets, motion, haptics, screen assertions or audio routes were activated. Tauri and paired player checks remain separate.

[Desktop library run 51933617997](https://github.com/Xarber/Aurisail/actions/runs/51933617997) passed on 939e1df. Windows Server 2025 x64, Windows 11 ARM64 and Ubuntu 24.04 x64 and ARM64 all passed strict platform library Clippy, ABI and ordinary DSP, audio, inference and system tests. Both Linux jobs passed a second isolated D-Bus round trip, including remote seek, command receipt and withdrawal. The optimized benchmark remains an explicit separate check. No real desktop player or media keys were used.
