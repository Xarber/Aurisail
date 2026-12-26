// SPDX-License-Identifier: AGPL-3.0-only
// Minimal producer for the four fixed nodes below. There is intentionally no
// general model parser. Only exact, reviewed digests enter ONNX Runtime.
import assert from 'node:assert/strict';
function uint(n) {
  assert(Number.isSafeInteger(n) && n >= 0 && n < 0x1000000);
  const bytes = [];
  do {
    bytes.push((n & 127) | (n > 127 ? 128 : 0));
    n >>>= 7;
  } while (n > 0);
  return Buffer.from(bytes);
}
const join = (...items) => Buffer.concat(items);
const num = (n, value) => join(uint(n * 8), uint(value));
function msg(n, ...items) {
  const data = join(
    ...items.map((value) => (typeof value === 'string' ? Buffer.from(value, 'utf8') : value)),
  );
  return join(uint(n * 8 + 2), uint(data.length), data);
}
function shape(tag, name, dims) {
  return msg(
    tag,
    msg(1, name),
    msg(2, msg(1, num(1, 1), msg(2, ...dims.map((v) => msg(1, num(1, v)))))),
  );
}
function constant(name, dims, array) {
  assert.equal(
    dims.reduce((a, b) => a * b, 1),
    array.length,
  );
  const bytes = Buffer.alloc(4 * array.length);
  for (let i = 0; i < array.length; i++) {
    assert.ok(Number.isFinite(array[i]));
    bytes.writeFloatLE(array[i], i * 4);
  }
  return msg(5, msg(1, ...dims.map(uint)), num(2, 1), msg(8, name), msg(9, bytes));
}
function node(op, out, ...inputs) {
  return msg(1, ...inputs.map((x) => msg(1, x)), msg(2, out), msg(3, `step_${out}`), msg(4, op));
}
export function encode({ width, input, output, offset, bias }) {
  const graph = msg(
    7,
    node('Gemm', 'projection', 'features', 'w0', 'b0'),
    node('Tanh', 'hidden', 'projection'),
    node('Gemm', 'score', 'hidden', 'w1', 'b1'),
    node('Sigmoid', 'mask', 'score'),
    msg(2, 'Aurisail stereo voice mask'),
    constant('w0', [4, width], input),
    constant('b0', [width], offset),
    constant('w1', [width, 1], output),
    constant('b1', [1], [bias]),
    shape(11, 'features', [4096, 4]),
    shape(12, 'mask', [4096, 1]),
  );
  return join(
    num(1, 8),
    msg(2, 'Aurisail'),
    msg(3, '1'),
    num(5, 1),
    msg(6, 'SPDX-License-Identifier: AGPL-3.0-only. Trained on generated descriptors only.'),
    graph,
    msg(8, num(2, 13)),
  );
}
