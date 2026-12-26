// SPDX-License-Identifier: AGPL-3.0-only
import { build } from 'esbuild';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { extname } from 'node:path';
import assert from 'node:assert/strict';
const path = 'dist/extension/aurisail.js';
const mime = { '.webp': 'image/webp', '.svg': 'image/svg+xml', '.png': 'image/png' };
const assets = {};
for (const file of [
  'aurisail.svg',
  'art/current.webp',
  'art/pale.webp',
  'art/fold.svg',
  'art/steps.svg',
]) {
  assets[file] =
    `data:${mime[extname(file)]};base64,${readFileSync(`public/${file}`).toString('base64')}`;
}
const generated = await build({
  entryPoints: ['apps/spotify-extension/main.tsx'],
  bundle: true,
  format: 'iife',
  platform: 'browser',
  target: 'es2022',
  write: false,
  legalComments: 'inline',
  minify: true,
  define: {
    'process.env.NODE_ENV': '"production"',
    __AS_REV__: JSON.stringify(execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim()),
    __AS_CHANNEL__: JSON.stringify(process.env.AURISAIL_CHANNEL ?? 'testing'),
    __AS_VERSION__: JSON.stringify(JSON.parse(readFileSync('package.json', 'utf8')).version),
    __AS_DATE__: JSON.stringify(new Date().toISOString()),
    __AS_ASSETS__: JSON.stringify(assets),
  },
  plugins: [
    {
      name: 'css-in-shadow',
      setup(ctx) {
        ctx.onLoad({ filter: /\.css\?inline$/ }, (args) => ({
          loader: 'text',
          contents: readFileSync(args.path.split('?')[0], 'utf8'),
        }));
      },
    },
  ],
});
assert.equal(generated.outputFiles.length, 1);
const bytes = Buffer.from(`// SPDX-License-Identifier: AGPL-3.0-only\n${generated.outputFiles[0].text}`);
assert(bytes.length < 25_000_000);
mkdirSync('dist/extension', { recursive: true });
writeFileSync(path, bytes);
writeFileSync(`${path}.sha256`, `${createHash('sha256').update(bytes).digest('hex')}\n`);
console.log('Packaged', bytes.length, 'bytes for the Spicetify installer');
