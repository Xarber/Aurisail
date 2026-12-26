# Roadmap

The [delivery plan](IMPLEMENTATION_QUEUE.md) sets order and acceptance. The [ledger](ACTIVE_TASKS.md) records work and [matrix](FEATURE_MATRIX.md) explains the source of each target. No date or release is promised.

1. Establish an observable clock, reversible host bridge and accessible player on macOS, with a browser fallback independent of the Spotify client.
2. Make text and artwork portable with local files, timing controls and provider isolation. Add independently authored GPU rendering and a safe editor.
3. Validate the DSP path on original signals before enabling authorized routed playback. Treat model licensing, latency, source rate and transitions as independent proofs.
4. Connect native controls and permission-scoped remote clients. Keep the source of sound local.
5. Add local statistics, validated packages and optional self-hosted identity. Test revocation and conflicts before enabling network services.
6. Verify platform-specific builds and release checks. Defer public distribution until permission, corresponding source access and compatibility evidence are established.

Use [missing work](UNIMPLEMENTED.md) for the next implementation and [manual verification](TO_CHECK.md) for already-written behavior. A partial slice can have different entries in both lists.
