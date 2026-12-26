// SPDX-License-Identifier: AGPL-3.0-only
import { z } from 'zod';
import { parseLyrics } from '../lyrics-core/parse.ts';
import { language, maxBytes, content, checked } from '../lyrics-core/model.ts';
import { Retryable, cached, put, isExample, type Provider, type Entry, type Vault } from './catalog.ts';
export function endpoint(value: string) {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw Error('Choose a complete HTTPS provider address.');
  }
  const loopback = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
  if (
    url.href.length > 500 ||
    url.username ||
    url.password ||
    url.search ||
    url.hash ||
    !(url.protocol === 'https:' || (loopback && url.protocol === 'http:'))
  )
    throw Error('Use HTTPS without credentials, query parameters or fragments.');
  return url.href;
}
export async function bounded(response: Response, limit = maxBytes) {
  if (!response.body || Number(response.headers.get('content-length')) > limit)
    throw Error('Unsupported response size.');
  const reader = response.body.getReader();
  const decoder = new TextDecoder('utf-8', { fatal: true });
  let size = 0,
    value = '';
  try {
    for (;;) {
      const part = await reader.read();
      if (part.done) break;
      size += part.value.byteLength;
      if (size > limit) throw Error('Document too large.');
      value += decoder.decode(part.value, { stream: true });
    }
    return value + decoder.decode();
  } finally {
    await reader.cancel().catch(() => {});
  }
}
async function request(url: string, payload: unknown, signal: AbortSignal, fetcher: typeof fetch) {
  const deadline = AbortSignal.timeout(6000);
  const joined = AbortSignal.any([signal, deadline]);
  const response = await fetcher(endpoint(url), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    cache: 'no-store',
    redirect: 'error',
    referrerPolicy: 'no-referrer',
    credentials: 'omit',
    signal: joined,
    body: JSON.stringify(payload),
  });
  if ([502, 503, 504].includes(response.status)) throw new Retryable();
  if (response.status === 404 || response.status === 204) return null;
  if (!response.ok || response.headers.get('content-type')?.split(';')[0]?.trim() !== 'application/json')
    throw Error('The provider did not return valid timed text.');
  const raw = await bounded(response);
  joined.throwIfAborted();
  return JSON.parse(raw);
}
const resultSchema = z.strictObject({
  document: z.string().min(1).max(maxBytes),
  format: z.enum(['ttml', 'plain', 'json', 'lrc', 'vtt', 'srt']),
  license: z.string().trim().min(1).max(512),
  credit: z.string().trim().min(1).max(240),
  offlineSeconds: z
    .int()
    .nonnegative()
    .max(30 * 86400)
    .default(0),
  allowShare: z.boolean().default(false),
  allowTranslate: z.boolean().default(false),
});
export type Access = { url: string; cache: boolean };
export function authorized(
  id: 'licensed' | 'secondary',
  access: Access,
  vault: Vault,
  fetcher: typeof fetch = fetch,
): Provider {
  const origin = endpoint(access.url);
  return {
    id,
    async fetch(track, signal) {
      if (isExample(track)) return null;
      if (access.cache) {
        const local = await cached(vault, track, id, origin).catch(() => null);
        if (local) return local;
      }
      const { title, artist, album, duration, kind } = track;
      const answer = await request(
        origin,
        { version: 1, method: 'lookup', title, artist, album, duration, kind },
        signal,
        fetcher,
      );
      if (!answer) return null;
      const data = resultSchema.parse(answer);
      const doc = parseLyrics(data.document, data.format);
      const added = Date.now();
      const row: Entry = {
        source: id,
        text: { ...doc, credit: data.credit },
        origin,
        added,
        license: data.license,
        allowShare: data.allowShare,
        allowTranslate: data.allowTranslate,
      };
      if (data.offlineSeconds > 0 && access.cache) {
        row.expires = added + 1000 * data.offlineSeconds;
        signal.throwIfAborted();
        await put(vault, track, row).catch(() => {}); // A full cache must not prevent live reading.
      }
      return row;
    },
  };
}
export async function translateLines(
  entry: Entry,
  target: string,
  url: string,
  signal: AbortSignal,
  fetcher: typeof fetch = fetch,
) {
  if (entry.text.format === 'demo' || !entry.allowTranslate)
    throw Error('Translation is unavailable for this source.');
  const tag = language.parse(target);
  const lines = entry.text.cues.map(content);
  const body = { version: 1, method: 'translate', language: tag, lines };
  if (new TextEncoder().encode(JSON.stringify(body)).length > maxBytes)
    throw Error('Too much text to translate.');
  const result = z
    .strictObject({
      lines: z.array(z.string().max(4096)).length(lines.length),
      credit: z.string().trim().min(1).max(240),
    })
    .parse(await request(url, body, signal, fetcher));
  return {
    ...entry,
    allowShare: false,
    allowTranslate: false,
    expires: undefined,
    text: checked({
      ...entry.text,
      credit: [entry.text.credit, result.credit].filter(Boolean).join(' · '),
      cues: entry.text.cues.map((cue, i) => ({
        ...cue,
        translations: { ...cue.translations, [tag]: result.lines[i] },
      })),
    }),
  };
}
