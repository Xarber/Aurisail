// SPDX-License-Identifier: AGPL-3.0-only
import {
  checkInput,
  checked,
  language,
  normalize,
  type Part,
  type Draft,
  type Lyrics,
} from './model.ts';
import { parseTime } from './timestamps.ts';
import { ttml } from './ttml.ts';
function words(raw: string, at: number, shift: number) {
  const parts: Part[] = [];
  let index = 0,
    begin = at;
  for (const m of raw.matchAll(/<((?:\d{1,3}:)?\d{1,5}:\d{1,2}(?:[.,]\d{1,6})?)>/g)) {
    const end = Math.max(0, parseTime(String(m[1])) + shift);
    const chunk = raw.slice(index, m.index);
    if (chunk) parts.push({ text: chunk, start: begin, end });
    begin = end;
    index = m.index + m[0].length;
  }
  if (!index) return [{ text: raw }];
  if (index < raw.length) parts.push({ text: raw.slice(index), start: begin });
  return parts;
}
export function lrc(raw: string) {
  const rows: Draft[] = [];
  let lang: string | undefined;
  const offset = Number(raw.match(/^\s*\[offset:\s*([+-]?\d{1,8})\]/im)?.[1] ?? 0);
  for (const line of raw.split('\n')) {
    const text = line.trim();
    const tag = /^\[([a-z]+):([^\]]*)\]$/i.exec(text);
    if (tag) {
      if (tag[1]?.toLowerCase() === 'la') lang = language.safeParse(tag[2]?.trim()).data;
      continue;
    }
    if (!text) continue;
    const matches = [...text.matchAll(/\[((?:\d{1,3}:)?\d{1,5}:\d{1,2}(?:[.,]\d{1,6})?)\]/g)];
    if (!matches.length || matches[0]?.index !== 0)
      throw Error('Missing line timestamp. Use a .txt file for plain text.');
    if (matches.length > 64) throw Error('Too many repeats on one line.');
    let index = 0;
    const moments: number[] = [];
    for (const m of matches) {
      if (m.index !== index) break;
      moments.push(parseTime(String(m[1])));
      index += m[0].length;
    }
    const lyric = text.slice(index).trim();
    const role = /^(F|M|D|V1|V2|BG):\s*/i.exec(lyric);
    const speaker = role?.[1]?.toUpperCase();
    for (const moment of moments) {
      const start = Math.max(0, moment - offset);
      const body = lyric.slice(role?.[0].length ?? 0);
      if (rows.length >= 2000 || body.length > 20000) throw Error('Too many lines or segments.');
      rows.push({
        start,
        voice: speaker === 'V2' || speaker === 'F' ? 'duet' : speaker === 'BG' ? 'backing' : 'lead',
        speaker,
        parts: words(body, start, moment - (moments[0] ?? 0) - offset),
      });
    }
  }
  return normalize(rows, { format: 'lrc', lang });
}
function captions(raw: string, format: 'vtt' | 'srt') {
  const drafts: Draft[] = [];
  for (const block of raw.split(/\n\s*\n/)) {
    const lines = block.split('\n');
    if (/^(NOTE|WEBVTT|STYLE|REGION)\b/.test(lines[0] ?? '')) continue;
    const i = lines.findIndex((x) => x.includes('-->'));
    if (i < 0) throw Error('Missing caption interval.');
    const [a, b] = String(lines[i]).split(/\s+-->\s+/);
    if (!a || !b) throw Error('Invalid caption interval.');
    const text = lines
      .slice(i + 1)
      .join('\n')
      .replace(/<\/?(?:c(?:\.[^>]*)?|v(?: [^>]*)?|b|u|i|lang(?: [^>]*)?)>/g, '');
    drafts.push({ start: parseTime(a), end: parseTime(b.split(/\s+/)[0] ?? ''), parts: [{ text }] });
  }
  return normalize(drafts, { format });
}
export function parseLyrics(raw: string, format?: Lyrics['format']): Lyrics {
  const text = checkInput(raw);
  const kind =
    format ??
    (text.startsWith('<')
      ? 'ttml'
      : text.startsWith('{')
        ? 'json'
        : text.startsWith('WEBVTT')
          ? 'vtt'
          : /-->\s*\d/.test(text)
            ? 'srt'
            : /^\s*\[\d+:/m.test(text)
              ? 'lrc'
              : 'plain');
  switch (kind) {
    case 'json':
      try {
        return checked(JSON.parse(text));
      } catch {
        throw Error('Choose a valid version 1 timed-text JSON file.');
      }
    case 'ttml':
      return ttml(text);
    case 'vtt':
    case 'srt':
      return captions(text, kind);
    case 'lrc':
      return lrc(text);
    case 'plain':
      return normalize(
        text.split('\n').map((line) => ({ parts: [{ text: line.trim() }] })),
        { format: 'plain' },
      );
    default:
      throw Error('Unsupported text format.');
  }
}
export function fileFormat(filename: string): Lyrics['format'] | undefined {
  const name = filename.split('.').at(-1)?.toLowerCase();
  if (name === 'txt') return 'plain';
  if (name === 'xml') return 'ttml';
  if (name === 'lrc' || name === 'ttml' || name === 'vtt' || name === 'srt' || name === 'json')
    return name;
}
