// SPDX-License-Identifier: AGPL-3.0-only
import { it, expect, vi, afterEach, beforeEach } from 'vitest';
import {
  NativeDesk,
  type Inventory,
  type AudioPort,
  type NativeRequest,
} from '../packages/audio/native.ts';
import { flat, named } from '../packages/audio/model.ts';

const list: Inventory = {
  kind: 'devices',
  list: 8,
  backend: 'fixture',
  choices: [
    { index: 0, kind: 'cable', label: 'Private', rate: 44100 },
    { index: 1, kind: 'output', label: 'Headphones', rate: 44100 },
    { index: 2, kind: 'output', label: 'Speakers', rate: 48000 },
  ],
};
const pick = { list: 8, source: 0, output: 1, analysis: true, isolated: true, authorized: true };
const ready = { kind: 'ready', session: 8, rate: 44100 };
const done = { kind: 'done' };
const quiet = { kind: 'status', reading: null };
const pending = { kind: 'updated', pending: true };
const stats = {
  kind: 'status',
  reading: {
    blocks: 20,
    processed: 500,
    invalidFrames: 0,
    gaps: 1,
    skippedReadings: 2,
    revision: 0,
    meter: {
      frames: 1300,
      invalid: 0,
      inputPeak: 1,
      outputPeak: 1,
      rms: 0.3,
      compressionDb: 0,
      limitingDb: 0,
      latencyFrames: 20,
      bypass: false,
    },
    spectrum: { bands: Array(32).fill(0.1), level: 0.4, beat: 0.1, mid: 0.2, bass: 0.3, treble: 0.7 },
  },
};
function waitForReply() {
  let resolve!: (v: unknown) => void;
  let reject!: (v: unknown) => void;
  const promise = new Promise<unknown>((a, b) => {
    resolve = a;
    reject = b;
  });
  return { promise, resolve, reject };
}
const mock = (answer?: AudioPort) => {
  const calls: NativeRequest[] = [];
  const note = vi.fn();
  const desk = new NativeDesk(async (c) => {
    calls.push(c);
    if (answer) return answer(c);
    switch (c.op) {
      case 'scan':
        return list;
      case 'recall':
        return { kind: 'profile', saved: { revision: 'a'.repeat(64), preset: named('Quiet', flat()) } };
      case 'begin':
        return ready;
      case 'adjust':
        return pending;
      case 'inspect':
        return stats;
      default:
        return done;
    }
  }, note);
  return { calls, note, desk };
};
beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

it('enforces explicit isolated endpoints and a versioned profile', async () => {
  const { calls, desk } = mock();
  const inventory = await desk.scan();
  const saved = await desk.profile({ op: 'recall', list: 8, output: 1 });
  expect(saved?.preset.settings).toEqual(flat());
  for (const override of [
    { output: 2 },
    { source: 1 },
    { list: 1 },
    { isolated: false },
    { authorized: false },
    { output: 55 },
  ]) {
    await expect(desk.begin(inventory, { ...pick, ...override }, flat())).rejects.toThrow(/Review/);
  }
  await expect(desk.begin(list, pick, flat(), new ArrayBuffer(2097153))).rejects.toThrow(/impulse/);
  expect(calls.map((c) => c.op)).toEqual(['scan', 'recall']);
  await expect(mock(async () => ({ ...list, token: 'bad' })).desk.scan()).rejects.toThrow(
    /Unexpected response/,
  );
  await expect(mock(async () => Promise.reject('hidden\nunsafe')).desk.scan()).rejects.toThrow(
    /did not respond/,
  );
});

