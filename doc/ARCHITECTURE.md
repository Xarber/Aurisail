# Architecture and decisions

Design record AS-00, 2026-12-26. This page describes boundaries and placement. Consult [evidence](TO_CHECK.md) and [gaps](UNIMPLEMENTED.md) for what runs. Treat independent prototypes as experiments until integrated and verified.

## Paths through the system

1. A user-provided Spicetify host loads a single extension bundle. A narrow, capability-checked adapter normalizes the current item, timing, transport restrictions and permitted control calls. No discovery by inspecting Spotify internals. Prefer official host methods, known URI forms and callbacks with disposal. An unknown, unsupported, ad or unavailable item produces a safe idle state. Do not skip by default, bypass a disabled action, interfere with Connect, change subscriptions or hide ads.
2. The companion and remote use strict TypeScript and React. They share a framework-independent player clock, timed text model, local preferences and the same playback controls. A local file or isolated sample timeline can drive rendering without Spotify. The browser has first-visit landing and installation logic. A Tauri 2 native entry bypasses web marketing. The extension mounts only scoped UI to keep native navigation accessible. Native desktop integration needs a custom shell, local system APIs and an existing browser SDK contract. This favors Tauri over a React Native or Electron port.
3. Lyrics import goes through size and structure checks, a source-specific parser and a normalized integer-millisecond model before display. Distinguish untimed from timed, support overlaps, direction, translations and per-item offset. Abort stale lookups on track change. Access providers only under their terms, with opt-in disclosure and a cache policy. Do not fetch music, artwork or lyric text from unapproved services.
4. Artwork enters through an explicit local selection. Images and muted clips require size limits, bounded decode and object URL disposal. Use a palette with contrast-safe foregrounds. A named uniform contract separates the visual engine from control state. Preview trusted shaders on available hardware, preserve a fallback on failure, cap resolution and stop when hidden. Reject executable Workshop payloads.
5. Native code uses a shared Rust DSP engine and per-OS adapters. Do allocation, parsing, filter design, configuration and model setup outside the render callback. Use fixed-size frames, bounded processing and nonblocking parameter handoff. State resets on actual stream discontinuity. Never record, transmit or persist audio. The file input for an impulse response is a filter definition. Only process an explicitly authorized local signal. Real routes need consent, supported isolation, output selection, restoration on failure and teardown on quit.
6. Control sync carries a closed, bounded protocol. Enroll a trusted host separately from short-lived viewer and control sessions. Default to read only. Restrict command types, validate timing and track identity again at the host and revoke on disconnect or expiry. No raw PCM, binary blobs, user tokens, catalog copies, arbitrary RPC, account history or diagnostics in the media-control path. Remote sharing uses an explicitly started private service and trusted network encryption. Internet relay and account sync are optional and separate.
7. App features use local state by default. Keep assets, calibration, diagnostics, optional history, settings, developer ideas and samples in separate namespaces. Exports omit credentials, unsolicited history and endpoint overrides. Serve account-scoped backups and moderated submissions only when the optional service is configured, with WebAuthn and server-side authorization. SQLite is the local relational option. PostgreSQL or object storage is only justified by a larger service load. No cloud dependency for normal listening.

## Repository shape

| Path | Responsibility |
|---|---|
| apps/spotify-extension, apps/installer | Spicetify mount and reversible installation |
| apps/companion, apps/remote-player | Native shell and responsive web entry |
| apps/workshop, apps/server | Package browsing, control transport, optional private services |
| packages/spotify-adapter, player-core, protocol | Host boundary, transport clock and wire validation |
| packages/lyrics-core, lyrics-providers, lyrics-renderer | Timing, source selection and views |
| packages/artwork, shader-engine, shader-editor | Local assets and visual rendering |
| packages/ui, settings, statistics | Shared presentation, preferences and opt-in history |
| crates/dsp-core, audio-analysis, vocal-separation | Streaming math and model boundary |
| crates/audio-macos, audio-windows, audio-linux | Platform-specific, consent-based audio paths |
| crates/daemon, system-integration | Session ownership, platform capabilities and control |
| tests, scripts, config, doc | Verification, provenance and operations |

Use a single workspace where practical. Route modules can share one web entry and native components can live inside Tauri when doing so avoids duplicating IPC. Create a package when it owns functioning behavior.

## Risk review and acceptance probes

| Risk | Smallest useful test | Stop or fallback |
|---|---|---|
| Host drift | Compare installed app, CLI range and documented types. Fake unavailable and restricted hosts. | Refuse incompatible apply and restore only owned files. |
| Source rate | Measure buffer drift with unequal producer and consumer rates. Check public APIs separately. | Leave music tempo and native AutoMix to host. |
| Audio permissions | Compile an SDK probe, test DSP on deterministic samples and simulate an interrupted route. | No real route without consent and verified isolation. |
| Rendering | Try WebGPU and WebGL in a real browser, including invalid input. | Keep an accessible text and static artwork fallback. |
| Media boundary | Test arbitrary extra fields, oversized messages, stale links, viewers issuing controls and replay. | Deny unrecognized data and revoke access. |
| Lyrics | Exercise disordered timing, simultaneous voices, script direction and a stale provider response. | Fall back to plain text. Never invent synchronization. |
| Models | Inspect code and checkpoint terms independently. Measure bounded processing and latency alignment. | Withhold models without rights or device headroom. |

## Build and rollout

Development integrates on testing, with lightweight checks and manually gated builds. The initial beta and main branches point to the bare licensed baseline. No automatic application build on testing. Before any application build, reconcile the entire [ledger](ACTIVE_TASKS.md) and finish actionable independent preparation. Separate ordinary tests and SDK probes from application builds. Publishing, adding a new public destination and signing are distinct authorizations.
