# Local data model

Playback times are non-negative integer milliseconds. Queue metadata and controls use [protocol types](../packages/protocol/index.ts). Local audio objects are transient and cannot be serialized onto the control wire. Device, authorization and file access are separate.

[Preferences](../packages/settings/index.ts) use a closed, versioned schema. Colors are hex RGB, scaling and transparency are bounded, tab destinations and gestures are allowlisted. Schema 1 migrates to schema 2 from a separate key. Reading never mutates old data. A damaged or unrecognized record yields session defaults and blocks automatic replacement. Imports must be at most 1 MiB and decode successfully before replacement. Settings exclude file contents, keys, remote invitations, browser permissions, endpoints and history. Treat personal block lists as private when exporting.

[Library](../packages/settings/library.ts) stores local-only item references, playlist names and ordering, pins, artist names, likes and optional display overrides. It cannot change a Spotify account. These records are distinct from the user’s files. Dates use ISO calendar dates and countdowns use instants. Sample IDs cannot be written into a real library. No private developer ideas are collected implicitly.

### Lyrics

Versioned settings `aurisail.timing.v1` hold style, language, ordering, offsets and per-item selection. IndexedDB records `lyrics:1:<id>:<source>` store normalized text, source, grant flags, timestamps and optional attribution, origin, expiry and license. Submitted endpoints are session permissions. Demo text and estimates are memory-only. See [retention and provider consent](features/lyrics.md).

### Artwork

[Edition metadata](features/artwork.md) is in `art:1:index`. Separate `art:1:<uuid>:thumb`, `:poster`, optional `:original` for editable marks and `:motion` blobs live in the same IndexedDB records store. Changing selection never destroys the prior edition. Assets stay out of preference JSON. Display settings are an additive defaulted `art` block in schema 2.
