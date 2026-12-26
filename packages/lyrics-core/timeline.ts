// SPDX-License-Identifier: AGPL-3.0-only
import type { Cue, Part, Lyrics } from './model.ts';
import { content, translation } from './model.ts';
import type { LyricLine } from '@applemusic-like-lyrics/core';
export const progress = (time: number, start: number, end: number) =>
  Math.max(0, Math.min(1, (time - start) / Math.max(1, end - start)));
export function timeline(doc: Lyrics) {
  const starts = doc.cues.map((c) => c.start ?? -1);
  const maxEnd: number[] = [];
  let last = -1;
  for (const cue of doc.cues) {
    last = Math.max(last, cue.end ?? -1);
    maxEnd.push(last);
  }
  return (ms: number) => {
    const active: number[] = [];
    if (starts[0] === -1) return { active, index: -1, gap: null };
    let l = 0,
      r = starts.length;
    while (l < r) {
      const m = (l + r) >>> 1;
      if ((starts[m] ?? Infinity) <= ms) l = m + 1;
      else r = m;
    }
    for (let i = l - 1; i >= 0 && (maxEnd[i] ?? -1) > ms; i--)
      if ((doc.cues[i]?.end ?? 0) > ms) active.unshift(i);
    const start = l ? (maxEnd[l - 1] ?? 0) : 0;
    const end = starts[l];
    const gap =
      !active.length && end !== undefined && end - start >= 5000
        ? { start, end, progress: progress(ms, start, end) }
        : null;
    return { active, index: active.at(-1) ?? Math.max(0, l - 1), gap };
  };
}
export function estimateWords(cue: Cue): Part[] {
  if (
    cue.start === undefined ||
    cue.end === undefined ||
    cue.parts.some((p) => p.start !== undefined || p.ruby || p.sound)
  )
    return cue.parts;
  const words =
    content(cue).match(
      /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]\s*|[^\s\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]+\s*/gu,
    ) ?? [];
  const length = cue.end - cue.start;
  if (words.length < 2 || words.length > Math.min(512, length)) return cue.parts;
  const base = cue.start;
  return words.map((text, i) => ({
    text,
    start: base + Math.round((length * i) / words.length),
    end: base + Math.round((length * (i + 1)) / words.length),
    estimated: true,
  }));
}
export function toAMLL(doc: Lyrics, target: string, roman = true): LyricLine[] {
  return doc.cues
    .filter((c) => c.start !== undefined && c.end !== undefined)
    .map((c) => {
      const startTime = c.start ?? 0,
        endTime = c.end ?? 0;
      return {
        startTime,
        endTime,
        isBG: c.voice === 'backing',
        isDuet: c.voice === 'duet',
        translatedLyric: translation(c, target, doc.lang) ?? '',
        romanLyric: roman ? (c.roman ?? '') : '',
        words: c.parts.map((p) => ({
          word: p.text,
          startTime: p.start ?? startTime,
          endTime: p.end ?? endTime,
          romanWord: p.sound,
          ruby: p.ruby
            ? [{ word: p.ruby, startTime: p.start ?? startTime, endTime: p.end ?? endTime }]
            : undefined,
        })),
      };
    });
}
export function seekTo(row: Cue, offset: number, duration: number) {
  return row.start === undefined
    ? null
    : Math.round(Math.min(duration, Math.max(0, row.start - offset)));
}
