// SPDX-License-Identifier: AGPL-3.0-only
import { validateBody } from './manifest.ts';

const fields = [
  ['time', 'f32', '0.x'],
  ['delta', 'f32', '0.y'],
  ['playing', 'f32', '0.z'],
  ['progress', 'f32', '0.w'],
  ['position', 'f32', '1.x'],
  ['duration', 'f32', '1.y'],
  ['aspect', 'f32', '1.z'],
  ['accent', 'vec3f', '2.xyz'],
  ['beat', 'f32', '2.w'],
  ['shade', 'vec3f', '3.xyz'],
  ['bass', 'f32', '3.w'],
  ['ink', 'vec3f', '4.xyz'],
  ['level', 'f32', '4.w'],
  ['lyric', 'f32', '5.x'],
  ['syllable', 'f32', '5.y'],
  ['gap', 'f32', '5.z'],
  ['mid', 'f32', '5.w'],
  ['pointer', 'vec2f', '6.xy'],
  ['tilt', 'vec2f', '6.zw'],
  ['params', 'vec4f', '7'],
  ['treble', 'f32', '16.z'],
] as const;
const types = { vec2f: 'vec2', vec3f: 'vec3', vec4f: 'vec4', f32: 'float' };
function fieldsFor(gl: boolean) {
  return fields
    .map(([name, type, which]) => {
      const [offset, swizzle] = which.split('.');
      const start = gl ? `${types[type]} ${name}` : `let ${name}: ${type}`;
      return `${start} = u[${offset}]${swizzle ? `.${swizzle}` : ''};`;
    })
    .join('\n');
}
export const floatCount = 68;
export const glVertex = `#version 300 es
void main(){
 vec2 p=vec2(float((gl_VertexID << 1) & 2),float(gl_VertexID & 2));
 gl_Position=vec4(p*2.0-1.0,0.0,1.0);
}`;
const glHead = `#version 300 es
precision highp float;
uniform vec4 u[17];
uniform sampler2D art;
out vec4 colorOut;
const float pi=3.14159265359;
float band(float x) {int i=int(clamp(x,0.0,31.0));return u[8+i/4][i%4];}
vec3 sampleArt(vec2 pos){return textureLod(art,clamp(pos,0.0,1.0),0.0).rgb;}
float grain(vec2 pos){return fract(sin(dot(pos,vec2(12.9898,78.233)))*43758.5453);}
vec3 tint(vec2 uv) {
${fieldsFor(true)}\n`;
const wgHead = `@group(0) @binding(0) var<uniform> u: array<vec4f,17>;
@group(0) @binding(1) var art: texture_2d<f32>;
@group(0) @binding(2) var s: sampler;
const pi: f32=3.14159265359;
fn band(x: f32)->f32 {let i=u32(clamp(x,0.0,31.0));return u[8u+i/4u][i%4u];}
fn sampleArt(pos:vec2f)->vec3f {return textureSampleLevel(art,s,clamp(pos,vec2f(0.0),vec2f(1.0)),0.0).rgb;}
fn grain(pos:vec2f)->f32 {return fract(sin(dot(pos,vec2f(12.9898,78.233)))*43758.5453);}
@vertex fn vertex(@builtin(vertex_index) n:u32) -> @builtin(position) vec4f {
 let p=vec2f(f32((n<<1u)&2u),f32(n&2u));
 return vec4f(p*2.0-1.0,0.0,1.0);
}
fn tint(uv:vec2f)->vec3f {
${fieldsFor(false)}\n`;
export function program(source: string, kind: 'wgsl' | 'glsl') {
  const parsed = validateBody(source);
  const prefix = kind === 'glsl' ? glHead : wgHead;
  const suffix =
    kind === 'glsl'
      ? `
}
void main() {
 vec2 uv=gl_FragCoord.xy/max(u[16].xy,vec2(1.0));
 colorOut=vec4(clamp(tint(vec2(uv.x,1.0-uv.y)),0.0,1.0),1.0);
}`
      : `
}
@fragment fn fragment(@builtin(position) p: vec4f) -> @location(0) vec4f {
 let uv = p.xy/max(u[16].xy,vec2f(1.0));
 return vec4f(clamp(tint(uv),vec3f(0.0),vec3f(1.0)),1.0);
}`;
  return { code: prefix + parsed[kind] + suffix, offset: prefix.split('\n').length - 1 };
}
