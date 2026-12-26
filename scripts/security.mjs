// SPDX-License-Identifier: AGPL-3.0-only
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
const lock = JSON.parse(readFileSync('package-lock.json', 'utf8'));
const licenses = new Set([
  'MIT',
  'ISC',
  'BSD-2-Clause',
  'BSD-3-Clause',
  'Apache-2.0',
  'MIT OR Apache-2.0',
  'Apache-2.0 OR MIT',
  '0BSD',
  'OFL-1.1',
  'AGPL-3.0-only',
  'MIT-0',
  'BlueOak-1.0.0',
  'CC0-1.0',
]);
for (const [name, p] of Object.entries(lock.packages)) {
  if (!name) continue;
  assert(
    /^https:\/\/registry\.npmjs\.org\//.test(p.resolved) && /^sha512-[\w+/=]+$/.test(p.integrity),
    `${name} integrity`,
  );
  assert(
    licenses.has(p.license) ||
      (p.dev &&
        [
          'MPL-2.0',
          'LGPL-3.0-or-later',
          'Apache-2.0 AND LGPL-3.0-or-later AND MIT',
          'Apache-2.0 AND LGPL-3.0-or-later',
        ].includes(p.license)),
    `${name} license review`,
  );
}
const reviewed = new Map();
for (const record of JSON.parse(readFileSync('config/voice-models.json', 'utf8')).models) {
  assert(
    ['light', 'focus'].includes(record.id) && record.version === 1 && record.license === 'AGPL-3.0-only',
  );
  reviewed.set(`public/models/${record.id}-1.onnx`, record.sha256);
  reviewed.set(`public/models/${record.id}-1.lut`, record.table);
}
assert.equal(reviewed.size, 4);
const files = execFileSync('git', ['ls-files', '--cached', '--others', '--exclude-standard', '-z'], {
  encoding: 'utf8',
})
  .split('\0')
  .filter(Boolean);
let count = 0;
for (const file of files) {
  if (/\.(lut|onnx)$/i.test(file)) {
    const bytes = readFileSync(file);
    assert(
      bytes.length <= 16384 &&
        reviewed.has(file) &&
        createHash('sha256').update(bytes).digest('hex') === reviewed.get(file),
      'Unapproved model asset',
    );
    reviewed.delete(file);
    continue;
  }
  if (file === 'docs' || /\.(png|webp|ico|icns|woff2|jpg)$/.test(file)) continue;
  const contents = readFileSync(file, 'utf8');
  assert(
    !/(?:-----BEGIN (?:OPENSSH |RSA |EC )?PRIVATE KEY-----|gh[pousr]_[A-Za-z0-9]{36,}|github_pat_[A-Za-z0-9_]{75,}|AKIA[A-Z0-9]{16}|sk-(?:proj-)?[a-zA-Z0-9_-]{38,})/.test(
      contents,
    ),
    `possible secret in ${file}`,
  );
  if (/^(?:packages|apps|public\/audio)\/.*\.[cm]?[jt]sx?$/.test(file)) {
    assert(
      !/\beval\s*\(|\bnew Function\(|dangerouslySetInnerHTML|\.innerHTML\s*=|rejectUnauthorized\s*:\s*false|nodeIntegration\s*:\s*true/.test(
        contents,
      ),
      `unsafe API in ${file}`,
    );
  }
  count++;
}
assert.equal(reviewed.size, 0, 'Missing model artifacts');
console.log(
  'Reviewed lockfile integrity fields, license allowlist and common secret patterns in',
  count,
  'text files.',
);
