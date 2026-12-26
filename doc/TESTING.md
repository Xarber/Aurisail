# Testing guide

Start with `node scripts/trace.mjs --check` to validate the research index and disjoint implementation records. Keep test imports, temporary homes, settings and media isolated. Only use original text, test signals and authorized visual assets. Never open a live Spotify session for automated tests, change the real extension config or capture machine audio.

The [active ledger](ACTIVE_TASKS.md) links to evidence, and [manual checks](TO_CHECK.md) identify the platform and behavior still to verify. Tests exercise contracts, not consent or license clearance. Record run date, source revision, target, failure, repair and evidence. Measure changed-line and changed-branch coverage separately from total coverage.

Builds follow UADS §8. Wait until independent implementation and preparation are reconciled. A targeted unit test, type check or compiler capability probe is not a release build. Prefer remote platform validation where authorized. Never replace native evidence with web screenshots or mocks.

## Foundation

Install locked developer dependencies with Node 24.14 or later in the supported range and npm ci (lifecycle scripts disabled). The main commands are `npm run probe` (Rust, macOS SDK when available and installed Chrome), `npm run typecheck`, `npm test`, `npm run coverage`, `npm audit` and `npm run check:trace`. [Initial evidence and failures](reports/00-foundations.md) are scoped to that revision.
