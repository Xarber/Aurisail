// SPDX-License-Identifier: AGPL-3.0-only
import { it, expect, vi } from 'vitest';
import { LocalPlayer, inspect, audioDuration, identity } from '../packages/player-core/local.ts';
import { frameSchema } from '../packages/protocol/index.ts';
const file = (name = 'River - Wave.wav') =>
  new File(['test fixture'], name, { type: 'audio/wav', lastModified: 100 });
class Media extends EventTarget {
  paused = true;
  ended = false;
  volume = 1;
  src = '';
  currentTime = 0;
  duration = 12;
  preservesPitch = true;
  playbackRate = 1;
  denied = false;
  onloadedmetadata: (() => void) | null = null;
  load() {
    this.currentTime = 0;
  }
  removeAttribute() {
    this.src = '';
  }
  pause() {
    this.paused = true;
  }
  async play() {
    if (this.denied) throw Error('denied');
    this.paused = false;
  }
  cast() {
    return this as unknown as HTMLAudioElement;
  }
}
const scan = (f: File, episode?: boolean) => inspect(f, episode, async () => 12000);
it('identifies metadata locally, bounds length and cleans up duration probes', async () => {
  expect(await identity(file())).toBe(await identity(file()));
  const media = new Media();
  const p = audioDuration(file(), () => media.cast());
  expect(media.src).toContain('blob:');
  media.onloadedmetadata?.();
  expect(await p).toBe(12000);
  expect(media.src).toBe('');
  media.duration = Infinity;
  const p2 = audioDuration(file(), () => media.cast());
  media.onloadedmetadata?.();
  await expect(p2).rejects.toThrow('Duration');
  expect((await scan(file(), true)).track).toMatchObject({
    title: 'Wave',
    artist: 'River',
    kind: 'episode',
  });
  await expect(scan(file('bad.cmd'))).rejects.toThrow('supported');
  await expect(scan(new File([], 'empty.wav'))).rejects.toThrow();
  await expect(inspect(file(), false, async () => 0)).rejects.toThrow();
});
it('selects, shuffles, restores, rates and tears down media without autoplay', async () => {
  const media = new Media();
  const p = new LocalPlayer(media.cast(), scan);
  const notify = vi.fn();
  p.subscribe(notify);
  expect(p.read().track).toBeNull();
  expect(await p.add([file(), file(), file('two.mp3'), file('three.m4a'), file('bad.js')])).toEqual({
    added: 3,
    skipped: 2,
  });
  expect(p.read().playing).toBe(false);
  const ids = p.library().map((t) => t.id);
  const first = ids[0] ?? '',
    second = ids[1] ?? '';
  expect(p.queue().length).toBe(2);
  expect(await p.run({ action: 'play' }, 'stale')).toBe(false);
  expect(await p.run({ action: 'play' }, first)).toBe(true);
  await p.run({ action: 'seek', value: 9000 }, first);
  await p.run({ action: 'volume', value: 0.32 }, first);
  await p.run({ action: 'rate', value: 1.75 }, first);
  p.linkPitch(true);
  expect(media.preservesPitch).toBe(false);
  expect(p.status().linked).toBe(true);
  expect(frameSchema.parse(p.read())).toMatchObject({
    playing: true,
    position: 9000,
    volume: 0.32,
    rate: 1.75,
  });
  expect(p.holdSpeed(second)).toBeUndefined();
  const finish = p.holdSpeed(first);
  expect(media.playbackRate).toBe(2);
  finish?.();
  expect(media.playbackRate).toBe(1.75);
  const later = p.holdSpeed(first);
  expect(await p.run({ action: 'next' }, first)).toBe(true);
  later?.();
  expect(media.playbackRate).toBe(1.75);
  expect(p.read().track?.id).toBe(second);
  await p.run({ action: 'shuffle' }, second);
  expect(p.read().shuffle).toBe(true);
  expect(p.read().track?.id).toBe(second);
  await p.run({ action: 'shuffle' }, second);
  expect(p.library().map((t) => t.id)).toEqual(ids);
  await p.run({ action: 'previous' }, second);
  await p.run({ action: 'pause' }, first);
  expect(media.paused).toBe(true);
  expect(await p.select(second)).toBe(true);
  expect(await p.select('missing')).toBe(false);
  media.denied = true;
  expect(await p.run({ action: 'play' }, second)).toBe(false);
  expect(p.status().error).toContain('retry');
  media.dispatchEvent(new Event('error'));
  expect(p.status().error).toContain('format');
  media.denied = false;
  media.dispatchEvent(new Event('ended'));
  expect(p.read().track?.id).toBe(ids[2]);
  media.dispatchEvent(new Event('ended'));
  expect(p.read().track?.id).toBe(ids[2]);
  await p.run({ action: 'repeat' }, ids[2] ?? '');
  media.dispatchEvent(new Event('ended'));
  expect(p.read().track?.id).toBe(first);
  await p.run({ action: 'repeat' }, first);
  media.dispatchEvent(new Event('ended'));
  expect(p.read().track?.id).toBe(first);
  p.dispose();
  notify.mockClear();
  expect(p.read().track).toBeNull();
  expect(media.src).toBe('');
  media.dispatchEvent(new Event('pause'));
  expect(notify).not.toHaveBeenCalled();
  await expect(p.add([file()])).rejects.toThrow();
});
it('does not repopulate an emptied or disposed player after an interrupted import', async () => {
  const p = new LocalPlayer(new Media().cast(), scan);
  await expect(p.add(Array(251).fill(file()))).rejects.toThrow();
  const pending = p.add([file()]);
  await expect(p.add([file()])).rejects.toThrow();
  p.clear();
  await pending;
  expect(p.library()).toEqual([]);
  p.dispose();
});

