// SPDX-License-Identifier: AGPL-3.0-only
import { z } from 'zod';
import { color } from '../settings/index.ts';
export const transformSchema = z.strictObject({
  trim: z.boolean().default(true),
  remove: z.boolean().default(false),
  threshold: z.int().min(0).max(170).default(32),
  recolor: color.optional(),
  size: z.int().min(20).max(100).default(78),
});
export type Transform = z.infer<typeof transformSchema>;
export const rgb = (hex: string) =>
  [1, 3, 5].map((i) => Number.parseInt(hex.slice(i, i + 2), 16)) as [number, number, number];
export const hex = (r: number, g: number, b: number) =>
  `#${[r, g, b]
    .map((n) =>
      Math.max(0, Math.min(255, Math.round(n)))
        .toString(16)
        .padStart(2, '0'),
    )
    .join('')}`;
export function palette(pixels: Uint8ClampedArray) {
  const bins = new Map<number, { r: number; g: number; b: number; score: number; count: number }>();
  let red = 0,
    green = 0,
    blue = 0,
    count = 0;
  // Quantize a small downsample of the decoded poster. Weight midtone
  // color clusters, then derive a tint and a low-luminance backdrop.
  for (let i = 0; i + 3 < pixels.length; i += 4) {
    const r = pixels[i] ?? 0,
      g = pixels[i + 1] ?? 0,
      b = pixels[i + 2] ?? 0;
    if ((pixels[i + 3] ?? 0) < 128) continue;
    red += r;
    green += g;
    blue += b;
    count++;
    const key = ((r >> 5) << 6) | ((g >> 5) << 3) | (b >> 5);
    const v = bins.get(key) ?? { r: 0, g: 0, b: 0, score: 0, count: 0 };
    v.r += r;
    v.g += g;
    v.b += b;
    v.count++;
    const high = Math.max(r, g, b),
      saturation = high - Math.min(r, g, b);
    v.score += (0.08 + saturation / 100) * (0.1 + high / 255);
    bins.set(key, v);
  }
  const best = [...bins.values()].sort((a, b) => b.score - a.score)[0];
  if (!best) return { accent: '#a5f0dc', shade: '#20443f' };
  const lift = (v: number) => 80 + (v / best.count) * 0.68;
  return {
    accent: hex(lift(best.r), lift(best.g), lift(best.b)),
    shade: hex(16 + (red / count) * 0.28, 16 + (green / count) * 0.28, 16 + (blue / count) * 0.28),
  };
}
export function editLogo(buffer: Uint8ClampedArray, width: number, height: number, options: Transform) {
  if (
    !Number.isSafeInteger(width) ||
    !Number.isSafeInteger(height) ||
    width < 1 ||
    height < 1 ||
    width * height > 2048 * 2048 ||
    buffer.length !== width * height * 4
  )
    throw Error('Invalid logo dimensions.');
  const data = buffer.slice();
  const opt = transformSchema.parse(options);
  const tint = opt.recolor ? rgb(opt.recolor) : null;
  if (opt.remove) {
    // A bounded 4-connected flood fill. Preserve enclosed matching colors.
    const seen = new Uint8Array(width * height);
    const queue = new Int32Array(width * height);
    const r = buffer[0] ?? 0,
      g = buffer[1] ?? 0,
      b = buffer[2] ?? 0;
    let tail = 0;
    function add(index: number) {
      if (seen[index]) return;
      seen[index] = 1;
      const i = index * 4;
      const dist =
        ((buffer[i] ?? 0) - r) ** 2 + ((buffer[i + 1] ?? 0) - g) ** 2 + ((buffer[i + 2] ?? 0) - b) ** 2;
      if ((buffer[i + 3] ?? 0) > 8 && dist > opt.threshold ** 2) return;
      data[i + 3] = 0;
      queue[tail++] = index;
    }
    for (let x = 0; x < width; x++) {
      add(x);
      add(width * (height - 1) + x);
    }
    for (let y = 1; y < height - 1; y++) {
      add(y * width);
      add((y + 1) * width - 1);
    }
    for (let head = 0; head < tail; head++) {
      const i = queue[head] ?? 0;
      if (i % width > 0) add(i - 1);
      if (i % width < width - 1) add(i + 1);
      if (i >= width) add(i - width);
      if (i + width < width * height) add(i + width);
    }
  }
  let left = width,
    right = 0,
    top = height,
    bottom = 0;
  for (let i = 0; i < data.length; i += 4) {
    if ((data[i + 3] ?? 0) <= 8) continue;
    const x = (i / 4) % width,
      y = Math.floor(i / 4 / width);
    left = Math.min(left, x);
    right = Math.max(right, x);
    top = Math.min(top, y);
    bottom = Math.max(bottom, y);
    if (tint) {
      data[i] = tint[0];
      data[i + 1] = tint[1];
      data[i + 2] = tint[2];
    }
  }
  if (left === width) throw Error('This change removes the whole logo. Reduce the tolerance.');
  return {
    data,
    crop: opt.trim
      ? { x: left, y: top, width: right - left + 1, height: bottom - top + 1 }
      : { x: 0, y: 0, width, height },
  };
}
