// SPDX-License-Identifier: AGPL-3.0-only
import { expect, test, type Page } from '@playwright/test';
import { a11y, audioFile, button, width } from './helpers.ts';
import { library } from '../../packages/shader-engine/library.ts';
const click = (p: Page, name: string) => button(p, name).click();
async function open(p: Page) {
  await click(p, 'Artwork display');
  await click(p, 'Visual studio');
  await expect(p.locator('.viewport-preview .visual-layer')).toHaveAttribute('data-visible', 'true');
}
test('live edits retain working visuals, locate source errors and save a licensed copy', async ({
  page,
}) => {
  await page.goto('/#preview');
  await open(page);
  await expect(page.getByText('Still frame')).toBeVisible();
  await click(page, 'Code');
  const input = page.getByRole('textbox', { name: 'WGSL source' });
  await input.fill('let x: f32 = 0.1;\nreturn x;');
  await expect(page.locator('.preview-error')).toContainText('Last working preview · Line 2');
  await click(page, 'Locate error');
  expect(
    await input.evaluate((e: HTMLTextAreaElement) => e.value.slice(e.selectionStart, e.selectionEnd)),
  ).toBe('return x;');
  await expect(button(page, 'Save a copy')).toBeDisabled();
  await input.fill('return vec3f(uv, 0.7);');
  await expect(page.locator('#code-feedback')).toContainText('Compiled');
  await click(page, 'Save a copy');
  await page.getByLabel('Name', { exact: true }).fill('A draft');
  await page.getByRole('switch', { name: 'Permission to use this code' }).click();
  await expect(page.getByLabel('Effect license')).toBeDisabled();
  await click(page, 'Save');
  await expect(page.getByRole('heading', { name: 'A draft' })).toBeVisible();
  await expect(page.getByText('Original credits')).toBeVisible();
  const out = page.waitForEvent('download');
  await click(page, 'Export saved effect');
  expect((await out).suggestedFilename()).toMatch(/\.aurisail\.json$/);
  await click(page, 'Use on player');
  await click(page, 'View in app');
  await expect(page.locator('.visual-layer[data-surface=player] canvas')).toBeVisible();
  await open(page);
  await click(page, 'Remove effect');
  await click(page, 'Remove from device');
  await expect(page.getByRole('heading', { name: 'A draft' })).toHaveCount(0);
  await click(page, 'Exit demo');
  expect(await page.evaluate(() => localStorage.getItem('aurisail.visuals.v1'))).toBeNull();
});
test('second window, ambient and lyric layers, kinetic text, frame metrics and renderer switch', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/#preview');
  await open(page);
  await click(page, 'Rendering settings');
  await page.getByLabel('Renderer', { exact: true }).selectOption('webgl2');
  await page.getByLabel('Frame limit').selectOption('24');
  await click(page, 'Close');
  await expect(page.locator('.preview-tools')).toContainText('fps');
  await expect(page.locator('.preview-tools')).toContainText('WebGL 2');
  await click(page, 'Pause preview');
  await expect(page.locator('.preview-tools')).toContainText('Still frame');
  await click(page, 'Resume preview');
  await click(page, 'Inspect');
  await expect(page.locator('.inspector')).toContainText('Simulated spectrum');
  await expect(page.locator('.inspector .bins i')).toHaveCount(32);
  const pop = page.waitForEvent('popup');
  await click(page, 'Open live preview window');
  const win = await pop;
  await expect(win.locator('.preview-tools')).toContainText('fps');
  expect(await win.evaluate(() => !window.opener)).toBe(true);
  await click(page, 'Code');
  await page.locator('.code-pane textarea').fill('return bass;');
  await expect(win.locator('.preview-tools')).toContainText('Line 1');
  await win.close();
  await click(page, 'Reset code');
  await click(page, 'Tune');
  await page.getByLabel('Destination').selectOption('lyrics');
  await page.getByRole('switch', { name: 'Lift active words' }).click();
  await click(page, 'Use on lyrics');
  await page.getByLabel('Destination').selectOption('navigation');
  await page.getByRole('switch', { name: 'Shuffle per track' }).click();
  await click(page, 'View in app');
  await expect(page.locator('[data-surface=navigation] canvas')).toBeVisible();
  await click(page, 'Show full player');
  await expect(page.locator('.text-panel [data-surface=lyrics] canvas')).toBeVisible();
  await expect(page.locator('.kinetic')).toBeVisible();
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await expect(page.locator('.kinetic')).toHaveCount(0);
  expect(errors).toEqual([]);
});
test('local graph reads a silent file only with permission and resets on session change', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.goto('/#home');
  await page.locator('.empty-player input[type=file]').first().setInputFiles(audioFile());
  await page.locator('.mini-title').click();
  await click(page, 'Play');
  await open(page);
  const enable = page.getByRole('switch', { name: 'Analyze local files' });
  await expect(enable).toHaveAttribute('aria-checked', 'false');
  await enable.click();
  await expect(enable).toHaveAttribute('aria-checked', 'true');
  await click(page, 'Sounding');
  await click(page, 'Inspect');
  await expect(page.locator('.inspector')).toContainText('Local audio');
  await expect(page.locator('.inspector .bins i[title$="0.000"]')).toHaveCount(32);
  await click(page, 'Tune');
  await enable.click();
  await click(page, 'Inspect');
  await expect(page.locator('.inspector')).toContainText('No spectrum input');
  await click(page, 'Tune');
  await enable.click();
  await click(page, 'Use on player');
  await click(page, 'All pages');
  await page.getByRole('dialog').getByText('Try silent demo').click();
  await click(page, 'Exit demo');
  await click(page, 'All pages');
  await click(page, 'Visual studio');
  await expect(enable).toHaveAttribute('aria-checked', 'false');
  await expect(page.getByRole('heading', { name: 'Sounding' })).toBeVisible();
});
test('compact light studio imports bounded recipes, restores saved state, rejects oversized data', async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 720 });
  await page.goto('/#studio');
  await page.evaluate(() => {
    localStorage.setItem(
      'aurisail.settings.v2',
      JSON.stringify({ schema: 2, appearance: { theme: 'light' } }),
    );
  });
  await page.reload();
  await expect(page.locator('.app')).toHaveAttribute('data-theme', 'light');
  const picker = page.locator('.studio input[type=file]');
  const file = { name: 'visual.json', mimeType: 'application/json' };
  await picker.setInputFiles({ ...file, buffer: Buffer.alloc(16385) });
  await expect(page.getByText('This file is too large to import.')).toBeVisible();
  await picker.setInputFiles({
    ...file,
    buffer: Buffer.from(JSON.stringify({ ...library[1], id: 'imported', name: 'Sea' })),
  });
  await click(page, 'Add effect');
  await click(page, 'Use on player');
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Sea' })).toBeVisible();
  await width(page);
  await a11y(page);
  await click(page, 'Code');
  await width(page);
  await a11y(page);
  await click(page, 'Inspect');
  await width(page);
  await a11y(page);
});
