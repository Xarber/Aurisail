// SPDX-License-Identifier: AGPL-3.0-only
import { accepts, controlSchema, type Frame, type Track, type Control } from '../protocol/index.ts';

export const idle = (): Frame => ({ track: null, playing: false, position: 0, rate: 1, controls: [] });
export type Listener = () => void;
export interface Player {
  readonly source: 'preview' | 'local' | 'spotify' | 'remote' | 'idle';
  read(): Frame;
  subscribe(listener: Listener): () => void;
  run(command: Control, expectedId: string): boolean | Promise<boolean>;
  queue(): readonly Track[];
  select?(id: string): boolean | Promise<boolean>;
  dispose(): void;
}

export class Events {
  private readonly listeners = new Set<Listener>();
  on = (fn: Listener) => {
    this.listeners.add(fn);
    return () => {
      this.listeners.delete(fn);
    };
  };
  notify = () => {
    for (const fn of this.listeners) fn();
  };
  clear() {
    this.listeners.clear();
  }
}

export function canRun(frame: Frame, c: Control, expectedId: string) {
  return frame.track?.id === expectedId && controlSchema.safeParse(c).success && accepts(frame, c);
}
export function time(ms: number) {
  if (!Number.isFinite(ms) || ms < 0) return '–:––';
  const seconds = Math.floor(ms / 1000);
  const pad = (n: number) => String(n).padStart(2, '0');
  return [
    ...(seconds >= 3600
      ? [Math.floor(seconds / 3600), pad(Math.floor(seconds / 60) % 60)]
      : [Math.floor(seconds / 60)]),
    pad(seconds % 60),
  ].join(':');
}
export function estimate(frame: Frame, elapsedMs: number): number {
  if (!frame.track || !frame.playing || !Number.isFinite(elapsedMs)) return frame.position;
  return Math.min(
    frame.track.duration,
    Math.round(frame.position + Math.max(0, elapsedMs) * frame.rate),
  );
}
export function delta(frame: Frame, seconds: number): Control {
  return {
    action: 'seek',
    value: Math.round(
      Math.max(0, Math.min(frame.track?.duration ?? 0, frame.position + seconds * 1000)),
    ),
  };
}
export function scrub(frame: Frame, fraction: number): Control {
  const unit = Number.isFinite(fraction) ? Math.max(0, Math.min(1, fraction)) : 0;
  return { action: 'seek', value: Math.round((frame.track?.duration ?? 0) * unit) };
}

export class SleepTimer {
  private expires: number | undefined;
  start(minutes: number, now = Date.now()) {
    if (!Number.isFinite(minutes) || minutes <= 0 || minutes > 1440)
      throw Error('Choose a timer between 1 second and 24 hours');
    this.expires = now + Math.max(1000, Math.round(minutes * 60000));
  }
  cancel() {
    this.expires = undefined;
  }
  remaining(now = Date.now()) {
    return this.expires === undefined ? null : Math.max(0, this.expires - now);
  }
  async check(player: Player, now = Date.now()) {
    if (this.remaining(now) !== 0) return 'waiting';
    this.cancel();
    const { track, playing, controls } = player.read();
    if (!track || !playing) return 'idle';
    if (!controls.includes('pause')) return 'restricted';
    return (await player.run({ action: 'pause' }, track.id)) ? 'paused' : 'restricted';
  }
}

// At most one skip per item. A long blocked run must never loop the queue.
export class BlockGuard {
  private last?: string;
  private attempts = 0;
  check(frame: Frame, tracks: readonly string[], artists: readonly string[]) {
    const t = frame.track;
    if (!t || !frame.playing || t.kind === 'episode' || this.last === t.id) return false;
    const blocked =
      tracks.includes(t.id) ||
      (!!t.artist &&
        artists.some((a) => a.trim() && a.trim().toLowerCase() === t.artist?.trim().toLowerCase()));
    if (!blocked) {
      this.attempts = 0;
      this.last = undefined;
      return false;
    }
    if (!frame.controls.includes('next') || this.attempts >= 5) return false;
    this.last = t.id;
    this.attempts++;
    return true;
  }
}
