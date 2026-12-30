# Implementation queue

**Current priority** — [AS-10 and the resume instructions](ACTIVE_TASKS.md#resume) take precedence over the original order. Use the existing milestones to deliver features inside Spicetify. Standalone desktop and mobile Spotify mods are deferred.

Creation order on 2026-12-26 follows the brief’s execution priorities. The [active ledger](ACTIVE_TASKS.md) is authoritative for state, next action, blockers, implementation references and evidence. A milestone needs verification on its actual targets. All scopes below include tests, traceability, accessible fallback behavior and documentation.

| Order / ID | Priority | Accepted scope | Dependency | Exit evidence |
|---|---|---|---|---|
| 0 / AS-00 | P0 | Inspect workspace, inventory all brief items and historical records, classify rights, design boundaries, test critical assumptions | Public documentation | Reproducible matrix and failure-oriented probes |
| 1 / AS-01 | P0 | Repository, baseline gates, Spicetify bridge, installer, React shell, themes, navigation and settings | AS-00 | Isolated bridge tests, install/restore fixture, browser flows, compatible host check |
| 2 / AS-02 | P0 | Timed lyrics, providers, display styles, accessibility and calibration | AS-01 clock | Multilingual timeline fixtures, real browser interaction and licensing review |
| 3 / AS-03 | P1 | Artwork, metadata, GPU engine, visualizer, editor and budgets | AS-01, AS-02 | Authorized images, compile diagnostics, fallback and measured timing |
| 4 / AS-04 | P1 | DSP, analysis, profiles, native adapters, local controls and diagnostics | AS-00 routing constraints | Generated signal tests then consented per-OS routing and teardown |
| 5 / AS-05 | P1 | Sing, model trust and inference, pitch and source-rate research | AS-04 | Verified model rights, separation/transition and latency measurements or precise blockers |
| 6 / AS-06 | P1 | Desktop integrations, podcast pages, remote PWA, authenticated control and optional relay | AS-01–03 | Native checks and permission/revocation tests across clients |
| 7 / AS-07 | P1 | Workshop, local history, optional passkeys, self-hosted sync, moderation | AS-01, AS-06 | Import, persistence, isolation, credential and authorization tests |
| 8 / AS-08 | P1 | Maintenance, diagnostics, UADS, docs, stabilization, CI and release preparation | All independent implementation | Quality gates, platform artifacts where permitted and explicit gaps |
| 9 / AS-09 | P0 | Explicitly requested public repository visibility | AS-00, tracked history review | Verify anonymous repository, Git and source access. Unblocks platform CI during AS-05. |
| 10 / AS-10 | P0 | 2026-12-30. Deliver all documented, permitted Chroma features through Spicetify on Windows, Linux and macOS | AS-00, existing AS-01 bridge and shared modules | Isolated lifecycle regressions, feature-by-feature extension evidence, explicit blockers and compatible host checks on each OS |

Prepare shared contracts and compliance checks early as prerequisites. Bundle cross-cutting UI and data work with its owning feature. Preserve external blockers while advancing every independent item. No automatic full build on testing, public release, official store submission or live deployment in this assignment.
