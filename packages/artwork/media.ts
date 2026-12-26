// SPDX-License-Identifier: AGPL-3.0-only
// Bounded container inspection ahead of a second, independent browser decode.
// Reject markup, unknown formats, oversized dimensions and non-video MP4 tracks.
export const maxArtBytes = 16 * 1024 * 1024;
export const artTypes = ['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'video/mp4'] as const;
export type ArtType = (typeof artTypes)[number];
export type Header = { type: ArtType; width: number; height: number; motion: boolean; frames: number };
export function dimensions(w: number, h: number, motion: boolean, frames = 1) {
  const pixels = w * h;
  if (
    !Number.isInteger(w) ||
    !Number.isInteger(h) ||
    w < 1 ||
    h < 1 ||
    Math.max(w, h) > 8192 ||
    pixels > 16_777_216
  )
    throw Error('Use an image up to 16 megapixels and 8192 pixels on each side.');
  if (
    motion &&
    (Math.max(w, h) > 2048 || pixels > 2_097_152 || frames > 300 || pixels * frames > 80_000_000)
  )
    throw Error('Reduce the dimensions or frame count of this animation.');
}
function invalid(): never {
  throw Error('Use a valid PNG, JPEG, WebP, GIF or silent MP4 file.');
}
export function header(data: Uint8Array, declared = ''): Header {
  if (data.length < 16 || data.length > maxArtBytes) invalid();
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
  const n = view.byteLength;
  const u16 = (at: number, le = false) => view.getUint16(at, le);
  const u32 = (at: number, le = false) => view.getUint32(at, le);
  const word = (at: number, len = 4) => String.fromCharCode(...data.subarray(at, at + len));
  const result = (type: ArtType, width: number, height: number, frames = 1, motion = frames > 1) => {
    if (declared && declared !== type && declared !== 'application/octet-stream')
      throw Error('The declared file type does not match its content.');
    dimensions(width, height, motion, frames);
    return { type, width, height, motion, frames };
  };
  try {
    if (word(0, 8) === '\x89PNG\r\n\x1a\n' && word(12) === 'IHDR' && u32(8) === 13) {
      let frames = 0,
        advertised = 0,
        ended = false;
      for (let i = 8, count = 0; i < n && count++ < 8192;) {
        const size = u32(i),
          id = word(i + 4);
        if (i + 12 + size > n) invalid();
        if (id === 'acTL') advertised = u32(i + 8);
        if (id === 'fcTL') frames++;
        i += 12 + size;
        if (id === 'IEND') {
          ended = i === n;
          break;
        }
      }
      if (!ended || frames !== advertised) invalid();
      return result('image/png', u32(16), u32(20), frames || 1, frames > 0);
    }
    if (word(0, 2) === '\xff\xd8') {
      for (let i = 2, count = 0; i < n && count++ < 8192;) {
        if (data[i++] !== 255) invalid();
        while (data[i] === 255) i++;
        const marker = data[i++],
          len = u16(i);
        if (len < 2 || i + len > n) invalid();
        if (marker === 192 || marker === 193 || marker === 194)
          return result('image/jpeg', u16(i + 5), u16(i + 3));
        i += len;
      }
    }
    if (word(0) === 'RIFF' && word(8) === 'WEBP' && u32(4, true) === n - 8) {
      let frames = 0;
      let w = 0,
        h = 0,
        animated = false;
      for (let i = 12, count = 0; i < n && count++ < 8192;) {
        const type = word(i),
          len = u32(i + 4, true);
        const p = i + 8;
        if (p + len + (len % 2) > n) invalid();
        if (type === 'VP8X' && len >= 10) {
          w = 1 + (u32(p + 4, true) & 0xffffff);
          h = 1 + (u32(p + 6, true) >>> 8);
          animated = Boolean(view.getUint8(p) & 2);
        }
        if (type === 'ANMF') frames++;
        if (type === 'VP8L' && !w && data[p] === 47) {
          const packed = u32(p + 1, true);
          w = 1 + (packed & 16383);
          h = 1 + ((packed >> 14) & 16383);
        }
        if (type === 'VP8 ' && !w && word(p + 3, 3) === '\x9d\x01\x2a') {
          w = u16(p + 6, true) & 16383;
          h = u16(p + 8, true) & 16383;
        }
        i = p + len + (len % 2);
      }
      if (animated !== Boolean(frames)) invalid();
      return result('image/webp', w, h, frames || 1, animated);
    }
    if (word(0, 6) === 'GIF89a' || word(0, 6) === 'GIF87a') {
      const colors = (flag: number) => (flag & 128 ? 3 * (2 << (flag & 7)) : 0);
      const w = u16(6, true),
        h = u16(8, true);
      let frames = 0,
        at = 13 + colors(view.getUint8(10)),
        blocks = 0;
      while (at < n && blocks++ < 200_000) {
        const type = data[at++];
        if (type === 59 && frames && at === n) return result('image/gif', w, h, frames);
        if (type === 33) at++;
        else if (type === 44) {
          if (u16(at, true) + u16(at + 4, true) > w || u16(at + 2, true) + u16(at + 6, true) > h)
            invalid();
          frames++;
          at += 10 + colors(view.getUint8(at + 8));
        } else invalid();
        while (at < n && data[at] && blocks++ < 200_000) at += view.getUint8(at) + 1;
        at++;
      }
    }
    if (word(4) === 'ftyp') {
      // Small, conventional self-contained ISO BMFF only. Reject multitrack,
      // fragments, audio handlers and external references, even when muted.
      type Box = { id: string; start: number; end: number };
      const boxes = (start: number, end: number) => {
        const entries: Box[] = [];
        for (let at = start; at < end;) {
          const size = u32(at);
          if (size < 8 || at + size > end || entries.length >= 512) invalid();
          entries.push({ start: at + 8, end: at + size, id: word(at + 4) });
          at += size;
        }
        return entries;
      };
      const one = (list: Box[], id: string, min = 0) => {
        const found = list.filter((x) => x.id === id);
        const box = found[0];
        if (!box || found.length !== 1 || box.end - box.start < min) invalid();
        return box;
      };
      const children = (box: Box) => boxes(box.start, box.end);
      const main = boxes(0, n);
      if (main.some((b) => b.id === 'moof')) invalid();
      one(main, 'mdat', 1);
      const movie = children(one(main, 'moov'));
      const tracks = movie.filter((x) => x.id === 'trak');
      if (tracks.length !== 1) throw Error('Use a silent MP4 containing only one video track.');
      const track = children(one(movie, 'trak')),
        tkhd = one(track, 'tkhd', 84);
      const mdia = children(one(track, 'mdia'));
      if (word(one(mdia, 'hdlr', 12).start + 8) !== 'vide') invalid();
      const minf = children(one(mdia, 'minf'));
      const dref = one(children(one(minf, 'dinf')), 'dref', 8);
      const refs = boxes(dref.start + 8, dref.end);
      if (refs.length !== 1 || u32(one(refs, 'url ', 4).start) !== 1) invalid();
      const stsd = one(children(one(minf, 'stbl')), 'stsd', 8);
      const samples = boxes(stsd.start + 8, stsd.end);
      const sample = samples[0];
      if (
        samples.length !== 1 ||
        !sample ||
        !['avc1', 'hvc1', 'av01', 'vp09'].includes(sample.id) ||
        sample.end - sample.start < 28
      )
        invalid();
      dimensions(u16(sample.start + 24), u16(sample.start + 26), true);
      return result('video/mp4', u16(tkhd.end - 8), u16(tkhd.end - 4), 1, true);
    }
  } catch (e) {
    if (!(e instanceof RangeError)) throw e;
  }
  return invalid();
}
export async function inspectArt(blob: Blob) {
  if (!blob.size || blob.size > maxArtBytes) throw Error('Choose a cover or silent clip up to 16 MiB.');
  const bytes = new Uint8Array(await blob.arrayBuffer());
  return header(bytes, blob.type);
}
