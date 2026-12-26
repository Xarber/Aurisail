// SPDX-License-Identifier: AGPL-3.0-only
import { expect, test } from 'vitest';
import {
  readChapters,
  validateChapters,
  addChapter,
  chapterIndex,
  exportChapters,
} from '../packages/player-core/chapters.ts';
const podcast = (...chapters: unknown[]) => JSON.stringify({ version: '1.2.0', chapters });
test('table of contents strips external metadata, respects hidden entries and round trips milliseconds', () => {
  const rows = readChapters(
    podcast(
      { startTime: 0, toc: false },
      { startTime: 0.5, img: 'https://example.invalid/art', url: 'https://example.invalid/link' },
      { startTime: 2.8773, title: 'Next' },
    ),
    31000,
  );
  expect(rows).toEqual([
    { ms: 500, title: 'Chapter 1' },
    { ms: 2877, title: 'Next' },
  ]);
  expect(readChapters(exportChapters(rows), 31000)).toEqual(rows);
  expect(chapterIndex(rows, 499)).toBe(-1);
  expect(chapterIndex(rows, 2877)).toBe(1);
  expect(addChapter(rows, { ms: 1000, title: 'New marker' }, 31000)[1]?.title).toBe('New marker');
});
test('WebVTT titles, intervals and malformed inputs', () => {
  const vtt = 'WEBVTT\n\n1\n00:00.000 --> 00:01.000\nA\nB\n\n00:01.000 --> 00:03.125\nSecond';
  expect(readChapters(vtt, 4000)[0]).toEqual({ ms: 0, title: 'A B' });
  expect(() => readChapters(vtt.replace('00:01.000', '00:01.500'), 4000)).toThrow(/non-overlapping/);
  for (const text of [
    '{}',
    podcast({ startTime: -1 }),
    podcast({ startTime: 0, toc: false }),
    podcast({ startTime: 4 }),
    podcast({ startTime: 0 }, { startTime: 0 }),
    podcast({ startTime: 2 }, { startTime: 1 }),
  ])
    expect(() => readChapters(text, 4000)).toThrow();
  expect(() => validateChapters([], NaN)).toThrow();
  expect(() => addChapter([], { ms: 0, title: ' ' }, 5000)).toThrow();
});
