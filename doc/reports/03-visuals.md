# Visual checks

## Artwork and physical media displays

2026-12-26 on macOS ARM64, Chrome 159 and Node 24.14. Source on testing after dc1541b, including this change. Source quality passed with 19 tooling tests, 41 TypeScript cases, 1,300/1,393 lines and 1,218/1,352 branch outcomes in the measured TS set. No reported npm vulnerabilities. Unit coverage includes indexed storage and transforms. Browser decode was exercised through Playwright, outside that percentage.

Three Chrome artwork scenarios passed. A generated silent MP4 played with zero volume, default mute and current mute. Changing reduced motion replaced the video with a still. Reopening the file after reload retrieved the selected edition. Verified image dimensions of 1,254 and 192 after entering thumbnail mode. A 390 px viewport handled import rejection, logo background removal, recoloring, edit reopening, an artist-scope switch across two files and navigation to the artist page. A duplicate CSS selector hid the CD case after switching from vinyl. Namespaced it and verified both states by screenshot, plus radial seeking, keyboard input and closing. Axe checked selected states.

The isolated storage tests deliberately inserted a conflicting key to force an abort, checked the original record count and index revision, and rejected stale changes. The object URL test verified shared reads, unreferenced eviction and cancellation. It does not measure renderer memory. Remaining checks include host integration, large-library stress, device codecs, actual assistive technology and non-Chromium webviews.

## GPU backends

2026-12-26 on Chrome 159 after 3257bdf. Both Playwright backend cases passed in 1.7 seconds. WebGPU and WebGL 2 compiled and rendered all six recipes. Readbacks compared nonuniform pixels across the surface, then identical output before and after a discarded program and a deliberately invalid second line. A solid poster produced channel value 120 on both. Test environments without an adapter explicitly skip WebGPU.

Eight focused Vitest cases passed covering syntax budgets, translated source, transport and text slots, discontinuity resets, shared FFT bins, pixel ceilings, timing, fallback, resource disposal and device loss. Driver lifecycle events and a 1.282 ms sample used mock objects in unit tests. That duration does not measure a real GPU. One test initially assumed all recipes began with a scalar and now compares the actual mapped source line. A Promise helper unavailable at the project’s ES2023 library target was removed from the mock.

## Studio integration

2026-12-26 on Chrome 159, macOS ARM64, after ff3b331. All 26 browser cases passed in 23.3 s including the six visual cases. Checked line selection, invalid shader recovery, attribution, export, storage, removal, sample isolation, second-window compilation, renderer switching, animation, lyric and navigation surfaces, optional local frequency analysis using a silent WAV, motion changes and narrow light-mode import. The three compact studio tabs passed selected Axe checks at 360 × 720. Inspected full-size and narrow images. A headless Estuary sample read 30.0 fps and one WebGPU timestamp interval of 0.066 ms at 507 × 289. These observations do not establish device performance budgets.

Source quality passed, with 19 tooling tests, 52 Vitest cases, 1,834/1,930 measured TS lines, 1,548/1,714 branch outcomes and no reported npm vulnerabilities. Device orientation, actual nondefault audio devices, WebKit/CEF, multi-hour workloads, cross-device remote and native GPU integration remain separate. No real Spotify process or audio route used.
