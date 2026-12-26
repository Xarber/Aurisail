# Requirements and evidence

This project labels the supplied unversioned §§0–52 **UADS-0-52**, a local reference for this request. [The registry](../config/uads-requirements.json) groups related, independently checked obligations by stable ID. A rule records source sections, applicability, priority, acceptance method, evidence paths, gate, exception policy and dependencies. Refer to the supplied standards for the complete normative wording. Expand the registry for new obligations. No waiver exists.

[The manifest](../uads.json) records project targets separately from implementation and evidence. [The validator](../scripts/validate-uads.mjs) uses JSON Schema 2020-12, references local files and verifies registry integrity, exception expiry and workflow commands. Files linked to pending rules are procedures or current implementation references. They do not prove a pass. No native iOS or Android application is requested, so mobile-only binaries and distribution are inapplicable. Testing a browser viewport never proves native support.

Run `npm run quality` to validate the manifest, negative fixtures, evidence indexes, formatting, lint, types, changed testable TypeScript logic, lockfile origin and integrity, secret patterns and advisory results. The initial git root or a supplied full COVERAGE_BASE revision is used for source diffs. The V8 statement-start line and conditional location counts cover .ts modules. Rendered .tsx interactions, Rust, native glue, scripts, visual appearance, hardware and operations have separate verification requirements. A passing source workflow alone cannot authorize release. [QA method](TESTING.md) and [operating limits](LIMITATIONS.md) describe scope.

| ID | Sections | Check | Gate |
|---|---|---|---|
| UADS-ARCH-001 | 2, 3 | Ownership boundaries and regressions | PR |
| UADS-ARCH-002 | 13, 14 | Isolated extension boundary and storage | Security |
| UADS-ARCH-003 | 30 | Approval and project-specific precedence | Review |
| UADS-GIT-001 | 6, 7, 34, 36 | Authorized repository visibility, branch promotion and signing | Review |
| UADS-GIT-002 | 1 | AGPL terms and third-party rights | Release |
| UADS-CI-001 | 8, 49 | Static checks without automatic testing builds | PR |
| UADS-CI-002 | 9 | Mobile build matrix | Release |
| UADS-CI-003 | 8, 51 | Build gate and artifact identity | Release |
| UADS-PLAT-001 | 10, 36 | Desktop portability and browser companion | Runtime |
| UADS-PLAT-002 | 11 | Platform integrations and fallback | Runtime |
| UADS-PLAT-003 | 32 | Installable PWA and offline shell | Browser |
| UADS-PLAT-004 | 36, 39 | Root landing and return behavior | Browser |
| UADS-PLAT-005 | 38 | Deployment defaults and developer overrides | Security |
| UADS-UI-001 | 17, 18, 36, 42 | Keyboard, focus, contrast and readable layout | Browser |
| UADS-UI-002 | 18, 36 | Motion, interruption and reduced motion | Browser |
| UADS-UI-003 | 33 | Independent identity and editable icons | PR |
| UADS-UI-004 | 37 | Onboarding and replay | Browser |
| UADS-UI-005 | 37, 40 | Authentic screenshots and device provenance | Release |
| UADS-UI-006 | 17 | Concise controls and safety disclosure | Review |
| UADS-DEV-001 | 15 | Developer Options activation and expiry | Browser |
| UADS-DEV-002 | 35 | Offline developer ideas and import conflicts | PR |
| UADS-DEV-003 | 37 | Isolated sample mode and capture | Runtime |
| UADS-DOC-001 | 4 | Navigable project context | PR |
| UADS-DOC-002 | 0, 52 | Ordered queue and recoverable checkpoints | Review |
| UADS-SEC-001 | 21, 43 | Authorization and untrusted data | Security |
| UADS-SEC-002 | 43 | Passwordless optional identity | Security |
| UADS-SEC-003 | 21, 43 | Credential isolation and secret scanning | PR |
| UADS-SEC-004 | 5, 21, 43, 48 | Dependency integrity and vulnerability response | PR |
| UADS-SEC-005 | 43 | Privacy and consent | Security |
| UADS-SEC-006 | 43 | Ephemeral audio and rights | Security |
| UADS-QA-001 | 23, 42, 49 | Required source gates | PR |
| UADS-QA-002 | 22, 51 | Real target evidence | Runtime |
| UADS-QA-003 | 42, 48 | Changed business logic coverage | PR |
| UADS-QA-004 | 42 | Performance budgets | Release |
| UADS-QA-005 | 41, 46, 47, 48, 50 | Manifest, applicability and evidence validity | PR |
| UADS-QA-006 | 26, 27, 28, 29 | Completion and honest evidence | Review |
| UADS-REL-001 | 8, 40, 44 | Version and release transaction | Release |
| UADS-REL-002 | 16, 40 | Changelog, announcement and history | Browser |
| UADS-REL-003 | 31 | Safe compatible update checks | Release |
| UADS-DIST-001 | 25, 39, 40 | Distribution synchronization | Release |
| UADS-DIST-002 | 14, 25, 31 | IPA, APK and alternative mobile stores | Release |
| UADS-OPS-001 | 24, 45 | Service health and readiness | Deployment |
| UADS-OPS-002 | 24, 36, 45 | X-Center stage, verify and roll back | Deployment |
| UADS-OPS-003 | 45 | Incident management | Deployment |
| UADS-OPS-004 | 45 | Backup, restore and recovery objectives | Deployment |
| UADS-DATA-001 | 19, 20 | Provenance and sample segregation | PR |
| UADS-DATA-002 | 12, 43 | Local-first operation and peer sync | Security |
| UADS-DATA-003 | 21, 35 | Migration and safe import | PR |
