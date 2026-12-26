# Contracts

## Media protocol v1

The shared [wire types](../packages/protocol/index.ts) define an allowlist. A host publishes state and a controller sends a typed command for the exact current track. A viewer cannot write. The session owner assigns a role and deadline before accepting packets. Each connection accepts only increasing positive sequence numbers. Revoke on termination. A fresh connection must authenticate again.

State has a nullable opaque track label and ID, integer position and duration in ms, playback flag, finite rate and available command names, plus optional volume, shuffle and repeat. Idle means no track, position zero, no playback and no actions. Controls have closed action names with bounded seek, volume and source-rate values. A track cannot receive rate control. Sessions reject mismatched identity and unavailable actions. Recheck capabilities when executing at the player. Limit UTF-8 payloads to 8,192 bytes at transport and decode. No media or arbitrary object fields.

Separate handshake, authorization, transport security, disconnect and throttling tests are required before network use. Structural validation alone is insufficient.

## Desktop-only sound controller

[Request and reply types](../crates/daemon/src/protocol.rs) are independent of the media protocol. Only an authenticated local desktop controller can invoke them. Never expose them from a remote, extension or arbitrary document. [Desk](../crates/daemon/src/lib.rs) uses a six-entry bounded mailbox to one worker. A local host supplies a native consent function separately from request parsing. Request cancellation, controller reload and quit must release the route.

- `scan` returns display labels, roles, array indices, rates and a list revision. The OS keys stay in Rust. Refresh invalidates old indices. No permission request on application launch.
- `recall`, `save` and `forget` take a current list and output index. A write specifies the expected stored version, or no revision for a new profile.
- `begin` supplies both selected indices, list, authorization, isolation, visual analysis choice, DSP parameters and optional WAV impulse. Only the native confirmation callback can approve its ticket. Recheck all endpoint identities and isolation before opening. Reject multiple sessions and expiry after 90 seconds. A successful session uses the list number as its local identifier.
- `adjust` requires the session and a strictly increasing positive change number. `filter` accepts keep, clear or a bounded base64-encoded user-supplied impulse. A failed update preserves the last accepted settings. `reset` clears the current processor at a discontinuity. `revokeAnalysis` clears pending observations and disables visual measurements until fresh approval.
- `inspect` renews a 20 second control lease and drains at most the newest aggregate reading. `stop` invalidates the identified list, pending operation or active route. A stale stop cannot affect a newer session. While active, the owner checks the device at least every 100 ms outside pending driver calls. A blocked audio service can delay teardown. No playback bytes cross the control interface.
