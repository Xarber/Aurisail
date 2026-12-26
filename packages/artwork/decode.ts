// SPDX-License-Identifier: AGPL-3.0-only
import { inspectArt, dimensions, type Header } from './media.ts';
import { editLogo, palette, type Transform } from './pixels.ts';

export interface Prepared {
  header: Header;
  source: HTMLCanvasElement;
  moving?: Blob;
}
export type Assets = { poster: Blob; thumb: Blob; motion?: Blob; original?: Blob };
export type AssetPart = keyof Assets;
function canvas(width: number, height: number, limit: number) {
  const el = document.createElement('canvas');
  const scale = Math.min(1, limit / Math.max(width, height));
  el.width = Math.max(1, Math.round(width * scale));
  el.height = Math.max(1, Math.round(height * scale));
  const ctx = el.getContext('2d', { alpha: true, willReadFrequently: true });
  if (!ctx) throw Error('Image processing unavailable.');
  ctx.imageSmoothingQuality = 'high';
  return ctx;
}
export function resize(source: HTMLCanvasElement, limit: number) {
  const ctx = canvas(source.width, source.height, limit);
  ctx.drawImage(source, 0, 0, ctx.canvas.width, ctx.canvas.height);
  return ctx.canvas;
}
export function encode(el: HTMLCanvasElement, png = false): Promise<Blob> {
  return new Promise((resolve, reject) =>
    el.toBlob(
      (blob) => (blob?.size ? resolve(blob) : reject(Error('Could not encode the image.'))),
      png ? 'image/png' : 'image/webp',
      0.94,
    ),
  );
}
function data(el: HTMLCanvasElement) {
  const ctx = el.getContext('2d');
  if (!ctx) throw Error('No image context.');
  return ctx.getImageData(0, 0, el.width, el.height);
}
export function sample(el: HTMLCanvasElement) {
  return palette(data(resize(el, 40)).data);
}
export function logo(source: HTMLCanvasElement, options: Transform) {
  const pixels = data(source);
  const out = editLogo(pixels.data, pixels.width, pixels.height, options);
  const { x, y, width, height } = out.crop;
  const ctx = canvas(width, height, 2048);
  pixels.data.set(out.data);
  ctx.putImageData(pixels, -x, -y);
  return ctx.canvas;
}
function loaded(el: HTMLVideoElement, url: string, signal: AbortSignal) {
  return new Promise<void>((resolve, reject) => {
    const finish = () => {
      el.onloadeddata = null;
      el.onerror = null;
      signal.removeEventListener('abort', cancel);
      if (!signal.aborted && el.readyState >= 2 && el.videoWidth && el.videoHeight) resolve();
      else reject(Error('Cannot open this video codec or clip.'));
    };
    const cancel = () => finish();
    signal.addEventListener('abort', cancel, { once: true });
    el.onloadeddata = finish;
    el.onerror = finish;
    el.src = url;
  });
}
export async function decode(blob: Blob, asLogo: boolean, signal: AbortSignal): Promise<Prepared> {
  const info = await inspectArt(blob);
  signal.throwIfAborted();
  if (info.motion && asLogo) throw Error('Choose a still logo. You can animate it in Artwork settings.');
  const media = blob.slice(0, blob.size, info.type);
  const timeout = AbortSignal.any([signal, AbortSignal.timeout(9000)]);
  const url = URL.createObjectURL(media);
  const video = info.type === 'video/mp4' ? document.createElement('video') : undefined;
  try {
    let source: HTMLVideoElement | HTMLImageElement, width: number, height: number;
    if (video) {
      video.defaultMuted = true;
      video.muted = true;
      video.volume = 0;
      video.preload = 'auto';
      video.playsInline = true;
      await loaded(video, url, timeout);
      if (!Number.isFinite(video.duration) || video.duration > 30 || video.duration <= 0)
        throw Error('Choose a video loop up to 30 seconds.');
      source = video;
      width = video.videoWidth;
      height = video.videoHeight;
    } else {
      const img = new Image();
      img.src = url;
      await Promise.race([
        img.decode(),
        new Promise<never>((_, reject) =>
          timeout.addEventListener('abort', () => reject(Error('Image decode timed out.')), {
            once: true,
          }),
        ),
      ]);
      source = img;
      width = img.naturalWidth;
      height = img.naturalHeight;
    }
    timeout.throwIfAborted();
    dimensions(width, height, info.motion, info.frames);
    const ctx = canvas(width, height, asLogo ? 1024 : 1440);
    ctx.drawImage(source, 0, 0, ctx.canvas.width, ctx.canvas.height);
    return {
      header: { ...info, width, height },
      source: ctx.canvas,
      moving: info.motion ? media : undefined,
    };
  } finally {
    if (video) {
      video.removeAttribute('src');
      video.load();
    }
    URL.revokeObjectURL(url);
  }
}
export async function prepare(parsed: Prepared, transform?: Transform) {
  const shown = transform ? logo(parsed.source, transform) : parsed.source;
  const poster = await encode(shown, Boolean(transform)),
    thumb = await encode(resize(shown, 192));
  const assets: Assets = { poster, thumb };
  if (transform) assets.original = await encode(parsed.source, true);
  else if (parsed.moving) assets.motion = parsed.moving;
  return { assets, bytes: Object.values(assets).reduce((n, b) => n + b.size, 0), ...sample(shown) };
}
