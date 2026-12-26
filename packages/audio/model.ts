// SPDX-License-Identifier: AGPL-3.0-only
import { z } from 'zod';
import { shortLabel } from '../settings/index.ts';

export const centers = [
  25, 40, 63, 100, 160, 250, 400, 630, 1000, 1600, 2500, 4000, 6300, 10000, 16000,
] as const;
export const curves = ['peak', 'lowShelf', 'highShelf', 'lowPass', 'highPass', 'notch'] as const;
export const rooms = ['booth', 'studio', 'hall', 'chamber'] as const;
const bound = (min: number, max: number) => z.number().min(min).max(max);
const off = z.boolean().default(false);
const fraction = bound(0, 1);
const ratio = bound(1, 12);
const trim = bound(-12, 12);
const threshold = bound(-60, 0);
const channel = bound(-1.5, 1.5);
const coefficient = bound(-16, 16);
export const ddcRow = z
  .tuple([coefficient, coefficient, coefficient, coefficient, coefficient])
  .refine(
    ([, , , a, b]) => Math.abs(b) < 0.9999999 && 1 - a - b > 1e-10 && 1 + a - b > 1e-10,
    'Unstable DDC section.',
  );
const ddcRows = z.array(ddcRow).max(48);
const point = z.tuple([bound(5, 96000), bound(-60, 18)]);
const correction = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('none') }),
  z.strictObject({
    kind: z.literal('graphic'),
    points: z
      .array(point)
      .min(2)
      .max(1024)
      .refine((rows) =>
        rows.every(([hz], i) => i === 0 || Math.fround(hz) > Math.fround(rows[i - 1]?.[0] ?? 0)),
      ),
  }),
  z
    .strictObject({ kind: z.literal('ddc'), hz44100: ddcRows, hz48000: ddcRows })
    .refine((v) => v.hz44100.length + v.hz48000.length > 0),
]);
export const band = z.strictObject({
  curve: z.enum(curves),
  hz: bound(10, 24000),
  db: bound(-30, 18),
  q: bound(0.12, 24),
});
const instruction = z.discriminatedUnion('op', [
  z.strictObject({ op: z.literal('trim'), db: bound(-18, 6) }),
  z.strictObject({ op: z.literal('tilt'), hz: bound(40, 8000), db: bound(-9, 9) }),
  z.strictObject({
    op: z.literal('echo'),
    ms: bound(0.5, 400),
    mix: fraction,
    feedback: bound(-0.75, 0.75),
  }),
  z.strictObject({ op: z.literal('drive'), amount: fraction }),
  z.strictObject({ op: z.literal('matrix'), mid: channel, side: channel }),
]);
export const audioSettings = z.strictObject({
  enabled: off,
  preGain: bound(-36, 12).default(0),
  gain: bound(-36, 12).default(0),
  limiter: z.boolean().default(true),
  ceiling: bound(-18, 0).default(-1),
  compressor: z
    .strictObject({
      enabled: off,
      threshold: threshold.default(-18),
      ratio: bound(1, 30).default(3),
      attack: bound(0.1, 200).default(8),
      release: bound(10, 2000).default(130),
      knee: bound(0, 24).default(5),
      makeup: trim.default(0),
    })
    .prefault({}),
  multiband: z
    .strictObject({
      enabled: off,
      low: bound(50, 500).default(190),
      high: bound(700, 8000).default(2600),
      thresholds: z.tuple([threshold, threshold, threshold]).default([-20, -21, -18]),
      ratios: z.tuple([ratio, ratio, ratio]).default([2, 1.7, 2.4]),
      expansion: bound(1, 3).default(1),
      trim: z.tuple([trim, trim, trim]).default([0, 0, 0]),
    })
    .prefault({}),
  bass: bound(-9, 12).default(0),
  equalizer: z
    .array(bound(-15, 15))
    .length(15)
    .default(() => Array(15).fill(0)),
  bands: z.array(band).max(24).default([]),
  correction: correction.default({ kind: 'none' }),
  convolution: fraction.default(0),
  reverb: fraction.default(0),
  room: z.enum(rooms).default('studio'),
  width: bound(0, 2).default(1),
  crossfeed: fraction.default(0),
  drive: fraction.default(0),
  balance: bound(-1, 1).default(0),
  space: fraction.default(0),
  azimuth: bound(-90, 90).default(0),
  pitch: bound(-12, 12).default(0),
  voice: z
    .strictObject({
      mode: z.enum(['off', 'mix', 'instrumental', 'vocals']).default('off'),
      model: z.enum(['light', 'focus']).default('light'),
      level: bound(0, 1.5).default(1),
      azimuth: bound(-90, 90).default(0),
    })
    .prefault({}),
  patch: z.array(instruction).max(12).default([]),
});
export type Sound = z.infer<typeof audioSettings>;
export type Band = z.infer<typeof band>;
export type Step = z.infer<typeof instruction>;
export const preset = z.strictObject({
  schema: z.literal(1),
  name: shortLabel,
  settings: audioSettings,
});
export type Preset = z.infer<typeof preset>;
export const flat = (): Sound => audioSettings.parse({});
export const named = (name: string, settings: Sound): Preset =>
  preset.parse({ schema: 1, name, settings: { ...settings, enabled: false } });