it('exposes local visual measurements only while live and approved', async () => {
  const { calls, note, desk } = mock();
  const see = vi.fn();
  const drop = desk.subscribe(see);
  const audio = flat();
  const impulse = new Uint8Array(17000).fill(42).buffer;
  await desk.begin(list, pick, audio, impulse);
  await vi.advanceTimersByTimeAsync(0);
  expect(desk.snapshot()?.state).toBe('active');
  expect(desk.meter.snapshot()).toMatchObject({ rate: 44100, gaps: 1, skipped: 2, blocks: 20 });
  expect(desk.spectrum(performance.now())?.bands).toHaveLength(32);
  expect(desk.spectrum(performance.now() + 500)).toBeUndefined();
  expect(desk.spectrum(performance.now() - 1)).toBeUndefined();
  expect(calls[0]).toMatchObject({
    op: 'begin',
    filter: { mode: 'load', wav: Buffer.from(impulse).toString('base64') },
  });
  await desk.adjust(audio, impulse);
  await desk.adjust({ ...audio, bass: 3 }, impulse);
  await desk.adjust(audio);
  expect(calls.filter((c) => c.op === 'adjust')).toMatchObject([
    { filter: { mode: 'keep' }, order: 1 },
    { filter: { mode: 'clear' }, order: 2 },
  ]);
  await desk.change('reset');
  expect(desk.meter.snapshot().frames).toBeUndefined();
  await vi.advanceTimersByTimeAsync(55);
  expect(desk.spectrum(performance.now())?.source).toBe('native');
  await desk.change('revokeAnalysis');
  await vi.advanceTimersByTimeAsync(200);
  expect(desk.snapshot()?.analysis).toBe(false);
  expect(desk.spectrum(performance.now())).toBeUndefined();
  drop();
  const notified = see.mock.calls.length;
  desk.stop();
  desk.stop();
  await desk.change('reset');
  await desk.adjust(flat());
  expect(desk.snapshot()).toBeUndefined();
  expect(see).toHaveBeenCalledTimes(notified);
  expect(note).not.toHaveBeenCalled();
  expect(calls.filter((c) => c.op === 'stop')).toHaveLength(1);
});

it('coalesces slider changes and resends failed impulse before accepting later controls', async () => {
  const deferred = waitForReply();
  let attempt = 0;
  const { calls, desk } = mock(async (c) => {
    if (c.op === 'begin') return ready;
    if (c.op === 'inspect') return quiet;
    if (c.op === 'adjust')
      return ++attempt === 1 ? deferred.promise : attempt === 2 ? Promise.reject('rejected') : pending;
    return done;
  });
  const ir = new Uint8Array([5, 6]).buffer;
  await desk.begin(list, pick, flat());
  const first = desk.adjust({ ...flat(), bass: 1 }, ir);
  await desk.adjust({ ...flat(), bass: 2 }, ir);
  await desk.adjust({ ...flat(), bass: 3 }, ir);
  deferred.reject('busy');
  await first;
  expect(desk.snapshot()?.error).toBe('rejected');
  await desk.adjust({ ...flat(), bass: 4 }, ir);
  expect(desk.snapshot()?.error).toBeUndefined();
  expect(calls.filter((c) => c.op === 'adjust')).toMatchObject(
    [1, 3, 4].map((bass) => ({ audio: { bass }, filter: { mode: 'load' } })),
  );
  desk.stop();
});
it('does not resume on a late permission response, stale meter or route failure', async () => {
  const held = waitForReply();
  const { desk } = mock(async (c) => (c.op === 'begin' ? held.promise : done));
  const opening = desk.begin(list, pick, flat());
  desk.stop();
  held.resolve(ready);
  await opening;
  expect(desk.snapshot()).toBeUndefined();
  const fail = mock(async (c) => (c.op === 'begin' ? { ...ready, rate: 8000 } : done));
  await expect(fail.desk.begin(list, pick, flat())).rejects.toThrow(/route/);
  const statsOnce = mock(async (c) =>
    c.op === 'begin'
      ? ready
      : c.op === 'inspect'
        ? performance.now() < 100
          ? stats
          : performance.now() < 700
            ? quiet
            : Promise.reject('Lost device')
        : done,
  );
  await statsOnce.desk.begin(list, pick, flat());
  await vi.advanceTimersByTimeAsync(20);
  expect(statsOnce.desk.meter.snapshot().blocks).toBe(20);
  await vi.advanceTimersByTimeAsync(500);
  expect(statsOnce.desk.meter.snapshot().frames).toBeUndefined();
  await vi.advanceTimersByTimeAsync(300);
  expect(statsOnce.desk.snapshot()).toBeUndefined();
  expect(statsOnce.note).toHaveBeenCalledWith('Lost device');
});
it('stops if it cannot confirm revocation and reports cleanup errors', async () => {
  const { desk, note } = mock(async (c) =>
    c.op === 'begin' ? ready : c.op === 'inspect' ? quiet : Promise.reject(c.op),
  );
  await desk.begin(list, pick, flat());
  await desk.change('revokeAnalysis');
  await vi.advanceTimersByTimeAsync(10);
  expect(desk.snapshot()).toBeUndefined();
  expect(note).toHaveBeenCalledWith('revokeAnalysis');
  expect(note).toHaveBeenCalledWith('stop');
});
