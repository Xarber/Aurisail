// SPDX-License-Identifier: AGPL-3.0-only
// This training corpus consists entirely of generated dimensionless feature
// vectors. No waveforms, music datasets, speech samples or external weights.
function random(seed) {
  let x = seed;
  return () => {
    x = (Math.imul(x, 1664525) + 1013904223) >>> 0;
    return x / 4294967296;
  };
}
const clamp = (v) => Math.min(1, Math.max(0, v));
// Four normalized descriptors of one time-frequency region. Draw a mixture
// from synthetic classes and predict the proportion of centered voice energy.
export function examples(seed, count) {
  const next = random(seed);
  const vary = (value, spread) => clamp(value + (next() + next() + next() - 1.5) * spread);
  return Array.from({ length: count }, () => {
    const voice = [vary(0.976, 0.07), vary(0.9, 0.2), vary(0.76, 0.41), vary(0.76, 0.37)];
    const other = [
      [vary(0.46, 0.45), next(), next(), next()], // stereo background
      [vary(0.94, 0.08), vary(0.08, 0.16), next(), next()], // out-of-band centered source
      [vary(0.9, 0.15), next(), vary(0.1, 0.13), vary(0.16, 0.26)], // transient
      [vary(0.8, 0.21), next(), vary(0.72, 0.28), vary(0.23, 0.27)], // weaker harmonic support
    ][Math.floor(next() * 4)];
    const p = next();
    const target = p < 0.24 ? 0 : p > 0.76 ? 1 : (p - 0.24) / 0.52;
    const x = voice.map((v, i) => vary(target * v + (1 - target) * other[i], 0.025));
    return { x, target };
  });
}
export function predict(model, x, hidden) {
  let z = model.bias;
  for (let h = 0; h < model.width; h++) {
    let v = model.offset[h];
    for (let j = 0; j < 4; j++) v += model.input[j * model.width + h] * x[j];
    hidden[h] = Math.tanh(v);
    z += hidden[h] * model.output[h];
  }
  return 1 / (1 + Math.exp(-z));
}
export function train(width) {
  const randomValue = random(777 + width);
  const weights = (n) => Float64Array.from({ length: n }, () => randomValue() * 1.4 - 0.7);
  const model = {
    width,
    input: weights(4 * width),
    offset: weights(width),
    output: weights(width),
    bias: 0,
  };
  const data = examples(0x714029, 8192);
  const hidden = new Float64Array(width);
  const epochs = width <= 6 ? 18 : 72;
  for (let epoch = 0; epoch < epochs; epoch++) {
    const step = (0.045 * (1 - (0.94 * epoch) / epochs)) / Math.sqrt(width / 6);
    for (const { x, target } of data) {
      const y = predict(model, x, hidden);
      const diff = (target - y) * step;
      for (let i = 0; i < width; i++) {
        const delta = diff * model.output[i] * (1 - hidden[i] * hidden[i]);
        model.output[i] += diff * hidden[i];
        model.offset[i] += delta;
        for (let f = 0; f < 4; f++) model.input[f * width + i] += delta * x[f];
      }
      model.bias += diff;
    }
  }
  for (const part of ['input', 'offset', 'output']) model[part] = Float32Array.from(model[part]);
  model.bias = Math.fround(model.bias);
  return model;
}
