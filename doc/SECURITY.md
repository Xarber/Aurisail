# Trust and privacy assessment

Protected information includes private listening choices, user-authored text, optional artwork, device identifiers, local files, report attachments, credentials and any ephemeral samples. The local user controls these data. Keep identifiable data out of logs, diagnostics, caches, demo content and remote sessions by default. Local origin storage is accessible to other code on that origin. It cannot safely store provider secrets. A user sharing a computer should use a separate OS and browser profile.

| Boundary and likely misuse | Required control | Test and residual risk |
|---|---|---|
| Spicetify extensions in one process can inspect each other | Independent scoped UI, no provider tokens or unneeded privileges, defensive host parsing | Test unknown items, restrictions and cleanup. Another installed extension remains trusted by the host. |
| A LAN peer, malicious web page or leaked invitation could control playback | Explicit opt-in, origin and host allowlists, TLS off loopback, bounded short-lived capabilities, separate host/view/control grants and per-message checks | Replay, stale ID, wrong role, revocation, tampered extras, oversize and disconnect tests. Anyone holding a live bearer capability can assume that role. |
| Malformed local text, media or packages could introduce code or exhaust memory | Size/dimension limits, allowlist formats, reject DTDs or executable payloads, validate after parsing, use text nodes and isolated storage | Hostile imports, invalid UTF, oversized, unexpected fields and cache failure tests. Browser decoders remain a dependency. |
| System audio consent is broad | Select only an authorized source, isolate output, never save or transmit samples, never change global output or persist permissions in settings | Verify dry route, teardown, format change and disconnect on each target before relying on it. Fail closed if selection is ambiguous. |
| Screen capture could reveal private windows | User action, explicit surface picker, no audio, local review and removal before export | Verify audio track count, stop and cancel. User selects captured pixels. |
| Optional account or custom server can expose credentials | Require relying-party-bound WebAuthn, server-side access control, per-origin sessions, rate limits, secure cookie flags, backup key and revocation | Verify isolation with multiple test accounts and real FIDO keys separately. No password fallback. |
| Packages and updates could execute untrusted content | Validate identifiers, pin dependencies, check origin, types, licenses and SHA-256. Never execute arbitrary JavaScript from an import. | Test tampering, malformed versions and rollback. A checksum alone cannot authenticate a publisher. |

Core operation does not require an account. Optional account-scoped backup or moderation needs durable ownership. Do not copy Spotify sign-in state. Local listening history and diagnostics require opt-in. Keep imports on-device until the user explicitly exports or shares permitted fields. No telemetry service or advertising SDK. Remove local data via application controls or the browser’s site-data deletion controls after exporting what is needed. A private deployment requires documented retention, an operator contact, data access and deletion procedures, lawful basis and jurisdiction review before processing other users’ personal data.

## Response

Report suspected issues privately according to [SECURITY.md](../SECURITY.md). Record component, versions, impact, severity, date, containment, repair and verified regression. Revoke affected credentials, pause affected releases and never include working exploit details in public issues. Automated pattern scans are limited and supplement review.
