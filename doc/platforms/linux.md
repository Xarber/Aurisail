# Linux local playback effects

Build with pkg-config, libpipewire-0.3-dev (target PipeWire 1.x) and libpulse-dev. The native [selector](../../crates/audio-linux/src/device.c) tries PipeWire first. A present server with an unavailable permission or routing policy cannot be bypassed by choosing PulseAudio. Both paths use the same local-only Rust stereo processor. The software does not install drivers, enable services, load modules or set a system default.

## PipeWire

- [Discovery and filter](../../crates/audio-linux/src/filter.c) require registry permission, default and settings metadata, graph clock rate, a selected stereo playback stream and a local ALSA or BlueZ device. Use explicit FL/FR ports. A virtual, unknown or network output is excluded. Device serial numbers are session-local and can change after restarting the audio service.
- A [filter](https://docs.pipewire.org/group__pw__filter.html) exposes two input and two output channels. Owned [links](https://docs.pipewire.org/page_module_link_factory.html) have no linger. The route makes a temporary [target.object](https://pipewire.pages.freedesktop.org/wireplumber/daemon/configuration/settings.html) assignment through default metadata for the chosen application stream. Moving streams must be permitted by WirePlumber. It never writes to the default device setting or changes WirePlumber configuration.
- Processing stays silent until the graph matches both directions, has no extra paths and reports the expected target. [Topology checks](../../crates/audio-linux/src/topology.h) validate directions, channel identity, node identity and ownership. Errors silence output and end processing. Graph policy is asynchronous. A later change may take a control cycle to observe.
- On orderly shutdown, flush pending notifications, restore the previous property only when the source serial and assigned target still match, then destroy links and the filter. Failure to confirm metadata restoration is surfaced. There is no atomic compare-and-set across session managers. After a crash or interruption, inspect the per-app output and reselect the desired device if required. Do not retry by weakening permissions.

## PulseAudio

A machine with only a local PulseAudio service can use an existing, dedicated, non-default module-null-sink. Route only the authorized stereo application there in the desktop mixer. Select that application and a matching hardware output. The [adapter](../../crates/audio-linux/src/pulse.c) checks one client stream, monitor identity, server locality and sample rates. [pa_stream_set_monitor_stream](https://www.freedesktop.org/software/pulseaudio/doxygen/stream_8h.html) must select that single input before the stream opens. The stream cannot move to another device. No whole-sink or microphone fallback.

Data is processed in memory under libpulse flow control. The requested fragment is 10 ms and requested playback target 30 ms. Actual latencies depend on the server. Missing data, clock slips and overflows mark discontinuities. Persistent backpressure, endpoint removal and isolation failures end the session. This compatibility mode does not promise realtime scheduling. Restore the original app assignment manually after stopping.

## Verification

Run the portable stereo test with `npm run test:adapters`. The manual Desktop library checks workflow links the OS library, including the native ABI. Neither exercises real hardware. For a live check use a disposable session, low volume and your own test signal. Inspect both stereo links, change the route independently, disconnect and verify the user's newer choice survives. Repeat with a server restart, a rejected move and an occupied cable. No live verification has taken place on Linux yet.
