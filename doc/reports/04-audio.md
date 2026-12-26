# Shared audio checks

2026-12-26 on macOS ARM64, stable Rust 1.101.0, development after 024edb6. Tests generate signals in memory. No real device, capture permission, live music, provider or private data used.

- Filter and impulse slice — Clippy with warnings denied and eight Rust tests passed. Checked every fixed center, Bass, generated opposite-channel tones against analytical responses at four frequencies for all six curves within 0.005 dB, sample-rate-specific DDC signs and stability, interpolation and excessive boosts. Compared direct convolution to partitioned responses for 12,345 stereo frames across head, partition and tail boundaries within 1e-5. Reset yielded silence. The minimum-phase response matched six design points within 0.08 dB. Checked truncation, invalid channel counts and data, energy limits, four WAV encodings, byte mutations and centered-impulse conversion at three other sample rates.
- Initial Clippy denied an approximate shelf Q constant and item location. Used the platform constant and placed tests after the implementation. The tests exercise generated coefficients and a small set of frequency samples. No claim of compatibility with an entire third-party catalog.

## Live processor after abf257f

macOS ARM64, 2026-12-26. Six further signal-path tests and four dynamics and pitch checks were added. Checked invalid samples, bitwise bypass, interaural positions, crossfeed, width, linked overload control, complementary crossover null, compressor recovery, expansion, room response and reset, serializable guarded effects, swapped configurations, backpressure and control teardown. The initial room test expected an arbitrary common return above 0.05. It ignored the damping coefficient. The replacement verifies exact first-return frame and level per model at 48 kHz.

A test-global allocator counted no allocations or frees on the tested render thread during five full rack swaps, arbitrarily sized 127-frame calls, resets and bypass handoff. This does not measure a driver, allocator activity on another thread or system scheduling. Synthetic 375 Hz input tested −12, −5, +7 and +12 semitone shifts (2.1 Hz tolerance through half-second positive zero crossing counts). The unity case reconstructed the reference after exactly 2,048 frames within 1e-5. Stereo opposite phase was preserved in the fixture. No commercial recording or protected material used.

Run `cargo test --release -p aurisail-dsp --test processing --locked callback_cost -- --ignored --nocapture` for the separate optimized library test. On this Mac 4,200 blocks included 200 warmups. At 48 kHz and 128 frames with 1 s stereo convolution, GraphicEQ, 15 bands, pitch, dynamics, room, custom nodes and periodic swaps, median compute took 0.0774 ms, p99 took 0.1685 ms and max took 0.1979 ms. Zero of 4,000 measurements exceeded the 2.6667 ms block deadline. This covers CPU work on an unpaced synthetic workload. It does not prove zero underruns on real hardware, end-to-end delay, worst-case IR performance or cross-platform guarantees.

## Worker ABI and delay after 3353da6

The 471,100-byte local Wasm library built on 2026-12-26 with no imports. Rust formatting, Clippy, 19 ordinary Rust tests and actionlint passed. The separate timing test is opt-in. Four Node tests ran the binary and deadline queue with generated samples. Confirmed bypass, invalid input, rate mismatches, decibel response, memory bounds, atomic impulse replacement, late or reordered replies, seek isolation, changed quanta, bounded pool and starvation handling. Corrected one expectation that counted channels separately. The meter counts invalid stereo frames.

Chrome headless ran a real worklet and worker, routed a constant 0.125 into a −6 dB processor and connected its analyzer through a zero gain destination. The analyzer and worker agreed near 0.062648. The delay report was 1,024 frames at 48 kHz. Reset while the source was active cleared output. No audio blocks were observed on the UI ports. This test is intentionally isolated from normal playback. It establishes neither physical device latency nor native driver behavior.

## Sound desk after 91b225d

2026-12-26, macOS ARM64, Chrome 159 headless, Node 24.14. Seven new unit tests cover preset hydration into the real Wasm library, dynamic gain validation, EQ text, malformed coefficients, output assignments, duplicate names, timeout and worker errors, preserving direct sound until activation, seek resets and teardown. Three UI scenarios exercise local activation with an isolated silent WAV, live pitch latency and recovery, EQ keyboard and drag gestures, portable export and import without reactivation, device reference retention, invalid DDC and silent filter rejection, local filter expiry, mobile settings, control reordering and demo storage isolation.

Initial visual review found narrow graph labels wrapping and axe reported accessible names missing the numeric values. Corrected both and rechecked desktop, mobile, EQ, dynamics, space and chain. Updated the trace validator to include the public worklet source root. The full local npm gate passed with 23 tools tests, 59 Vitest cases, 2,094/2,191 changed TS lines and 1,715/1,897 branch outcomes from the repository root. npm audit reported zero known advisories. All 30 Chrome scenarios passed. No claim about native audio, hardware changes, a physical browser, WebKit audio, screen-reader use or physical listening quality.

## Analysis after 3be15a5

The 8 kHz test revealed that using Nyquist as the top of a stretched log scale pushed 1 kHz onto the boundary of the treble group. Both browser and Rust paths now hold the bucket boundaries fixed and leave unavailable bins empty. Two Rust tests and seven targeted effect tests passed, including finite silence, 80 Hz transients, 8 kHz treble, narrow-band input, opposite stereo phase, six rates and irregular chunks. Clippy, TypeScript and lint passed. No driver input was used.

## Core Audio after 2eb64e2

