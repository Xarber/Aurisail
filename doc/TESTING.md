# Testing guide

Start with `node scripts/trace.mjs --check` to validate the research index and disjoint implementation records. Keep test imports, temporary homes, settings and media isolated. Only use original text, test signals and authorized visual assets. Never open a live Spotify session for automated tests, change the real extension config or capture machine audio.

The [active ledger](ACTIVE_TASKS.md) links to evidence, and [manual checks](TO_CHECK.md) identify the platform and behavior still to verify. Tests exercise contracts, not consent or license clearance. Record run date, source revision, target, failure, repair and evidence. Measure changed-line and changed-branch coverage separately from total coverage.

Builds follow UADS §8. Wait until independent implementation and preparation are reconciled. A targeted unit test, type check or compiler capability probe is not a release build. Prefer remote platform validation where authorized. Never replace native evidence with web screenshots or mocks.

## Foundation

Install locked developer dependencies with Node 24.14 or later in the supported range and npm ci (lifecycle scripts disabled). The main commands are `npm run probe` (Rust, macOS SDK when available and installed Chrome), `npm run typecheck`, `npm test`, `npm run coverage`, `npm audit` and `npm run check:trace`. [Initial evidence and failures](reports/00-foundations.md) are scoped to that revision.

## Quality gate

Install the matching wasm32-unknown-unknown standard library using `rustup target add wasm32-unknown-unknown`. Run `npm run check:rust`, `npm run dsp:prepare` and `npm run quality` before promotion. Repeat preparation when the Rust library changes. The worker tests use this exact ignored binary. Run `npm run test:browser -- dsp` for the real AudioWorklet path. On pull requests the comparison base is the target revision. Manual checks compare to the initial Git root unless COVERAGE_BASE contains an explicit full ancestor SHA. Changed TypeScript lines use Istanbul statement starts per source line and changed branch outcomes from the V8 JSON report. Tests, scripts, declaration files, React rendering (.tsx), Rust and platform glue are outside that metric. Exercise them separately using validator mutation tests, browser checks, Rust tests and target-specific evidence. A zero denominator has no percentage. Run `npm run format` to normalize sources. Keep dependencies pinned. The lockfile and direct dependency inventory are reviewed at installation, with lifecycle scripts disabled.

On 2026-12-26 the private source workflow passed actionlint 1.7.12 syntax checks. The initial local quality run after correcting strict schema and §5 mapping passed 14 validator cases, type checks, formatting, lint, four Vitest cases, the protocol-only changed coverage gate and npm audit. This describes the foundation revision ae9db5a with the quality checks added. No remote or application validation is implied.

## Browser interactions

`npm run test:browser` runs Playwright against the Vite development server on the loopback interface. The default is an already installed Chrome. Set AURISAIL_BROWSER to a compatible channel when needed. Use a disposable browser context and synthetic, silent WAV input. The Spicetify test page is under tests/fixtures and is never a production entry. Selected axe checks supplement visual review. See [the first room results](reports/01-room.md).

Onboarding tests use the desktop and phone browser viewport, interrupted navigation, keyboard Skip, back and completion, theme persistence, landing return and replay. Capture provenance and maintenance are in the [room guide](features/room.md).

Run `npm run test:browser -- lyrics` to exercise real DOM rendering, clock correction, focus and screen changes against original text, a local silent WAV and a network route intercepted inside the test browser. See [timed text evidence](reports/02-lyrics.md).

Run `npm test -- art` and `npm run test:browser -- artwork`. [The first artwork results](reports/03-visuals.md) separate real browser checks from fixture storage.
- Run `npm run test:browser -- engine studio` for dual rendering and integration. A missing WebGPU adapter is reported separately. See [visual checks](reports/03-visuals.md).
- Run `cargo fmt --all --check`, `cargo clippy --locked --workspace --all-targets -- -D warnings` and `cargo test --locked --workspace` on Rust tools. Use library tests and SDK probes before the application build gate. [Generated-signal evidence](reports/04-audio.md).
- Run `npm test -- audio` for AutoEq, DDC, shared preset compatibility and driver lifetimes. Run `npm run test:browser -- sound dsp` for live local settings and a zero-output constant test. See [Sound desk](features/audio.md).
- On macOS, `npm run test:apple` syntax-checks both architectures and runs the actual HAL callback with synthetic memory buffers under ASan and UBSan. No device discovery or tap. See [routing limits](platforms/macos.md).
- Compile `tests/probes/drift.cpp` with C++17 and run it outside the repository. ASan and UBSan are recommended. This exercises the bounded WASAPI drift adapter without endpoint access. On Windows also run the audio-io ABI tests against MSVC.

- `npm run test:adapters` exercises the portable Linux topology and Windows clock policy under ASan and UBSan. `Desktop library checks` is a manual library-only matrix for Windows and Ubuntu, with optional ARM64. It does not start an application, install a virtual endpoint or acquire audio. Keep paid runner use bounded to an approved allowance.
- Run `npm run check:models` before using the optional model verifier. This checks and stages the version-matched ONNX runtime. The training command is separate and rewrites generated assets. See [model tests](reports/05-sing.md).
- The Linux desktop library requires libdbus-1-dev. Use a fresh session with `dbus-run-session -- cargo test --locked -p aurisail-system-integration isolated_bus -- --ignored`. Never insert the test player into a user's active session. Use `npm run test:apple` for macOS adapter syntax and `cargo test -p aurisail-system-integration` for lifecycle and synthetic motion checks.

Run `npm run check:companion` for the separate Tauri workspace’s format, Clippy and test harness. It needs the target’s WebView and tray development libraries. The test binary exercises guards and export behavior without launching the desktop application or requesting device permissions. See [desktop evidence](reports/06-desktop.md).
