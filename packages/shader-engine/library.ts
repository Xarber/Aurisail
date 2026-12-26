// SPDX-License-Identifier: AGPL-3.0-only
import { type Surface, type Manifest, readManifest } from './manifest.ts';

function preset(
  id: string,
  name: string,
  source: string,
  parameters: [string, number, number, number][],
  surfaces: Surface[] = ['player', 'lyrics', 'navigation'],
): Manifest {
  return readManifest({
    id,
    name,
    version: '1.0.0',
    schema: 1,
    license: 'AGPL-3.0-only',
    author: 'Aurisail',
    source: source.trim(),
    controls: parameters.map(([label, min, max, value]) => ({ label, min, max, value })),
    surfaces,
  });
}
export const library = [
  preset(
    'estuary',
    'Estuary',
    `
let t: f32 = time * params.x;
let v0: vec2f = uv + 0.06 * tilt + 0.025 * pointer;
let ripple: f32 = sin(v0.x * 5.3 + t + cos(v0.y * 4.0 + t)) * 0.13;
let horizon: f32 = v0.y - 0.55 + ripple + 0.09 * cos(4.0 * v0.x - t * 1.5) + bass * 0.08;
let glint: f32 = exp(-abs(horizon) * 11.0) * (0.32 + beat * 0.4);
let hue: vec3f = mix(params.y * shade, accent, smoothstep(-0.45, 0.33, -horizon));
let wave: f32 = 0.012 * grain(uv * 400.0);
return hue * (0.42 + 0.27 * sin(t + uv.x * 3.2)) + accent * glint + vec3f(wave);
`,
    [
      ['Current', 0, 1.5, 0.23],
      ['Depth', 0.2, 2, 0.8],
    ],
  ),
  preset(
    'halation',
    'Halation',
    `
let t: f32 = time * params.x;
let center: vec2f = vec2f(0.45 + cos(t) * 0.19, 0.52 + sin(t) * 0.22) + pointer * 0.05;
let p: vec2f = (uv - center) * vec2f(aspect,1.0);
let bend: f32 = sin(6.0 * length(p) - t) * params.y;
let here: vec2f = uv + bend * vec2f(cos(t + p.y),sin(p.x - t)) + tilt * 0.05;
let a: vec3f = sampleArt(here);
let b: vec3f = sampleArt(here * 0.51 + vec2f(0.14,0.22));
let halo: f32 = exp(-abs(length(p) - 0.19 - 0.03 * beat) * 21.0);
return (a + b) * 0.38 + accent * halo * 0.64 + shade * 0.31;
`,
    [
      ['Orbit', 0, 1.4, 0.18],
      ['Refraction', 0, 0.32, 0.11],
    ],
  ),
  preset(
    'sounding',
    'Sounding',
    `
let stepX: f32 = floor(uv.x * 32.0);
let a: f32 = band(stepX);
let center: f32 = abs(uv.y - 0.5);
let height: f32 = 0.006 + params.x * a;
let bar: f32 = (1.0 - smoothstep(height,height+0.006,center)) * step(0.10,fract(uv.x*32.0));
let stripe: f32 = 0.6 + 0.4 * step(0.14,fract(uv.y*55.0));
let fog: f32 = exp(-center*6.0) * 0.15;
let pulse: vec3f = mix(accent,ink,params.y * beat);
return shade * (0.4 + fog) + pulse * (bar * stripe + fog);
`,
    [
      ['Height', 0.1, 0.48, 0.38],
      ['Flash', 0, 0.75, 0.22],
    ],
    ['player', 'navigation'],
  ),
  preset(
    'orbital',
    'Orbital',
    `
let p: vec2f = (uv - vec2f(0.5)) * vec2f(aspect,1.0) + 0.055 * tilt;
let radius: f32 = length(p);
let theta: f32 = atan2(p.y,p.x+0.0001);
let a: f32 = band(floor(abs(theta) * 9.84));
let wave: f32 = sin(theta*6.0 - time*0.7) * params.y;
let edge: f32 = abs(radius - params.x - wave - (a*0.087+level*0.01));
let rings: f32 = exp(-edge*39.0) + exp(-abs(edge-0.045)*80.0)*0.4;
let phase: f32 = step((theta+pi)/(pi*2.0),progress);
return mix(shade,accent,phase * 0.16 + 0.06) + mix(accent,ink,phase) * rings;
`,
    [
      ['Radius', 0.03, 0.44, 0.28],
      ['Wave', 0, 0.13, 0.023],
    ],
  ),
  preset(
    'inkfall',
    'Inkfall',
    `
let t: f32 = time * params.x;
let x: f32 = uv.x + 0.07 * sin(t+uv.y*4.0);
let d: f32 = abs(fract(x*9.0 + uv.y*0.56 + t*0.12)-0.5);
let streak: f32 = exp(-d * (9.0 + lyric * 18.0));
let pool: f32 = smoothstep(0.12,0.9,1.0 - uv.y + sin(x*7.0 - t)*0.19);
let spark: f32 = exp(-abs(uv.x-syllable)*17.0)*lyric;
return shade * params.y + accent * (pool * (0.3 + streak * 0.32) + spark * 0.24);
`,
    [
      ['Speed', 0, 2, 0.37],
      ['Base', 0, 1.25, 0.84],
    ],
    ['lyrics', 'player'],
  ),
  preset(
    'dawn',
    'Dawn',
    `
let t: f32 = time * 0.14;
let p: vec2f = (uv-vec2f(0.4+sin(t)*0.18,0.48))*vec2f(aspect,1.0);
let glow: f32 = exp(-length(p) * params.x);
let stripe: f32 = 0.08 * sin(uv.x*25.0+time*0.26+sin(uv.y*8.0));
let tint: vec3f = mix(accent,vec3f(1.0,0.33,0.14),params.y);
return shade * 0.51 + tint * (glow + stripe + 0.08 * gap);
`,
    [
      ['Falloff', 0.75, 6, 2.4],
      ['Warmth', 0, 1, 0.48],
    ],
  ),
];
export function forSurface(surface: Surface, extra: readonly Manifest[] = []) {
  return [...library, ...extra].filter((s) => s.surfaces.includes(surface));
}
