// SPDX-License-Identifier: AGPL-3.0-only
import { z } from 'zod';
import { color, shortLabel } from '../settings/index.ts';
import { transformSchema } from './pixels.ts';
import { artTypes, maxArtBytes } from './media.ts';
import type { Track } from '../protocol/index.ts';

export const scopes = ['track', 'album', 'artist', 'album-logo', 'artist-logo'] as const;
export type Scope = (typeof scopes)[number];
export type PageSubject = 'artist' | 'album' | 'show';
export const labels: Record<Scope, string> = {
  track: 'This item',
  album: 'Album or show',
  artist: 'Artist or host',
  'album-logo': 'Album logo',
  'artist-logo': 'Artist logo',
};
export const maxCatalogBytes = 192 * 1024 * 1024;
export const maxEditions = 8;
export function target(item: Track, scope: Scope) {
  const clean = (v: string | undefined) => v?.trim().toLowerCase().normalize('NFC');
  if (scope === 'track') return item.id;
  if (scope.startsWith('artist')) return clean(item.artist);
  // Bind an album title to its artist. Shows can have a different host per episode.
  if (item.album)
    return JSON.stringify([
      item.kind === 'episode' ? 'show' : 'album',
      clean(item.album),
      item.kind === 'episode' ? null : clean(item.artist),
    ]);
}
export const isLogo = (scope: Scope) => scope.endsWith('-logo');
const entry = z
  .strictObject({
    id: z.uuid(),
    name: shortLabel,
    scope: z.enum(scopes),
    subject: z.string().min(1).max(2048),
    active: z.boolean(),
    type: z.enum(artTypes),
    motion: z.boolean(),
    created: z.int().nonnegative(),
    width: z.int().positive().max(8192),
    height: z.int().positive().max(8192),
    bytes: z
      .int()
      .positive()
      .max(maxArtBytes + 8 * 1024 * 1024),
    accent: color,
    shade: color,
    edit: transformSchema.optional(),
  })
  .refine((value) => isLogo(value.scope) === Boolean(value.edit) && (!value.edit || !value.motion));
export const indexSchema = z
  .strictObject({
    schema: z.literal(1).default(1),
    revision: z.int().nonnegative().default(0),
    entries: z.array(entry).max(512).default([]),
  })
  .superRefine((index, ctx) => {
    const ids = new Set<string>(),
      selected = new Set<string>(),
      counts = new Map<string, number>();
    let bytes = 0;
    for (const row of index.entries) {
      const key = `${row.scope}:${row.subject}`;
      const count = 1 + (counts.get(key) ?? 0);
      if (ids.has(row.id) || count > maxEditions || (row.active && selected.has(key))) {
        ctx.addIssue({ code: 'custom', message: 'Duplicate or excessive editions' });
        break;
      }
      ids.add(row.id);
      counts.set(key, count);
      if (row.active) selected.add(key);
      bytes += row.bytes;
    }
    if (bytes > maxCatalogBytes)
      ctx.addIssue({ code: 'custom', message: 'Local artwork library is full.' });
  });
export type Edition = z.infer<typeof entry>;
export type ArtIndex = z.infer<typeof indexSchema>;
export const blank = () => indexSchema.parse({});
export type Change = { op: 'add'; entry: Edition } | { op: 'select' | 'remove' | 'hide'; id: string };
export const matching = (a: Edition, b: Edition) => a.scope === b.scope && a.subject === b.subject;
export const size = (index: ArtIndex) => index.entries.reduce((n, r) => n + r.bytes, 0);
export function mutate(index: ArtIndex, change: Change): ArtIndex {
  const record = change.op === 'add' ? change.entry : index.entries.find((x) => x.id === change.id);
  if (!record) throw Error('This edition has changed. Reopen the library.');
  const rest = index.entries.filter((r) => change.op !== 'remove' || r.id !== record.id);
  if (change.op === 'add') {
    if (size(index) + record.bytes > maxCatalogBytes || rest.length >= 512)
      throw Error('Artwork storage is full. Remove unused editions before adding another.');
    if (rest.filter((r) => matching(r, record)).length >= maxEditions)
      throw Error('Remove an edition before adding another. The limit is eight per subject.');
    rest.unshift(record);
  }
  const entries = rest.map((r) =>
    change.op !== 'remove' && matching(r, record)
      ? { ...r, active: change.op !== 'hide' && r.id === record.id }
      : r,
  );
  return indexSchema.parse({ revision: index.revision + 1, entries });
}
export function lookup(index: ArtIndex) {
  const active = new Map<string, Edition>();
  for (const e of index.entries) if (e.active) active.set(`${e.scope}:${e.subject}`, e);
  const find = (item: Track, s: Scope) => {
    const key = target(item, s);
    return key ? active.get(`${s}:${key}`) : undefined;
  };
  return (item: Track, subject?: PageSubject) => {
    const cover =
      (subject === 'artist' ? find(item, 'artist') : subject ? find(item, 'album') : undefined) ??
      find(item, 'track') ??
      find(item, 'album') ??
      find(item, 'artist');
    const logo =
      (subject === 'artist' ? undefined : find(item, 'album-logo')) ?? find(item, 'artist-logo');
    return { cover, logo };
  };
}
export type Allocation = { priority: number; pixels: number; notify: (allowed: boolean) => void };
export class MotionBudget {
  private requests = new Set<Allocation>();
  private showing = new Set<Allocation>();
  constructor(
    private readonly max = 3,
    private readonly pixels = 4_194_304,
  ) {}
  private allocate() {
    const next = new Set<Allocation>();
    let pixels = 0;
    for (const a of [...this.requests].sort((a, b) => b.priority - a.priority)) {
      if (next.size >= this.max) break;
      if (a.pixels + pixels > this.pixels) continue;
      pixels += a.pixels;
      next.add(a);
    }
    for (const r of this.showing) if (this.requests.has(r) && !next.has(r)) r.notify(false);
    for (const r of next) if (!this.showing.has(r)) r.notify(true);
    this.showing = next;
  }
  request(r: Allocation) {
    this.requests.add(r);
    this.allocate();
    if (!this.showing.has(r)) r.notify(false);
    return () => {
      this.requests.delete(r);
      this.allocate();
    };
  }
}
