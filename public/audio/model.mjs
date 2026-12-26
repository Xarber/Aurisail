// SPDX-License-Identifier: AGPL-3.0-only
// Same feature lattice is used for desktop and web. No media ever enters ORT.
export function lattice() {
  const rows = new Float32Array(4096 * 4);
  for (let i = 0; i < 4096; i++) {
    rows[4 * i] = (i & 15) / 15;
    rows[4 * i + 1] = ((i >> 4) & 15) / 15;
    rows[4 * i + 2] = ((i >> 8) & 3) / 3;
    rows[4 * i + 3] = ((i >> 10) & 3) / 3;
  }
  return rows;
}
export async function execute(ort, data) {
  ort.env.wasm.numThreads = 1;
  ort.env.wasm.proxy = false;
  ort.env.logLevel = 'error';
  const session = await ort.InferenceSession.create(data, {
    executionProviders: ['wasm'],
    executionMode: 'sequential',
    graphOptimizationLevel: 'disabled',
    enableMemPattern: false,
  });
  try {
    if (
      session.inputNames.length !== 1 ||
      session.inputNames[0] !== 'features' ||
      session.outputNames.length !== 1 ||
      session.outputNames[0] !== 'mask'
    )
      throw Error('Incorrect model interface.');
    const x = new ort.Tensor('float32', lattice(), [4096, 4]);
    try {
      const { mask } = await session.run({ features: x });
      try {
        if (
          mask?.type !== 'float32' ||
          mask.dims.length !== 2 ||
          mask.dims[0] !== 4096 ||
          mask.dims[1] !== 1 ||
          mask.data.length !== 4096 ||
          !mask.data.every((v) => Number.isFinite(v) && v >= 0 && v <= 1)
        )
          throw Error('Invalid mask.');
        return mask.data.slice();
      } finally {
        mask?.dispose();
      }
    } finally {
      x.dispose();
    }
  } finally {
    await session.release();
  }
}
