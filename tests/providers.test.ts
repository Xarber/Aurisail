// SPDX-License-Identifier: AGPL-3.0-only
import { expect, vi, it } from 'vitest';
import {
  cached,
  lookup,
  localEntry,
  put,
  remove,
  defaults,
  preferred,
  type Vault,
  type Entry,
  Retryable,
} from '../packages/lyrics-providers/catalog.ts';
import { authorized, translateLines, endpoint, bounded } from '../packages/lyrics-providers/remote.ts';
import { parseLyrics } from '../packages/lyrics-core/parse.ts';
import type { Track } from '../packages/protocol/index.ts';
const item: Track = { id: 'file:1', kind: 'local', title: 'Test', duration: 1000 };
const fake = { ...item, id: 'sample:foo' };
const signal = new AbortController().signal;
const plain = localEntry('original', parseLyrics('Test'));
const line = localEntry('alternate', parseLyrics('[00:01]Testing'));
const rich = localEntry('captions', parseLyrics('[00:01]Test <00:02>two'));
const url = 'https://example.test/allowed';
function memory() {
  const entries = new Map<string, Entry>();
  const vault: Vault = {
    async get(k) {
      return entries.get(k);
    },
    async put(k, e) {
      entries.set(k, e);
    },
    async delete(k) {
      entries.delete(k);
    },
  };
  return { vault, entries };
}
it('ranks timing, retries only a transient source and deduplicates entries', async () => {
  const transient = vi.fn().mockRejectedValueOnce(new Retryable()).mockResolvedValue(line);
  const available = vi.fn().mockResolvedValue(rich);
  const sources = [
    { id: 'original' as const, fetch: async () => plain },
    { id: 'alternate' as const, fetch: transient },
    { id: 'captions' as const, fetch: available },
  ];
  expect((await lookup(item, sources, signal)).entry).toBe(plain);
  expect(available).not.toHaveBeenCalled();
  expect((await lookup(item, sources, signal, 'best')).entry).toBe(rich);
  expect(transient).toHaveBeenCalledTimes(2);
  expect(
    (await lookup(item, [...sources.slice(0, 2), ...sources.slice(0, 2)], signal, 'best')).entry,
  ).toBe(line);
  expect(transient).toHaveBeenCalledTimes(3);
  expect(
    (
      await lookup(
        item,
        [
          { id: 'original', fetch: async () => line },
          { id: 'licensed', fetch: async () => null },
        ],
        signal,
      )
    ).failures,
  ).toEqual(['original']);
  expect(preferred({ ...item, kind: 'episode' }, defaults())[0]).toBe('captions');
  expect(preferred(item, defaults())[0]).toBe('original');
  expect(preferred(item, { ...defaults(), selected: { [item.id]: 'alternate' } })[0]).toBe('alternate');
});
it('never returns results of an aborted lookup', async () => {
  const controller = new AbortController();
  await expect(
    lookup(
      item,
      [
        {
          id: 'original',
          fetch: async () => {
            controller.abort();
            return plain;
          },
        },
      ],
      controller.signal,
    ),
  ).rejects.toThrow();
  await expect(
    lookup(item, [{ id: 'original', fetch: async () => plain }], controller.signal),
  ).rejects.toThrow();
});
it('keeps explicit imports, expires grants and isolates sample identifiers', async () => {
  const { entries, vault } = memory();
  await put(vault, item, plain);
  expect(await cached(vault, item, 'original')).toEqual(plain);
  await remove(vault, item, 'original');
  expect(entries.size).toBe(0);
  await expect(put(vault, fake, plain)).rejects.toThrow();
  await expect(
    put(vault, item, { ...plain, text: { ...plain.text, format: 'demo' } }),
  ).rejects.toThrow();
  await expect(put(vault, item, { ...plain, source: 'licensed' })).rejects.toThrow();
  const provider = {
    ...plain,
    source: 'secondary' as const,
    origin: url,
    added: 100,
    expires: 200,
    license: 'By author',
  };
  await put(vault, item, provider);
  expect(await cached(vault, item, 'secondary', 'other', 120)).toBeNull();
  expect(await cached(vault, item, 'secondary', url, 190)).toEqual(provider);
  expect(await cached(vault, item, 'secondary', url, 201)).toBeNull();
  expect(entries.size).toBe(0);
});
it('defends provider URLs, response bounds and transport options', async () => {
  for (const bad of [
    '',
    'https://user:pass@example.com',
    'http://example.test',
    'https://example.test/x?q=1',
    'https://example.test/#q',
    'file:///flow',
  ])
    expect(() => endpoint(bad)).toThrow();
  expect(endpoint('http://127.0.0.1:8484')).toBe('http://127.0.0.1:8484/');
  await expect(bounded(new Response('01234'), 3)).rejects.toThrow();
  await expect(bounded(new Response(null))).rejects.toThrow();
  const result = {
    format: 'plain',
    document: 'Rain study',
    credit: 'Test author',
    license: 'Private permission',
  };
  const service = vi.fn(async () => Response.json(result));
  const { vault, entries } = memory();
  const source = authorized('licensed', { url, cache: true }, vault, service);
  expect(await source.fetch(fake, signal)).toBeNull();
  expect(service).not.toHaveBeenCalled();
  const row = await source.fetch(item, signal);
  expect(row?.text.credit).toBe('Test author');
  expect(entries.size).toBe(0);
  expect(service).toHaveBeenCalledWith(
    url,
    expect.objectContaining({
      credentials: 'omit',
      redirect: 'error',
      cache: 'no-store',
      body: JSON.stringify({
        version: 1,
        method: 'lookup',
        title: 'Test',
        duration: 1000,
        kind: 'local',
      }),
    }),
  );
  service.mockImplementation(async () => Response.json({ ...result, offlineSeconds: 10 }));
  await source.fetch(item, signal);
  await source.fetch(item, signal);
  expect(service).toHaveBeenCalledTimes(2);
  expect(entries.size).toBe(1);
  const other = authorized('secondary', { url, cache: false }, vault, service);
  service.mockImplementation(async () => new Response(null, { status: 404 }));
  expect(await other.fetch(item, signal)).toBeNull();
  service.mockImplementation(async () => new Response(null, { status: 503 }));
  await expect(other.fetch(item, signal)).rejects.toBeInstanceOf(Retryable);
  service.mockImplementation(async () => new Response('<html/>'));
  await expect(other.fetch(item, signal)).rejects.toThrow();
});
it('only sends text under a translation grant and checks response length', async () => {
  const mock = vi.fn(async () => Response.json({ lines: ['Prova'], credit: 'Original' }));
  await expect(
    translateLines({ ...plain, allowTranslate: false }, 'it', url, signal, mock),
  ).rejects.toThrow();
  expect(mock).not.toHaveBeenCalled();
  const translated = await translateLines(plain, 'it', url, signal, mock);
  expect(translated.text.cues[0]?.translations?.it).toBe('Prova');
  expect(translated.allowShare).toBe(false);
  expect(plain.text.cues[0]?.translations).toBeUndefined();
  mock.mockImplementation(async () => Response.json({ lines: [], credit: 'Test' }));
  await expect(translateLines(plain, 'it', url, signal, mock)).rejects.toThrow();
});
