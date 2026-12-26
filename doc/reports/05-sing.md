# Sing verification

## Original model generation after 0022591

2026-12-26, macOS ARM64, Node 24.14.0, ONNX Runtime Web 1.31.1 (Wasm CPU). Ran full training and the separate verification command. The first larger network with the same epoch count had slightly higher mean absolute error than Light on the chosen synthetic check set. Increased the training time of Focus and reran both. This is a development check set used in tuning. The numbers are not a benchmark for audio quality.

| Model | ONNX bytes | Mean absolute prediction error on 2,048 generated feature combinations | Max difference vs scalar reference at 4,096 grid points |
| --- | ---: | ---: | ---: |
| Light | 562 | 0.09321 | 0.000000375 |
| Focus | 996 | 0.08951 | 0.000000392 |

Checked the output shape and finiteness of both real ORT sessions. Quantization changed each sampled output by at most 0.002. Security and npm integrity checks passed, including digest verification for four artifacts. No external music, weights or datasets. No real singing was assessed.

## Streaming implementation after 6d18911

2026-12-26 on macOS ARM64. Rustfmt and Clippy all workspace targets with warnings denied passed. 38 regular Rust tests passed. This includes all 8,192 table nodes, exact delay, recombination within 3e−7, spatial gains, 8–192 kHz validation, nonfinite sample handling, same-model updates, model swaps and silent reset. The first reset check compared a running transform after leading silence to a cold processor. The running window can pre-ring before a transient while the new instance mutes its first N frames. Compared equal histories and separately tested a fresh start immediately after nonzero input. Both matched exactly. The WASM library compiled to 596,037 bytes with no imports and passed five Node tests including both sizes and resets.

For a generated 48 kHz stereo fixture, projections onto the original input tones were 96.75% (Light) and 95.27% (Focus) for a centered 750 Hz signal, 2.66% and 0.07% for centered 45 Hz and below 0.01% for an opposite-polarity 1,210 Hz component. This only tests the specified signal. No human performance or song was evaluated.

Ran the optimized library timing test separately with Focus, pitch, 1 s stereo convolution and the populated rack. 200 warmup and 4,000 measured 128-frame blocks at 48 kHz yielded median 0.1037 ms, p99 0.2021 ms, maximum 0.3841 ms and no blocks over the 2.6667 ms deadline. Callback allocation/deallocation counter stayed at zero during the swap regression test. This excludes OS I/O, speaker or Bluetooth latency, WebAudio scheduling and thermal stress.
