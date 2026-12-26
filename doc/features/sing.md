# Sing · experimental local separation

This is an independently authored **centered voice estimate**. A lead vocal often has energy in the center of the stereo image. Other centered instruments, room reflections, distorted vocals, backing singers, mono music and heavily panned parts limit this assumption. Do not expect a clean stem. Only use the processor on material you have permission to alter. No voice cloning, fingerprinting, dataset collection or upload.

## Two models and their source

[Source](../../scripts/voice/train.mjs), [ONNX encoder](../../scripts/voice/onnx.mjs), [manifest](../../config/voice-models.json) and [coverage report](../reports/05-sing.md). The models use only generated numeric feature vectors. They contain no speech recordings, songs, external checkpoints or model conversions. Source, weights, feature definitions and compiled tables are AGPL-3.0-only. They make no claim to Demucs quality or equivalence.

Each network consumes normalized center energy fraction, frequency prior, temporal consistency and harmonic support. The seeded generator creates 8,192 training examples by mixing descriptors for a centered harmonic component with stereo, out-of-band, transient and weakly harmonic backgrounds. A continuous mixing proportion supervises the estimated mask. Light has six hidden units and 18 epochs. Focus has 24 and 72 epochs. Model capacity and frequency resolution alone cannot establish real-world quality.

## Runtime contract

[ONNX](https://onnx.ai/onnx/repo-docs/IR.html) IR 8, opset 13. One float32 input `features` [4096,4], a Gemm, Tanh, Gemm, Sigmoid and one float32 output `mask` [4096,1]. Fixed initializers embedded in the binary. No external weights, executable extension, dynamic shape or sidecar. The first two coordinates use 16 levels each, the last two use four. [The runner](../../public/audio/model.mjs) evaluates all 4,096 locations with single-threaded [ONNX Runtime Web](https://onnxruntime.ai/docs/get-started/with-javascript/web.html). A quantized 4 KiB table per model lets the real-time processor interpolate the results without making inference calls on an audio thread.

`npm run models:train` regenerates both fully reproducible graphs, lookup tables and pins. Review and version the result before changing any published model. `npm run check:models` regenerates in memory, compares the full graph before running it, checks shape and error bounds, checks all asset digests and stages the lazy runtime from the npm lock. Unreviewed external models are not accepted. The package security gate rejects extra or unpinned model files.

## Streaming implementation

[Separator](../../crates/vocal-separation/src/lib.rs) uses a shared complex transform for stereo mid and side signals, a sine analysis/synthesis window and normalized overlap-add. The network input uses mid power relative to total power, the 65–10,600 Hz taper (full strength between 220 and 3,600 Hz), energy consistency with the previous frame, and neighboring subharmonic and harmonic energy. The output follows a smoothed mask, suppressing weakly centered parts. Light uses 512 frames at 50% overlap. Focus uses 2,048 at 75%. Both operate at the selected sample rate. The response at the extremes of the 8–192 kHz engine range can vary considerably.

The matching dry path delays both channels by precisely one window. Each output combines the stereo residual with the estimated voice. Unity at center passes the delayed input exactly. Solo and instrumental outputs complement each other before the other effects. Mix changes use a 10 ms ramp. Stereo placement combines equal-power gains and up to 0.6 ms of extra delay on the farther side. This is a headphone cue. The estimate can leak other instruments and may pre-ring at sudden transients.

In the schema-1 preset, `voice` defaults to `{ "mode": "off", "model": "light", "level": 1, "azimuth": 0 }`. Modes are off, mix, vocals and instrumental. Level spans 0–1.5 and azimuth −90° to 90°. Only mix uses level. The DSP adds the window length to pitch latency. Same-model updates preserve history. A changed window or activation starts a fresh graph and can make a short gap. A seek or explicit reset clears history, including partial windows and interaural delay. The callback has no model parser or download path.

## Using Sing

Open Sound desk → Sing. Choose a mode and compare the estimated delays before enabling effects. Mix keeps the stereo backing and lets you change vocal level. Move Voice position to steer the estimate. The diagram shows settings only. Instrumental removes the estimated component. Vocals only plays that component. Stop with the Audio effects switch. No material is retained or exported.

Light and Focus operate offline with the supplied tables. In the companion, **Model files & verification** offers a separately downloadable source graph. The optional verification worker accepts only a built-in ID. It requests exact, same-origin paths without credentials or redirects, reports decoded bytes, checks size and SHA-256 before parsing, verifies the version of the staged runtime, runs a real single-thread session and compares every output with the matching table. The verifier can be canceled and stops after 45 seconds. Switching model or leaving the panel terminates it. The optional runtime is about 15 MB. The demo and extension cannot trigger this transfer. The browser's ability to save a file depends on the environment.

The local playback clock subtracts the worklet queue, algorithmic latency and estimated output latency when reported, scaled by the source rate. Source seeks remain absolute. After a natural end, postpone track advance for this delay and pad the processor with silence. Jumping, pausing or starting another item clears pending playback. Reverb or long impulse tails may be cut at track boundaries. The estimate cannot measure a remote speaker or Bluetooth delay. Application routes need explicit reset signals for seeks without an OS clock gap.

Very small reported browser memory prompts a Light recommendation. Sustained missed worklet deadlines pause playback and disconnect effects. Browser memory hints are optional and do not measure free RAM. See the [macOS pressure policy](../platforms/macos.md). No platform safety limit is suppressed.
