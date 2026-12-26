// SPDX-License-Identifier: AGPL-3.0-only
import { z } from 'zod';
export const maxBytes = 1024 * 1024;
export const maxMs = 7 * 86400_000;
export const stamp = z.int().min(0).max(maxMs);
const text = z
  .string()
  .max(4096)
  .refine((v) => !v.replace(/[\n\r\t]/g, '').match(/\p{Cc}/u), 'Text contains control characters');
export const language = z.string().regex(/^[A-Za-z]{2,8}(-[A-Za-z0-9]{1,8}){0,4}$/);
const unitSchema = z.strictObject({
  text,
  start: stamp.optional(),
  end: stamp.optional(),
  ruby: text.optional(),
  sound: text.optional(),
  estimated: z.boolean().optional(),
});
const cueSchema = z.strictObject({
  start: stamp.optional(),
  end: stamp.optional(),
  parts: z.array(unitSchema).min(1).max(1024),
  voice: z.enum(['lead', 'duet', 'backing']).default('lead'),
  speaker: z.string().max(64).optional(),
  translations: z.record(language, text).optional(),
  phonetic: text.optional(),
  roman: text.optional(),
  annotation: z
    .strictObject({
      text,
      credit: z.string().min(1).max(160),
      link: z
        .string()
        .max(512)
        .regex(/^https:\/\/genius\.com\/[a-zA-Z0-9._~/%#?=-]+$/)
        .optional(),
    })
    .optional(),
  inferredEnd: z.boolean().optional(),
});
export const documentSchema = z
  .strictObject({
    schema: z.literal(1),
    lang: language.optional(),
    title: text.optional(),
    credit: text.optional(),
    format: z.enum(['lrc', 'ttml', 'plain', 'json', 'vtt', 'srt', 'demo']),
    cues: z.array(cueSchema).min(1).max(2000),
  })
  .superRefine((doc, ctx) => {
    let total = 0,
      previous = -1;
    const timed = doc.cues[0]?.start !== undefined;
    for (const cue of doc.cues) {
      if (
        timed !== (cue.start !== undefined) ||
        timed !== (cue.end !== undefined) ||
        !content(cue).trim() ||
        content(cue).length > 4096
      ) {
        ctx.addIssue({ code: 'custom', message: 'Missing text or mixed timing' });
        return;
      }
      if (cue.start !== undefined && cue.end !== undefined) {
        if (cue.end <= cue.start || cue.start < previous) {
          ctx.addIssue({ code: 'custom', message: 'Invalid line timing' });
          return;
        }
        previous = cue.start;
      }
      let at = cue.start ?? 0;
      for (const part of cue.parts) {
        if (
          (part.start === undefined) !== (part.end === undefined) ||
          (part.start !== undefined &&
            (!timed ||
              part.start < at ||
              part.end === undefined ||
              part.start >= part.end ||
              part.end > (cue.end ?? 0)))
        ) {
          ctx.addIssue({ code: 'custom', message: 'Invalid segment timing' });
          return;
        }
        at = part.start ?? at;
        total++;
      }
    }
    if (total > 30_000) ctx.addIssue({ code: 'custom', message: 'Too many segments' });
  });
export type Lyrics = z.infer<typeof documentSchema>;
export type Cue = z.infer<typeof cueSchema>;
export type Part = z.infer<typeof unitSchema>;
export type Draft = Omit<Cue, 'voice'> & { voice?: Cue['voice'] };
export function content(cue: Pick<Cue, 'parts'>) {
  return cue.parts.map((p) => p.text).join('');
}
export function checkInput(raw: string) {
  if (!raw.trim()) throw Error('Choose a nonempty text file.');
  if (raw.length > maxBytes || new TextEncoder().encode(raw).byteLength > maxBytes)
    throw Error('Timed text must fit within 1 MiB.');
  return raw
    .replace(/^\ufeff/, '')
    .replace(/\r\n?/g, '\n')
    .trim();
}
export function normalize(raw: Draft[], info: Omit<Lyrics, 'schema' | 'cues'>): Lyrics {
  if (raw.length > 2000) throw Error('Choose up to 2,000 lines.');
  const lines = raw
    .filter((c) => c.start !== undefined || content(c).trim())
    .sort((a, b) => (a.start ?? -1) - (b.start ?? -1));
  const timed = lines.some((c) => c.start !== undefined);
  const cues: Draft[] = [];
  let next: number | undefined;
  let lastStart: number | undefined;
  for (let i = lines.length - 1; i >= 0; i--) {
    const row = lines[i];
    if (!row) continue;
    if (row.start !== lastStart) {
      next = lastStart;
      lastStart = row.start;
    }
    if (!content(row).trim()) continue;
    if (timed && row.start === undefined) throw Error('Add timestamps to every line or use plain text.');
    if (row.start === undefined) {
      cues.push(row);
      continue;
    }
    const known = row.parts.at(-1)?.end;
    const earliest = Math.max(row.start, ...row.parts.map((p) => p.start ?? 0));
    const end = row.end ?? known ?? (next != null && next > earliest ? next : earliest + 5000);
    const parts = row.parts.map((p, j) => {
      if (p.start === undefined || p.end !== undefined) return p;
      const after = row.parts[j + 1]?.start;
      return { ...p, end: after ?? end };
    });
    cues.push({
      ...row,
      parts,
      end,
      inferredEnd: row.inferredEnd ?? (row.end === undefined && known === undefined),
    });
  }
  return checked({ ...info, schema: 1, cues: cues.reverse() });
}
export function checked(value: unknown) {
  const r = documentSchema.safeParse(value);
  if (!r.success) throw Error('Invalid timed text. Check line lengths, language and timestamp order.');
  return r.data;
}
export function quality(doc: Lyrics) {
  return doc.cues.some((c) => c.parts.some((p) => p.start !== undefined && !p.estimated))
    ? 2
    : doc.cues[0]?.start === undefined
      ? 0
      : 1;
}
export function direction(text: string) {
  for (const char of text)
    if (/\p{L}/u.test(char))
      return /[\u0590-\u08ff\ufb1d-\ufdff\ufe70-\ufeff]/u.test(char) ? 'rtl' : 'ltr';
  return 'auto';
}
export function translation(cue: Cue, lang: string, source?: string) {
  const simple = (v: string) => v.trim().toLowerCase().split('-')[0];
  if (source && simple(lang) === simple(source)) return;
  const values = cue.translations ?? {};
  return (
    values[lang] ??
    Object.entries(values).find(([tag]) => simple(tag) === simple(lang))?.[1] ??
    values.und
  );
}
