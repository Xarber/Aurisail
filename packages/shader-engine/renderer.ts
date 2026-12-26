// SPDX-License-Identifier: AGPL-3.0-only
import { SourceError } from './manifest.ts';

export const edge = 128;
export const textureBytes = 4 * edge * edge;
export type Pixels = Uint8Array<ArrayBuffer>;
export type Uniforms = Float32Array<ArrayBuffer>;
export type Backend = 'auto' | 'webgpu' | 'webgl2';
export interface Renderer {
  canvas: HTMLCanvasElement;
  name: Exclude<Backend, 'auto'>;
  // Successful compilation returns a staged program. No failed edit can replace the active program.
  compile: (source: string) => Promise<{ activate: () => void; discard: () => void }>;
  texture: (rgba: Pixels) => void;
  draw: (data: Uniforms) => void;
  gpuTime: () => number | undefined;
  dispose: () => void;
}
export function lineError(line: number, offset: number, message: string) {
  const detail = message.replace(/\s+/g, ' ').slice(0, 200);
  if (line > offset) return new SourceError(line - offset, detail);
  return Error(detail || 'The graphics driver could not compile this effect.');
}
export function flatTexture(color: readonly number[]): Pixels {
  const pixels = new Uint8Array(textureBytes);
  for (let i = 0; i < textureBytes; i += 4) {
    pixels[i] = color[0] ?? 0;
    pixels[i + 1] = color[1] ?? 0;
    pixels[i + 2] = color[2] ?? 0;
    pixels[i + 3] = 255;
  }
  return pixels;
}
export async function makeTexture(url: string, doc = document) {
  const canvas = doc.createElement('canvas');
  canvas.height = canvas.width = edge;
  const ctx = canvas.getContext('2d', { alpha: false });
  if (!ctx) throw Error('Missing poster context.');
  const img = doc.createElement('img');
  img.referrerPolicy = 'no-referrer';
  img.src = url;
  await img.decode();
  const size = Math.min(img.naturalWidth, img.naturalHeight);
  ctx.drawImage(
    img,
    (img.naturalWidth - size) / 2,
    (img.naturalHeight - size) / 2,
    size,
    size,
    0,
    0,
    edge,
    edge,
  );
  return new Uint8Array(ctx.getImageData(0, 0, edge, edge).data);
}
