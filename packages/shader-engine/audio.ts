// SPDX-License-Identifier: AGPL-3.0-only
export interface Spectrum {
  bands: Float32Array;
  level: number;
  bass: number;
  mid: number;
  treble: number;
  beat: number;
  source: 'none' | 'local' | 'sample' | 'native';
}
export function silence(): Spectrum {
  return { bands: new Float32Array(32), level: 0, bass: 0, mid: 0, treble: 0, beat: 0, source: 'none' };
}
export function simulated(ms: number): Spectrum {
  const wave = silence();
  wave.source = 'sample';
  for (let i = 0; i < 32; i++)
    wave.bands[i] = 0.16 + 0.54 * Math.abs(Math.sin(ms / 430 + i * 0.26) * Math.cos(i * 0.9 - ms / 870));
  wave.beat = Math.exp(-(ms % 630) / 128);
  wave.bass = 0.45 + wave.beat * 0.4;
  wave.mid = 0.34;
  wave.treble = 0.29;
  wave.level = 0.31;
  return wave;
}
const mean = (a: Float32Array, lo: number, hi: number) => {
  let sum = 0;
  for (let i = lo; i < hi; i++) sum += a[i] ?? 0;
  return sum / Math.max(1, hi - lo);
};
// Derive normalized visual intensities, not calibrated loudness or musical BPM.
export class Bands {
  private last = -Infinity;
  private lastBeat = -Infinity;
  private baseline = 0;
  private frame = silence();
  reset() {
    this.last = -Infinity;
    this.lastBeat = -Infinity;
    this.baseline = 0;
    this.frame = silence();
  }
  read(decibels: Float32Array, rate: number, now: number) {
    if (!Number.isFinite(rate) || rate < 4000 || !Number.isFinite(now) || !decibels.length) {
      this.reset();
      return this.frame;
    }
    if (now < this.last || now - this.last > 600) this.reset();
    const elapsed = Math.min(100, now - this.last);
    const mixing = 1 - Math.exp(-elapsed / 60);
    const hz = rate / (2 * decibels.length);
    // Keep bands at fixed frequencies across rates. Unavailable bins contribute no energy.
    const limit = 17000 / 30;
    const data = this.frame;
    const bins = data.bands;

    for (let i = 0; i < 32; i++) {
      // The lowest bands may share an FFT bin. Keep the next band tied to
      // its actual frequency instead of advancing the lower bound by a bin.
      const begin = Math.min(decibels.length, Math.max(1, Math.round((30 * limit ** (i / 32)) / hz)));
      const end = Math.min(
        decibels.length,
        Math.max(begin + 1, Math.round((30 * limit ** ((i + 1) / 32)) / hz)),
      );
      let high = -92;
      for (let j = begin; j < end; j++) {
        const db = decibels[j];
        if (db !== undefined && Number.isFinite(db)) high = Math.max(high, db);
      }
      const amplitude = Math.max(0, Math.min(1, (high + 86) / 72));
      const last = bins[i] ?? 0;
      bins[i] = last + (amplitude - last) * (amplitude > last ? mixing : mixing * 0.32);
    }
    data.bass = mean(bins, 0, 9);
    data.mid = mean(bins, 9, 23);
    data.treble = mean(bins, 23, 32);
    data.level = mean(bins, 0, 32);
    if (data.bass > 0.14 && data.bass > this.baseline * 1.35 + 0.055 && now - this.lastBeat > 195) {
      data.beat = 1;
      this.lastBeat = now;
    } else data.beat *= Math.exp(-elapsed / 145);
    this.baseline += (data.bass - this.baseline) * (1 - Math.exp(-elapsed / 360));
    data.source = 'local';
    this.last = now;
    return data;
  }
}
