// SPDX-License-Identifier: AGPL-3.0-only
import { normalize, type Lyrics, type Draft } from './model.ts';

// Independent short texts for silent interaction tests. No recording or external lyric source.
const source: Record<string, string[]> = {
  'sample:current': [
    'We left the windows open',
    'to let the sea come in.',
    'A small boat on the water,',
    'a loose thread on the wind.',
    'Above the sleeping harbor',
    'the afternoon turns gold.',
    'I count the quiet seconds',
    'before the daylight folds.',
  ],
  'sample:pale': ['水面に光る', '小さな青い星', 'ゆっくり流れる', '夜の海へ'],
  'sample:fold': [
    'Here is a map without a name.',
    'We drew the hills in pencil.',
    'The folded corners point north.',
    'Every road leads into paper.',
  ],
  'sample:steps': [
    'Today we’re walking down a quiet street just after sunset.',
    'Listen to the sounds that gather between the houses.',
    'A shop closes for the evening.',
    'An upstairs window catches the last of the light.',
    'In the next chapter we’ll cross the old market square.',
  ],
};
const translated = [
  'Abbiamo lasciato aperte le finestre',
  'per far entrare il mare.',
  'Una piccola barca sull’acqua,',
  'un filo sciolto nel vento.',
];
export function demoLyrics(id: string): Lyrics | null {
  const lines = source[id];
  if (!lines) return null;
  const ja = id === 'sample:pale';
  const cues: Draft[] = lines.map((text, i): Draft => {
    const start = i * 5600 + (i >= 4 ? 7500 : 0),
      end = start + 5100;
    const words = ja ? Array.from(text) : (text.match(/\S+\s*/gu) ?? []);
    const parts = words.map((word, j) => ({
      text: word,
      start: Math.round(start + (j * 5100) / words.length),
      end: Math.round(start + ((j + 1) * 5100) / words.length),
      ruby: word === '光' ? 'ひか' : undefined,
    }));
    return {
      start,
      end,
      parts,
      voice: i === 3 ? 'duet' : 'lead',
      translations: ja
        ? {
            en:
              ['Light on the water', 'A tiny blue star', 'Drifting slowly', 'Toward the night sea'][i] ??
              '',
          }
        : translated[i]
          ? { it: translated[i] }
          : undefined,
      roman: ja && i === 0 ? 'Minamo ni hikaru' : undefined,
      annotation:
        i === 1
          ? {
              text: 'This original text is timed to the silent demo. Select a line to move the clock.',
              credit: 'Aurisail',
            }
          : undefined,
    };
  });
  if (id === 'sample:current')
    cues.push({ start: 11300, end: 15000, voice: 'backing', parts: [{ text: 'Across the bay' }] });
  return normalize(cues, { format: 'demo', lang: ja ? 'ja' : 'en', credit: 'Original silent sample' });
}
