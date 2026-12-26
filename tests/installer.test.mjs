// SPDX-License-Identifier: AGPL-3.0-only
import { test } from 'node:test';
import { strict as assert } from 'node:assert';
import {
  mkdtempSync,
  writeFileSync,
  readFileSync,
  rmSync,
  existsSync,
  mkdirSync,
  symlinkSync,
} from 'node:fs';
import { createHash } from 'node:crypto';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { supported, change, inspect } from '../apps/installer/index.mjs';

const versions = { os: 'darwin', spotify: '1.3.8.12', spicetify: '2.46.7' };
const bundle = (s) => ({ bytes: Buffer.from(s), sha256: createHash('sha256').update(s).digest('hex') });
function home(
  t,
  ini = '[AdditionalOptions]\r\nextensions = lyrics.js|another.js\r\n[Backup]\r\nversion=1\r\n',
) {
  const dir = mkdtempSync(join(tmpdir(), 'aurisail-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const config = join(dir, 'config-xpui.ini');
  writeFileSync(config, ini);
  return { dir, config, ext: join(dir, 'Extensions', 'aurisail.js'), ini };
}
test('exact supported ranges and unknown fail closed', () => {
  for (const [os, v, ok] of [
    ['darwin', '1.3.14.3042', false],
    ['darwin', '1.3.9', true],
    ['linux', '1.3.9', false],
    ['win32', '1.2.14', true],
    ['win32', '1.2.13', false],
    ['linux', '1.3.8.123.gabcdef', true],
    ['other', '1.3.8', false],
    ['darwin', 'unknown', false],
  ])
    assert.equal(supported(os, v, versions.spicetify), ok);
  assert(!supported('darwin', '1.3.9', '8.0.0'));
});
test('install twice, upgrade, restore, remove without clobbering later edits', (t) => {
  const { config, ext, ini } = home(t);
  assert.deepEqual(inspect(config, versions).possibleConflicts, ['lyrics.js']);
  assert(change(config, versions, 'install', bundle('first')));
  assert(!change(config, versions, 'install', bundle('first')));
  assert.equal(readFileSync(config, 'utf8'), ini.replace('another.js', 'another.js|aurisail.js'));
  writeFileSync(config, readFileSync(config, 'utf8').replace('another.js', 'updated.js'));
  change(config, versions, 'install', bundle('second'));
  assert.equal(readFileSync(ext, 'utf8'), 'second');
  change(config, versions, 'restore');
  assert.equal(readFileSync(ext, 'utf8'), 'first');
  assert(change(config, versions, 'uninstall'));
  assert(!existsSync(ext));
  assert(!change(config, versions, 'uninstall'));
  assert.equal(readFileSync(config, 'utf8'), ini.replace('another.js', 'updated.js'));
});
test('unknown, corrupt and modified files cannot be overwritten', (t) => {
  const { config, ext, ini } = home(t);
  assert.throws(
    () => change(config, { ...versions, spotify: '1.3.14' }, 'install', bundle('a')),
    /Unsupported/,
  );
  assert.throws(
    () => change(config, versions, 'install', { ...bundle('a'), bytes: Buffer.from('b') }),
    /modified/,
  );
  assert.equal(readFileSync(config, 'utf8'), ini);
  change(config, versions, 'install', bundle('a'));
  writeFileSync(ext, 'external');
  assert.throws(() => change(config, versions, 'uninstall'), /outside/);
  assert.equal(readFileSync(ext, 'utf8'), 'external');
});
test('malformed sections, foreign ownership and concurrent access fail closed', (t) => {
  for (const ini of [
    'extensions = f',
    '[AdditionalOptions]\nextensions=a\nextensions=b',
    '[AdditionalOptions]\nextensions=a ;comment',
    '[AdditionalOptions]\nextensions=aurisail.js',
  ]) {
    const { config } = home(t, ini);
    assert.throws(() => change(config, versions, 'install', bundle('a')));
  }
  const { dir, config } = home(t);
  mkdirSync(join(dir, '.aurisail'));
  writeFileSync(join(dir, '.aurisail', 'busy'), 'active');
  assert.throws(() => change(config, versions, 'install', bundle('a')), /EEXIST/);
});
test(
  'never follow substitutions into other directories',
  { skip: process.platform === 'win32' },
  (t) => {
    const { dir, config } = home(t);
    symlinkSync(dir, join(dir, 'Extensions'));
    assert.throws(() => change(config, versions, 'install', bundle('a')), /symbolic/);
  },
);
