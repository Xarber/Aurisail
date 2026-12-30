![Aurisail – Listening tools for the desktop](public/banner.svg)

# Aurisail

Independent listening tools for macOS, Windows, Linux and the web. The source is available under [AGPL-3.0-only](LICENSE). Spotify is a trademark of Spotify AB. This project has no affiliation with Spotify, Chroma or Spicetify.

**Current focus** — Build Aurisail as a Spicetify extension for Windows, Linux and macOS. Start with the [resume checkpoint](doc/ACTIVE_TASKS.md#resume), [project index](doc/INDEX.md) and [implementation queue](doc/IMPLEMENTATION_QUEUE.md). Work on the `testing` branch. There is no published release.

## Try the development version

With Node 24.14 or newer in the supported range, run `npm ci`, `npm run check:models`, `npm run dsp:prepare` and `npm run dev`. The DSP library needs Rust 1.90+ with the wasm32-unknown-unknown target. Open [the local app](http://127.0.0.1:5183) or use its [silent demo](http://127.0.0.1:5183/#preview). Select files you have permission to play. No account is needed. The web UI cannot control an unpaired Spotify client.

![Aurisail using the silent demo in a desktop browser](public/screens/web/desktop/player-dark.webp)

The [Sound desk](doc/features/audio.md) includes EQ, room effects, headphone profiles, pitch shifting and an experimental [Sing](doc/features/sing.md) control. The centered vocal estimate can include other instruments. The [visual studio](doc/features/shaders.md) and [timed text](doc/features/lyrics.md) work with original or authorized material.

See the [user guide](doc/features/room.md), [Spicetify compatibility notes](doc/INSTALLATION.md), [test procedures](doc/TESTING.md), [privacy boundaries](doc/SECURITY.md) and [implementation evidence](doc/TO_CHECK.md).

Do not redistribute the Spotify client or use any third-party customization without the appropriate permissions. This project excludes audio extraction, recording, ad manipulation and entitlement changes.
