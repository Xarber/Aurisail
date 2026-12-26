// SPDX-License-Identifier: AGPL-3.0-only
import { chromium, expect } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
import sharp from 'sharp';
import assert from 'node:assert/strict';
import { createServer } from 'vite';
const hash = (bytes) => createHash('sha256').update(bytes).digest('hex');
const git = (...args) => execFileSync('git', args, { encoding: 'utf8' }).trim();
const source = git('rev-parse', 'HEAD');
const version = JSON.parse(readFileSync('package.json', 'utf8')).version;
const file = 'config/screenshots.json';
const devices = { desktop: [1440, 900], mobile: [390, 844] };
const themes = ['dark', 'light'];
const pages = ['player', 'home', 'settings', 'library'];
const required = Object.keys(devices).flatMap((device) =>
  themes.flatMap((theme) =>
    pages.map((feature) => ({
      device,
      theme,
      feature,
      path: `screens/web/${device}/${feature}-${theme}.webp`,
    })),
  ),
);
const check = process.argv.includes('--check');
const directory = 'public/';
if (check) {
  const manifest = JSON.parse(readFileSync(file, 'utf8'));
  assert.equal(manifest.schema, 1);
  assert.equal(manifest.version, version);
  assert.match(manifest.commit, /^[0-9a-f]{40}$/);
  assert(!Number.isNaN(Date.parse(manifest.captured)));
  for (const target of required) {
    const entry = manifest.images.find((row) => row.path === target.path);
    assert(
      entry &&
        entry.feature === target.feature &&
        entry.device === target.device &&
        entry.theme === target.theme,
      `Missing ${target.path}`,
    );
    const data = readFileSync(directory + target.path);
    assert.equal(hash(data), entry.sha256);
    const meta = await sharp(data).metadata();
    assert.equal(meta.width, devices[target.device][0] * entry.scale);
    assert.equal(meta.height, devices[target.device][1] * entry.scale);
  }
  console.log('Checked', required.length, 'browser captures from', manifest.commit);
} else {
  const server = await createServer({
    server: {
      port: 0,
      strictPort: false,
      host: '127.0.0.1',
      hmr: false,
      watch: { ignored: ['**/public/screens/**'] },
    },
    logLevel: 'error',
  });
  await server.listen();
  const addr = server.httpServer.address();
  const url = `http://127.0.0.1:${addr.port}`;
  const browser = await chromium.launch({ channel: process.env.AURISAIL_BROWSER ?? 'chrome' });
  const manifest = {
    schema: 1,
    version,
    commit: source,
    captured: new Date().toISOString(),
    runtime: `Chrome ${browser.version()} · browser viewport emulation`,
    provenance: 'Isolated silent demo. No native device claims.',
    images: [],
  };
  try {
    for (const [device, [width, height]] of Object.entries(devices)) {
      for (const theme of themes) {
        const scale = device === 'mobile' ? 2 : 1;
        const context = await browser.newContext({
          viewport: { width, height },
          deviceScaleFactor: scale,
          reducedMotion: 'reduce',
          colorScheme: theme,
          serviceWorkers: 'block',
        });
        const page = await context.newPage();
        const errors = [];
        page.on('pageerror', (e) => errors.push(e.message));
        await page.addInitScript((color) => {
          localStorage.setItem(
            'aurisail.settings.v2',
            JSON.stringify({ schema: 2, appearance: { theme: color } }),
          );
        }, theme);
        await page.goto(`${url}/#preview`, { waitUntil: 'networkidle' });
        await expect(page.locator('.app')).toHaveAttribute('data-source', 'preview');
        await expect(page.locator('.app')).toHaveAttribute('data-theme', theme);
        for (const target of required.filter((t) => t.device === device && t.theme === theme)) {
          const { feature, path } = target;
          if (feature === 'settings') await page.keyboard.press(',');
          else if (feature !== 'player')
            await page
              .locator('.nav-item')
              .getByText(feature === 'home' ? 'Home' : 'Library', { exact: true })
              .click();
          await expect(page.locator('.app')).toHaveAttribute('data-page', feature);
          await page.mouse.move(0, 0);
          await page.evaluate(async () => {
            await document.fonts.ready;
            await Promise.all(
              [...document.images]
                .filter((el) => el.loading !== 'lazy' || el.complete)
                .map((el) => el.decode()),
            );
          });
          const encoded = await sharp(await page.screenshot({ animations: 'disabled' }))
            .webp({ quality: 88 })
            .toBuffer();
          mkdirSync(directory + path.slice(0, path.lastIndexOf('/')), { recursive: true });
          writeFileSync(directory + path, encoded);
          manifest.images.push({ ...target, platform: 'web', scale, sha256: hash(encoded) });
        }
        assert.deepEqual(errors, []);
        await context.close();
      }
    }
    if (!existsSync('config')) mkdirSync('config');
    writeFileSync(file, `${JSON.stringify(manifest, null, 2)}\n`);
    console.log('Captured', manifest.images.length, 'screens at', source);
  } finally {
    await browser.close();
    await server.close();
  }
}
