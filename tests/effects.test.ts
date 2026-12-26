// SPDX-License-Identifier: AGPL-3.0-only
import { describe, test, expect } from 'vitest';
import { library, forSurface } from '../packages/shader-engine/library.ts';
import {
  choose,
  controls,
  parseManifest,
  readManifest,
  validateBody,
  SourceError,
} from '../packages/shader-engine/manifest.ts';
import { Bands, silence, simulated } from '../packages/shader-engine/audio.ts';
import { floatCount, program } from '../packages/shader-engine/program.ts';
import { Pacing, pixelSize, maxPixels, phrases, pack } from '../packages/shader-engine/frame.ts';
import { flatTexture, textureBytes, lineError } from '../packages/shader-engine/renderer.ts';
import { demoLyrics } from '../packages/lyrics-core/demo.ts';
import { idle } from '../packages/player-core/player.ts';
describe('bounded visual recipes', () => {
  test('typed expressions in both targets preserve line numbers', () => {
    for (const item of library) {
      const checked = parseManifest(JSON.stringify(item));
      expect(checked).toEqual(item);
      const gl = program(item.source, 'glsl'),
        gpu = program(item.source, 'wgsl');
      expect(gl.code.split('\n')[gl.offset]).toEqual(validateBody(item.source).glsl.split('\n')[0]);
      expect(gpu.code.split('\n')[gpu.offset]).toContain('let ');
      expect(gl.code).not.toContain('vec3f');
      expect(gpu.code).toContain('@fragment');
      expect(gpu.code).toContain('array<vec4f,17>');
      expect(lineError(gl.offset + 1, gl.offset, 'bad type').message).toContain('Line 1');
      expect(lineError(0, gpu.offset, 'render').message).toBe('render');
    }
    expect(validateBody('// info\r\nreturn vec3f(1.0);').glsl).toBe('\nreturn vec3 ( 1.0 );');
  });
  test('rejects program escapes, hidden resources, bad versions and unbounded work', () => {
    const base = library[0];
    for (const source of [
      'return 1.0; return vec3f(0.0);',
      'fn bad() {}',
      'return \u202e;',
      'return time();',
      'return when;',
      'return sampleArt(uv, 1.0)[0];',
      'return sin;',
      'return vec3f(0.5); \nloop {}',
      'let uv: f32 = 0.1;',
      'let a: f32 = 0.0;',
      `return vec3f(1.0);${'\n'.repeat(65)}`,
      ' '.repeat(4609),
      'return ((1.0);',
      'return 0.0);',
      `return ${'('.repeat(17)}0.0${')'.repeat(17)};`,
      `return ${Array(7).fill('sampleArt(uv)').join('+')};`,
      `return ${Array(340).fill('0.0').join('+')};`,
      `${Array.from({ length: 32 }, (_, i) => `let a${i}: f32 = 0.0;`).join('\n')}\nreturn vec3f(0.0);`,
    ])
      expect(() => validateBody(source)).toThrow(SourceError);
    for (const bad of [
      { version: '1.x' },
      { id: '../mine' },
      { license: 'unknown' },
      { javascript: 'no' },
      { surfaces: ['player', 'player'] },
      { controls: [{ min: 2, max: 3, value: 1, label: 'x' }] },
    ])
      expect(() => readManifest({ ...base, ...bad })).toThrow(/manifest/);
    expect(() => parseManifest('x')).toThrow(/JSON/);
    expect(() => parseManifest('😀'.repeat(5000))).toThrow(/KiB/);
  });
  test('surface filtering, random seeds and bounded controls', () => {
    const list = forSurface('lyrics');
    expect(list.length).toBeGreaterThan(1);
    expect(list.some((s) => s.id === 'sounding')).toBe(false);
    expect(choose(list, 'dawn').id).toBe('dawn');
    expect(choose(list, 'missing')).toBe(list[0]);
    expect(choose(list, 'x', 'same')).toBe(choose(list, 'y', 'same'));
    expect(() => choose([], '')).toThrow();
    const dawn = choose(list, 'dawn');
    expect(controls(dawn)).toEqual([2.4, 0.48, 0, 0]);
    expect(controls(dawn, [12, -40])).toEqual([6, 0, 0, 0]);
    expect(controls(dawn, [NaN, 1])).toEqual([2.4, 1, 0, 0]);
    expect(flatTexture([1, 2, 3]).byteLength).toBe(textureBytes);
    expect(Array.from(flatTexture([]).slice(-4))).toEqual([0, 0, 0, 255]);
  });
});
describe('live feature frames', () => {
  test('the same 1 kHz peak stays in the midrange on a narrow-band stream', () => {
    for (const rate of [8000, 16000, 22050, 44100, 48000, 96000]) {
      const bins = new Float32Array(1024).fill(-Infinity);
      bins[Math.round((1000 * 2048) / rate)] = -10;
      const frame = new Bands().read(bins, rate, 0);
      expect(frame.mid).toBeGreaterThan(0);
      expect(frame.bass).toBe(0);
      expect(frame.treble).toBe(0);
    }
  });
  test('transients, release, shared bins and discontinuities', () => {
    const bins = new Float32Array(1024).fill(-Infinity);
    const a = new Bands();
    expect(a.read(bins, 48000, 0).level).toBe(0);
    bins.fill(-10, 1, 7);
    const onset = a.read(bins, 48000, 120);
    expect(onset.beat).toBe(1);
    expect(onset.bass).toBeGreaterThan(0.5);
    expect(onset.treble).toBe(0);
    bins.fill(-Infinity);
    bins[220] = -5;
    const decay = a.read(bins, 48000, 150);
    expect(decay.bass).toBeGreaterThan(0);
    expect(decay.beat).toBeLessThan(1);
    expect(decay.treble).toBeGreaterThan(0);
    expect(a.read(bins, 48000, 800).bass).toBe(0);
    expect(a.read(bins, 48000, -1).beat).toBe(0);
    expect(a.read(bins, NaN, 3)).toEqual(silence());
    expect(a.read(new Float32Array(), 48000, 10)).toEqual(silence());
    expect(simulated(600).source).toBe('sample');
  });
  test('maps word/gap, transport, texture and spectrum onto aligned uniform slots', () => {
    const at = phrases(demoLyrics('sample:current') ?? undefined);
    expect(at(200).phase).toBeGreaterThan(0);
    expect(at(24100).gap).toBeGreaterThan(0);
    expect(phrases()(0).amount).toBe(0);
    const out = new Float32Array(floatCount);
    const data = {
      frame: idle(),
      spectrum: simulated(800),
      phrase: at(300),
      pointer: [0, 1] as [number, number],
      tilt: [0, -1] as [number, number],
      palette: { accent: '#0000ff', ink: '#ffffff', shade: '#888888' },
      params: [1, NaN, 2],
    };
    pack(out, 15, 0, 120, 60, data);
    expect(out.slice(0, 8)).toEqual(new Float32Array([15, 0, 0, 0, 0, 0, 2, 0]));
    expect(out[10]).toBe(1);
    expect(out[20]).toBe(1);
    expect(out[29]).toBe(0);
    expect(out.slice(32, 64)).toEqual(data.spectrum.bands);
    expect(out.slice(64, 66)).toEqual(new Float32Array([120, 60]));
    data.frame.track = { id: 'file:1', kind: 'local', title: 'Silent', duration: 1000 };
    data.frame.position = 620;
    pack(out, 0, NaN, 50, 50, data);
    expect(out[3]).toBeCloseTo(0.62);
    expect(out.every(Number.isFinite)).toBe(true);
  });
  test('adapts within the pixel budget without doubling work near frame boundaries', () => {
    const q = { adaptive: true, scale: 0.75, fps: 30 };
    const p = new Pacing();
    expect(
      Array.from({ length: 60 }, (_, i) => p.due((i * 1000) / 60, 30)).filter(Boolean),
    ).toHaveLength(30);
    expect(p.due(4000, 30)).toBe(true);
    for (let i = 0; i < 5; i++) p.adapt(q, 34, 32);
    expect(p.adapt(q, 33, 24)).toBeLessThan(0.75);
    for (let i = 0; i < 500; i++) p.adapt(q, 32, 1);
    expect(p.adapt(q, 33)).toBe(0.75);
    expect(p.adapt({ ...q, adaptive: false }, 100)).toBe(0.75);
    for (const [w, h] of [
      [4096, 2400],
      [50000, 250],
      [-1, 0],
    ] as const) {
      const [x, y] = pixelSize(w, h, 3, 1);
      expect(x * y).toBeLessThanOrEqual(maxPixels);
      expect(x).toBeLessThanOrEqual(4096);
      expect(y).toBeGreaterThan(0);
    }
  });
});
