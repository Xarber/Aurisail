// SPDX-License-Identifier: AGPL-3.0-only
import { openDB, type IDBPDatabase } from 'idb';
let store: Promise<IDBPDatabase> | undefined;
export function database() {
  store ??= openDB('aurisail-local', 1, {
    upgrade(db) {
      db.createObjectStore('records');
    },
    terminated() {
      store = undefined;
    },
  }).catch((error) => {
    store = undefined;
    throw error;
  });
  return store;
}
export async function blobRecord(key: string) {
  return (await database()).get('records', key);
}
export async function storeRecord(key: string, value: unknown) {
  await (await database()).put('records', value, key);
}
export async function removeRecord(key: string) {
  await (await database()).delete('records', key);
}
let current: FontFace | undefined;
export async function loadLocalFont(buffer: ArrayBuffer) {
  if (buffer.byteLength > 6 * 1024 * 1024) throw Error('Choose a font under 6 MiB.');
  const face = await new FontFace('Aurisail Private', buffer).load();
  document.fonts.add(face);
  if (current) document.fonts.delete(current);
  current = face;
}
