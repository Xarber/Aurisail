// SPDX-License-Identifier: AGPL-3.0-only
import { Engine } from './core.mjs';
let engine;
let channel;
let epoch = -1;
let next = -1;
let time = 0;
let invalid = 0;
const peaks = [0, 0, 0, 0, 0];
let outputRate;
let samples = 0;
let power = 0;
let latency = 0;

function reset() {
  engine.reset();
  peaks.fill(0);
  power = samples = latency = 0;
  next = -1;
}
function error() {
  channel?.close();
  self.postMessage({ type: 'fault' });
  self.close();
}
function render({ data }) {
  try {
    if (data.type === 'clear') {
      reset();
      epoch = data.epoch;
      return;
    }
    const { serial, block } = data;
    if (data.epoch !== epoch || serial !== next) {
      reset();
      epoch = data.epoch;
    }
    next = serial + 1;
    const m = engine.process(block);
    // Transfer the same buffer back on its private port. No sample messages to UI.
    const count = block.length / 2;
    channel.postMessage(data, [block.buffer]);
    for (let i = 0; i < 5; i++) peaks[i] = Math.max(peaks[i], m[i]);
    invalid += m[6];
    latency = m[5];
    samples += count;
    power += count * m[2] * m[2];
    const now = performance.now();
    if (now - time > 150) {
      self.postMessage({
        type: 'meter',
        input: peaks[0],
        output: peaks[1],
        rms: Math.sqrt(power / samples),
        compression: peaks[3],
        limiting: peaks[4],
        latency,
        invalid,
      });
      peaks.fill(0);
      power = samples = 0;
      time = now;
    }
  } catch {
    error();
  }
}
self.onmessage = ({ data }) => {
  if (!engine) return;
  if (data.type === 'attach' && outputRate && !channel) {
    channel = data.port;
    channel.onmessage = render;
    channel.onmessageerror = error;
  } else if (data.type === 'set') {
    try {
      const curve = engine.update(data.rate, data.preset, data.live, data.filter);
      if (data.live) outputRate = data.rate;
      self.postMessage({ type: 'ready', id: data.id, curve }, [curve.buffer]);
    } catch (e) {
      if (e instanceof WebAssembly.RuntimeError) {
        error();
        return;
      }
      self.postMessage({ type: 'invalid', id: data.id, message: e.message });
    }
  }
};
Engine.load().then((value) => {
  engine = value;
  self.postMessage({ type: 'loaded' });
}, error);
