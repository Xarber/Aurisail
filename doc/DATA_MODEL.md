# Local data model

Playback times are non-negative integer milliseconds. Queue metadata and controls use [protocol types](../packages/protocol/index.ts). Local audio objects are transient and cannot be serialized onto the control wire. Device, authorization and file access are separate.

[Preferences](../packages/settings/index.ts) use a closed, versioned schema. Colors are hex RGB, scaling and transparency are bounded, tab destinations and gestures are allowlisted. Schema 1 migrates to schema 2 from a separate key. Reading never mutates old data. A damaged or unrecognized record yields session defaults and blocks automatic replacement. Imports must be at most 1 MiB and decode successfully before replacement. Settings exclude file contents, keys, remote invitations, browser permissions, endpoints and history. Treat personal block lists as private when exporting.

[Library](../packages/settings/library.ts) stores local-only item references, playlist names and ordering, pins, artist names, likes and optional display overrides. It cannot change a Spotify account. These records are distinct from the user’s files. Dates use ISO calendar dates and countdowns use instants. Sample IDs cannot be written into a real library. No private developer ideas are collected implicitly.

### Lyrics

Versioned settings `aurisail.timing.v1` hold style, language, ordering, offsets and per-item selection. IndexedDB records `lyrics:1:<id>:<source>` store normalized text, source, grant flags, timestamps and optional attribution, origin, expiry and license. Submitted endpoints are session permissions. Demo text and estimates are memory-only. See [retention and provider consent](features/lyrics.md).

### Artwork

[Edition metadata](features/artwork.md) is in `art:1:index`. Separate `art:1:<uuid>:thumb`, `:poster`, optional `:original` for editable marks and `:motion` blobs live in the same IndexedDB records store. Changing selection never destroys the prior edition. Assets stay out of preference JSON. Display settings are an additive defaulted `art` block in schema 2.

## Sound desk

`aurisail.audio.v1` stores a [validated shelf](../packages/audio/model.ts) of current parameters, at most 36 named presets and 32 output assignments. Browser-issued output IDs become local SHA-256 keys. They can change with permissions. The default route has its own key. Preset schema 1 exports only a name and settings, limited to 128 KiB. It never includes device assignments, media, impulse bytes or processing consent. When removing a preset, remove its output links in the same write. Session-only impulses are forgotten on close or source change. Use a fresh silent demo for ephemeral checks.

## Output assignments

Native profiles use [rusqlite](../crates/daemon/src/profiles.rs) in the app-local audio directory, `profiles.sqlite3`, user_version 1. The schema maps a domain-separated SHA-256 digest of the local hardware key to one bounded versioned JSON preset as a BLOB. For PipeWire this uses the node name across restarts. Object serials are still required for a live route. Identical names may refer to another device later, so confirm every time. Hashes minimize accidental exposure and are not encryption. A dedicated Unix directory requires owner-only permissions. Windows relies on the current user's application-data ACL.

The database is opened without following links to the database, uses immediate transactions for writes, disables trusted schemas and refuses unknown versions. New writes and replacements compare a digest of the current serialized preset. At most 64 linked outputs. No sample files, active consent, impulse data, spectrum, track identity, hardware name or raw endpoint ID is stored. The user-chosen preset name and controls remain local until explicitly replaced or removed. Impulse blend and active processing reset to off. Portable exports never include the association. An incompatible record needs a compatible device rate or manual backup and repair before it can load.
