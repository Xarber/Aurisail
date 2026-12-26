// SPDX-License-Identifier: AGPL-3.0-only
import { z } from 'zod';
import { shortLabel } from '../settings/index.ts';

export const surfaces = ['player', 'lyrics', 'navigation'] as const;
export type Surface = (typeof surfaces)[number];
export const licenses = ['AGPL-3.0-only', 'MIT', 'ISC', 'CC0-1.0', 'CC-BY-4.0'] as const;
export const identifier = z.string().regex(/^[a-z][a-z0-9-]{0,47}$/);
const bound = z.number().min(-100).max(100);
const control = z
  .strictObject({ label: shortLabel, min: bound, max: bound, value: bound })
  .refine((c) => c.min < c.max && c.value >= c.min && c.value <= c.max);
const schema = z.strictObject({
  schema: z.literal(1),
  id: identifier,
  version: z.string().regex(/^(0|[1-9]\d{0,5})\.(0|[1-9]\d{0,5})\.(0|[1-9]\d{0,5})$/),
  name: shortLabel,
  author: shortLabel,
  credits: z
    .array(
      z.strictObject({
        id: identifier,
        name: shortLabel,
        author: shortLabel,
        license: z.enum(licenses),
      }),
    )
    .max(12)
    .optional(),
  license: z.enum(licenses),
  surfaces: z
    .array(z.enum(surfaces))
    .min(1)
    .max(3)
    .refine((a) => a.length === new Set(a).size),
  controls: z.array(control).max(4),
  source: z.string().min(1).max(4608),
});
export type Manifest = z.infer<typeof schema>;

