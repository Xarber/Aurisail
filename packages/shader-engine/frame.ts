// SPDX-License-Identifier: AGPL-3.0-only
import { rgb } from '../artwork/pixels.ts';
import { timeline, progress } from '../lyrics-core/timeline.ts';
import type { Lyrics } from '../lyrics-core/model.ts';
import type { Spectrum } from './audio.ts';
import type { Frame } from '../protocol/index.ts';

export interface Phrase {
  amount: number;
  phase: number;
  gap: number;
}
export function phrases(doc?: Lyrics) {
  const at = doc ? timeline(doc) : undefined;
  return (ms: number): Phrase => {
    const t = at?.(ms);
    const line = t?.active[0];
    const cue = line !== undefined ? doc?.cues[line] : undefined;
    if (cue?.start === undefined || cue.end === undefined)
      return { amount: 0, phase: 0, gap: t?.gap?.progress ?? 0 };
    const part = cue.parts.find((p) => p.start !== undefined && p.start <= ms && (p.end ?? 0) > ms);
    return { amount: 1, phase: progress(ms, part?.start ?? cue.start, part?.end ?? cue.end), gap: 0 };
  };
}
export type Vector = [number, number];
export type Colors = { accent: string; shade: string; ink: string };
export type LiveInputs = {
  frame: Frame;
  spectrum: Spectrum;
  phrase: Phrase;
  pointer: Vector;
  tilt: Vector;
  palette: Colors;
  params: readonly number[];
};
export function pack(
  out: Float32Array,
  time: number,
  delta: number,
  width: number,
  height: number,
  data: LiveInputs,
) {
  const { frame: f, spectrum: a, phrase, palette, params } = data;
  const duration = f.track?.duration ?? 0;
  out[0] = time;
  out[1] = delta;
  out[2] = Number(f.playing);
  out[3] = duration ? Math.min(1, Math.max(0, f.position / duration)) : 0;
  out[4] = f.position / 1000;
  out[5] = duration / 1000;
  out[6] = width / Math.max(height, 1);
  out[7] = 0;
  let i = 8;
  for (const color of [palette.accent, palette.shade, palette.ink]) {
    for (const n of rgb(color)) out[i++] = n / 255;
    i++;
  }
  out[11] = a.beat;
  out[15] = a.bass;
  out[19] = a.level;
  out[20] = phrase.amount;
  out[21] = phrase.phase;
  out[22] = phrase.gap;
  out[23] = a.mid;
  out.set(data.pointer, 24);
  out.set(data.tilt, 26);
  for (let i = 0; i < 4; i++) out[i + 28] = params[i] ?? 0;
  out.set(a.bands.subarray(0, 32), 32);
  out[64] = width;
  out[65] = height;
  out[66] = a.treble;
  out[67] = 0;
  for (let i = 0; i < out.length; i++) if (!Number.isFinite(out[i])) out[i] = 0;
  return out;
}
export const maxPixels = 2073600;
export function pixelSize(width: number, height: number, ratio: number, scale: number) {
  const w = Math.min(16384, Math.max(width, 1)),
    h = Math.min(16384, Math.max(height, 1));
  const target = Math.max(0.08, scale) * Math.min(2, Math.max(1, ratio));
  const s = Math.min(target, Math.sqrt(maxPixels / (w * h)), 4096 / w, 4096 / h);
  return [Math.max(1, Math.floor(w * s)), Math.max(1, Math.floor(h * s))] as const;
}
export interface Quality {
  fps: number;
  scale: number;
  adaptive: boolean;
}
export class Pacing {
  private slow = 0;
  private headroom = 0;
  private factor = 1;
  private ready = 0;
  // Timestamp from rAF may land just before a target interval. Accumulate
  // the fractional remainder rather than dropping to a submultiple of the display rate.
  due(ms: number, fps: number) {
    const target = 1000 / fps;
    if (ms + 1.4 < this.ready) return false;
    this.ready = this.ready === 0 || ms - this.ready > target ? ms + target : this.ready + target;
    return true;
  }
  adapt(settings: Quality, interval: number, gpuMs?: number) {
    if (!settings.adaptive) {
      this.factor = 1;
      this.slow = 0;
      this.headroom = 0;
      return settings.scale;
    }
    const target = 1000 / settings.fps;
    if (interval > target * 1.32 || (gpuMs !== undefined && gpuMs > target * 0.83)) {
      this.slow++;
      this.headroom = 0;
    } else if (interval <= target * 1.14 && (gpuMs === undefined || gpuMs < target * 0.55)) {
      this.headroom++;
      this.slow = Math.max(0, this.slow - 1);
    } else {
      this.slow = 0;
      this.headroom = 0;
    }
    if (this.slow >= 5) {
      this.factor = Math.max(0.36, this.factor * 0.82);
      this.slow = 0;
    }
    if (this.headroom >= 110) {
      this.factor = Math.min(1, this.factor * 1.08);
      this.headroom = 0;
    }
    return Math.max(0.18, settings.scale * this.factor);
  }
}
