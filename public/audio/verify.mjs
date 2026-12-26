// SPDX-License-Identifier: AGPL-3.0-only
import { identity } from '../ort/identity.mjs';
import { execute } from './model.mjs';
import { compare, verified } from './verified.mjs';
async function run({ id, verify }) {
  const model = identity.models.find((row) => row.id === id);
  if (!model || typeof verify !== 'boolean') throw Error('Unrecognized request.');
  const url = `./../models/${model.id}-${model.version}`;
  const total = model.bytes + (verify ? identity.wasm.bytes + 4096 : 0);
  let progress = -1;
  function report(bytes) {
    const percent = Math.floor((bytes / total) * 100);
    if (progress !== percent) {
      self.postMessage({ type: 'progress', percent });
      progress = percent;
    }
  }
  const graph = await verified(new URL(`${url}.onnx`, import.meta.url), model, report);
  if (!verify) {
    self.postMessage({ type: 'file', file: graph.buffer }, [graph.buffer]);
    return;
  }
  const table = await verified(
    new URL(`${url}.lut`, import.meta.url),
    { bytes: 4096, sha256: model.table },
    (n) => report(model.bytes + n),
  );
  const binary = await verified(
    new URL('../ort/ort-wasm-simd-threaded.wasm', import.meta.url),
    identity.wasm,
    (n) => report(model.bytes + 4096 + n),
  );
  self.postMessage({ type: 'running' });
  const ort = await import('../ort/ort.wasm.bundle.min.mjs');
  if (ort.env.versions.web !== identity.runtime) throw Error('Runtime mismatch.');
  ort.env.wasm.wasmBinary = binary;
  const result = await execute(ort, graph);
  compare(table, result);
  self.postMessage({ type: 'verified' });
}
self.onmessage = ({ data }) => {
  self.onmessage = null;
  run(data)
    .catch(() => self.postMessage({ type: 'failed' }))
    .finally(() => self.close());
};
