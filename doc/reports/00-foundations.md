# AS-00 research and capability tests

2026-12-26 UTC on macOS ARM64, research revision 8699df2 with the probe sources in this change. This record closes the public research and prototype milestone only. The installer label does not reveal the private release delta.

| Check | Observed result | Boundary |
|---|---|---|
| Matrix integrity | 300 unique rows, 288 work candidates, 12 historical boundaries, source references resolved by `node scripts/trace.mjs --check` | References checked against the local register. Not proof of feature parity. |
| Core Audio | SDK 27.3 accepted process-specific stereo description, private flag, mute-while-tapped, aggregate keys and lifecycle symbols at deployment target 14.2 using Clang syntax-only | Did not start, mute, record, route or request permission. |
| Queue drift | Three rustc tests passed. At 48 kHz with 24,000 frames initial fill and 48,000 capacity, 0.75× and 1.25× crossed a boundary at 2,010 ms (10 ms steps). A matching producer kept balance for 600 simulated seconds. An impulse test found its expected 96-sample delay. | Synthetic simulation, no Spotify audio and no claim of real tempo control. |
| Browser | Chrome 159.0.8154.113 headless on loopback. WebGL 2 shader compiled. WebGPU compiled a fragment, reported invalid syntax and advertised timestamp queries. IndexedDB, Service Worker, XML and WebAuthn interfaces present. | No hardware frame-time, installation, login or native claim. |
| Host projection | An isolated track fixture allowed only selected fields. Missing, ad and restricted cases failed closed. | The installed Spotify client is beyond the documented range. Did not touch its settings, extensions or playback. |
| Control protocol | TypeScript 7.1.2 and four Vitest tests passed. Rejected extra fields, oversized input, binary data, out-of-range values, a stale track, unauthorized roles, replay, expiry and revocation. V8 measured 34/34 lines and 39/39 branches for the **protocol module only**. | Session logic tested without sockets. No claims of transport encryption or complete network security. |
| Dependency audit | The initial test-only jsdom 26 tree selected a vulnerable parse5. Changed to jsdom 29.1.1 with parse5 8.1.1 after checking the [advisory](https://github.com/advisories/GHSA-wp8c-jm64-5g84) and Node 24.14.0 engine range. Repeated npm audit returned zero findings. | npm advisory scan only. License review and release verification remain distinct. |

Reproduce on a prepared Mac using `npm ci`, `npm run probe`, `npm run typecheck`, `npm run coverage` and `npm run check:trace`. The probe uses already installed Chrome, Rust and Command Line Tools. No application builds or production changes were made.
