# macOS audio

The [Objective-C HAL adapter](../../crates/audio-macos/src/device.m) is linked only on Apple desktop targets. The [common ABI](../../crates/audio-io/include/aurisail.h) describes the synchronous inventory, callback and lifecycle operations. Call discovery only when the local user opens the route picker. Do not send endpoint identifiers, running app names or system levels to remote clients.

## Process route

[Core Audio process taps](https://developer.apple.com/documentation/coreaudio/capturing-system-audio-with-core-audio-taps) need macOS 14.2 or newer for this integration. Select one active output process from the HAL inventory, identified by both a process object and a PID. Do not use global taps or substitute another process when one closes. The adapter excludes its own PID. A private stereo mixdown requests **muted when tapped**, so the original output should return when the private reader stops. An [audio usage description](https://developer.apple.com/documentation/bundleresources/information-property-list/nsaudiocaptureusagedescription) and system approval are required. No prompt or routing should occur during automated checks.

A private aggregate combines the tap with one output-only stereo float device. The playback device is the clock master. The tap uses drift compensation. Aggregate composition, stream channel counts, sample format, data spans and reported rate are checked before use. Combined input/output devices are intentionally excluded to keep microphones out of this path. Prefer dedicated speakers or a stereo playback endpoint. Availability on specific Bluetooth, USB, multichannel and aggregate configurations needs hardware validation.

## Existing cable

An optional existing [BlackHole 2ch](https://github.com/ExistentialAudio/BlackHole) route uses the matching name and standard UID. This is a separate virtual input supplied by the user. No driver is bundled or installed. Select it only if the authorized source alone has been routed there. Keep the system default on another endpoint. If the cable becomes the default the route must stop. The hardware output must be first and only the first stereo pair receives sound. Extra buffers are silenced. Access to this virtual input may also require the OS microphone permission. Never select a physical microphone. No code changes the default output or global volume. The user controls any pre-existing cable assignments.

## Failure and teardown

Stop the IOProc, destroy its registration, destroy the private aggregate, then the process tap. Failed disposal retains ownership for retry to avoid a late callback using freed memory. A changed rate, process identity, endpoint or topology is a failure, never permission to select another target. Do not persist a tap. Verify direct audio recovery at low volume and close the app if an OS device will not detach. Keep the OS permission model intact.

## System load

The control owner checks [ProcessInfo thermalState](https://developer.apple.com/documentation/foundation/processinfo/thermalstate-swift.property) before activation and during polling. One process-level [memory-pressure event source](https://developer.apple.com/documentation/dispatch/dispatchsourcememorypressure) records critical pressure. Its callback holds no reference to a route or media. Critical heat or pressure refuses startup or stops the native application route. Re-enable deliberately after recovery. The OS may coalesce events. No thermal testing was forced. Physical-device behavior and corresponding native Windows and Linux sensors remain unverified.
