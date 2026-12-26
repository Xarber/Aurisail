// SPDX-License-Identifier: AGPL-3.0-only
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { compare, verified } from '../public/audio/verified.mjs';

const pin = JSON.parse(readFileSync('config/voice-models.json', 'utf8')).models[0];
const truth = readFileSync('public/models/light-1.onnx');
const url = '/models/light-1.onnx';
const noop = () => {};
test('model transfer verifies every decoded byte before use', async () => {
  const counts = [];
  const data = await verified(
    url,
    pin,
    (n) => counts.push(n),
    async (path, options) => {
      assert.equal(path, url);
      assert.equal(options.credentials, 'omit');
      assert.equal(options.redirect, 'error');
      assert.equal(options.mode, 'same-origin');
      return new Response(
        new ReadableStream({
          start(c) {
            c.enqueue(truth.slice(0, 420));
            c.enqueue(truth.slice(420));
            c.close();
          },
        }),
        { headers: { 'content-length': String(pin.bytes) } },
      );
    },
  );
  assert.deepEqual(Array.from(data), Array.from(truth));
  assert.deepEqual(counts, [420, truth.length]);
  const bad = Buffer.from(truth);
  bad[33] ^= 5;
  for (const sample of [
    new Response(null),
    new Response(bad),
    new Response(truth, { status: 206 }),
    new Response(truth.subarray(0, -1)),
    new Response(Buffer.concat([truth, Buffer.from([1])])),
    new Response(truth, { headers: { 'content-length': '10000' } }),
  ]) {
    await assert.rejects(verified(url, pin, noop, async () => sample));
    assert(!sample.body?.locked);
  }
  const table = readFileSync('public/models/light-1.lut');
  const expected = Float32Array.from(table, (c) => c / 255);
  compare(table, expected);
  assert.throws(() => compare(table.slice(0, 1024), expected));
  assert.throws(() => compare(table, expected.slice(1)));
  for (const value of [0.5, NaN, Infinity]) {
    expected[0] = value;
    assert.throws(() => compare(table, expected));
  }
});
