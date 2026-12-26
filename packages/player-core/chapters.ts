// SPDX-License-Identifier: AGPL-3.0-only
import { z } from 'zod';
import { content, checkInput } from '../lyrics-core/model.ts';
import { parseLyrics } from '../lyrics-core/parse.ts';

const title = z
  .string()
  .trim()
  .min(1)
  .max(240)
  .regex(/^[^\p{Cc}]+$/u);
const chapter = z.strictObject({ ms: z.int().nonnegative(), title });
export type Chapter = z.infer<typeof chapter>;
export const chaptersSchema = z
  .array(chapter)
  .max(512)
  .refine((rows) => rows.every((r, i) => i === 0 || r.ms > (rows[i - 1]?.ms ?? 0)));
const pod = z.object({
  version: z.string().regex(/^1(?:\.\d{1,3}){0,2}$/),
  chapters: z
    .array(
      z.object({
        startTime: z.number().nonnegative(),
        title: title.optional(),
        toc: z.boolean().default(true),
      }),
    )
    .min(1)
    .max(512),
});
export function validateChapters(data: unknown, duration: number) {
  const result = chaptersSchema.safeParse(data);
  if (
    !Number.isFinite(duration) ||
    duration <= 0 ||
    !result.success ||
    result.data.some((c) => c.ms >= duration)
  )
    throw Error('Use up to 512 named chapters in increasing order within this episode.');
  return result.data;
}
export function readChapters(raw: string, duration: number) {
  const body = checkInput(raw);
  let rows: Chapter[];
  if (body.startsWith('WEBVTT')) {
    const cues = parseLyrics(body, 'vtt').cues;
    rows = cues.map((cue, i) => {
      const ms = cue.start ?? -1,
        prev = cues[i - 1];
      if ((prev?.end ?? 0) > ms) throw Error('Use non-overlapping VTT chapters.');
      return { ms, title: content(cue).replace(/\s+/g, ' ').trim() };
    });
  } else {
    try {
      const data = pod.parse(JSON.parse(body));
      // Ignore image, link, transcript and vendor fields. Honor hidden chapters.
      rows = data.chapters
        .filter((c) => c.toc)
        .map((c, i) => ({
          title: c.title ?? `Chapter ${String(i + 1)}`,
          ms: Math.round(c.startTime * 1000),
        }));
    } catch {
      throw Error('Choose a Podcasting 2.0 version 1 chapters JSON or a WebVTT file.');
    }
  }
  if (!rows.length) throw Error('There are no visible chapters in this file.');
  return validateChapters(rows, duration);
}
export function exportChapters(rows: readonly Chapter[]) {
  return JSON.stringify(
    { version: '1.2.0', chapters: rows.map((c) => ({ startTime: c.ms / 1000, title: c.title })) },
    null,
    2,
  );
}
export function addChapter(rows: readonly Chapter[], value: Chapter, duration: number) {
  return validateChapters(
    [...rows, value].sort((a, b) => a.ms - b.ms),
    duration,
  );
}
export function chapterIndex(rows: readonly Chapter[], position: number) {
  return rows.findLastIndex((c) => c.ms <= position);
}
export const sampleChapters: Chapter[] = [
  { ms: 0, title: 'The last of the light' },
  { ms: 29900, title: 'Crossing the old square' },
  { ms: 438000, title: 'At the tram stop' },
  { ms: 924000, title: 'Along the river' },
  { ms: 1450000, title: 'The slow walk home' },
];
