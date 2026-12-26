// SPDX-License-Identifier: AGPL-3.0-only
import { readFileSync } from 'node:fs';
import { it, expect } from 'vitest';
import sharp from 'sharp';
import { dimensions, header, inspectArt, maxArtBytes } from '../packages/artwork/media.ts';
import { palette, editLogo, transformSchema, rgb } from '../packages/artwork/pixels.ts';
import {
  blank,
  lookup,
  mutate,
  indexSchema,
  MotionBudget,
  type Edition,
  maxCatalogBytes,
  target,
  size,
} from '../packages/artwork/catalog.ts';
import { collection } from '../packages/player-core/fixtures.ts';
const still = () => sharp({ create: { width: 32, height: 16, channels: 3, background: '#224477' } });
const mp4 = () => readFileSync('tests/fixtures/loop.mp4');
it('checks image bytes, not just file extensions or MIME type', async () => {
  for (const [type, stream] of [
    ['jpeg', still().jpeg()],
    ['png', still().png()],
    ['webp', still().webp()],
    ['webp', still().webp({ lossless: true })],
    ['gif', still().gif()],
  ] as const) {
    const valid = await stream.toBuffer();
    expect(header(valid)).toMatchObject({ width: 32, height: 16, motion: false, type: `image/${type}` });
    expect(() => header(valid, 'video/mp4')).toThrow(/declared/);
  }
  const file = readFileSync('public/icons/192.png');
  expect((await inspectArt(new Blob([file]))).width).toBe(192);
  const frames = sharp(new Uint8Array(16 * 32 * 2 * 3).fill(17, 0, 16 * 32 * 3).fill(90, 16 * 32 * 3), {
    raw: { width: 32, height: 32, pageHeight: 16, channels: 3 },
  });
  for (const bytes of [
    await frames
      .clone()
      .gif({ delay: [120, 120] })
      .toBuffer(),
    await frames
      .clone()
      .webp({ delay: [120, 120] })
      .toBuffer(),
  ]) {
    expect(header(bytes)).toMatchObject({ frames: 2, motion: true, height: 16 });
  }
  await expect(inspectArt(new Blob([new Uint8Array(maxArtBytes + 1)]))).rejects.toThrow();
  for (const bad of [
    Buffer.from('<svg xmlns="https://example.invalid/"></svg>'),
    file.subarray(0, 20),
    mp4().subarray(0, 57),
    new Uint8Array(0),
  ])
    expect(() => header(bad)).toThrow();
  expect(() => dimensions(4096, 4097, false)).toThrow();
  expect(() => dimensions(1024, 1024, true, 125)).toThrow();
  expect(() => dimensions(1, 1, true, 512)).toThrow();
});
it('admits a silent self-contained clip, rejects audio, external references, fragmented and truncated boxes', () => {
  const source = mp4();
  expect(header(source)).toMatchObject({ type: 'video/mp4', motion: true, width: 128, height: 128 });
  for (const [from, to] of [
    ['vide', 'soun'],
    ['url ', 'urn '],
    ['trak', 'mvex'],
    ['avc1', 'encv'],
    ['mdat', 'moof'],
  ]) {
    const buf = mp4();
    buf.write(to ?? '', from === 'vide' ? buf.indexOf('hdlr') + 12 : buf.lastIndexOf(from ?? ''));
    expect(() => header(buf)).toThrow();
  }
  const bad = mp4();
  bad.writeUInt32BE(0, 0);
  expect(() => header(bad)).toThrow();
});
it('derives theme colors from pixels and flood fills edges while keeping enclosed colors', () => {
  const px = new Uint8ClampedArray(5 * 5 * 4).fill(255);
  for (let y = 1; y < 4; y++)
    for (let x = 1; x < 4; x++) if (x !== 2 || y !== 2) px.set([0, 5, 50, 255], (x + y * 5) * 4);
  const orig = px.slice();
  const { crop, data } = editLogo(px, 5, 5, transformSchema.parse({ remove: true }));
  expect(crop).toEqual({ x: 1, y: 1, width: 3, height: 3 });
  expect(data[3]).toBe(0);
  expect(data[12 * 4 + 3]).toBe(255);
  expect(px).toEqual(orig);
  const tinted = editLogo(px, 5, 5, transformSchema.parse({ trim: false, recolor: '#123abc' }));
  expect(tinted.crop.width).toBe(5);
  expect([...tinted.data.slice(0, 3)]).toEqual(rgb('#123abc'));
  expect(() => editLogo(new Uint8ClampedArray(4), 1, 1, transformSchema.parse({}))).toThrow(
    /whole logo/,
  );
  expect(() => editLogo(px, 1, 1, transformSchema.parse({}))).toThrow();
  expect(palette(new Uint8ClampedArray(4)).accent).toBe('#a5f0dc');
  expect(palette(new Uint8ClampedArray([255, 0, 0, 255])).accent).toBe('#fd5050');
});
function required<T>(v: T | undefined) {
  if (v === undefined) throw Error('Missing fixture');
  return v;
}
const track = required(collection[0]);
const row = (extra: Partial<Edition> = {}): Edition => ({
  id: crypto.randomUUID(),
  scope: 'track',
  subject: track.id,
  name: 'Test',
  type: 'image/png',
  active: true,
  created: 1,
  bytes: 1024,
  width: 30,
  height: 30,
  motion: false,
  accent: '#111111',
  shade: '#123456',
  ...extra,
});
it('uses scope precedence, guards against duplication, capacity overflow and data loss', () => {
  let index = blank();
  const add = (entry: Edition) => {
    index = mutate(index, { op: 'add', entry });
  };
  const artist = row({ scope: 'artist', subject: required(target(track, 'artist')) });
  const album = row({ scope: 'album', subject: required(target(track, 'album')) });
  const logo = row({ scope: 'album-logo', subject: album.subject, edit: transformSchema.parse({}) });
  const a = row(),
    b = row();
  for (const entry of [artist, album, logo, a, b]) add(entry);
  expect(lookup(index)(track)).toEqual({ cover: b, logo });
  expect(lookup(index)(track, 'artist').cover).toEqual(artist);
  expect(lookup(index)(track, 'album').cover).toEqual(album);
  expect(lookup(index)({ ...track, id: 'other', album: undefined }).cover).toEqual(artist);
  expect(() => add(a)).toThrow();
  index = mutate(index, { op: 'select', id: a.id });
  expect(lookup(index)(track).cover).toEqual(a);
  index = mutate(index, { op: 'hide', id: a.id });
  expect(lookup(index)(track).cover).toEqual(album);
  const hidden = index.entries.filter((r) => r.scope === 'track');
  expect(hidden.every((r) => !r.active)).toBe(true);
  index = mutate(index, { op: 'remove', id: b.id });
  expect(size(index)).toBe(4096);
  expect(() => mutate(index, { op: 'remove', id: b.id })).toThrow();
  for (let n = 0; n < 7; n++) add(row());
  expect(() => add(row())).toThrow(/eight/);
  const tooLarge = Array.from({ length: 10 }, (_, i) =>
    row({ subject: String(i), bytes: Math.floor(maxCatalogBytes / 9) + 1 }),
  );
  expect(() => indexSchema.parse({ entries: tooLarge })).toThrow();
  expect(() =>
    mutate(indexSchema.parse({ entries: tooLarge.slice(0, 8) }), {
      op: 'add',
      entry: required(tooLarge.at(-1)),
    }),
  ).toThrow(/full/);
});
it('revokes low priority animation permits and restores them as visible covers leave', () => {
  const list: string[] = [];
  const b = new MotionBudget(2, 15);
  const add = (name: string, priority: number, pixels: number) =>
    b.request({ priority, pixels, notify: (v) => list.push(`${name} ${String(v)}`) });
  const a = add('a', 1, 5),
    c = add('c', 1, 7),
    d = add('d', 2, 10),
    e = add('e', 3, 16);
  expect(list).toEqual(['a true', 'c true', 'c false', 'd true', 'e false']);
  d();
  expect(list.at(-1)).toBe('c true');
  a();
  c();
  e();
});

it('unwraps disc motion across the angle discontinuity and clamps time', async () => {
  const { move } = await import('../packages/artwork/platter.ts');
  const start = { angle: Math.PI * 0.75, initial: 3000, turns: 0, position: 3000 };
  const turn = move(start, -Math.PI * 0.75, 12000);
  expect(turn.position).toBe(10500);
  expect(move(turn, start.angle, 12000).position).toBe(3000);
  expect(move(start, 0, 12000).position).toBe(0);
  expect(move(turn, 0, 12000).position).toBe(12000);
});