2026-12-26 on Apple Silicon. Used SDK 27.3 and Clang with warnings treated as errors for arm64 and x86_64 macOS syntax. Cargo compiled the Apple adapter library on arm64. The separate Objective-C test passed ASan and UBSan with synthetic interleaved and planar buffers, silent cable returns, time discontinuities, null pointers, invalid byte counts and channel counts, a failing processor and disarmed callbacks. No real process enumeration, output, tap, aggregate, driver installation or system permission request. The Intel check is syntax only. Live mute restoration and device lifecycle still require testing with authorized sound.

## Controller after 625293e

Three Rust integration scenarios use a fake C driver with the real DSP callback on arm64 macOS. Verified bounded endpoint enumeration, stale or duplicate entries, rate and isolation failures, incomplete starts, stereo processing, bypass, updates, reset, revocation even after immediate reenable, bounded reporting under backpressure, transient stop failure followed by disarm and retry, and endpoint loss. Clippy passed including documented unsafe operations at the FFI boundary. The fake driver does not access the actual HAL.

## WASAPI source after c83b11d

The portable C++ clock bridge ran with Clang C++17 and ASan/UBSan on macOS ARM64. Generated stereo data preserved distinct channels across 12,000 output blocks with one frame of mismatch every 50 input blocks. Checked initial silence, forced underflow, oversized input and clear. The locked Rust workspace, lint and an ABI link check passed on macOS. This does not compile the Windows-only WASAPI translation unit. Windows SDK execution, hardware cable and process consent checks remain outstanding.

## Linux routing source after d47b543

On macOS ARM64, 2026-12-26, the C17 stereo graph test and C++17 clock test passed under ASan/UBSan. Graph cases remove every port and link, invert direction and channel, lose the hardware device, attach another source, duplicate outputs or leave the original dry path. A separate unrelated stream to the same hardware remains allowed. All 25 default Rust tests passed locally after enabling the Linux ABI and requiring the actual driver on supported builds. The opt-in DSP timing test remains separately reported above. actionlint 1.7.12 passed. Linux-only translation units and Windows SDK integration require their matching runners, with live servers and device tests separate.

## Native control thread after f98411b

On 2026-12-26, macOS ARM64, 32 Rust tests passed. Seven new controller cases use temporary local SQLite databases, original filter bytes and simulated hardware. Verified restart durability, per-output matching across PipeWire serial changes, simultaneous stale writes, corrupt and unknown schema rejection, redaction of hardware keys, native prompt rejection, invalidated prompts, expired choices, lost devices, lease expiry, cross-session stops, overlong impulses, stale changes and cleanup on drop. Fixed lower-hex formatting for the installed digest type, resolved the OS alias above the no-follow database path on macOS and changed empty command variants to strict structures after a negative test accepted trailing scan fields. Rechecked the sanitized portable C and C++ tests. Clippy, rustfmt, pattern and lock checks passed. npm audit reported no known vulnerabilities in its scope. The native host prompt and physical audio remain unverified.

## Device picker after c843f3e

On 2026-12-26 the private UI contract, updated diagnostics, simulation and arrow-key changes passed five TypeScript tests and two isolated Chrome flows. Verified a cable isolation acknowledgment, permission resets, output rate mismatch, profile save/forget, disabling analysis, reset, Stop from another tab, 355 × 600 layout and no native controls in web or demo. Reviewed desktop screenshots and fixed a wrapping disclosure icon, spacing, duplicate controls and a missing fixture favicon. The nine targeted audio and studio browser tests passed with automated accessibility scans after the fixes. `npm run quality` passed including 23 Node cases, 64 Vitest cases, 2,219/2,316 changed lines and 1,797/1,987 branch outcomes from the repository root. npm audit reported zero known advisories. This uses a simulated native port and measures the frontend, not device behavior. No device discovery or recording was requested.

## Platform CI, 1e347df

[Audio library run 51929533133](https://github.com/Xarber/Aurisail/actions/runs/51929533133) succeeded on 2026-12-26. Inspected job conclusions and logs. All four native targets reported 24 passing tests in DSP, signal analysis and audio-io, plus the intentionally separate opt-in timing benchmark. The ABI test requires all four driver symbols. The two Linux jobs also passed the sanitizer topology and clock tests. Standard runners only. The daemon, application UI, real drivers in operation, physical routing behavior, long playback and installation are outside this run.

| Job | Native rustc host |
| --- | --- |
| [Linux x64](https://github.com/Xarber/Aurisail/actions/runs/51929533133/job/160555232031) | x86_64-unknown-linux-gnu |
| [Linux ARM64](https://github.com/Xarber/Aurisail/actions/runs/51929533133/job/160555232027) | aarch64-unknown-linux-gnu |
| [Windows x64](https://github.com/Xarber/Aurisail/actions/runs/51929533133/job/160555232050) | x86_64-pc-windows-msvc |
| [Windows ARM64](https://github.com/Xarber/Aurisail/actions/runs/51929533133/job/160555232034) | aarch64-pc-windows-msvc |

### Impulse parser CI review after 10154ba

[Linux source quality](https://github.com/Xarber/Aurisail/actions/runs/51931837540) stopped on Clippy 1.100.0's collapsible-match check for a duplicate WAV payload. Local Clippy 1.101.0 did not report it. Replaced the side-effecting match arms for both format and data with explicit duplicate guards. Added regression cases with corrected RIFF sizes to ensure the duplicate checks themselves fail closed. Matched CI source checks to the local 1.101.0 tools without suppressing any lint. This only pins the CI toolchain, independently of the library manifest's minimum Rust version.

The [matching-tool rerun](https://github.com/Xarber/Aurisail/actions/runs/51932118721) passed for e3e7160 on ubuntu-latest. The logs show 39 regular Rust, 27 Node, 67 TypeScript and 34 browser tests passed. The opt-in optimized timing test remained separate. No device activation or application release build.
