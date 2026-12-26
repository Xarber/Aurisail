#!/usr/bin/env node
// SPDX-License-Identifier: AGPL-3.0-only
// Only touch this extension and its one INI entry. Do not patch client files.
import { createHash, randomUUID } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import {
  existsSync,
  lstatSync,
  readFileSync,
  writeFileSync,
  mkdirSync,
  renameSync,
  unlinkSync,
  statSync,
  realpathSync,
} from 'node:fs';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { strict as assert } from 'node:assert';

const NAME = 'aurisail.js';
const digest = (b) => createHash('sha256').update(b).digest('hex');
const cli = (exe, ...args) =>
  execFileSync(exe, args, { encoding: 'utf8', timeout: 10_000, windowsHide: true }).trim();
function file(path, optional = false) {
  if (optional && !existsSync(path)) {
    try {
      lstatSync(path);
    } catch (e) {
      if (e.code === 'ENOENT') return null;
      throw e;
    }
  }
  const s = lstatSync(path);
  assert(
    s.isFile() && !s.isSymbolicLink() && s.nlink === 1 && s.size < 25_000_000,
    'Unsafe or oversized file. No changes written.',
  );
  return readFileSync(path);
}
function directory(path) {
  if (!existsSync(path)) mkdirSync(path, { mode: 0o700 });
  const info = lstatSync(path);
  assert(info.isDirectory() && !info.isSymbolicLink(), 'Directory cannot be a symbolic link');
}
function replace(path, value) {
  const temp = `${path}.${randomUUID()}.tmp`;
  const mode = existsSync(path) ? statSync(path).mode & 0o777 : 0o600;
  try {
    writeFileSync(temp, value, { flag: 'wx', mode, flush: true });
    renameSync(temp, path);
  } finally {
    if (existsSync(temp)) unlinkSync(temp);
  }
}
const hashOrNull = (b) => (b ? digest(b) : null);
function parse(text) {
  const lines = text.split(/(?<=\n)/);
  let section = '',
    i = -1,
    prefix,
    ending;
  for (const [n, line] of lines.entries()) {
    const head = /^\s*\[([^\]]+)\]/.exec(line);
    if (head) section = head[1];
    if (section !== 'AdditionalOptions') continue;
    const field = /^([ \t]*extensions[ \t]*=[ \t]*)([^\r\n]*)(\r?\n)?$/i.exec(line);
    if (!field) continue;
    assert(i === -1, 'Ambiguous extensions list');
    i = n;
    prefix = field[1];
    ending = field[3] ?? '';
  }
  assert(i >= 0, 'Missing Spicetify [AdditionalOptions] extensions list');
  const raw = lines[i].slice(prefix.length, lines[i].length - ending.length);
  assert(!/[;#]/.test(raw), 'Review inline comments before using this installer');
  const names = raw.split('|').filter((x) => x.trim());
  const ours = (x) => x.trim().toLowerCase() === NAME;
  const enabled = names.some(ours);
  return {
    enabled,
    conflicts: names
      .filter((n) => /lyric|full.?screen|player|theme|visuali[sz]|sleep.?timer/i.test(n))
      .map((n) => n.trim().split(/[\\/]/).at(-1)),
    changed(add) {
      if (add === enabled) return text;
      lines[i] = prefix + (add ? [...names, NAME] : names.filter((n) => !ours(n))).join('|') + ending;
      return lines.join('');
    },
  };
}
export function supported(os, spotify, spicetify) {
  const version = /^1\.(\d+)\.(\d+)(?:\.[0-9A-Za-z-]+)*$/.exec(spotify);
  if (!version || !['darwin', 'win32', 'linux'].includes(os) || spicetify !== '2.46.7') return false;
  const [, minor, patch] = version;
  return Number(minor) === 2
    ? Number(patch) >= 14
    : Number(minor) === 3 && Number(patch) <= (os === 'linux' ? 8 : 9);
}
export function inspect(config, versions) {
  const ini = parse(file(config).toString('utf8'));
  return {
    ...versions,
    compatible: supported(versions.os, versions.spotify, versions.spicetify),
    enabled: ini.enabled,
    possibleConflicts: ini.conflicts,
  };
}
function writeChange(path, value) {
  if (value !== null) replace(path, value);
  else if (existsSync(path)) unlinkSync(path);
}
export function change(config, versions, action, artifact) {
  assert(
    ['install', 'restore', 'uninstall'].includes(action),
    'Choose doctor, install, restore or uninstall',
  );
  if (action === 'install') {
    assert(inspect(config, versions).compatible, 'Unsupported or unknown host. Nothing installed.');
    assert(
      artifact?.bytes?.length > 0 &&
        artifact.bytes.length < 25_000_000 &&
        digest(artifact.bytes) === artifact.sha256,
      'Missing or modified extension',
    );
  }
  assert(!lstatSync(config).isSymbolicLink(), 'Unsafe config');
  const root = dirname(realpathSync(config));
  const dir = join(root, 'Extensions'),
    state = join(root, '.aurisail');
  directory(dir);
  directory(state);
  const target = join(dir, NAME),
    record = join(state, 'receipt.json'),
    lock = join(state, 'busy');
  writeFileSync(lock, String(process.pid), { flag: 'wx', mode: 0o600 });
  try {
    const before = file(config),
      installed = file(target, true),
      old = file(record, true);
    const receipt = old && JSON.parse(old.toString());
    const ini = parse(before.toString());
    if (!receipt) {
      assert(!installed && !ini.enabled, 'An unowned Aurisail installation exists. Left untouched.');
      if (action !== 'install') return false;
    } else {
      assert(
        receipt.version === 1 &&
          /^[a-f0-9]{64}$/.test(receipt.current) &&
          installed &&
          digest(installed) === receipt.current,
        'File changed outside the installer. Left untouched.',
      );
      if (action === 'install' && receipt.current === artifact.sha256 && ini.enabled) return false;
    }
    let after = null,
      next = null;
    if (action === 'install') {
      after = artifact.bytes;
      next = { version: 1, current: artifact.sha256, previous: receipt?.current ?? null };
      if (installed && receipt.current !== artifact.sha256)
        replace(join(state, `${receipt.current}.bak`), installed);
      if (receipt?.current === artifact.sha256) next.previous = receipt.previous;
    } else if (action === 'restore' && receipt.previous) {
      assert(/^[a-f0-9]{64}$/.test(receipt.previous), 'Invalid backup ID');
      after = file(join(state, `${receipt.previous}.bak`));
      assert(digest(after) === receipt.previous, 'Damaged backup');
      next = { version: 1, current: receipt.previous, previous: null };
    }
    const edited = Buffer.from(ini.changed(!!after));
    const owned = [
      { path: target, before: installed, after },
      { path: config, before, after: edited },
      { path: record, before: old, after: next ? Buffer.from(JSON.stringify(next)) : null },
    ];
    const committed = [];
    try {
      for (const entry of owned) {
        assert(
          hashOrNull(file(entry.path, true)) === hashOrNull(entry.before),
          'Concurrent change detected',
        );
        if (hashOrNull(entry.before) === hashOrNull(entry.after)) continue;
        writeChange(entry.path, entry.after);
        committed.push(entry);
      }
    } catch (error) {
      for (const entry of committed.reverse()) {
        if (hashOrNull(file(entry.path, true)) === hashOrNull(entry.after))
          writeChange(entry.path, entry.before);
      }
      throw error;
    }
    return true;
  } finally {
    unlinkSync(lock);
  }
}

function clientVersion(config) {
  const os = process.platform;
  if (os === 'darwin') {
    const dir = /^spotify_path\s*=\s*(.+)$/m.exec(file(config).toString())?.[1].trim();
    const plist = dir?.endsWith('/Contents/Resources')
      ? resolve(dir, '../Info.plist')
      : '/Applications/Spotify.app/Contents/Info.plist';
    return cli('/usr/bin/plutil', '-extract', 'CFBundleShortVersionString', 'raw', plist);
  }
  if (os === 'win32')
    return cli(
      'powershell.exe',
      '-NoProfile',
      '-NonInteractive',
      '-Command',
      '(Get-Item (Join-Path $env:APPDATA "Spotify\\Spotify.exe")).VersionInfo.ProductVersion',
    );
  try {
    return cli('dpkg-query', '-W', `-f=\${Version}`, 'spotify-client').split('-')[0];
  } catch {
    return cli('flatpak', 'info', '--show-version', 'com.spotify.Client');
  }
}
function main() {
  const action = process.argv[2] ?? 'doctor';
  const config = cli('spicetify', '-c');
  let spotify = 'unknown';
  try {
    spotify = clientVersion(config);
  } catch {
    /* unrecognized installations stay read only */
  }
  const versions = { os: process.platform, spotify, spicetify: cli('spicetify', '--version') };
  const status = inspect(config, versions);
  console.log(status);
  if (action === 'doctor') return;
  const apply = process.argv.includes('--apply');
  if (apply && !status.compatible) throw Error('Refusing to apply on an unsupported Spotify version.');
  const extension = fileURLToPath(new URL('../../dist/extension/aurisail.js', import.meta.url));
  if (action === 'install' && !status.compatible)
    throw Error('Installation refused on this host version.');
  const artifact =
    action === 'install'
      ? { bytes: file(extension), sha256: file(`${extension}.sha256`).toString().trim() }
      : null;
  const changed = change(config, versions, action, artifact);
  console.log(changed ? 'Extension configuration updated.' : 'Already in the requested state.');
  if (apply) {
    try {
      execFileSync('spicetify', ['apply'], { stdio: 'inherit' });
    } catch {
      throw Error(
        'Spicetify apply failed. Configuration may differ from the live client. Use restore and verify compatibility.',
      );
    }
  } else console.log('The running Spotify application has not been changed.');
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url))
  try {
    main();
  } catch (e) {
    console.error(e.message);
    process.exitCode = 1;
  }