it('aligns the displayed position to output, keeps seeks exact and drains before advancing', async () => {
  vi.useFakeTimers();
  const media = new Media();
  const p = new LocalPlayer(media.cast(), scan);
  try {
    await p.add([file(), file('two.wav')]);
    const first = p.read().track?.id ?? '';
    const second = p.queue()[0]?.id;
    await p.run({ action: 'play' }, first);
    media.currentTime = 2;
    p.setOutputDelay(90);
    expect(p.read().position).toBe(1910);
    await p.run({ action: 'rate', value: 2 }, first);
    expect(p.read().position).toBe(1820);
    await p.run({ action: 'seek', value: 5700 }, first);
    expect(media.currentTime).toBe(5.7);
    expect(p.read().position).toBe(5700);
    media.currentTime = 5.75;
    expect(p.read().position).toBe(5700);
    media.currentTime = 6;
    expect(p.read().position).toBe(5820);
    await p.run({ action: 'pause' }, first);
    expect(p.read().position).toBe(6000);
    p.setOutputDelay(NaN);
    await p.run({ action: 'play' }, first);
    expect(p.read().position).toBe(6000);
    p.setOutputDelay(90);
    media.currentTime = 12;
    media.ended = media.paused = true;
    media.dispatchEvent(new Event('ended'));
    vi.advanceTimersByTime(45);
    expect(p.read()).toMatchObject({ position: 11910, playing: true });
    const here = p.read().track?.id;
    expect(here).toBe(first);
    await p.run({ action: 'seek', value: 1600 }, first);
    vi.advanceTimersByTime(100);
    expect(p.read().track?.id).toBe(first);
    media.currentTime = 12;
    media.dispatchEvent(new Event('ended'));
    vi.advanceTimersByTime(91);
    expect(p.read().track?.id).toBe(second);
    media.dispatchEvent(new Event('ended'));
    p.clear();
    vi.advanceTimersByTime(100);
    expect(p.read().track).toBeNull();
  } finally {
    p.dispose();
    vi.useRealTimers();
  }
});
