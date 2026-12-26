// SPDX-License-Identifier: AGPL-3.0-only
import { z } from 'zod';
import { checked, documentSchema, quality, type Lyrics } from '../lyrics-core/model.ts';
import type { Track } from '../protocol/index.ts';
export const slots = ['original', 'alternate', 'captions'] as const;
export type Slot = (typeof slots)[number];
export const sources = [...slots, 'licensed', 'secondary'] as const;
export type Source = (typeof sources)[number];
const stored = z.strictObject({
  source: z.enum(sources),
  text: documentSchema,
  added: z.int().nonnegative(),
  expires: z.int().positive().optional(),
  license: z.string().max(512).optional(),
  origin: z.string().max(512).optional(),
  allowShare: z.boolean().default(false),
  allowTranslate: z.boolean().default(false),
});
export type Entry = z.infer<typeof stored>;
export interface Vault {
  get(key: string): Promise<unknown>;
  put(key: string, entry: Entry): Promise<void>;
  delete(key: string): Promise<void>;
}
export const isExample = (track: Track) => track.id.startsWith('sample:');
function key(track: Track, slot: Source) {
  if (isExample(track)) throw Error('Demo text stays in memory.');
  return `lyrics:1:${track.id}:${slot}`;
}
export function localEntry(source: Slot, text: Lyrics, now = Date.now()): Entry {
  return stored.parse({ source, text, added: now, allowShare: true, allowTranslate: true });
}
export async function put(vault: Vault, track: Track, entry: Entry) {
  const record = stored.parse(entry);
  const local = slots.some((s) => s === record.source);
  if (!local && (!record.license || !record.expires || record.expires <= record.added || !record.origin))
    throw Error('This provider has not granted offline storage.');
  if (local && record.text.format === 'demo') throw Error('Sample content cannot replace live text.');
  await vault.put(key(track, record.source), record);
}
export async function remove(vault: Vault, track: Track, slot: Source) {
  await vault.delete(key(track, slot));
}
export async function cached(
  vault: Vault,
  track: Track,
  source: Source,
  origin?: string,
  now = Date.now(),
): Promise<Entry | null> {
  const row = stored.safeParse(await vault.get(key(track, source))).data;
  if (!row || row.source !== source || row.origin !== origin) return null;
  if (row.expires !== undefined && row.expires <= now) {
    await remove(vault, track, source);
    return null;
  }
  if (!slots.some((s) => s === source) && (!row.expires || !row.origin || !row.license)) return null;
  return row;
}
export type Provider = {
  id: Source;
  fetch: (track: Track, signal: AbortSignal) => Promise<Entry | null>;
};
export class Retryable extends Error {}
export async function lookup(
  track: Track,
  providers: Provider[],
  signal: AbortSignal,
  mode: 'first' | 'best' = 'first',
) {
  const failures: Source[] = [];
  let best: Entry | null = null;
  const seen = new Set<Source>();
  for (const provider of providers) {
    if (seen.has(provider.id)) continue;
    seen.add(provider.id);
    signal.throwIfAborted();
    for (let n = 0; n < 2; n++) {
      try {
        const found = await provider.fetch(track, signal);
        signal.throwIfAborted();
        if (!found) break;
        if (found.source !== provider.id) throw Error('Mismatched provider.');
        const score = quality(checked(found.text));
        if (mode === 'first' || score === 2) return { entry: found, failures };
        if (!best || score > quality(best.text)) best = found;
        break;
      } catch (error) {
        signal.throwIfAborted();
        if (error instanceof Retryable && n === 0) continue;
        failures.push(provider.id);
        break;
      }
    }
  }
  return { entry: best, failures };
}
export const prefSchema = z.strictObject({
  schema: z.literal(1).default(1),
  offsets: z.record(z.string().max(112), z.int().min(-30000).max(30000)).default({}),
  selected: z.record(z.string().max(112), z.enum(sources)).default({}),
  order: z
    .array(z.enum(sources))
    .length(sources.length)
    .refine((a) => new Set(a).size === sources.length)
    .default([...sources]),
  ranking: z.enum(['first', 'best']).default('first'),
  style: z.enum(['focus', 'paper', 'plain', 'amll']).default('focus'),
  size: z.number().min(0.75).max(2).default(1),
  language: z
    .string()
    .regex(/^[A-Za-z]{2,8}(-[A-Za-z0-9]{1,8}){0,4}$/)
    .default('en'),
  translate: z.boolean().default(true),
  roman: z.boolean().default(true),
  phonetic: z.boolean().default(true),
  ruby: z.boolean().default(true),
  blur: z.boolean().default(false),
  glow: z.boolean().default(true),
  estimate: z.boolean().default(false),
  position: z.enum(['panel', 'queue', 'compact']).default('panel'),
  prefetch: z.boolean().default(true),
});
export type LyricsPreferences = z.infer<typeof prefSchema>;
export function defaults() {
  return prefSchema.parse({});
}
export function preferred(track: Track, prefs: LyricsPreferences) {
  const chosen = prefs.selected[track.id];
  const rank = chosen ?? (track.kind === 'episode' ? 'captions' : null);
  return rank ? [rank, ...prefs.order.filter((id) => id !== rank)] : prefs.order;
}
