// SPDX-License-Identifier: AGPL-3.0-only
import * as ort from 'onnxruntime-web/wasm';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, mkdirSync, copyFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { train, predict, examples } from './train.mjs';
import { encode } from './onnx.mjs';
import { execute, lattice } from '../../public/audio/model.mjs';

const write = process.argv.includes('--write');
const hash = (data) => createHash('sha256').update(data).digest('hex');
const ortVersion = ort.env.versions.web;
assert.equal(ortVersion, '1.31.1');
const destination = 'public/models';
const manifest = 'config/voice-models.json';
const models = [];
const grid = lattice();
mkdirSync(destination, { recursive: true });
mkdirSync('public/ort', { recursive: true });
for (const file of ['ort.wasm.bundle.min.mjs', 'ort-wasm-simd-threaded.wasm']) {
  copyFileSync(`node_modules/onnxruntime-web/dist/${file}`, `public/ort/${file}`);
}
for (const [id, width, fft, overlap] of [
  ['light', 6, 512, 2],
  ['focus', 24, 2048, 4],
]) {
  const network = train(width);
  const data = encode(network);
  const base = `${destination}/${id}-1`;
  if (write) writeFileSync(`${base}.onnx`, data);
  else assert.deepEqual(readFileSync(`${base}.onnx`), data, `${id}: graph or training drift`);
  // No arbitrary graph reaches the inference engine, including on CI.
  const output = await execute(ort, data);
  const table = Buffer.alloc(4096);
  let error = 0;
  const hidden = new Float64Array(width);
  for (let i = 0; i < 4096; i++) {
    const ref = predict(network, grid.subarray(i * 4, i * 4 + 4), hidden);
    error = Math.max(error, Math.abs(output[i] - ref));
    table[i] = Math.round(output[i] * 255);
  }
  assert(error < 0.00001);
  if (write) writeFileSync(`${base}.lut`, table);
  const compiled = readFileSync(`${base}.lut`);
  assert.equal(compiled.length, 4096);
  assert(compiled.every((v, i) => Math.abs(output[i] - v / 255) <= 0.002));
  const series = examples(0x71a44, 2048);
  const mae =
    series.reduce((sum, t) => sum + Math.abs(t.target - predict(network, t.x, hidden)), 0) /
    series.length;
  assert(mae < 0.25);
  assert(compiled[4095] > 200 && compiled[0] < 16);
  const record = {
    id,
    version: 1,
    width,
    fft,
    overlap,
    bytes: data.length,
    sha256: hash(data),
    table: hash(compiled),
    license: 'AGPL-3.0-only',
    author: 'Aurisail contributors',
  };
  models.push(record);
  console.log(
    id,
    JSON.stringify({
      bytes: data.length,
      descriptors: series.length,
      mae,
      maximumReferenceError: error,
      center: compiled[4095],
      offAxis: compiled[4080],
      silence: compiled[0],
    }),
  );
}
const json = {
  schema: 1,
  ir: 8,
  opset: 13,
  challenge: 'stereo-center-mask-v1',
  runtime: ortVersion,
  input: [4096, 4],
  output: [4096, 1],
  models,
};
if (write) writeFileSync(manifest, `${JSON.stringify(json, null, 2)}\n`);
else assert.deepEqual(JSON.parse(readFileSync(manifest, 'utf8')), json);
// Keep a tiny trusted registry beside the staged runtime for the isolated verifier.
const wasm = readFileSync('public/ort/ort-wasm-simd-threaded.wasm');
writeFileSync(
  'public/ort/identity.mjs',
  `export const identity=${JSON.stringify({ ...json, wasm: { bytes: wasm.length, sha256: hash(wasm) } })};\n`,
);
