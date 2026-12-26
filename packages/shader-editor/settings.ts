// SPDX-License-Identifier: AGPL-3.0-only
import { z } from 'zod';
import { library, forSurface } from '../shader-engine/library.ts';
import {
  choose,
  identifier,
  readManifest,
  type Surface,
  type Manifest,
} from '../shader-engine/manifest.ts';
const installed = z.unknown().transform((v, ctx) => {
  try {
    return readManifest(v);
  } catch {
    ctx.addIssue({ code: 'custom', message: 'Unrecognized visual program.' });
    return z.NEVER;
  }
});
const selection = z.strictObject({
  id: identifier,
  mode: z.enum(['off', 'fixed', 'shuffle']).default('off'),
});
export const visualSchema = z.strictObject({
  schema: z.literal(1).default(1),
  player: selection.prefault({ id: 'estuary' }),
  lyrics: selection.prefault({ id: 'inkfall' }),
  navigation: selection.prefault({ id: 'dawn' }),
  controls: z
    .record(identifier, z.array(z.number().min(-100).max(100)).max(4))
    .refine((v) => Object.keys(v).length <= 48)
    .default({}),
  custom: z
    .array(installed)
    .max(32)
    .refine((a) => new Set([...a, ...library].map((x) => x.id)).size === a.length + library.length)
    .default([]),
  kinetic: z.boolean().default(false),
  adaptive: z.boolean().default(true),
  scale: z.number().min(0.25).max(1).default(0.75),
  fps: z.union([z.literal(15), z.literal(24), z.literal(30), z.literal(45), z.literal(60)]).default(30),
  backend: z.enum(['webgpu', 'webgl2', 'auto']).default('auto'),
  amount: z.number().min(0.08).max(0.42).default(0.26),
});
export type Visuals = z.infer<typeof visualSchema>;
export const visualDefaults = () => visualSchema.parse({});
export function selected(view: Visuals, surface: Surface, id?: string) {
  const opts = view[surface];
  if (opts.mode === 'off') return;
  const choices = forSurface(surface, view.custom);
  return choose(
    choices,
    opts.id,
    opts.mode === 'shuffle' ? [surface, id ?? 'idle'].join(':') : undefined,
  );
}
export function addProgram(view: Visuals, item: Manifest): Visuals {
  if ([...library, ...view.custom].some((s) => s.id === item.id))
    throw Error('That identifier is in use. Save with a new identifier.');
  if (view.custom.length >= 32) throw Error('Remove a custom effect before adding another.');
  return visualSchema.parse({ ...view, custom: [...view.custom, item] });
}
export function removeProgram(view: Visuals, id: string): Visuals {
  if (!view.custom.some((s) => s.id === id)) return view;
  const next = {
    ...view,
    controls: { ...view.controls },
    custom: view.custom.filter((s) => s.id !== id),
  };
  delete next.controls[id];
  const defaults = visualDefaults();
  for (const target of ['player', 'lyrics', 'navigation'] as const)
    if (next[target].id === id) next[target] = defaults[target];
  return next;
}
export function readings(data: Float32Array) {
  const n = (offset: number, count = 1) =>
    Array.from(data.subarray(offset, offset + count))
      .map((x) => x.toFixed(3))
      .join('  ');
  return [
    ['Clock · s', n(0)],
    ['Delta · s', n(1)],
    ['Playing', data[2] ? 'Yes' : 'No'],
    ['Progress', n(3)],
    ['Position · s', n(4)],
    ['Duration · s', n(5)],
    ['Aspect', n(6)],
    ['Accent', n(8, 3)],
    ['Shade', n(12, 3)],
    ['Ink', n(16, 3)],
    ['Beat', n(11)],
    ['Bass', n(15)],
    ['Mid', n(23)],
    ['Treble', n(66)],
    ['Level', n(19)],
    ['Lyric', n(20)],
    ['Syllable', n(21)],
    ['Gap', n(22)],
    ['Pointer', n(24, 2)],
    ['Tilt', n(26, 2)],
    ['Parameters', n(28, 4)],
  ] as const;
}
