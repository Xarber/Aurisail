// SPDX-License-Identifier: AGPL-3.0-only
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import {
  assign,
  audioSettings,
  deviceKey,
  factories,
  findProfile,
  flat,
  move,
  named,
  portable,
  removeProfile,
  saveProfile,
  shelf,
  stock,
  templates,
  type Sound,
} from '../packages/audio/model.ts';
import { readPreset, importCorrection } from '../packages/audio/import.ts';
const toApo = (text: string) =>
  importCorrection(text, {
    ...flat(),
    bass: 1,
    preGain: 3,
    bands: [{ curve: 'peak', q: 1, hz: 50, db: 2 }],
  });
describe('audio configuration', () => {
  it('hydrates complete defaults and verifies a cross-language round trip of every supported section', async () => {
    const bytes = readFileSync('public/audio/aurisail.wasm');
    const { instance } = await WebAssembly.instantiate(bytes);
    const api = instance.exports as unknown as {
      memory: WebAssembly.Memory;
      settings_ptr: () => number;
      configure: (rate: number, len: number, n: number) => number;
    };
    const ptr = api.settings_ptr();
    for (const entry of factories) {
      const shape = named(entry.name, {
        ...entry.settings,
        enabled: true,
        patch: templates,
        multiband: { ...entry.settings.multiband, enabled: true },
      });
      expect(readPreset(JSON.stringify(shape))).toEqual(shape);
      const data = new TextEncoder().encode(
        JSON.stringify({ ...shape, settings: { ...shape.settings, enabled: true } }),
      );
      new Uint8Array(api.memory.buffer, ptr, data.length).set(data);
      expect(api.configure(48000, data.length, 0)).toBe(0);
    }
    const a = flat();
    a.equalizer[0] = 10;
    expect(flat().equalizer[0]).toBe(0);
    expect(
      readPreset(JSON.stringify({ schema: 1, name: 'active', settings: { enabled: true } })).settings
        .enabled,
    ).toBe(false);
    for (const entry of [
      null,
      2,
      { schema: 2, settings: {} },
      { name: '', settings: {} },
      { name: 'ok', schema: 1, settings: { command: 'x' } },
    ])
      expect(() => readPreset(JSON.stringify(entry))).toThrow(/version 1/);
    expect(() => readPreset('é'.repeat(70000))).toThrow();
    for (const changes of [
      { gain: Infinity },
      { limiter: 1 },
      { equalizer: [] },
      { pitch: 13 },
      { bands: Array(25).fill({}) },
      { patch: [{ op: 'script' }] },
      { patch: Array(13).fill(templates[1]) },
    ])
      expect(audioSettings.safeParse(changes).success).toBe(false);
    expect(
      portable.safeParse({
        name: 'invalid',
        schema: 1,
        settings: { correction: { kind: 'ddc', hz44100: [], hz48000: [] } },
      }).success,
    ).toBe(false);
  });
  it('loads AutoEq filters and preserves processing unrelated to the correction', () => {
    const v = toApo(
      '# One headphone\r\nPreamp: -6.5 dB\r\nFilter 1: ON PK Fc 80 Hz Gain 3.2 dB Q 1.4\nFilter 2: ON HSC Fc 8500 Hz Gain -1 dB Q .7\nFilter 3: OFF None\nFilter 4: ON HP Fc 20 Hz',
    );
    expect(v.bands).toEqual([
      { curve: 'peak', hz: 80, db: 3.2, q: 1.4 },
      { curve: 'highShelf', hz: 8500, db: -1, q: 0.7 },
      { curve: 'highPass', hz: 20, db: 0, q: Math.SQRT1_2 },
    ]);
    expect(v.bass).toBe(1);
    expect(v.preGain).toBe(-6.5);
    expect(toApo('Filter 1: ON LS Fc 110 Hz Gain +2 dB').preGain).toBe(0);
    expect(toApo('GraphicEQ: 20 -3.2; 300 -5e-1; 9000 1;').correction).toEqual({
      kind: 'graphic',
      points: [
        [20, -3.2],
        [300, -0.5],
        [9000, 1],
      ],
    });
    expect(toApo('SR_44100:1,0,0,0,0,\nSR_48000: 0.75,0,0,0.25,0').correction).toEqual({
      kind: 'ddc',
      hz44100: [[1, 0, 0, 0, 0]],
      hz48000: [[0.75, 0, 0, 0.25, 0]],
    });
  });
  it('rejects unsupported syntax, malformed input, numeric abuse and unsafe feedback', () => {
    const filter = 'Filter 1: ON PK Fc 400 Hz Gain 2 dB Q 1';
    for (const text of [
      '',
      '\0',
      '*'.repeat(131073),
      'GraphicEQ: 30 +1; 20 -1',
      'GraphicEQ: 20 1; 21 2 3',
      'GraphicEQ: 20 Infinity; 21 2',
      'GraphicEQ: 20 -2;'.repeat(1200),
      'SR_48000:1,0,0,1,1',
      'SR_48000:1,2',
      'SR_44100:1,0,0,0,0\nbad',
      'SR_48000:1,0,0,0,0\nSR_48000:1,0,0,0,0',
      'Filter 1: ON HP Fc 200 Hz Gain -2 dB',
      filter.slice(0, -4),
      `${filter}\n${filter}`,
      `Preamp: 1 dB\nPreamp: -4 dB\n${filter}`,
      `${filter}\nInclude: file.txt`,
      filter.replace('2 dB', '100 dB'),
      Array.from({ length: 25 }, (_, i) => filter.replace('1:', `${i}:`)).join('\n'),
    ])
      expect(() => toApo(text)).toThrow();
  });
  it('protects names, restrictions, separate outputs and removal of references', async () => {
    const key = await deviceKey('browser-specific id');
    expect(await deviceKey('default')).toBe('system');
    expect(await deviceKey('')).toBe('system');
    expect(key).toMatch(/^[a-f0-9]{64}$/);
    expect(key).not.toBe(await deviceKey('another'));
    const next = saveProfile(stock(), named('Chair', { ...flat(), gain: -3 }));
    expect(() => saveProfile(next, named('chair', flat()))).toThrow();
    expect(() => saveProfile(next, named('Neutral', flat()))).toThrow();
    const desk = assign(saveProfile(next, named('Desk', flat())), key, 'Chair');
    expect(findProfile(desk, key)?.settings.gain).toBe(-3);
    const changed = assign(saveProfile(desk, named('Chair', { ...flat(), gain: -2 })), 'system', 'Desk');
    expect(findProfile(changed, 'system')?.name).toBe('Desk');
    expect(findProfile(changed, key)?.settings.gain).toBe(-2);
    expect(() => assign(changed, 'system', 'missing')).toThrow();
    expect(removeProfile(changed, 'Chair').outputs.length).toBe(1);
    expect(findProfile(assign(changed, key), key)).toBeUndefined();
    expect(
      shelf.safeParse({ ...changed, current: { ...flat(), enabled: true } satisfies Sound }).success,
    ).toBe(false);
    expect(move([2, 4, 5], 2, 0)).toEqual([5, 2, 4]);
    expect(move([4], 1, 0)).toEqual([4]);
  });
});
