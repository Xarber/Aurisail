# Visual programs

## Format and isolation

A version 1 JSON effect declares `schema: 1`, a lower-case `id`, name, author, three-number version, license, targeted surfaces, up to four controls with labels and ranges, and source. [Manifest parser](../../packages/shader-engine/manifest.ts) and [original examples](../../packages/shader-engine/library.ts) are authoritative. Use an existing example as a starting point. Verify your right to redistribute every pasted program. A license field expresses a claim, never a proof of rights.

The authoring language is a deliberately bounded [WGSL](https://www.w3.org/TR/WGSL/) fragment body. One typed `let` per line, decimal literals, approved functions and fields, then a three-channel `return`. Up to 16 KiB per package, 4,608 ASCII characters in the body, 64 lines, 32 statements, 660 tokens, 16 nested calls and a weighted call budget of 110. Control flow, user bindings, buffer writes, indexing and arbitrary script are absent. Tokens are reconstructed with separation before generation. A compiler still checks type correctness. This reduces exposure to runaway work. A driver defect, costly expression or rapidly changing color remains possible. Use reduced motion or switch effects off. Only preview trusted material.

```wgsl
let ridge: f32 = sin(time + uv.x * 6.0) * 0.1;
return mix(shade, accent, smoothstep(0.0, 1.0, uv.y + ridge));
```

## Interfaces

[Program generation](../../packages/shader-engine/program.ts) supplies one full-screen triangle and equivalent WebGPU or GLSL ES 3.00 source. [Frame packing](../../packages/shader-engine/frame.ts) writes 17 aligned four-float vectors. UV coordinates start at the upper left.

| Slot | Inputs |
|---|---|
| 0–1 | time, delta, playing, normalized progress, position and duration in seconds, aspect |
| 2–4 | RGB accent, shade and ink with beat, bass and level in w |
| 5 | lyric activity, part or line progress, instrumental gap progress, mid |
| 6–7 | pointer and tilt vectors, four parameters |
| 8–15 | 32 log frequency bins via band(index) |
| 16 | render dimensions, treble and reserved |

`sampleArt(uv)` reads a 128 × 128 RGBA crop of a locally supplied still. `grain(uv)` is a deterministic positioning function. No raw PCM, provider text or identifiers enter GPU buffers. [Spectrum processing](../../packages/shader-engine/audio.ts) scales log bins from 30 Hz through the lower of Nyquist or 17 kHz. Attack is faster than release. A transient estimate compares bass energy against a moving baseline with a refractory interval. Adjacent low bands can share one FFT bin. Output is a normalized visual estimate. The sample source generates synthetic movement.

[WebGPU](../../packages/shader-engine/webgpu.ts) uses explicit bindings for consistency across optimizer choices. It maps [compiler diagnostics](https://developer.mozilla.org/en-US/docs/Web/API/GPUShaderModule/getCompilationInfo) back to original lines. When available, timestamp queries measure one render pass every 15 draws using asynchronous readback. A missing, zero, invalid or quantized-away duration is unavailable. CPU frame intervals are a different measure. [WebGL 2](../../packages/shader-engine/webgl.ts) handles the fallback. Successful edits stage a replacement that can be discarded. Failure leaves the previous program active. Pixel targets cap at 2,073,600 pixels and 4096 per side, with adaptive resolution responding to sustained misses and slower recovery under headroom.

## Visual studio

Open **All pages → Visual studio**, **Settings → Visuals** or **Artwork display**. Pick a surface and a tile. The editor previews at full opacity. Apply to the chosen surface, turn it off or let a stable hash of the item and surface select one of the eligible effects. A black or flat theme suppresses ambient programs. Background strength is independent from preview strength. The optional kinetic lift works on timed parts in the built-in renderer.

**Code** compiles after a 380 ms pause. Errors retain the previous image when the same driver remains mounted. **Save a copy** stores a new identifier with author, license, control bounds, defaults, surface choices and parent credit. The raw editor buffer is temporary. Save it before navigating away. **Import** validates size, format and expressions, asks before adding and rejects collisions. An unsupported program can be removed or edited. Export a saved copy before removal. At most 32 local additions. The versioned storage key is `aurisail.visuals.v1`. The silent demo keeps separate in-memory choices.

**Inspect** shows the last observed uniform slots, band levels and available frame/GPU readings. The monitor button opens an independent same-session renderer in a second window. The preview and inspector follow source edits. A cross-device session needs the separate pairing layer. Settings control frame ceiling, scale and adaptation. An idle, hidden or offscreen preview does not continually submit work. Reduced motion renders a still. The optional tilt switch requests supported permission only on demand. A device can expose the interface without delivering any readings.

Local-file users can turn on analysis for this session. The [output graph](../../packages/player-core/graph.ts) attaches once to the app-owned media element through [Web Audio](https://developer.mozilla.org/en-US/docs/Web/API/AudioContext/createMediaElementSource). An analyser reads 2,048-point [frequency estimates](https://developer.mozilla.org/en-US/docs/Web/API/AnalyserNode/getFloatFrequencyData) at most once per 15 ms for visible effects. Disabling disconnects the analyser. The audio source stays linked to the normal output bus until player disposal because media elements can only be bound once. An unsupported nondefault output is refused before routing. The demo, remote and Spicetify adapters never receive this media element. No microphone, recording or upload.
