// @vitest-environment jsdom
// SPDX-License-Identifier: AGPL-3.0-only
import { it, expect, describe } from 'vitest';
import { readFileSync } from 'node:fs';
import { parseLyrics, fileFormat } from '../packages/lyrics-core/parse.ts';
import { parseTime } from '../packages/lyrics-core/timestamps.ts';
import {
  quality,
  content,
  checked,
  normalize,
  direction,
  translation,
} from '../packages/lyrics-core/model.ts';
import { timeline, estimateWords, toAMLL, seekTo, progress } from '../packages/lyrics-core/timeline.ts';
import { demoLyrics } from '../packages/lyrics-core/demo.ts';
import { collection } from '../packages/player-core/fixtures.ts';
function required<T>(v: T | undefined) {
  if (v === undefined) throw Error();
  return v;
}
const imported = (path: string) => parseLyrics(readFileSync(`tests/fixtures/${path}`, 'utf8'));
describe('local text interchange', () => {
  it('decodes supported time forms and rejects overflow', () => {
    expect(
      ['00:02', '1:02.2', '2:00:00,212', '0.5h', '1.5m', '0.54s', '12ms', '00:01:02.0123'].map(
        parseTime,
      ),
    ).toEqual([2000, 62200, 7200212, 1800000, 90000, 540, 12, 62012]);
    for (const s of ['1', '100:77', '9:100:22', '00:00:03:12', '-1s', '900h'])
      expect(() => parseTime(s)).toThrow();
  });
  it('sorts, shifts and expands repeated LRC, with syllables and breaks', () => {
    const doc = imported('path.lrc');
    expect(doc.lang).toBe('en');
    expect(quality(doc)).toBe(2);
    expect(doc.cues.map((c) => [c.start, c.end, c.voice])).toEqual([
      [0, 1950, 'lead'],
      [4100, 6030, 'duet'],
      [6030, 7850, 'backing'],
      [14100, 17850, 'duet'],
      [17850, 22850, 'lead'],
    ]);
    expect(doc.cues[0]?.parts.map((p) => p.text)).toEqual(['A ', 'path ', 'un', 'folds']);
    expect(doc.cues[2]?.parts.at(-1)?.end).toBe(7850);
    expect(quality(parseLyrics('[00:00]Only a line'))).toBe(1);
    expect(parseLyrics('[00:01][00:04]a <00:02>b<00:02.5>').cues[1]?.parts[1]?.start).toBe(5000);
    expect(parseLyrics('[00:01]a\n[00:01]b').cues).toHaveLength(2);
    const frame = timeline(doc);
    expect(frame(8000).gap?.start).toBe(7850);
    expect(frame(7850).active).toEqual([]);
    expect(frame(14101).active).toEqual([3]);
    expect(frame(25000).gap).toBeNull();
    expect(seekTo(required(doc.cues[0]), 500, 300)).toBe(0);
    expect(seekTo(required(doc.cues[3]), -80, 12000)).toBe(12000);
  });
  it('handles TTML translation, speaker, inline and head text, overlapping backing, ruby and CJK', () => {
    const doc = imported('dunes.ttml');
    expect(doc.cues).toHaveLength(4);
    const [a, b, c, d] = doc.cues;
    if (!a || !b || !c || !d) throw Error();
    expect(a).toMatchObject({
      start: 1000,
      end: 5000,
      voice: 'lead',
      phonetic: 'so-ra o mi-ru',
      roman: 'Sora o miru',
    });
    expect(content(a)).toBe('空を見る');
    expect(a.parts[0]?.ruby).toBe('そら');
    expect(a.parts[1]?.end).toBe(3200);
    expect(a.parts[2]?.sound).toBe('mi-ru');
    expect(b).toMatchObject({ start: 2300, end: 5300, voice: 'duet', roman: 'Suna no ashiato' });
    expect(c).toMatchObject({ voice: 'backing', start: 3000, end: 4000 });
    expect(content(d)).toBe('海\n風');
    expect(translation(b, 'it-IT')).toBe('Passi sulla sabbia');
    expect(translation(a, 'en', 'en-US')).toBeUndefined();
    expect(translation(a, 'en', 'ja')).toBe('Look at the sky');
    expect(translation(b, 'fr')).toBeUndefined();
    expect(timeline(doc)(3500).active).toEqual([0, 1, 2]);
    expect(timeline(doc)(9500).gap?.end).toBe(15000);
    const converted = toAMLL(doc, 'en');
    expect(converted[0]?.words[0]?.ruby?.[0]?.word).toBe('そら');
    expect(converted[2]?.isBG).toBe(true);
    expect(converted[1]?.isDuet).toBe(true);
    expect(toAMLL(doc, 'it', false)[1]?.romanLyric).toBe('');
    expect(checked(JSON.parse(JSON.stringify(doc)))).toEqual(doc);
    expect(parseLyrics(JSON.stringify(doc))).toEqual(doc);
  });
  it('handles captions and static text without claiming timing', () => {
    const doc = parseLyrics('\uFEFFمرحبا بكم\r\n\r\n川の上');
    expect(doc.cues).toHaveLength(2);
    expect(quality(doc)).toBe(0);
    expect(timeline(doc)(2000).index).toBe(-1);
    expect(seekTo(required(doc.cues[0]), 50, 5000)).toBeNull();
    expect(toAMLL(doc, 'en')).toEqual([]);
    expect(direction(' 22 مرحبا')).toBe('rtl');
    expect(direction('川の上')).toBe('ltr');
    expect(direction('123')).toBe('auto');
    const srt = parseLyrics('1\n00:00:01,036 --> 00:00:06,099\nHello\nthere');
    expect(srt.cues[0]?.end).toBe(6099);
    const vtt = parseLyrics(
      'WEBVTT\n\nNOTE invisible\n\n00:01.020 --> 00:06.010 align:end\n<i>Still</i>',
    );
    expect(vtt.cues[0]?.parts[0]?.text).toBe('Still');
    expect(
      ['a.TXT', 'b.xml', 'c.ttml', 'd.lrc', 'e.srt', 'f.vtt', 'g.json', 'h.bin'].map(fileFormat),
    ).toEqual(['plain', 'ttml', 'ttml', 'lrc', 'srt', 'vtt', 'json', undefined]);
    expect(
      parseLyrics('<tt><body><p><span>one <span>two</span></span></p></body></tt>').cues[0]?.start,
    ).toBeUndefined();
  });
  it('estimates only by explicit request and preserves imported timing', () => {
    const cue = required(parseLyrics('[00:01]A wave 水面').cues[0]);
    const parts = estimateWords(cue);
    expect(parts).toHaveLength(4);
    expect(parts.every((p) => p.estimated)).toBe(true);
    expect(parts.at(-1)?.end).toBe(cue.end);
    const timed = required(imported('path.lrc').cues[0]);
    expect(estimateWords(timed)).toBe(timed.parts);
    expect(estimateWords(required(parseLyrics('X').cues[0]))).toEqual([{ text: 'X' }]);
    expect(estimateWords(required(parseLyrics('[00:00.0]Wave').cues[0]))).toEqual([{ text: 'Wave' }]);
    expect(progress(600, 100, 1100)).toBe(0.5);
    expect(progress(-1, 0, 1)).toBe(0);
    expect(progress(8, 0, 1)).toBe(1);
  });
  it('validates original demo texts independently from real media', () => {
    for (const track of collection) expect(demoLyrics(track.id)?.format).toBe('demo');
    expect(demoLyrics('file:private')).toBeNull();
  });
  it('rejects invalid files, ambiguous timing and embedded resources', () => {
    for (const raw of [
      '',
      ' '.repeat(5),
      '水'.repeat(360000),
      '{broken}',
      '[00:03]timed\nnot timed',
      '[00:01]bad<00:00>times',
      `${'[00:00]'.repeat(65)}no`,
      '[01:88]??',
      '<tt/>',
      '<tt><body></tt>',
      '<html/>',
      '<!DOCTYPE x><tt><body/></tt>',
      '<tt><body><image src="x"/></body></tt>',
      `<tt><body>${'<span>'.repeat(40)}${'</span>'.repeat(40)}</body></tt>`,
      'WEBVTT\n\nbroken',
      '1 --> 2',
      '<tt><body><p begin="2s" end="1s">bad</p></body></tt>',
      'word\n'.repeat(2001),
    ])
      expect(() => parseLyrics(raw)).toThrow();
    expect(() => parseLyrics('one', 'demo')).toThrow();
    expect(() =>
      checked({ schema: 1, format: 'plain', cues: [{ parts: [{ text: 'data', start: 12 }] }] }),
    ).toThrow();
    expect(() =>
      normalize([{ parts: [{ text: 'untimed' }] }, { start: 12, parts: [{ text: 'timed' }] }], {
        format: 'plain',
      }),
    ).toThrow();
  });
});
