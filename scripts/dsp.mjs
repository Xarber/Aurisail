// SPDX-License-Identifier: AGPL-3.0-only
import { execFileSync } from 'node:child_process';
import assert from 'node:assert/strict';
import { readFileSync, renameSync, writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
const target = 'wasm32-unknown-unknown';
execFileSync(
  'cargo',
  ['rustc', '--locked', '--lib', '--profile', 'web-dsp', '-p', 'aurisail-web-dsp', '--target', target],
  { stdio: 'inherit' },
);
const data = readFileSync(
  join(process.env.CARGO_TARGET_DIR ?? 'target', target, 'web-dsp', 'aurisail_web_dsp.wasm'),
);
const module = new WebAssembly.Module(data);
assert.deepEqual(WebAssembly.Module.imports(module), []);
const api = new WebAssembly.Instance(module).exports;
for (const name of [
  'memory',
  'settings_ptr',
  'frames_ptr',
  'wav_ptr',
  'configure',
  'process',
  'reset',
  'response_ptr',
  'meter_ptr',
  'message_ptr',
  'design',
])
  assert(name in api, name);
mkdirSync('public/audio', { recursive: true });
const dest = 'public/audio/aurisail.wasm';
writeFileSync(`${dest}.local`, data);
renameSync(`${dest}.local`, dest);
console.log('Verified isolated DSP library, %d bytes', data.length);
