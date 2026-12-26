// SPDX-License-Identifier: AGPL-3.0-only
import { normalize, type Draft, type Part, language, content } from './model.ts';
import { parseTime } from './timestamps.ts';

// Parse a detached XML tree. Never insert provider nodes, styles, or URLs in the document.
function attr(el: Element, key: string) {
  return Array.from(el.attributes).find((a) => a.localName === key)?.value;
}
function tag(el: Element) {
  return attr(el, 'role') ?? '';
}
const children = (el: Element, key: string) => Array.from(el.getElementsByTagNameNS('*', key));
const timing = (el: Element, key: string) => {
  const v = attr(el, key);
  return v === undefined ? undefined : parseTime(v);
};
const endAt = (el: Element, start?: number) => {
  const end = timing(el, 'end');
  if (end !== undefined) return end;
  const dur = timing(el, 'dur');
  if (dur !== undefined && start !== undefined) return start + dur;
};
function translated(row: Draft, lang: string | undefined, value: string) {
  const key = language.safeParse(lang).data ?? 'und';
  row.translations = { ...row.translations, [key]: value.trim() };
}
function treeGuard(doc: Document) {
  let nodes = 0;
  const pending: [Element, number][] = [[doc.documentElement, 0]];
  while (pending.length) {
    const pair = pending.pop();
    if (!pair) break;
    const [el, depth] = pair;
    if (++nodes > 34000 || depth > 32 || el.attributes.length > 64)
      throw Error('TTML structure is too complex.');
    if (
      ['script', 'image', 'audio', 'video', 'iframe', 'object', 'styleSheet'].includes(el.localName) ||
      Array.from(el.attributes).some((a) => ['src', 'href'].includes(a.localName))
    )
      throw Error('Timed text must not contain embedded resources.');
    for (const child of el.children) pending.push([child, depth + 1]);
  }
}
export function ttml(xml: string) {
  if (/<!\s*(?:DOCTYPE|ENTITY)|<\?xml-stylesheet/i.test(xml))
    throw Error('External definitions are not supported.');
  const doc = new DOMParser().parseFromString(xml, 'application/xml');
  const root = doc.documentElement;
  if (root.localName !== 'tt' || doc.getElementsByTagNameNS('*', 'parsererror').length)
    throw Error('Invalid TTML document.');
  treeGuard(doc);
  const body = children(root, 'body')[0];
  if (!body) throw Error('Missing TTML body.');
  const lang = language.safeParse(attr(root, 'lang') ?? attr(body, 'lang')).data;
  const rows: Draft[] = [];
  const keyed = new Map<string, Draft>();
  const lines = children(body, 'p');
  if (lines.length > 2000) throw Error('Too many paragraphs.');
  const agents = [...new Set(lines.map((el) => attr(el, 'agent')).filter(Boolean))];
  function line(el: Element, parent?: Draft) {
    const speaker = attr(el, 'agent') ?? parent?.speaker;
    const start = timing(el, 'begin');
    const row: Draft = {
      start,
      end: endAt(el, start),
      parts: [],
      speaker,
      voice:
        parent || tag(el) === 'x-bg'
          ? 'backing'
          : speaker === 'v2' || agents.indexOf(speaker) > 0
            ? 'duet'
            : 'lead',
    };
    const bg: Element[] = [];
    const parseChildren = (element: Element) => {
      for (const node of element.childNodes) {
        if (node.nodeType === 3 || node.nodeType === 4) {
          const text = (node.nodeValue ?? '').replace(/[ \r\n\t]+/g, ' ');
          const prev = row.parts.at(-1);
          if (!text.trim()) {
            if (prev && !prev.text.endsWith(' ')) prev.text += ' ';
            continue;
          }
          row.parts.push({ text });
          continue;
        }
        if (node.nodeType !== 1) continue;
        const child = node as Element;
        if (child.localName === 'br') {
          row.parts.push({ text: '\n' });
          continue;
        }
        const role = tag(child);
        if (role === 'x-bg') {
          bg.push(child);
          continue;
        }
        const value = (child.textContent ?? '').replace(/[ \r\n\t]+/g, ' ');
        if (role === 'x-translation') {
          translated(row, attr(child, 'lang'), value);
          continue;
        }
        if (['x-roman', 'x-transliteration'].includes(role)) {
          row.roman = value.trim();
          continue;
        }
        if (role === 'x-pronunciation') {
          row.phonetic = value.trim();
          continue;
        }
        const begin = timing(child, 'begin');
        const ruby = attr(child, 'ruby');
        if (ruby === 'container') {
          const inner = Array.from(child.children);
          const base = inner.find((n) => attr(n, 'ruby') === 'base');
          const reading = inner.find((n) => attr(n, 'ruby') === 'text');
          if (base && reading)
            row.parts.push({
              text: base.textContent ?? '',
              ruby: reading.textContent ?? '',
              start: begin,
              end: endAt(child, begin),
            });
          continue;
        }
        const pronunciation = attr(child, 'pronunciation');
        if (begin === undefined && child.children.length && !pronunciation) {
          parseChildren(child);
          continue;
        }
        const part: Part = {
          text: value,
          start: begin,
          end: endAt(child, begin),
          ruby: attr(child, 'reading'),
          sound: pronunciation,
        };
        if (value) row.parts.push(part);
      }
    };
    parseChildren(el);
    row.start ??= row.parts.find((p) => p.start !== undefined)?.start ?? parent?.start;
    if (!row.end) row.end = endAt(el, row.start) ?? row.parts.at(-1)?.end ?? parent?.end;
    if (content(row).trim()) {
      rows.push(row);
      const key = attr(el, 'key') ?? attr(el, 'id');
      if (key) keyed.set(key, row);
    }
    for (const el of bg) line(el, row);
  }
  for (const p of lines) line(p);
  const head = children(root, 'head')[0];
  if (head) {
    for (const el of children(head, 'text')) {
      const row = keyed.get(attr(el, 'for') ?? '');
      if (!row) continue;
      const wrapper = el.parentElement;
      const text = el.textContent?.trim();
      if (!wrapper || !text) continue;
      if (wrapper.localName === 'translation') translated(row, attr(wrapper, 'lang'), text);
      if (wrapper.localName === 'transliteration') row.roman = text;
    }
  }
  return normalize(rows, { format: 'ttml', lang });
}
