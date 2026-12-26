// SPDX-License-Identifier: AGPL-3.0-only
import { it, expect, vi, afterEach } from 'vitest';
import { AudioLink, Monitor } from '../packages/audio/driver.ts';
import { flat } from '../packages/audio/model.ts';
import type { LocalPlayer } from '../packages/player-core/local.ts';
const simulate = () => {
  const send = vi.fn();
  const worker = { postMessage: send, terminate: vi.fn() } as unknown as Worker;
  const stopped = vi.fn(),
    monitor = new Monitor();
  const driver = new AudioLink(monitor, stopped, () => worker);
  const event = (type: string, data: object = {}) =>
    worker.onmessage?.(new MessageEvent('message', { data: { ...data, type } }));
  const port = { postMessage: vi.fn(), close: vi.fn() };
  const node = { port, connect: vi.fn(), disconnect: vi.fn() };
  vi.stubGlobal('AudioWorkletNode', function testWorklet() {
    return node;
  });
  const audio = Object.assign(new EventTarget(), { paused: false, seeking: false, pause: vi.fn() });
  const input = { connect: vi.fn(), disconnect: vi.fn() };
  const output = {};
  const context = {
    sampleRate: 44100,
    outputLatency: 0.02,
    audioWorklet: { addModule: vi.fn(async () => {}) },
    state: 'running',
  };
  const local = {
    audio,
    setOutputDelay: vi.fn(),
    bus: { connect: async () => ({ context, input, output }) },
  } as unknown as LocalPlayer;
  return { worker, event, driver, node, send, monitor, stopped, audio, local, context, input, output };
};
afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});
it('previews without activation, rejects invalid configuration and shuts down bounded jobs', async () => {
  const { event, driver, worker, send } = simulate();
  const request = driver.update(flat(), undefined, 44100);
  expect(send).not.toHaveBeenCalled();
  event('loaded');
  await Promise.resolve();
  expect(send.mock.calls[0]?.[0]).toMatchObject({ live: false, rate: 44100 });
  event('invalid', { id: 1, message: 'rejected' });
  await expect(request).rejects.toThrow('rejected');
  const next = driver.update(flat());
  await Promise.resolve();
  event('ready', { id: 99, curve: [] });
  driver.stop();
  driver.stop();
  await expect(next).rejects.toThrow('stopped');
  await expect(driver.update(flat())).rejects.toThrow('stopped');
  expect(worker.terminate).toHaveBeenCalledTimes(1);
  expect(driver.active).toBe(false);
});
it('connects after confirmation only, clears suspended history and restores direct audio on worker failure', async () => {
  const { driver, local, event, send, input, output, audio, stopped, node, monitor } = simulate();
  const changed = vi.fn(),
    unwatch = monitor.subscribe(changed);
  const filter = new ArrayBuffer(60);
  event('loaded');
  const request = driver.open(local, flat(), filter);
  await vi.waitFor(() => expect(send).toHaveBeenCalledTimes(1));
  expect(input.disconnect).not.toHaveBeenCalled();
  expect(send.mock.calls[0]?.[0]).toMatchObject({
    live: true,
    rate: 44100,
    preset: { settings: { enabled: true } },
  });
  event('ready', { id: 1, curve: [2] });
  expect(await request).toEqual([2]);
  expect(driver.active).toBe(true);
  await expect(driver.open(local, flat())).rejects.toThrow();
  expect(input.disconnect).toHaveBeenCalledWith(output);
  expect(input.connect).toHaveBeenCalledWith(node);
  expect(monitor.snapshot().deviceDelay).toBe(0.02);
  const update = driver.update(flat(), filter);
  await Promise.resolve();
  expect(send.mock.calls.at(-1)?.[0].filter).toBeUndefined();
  event('ready', { id: 2, curve: [3] });
  await update;
  event('meter', { input: 0.1, output: 0.08, latency: 2048 });
  event('timing', { missed: 4, delay: 1024 });
  expect(local.setOutputDelay).toHaveBeenLastCalledWith(90);
  expect(monitor.snapshot()).toMatchObject({ input: 0.1, output: 0.08, missed: 4 });
  audio.seeking = true;
  audio.dispatchEvent(new Event('seeking'));
  expect(node.port.postMessage).toHaveBeenLastCalledWith({ type: 'clear', running: false });
  expect(monitor.snapshot().input).toBeUndefined();
  event('meter', { input: 0.3 });
  expect(monitor.snapshot().input).toBeUndefined();
  audio.seeking = false;
  audio.dispatchEvent(new Event('seeked'));
  expect(node.port.postMessage).toHaveBeenLastCalledWith({ type: 'clear', running: true });
  unwatch();
  changed.mockClear();
  event('fault');
  expect(stopped).toHaveBeenCalledOnce();
  expect(audio.pause).toHaveBeenCalledOnce();
  expect(local.setOutputDelay).toHaveBeenLastCalledWith(0);
  expect(input.connect).toHaveBeenLastCalledWith(output);
  expect(input.disconnect).toHaveBeenLastCalledWith(node);
  expect(driver.active).toBe(false);
  expect(changed).not.toHaveBeenCalled();
  event('fault');
  audio.dispatchEvent(new Event('playing'));
  expect(stopped).toHaveBeenCalledOnce();
});
it('keeps the direct path while startup fails or is cancelled', async () => {
  vi.useFakeTimers();
  const v = simulate();
  const request = v.driver.update(flat());
  vi.advanceTimersByTime(11000);
  await expect(request).rejects.toThrow();
  expect(v.stopped).toHaveBeenCalledOnce();
  const w = simulate();
  w.event('loaded');
  w.context.audioWorklet.addModule.mockRejectedValueOnce(Error());
  await expect(w.driver.open(w.local, flat())).rejects.toThrow(/could not load/);
  w.driver.stop();
  expect(w.input.disconnect).not.toHaveBeenCalled();
  const a = simulate();
  a.event('loaded');
  a.send.mockImplementationOnce(() => {
    throw Error();
  });
  await expect(a.driver.update(flat())).rejects.toThrow();
  const b = simulate();
  b.event('loaded');
  const result = b.driver.open(b.local, flat());
  b.driver.stop();
  await expect(result).rejects.toThrow();
});

it('drains only a natural ending and cancels that timer on a new seek', async () => {
  const { driver, local, event, audio, node } = simulate();
  event('loaded');
  const open = driver.open(local, flat());
  await vi.waitFor(() => expect(driver.rate).toBe(44100));
  event('ready', { id: 1, curve: [] });
  await open;
  vi.useFakeTimers();
  event('timing', { delay: 1024 });
  event('meter', { latency: 2048 });
  node.port.postMessage.mockClear();
  Object.assign(audio, { paused: true, ended: true });
  audio.dispatchEvent(new Event('pause'));
  audio.dispatchEvent(new Event('ended'));
  vi.advanceTimersByTime(69);
  expect(node.port.postMessage).not.toHaveBeenCalled();
  vi.advanceTimersByTime(1);
  expect(node.port.postMessage).toHaveBeenLastCalledWith({ type: 'clear', running: false });
  audio.dispatchEvent(new Event('ended'));
  Object.assign(audio, { paused: false, ended: false });
  audio.dispatchEvent(new Event('seeked'));
  vi.advanceTimersByTime(75);
  expect(node.port.postMessage).toHaveBeenCalledTimes(2);
  expect(node.port.postMessage).toHaveBeenLastCalledWith({ type: 'clear', running: true });
  driver.stop();
});
