// SPDX-License-Identifier: AGPL-3.0-only
import type { IDBPDatabase } from 'idb';
import { indexSchema, mutate, type Change, type Edition } from './catalog.ts';
import type { Assets, AssetPart } from './decode.ts';
import { inspectArt } from './media.ts';
const catalog = 'art:1:index';
const key = (id: string, part: AssetPart) => `art:1:${id}:${part}`;
const parts = ['thumb', 'poster', 'motion', 'original'] as const;
export async function fetchIndex(db: IDBPDatabase) {
  return indexSchema.parse((await db.get('records', catalog)) ?? {});
}
export async function storeArt(db: IDBPDatabase, revision: number, change: Change, assets?: Assets) {
  if (change.op === 'add') {
    if (
      !assets?.poster ||
      !assets.thumb ||
      Boolean(assets.motion) !== change.entry.motion ||
      Boolean(assets.original) !== Boolean(change.entry.edit) ||
      parts.reduce((n, k) => n + (assets[k]?.size ?? 0), 0) !== change.entry.bytes
    )
      throw Error('Incomplete artwork. Open the source file again.');
  }
  const tx = db.transaction('records', 'readwrite');
  try {
    const index = indexSchema.parse((await tx.store.get(catalog)) ?? {});
    if (index.revision !== revision)
      throw Error('Artwork changed in another view. Check the latest list and try again.');
    const next = mutate(index, change);
    for (const part of parts) {
      const blob = assets?.[part];
      if (change.op === 'add' && blob) await tx.store.add(blob, key(change.entry.id, part));
      if (change.op === 'remove') await tx.store.delete(key(change.id, part));
    }
    await tx.store.put(next, catalog);
    await tx.done;
    return next;
  } catch (error) {
    try {
      tx.abort();
    } catch {
      /* A failed write may have already aborted this transaction. */
    }
    await tx.done.catch(() => {});
    throw error;
  }
}
export async function readArt(db: IDBPDatabase, item: Edition, part: AssetPart) {
  const blob: unknown = await db.get('records', key(item.id, part));
  if (!(blob instanceof Blob)) throw Error('Missing local image.');
  const info = await inspectArt(blob);
  if (
    part === 'motion'
      ? !info.motion || info.type !== item.type
      : info.motion || !['image/webp', 'image/png'].includes(info.type)
  )
    throw Error('Stored artwork failed validation.');
  return blob;
}

interface Slot {
  users: number;
  load: Promise<string>;
  bytes: number;
  url?: string;
  dead?: boolean;
}
// Reuse object URLs among library rows. Drop unreferenced decoded resources first.
// In-flight reads may finish after a row disappears or the library closes.
export class URLPool {
  private slots = new Map<string, Slot>();
  constructor(
    private readonly read: (item: Edition, part: AssetPart) => Promise<Blob>,
    private readonly capacity = 24 * 1024 * 1024,
  ) {}
  retain(item: Edition, part: AssetPart) {
    const id = key(item.id, part);
    let slot = this.slots.get(id);
    if (!slot) {
      const fresh: Slot = {
        users: 0,
        bytes: 0,
        load: this.read(item, part)
          .then((blob) => {
            if (fresh.dead) throw Error('Artwork was released.');
            fresh.bytes = blob.size;
            fresh.url = URL.createObjectURL(blob);
            this.evict();
            return fresh.url;
          })
          .catch((error) => {
            if (this.slots.get(id) === fresh) this.slots.delete(id);
            throw error;
          }),
      };
      slot = fresh;
    }
    this.slots.delete(id);
    this.slots.set(id, slot);
    slot.users++;
    let live = true;
    return {
      load: slot.load,
      release: () => {
        if (live) {
          slot.users--;
          live = false;
          this.evict();
        }
      },
    };
  }
  private evict() {
    let bytes = 0;
    for (const s of this.slots.values()) bytes += s.bytes;
    for (const [id, s] of this.slots) {
      if (bytes <= this.capacity && this.slots.size <= 64) break;
      if (!s.users && s.url) {
        bytes -= s.bytes;
        this.discard(id, s);
      }
    }
  }
  private discard(id: string, s: Slot) {
    this.slots.delete(id);
    s.dead = true;
    if (s.url) URL.revokeObjectURL(s.url);
  }
  forget(id?: string) {
    for (const [k, s] of this.slots) if (!id || k.startsWith(`art:1:${id}:`)) this.discard(k, s);
  }
}
