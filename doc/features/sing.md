# Sing · experimental local separation

This is an independently authored **centered voice estimate**. A lead vocal often has energy in the center of the stereo image. Other centered instruments, room reflections, distorted vocals, backing singers, mono music and heavily panned parts limit this assumption. Do not expect a clean stem. Only use the processor on material you have permission to alter. No voice cloning, fingerprinting, dataset collection or upload.

## Two models and their source

[Source](../../scripts/voice/train.mjs), [ONNX encoder](../../scripts/voice/onnx.mjs), [manifest](../../config/voice-models.json) and [coverage report](../reports/05-sing.md). The models use only generated numeric feature vectors. They contain no speech recordings, songs, external checkpoints or model conversions. Source, weights, feature definitions and compiled tables are AGPL-3.0-only. They make no claim to Demucs quality or equivalence.

Each network consumes normalized center energy fraction, frequency prior, temporal consistency and harmonic support. The seeded generator creates 8,192 training examples by mixing descriptors for a centered harmonic component with stereo, out-of-band, transient and weakly harmonic backgrounds. A continuous mixing proportion supervises the estimated mask. Light has six hidden units and 18 epochs. Focus has 24 and 72 epochs. Model capacity and frequency resolution alone cannot establish real-world quality.

## Runtime contract

[ONNX](https://onnx.ai/onnx/repo-docs/IR.html) IR 8, opset 13. One float32 input `features` [4096,4], a Gemm, Tanh, Gemm, Sigmoid and one float32 output `mask` [4096,1]. Fixed initializers embedded in the binary. No external weights, executable extension, dynamic shape or sidecar. The first two coordinates use 16 levels each, the last two use four. [The runner](../../public/audio/model.mjs) evaluates all 4,096 locations with single-threaded [ONNX Runtime Web](https://onnxruntime.ai/docs/get-started/with-javascript/web.html). A quantized 4 KiB table per model lets the real-time processor interpolate the results without making inference calls on an audio thread.

`npm run models:train` regenerates both fully reproducible graphs, lookup tables and pins. Review and version the result before changing any published model. `npm run check:models` regenerates in memory, compares the full graph before running it, checks shape and error bounds, checks all asset digests and stages the lazy runtime from the npm lock. Unreviewed external models are not accepted. The package security gate rejects extra or unpinned model files.
