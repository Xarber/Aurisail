# Sing verification

## Original model generation after 0022591

2026-12-26, macOS ARM64, Node 24.14.0, ONNX Runtime Web 1.31.1 (Wasm CPU). Ran full training and the separate verification command. The first larger network with the same epoch count had slightly higher mean absolute error than Light on the chosen synthetic check set. Increased the training time of Focus and reran both. This is a development check set used in tuning. The numbers are not a benchmark for audio quality.

| Model | ONNX bytes | Mean absolute prediction error on 2,048 generated feature combinations | Max difference vs scalar reference at 4,096 grid points |
| --- | ---: | ---: | ---: |
| Light | 562 | 0.09321 | 0.000000375 |
| Focus | 996 | 0.08951 | 0.000000392 |

Checked the output shape and finiteness of both real ORT sessions. Quantization changed each sampled output by at most 0.002. Security and npm integrity checks passed, including digest verification for four artifacts. No external music, weights or datasets. No real singing was assessed.
