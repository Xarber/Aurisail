# Active assignment

## Resume

**Paused by request on 2026-12-30. Start with AS-10 on `testing`.** The current goal is a Spicetify extension for Spotify Desktop on Windows, Linux and macOS. Aim for every documented Chroma/Spoti.pw feature through 1.3.0 using independent implementations. Work through the entire [300-row inventory](FEATURE_MATRIX.md). Record unavailable or restricted features and any undocumented version differences explicitly. Full standalone Spotify mods for desktop and mobile are deferred. Preserve the existing Tauri and browser work and reuse it where the extension needs optional support.

1. Fetch the latest `testing` branch and reconcile any intervening contributions before editing. The last application revision at this pause was `9406e77`. This checkpoint changes documentation only. Read [AGENTS.md](../AGENTS.md), the [index](INDEX.md), [gaps](UNIMPLEMENTED.md) and [manual checks](TO_CHECK.md). Suite-wide coverage does not establish extension availability.
2. **First implementation task** — Add an isolated regression case in [the host fixture](../tests/fixtures/host.ts) and [browser tests](../tests/browser/room.spec.ts) for opening the extension, returning to Spotify and reopening. [The current mount](../apps/spotify-extension/mount.tsx) disposes the player and unmounts the shell on every close. Separate extension lifetime from panel visibility. Verify a running sleep timer survives hiding, controls respect host restrictions, focus returns, hidden shortcuts stay inactive, and unload removes listeners and timers exactly once.
3. Audit the [adapter](../packages/spotify-adapter/index.ts) and extension packaging. Track which features are accessible inside Spicetify on each OS, which require an explicitly paired helper, and which remain blocked. Use AS-01 through AS-08 to integrate lyrics, artwork, shaders, audio controls and Sing, then complete the remaining remote, history and Workshop work for the extension. Keep each evidence record specific to its tested environment.
4. For AS-05, evaluate [Stem Fission](https://github.com/facebookresearch/stem-fission) as an optional four-stem tool for authorized local material. Verify Mac port provenance, licensing, model download size and peak memory separately. The reported 2.6 GB figure is unverified. No model was installed or integrated for this checkpoint. Never extract, record or relay Spotify audio.

Use synthetic fixtures and leave real clients and audio routes untouched. At the checkpoint, macOS Spotify 1.3.14.3042 exceeded the [Spicetify 2.46.7 compatibility range](https://github.com/spicetify/cli/releases/tag/v2.46.7). Recheck compatibility before target validation. Real Spicetify behavior remains unverified on all three platforms. Do not promote, release or deploy from this checkpoint.

## Assignment history

The original desktop suite and browser companion work was created on 2026-12-26 in [implementation queue](IMPLEMENTATION_QUEUE.md) order. AS-10 supersedes earlier next-step instructions while preserving unfinished work and evidence.

| ID | State | Implementation and evidence | Next runnable action or blocker |
|---|---|---|---|
| AS-00 | Verified | 35f6061, 8699df2 and [probe results](reports/00-foundations.md) | Public survey and bounded experiments complete. Private 1.3.0 delta unknown. |
| AS-01 | In Progress | Quality gates bc2adc2, adapter ece4602, appearance 4a11b49, player c2217c7 and [room checks](reports/01-room.md) | Continue target verification when compatible. Spotify 1.3.14 exceeds Spicetify 2.46.7’s published macOS ceiling 1.3.9. |
| AS-02 | In Progress | Timed core d56cf61, providers, renderer and [Chrome checks](reports/02-lyrics.md) | Live text grants, screen reader and supported hosts unavailable. Continue related AS-06 chapters and AS-03 shaders. |
| AS-03 | In Progress | dc1541b, 3257bdf, ff3b331 and [visual checks](reports/03-visuals.md) | Integrate native fallback and paired preview with AS-06. Check host drivers and physical inputs. |
| AS-04 | In Progress | Rust abf257f, 3353da6 and [signal checks](reports/04-audio.md) | c843f3e controller and 1e347df frontend tested separately. Bind in AS-06, verify live devices when supplied. |
| AS-05 | In Progress | Original models 6d18911, processor bca0933, [Sing UI and signal results](reports/05-sing.md) and [source-rate limits](LIMITATIONS.md) | Validate desktop application discontinuities after pairing. Real-world singing quality, physical latency and external AutoMix access remain unverified. |
| AS-06 | In Progress | Episode controls, 939e1df platform adapters and [desktop host checkpoint](reports/06-desktop.md) | Continue helper and pairing work as required by AS-10. Standalone client development deferred. |
| AS-07 | Queued | No implementation yet | Validate package and data boundaries. |
| AS-08 | Queued | No release requested | Reconcile queue before any application build. |
| AS-09 | Verified | Explicit request on 2026-12-26 to make Xarber/Aurisail public, ahead of AS-05 to unblock AS-04 CI. See [visibility checks](reports/visibility.md). | Preserve public source visibility and keep binary publishing separately gated. |
| AS-10 | Queued | 2026-12-30, P0. Spicetify-first delivery across Windows, Linux and macOS. Builds on AS-00 and AS-01. Public source and default branch `testing` reconfirmed via unauthenticated GitHub metadata. | Paused before code changes. Resume with the host lifecycle regression above. |

## Checkpoints

- Initial discovery paused under UADS §0. The requester explicitly superseded weekly usage thresholds for this assignment, so work resumed immediately. No reset performed. A separate five-hour window was not reported. No pre-existing changes were present.
- Minimal stable Rust installed with user approval and verified via rustc and cargo 1.101.0 on macOS ARM64. No OS, simulator or SDK installed. No prior project-level ideas found.
- AS-00 probe commit ae9db5a. AS-01 and AS-08 shared prerequisite on 2026-12-26 — added the compliance registry and source workflow. The first strict schema compilation found implicit feature definitions and the first section check caught omitted §5. Corrected both. npm run quality passed locally including 14 validator tests, four TS tests, dependency checks and protocol coverage. actionlint 1.7.12 passed. Remote jobs and functional gates remain open.
- AS-01 after bc2adc2 — installer and restricted host adapter tested with 19 tooling tests and 12 TypeScript tests. TypeScript coverage included 236/238 changed lines and 251/258 outcomes. Read-only doctor confirmed unsupported local host. Next integrate the shared UI and artwork.
- AS-01 after ece4602 — platform icons inspected and local queue, settings and library logic passed 19 tooling and 18 TypeScript tests. Measured 485/490 TS lines and 393/408 branch outcomes. Type checking and dependency audit passed. Corrected the lint fallback on out-of-type scopes.
- AS-01 after c2217c7 — shared overlay, web entry and adaptive room. Eight Playwright cases passed after margin, timing and labeling fixes. See reports/01-room.md. Live host test remains blocked by installed version, so continue with isolated sample capture and lyrics.
- AS-01 after ef4f439 — 16 verified web assets, desktop and narrow-view onboarding passed after scoping a duplicate landing entry test. AS-02 now proceeds against the shared clock, independent of live client compatibility.
- AS-02 after aef0494 — 25 TypeScript cases passed, including seven new checks with original multilingual text. Next add storage, source selection and real rendering.
- AS-02 after d56cf61 — five browser interactions passed individually. Disabled AMLL pre-roll after detecting a 500 ms mismatch. Next run the complete room suite, then chapter markers alongside AS-06 transcript support.
- AS-06 and AS-05 prerequisites after eaf41a1 — grouped local file rate and podcast chapters with timed text. Chapter parsing and local source cases passed. Corrected an ambiguous Transcript option vs button test. Two Chrome cases passed including a real temporary rate change on a silent WAV, chapter seeks and editing. Next continue AS-03.
- AS-03 after f81eafc — five artwork tests and strict checks passed. Fixed the handler test to address the actual MP4 handler field, independent of encoder metadata. Continue browser decode, edition choices and animation budget integration.
- AS-03 after dc1541b — animated and still editions, marks and disc interactions checked in Chrome. Source gates passed with 41 TS tests. See reports/03-visuals.md. Continue browser WGSL, WebGL and frame timing.
- AS-03 after 3257bdf — GPU backend validation in reports/03-visuals.md. Eight targeted unit tests and both Chrome renderer checks passed. Continue live editing and opt-in local analysis.
- AS-03 after ff3b331 — Visual studio, local analysis and second-window preview integrated. Source checks and 26 Chrome cases passed. Cross-device preview depends on AS-06 pairing. Group the native wgpu surface with the native shell. Continue independent AS-04 DSP math and real-time transport.
- AS-04 after 024edb6 — eight Rust tests and strict Clippy passed for filters and convolution. See reports/04-audio.md. Continue dynamics, spatial processing, pitch and realtime handoff.
- AS-04 after abf257f — 18 default Rust tests passed, separate optimized timing test passed, rustfmt and Clippy passed. Added the matching wasm32 Rust standard library for shared local-file DSP tests. Continue browser graph integration and native routing.
- AS-04 after 3353da6 — one bounded Wasm ABI, Rust checks, four Node regressions and a real isolated Chrome worklet round-trip passed. Next connect the local-file controls, check activation and then continue macOS-first routing.
- AS-04 after 91b225d — linked local Sound desk controls and UI, activated real worklet via silent Chrome playback. All 30 browser and 59 TS cases passed. Review [audio checks](reports/04-audio.md). Continue with macOS-first native routing, aggregate analysis and controller. No live system audio used.
- AS-04 after 3be15a5 — native spectrum and low transient calculations, fixed band split regression in browser and Rust. Continue with OS adapter and lifecycle tests.
- AS-04 after 2eb64e2 — macOS HAL adapter and synthetic callback tests passed on ARM64. Intel syntax passed. No device permission invoked. Next attach the ownership boundary and other OS adapters.
- AS-04 after 625293e — shared native callback, control and cleanup tested with a synthetic driver. Cross-platform verification dependency under UADS §8 — GitHub Actions enabled, no self-hosted runner, account allowance query returned 404 with missing user scope. No token change. Requested a private runner cost limit while continuing adapter work.
- AS-04 after c83b11d — Windows WASAPI source and tested portable clock bridge. Intel/ARM64 Windows SDK checks and real virtual endpoints remain unverified. Next PipeWire.
- AS-04 after d47b543 — Linux adapters and sanitizer tests. See reports/04-audio.md. Continue native controller and SQLite profiles while waiting for the platform test allowance.
- AS-04 after f98411b — controller, SQLite profile association, expires-on-disconnect ownership and consent boundary passed seven synthetic Rust cases. Continue frontend integration, then link the real desktop shell alongside AS-06.
- AS-04 after c843f3e — desktop control components tested via an isolated injected port. Native command binding and prompt require the Tauri host in AS-06. Continue SG model review and AS-05 implementation independently.
- AS-09 and AS-04 — public source access verified, policy alignment 4eab779. Audio driver library checks for 1e347df passed in four native jobs. Details in reports/04-audio.md. Continue AS-05.
- AS-05 after 0022591 — authored and trained two original masks. ORT shape, fixed-grid, bounds and digest checks passed. Continue streaming spectral processing.
- AS-05 after 6d18911 — center extraction integrated into the shared audio library. Synthetic separation, reset and timing checks passed after correcting the initial timing comparison. Next wire controls and model transfers.

- AS-01 and AS-06 during AS-05 — addressed browser history before continuing the Sing interface because links could display the wrong data source. See reports/01-room.md.
- AS-05 after 57533ec — connected Sing, playback clock and model verification. Local checks and limits in reports/05-sing.md. Next AS-06 native shell and authenticated sessions.

- AS-08 verification of AS-05, source CI 51931837540 failed on Linux Clippy. See reports/04-audio.md. Corrected duplicate checks, added regression cases and pinned the source check toolchain before rerunning.
- AS-08 after e3e7160 — Linux source validation 51932118721 passed including all 34 browser tests, 39 ordinary Rust, 67 TS and 27 tooling tests. No app build triggered. AS-06 begins with local media controls, window isolation, optional sensor permission and then relay and pairing.
- AS-06 after f329e1e — added platform library, validated six synthetic cases and macOS headers. Continue native bridge, tray, shortcuts, panels and secure remote pairing.
- AS-06 at 939e1df — platform source checks passed on all four jobs in 51933617997 including isolated MPRIS over D-Bus. Continue desktop host wiring and fixtures.
- AS-06 paused at user request on 2026-12-26. Desktop shell, tray, local panel and native export checkpoint after e38274a. See reports/06-desktop.md for evidence and outstanding work. AS-01 through AS-08 remain open. No build, promotion, release or production change. Resume with panel browser fixtures, then hardware settings, native visuals and authenticated remote sessions before Workshop and stabilization.
