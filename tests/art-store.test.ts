// SPDX-License-Identifier: AGPL-3.0-only
import 'fake-indexeddb/auto';
import { openDB } from 'idb';
import { expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { URLPool, fetchIndex, storeArt, readArt } from '../packages/artwork/store.ts';
import type { Edition } from '../packages/artwork/catalog.ts';
const id = crypto.randomUUID();
const thumb = new Blob([readFileSync('public/icons/192.png')], { type: 'image/png' });
const poster = new Blob([readFileSync('public/icons/512.png')], { type: 'image/png' });
const motion = new Blob([readFileSync('tests/fixtures/loop.mp4')], { type: 'video/mp4' });
const entry: Edition = {
  id,
  subject: 'file:demo',
  name: 'Moving',
  scope: 'track',
  active: true,
  accent: '#112233',
  shade: '#123456',
  motion: true,
  width: 128,
  height: 128,
  created: 8,
  type: 'video/mp4',
  bytes: thumb.size + poster.size + motion.size,
};
async function db() {
  return openDB(crypto.randomUUID(), 1, {
    upgrade(db) {
      db.createObjectStore('records');
    },
  });
}
it('persists validated assets atomically and prevents stale changes and cross-type loads', async () => {
  const store = await db();
  const initial = await fetchIndex(store);
  const change = { op: 'add', entry } as const;
  await expect(storeArt(store, initial.revision, change, { thumb, poster })).rejects.toThrow(
    /Incomplete/,
  );
  await storeArt(store, initial.revision, change, { thumb, poster, motion });
  const current = await fetchIndex(store);
  expect(current.revision).toBe(1);
  expect((await readArt(store, entry, 'poster')).size).toBe(poster.size);
  expect((await readArt(store, entry, 'motion')).size).toBe(motion.size);
  await expect(storeArt(store, 0, { op: 'remove', id })).rejects.toThrow(/another/);
  await expect(readArt(store, entry, 'original')).rejects.toThrow(/Missing/);
  await store.put('records', motion, `art:1:${id}:thumb`);
  await expect(readArt(store, entry, 'thumb')).rejects.toThrow(/validation/);
  await storeArt(store, 1, { op: 'hide', id });
  expect((await fetchIndex(store)).entries[0]?.active).toBe(false);
  await storeArt(store, 2, { op: 'remove', id });
  expect(await store.count('records')).toBe(1);
  store.close();
});
it('rolls back earlier writes if an asset key conflicts mid-transaction', async () => {
  const store = await db();
  await store.put('records', thumb, `art:1:${id}:poster`);
  await expect(storeArt(store, 0, { op: 'add', entry }, { thumb, poster, motion })).rejects.toThrow();
  expect(await store.count('records')).toBe(1);
  expect((await fetchIndex(store)).revision).toBe(0);
  store.close();
});
it('shares reads, releases unused URL handles, invalidates pending reads and retries failed requests', async () => {
  const read = vi.fn(async () => thumb);
  const pool = new URLPool(read, 1);
  const first = pool.retain(entry, 'thumb'),
    second = pool.retain(entry, 'thumb');
  expect(await first.load).toBe(await second.load);
  first.release();
  first.release();
  expect(read).toHaveBeenCalledTimes(1);
  second.release();
  const another = pool.retain(entry, 'thumb');
  expect(await another.load).not.toBe(await first.load);
  const late = pool.retain(entry, 'motion');
  pool.forget(id);
  await expect(late.load).rejects.toThrow(/released/);
  const broken = new URLPool(async () => {
    throw Error('Missing');
  });
  await expect(broken.retain(entry, 'thumb').load).rejects.toThrow('Missing');
  pool.forget();
});
