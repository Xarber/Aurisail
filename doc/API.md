# Contracts

## Media protocol v1

The shared [wire types](../packages/protocol/index.ts) define an allowlist. A host publishes state and a controller sends a typed command for the exact current track. A viewer cannot write. The session owner assigns a role and deadline before accepting packets. Each connection accepts only increasing positive sequence numbers. Revoke on termination. A fresh connection must authenticate again.

State has a nullable opaque track label and ID, integer position and duration in ms, playback flag, finite rate and available command names, plus optional volume, shuffle and repeat. Idle means no track, position zero, no playback and no actions. Controls have closed action names with bounded seek, volume and source-rate values. A track cannot receive rate control. Sessions reject mismatched identity and unavailable actions. Recheck capabilities when executing at the player. Limit UTF-8 payloads to 8,192 bytes at transport and decode. No media or arbitrary object fields.

Separate handshake, authorization, transport security, disconnect and throttling tests are required before network use. Structural validation alone is insufficient.
