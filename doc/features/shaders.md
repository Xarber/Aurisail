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
