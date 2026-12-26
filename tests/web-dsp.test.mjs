// SPDX-License-Identifier: AGPL-3.0-only
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Engine } from '../public/audio/core.mjs';
import { Pipeline } from '../public/audio/pipeline.mjs';
const compiled = new WebAssembly.Module(readFileSync('public/audio/aurisail.wasm'));
const preset = (settings) => ({ name: 'Generated', schema: 1, settings });
test('isolated Wasm library renders the named preset, EQ curve and true bypass', () => {
  const module = new Engine(compiled);
  const x = new Float32Array([0.5, -0.5, NaN, Infinity, -0, 0]);
  assert.throws(() => module.process(x), /Prepare/);
  const curve = module.update(
    48000,
    preset({ bands: [{ curve: 'peak', hz: 1000, db: -6, q: 1 }] }),
    false,
  );
  assert.equal(curve.length, 257);
  assert(Math.abs(Math.min(...curve) + 6) < 0.01);
  module.update(48000, preset({}), true);
  assert.deepEqual(Array.from(module.process(x).slice(6)), [1, 1]);
  assert.deepEqual(x, new Float32Array([0.5, -0.5, 0, 0, -0, 0]));
  module.update(48000, preset({ enabled: true, gain: -6 }), true);
  assert.throws(() => module.update(48000, preset({ gain: 50 }), true), /out of range/);
  const m = module.process(x);
  assert(Math.abs(x[0] - 0.25059) < 0.00001);
  assert.equal(m[0], 0.5);
  assert.equal(m[1], x[0]);
  assert.equal(m[7], 0);
  module.reset();
  assert(m.every((v) => v === 0));
  assert.throws(() => module.process(new Float32Array(7)), /Invalid/);
  assert.throws(() => module.process(new Float32Array(4098)), /Invalid/);
  assert.throws(() => module.update(999999, preset({}), true), /rate/);
  assert.throws(() => module.update(44100, preset({}), true), /rate changed/);
  assert.throws(() => module.update(48000, preset({ key: 'x'.repeat(131072) }), true), /large/);
});
test('impulse replacement is atomic, bounded and kept within the session', () => {
  const mod = new Engine(compiled);
  const ir = Buffer.alloc(48);
  ir.write('RIFF');
  ir.writeUInt32LE(40, 4);
  ir.write('WAVEfmt ', 8);
  ir.writeUInt32LE(16, 16);
  ir.writeUInt16LE(1, 20);
  ir.writeUInt16LE(1, 22);
  ir.writeUInt32LE(48000, 24);
  ir.writeUInt32LE(96000, 28);
  ir.writeUInt16LE(2, 32);
  ir.writeUInt16LE(16, 34);
  ir.write('data', 36);
  ir.writeUInt32LE(4, 40);
  ir.writeInt16LE(16384, 46);
  const values = preset({ enabled: true, convolution: 1 });
  assert.throws(() => mod.update(48000, values, true), /impulse/);
  mod.update(48000, values, true, ir.buffer);
  for (const length of [0, 5, 50, 2097153])
    assert.throws(() => mod.update(48000, values, true, new ArrayBuffer(length)));
  assert.throws(() => mod.update(48000, values, true, null), /impulse/);
  mod.update(48000, values, true);
  const f = new Float32Array([1, -1, 0, 0]);
  mod.process(f);
  assert.deepEqual(f, new Float32Array([0, 0, 0.5, -0.5]));
  mod.update(48000, preset({ enabled: true }), true, null);
  assert.throws(() => mod.update(48000, values, true), /impulse/);
});
test('the worklet recycles frames and ignores out-of-date replies on a seek', () => {
  const messages = [],
    events = [];
  const channel = {
    postMessage: (v, transfer) => {
      if (v.block) messages.push(structuredClone(v, { transfer }));
    },
  };
  const p = new Pipeline(channel, (e) => events.push(e));
  const render = (i, n = 128) => {
    const output = [new Float32Array(n), new Float32Array(n)];
    p.process([new Float32Array(n).fill(i)], output, 48000);
    assert.deepEqual(output[0], output[1]);
    return output[0][0];
  };
  assert.equal(render(1), 0);
  p.clear(true);
  for (let i = 1; i <= 200; i++) {
    assert.equal(render(i), Math.max(0, i - p.lag));
    channel.onmessage({ data: messages.shift() });
  }
  assert.equal(p.missed, 0);
  render(100);
  p.clear(true);
  channel.onmessage({ data: messages.shift() });
  assert.equal(render(0), 0);
  assert.equal(render(0, 256), 0);
  channel.onmessage({ data: messages.shift() });
  assert.equal(p.free.length, 23);
  assert.equal(p.missed, 0);
  for (let i = 0; i < 1000; i++) render(9, 256);
  assert.equal(messages.length, 24);
  assert.equal(events.filter((e) => e.type === 'fault').length, 1);
  assert(p.missed > 0);
  assert(events.every((e) => !('block' in e)));
});
test('the deadline discards late audio, accepts reordered arrivals and stops on impossible sizes', () => {
  const pending = [],
    events = [];
  const p = new Pipeline(
    {
      postMessage: (m) => {
        if (m.block) pending.push(m);
      },
    },
    (e) => events.push(e),
  );
  p.clear(true);
  const render = () => {
    const y = [new Float32Array(128), new Float32Array(128)];
    p.process([new Float32Array(128).fill(3), new Float32Array(128).fill(-2)], y, 48000);
    return [y[0][0], y[1][0]];
  };
  render();
  for (let i = 0; i < p.lag; i++) render();
  assert.equal(p.missed, 1);
  p.accept(pending[2]);
  p.accept(pending[0]);
  p.accept(pending[1]);
  assert.deepEqual(render(), [3, -2]);
  assert.deepEqual(render(), [3, -2]);
  assert.equal(p.missed, 1);
  p.process([], [new Float32Array(8192)], 48000);
  assert.equal(events.at(-1).type, 'fault');
});

test('compiled Light and Focus share a bounded dry delay, including across mode changes', () => {
  const engine = new Engine(compiled);
  for (const [model, frames] of [
    ['light', 512],
    ['focus', 2048],
  ]) {
    const apply = (voice) =>
      engine.update(48000, preset({ enabled: true, limiter: false, voice: { model, ...voice } }), true);
    apply({ mode: 'mix' });
    const block = new Float32Array(frames * 2).fill(0.25);
    assert.equal(engine.process(block)[5], frames);
    assert(block.every((v) => v === 0));
    apply({ mode: 'mix', level: 0.42 });
    engine.process(block);
    assert(Math.abs(block[0] - 0.25) < 0.001);
    assert.throws(() => apply({ mode: 'vocals', azimuth: 95 }), /position/);
    apply({ mode: 'vocals', azimuth: -45 });
    engine.reset();
    block.fill(0);
    for (let i = 0; i < 5; i++) {
      engine.process(block);
      assert(block.every((v) => v === 0));
    }
  }
});
