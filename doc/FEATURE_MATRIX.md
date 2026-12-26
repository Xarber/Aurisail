# Feature matrix

Reviewed 2026-12-26. This is an inventory of public descriptions and the assignment, not a statement of implementation or exact parity. The [installer](https://chroma.pw/patch) advertised Chroma 1.3.0 for Spotify 9.2.8. The [release feed](https://github.com/skopevoj/spoti.pw/releases) yielded eight records, ending by version at 1.2.0. The public 1.3.0 announcement was locked beyond its title. The 1.1 delta, unpublished changes, coverage of individual 1.3 features and private code remain unknown. No binary, source from the restricted period, hosted catalog, licensed media or protected account was needed.

The historical survey used the 232 public commit subjects reachable at v0.21.1 (a08b38b9e293f0893e92ff7a9b7b9d92f903431a), that tag’s README, inventory, test descriptions and changelog, every available release body, current README and the named public pages. Repeated entries, cosmetic fixes and renames are consolidated by user behavior. An earlier mention does not imply a feature survived later revisions. For example, R22 explicitly removed the old DSP dependency. J alone is evidence about the third-party tool only. The matrix treats a specific band count, implementation strategy or desktop extrapolation conservatively as proposed where the sources only show the general capability.

**Reading a row** — History means documented in a historical source or current README. Site means advertised or described on a live public page without an inferred introduction date. Proposed means requested for desktop, including UADS. Boundary rows are unimplemented by design or research gaps. A source link points to a document or release, not to an implementation to reuse. Platform, feasibility, dependency and rights describe the independent target. See [dependency review](DEPENDENCIES.md) for conditions.

- **D** covers macOS arm64/x86_64, Windows x64 (ARM64 where viable) and Linux x64/ARM64. **DP** adds the browser PWA. **M**, **W** and **L** limit a row to the named OS. **Apple** indicates a separate Apple device. **Ref** is research only.
- **P** looks portable. **A** depends on capabilities, consent or legitimate data access. **OS** needs platform-specific support. **R** needs external access or further research. **X** excludes implementation.
- [Open work](UNIMPLEMENTED.md) tracks missing capabilities. [To check](TO_CHECK.md) tracks implemented behavior awaiting manual verification. [Ledger](ACTIVE_TASKS.md) records evidence and blockers. The matrix remains stable across changes in implementation status.

## Sources

- [E](https://github.com/skopevoj/spoti.pw/commits/v0.21.1/) — Early history through v0.21.1 (232 commit headings)
- [H](https://github.com/skopevoj/spoti.pw/blob/v0.21.1/CHANGELOG.md) — v0.18.0–0.21.1 release history
- [G](https://github.com/skopevoj/spoti.pw/blob/v0.21.1/docs/tweaks.md) — v0.21.1 layer and feature inventory (GPL era)
- [G0](https://github.com/skopevoj/spoti.pw/tree/v0.21.1) — v0.21.1 platform and build requirements
- [D](https://github.com/skopevoj/spoti.pw/blob/v0.21.1/harness/jamesdsp/README.md) — v0.21.1 DSP test descriptions
- [D1](https://github.com/skopevoj/spoti.pw/blob/v0.21.1/harness/jamesdsp-page/README.md) — v0.21.1 DSP controls and imports
- [J](https://github.com/Audio4Linux/JDSP4Linux#readme) — JamesDSP upstream capabilities, only corroborating context
- [R22](https://github.com/skopevoj/spoti.pw/releases/tag/v0.22.0) — Release notes v0.22.0
- [R23](https://github.com/skopevoj/spoti.pw/releases/tag/v0.23.0-beta) — Release notes v0.23.0-beta
- [R50](https://github.com/skopevoj/spoti.pw/releases/tag/v0.50.0) — Release notes v0.50.0
- [R51b](https://github.com/skopevoj/spoti.pw/releases/tag/v0.51.0-beta.1) — Release notes v0.51.0-beta.1
- [R51](https://github.com/skopevoj/spoti.pw/releases/tag/v0.51.0) — Release notes v0.51.0
- [B1](https://github.com/skopevoj/spoti.pw/releases/tag/v1.0.0-beta.1) — Release notes v1.0.0-beta.1
- [B2](https://github.com/skopevoj/spoti.pw/releases/tag/v1.0.0-beta.2) — Release notes v1.0.0-beta.2
- [R12](https://github.com/skopevoj/spoti.pw/releases/tag/v1.2.0) — Release notes v1.2.0
- [M](https://github.com/skopevoj/spoti.pw/blob/031be5df5f3bf26ee40dfbaf43b6d5c4eaed1716/README.md) — Maintainer README at observed revision
- [C](https://chroma.pw/) — Public feature page
- [T](https://chroma.pw/terms) — Terms, 30 November 2026
- [P](https://chroma.pw/privacy) — Privacy, 22 December 2026
- [I](https://chroma.pw/patch) — Installer version label
- [F](https://www.patreon.com/cw/chromapw) — Public post title, 17 December (body locked)
- [S](https://spicetify.app/docs/development/api-wrapper/methods/player) — Spicetify Player contract
- [X](https://www.spotify.com/us/legal/user-guidelines/) — Spotify client guidelines
- [Z](https://developer.spotify.com/policy) — Spotify developer policy
- [A](https://developer.apple.com/documentation/coreaudio/capturing-system-audio-with-core-audio-taps) — Apple process taps
- [W](https://learn.microsoft.com/en-us/samples/microsoft/windows-classic-samples/applicationloopbackaudio-sample/) — Windows application loopback
- [L](https://docs.pipewire.org/page_tutorial7.html) — PipeWire realtime filters
- [N](https://support.spotify.com/cg-en/article/tracks-transitions/) — Native Spotify transitions
- [U](IMPLEMENTATION_QUEUE.md) — Assignment groups 1–12, platform and audio constraints
- [Q](../AGENTS.md) — Development standards and delivery gates

## Interface and player · AS-01

| ID | Capability | Origin | Source | Target | Feasibility | Needs | Rights or constraint |
|---|---|---|---|---|---|---|---|
| UI-01 | Optional glass appearance with a native-look fallback | History | [G][G] [H][H] | DP | P | React + scoped CSS | Original |
| UI-02 | Separate design settings for legacy and customized views | History | [G][G] [H][H] | DP | P | React + scoped CSS | Original |
| UI-03 | True-black AMOLED surfaces | History | [G][G] [H][H] | DP | P | React + scoped CSS | Original |
| UI-04 | Accent palette across screens | History | [G][G] [R50][R50] | DP | P | React + scoped CSS | Original |
| UI-05 | App-wide font choice | History | [R50][R50] [M][M] | DP | A | font loader | Licensed font |
| UI-06 | Alternate application icons | History | [R50][R50] [R12][R12] | D | OS | desktop shell | Original icon |
| UI-07 | Glass opacity | Site | [C][C] | DP | P | React + scoped CSS | Original |
| UI-08 | Automatic accent and plain black backdrop | History | [B1][B1] | DP | P | React + scoped CSS | Original |
| UI-09 | Plain or circled selection marks | History | [R51b][R51b] | DP | P | React + scoped CSS | Original |
| UI-10 | Playing-art accents on Home and Library | History | [R51b][R51b] [R12][R12] | DP | A | palette sampler | Asset rights |
| UI-11 | Entity colors from dominant artwork | History | [R23][R23] | DP | A | palette sampler | Asset rights |
| UI-12 | Home shelves, tinted shortcuts and recommendations | History | [G][G] [R12][R12] | D | A | host navigation | Host terms |
| UI-13 | Larger Home top picks and DJ player styling | History | [R51b][R51b] | D | A | host metadata | Host terms |
| UI-14 | Browse categories and custom Search header | History | [G][G] | D | A | host navigation | Host terms |
| UI-15 | Search as you type with top-result colors | History | [R12][R12] | D | A | search adapter | Host terms |
| UI-16 | Library art rows, filters, sort and search | History | [G][G] [H][H] | D | A | library adapter | Host terms |
| UI-17 | Playlist and Liked Songs headers and controls | History | [G][G] [R12][R12] | D | A | playlist context | Host terms |
| UI-18 | Playlist sort and Mix in context actions | History | [G][G] [H][H] | D | A | native actions | No forced flags |
| UI-19 | Find within a playlist | History | [R22][R22] | D | A | playlist rows | Host terms |
| UI-20 | Album or single page with track rows and date | History | [G][G] [R12][R12] | D | A | album metadata | Host terms |
| UI-21 | Unreleased album countdown | History | [R12][R12] | D | A | confirmed release time | Host terms |
| UI-22 | Artist header, photo, popular and liked songs | History | [G][G] [R12][R12] [C][C] | D | A | artist metadata | Host terms |
| UI-23 | Follow and add-to-library feedback | History | [R22][R22] | D | A | host library | No silent changes |
| UI-24 | Creator navigation with artist and owner photos | History | [H][H] [R50][R50] | D | A | host context | Asset rights |
| UI-25 | Save and native download progress affordances | History | [H][H] [R50][R50] | D | R | native client | No audio downloads |
| UI-26 | Now Playing screen with large cover and context actions | History | [G][G] [R12][R12] | DP | P | React + scoped CSS | Original |
| UI-27 | Unified background, shader and cover chooser | History | [R12][R12] | DP | P | React + scoped CSS | Original |
| UI-28 | Player context menu and pinned entity actions | History | [H][H] [R50][R50] | D | A | host action API | Host terms |
| UI-29 | Mini-to-full player expansion with artwork continuity | History | [H][H] [R50][R50] | DP | P | React + scoped CSS | Original |
| UI-30 | Interactive drag to expand or dismiss | History | [B1][B1] | DP | P | React + scoped CSS | Original |
| UI-31 | Side-by-side and cinema player arrangements | History | [R12][R12] | DP | P | React + scoped CSS | Original |
| UI-32 | Wide display with lyrics beside artwork | History | [B2][B2] | DP | P | React + scoped CSS | Original |
| UI-33 | Tap or drag to seek | History | [R50][R50] | DP | A | player transport | Host restrictions |
| UI-34 | Playback, repeat, shuffle and volume controls | History | [G][G] [R51b][R51b] | DP | A | player transport | Host restrictions |
| UI-35 | Output indicator and device chooser | History | [R12][R12] [H][H] | D | A | Connect UI | Host terms |
| UI-36 | Queue with next items and selection | History | [G][G] [B2][B2] | D | A | host queue | Host restrictions |
| UI-37 | Hide optional cards, device, video or artist labels | History | [R50][R50] [H][H] | DP | A | scoped preferences | Never ads or safety UI |
| UI-38 | Page-specific section visibility and gradients | History | [G][G] [R50][R50] | DP | P | React + scoped CSS | Original |
| UI-39 | Custom tabs with order, label, icon and destination | History | [G][G] [R50][R50] | DP | A | validated navigation | Original icons |
| UI-40 | Hide tab labels but retain accessible names | History | [H][H] | DP | P | React + scoped CSS | Original |
| UI-41 | Integrated mini player with configurable buttons | History | [R23][R23] [R50][R50] | DP | P | React + scoped CSS | Original |
| UI-42 | Collapse navigation on scroll and restore on reverse | History | [R50][R50] | DP | P | React + scoped CSS | Original |
| UI-43 | Long press Home to open settings | History | [H][H] | DP | P | React + scoped CSS | Original |
| UI-44 | Grouped settings and dependent controls | History | [G][G] [R50][R50] | DP | P | React + scoped CSS | Original |
| UI-45 | Settings text search | History | [B1][B1] | DP | P | React + scoped CSS | Original |
| UI-46 | Live previews, visual presets and new-option hints | History | [B2][B2] | DP | P | React + scoped CSS | Original |
| UI-47 | Localization (upstream reports ten languages) | History | [M][M] | DP | A | locale catalogs | Original translations |
| UI-48 | Keyboard shortcuts | History | [B2][B2] | DP | P | React + scoped CSS | Original |
| UI-49 | Configurable double-tap gesture zones | History | [G][G] | DP | P | React + scoped CSS | Original |
| UI-50 | Artist block list with guarded automatic skip | History | [G][G] | D | A | host transport | Tracks only, obey restrictions |
| UI-51 | Track-level block list | Proposed | [U][U] | D | A | host transport | Tracks only, obey restrictions |
| UI-52 | Sleep timer that pauses playback | History | [G][G] [R12][R12] | DP | A | clock and transport | No wake or plan changes |
| UI-53 | Screen readers, focus, scaling and reduced motion | Proposed | [U][U] [Q][Q] | DP | P | React + scoped CSS | Original |
| UI-54 | Responsive layout and interruptible transitions | Proposed | [U][U] | DP | P | React + scoped CSS | Original |
| UI-55 | Spicetify extension lifecycle and teardown | Proposed | [U][U] [S][S] | D | A | public wrapper | External install |
| UI-56 | Shared Tauri shell with native startup | Proposed | [U][U] | D | OS | Tauri 2 | MIT or Apache |

## Lyrics and language · AS-02

| ID | Capability | Origin | Source | Target | Feasibility | Needs | Rights or constraint |
|---|---|---|---|---|---|---|---|
| LY-01 | Untimed static text | History | [H][H] | DP | P | timed text engine | Authorized text |
| LY-02 | Line-synchronized display | History | [H][H] | DP | P | timed text engine | Authorized text |
| LY-03 | Word timing and progressive highlighting | History | [H][H] [G][G] | DP | P | timed text engine | Authorized text |
| LY-04 | Syllable timing | History | [H][H] [C][C] | DP | P | timed text engine | Authorized text |
| LY-05 | Estimated subdivisions inside line timings | History | [G][G] | DP | P | labeled estimator | Never present as measured |
| LY-06 | Concurrent vocal lines | History | [G][G] [H][H] | DP | P | timed text engine | Authorized text |
| LY-07 | Duet sides and backing voices | History | [G][G] | DP | P | timed text engine | Authorized text |
| LY-08 | Instrumental intervals with animated progress | History | [H][H] [G][G] | DP | P | timed text engine | Authorized text |
| LY-09 | Right-to-left layout and highlighting | History | [G][G] [H][H] | DP | P | timed text engine | Authorized text |
| LY-10 | CJK text and timing | History | [H][H] [C][C] | DP | P | timed text engine | Authorized text |
| LY-11 | Translation tracks and target language | History | [G][G] [B1][B1] | DP | P | timed text engine | Authorized text |
| LY-12 | Per-line pronunciation and word readings | History | [H][H] [B1][B1] | DP | P | timed text engine | Authorized text |
| LY-13 | Romanization | Site | [C][C] [M][M] | DP | P | timed text engine | Authorized text |
| LY-14 | Furigana above base text | Site | [C][C] [M][M] | DP | P | timed text engine | Authorized text |
| LY-15 | On-demand translation via external service | History | [R50][R50] [P][P] | DP | R | provider agreement | No unconsented uploads |
| LY-16 | Translation suppression for matching language | History | [R50][R50] | DP | P | timed text engine | Authorized text |
| LY-17 | Genius artist and community annotations | History | [R22][R22] [C][C] | DP | A | authorized Genius access | Attribution and permission |
| LY-18 | Ordered sources and automatic fallback | History | [G][G] [H][H] | DP | P | timed text engine | Authorized text |
| LY-19 | Choose best timing and retry transient failures | History | [G][G] [H][H] | DP | P | timed text engine | Authorized text |
| LY-20 | Track-specific source override and timing calibration | History | [R12][R12] | DP | P | timed text engine | Authorized text |
| LY-21 | Musixmatch synchronized text | History | [G][G] [P][P] | DP | R | licensed API | No token borrowing |
| LY-22 | LRCLIB line timing fallback | History | [G][G] [H][H] | DP | A | opt-in service | Service and work rights |
| LY-23 | NetEase rich timing | History | [G][G] [H][H] | DP | R | authorized API | No private access |
| LY-24 | Spicy Lyrics timing | History | [G][G] [R23][R23] | DP | R | developer agreement | No Spotify credentials |
| LY-25 | BiniLyrics and Unison TTML supply | History | [G][G] | DP | R | authorized API | No scraping |
| LY-26 | KuGou and QQ Music sources | History | [B1][B1] | DP | R | authorized API | Regional licenses |
| LY-27 | Built-in lyrics alongside external sources | History | [G][G] | DP | A | permitted host API | No interception |
| LY-28 | Local-file lyrics matching | History | [R50][R50] | DP | P | timed text engine | Authorized text |
| LY-29 | Offline cache with deletion | History | [B1][B1] | DP | A | storage policy | Per-provider rights |
| LY-30 | Prefetch next lyrics and artwork | History | [R51b][R51b] | DP | A | queue and licensed cache | Opt-in lookup |
| LY-31 | Community timing contributions | Site | [P][P] | DP | R | moderated server | Publishing rights |
| LY-32 | Local LRC and enhanced LRC import | Proposed | [U][U] | DP | P | timed text engine | Authorized text |
| LY-33 | Local TTML file import | Proposed | [U][U] [G][G] | DP | P | safe XML subset | No external entities |
| LY-34 | AMLL renderer evaluation and interchange | Proposed | [U][U] | DP | P | AMLL core | AGPL-3.0-only |
| LY-35 | Glow, lift and long-syllable animation | History | [H][H] [R50][R50] | DP | P | timed text engine | Authorized text |
| LY-36 | Focused line blur and scroll tracking | History | [G][G] [C][C] | DP | P | timed text engine | Authorized text |
| LY-37 | Manual scroll with resume | History | [E][E] [G][G] | DP | P | timed text engine | Authorized text |
| LY-38 | Click line to seek | Site | [C][C] [G][G] | DP | A | transport | Host restrictions |
| LY-39 | Style presets, type scale and live controls | Site | [C][C] [R50][R50] | DP | P | timed text engine | Authorized text |
| LY-40 | Compact current line below cover | History | [B2][B2] [H][H] | DP | P | timed text engine | Authorized text |
| LY-41 | Full-screen or landscape lyrics with fading controls | History | [R50][R50] [C][C] | DP | P | timed text engine | Authorized text |
| LY-42 | Return to player via cover | History | [R50][R50] | DP | P | timed text engine | Authorized text |
| LY-43 | Detachable lyrics window | Proposed | [U][U] | DP | A | popup or native window | User gesture |
| LY-44 | Lyrics-specific effects | Site | [C][C] | DP | A | shader runtime | Original shaders |

## Artwork and metadata · AS-03

| ID | Capability | Origin | Source | Target | Feasibility | Needs | Rights or constraint |
|---|---|---|---|---|---|---|---|
| AR-01 | Alternate-edition artwork selection | History | [R12][R12] | DP | A | local asset store | Authorized assets |
| AR-02 | Local static art override per track or album | History | [R12][R12] [T][T] | DP | A | local asset store | Authorized assets |
| AR-03 | Muted local animated covers | History | [R12][R12] [T][T] | DP | A | local asset store | Authorized assets |
| AR-04 | Motion covers in Home, Search, mini player and entity pages | History | [R12][R12] | DP | A | local asset store | Authorized assets |
| AR-05 | Artist video artwork | History | [R12][R12] | DP | A | local asset store | Authorized assets |
| AR-06 | Provider animation or Canvas when available | History | [R50][R50] [R22][R22] | DP | R | rights-cleared provider | No service scraping |
| AR-07 | Custom album logo | History | [R12][R12] | DP | A | local asset store | Authorized assets |
| AR-08 | Custom artist logo | History | [R12][R12] | DP | A | local asset store | Authorized assets |
| AR-09 | Moving logos | History | [R12][R12] | DP | A | local asset store | Authorized assets |
| AR-10 | Background removal | History | [R12][R12] | DP | A | local asset store | Authorized assets |
| AR-11 | Trim, resize and recolor logos | History | [R12][R12] | DP | A | local asset store | Authorized assets |
| AR-12 | Interactive compact disc and case | History | [M][M] [C][C] | DP | P | CSS and pointer input | Original art |
| AR-13 | Spinning vinyl display | Site | [C][C] | DP | P | CSS and pointer input | Original art |
| AR-14 | Fluid blurred artwork backgrounds | History | [R50][R50] | DP | A | local asset store | Authorized assets |
| AR-15 | Edge-to-edge motion with control scrims | History | [R50][R50] | DP | A | local asset store | Authorized assets |
| AR-16 | Custom photo and square animated artwork | History | [B1][B1] | DP | A | local asset store | Authorized assets |
| AR-17 | Metadata overrides for local title, artist, album and cover | History | [R50][R50] | DP | A | local asset store | Authorized assets |
| AR-18 | Decode budget, caching and low-data preference | History | [R51b][R51b] [R50][R50] | DP | A | local asset store | Authorized assets |
| AR-19 | Asset eviction, size checks and invalid-file recovery | Proposed | [U][U] | DP | A | local asset store | Authorized assets |
| AR-20 | Community artwork and logo sharing | History | [R12][R12] [T][T] | DP | R | moderation and consent | Creator rights |

## Shader engine · AS-03

| ID | Capability | Origin | Source | Target | Feasibility | Needs | Rights or constraint |
|---|---|---|---|---|---|---|---|
| FX-01 | Real-time Now Playing background | Site | [C][C] [R51][R51] | DP | P | shader renderer | Original shader code |
| FX-02 | Per-track random choice and direct selection | Site | [C][C] | DP | P | shader renderer | Original shader code |
| FX-03 | Tunable parameters | Site | [C][C] | DP | P | shader renderer | Original shader code |
| FX-04 | Lyric-driven graphics and kinetic type | Site | [C][C] [B2][B2] | DP | A | timed text | Authorized text |
| FX-05 | Lyric surface shader presets | Site | [C][C] | DP | P | shader renderer | Original shader code |
| FX-06 | Navigation background shaders | History | [R12][R12] | DP | P | shader renderer | Original shader code |
| FX-07 | Browser WGSL authoring | Site | [C][C] | DP | P | shader renderer | Original shader code |
| FX-08 | Live compiler feedback and preview | Site | [C][C] | DP | A | WebGPU compiler | Bound code exposure |
| FX-09 | Frame and uniform remote inspection | Site | [C][C] | DP | A | paired debug channel | Consent, no credentials |
| FX-10 | Time, delta, playing, position and progress uniforms | Site | [C][C] | DP | P | shader renderer | Original shader code |
| FX-11 | Palette uniforms | Site | [C][C] | DP | P | shader renderer | Original shader code |
| FX-12 | Motion and orientation input | Site | [C][C] | DP | OS | sensor or pointer | Permission |
| FX-13 | Frame time, FPS and target scale | Site | [C][C] | DP | P | shader renderer | Original shader code |
| FX-14 | GPU timing | Site | [C][C] | DP | A | timestamp queries | Report unavailable hardware |
| FX-15 | Adaptive resolution and scale controls | Site | [C][C] | DP | P | shader renderer | Original shader code |
| FX-16 | Artwork texture sampling | Site | [C][C] | DP | A | safe decode | Authorized assets |
| FX-17 | Bass and beat reactivity | Site | [C][C] [G][G] | D | A | local analysis | Consented test audio only |
| FX-18 | Spectrum bins and smoothing | Proposed | [U][U] | D | A | local analysis | No PCM transport |
| FX-19 | Versioned shader manifests | Proposed | [U][U] | DP | P | shader renderer | Original shader code |
| FX-20 | Independent shader collection | Proposed | [U][U] | DP | P | shader renderer | Original shader code |
| FX-21 | WebGL fallback | Proposed | [U][U] | DP | A | WebGL 2 | No remote programs |
| FX-22 | Native wgpu fallback | Proposed | [U][U] | D | OS | wgpu | MIT or Apache |
| FX-23 | Sandboxed diagnostics and last-good fallback | Proposed | [U][U] | DP | A | validation and budgets | Local untrusted input |

## Local sound · AS-04

| ID | Capability | Origin | Source | Target | Feasibility | Needs | Rights or constraint |
|---|---|---|---|---|---|---|---|
| AU-01 | Master bypass with no processing | History | [G][G] [D][D] | D | P | Rust DSP | Independently implemented |
| AU-02 | Post-gain | History | [D][D] | D | P | Rust DSP | Independently implemented |
| AU-03 | Output limiter | History | [D][D] [C][C] | D | P | Rust DSP | Independently implemented |
| AU-04 | Compressor | Proposed | [U][U] | D | P | Rust DSP | Independently implemented |
| AU-05 | Multiband compander | Site | [C][C] | D | P | Rust DSP | Independently implemented |
| AU-06 | Bass boost | History | [D][D] [C][C] | D | P | Rust DSP | Independently implemented |
| AU-07 | Fifteen-band equalizer | Proposed | [U][U] [D][D] | D | P | Rust DSP | Independently implemented |
| AU-08 | GraphicEQ text import | History | [D1][D1] | D | P | Rust DSP | Independently implemented |
| AU-09 | Parametric bands | Proposed | [U][U] [J][J] | D | P | Rust DSP | Independently implemented |
| AU-10 | Interactive frequency response and band editing | Site | [C][C] [D1][D1] | DP | P | shared filter model | Original UI |
| AU-11 | AutoEq-compatible headphone corrections | Site | [C][C] [R50][R50] | D | A | text importer | User-cleared data |
| AU-12 | Convolution | Site | [C][C] [J][J] | D | P | Rust DSP | Independently implemented |
| AU-13 | Impulse response import and validation | History | [G][G] [D][D] | D | A | bounded IR reader | Licensed filter files |
| AU-14 | ViPER DDC preset compatibility | History | [D][D] | D | A | bounded coefficient reader | No bundled presets |
| AU-15 | Programmable effects | History | [D][D] | D | A | restricted DSP graph | No Liveprog execution |
| AU-16 | Room and reverb controls | History | [D][D] [R50][R50] | D | P | Rust DSP | Independently implemented |
| AU-17 | Stereo widening | Proposed | [U][U] [J][J] | D | P | Rust DSP | Independently implemented |
| AU-18 | Crossfeed | Proposed | [U][U] [J][J] | D | P | Rust DSP | Independently implemented |
| AU-19 | Tube saturation | Proposed | [U][U] [J][J] | D | P | Rust DSP | Independently implemented |
| AU-20 | Channel balance for each output | History | [R12][R12] | D | P | Rust DSP | Independently implemented |
| AU-21 | Distinct output device profiles | Proposed | [U][U] | D | OS | stable output identity | Local IDs |
| AU-22 | Independent pitch shift with unchanged source rate | History | [R50][R50] | D | A | streaming pitch shifter | Local rights |
| AU-23 | Preset creation and application | History | [R51b][R51b] | D | P | Rust DSP | Independently implemented |
| AU-24 | Versioned audio preset import and export | Proposed | [U][U] | D | P | Rust DSP | Independently implemented |
| AU-25 | Spatial effects | History | [R50][R50] | D | A | spatial processing | No object metadata assumed |
| AU-26 | Live parameter updates, rate changes and transition reset | History | [G][G] [D][D] | D | P | Rust DSP | Independently implemented |
| AU-27 | Latency, underrun and processing diagnostics | Proposed | [U][U] | D | P | Rust DSP | Independently implemented |
| AU-28 | Core Audio process tap | Proposed | [U][U] [A][A] | M | OS | macOS 14.2+ HAL | Consent, reversible routing |
| AU-29 | Private aggregate and Core Audio output | Proposed | [U][U] [A][A] | M | OS | HAL and output stream | No global output change |
| AU-30 | Optional BlackHole input endpoint | Proposed | [U][U] | M | OS | existing virtual device | No bundled driver |
| AU-31 | WASAPI per-app route and render | Proposed | [U][U] [W][W] | W | OS | Windows audio client | Dedicated route and consent |
| AU-32 | Optional virtual endpoints | Proposed | [U][U] [W][W] | W | OS | installed endpoint | No blanket capture |
| AU-33 | PipeWire filter node | Proposed | [U][U] [L][L] | L | OS | libpipewire | Consent, selected stream |
| AU-34 | WirePlumber routing and teardown | Proposed | [U][U] [L][L] | L | OS | session policy | No global graph edits |
| AU-35 | Optional PulseAudio path | Proposed | [U][U] | L | OS | user-assigned endpoint | Exclude monitor mix |
| AU-36 | Local ephemeral audio with fail-safe shutdown | Proposed | [U][U] | D | OS | session owner | No storage or transmission |

## Sing and playback-rate investigation · AS-05

| ID | Capability | Origin | Source | Target | Feasibility | Needs | Rights or constraint |
|---|---|---|---|---|---|---|---|
| SG-01 | Real-time voice isolation | History | [R23][R23] [R50][R50] | D | A | local separation | Cleared weights and input |
| SG-02 | Adjustable lead vocal level | History | [R50][R50] | D | A | local separation | Cleared weights and input |
| SG-03 | Instrumental and vocal-only extremes | History | [R23][R23] [R50][R50] | D | A | local separation | Cleared weights and input |
| SG-04 | Lightweight and high-quality models | History | [R51b][R51b] | D | A | local separation | Cleared weights and input |
| SG-05 | Model transfer and download progress | Site | [P][P] [R23][R23] | D | A | local separation | Cleared weights and input |
| SG-06 | Verified model identity, shape, size and digest | Proposed | [U][U] | D | A | local separation | Cleared weights and input |
| SG-07 | Voice placement in the stereo field | Site | [C][C] | D | A | local separation | Cleared weights and input |
| SG-08 | Reset on seek, replay, previous and track change | History | [R51][R51] | D | A | local separation | Cleared weights and input |
| SG-09 | Thermal and memory pressure handling | History | [R50][R50] | D | OS | platform load monitor | Never suppress OS safeguards |
| SG-10 | Latency alignment between dry path, stems and UI | Proposed | [U][U] | D | A | local separation | Cleared weights and input |
| SG-11 | ONNX Runtime session | Proposed | [U][U] | D | A | platform execution provider | MIT plus model rights |
| SG-12 | Sustained tempo change with stable key | History | [R50][R50] | D | R | upstream rate control | No audio extraction |
| SG-13 | Pitch coupled to source speed | History | [R50][R50] | D | R | source-controlled playback | No forced speed |
| SG-14 | Temporary faster play while holding artwork | History | [R50][R50] | D | R | authorized rate control | No buffer substitution |
| SG-15 | AutoMix with native transition fallback | Site | [T][T] [R51][R51] [N][N] | D | R | official client feature | No plan changes |

## System integration · AS-06

| ID | Capability | Origin | Source | Target | Feasibility | Needs | Rights or constraint |
|---|---|---|---|---|---|---|---|
| OS-01 | macOS menu bar transport | Proposed | [U][U] | M | OS | native tray | User enabled |
| OS-02 | Windows tray and taskbar controls | Proposed | [U][U] | W | OS | shell tray and taskbar | User enabled |
| OS-03 | Linux MPRIS controls | Proposed | [U][U] | L | OS | session D-Bus | User enabled |
| OS-04 | Floating compact transport and queue | History | [G][G] [R50][R50] | D | OS | desktop service | User-enabled platform APIs |
| OS-05 | Floating lyric widget with next line | History | [G][G] [C][C] | D | OS | desktop service | User-enabled platform APIs |
| OS-06 | Live Activity and Dynamic Island equivalent | History | [G][G] [R50][R50] | D | OS | desktop overlays | No claim of iOS APIs |
| OS-07 | Themed current-line lock-screen presentation | Site | [C][C] | D | OS | desktop overlay | No lock-screen replacement |
| OS-08 | Animated cover or lyric mode on lock screen | History | [R22][R22] [R50][R50] | D | OS | public media API | Authorized assets only |
| OS-09 | Home widget or desktop equivalent | History | [H][H] | D | OS | desktop service | User-enabled platform APIs |
| OS-10 | Watch, CarPlay and StandBy extensions | History | [R50][R50] | Apple | R | separate Apple targets | Outside desktop delivery |
| OS-11 | Siri and Shortcuts actions | History | [B1][B1] | M | OS | App Intents | User authorization |
| OS-12 | AirPods nod/shake and calibration | History | [R50][R50] | M | R | authorized motion API | No sensor inference |
| OS-13 | Adjustable tactile feedback for controls | History | [G][G] | D | OS | desktop service | User-enabled platform APIs |
| OS-14 | Beat and bass patterns, intensity and background behavior | History | [G][G] [R50][R50] | D | OS | local envelope and haptics | Opt-in, no PCM |
| OS-15 | Optional sensor gestures | Proposed | [U][U] | D | OS | platform sensor | Explicit permission |
| OS-16 | Global transport shortcuts | Proposed | [U][U] | D | OS | shortcut registration | Handle conflicts |
| OS-17 | Prevent sleep while reading lyrics | History | [B2][B2] | DP | A | wake lock | Release on exit |
| OS-18 | Second monitor full-screen output | Proposed | [U][U] | DP | A | window APIs | User-selected display |
| OS-19 | Preserve Connect discovery and handoff | History | [R23][R23] | D | A | existing client | No traffic interception |

## Podcasts · AS-06

| ID | Capability | Origin | Source | Target | Feasibility | Needs | Rights or constraint |
|---|---|---|---|---|---|---|---|
| PO-01 | Show page | History | [R12][R12] | DP | A | episode context | Host and publisher rights |
| PO-02 | Episode page | History | [R12][R12] | DP | A | episode context | Host and publisher rights |
| PO-03 | Dedicated player | History | [R12][R12] | DP | A | episode context | Host and publisher rights |
| PO-04 | Episode speed selection | History | [R12][R12] | DP | A | source-supported rate | No music speed inference |
| PO-05 | Fifteen-second skips | History | [R12][R12] | DP | A | episode context | Host and publisher rights |
| PO-06 | Episode sleep timer | History | [R12][R12] | DP | A | episode context | Host and publisher rights |
| PO-07 | Chapter navigation | History | [R12][R12] | DP | A | episode context | Host and publisher rights |
| PO-08 | Transcript import or authorized retrieval | History | [R12][R12] | DP | A | episode context | Host and publisher rights |
| PO-09 | Episode queue | History | [R12][R12] | DP | A | episode context | Host and publisher rights |

## Remote viewing and control · AS-06

| ID | Capability | Origin | Source | Target | Feasibility | Needs | Rights or constraint |
|---|---|---|---|---|---|---|---|
| RP-01 | Laptop player | History | [B1][B1] [C][C] | DP | P | authenticated channel | No audio or credentials |
| RP-02 | TV and full-screen layouts | Site | [C][C] | DP | P | authenticated channel | No audio or credentials |
| RP-03 | Mobile layouts and installable PWA | Proposed | [U][U] | DP | P | authenticated channel | No audio or credentials |
| RP-04 | Now playing, timing and transport state | Site | [C][C] | DP | P | authenticated channel | No audio or credentials |
| RP-05 | Shared cover and motion | Site | [C][C] | DP | A | permitted asset share | Redistribution rights |
| RP-06 | Synchronized remote text | Site | [C][C] | DP | A | licensed timed text | Explicit sharing rights |
| RP-07 | Default read-only link | Site | [C][C] | DP | P | authenticated channel | No audio or credentials |
| RP-08 | Opt-in control grant and revocation | Site | [C][C] | DP | P | authenticated channel | No audio or credentials |
| RP-09 | Local network hosting without a public server | Proposed | [U][U] | DP | A | trusted HTTPS and WSS | Explicit share |
| RP-10 | Optional self-hosted relay | Proposed | [U][U] | DP | A | self-hosted service | Encrypted session |
| RP-11 | Session expiry, reconnect and replay handling | Proposed | [U][U] | DP | P | authenticated channel | No audio or credentials |
| RP-12 | Ensure audio stays entirely on host | Proposed | [U][U] | DP | P | authenticated channel | No audio or credentials |

## Community Workshop · AS-07

| ID | Capability | Origin | Source | Target | Feasibility | Needs | Rights or constraint |
|---|---|---|---|---|---|---|---|
| WS-01 | Independent package schema | Proposed | [U][U] | DP | P | validated package format | Creator permission |
| WS-02 | Player shader collections | Site | [C][C] [R51][R51] | DP | P | validated package format | Creator permission |
| WS-03 | Lyric shader collections | Site | [C][C] [T][T] | DP | P | validated package format | Creator permission |
| WS-04 | Widget or lock-screen styles | Site | [T][T] [C][C] | DP | P | validated package format | Creator permission |
| WS-05 | Audio presets | History | [R51][R51] | DP | P | validated package format | Creator permission |
| WS-06 | Headphone profiles | History | [R51][R51] | DP | A | filter importer | Cleared curves |
| WS-07 | Font packages | History | [R51][R51] | DP | A | font validator | Redistributable fonts |
| WS-08 | Artwork and logo packages | Site | [T][T] [R12][R12] | DP | A | asset validator | Redistributable media |
| WS-09 | Themes and layouts | Proposed | [U][U] | DP | P | validated package format | Creator permission |
| WS-10 | Search and filters | Proposed | [U][U] | DP | P | validated package format | Creator permission |
| WS-11 | Favorites | Site | [C][C] | DP | P | validated package format | Creator permission |
| WS-12 | One-click trusted installation | Site | [C][C] | DP | P | validated package format | Creator permission |
| WS-13 | Creator attribution | Site | [T][T] | DP | P | validated package format | Creator permission |
| WS-14 | Versions and update discovery | Site | [P][P] | DP | P | validated package format | Creator permission |
| WS-15 | Submission and withdrawal | Site | [T][T] | DP | A | identity and moderation | Publication consent |
| WS-16 | Moderation and rights-holder removal | Site | [T][T] | DP | A | privileged role | Audited approval |
| WS-17 | Reports and case status | Proposed | [U][U] | DP | A | moderation storage | Minimize personal data |
| WS-18 | Explicit license metadata | Proposed | [U][U] | DP | P | validated package format | Creator permission |
| WS-19 | Sandbox execution and resource limits | Proposed | [U][U] | DP | A | strict declarative engine | No arbitrary JS |

## Statistics, identity and sync · AS-07

| ID | Capability | Origin | Source | Target | Feasibility | Needs | Rights or constraint |
|---|---|---|---|---|---|---|---|
| ST-01 | On-device listening history | History | [R50][R50] | DP | P | local history | Explicit opt-in |
| ST-02 | Monthly statistics | Site | [C][C] | DP | P | local history | Explicit opt-in |
| ST-03 | Top artists and tracks | Proposed | [U][U] | DP | P | local history | Explicit opt-in |
| ST-04 | User-supplied Spotify listening export | History | [R50][R50] | DP | P | local history | Explicit opt-in |
| ST-05 | Local settings backup and restore | History | [H][H] | DP | P | local history | Explicit opt-in |
| ST-06 | Optional passkey account | History | [R51][R51] [P][P] | DP | A | WebAuthn RP | No Spotify credentials |
| ST-07 | Hardware security key enrollment, revocation and recovery | Proposed | [Q][Q] | DP | A | WebAuthn and authenticators | User verification |
| ST-08 | Account and device management, sign-out and deletion | Site | [P][P] | DP | A | identity service | Authenticated sessions |
| ST-09 | Optional per-device settings backups | History | [B1][B1] [P][P] | DP | A | account storage | No keys in backups |
| ST-10 | Account-scoped sync and conflict management | Proposed | [U][U] | DP | A | secure sync | No production overrides |
| ST-11 | Optional self-hosted backend | Proposed | [U][U] | DP | A | Node and persistence | Private by default |

## Maintenance and operator features · AS-08

| ID | Capability | Origin | Source | Target | Feasibility | Needs | Rights or constraint |
|---|---|---|---|---|---|---|---|
| MT-01 | Replayable introduction and appearance choice | History | [H][H] [R12][R12] | DP | P | app lifecycle | Original content |
| MT-02 | Version compatibility warning | History | [G0][G0] [R23][R23] [I][I] | D | A | host and release identifiers | No forced patch |
| MT-03 | Extension conflicts | History | [R23][R23] | D | A | configured extensions | No account scanning |
| MT-04 | Stable and beta discovery | History | [H][H] [R50][R50] | DP | P | app lifecycle | Original content |
| MT-05 | Startup update checks and changelog | History | [H][H] [R50][R50] | DP | P | app lifecycle | Original content |
| MT-06 | Once-per-version update summary | History | [R50][R50] | DP | P | app lifecycle | Original content |
| MT-07 | Reversible install, rollback and uninstall | Proposed | [U][U] | D | A | installer and backups | No client redistribution |
| MT-08 | Individual module toggles | Proposed | [U][U] | DP | P | app lifecycle | Original content |
| MT-09 | Schema migrations and safe fallback | Proposed | [U][U] | DP | P | app lifecycle | Original content |
| MT-10 | Optional crash context with user review | Site | [P][P] | DP | A | local reports | Opt-in |
| MT-11 | Consent-based screenshot and attachment preview | Site | [P][P] [B2][B2] [R12][R12] | DP | A | capture API | User selects surface |
| MT-12 | Bounded silent screen recording | Site | [P][P] [B2][B2] | DP | A | display media API | No audio tracks |
| MT-13 | Shake or screenshot prompt alternative | Site | [P][P] | DP | OS | manual report shortcut | No passive capture |
| MT-14 | Problem tracking and follow-ups | Site | [P][P] [B2][B2] | DP | A | report storage | Private by default |
| MT-15 | License viewer | History | [R22][R22] | DP | P | app lifecycle | Original content |
| MT-16 | Performance monitoring | History | [G][G] [C][C] | DP | P | app lifecycle | Original content |
| MT-17 | Usage and unknown content diagnostics | Site | [P][P] | DP | A | consent and retention | Disabled by default |
| MT-18 | Telemetry disabled by default | Proposed | [U][U] | DP | P | app lifecycle | Original content |
| MT-19 | Developer Options expiry, version and commit | Proposed | [Q][Q] | DP | P | app lifecycle | Original content |
| MT-20 | Portable developer ideas and history | Proposed | [Q][Q] | DP | P | app lifecycle | Original content |
| MT-21 | Sample isolation and genuine capture workflow | Proposed | [Q][Q] | DP | P | app lifecycle | Original content |
| MT-22 | Source links, landing page, install and update flows | Proposed | [Q][Q] | DP | P | app lifecycle | Original content |
| MT-23 | Sensitive server override isolation | Proposed | [Q][Q] | DP | P | app lifecycle | Original content |
| MT-24 | Quality, artifact and release checks | Proposed | [Q][Q] | DP | P | app lifecycle | Original content |

## Historical boundaries and reference-only observations · AS-00

| ID | Capability | Origin | Source | Target | Feasibility | Needs | Rights or constraint |
|---|---|---|---|---|---|---|---|
| NA-01 | Legacy ad removal and subscription spoofing | Boundary | [G][G] [H][H] | Ref | X | intentionally excluded | Outside brief or prohibited |
| NA-02 | Forcing protected feature flags, Labs or plan settings | Boundary | [G][G] [H][H] | Ref | X | intentionally excluded | Outside brief or prohibited |
| NA-03 | Interception of service telemetry and view-tree injection | Boundary | [G][G] | Ref | X | intentionally excluded | Outside brief or prohibited |
| NA-04 | Borrowing Spotify credentials or rewriting service responses | Boundary | [G][G] | Ref | X | intentionally excluded | Outside brief or prohibited |
| NA-05 | iOS IPA injection, sideload signing and certificate offers | Boundary | [G0][G0] [I][I] | Ref | X | intentionally excluded | Outside brief or prohibited |
| NA-06 | Donations, paid tiers and subscription gating | Boundary | [H][H] [T][T] | Ref | X | intentionally excluded | Outside brief or prohibited |
| NA-07 | Patreon, Ko-fi, gifts, Discord roles and billing history | Boundary | [P][P] [T][T] | Ref | X | intentionally excluded | Outside brief or prohibited |
| NA-08 | Password sign-in and third-party account analytics | Boundary | [P][P] | Ref | X | intentionally excluded | Outside brief or prohibited |
| NA-09 | Automatic install identifiers, crash upload and usage reporting | Boundary | [P][P] | Ref | X | intentionally excluded | Outside brief or prohibited |
| NA-10 | Overriding memory or overheating safeguards | Boundary | [R50][R50] [R51b][R51b] | Ref | X | intentionally excluded | Outside brief or prohibited |
| NA-11 | Existing Chroma servers, paid endpoints and Workshop content | Boundary | [T][T] [P][P] | Ref | X | intentionally excluded | Outside brief or prohibited |
| NA-12 | 1.3.0 distribution label for Spotify 9.2.8 | Boundary | [I][I] [F][F] | Ref | R | public release delta missing | No inference from binaries |

[E]: https://github.com/skopevoj/spoti.pw/commits/v0.21.1/ "Early history through v0.21.1 (232 commit headings)"
[H]: https://github.com/skopevoj/spoti.pw/blob/v0.21.1/CHANGELOG.md "v0.18.0–0.21.1 release history"
[G]: https://github.com/skopevoj/spoti.pw/blob/v0.21.1/docs/tweaks.md "v0.21.1 layer and feature inventory (GPL era)"
[G0]: https://github.com/skopevoj/spoti.pw/tree/v0.21.1 "v0.21.1 platform and build requirements"
[D]: https://github.com/skopevoj/spoti.pw/blob/v0.21.1/harness/jamesdsp/README.md "v0.21.1 DSP test descriptions"
[D1]: https://github.com/skopevoj/spoti.pw/blob/v0.21.1/harness/jamesdsp-page/README.md "v0.21.1 DSP controls and imports"
[J]: https://github.com/Audio4Linux/JDSP4Linux#readme "JamesDSP upstream capabilities, only corroborating context"
[R22]: https://github.com/skopevoj/spoti.pw/releases/tag/v0.22.0 "Release notes v0.22.0"
[R23]: https://github.com/skopevoj/spoti.pw/releases/tag/v0.23.0-beta "Release notes v0.23.0-beta"
[R50]: https://github.com/skopevoj/spoti.pw/releases/tag/v0.50.0 "Release notes v0.50.0"
[R51b]: https://github.com/skopevoj/spoti.pw/releases/tag/v0.51.0-beta.1 "Release notes v0.51.0-beta.1"
[R51]: https://github.com/skopevoj/spoti.pw/releases/tag/v0.51.0 "Release notes v0.51.0"
[B1]: https://github.com/skopevoj/spoti.pw/releases/tag/v1.0.0-beta.1 "Release notes v1.0.0-beta.1"
[B2]: https://github.com/skopevoj/spoti.pw/releases/tag/v1.0.0-beta.2 "Release notes v1.0.0-beta.2"
[R12]: https://github.com/skopevoj/spoti.pw/releases/tag/v1.2.0 "Release notes v1.2.0"
[M]: https://github.com/skopevoj/spoti.pw/blob/031be5df5f3bf26ee40dfbaf43b6d5c4eaed1716/README.md "Maintainer README at observed revision"
[C]: https://chroma.pw/ "Public feature page"
[T]: https://chroma.pw/terms "Terms, 30 November 2026"
[P]: https://chroma.pw/privacy "Privacy, 22 December 2026"
[I]: https://chroma.pw/patch "Installer version label"
[F]: https://www.patreon.com/cw/chromapw "Public post title, 17 December (body locked)"
[S]: https://spicetify.app/docs/development/api-wrapper/methods/player "Spicetify Player contract"
[X]: https://www.spotify.com/us/legal/user-guidelines/ "Spotify client guidelines"
[Z]: https://developer.spotify.com/policy "Spotify developer policy"
[A]: https://developer.apple.com/documentation/coreaudio/capturing-system-audio-with-core-audio-taps "Apple process taps"
[W]: https://learn.microsoft.com/en-us/samples/microsoft/windows-classic-samples/applicationloopbackaudio-sample/ "Windows application loopback"
[L]: https://docs.pipewire.org/page_tutorial7.html "PipeWire realtime filters"
[N]: https://support.spotify.com/cg-en/article/tracks-transitions/ "Native Spotify transitions"
[U]: IMPLEMENTATION_QUEUE.md "Assignment groups 1–12, platform and audio constraints"
[Q]: ../AGENTS.md "Development standards and delivery gates"
