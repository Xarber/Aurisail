// SPDX-License-Identifier: AGPL-3.0-only
import { it, expect } from 'vitest';
import {
  defaults,
  initial,
  save,
  decodeSettings,
  restore,
  storageKey,
  previousKey,
  toggle,
  swap,
  foreground,
  browserStorage,
} from '../packages/settings/index.ts';
import {
  emptyLibrary,
  librarySchema,
  decorate,
  filterTracks,
  type Scope,
  type Order,
} from '../packages/settings/library.ts';
import { collection } from '../packages/player-core/fixtures.ts';
it('safely restores, migrates, validates, and preserves earlier settings', () => {
  const data = new Map();
  const s = { getItem: (k: string) => data.get(k), setItem: (k: string, v: string) => data.set(k, v) };
  expect(initial(s).preferences).toEqual(defaults());
  const legacy = { schema: 1, accent: '#123456', language: 'it' };
  data.set(previousKey, JSON.stringify(legacy));
  const prefs = initial(s).preferences;
  expect(prefs.appearance.accent).toBe('#123456');
  expect(prefs.language).toBe('it');
  expect(save(s, prefs)).toBe(true);
  expect(data.has(previousKey)).toBe(true);
  expect(decodeSettings(data.get(storageKey))).toEqual(prefs);
  data.set(storageKey, '{broken');
  expect(initial(s).damaged).toBe(true);
  expect(initial(null).available).toBe(false);
  expect(browserStorage()).toBe(null);
  expect(save(null, prefs)).toBe(false);
  expect(
    save(
      {
        ...s,
        setItem() {
          throw Error();
        },
      },
      prefs,
    ),
  ).toBe(false);
  for (const value of [
    null,
    {},
    { schema: 2, accent: 'blue' },
    { schema: 3 },
    { schema: 2, tabs: [prefs.tabs[0], prefs.tabs[0]] },
    { schema: 2, appearance: { accent: 'url()' } },
  ])
    expect(() => restore(value)).toThrow();
  expect(() => decodeSettings('x'.repeat(2 ** 20 + 1))).toThrow();
});
it('keeps preferences reversible with contrast-safe ink', () => {
  const base = ['a', 'b', 'c'];
  expect(toggle(base, 'b')).toEqual(['a', 'c']);
  expect(toggle(base, 'd')).toHaveLength(4);
  expect(swap(base, 2, 1)).toEqual(['a', 'c', 'b']);
  expect(swap(base, 0, -1)).toEqual(base);
  expect(foreground('#aaffdd')).toBe('#000000');
  expect(foreground('#090911')).toBe('#ffffff');
});
it('filters and orders artist, show, playlist and local metadata without storing fixture IDs', () => {
  const lib = emptyLibrary();
  const rows = collection.map((t, i) => ({ ...t, id: `local:${i}` }));
  const first = rows[0];
  if (!first) throw Error();
  lib.overrides[first.id] = { title: 'First' };
  expect(decorate(first, lib).title).toBe('First');
  expect(decorate({ ...first, id: 'toString' }, lib).title).toBe(first.title);
  lib.likes = [first.id];
  lib.playlists = [{ name: 'One', items: ['local:2', 'local:0'] }];
  const lookup = (by: Scope['by'], value = '', term = '', order: Order = 'queue') =>
    filterTracks(rows, lib, { by, value }, term, order);
  expect(lookup('artist', 'Mara Vale')).toHaveLength(2);
  expect(lookup('album', 'Horizon Studies', 'paper Vale')).toHaveLength(1);
  expect(lookup('show', 'The Quiet Hour')).toHaveLength(1);
  expect(lookup('episode')).toHaveLength(1);
  expect(lookup('track')).toHaveLength(3);
  expect(lookup('likes')).toEqual([first]);
  expect(lookup('playlist', 'One').map((x) => x.id)).toEqual(lib.playlists[0]?.items);
  expect(lookup('all', '', '', 'recent')[0]?.id).toBe('local:3');
  expect(lookup('all', '', '', 'title')[0]?.title).toBe('Cities after dusk');
  expect(lookup('all', '', '', 'artist')[0]?.artist).toBe('Kiyo West');
  expect(lookup('all', '', '', 'duration')[0]?.id).toBe('local:2');
  expect(librarySchema.safeParse({ ...lib, likes: ['sample:pale'] }).success).toBe(false);
});
