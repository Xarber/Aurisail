// SPDX-License-Identifier: AGPL-3.0-only
import { z } from 'zod';
import { shortLabel } from './index.ts';
import type { Track } from '../protocol/index.ts';
export const trackId = z.string().regex(/^(?!sample:)[a-zA-Z0-9._:-]{1,112}$/);
const text = z
  .string()
  .trim()
  .min(1)
  .max(240)
  .regex(/^[^\p{Cc}]+$/u);
export const metadata = z.strictObject({
  title: text,
  artist: text.optional(),
  album: text.optional(),
  date: z.iso.date().optional(),
  summary: z.string().trim().min(1).max(4000).optional(),
  releaseAt: z.iso.datetime().optional(),
});
export const librarySchema = z.strictObject({
  schema: z.literal(1).default(1),
  likes: z.array(trackId).max(5000).default([]),
  artists: z.array(text).max(1000).default([]),
  pins: z.array(trackId).max(500).default([]),
  playlists: z
    .array(z.strictObject({ name: shortLabel, items: z.array(trackId).max(1000) }))
    .max(100)
    .default([]),
  overrides: z.record(trackId, metadata).default({}),
});
export type Library = z.infer<typeof librarySchema>;
export const emptyLibrary = () => librarySchema.parse({});
export function decorate(track: Track, library: Library): Track {
  const override = Object.hasOwn(library.overrides, track.id) ? library.overrides[track.id] : undefined;
  return override
    ? { ...track, title: override.title, artist: override.artist, album: override.album }
    : track;
}
export type Scope = {
  by: 'artist' | 'album' | 'playlist' | 'show' | 'track' | 'all' | 'likes' | 'episode';
  value: string;
};
export type Order = 'queue' | 'title' | 'artist' | 'duration' | 'recent';
export function filterTracks(
  tracks: readonly Track[],
  lib: Library,
  scope: Scope,
  term = '',
  order: Order = 'queue',
) {
  const search = term.toLocaleLowerCase().trim().split(/\s+/);
  const items = lib.playlists.find((x) => x.name === scope.value)?.items ?? [];
  const selected = tracks.filter((t) => {
    if (
      !search.every((q) => [t.title, t.artist, t.album].some((v) => v?.toLocaleLowerCase().includes(q)))
    )
      return false;
    switch (scope.by) {
      case 'all':
        return true;
      case 'artist':
        return t.artist === scope.value;
      case 'album':
        return t.kind !== 'episode' && t.album === scope.value;
      case 'show':
        return t.kind === 'episode' && t.album === scope.value;
      case 'playlist':
        return items.includes(t.id);
      case 'likes':
        return lib.likes.includes(t.id);
      case 'episode':
        return t.kind === 'episode' && (!scope.value || scope.value === t.id);
      case 'track':
        return t.kind !== 'episode';
      default:
        return false;
    }
  });
  switch (order) {
    case 'title':
      return selected.sort((a, b) => a.title.localeCompare(b.title));
    case 'artist':
      return selected.sort((a, b) => (a.artist ?? '').localeCompare(b.artist ?? ''));
    case 'duration':
      return selected.sort((a, b) => a.duration - b.duration);
    case 'recent':
      return selected.reverse();
    case 'queue':
      return scope.by === 'playlist'
        ? selected.sort((a, b) => items.indexOf(a.id) - items.indexOf(b.id))
        : selected;
  }
}
