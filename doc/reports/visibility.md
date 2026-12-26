# Public repository verification

On 2026-12-26 the owner explicitly requested making [Xarber/Aurisail](https://github.com/Xarber/Aurisail) public. UADS §§6, 9 and 30 keep visibility, distribution and release authorization separate.

Before the change, Gitleaks 8.30.1 reported no findings over all 27 commits through 1e347df. The tool archive matched both its published checksum list and the release API asset digest. Reviewed tracked artifact names, example data, author attribution and workflow exposure. There were no existing Actions runs, artifacts, release records or repository Actions secrets. A scan is limited evidence. Do not put personal data in future commits, issue attachments, logs or test artifacts.

After the change, GitHub CLI reported PUBLIC and an unauthenticated REST read agreed. A first anonymous Git query requested credentials immediately after the transition. A second read without credentials returned testing at 1e347df and beta and main at 35f6061. The repository and raw README returned HTTP 200 without authentication. The default branch remains testing. No history rewrite, promotion, release, signing or service deployment.

Dispatched [audio library checks](https://github.com/Xarber/Aurisail/actions/runs/51929533133) on the then-current testing revision using standard hosted runners only. See [audio evidence](04-audio.md) for results.
