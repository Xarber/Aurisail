# Working on Aurisail

Read [doc/INDEX.md](doc/INDEX.md), [doc/ACTIVE_TASKS.md](doc/ACTIVE_TASKS.md), the user’s UADS §§0–52, the root compliance manifest and the relevant source before edits. The project-specific documentation root is `doc/`. `docs` is a compatibility link. Use `doc/` in scripts, including on Windows where Git can check out links as text.

Check [doc/IDEAS.json](doc/IDEAS.json) and any explicitly shared export. Count pending, approved and deferred items, compare with source, identify new items and existing implementations, summarize related ideas, ask once which to include now or defer, and preserve the rest. Never publish private entries. Link verified implementations to commits, release identity and changelog only after evidence exists.

- Use independent implementations. Never import Chroma code, visual designs, assets, shaders, service credentials or Workshop entries. Keep vendor review isolated. Check license and data rights separately.
- No Spotify audio storage, transmission, extraction, recording, ad filtering, access circumvention or modifications to entitlements. Don't change a real client or route sound in tests. Use isolated fixtures and generated test signals.
- Source and GitHub Actions logs are public. Use synthetic fixtures only. Do not copy private exports or user-specific credentials, paths, prompts, device identifiers or diagnostic captures into the public tree.
- Keep optional remote access off until explicitly paired. Never log tokens or identify devices in reports. Never bundle signing secrets or paid content.
- Keep the matrix, implementation queue and manual checks distinct. Record failures and platform evidence. A passing schema, browser or mock test cannot establish desktop support.
- Commit small conventional changes to testing. Apply UADS §8 before app builds. Branch order is testing → beta → main. No public release, new service deployment or credential changes without authorization.
