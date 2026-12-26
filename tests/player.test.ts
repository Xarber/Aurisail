// SPDX-License-Identifier: AGPL-3.0-only
import { describe, it, expect, vi } from 'vitest';
import {
  BlockGuard,
  SleepTimer,
  time,
  scrub,
  delta,
  idle,
  estimate,
} from '../packages/player-core/player.ts';
import { preview } from '../packages/player-core/timeline.ts';
import {
  createSpotify,
  destination,
  navigate,
  projectTrack,
  fromHost,
  type Host,
} from '../packages/spotify-adapter/index.ts';
import type { Frame, Track, Control } from '../packages/protocol/index.ts';
const tracks: Track[] = [
  { id: 'a', kind: 'track', duration: 1000, title: 'Fixture', artist: 'Studio' },
  { id: 'b', kind: 'track', duration: 2000, title: 'Second' },
  { id: 'c', kind: 'episode', duration: 3000, title: 'Last' },
];
const item = {
  uri: 'spotify:track:AbCD',
  name: 'Test',
  duration: { milliseconds: 30000 },
  artists: [{ name: 'River' }],
  album: { name: 'North' },
  metadata: { credentials: 'hidden' },
};
const permissions = {
  canSeek: true,
  canPause: true,
  canResume: true,
  canSkipPrevious: true,
  canSkipNext: true,
  canToggleRepeatContext: true,
  canToggleRepeatTrack: true,
  canToggleShuffle: true,
};
function host() {
  const listeners = new Map<string, () => void>();
  const api = {
    data: { item, restrictions: { ...permissions } },
    getProgress: () => 8,
    getDuration: () => 30000,
    isPlaying: vi.fn(() => true),
    getVolume: () => 0.5,
    getShuffle: () => true,
    getRepeat: () => 1,
    next: vi.fn(),
    back: vi.fn(),
    play: vi.fn(),
    pause: vi.fn(),
    seek: vi.fn(),
    setVolume: vi.fn(),
    toggleRepeat: vi.fn(),
    toggleShuffle: vi.fn(),
    addEventListener: vi.fn((key: string, fn: () => void) => {
      listeners.set(key, fn);
    }),
    removeEventListener: vi.fn((key: string) => {
      listeners.delete(key);
    }),
  };
  return {
    shared: { Player: api, Queue: { nextTracks: [{ contextTrack: item }, item, null] } } satisfies Host,
    api,
    listeners,
  };
}
describe('documented adapter', () => {
  it('projects only recognized metadata and idle for nonmedia or missing durations', () => {
    expect(projectTrack(item)).toEqual({
      id: 'spotify:track:AbCD',
      kind: 'track',
      title: 'Test',
      artist: 'River',
      duration: 30000,
      album: 'North',
    });
    for (const entry of [
      null,
      {},
      'bad',
      { ...item, type: 'ad' },
      { ...item, provider: 'ad' },
      { ...item, mediaType: 'ad' },
      { ...item, metadata: { is_advertisement: true } },
      { ...item, metadata: { is_ad: 'true' } },
      { uri: 'spotify:episode:test', name: 'Some topic' },
    ])
      expect(projectTrack(entry)).toBeNull();
    expect(
      projectTrack({
        uri: 'spotify:episode:X',
        metadata: { title: '\nTopic', show_name: 'Show', duration: '120' },
      }),
    ).toMatchObject({ kind: 'episode', title: 'Topic', artist: 'Show', duration: 120 });
    expect(projectTrack({ ...item, uri: 'spotify:local:my:private:file' })?.id).not.toContain('private');
    const { shared, api } = host();
    expect(fromHost(shared)).toMatchObject({ position: 8, playing: true, shuffle: true, repeat: 1 });
    api.getProgress = () => Number.NaN;
    expect(fromHost(shared)).toEqual(idle());
    api.getDuration = () => {
      throw Error();
    };
    expect(fromHost(shared)).toEqual(idle());
  });
  it('guards restrictions, stale IDs, failed calls, event delivery and cleanup', () => {
    const { api, shared, listeners } = host();
    const player = createSpotify(shared),
      callback = vi.fn(),
      off = player.subscribe(callback);
    const run = (cmd: Control) => player.run(cmd, item.uri);
    expect(listeners.size).toBe(4);
    listeners.get('songchange')?.();
    expect(callback).toHaveBeenCalledOnce();
    off();
    listeners.get('appchange')?.();
    expect(callback).toHaveBeenCalledOnce();
    expect(player.queue()).toHaveLength(2);
    expect(player.run({ action: 'next' }, 'changed')).toBe(false);
    for (const action of ['pause', 'previous', 'next', 'shuffle', 'repeat'] as const)
      expect(run({ action })).toBe(true);
    for (const fn of [api.back, api.pause, api.next, api.toggleShuffle, api.toggleRepeat])
      expect(fn).toHaveBeenCalledOnce();
    expect(run({ action: 'play' })).toBe(false);
    api.isPlaying.mockReturnValue(false);
    expect(run({ action: 'play' })).toBe(true);
    expect(api.play).toHaveBeenCalledOnce();
    expect(run({ action: 'seek', value: 1 })).toBe(true);
    expect(api.seek).toHaveBeenLastCalledWith(0);
    expect(run({ action: 'seek', value: 555 })).toBe(true);
    expect(api.seek).toHaveBeenLastCalledWith(555);
    expect(run({ action: 'seek', value: 555555 })).toBe(false);
    expect(run({ action: 'volume', value: -0.1 })).toBe(false);
    expect(run({ action: 'volume', value: 0 })).toBe(true);
    expect(api.setVolume).toHaveBeenCalledWith(0);
    expect(run({ action: 'rate', value: 2 })).toBe(false);
    api.data.restrictions.canSkipNext = false;
    expect(run({ action: 'next' })).toBe(false);
    Object.assign(api.data.restrictions, { disallowSeekingReasons: ['account'] });
    expect(run({ action: 'seek', value: 50 })).toBe(false);
    api.play.mockImplementation(() => {
      throw Error('offline');
    });
    expect(run({ action: 'play' })).toBe(false);
    api.data.item = { ...item, uri: 'spotify:ad:abc' };
    expect(player.read()).toEqual(idle());
    expect(player.queue()).toEqual([]);
    expect(run({ action: 'next' })).toBe(false);
    player.dispose();
    player.dispose();
    expect(listeners.size).toBe(0);
    expect(run({ action: 'play' })).toBe(false);
    expect(player.read()).toEqual(idle());
  });
  it('degrades when partial host methods fail', () => {
    const { shared, api, listeners } = host();
    api.addEventListener
      .mockImplementationOnce((k, fn) => {
        listeners.set(k, fn);
      })
      .mockImplementationOnce(() => {
        throw Error('missing');
      });
    expect(() => createSpotify(shared)).toThrow('missing');
    expect(listeners.size).toBe(0);
    const player = createSpotify(shared);
    Object.defineProperty(shared, 'Queue', {
      get() {
        throw Error();
      },
    });
    expect(player.queue()).toEqual([]);
    api.getVolume = () => -1;
    expect(player.read().controls).not.toContain('volume');
    api.removeEventListener.mockImplementation(() => {
      throw Error();
    });
    player.dispose();
  });
  it('allows only known route forms', () => {
    const { shared } = host();
    const push = vi.fn(),
      h = { ...shared, Platform: { History: { push } } };
    expect(navigate(shared, 'spotify:home')).toBe(false);
    for (const [uri, path] of [
      ['spotify:home', '/'],
      ['spotify:search', '/search'],
      ['spotify:collection', '/collection'],
      ['spotify:artist:0123456789012345678901', '/artist/0123456789012345678901'],
    ] as const) {
      expect(destination(uri)).toEqual(path);
      expect(navigate(h, uri)).toBe(true);
      expect(push).toHaveBeenLastCalledWith(path);
    }
    expect(navigate(h, 'javascript:alert(1)')).toBe(false);
    push.mockImplementation(() => {
      throw Error();
    });
    expect(navigate(h, 'spotify:home')).toBe(false);
  });
});
describe('playback clock', () => {
  it('respects stop, seek, speed, shuffle and repeat in isolated preview', () => {
    let t = 10;
    const p = preview(tracks, () => t),
      run = (c: Control) => p.run(c, p.read().track?.id ?? '');
    expect(p.queue()).toEqual(tracks.slice(1));
    expect(p.select?.('missing')).toBe(false);
    expect(run({ action: 'play' })).toBe(true);
    t += 300;
    expect(p.read().position).toBe(300);
    run({ action: 'pause' });
    t += 10;
    expect(p.read().position).toBe(300);
    run({ action: 'seek', value: 800 });
    run({ action: 'play' });
    t += 201;
    expect(p.read().track?.id).toBe('b');
    run({ action: 'previous' });
    expect(p.read().track?.id).toBe('a');
    run({ action: 'shuffle' });
    run({ action: 'next' });
    expect(p.read().track?.id).toBe('c');
    run({ action: 'rate', value: 2 });
    t += 100;
    expect(p.read().position).toBe(200);
    t += 1800;
    expect(p.read().playing).toBe(false);
    run({ action: 'play' });
    expect(p.read().position).toBe(0);
    run({ action: 'shuffle' });
    run({ action: 'repeat' });
    t += 4000;
    expect(p.read().track?.id).toBe('a');
    run({ action: 'repeat' });
    t += 1100;
    expect(p.read().track?.id).toBe('a');
    expect(p.select?.('b')).toBe(true);
    p.dispose();
    expect(p.read()).toEqual(idle());
    expect(p.queue()).toEqual([]);
    expect(run({ action: 'play' })).toBe(false);
  });
  it('clamps both ends, including hour rollover and invalid times', () => {
    const f = preview(tracks).read();
    expect(time(-1)).toBe('–:––');
    expect(time(0)).toBe('0:00');
    expect(time(3661000)).toBe('1:01:01');
    expect(delta(f, 15)).toMatchObject({ value: 1000 });
    expect(delta(f, -15)).toMatchObject({ value: 0 });
    expect(delta(idle(), 42)).toMatchObject({ value: 0 });
    expect(scrub(f, 0.3)).toMatchObject({ value: 300 });
    expect(scrub(idle(), Number.NaN)).toMatchObject({ value: 0 });
    expect(estimate({ ...f, playing: true }, Number.NaN)).toBe(0);
    expect(estimate({ ...f, playing: true }, 2000)).toBe(1000);
  });
  it('uses a wall clock timer and does not send stale or unauthorized commands', async () => {
    const timer = new SleepTimer(),
      p = preview(tracks, () => 0);
    expect(() => timer.start(0)).toThrow();
    expect(() => timer.start(1441)).toThrow();
    timer.start(1, 0);
    expect(await timer.check(p, 59999)).toBe('waiting');
    expect(await timer.check(p, 60000)).toBe('idle');
    p.run({ action: 'play' }, 'a');
    timer.start(2, 0);
    expect(await timer.check(p, 125000)).toBe('paused');
    expect(p.read().playing).toBe(false);
    expect(timer.remaining()).toBeNull();
    const locked = { ...p, read: () => ({ ...p.read(), playing: true, controls: [] }) };
    timer.start(1, 0);
    expect(await timer.check(locked, 60001)).toBe('restricted');
    p.dispose();
  });
  it('only skips eligible tracks once, with a consecutive guard', () => {
    const guard = new BlockGuard();
    const song = (id: string): Frame => ({
      ...idle(),
      track: { id, title: 'Blocked', artist: 'River', kind: 'track', duration: 10 },
      playing: true,
      controls: ['next'],
    });
    expect(guard.check(idle(), [], [])).toBe(false);
    const local = { ...song('f'), track: { ...(tracks[0] as Track), id: 'f', kind: 'local' as const } };
    expect(guard.check(local, [], [])).toBe(false);
    expect(guard.check(local, ['f'], [])).toBe(true);
    expect(
      guard.check({ ...local, track: { ...local.track, id: 'e', kind: 'episode' } }, ['e'], []),
    ).toBe(false);
    expect(guard.check(song('reset'), [], [])).toBe(false);
    expect(guard.check(song('1'), ['1'], [])).toBe(true);
    expect(guard.check(song('1'), ['1'], [])).toBe(false);
    for (let i = 2; i <= 5; i++) expect(guard.check(song(String(i)), [], [' river '])).toBe(true);
    expect(guard.check(song('6'), [], ['River'])).toBe(false);
    expect(guard.check(song('7'), [], [])).toBe(false);
    expect(guard.check({ ...song('8'), controls: [] }, [], ['River'])).toBe(false);
    expect(guard.check(song('9'), [], ['River'])).toBe(true);
  });
});
