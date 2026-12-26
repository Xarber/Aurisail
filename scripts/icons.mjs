// SPDX-License-Identifier: AGPL-3.0-only
import { execFileSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, copyFileSync, rmSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import sharp from 'sharp';
const temp = mkdtempSync(join(tmpdir(), 'aurisail-icons-'));
const src = readFileSync('public/aurisail.svg', 'utf8');
const out = 'apps/companion/src-tauri/icons';
mkdirSync('public/icons', { recursive: true });
mkdirSync(out, { recursive: true });
try {
  for (const size of [32, 180, 192, 512]) {
    await sharp(Buffer.from(src)).resize(size).png().toFile(`public/icons/${size}.png`);
  }
  const mask = src
    .replace('rx="226"', 'rx="0"')
    .replace('<g id="record">', '<g transform="translate(51.2 51.2) scale(.9)"><g id="record">')
    .replace('</svg>', '</g></svg>');
  await sharp(Buffer.from(mask)).resize(512).png().toFile('public/icons/maskable.png');
  const mono = src
    .replace(/<g id="background">.*?<\/g>/s, '')
    .replace(/url\(#\w+\)/g, 'currentColor')
    .replace(/<g id="highlight">.*?<\/g>/s, '')
    .replace('fill="#ff805d"', 'fill="currentColor"');
  writeFileSync('public/icons/symbol.svg', mono.replace(/^ +$/gm, ''));
  const original = join(temp, 'app.png');
  await sharp(Buffer.from(src)).ensureAlpha().png().toFile(original);
  execFileSync(
    process.execPath,
    ['node_modules/@tauri-apps/cli/tauri.js', 'icon', original, '-o', join(temp, 'icons')],
    { stdio: 'pipe' },
  );
  for (const file of ['32x32.png', '128x128.png', '128x128@2x.png', 'icon.icns', 'icon.ico', 'icon.png'])
    copyFileSync(join(temp, 'icons', file), join(out, file));
} finally {
  rmSync(temp, { recursive: true, force: true });
}