const inputs = [
  'uv',
  'aspect',
  'time',
  'delta',
  'playing',
  'position',
  'progress',
  'duration',
  'accent',
  'shade',
  'ink',
  'beat',
  'bass',
  'mid',
  'treble',
  'level',
  'lyric',
  'syllable',
  'gap',
  'pointer',
  'tilt',
  'params',
  'pi',
];
const functions = [
  'vec2f',
  'vec3f',
  'vec4f',
  'abs',
  'sin',
  'cos',
  'exp',
  'floor',
  'ceil',
  'fract',
  'length',
  'distance',
  'min',
  'max',
  'clamp',
  'mix',
  'smoothstep',
  'step',
  'pow',
  'sqrt',
  'dot',
  'normalize',
  'sign',
  'atan2',
  'band',
  'sampleArt',
  'grain',
];
const reserved = new Set([
  ...inputs,
  ...functions,
  'var',
  'uniform',
  'main',
  'struct',
  'for',
  'while',
  'loop',
  'if',
  'fn',
  'let',
  'return',
  'true',
  'false',
  'discard',
  'switch',
  'else',
  'const',
  'break',
  'continue',
  'texture',
  'textureSample',
  'select',
  'array',
  'u',
  's',
  'f32',
  'v',
  'buffer',
  'art',
  'sampler',
  'colorOut',
]);
const glNames: Record<string, string> = {
  vec2f: 'vec2',
  vec3f: 'vec3',
  vec4f: 'vec4',
  f32: 'float',
  atan2: 'atan',
};
export class SourceError extends Error {
  readonly line: number;
  constructor(line: number, detail: string) {
    super(`Line ${line} · ${detail}`);
    this.line = line;
  }
}
// A straight-line, explicitly typed WGSL fragment body. Resource declarations,
// indexing, loops, writes and function definitions are not part of this dialect.
export function validateBody(code: string) {
  if (code.length > 4608 || /[^\t\r\n -~]/.test(code))
    throw new SourceError(1, 'Use up to 4,608 printable ASCII characters.');
  const lines = code.replace(/\r\n?/g, '\n').split('\n');
  if (lines.length > 64) throw new SourceError(65, 'Use up to 64 lines.');
  const defined = new Set(inputs);
  let tokens = 0,
    cost = 0,
    ended = false,
    statements = 0;
  const glsl: string[] = [],
    wgsl: string[] = [];
  for (const [index, line] of lines.entries()) {
    const fail = (msg: string): never => {
      throw new SourceError(index + 1, msg);
    };
    const text = line.split('//', 1)[0]?.trim() ?? '';
    if (!text) {
      glsl.push('');
      wgsl.push('');
      continue;
    }
    if (ended) fail('The return statement must be last.');
    if (++statements > 32) fail('Use no more than 32 statements.');
    const assign = /^let\s+([a-zA-Z][a-zA-Z0-9_]{0,29})\s*:\s*(f32|vec[234]f)\s*=\s*(.+);$/.exec(text);
    const end = /^return\s+(.+);$/.exec(text);
    const name = assign?.[1],
      type = assign?.[2];
    if (
      name &&
      (defined.has(name) || reserved.has(name) || name.startsWith('gl_') || name.includes('__'))
    )
      fail('Choose a distinct variable name.');
    if (!assign && !end) fail('Use one typed let or a return on each line, ending with a semicolon.');
    const value = assign?.[3] ?? end?.[1] ?? '';
    const lex = /\s+|\d{1,5}\.\d{1,8}|[a-zA-Z][a-zA-Z0-9_]*|\.[xyzwrgba]{1,4}|[()+*/,-]/gy;
    const parts: string[] = [];
    let at = 0,
      depth = 0;
    while (at < value.length) {
      const match = lex.exec(value);
      const term =
        match?.[0] ?? fail('Only decimal literals, names, math calls and vector fields are allowed.');
      at += term.length;
      if (!term.trim()) continue;
      if (++tokens > 660) fail('Expression budget exceeded.');
      if (term === '(' && ++depth > 16) fail('Too many nested calls.');
      if (term === ')' && --depth < 0) fail('Unexpected closing parenthesis.');
      if (/^[a-zA-Z]/.test(term)) {
        const call = functions.includes(term);
        if (!defined.has(term) && !call) fail(`Unknown input or function “${term}”.`);
        if (call !== value.slice(at).trimStart().startsWith('(')) fail('Check this function call.');
        if (call) cost += term === 'sampleArt' ? 16 : term === 'grain' ? 6 : 1;
        if (cost > 110) fail('Use fewer expensive operations.');
      }
      parts.push(term);
    }
    if (depth || !parts.length) fail('Check parentheses or missing expression.');
    if (name) defined.add(name);
    if (end) ended = true;
    const gl = parts.map((t) => (Object.hasOwn(glNames, t) ? glNames[t] : t)).join(' ');
    // Re-emit tokens with spaces. Adjacent operators cannot open a comment or form a new token.
    wgsl.push(`${(name ? `let ${name}: ${type} = ` : 'return ') + parts.join(' ')};`);
    glsl.push(`${(name && type ? `${glNames[type]} ${name} = ` : 'return ') + gl};`);
  }
  if (!ended) throw new SourceError(lines.length, 'Return a vec3f color.');
  return { wgsl: wgsl.join('\n'), glsl: glsl.join('\n'), cost, tokens };
}
export function readManifest(data: unknown) {
  const result = schema.safeParse(data);
  if (!result.success)
    throw Error('Invalid visual manifest. Check version, license, labels and control ranges.');
  if (new TextEncoder().encode(JSON.stringify(result.data)).length > 16384)
    throw Error('Shader packages must fit within 16 KiB.');
  validateBody(result.data.source);
  return result.data;
}
export function parseManifest(raw: string) {
  if (new TextEncoder().encode(raw).length > 16384)
    throw Error('Shader packages must fit within 16 KiB.');
  let obj: unknown;
  try {
    obj = JSON.parse(raw);
  } catch {
    throw Error('Choose a valid shader JSON file.');
  }
  return readManifest(obj);
}
export function controls(shader: Manifest, values?: readonly number[]) {
  const out = [0, 0, 0, 0];
  for (const [i, p] of shader.controls.entries()) {
    const v = values?.[i];
    out[i] = typeof v === 'number' && Number.isFinite(v) ? Math.min(p.max, Math.max(p.min, v)) : p.value;
  }
  return out;
}
export function choose(list: readonly Manifest[], id: string, seed?: string): Manifest {
  if (!list[0]) throw Error('No effects available.');
  if (seed === undefined) return list.find((x) => x.id === id) ?? list[0];
  let n = 0;
  for (const char of seed) n = (Math.imul(n, 31) + (char.codePointAt(0) ?? 0)) >>> 0;
  return list[n % list.length] ?? list[0];
}