export const bytes = (value: unknown) => new TextEncoder().encode(JSON.stringify(value)).length;
export const portable = preset.refine((p) => bytes(p) <= 131072);
export const factories: Preset[] = [
  { name: 'Neutral', settings: {} },
  {
    name: 'Warmth',
    settings: {
      preGain: -3,
      bass: 2.5,
      bands: [{ curve: 'highShelf', hz: 4800, db: -1, q: 0.71 }],
      drive: 0.08,
    },
  },
  {
    name: 'Spoken word',
    settings: {
      preGain: -3,
      bands: [
        { curve: 'highPass', hz: 70, db: 0, q: 0.7 },
        { curve: 'peak', hz: 2350, db: 2.5, q: 0.85 },
      ],
      compressor: { enabled: true, threshold: -22, ratio: 2, makeup: 2 },
    },
  },
  {
    name: 'Open room',
    settings: { preGain: -3, width: 1.16, crossfeed: 0.15, reverb: 0.1, room: 'chamber' },
  },
].map((p) => preset.parse({ ...p, schema: 1 }));
export const stock = () => ({
  current: flat(),
  saved: [] as Preset[],
  outputs: [] as { key: string; name: string }[],
});
const unique = (names: string[]) => new Set(names.map((s) => s.toLowerCase())).size === names.length;
// Device identifiers never leave this browser, and never enter a portable preset.
export const shelf = z
  .strictObject({
    current: audioSettings,
    saved: z.array(portable).max(36),
    outputs: z
      .array(z.strictObject({ key: z.string().regex(/^(system|[0-9a-f]{64})$/), name: shortLabel }))
      .max(32),
  })
  .refine(
    (v) =>
      !v.current.enabled &&
      !v.saved.some((row) => row.settings.enabled) &&
      unique([...factories, ...v.saved].map((row) => row.name)) &&
      unique(v.outputs.map((row) => row.key)) &&
      v.outputs.every((row) => v.saved.some((p) => p.name === row.name)) &&
      bytes(v) <= 1_500_000,
  );
export type Shelf = z.infer<typeof shelf>;
export async function deviceKey(id: string) {
  if (!id || id === 'default') return 'system';
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(id));
  return Array.from(new Uint8Array(bytes), (n) => n.toString(16).padStart(2, '0')).join('');
}
export function findProfile(s: Shelf, key: string): Preset | undefined {
  const output = s.outputs.find((o) => o.key === key);
  return output && s.saved.find((p) => p.name === output.name);
}
export function assign(s: Shelf, key: string, name?: string): Shelf {
  const outputs = s.outputs.filter((row) => row.key !== key);
  if (name) outputs.push({ key, name });
  return shelf.parse({ ...s, outputs });
}
export function saveProfile(s: Shelf, value: Preset): Shelf {
  return shelf.parse({
    ...s,
    saved: [...s.saved.filter((p) => p.name !== value.name), named(value.name, value.settings)],
  });
}
export function removeProfile(s: Shelf, name: string): Shelf {
  return shelf.parse({
    ...s,
    saved: s.saved.filter((p) => p.name !== name),
    outputs: s.outputs.filter((o) => o.name !== name),
  });
}
export const templates: Step[] = [
  { op: 'trim', db: 0 },
  { op: 'tilt', hz: 1000, db: 0 },
  { op: 'matrix', mid: 1, side: 1 },
  { op: 'echo', ms: 125, mix: 0.1, feedback: 0.15 },
  { op: 'drive', amount: 0.1 },
];
export function move<T>(rows: T[], from: number, to: number) {
  const result = rows.slice();
  if (from >= 0 && from < rows.length && to >= 0 && to < rows.length) {
    const item = rows[from];
    if (item !== undefined) {
      result.splice(from, 1);
      result.splice(to, 0, item);
    }
  }
  return result;
}
