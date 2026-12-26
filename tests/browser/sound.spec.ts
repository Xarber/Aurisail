// SPDX-License-Identifier: AGPL-3.0-only
import { expect, test, type Page } from '@playwright/test';
import { a11y, audioFile, button, silence, width } from './helpers.ts';
const click = (p: Page, n: string) => button(p, n).click();
const toggle = (p: Page, name = 'Audio effects') => p.getByRole('switch', { name, exact: true });
const slider = (p: Page, name: string) => p.getByRole('slider', { name, exact: true });
async function open(p: Page) {
  await click(p, 'All pages');
  await click(p, 'Sound desk');
  await expect(p.locator('.eq-path')).toBeVisible();
}
async function set(p: Page, name: string, value: string) {
  await p
    .getByRole('button', { name: `Set exact ${name}` })
    .first()
    .click();
  const field = p.getByRole('spinbutton', { name: `Exact ${name}`, exact: true });
  await field.fill(value);
  await field.press('Enter');
}
async function local(p: Page) {
  await p.goto('/#home');
  await p.locator('.empty-player input[type=file]').first().setInputFiles(audioFile());
  await expect(p.locator('.mini-title')).toBeVisible();
  await open(p);
}
test('real local worklet activation, live edits, pause, bypass, reload and isolation', async ({
  page,
}) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await local(page);
  await expect(toggle(page)).not.toBeChecked();
  await toggle(page).click();
  await expect(page.getByText('Processing', { exact: true })).toBeVisible();
  if (await button(page, 'Play').count()) await click(page, 'Play');
  await page.getByText('Audio diagnostics').click();
  await expect(page.getByText('128 frames')).toBeVisible();
  await expect(page.locator('.rack-level').first()).toContainText('−∞');
  await set(page, 'Post-gain', '-4.1');
  await expect(slider(page, 'Post-gain')).toHaveValue('-4.1');
  await click(page, 'Dynamics');
  await set(page, 'Pitch', '5');
  await expect(page.locator('dl div').filter({ hasText: 'Algorithmic delay' })).toContainText(
    /4[0-9]\.\d+ ms/,
  );
  await click(page, 'Pause');
  await expect(page.locator('.rack-level').first()).toContainText('—');
  await click(page, 'Play');
  await expect(page.locator('.rack-level').first()).toContainText('−∞');
  await toggle(page).click();
  await expect(toggle(page)).not.toBeChecked();
  await toggle(page).click();
  await expect(page.getByText('Processing', { exact: true })).toBeVisible();
  await click(page, 'All pages');
  await click(page, 'Try silent demo');
  await open(page);
  await expect(toggle(page)).toHaveCount(0);
  await set(page, 'Post-gain', '-7');
  await click(page, 'Exit demo');
  await open(page);
  await expect(slider(page, 'Post-gain')).toHaveValue('-4.1');
  await expect(toggle(page)).not.toBeChecked();
  await page.goto('/#audio');
  await page.reload();
  await expect(toggle(page)).not.toBeChecked();
  expect(errors).toEqual([]);
});
test('profiles, output references, portable settings and EQ controls persist without consent', async ({
  page,
}) => {
  await page.goto('/#audio');
  await expect(page.locator('.eq-path')).toBeVisible();
  await a11y(page);
  await slider(page, '25 Hz').press('ArrowUp');
  await expect(slider(page, '25 Hz')).toHaveValue('0.5');
  await click(page, 'Parametric');
  await click(page, 'Add band');
  const handle = page.locator('.eq-handle');
  await handle.press('ArrowUp');
  await expect(slider(page, 'Band gain')).toHaveValue('0.5');
  const rect = await handle.boundingBox();
  if (!rect) throw Error('Missing band');
  await page.mouse.move(rect.x + 13, rect.y + 13);
  await page.mouse.down();
  await page.mouse.move(rect.x + 75, rect.y + 36, { steps: 10 });
  await page.mouse.up();
  expect(Number(await slider(page, 'Frequency').inputValue())).toBeGreaterThan(1000);
  expect(Number(await slider(page, 'Band gain').inputValue())).toBeLessThan(0);
  await click(page, 'Save preset');
  await page.getByLabel('Preset name').fill('Browser reference');
  await click(page, 'Save');
  await click(page, 'Browser reference');
  await page.getByLabel('Output profile').selectOption('Browser reference');
  const download = page.waitForEvent('download');
  await click(page, 'Export current');
  const path = await (await download).path();
  const preset = await import('node:fs/promises').then(async (fs) =>
    JSON.parse(await fs.readFile(path, 'utf8')),
  );
  expect(Object.keys(preset).sort()).toEqual(['name', 'schema', 'settings']);
  expect(preset.settings.enabled).toBe(false);
  expect(preset.settings.equalizer[0]).toBe(0.5);
  await page.reload();
  await click(page, 'Browser reference');
  await expect(page.getByLabel('Output profile')).toHaveValue('Browser reference');
  await click(page, 'Delete Browser reference');
  await click(page, 'Delete preset');
  await expect(page.getByLabel('Output profile')).toHaveCount(0);
  await page
    .getByRole('dialog')
    .locator('input[type=file]')
    .setInputFiles({
      name: 'muted.json',
      mimeType: 'application/json',
      buffer: Buffer.from(
        JSON.stringify({ name: 'Imported', schema: 1, settings: { enabled: true, gain: -8 } }),
      ),
    });
  await click(page, 'Use preset');
  await expect(slider(page, 'Post-gain')).toHaveValue('-8');
  await expect(toggle(page)).not.toBeChecked();
});
test('corrections, rejected filters, impulse file lifetime, dynamics and bounded chain on small layouts', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/#audio');
  await expect(page.locator('.eq-path')).toBeVisible();
  await width(page);
  await a11y(page);
  const correction = page.locator('.correction input[type=file]');
  const file = (text: string) => ({
    name: 'curve.txt',
    mimeType: 'text/plain',
    buffer: Buffer.from(text),
  });
  await correction.setInputFiles(file('GraphicEQ: 20 -4; 200 3; 1000 0; 16000 -3;'));
  await click(page, 'Use correction');
  await expect(page.getByText('4 GraphicEQ points')).toBeVisible();
  await correction.setInputFiles(file('SR_48000: 1,0,0,1.1,0'));
  await expect(page.getByText('Invalid or unstable DDC section.')).toBeVisible();
  await expect(page.getByText('4 GraphicEQ points')).toBeVisible();
  await click(page, 'Dynamics');
  await toggle(page, 'Compressor').click();
  await toggle(page, 'Multiband compander').click();
  await set(page, 'Low ratio', '5.1');
  await expect(slider(page, 'Low ratio')).toHaveValue('5.1');
  await width(page);
  await a11y(page);
  await click(page, 'Space');
  const wav = silence(1);
  wav.writeInt16LE(4096, 44 + 80);
  const input = page.locator('.rack-bank input[type=file]');
  await input.setInputFiles({ name: 'test.wav', mimeType: 'audio/wav', buffer: wav });
  await expect(page.getByText('test.wav')).toBeVisible();
  await input.setInputFiles(audioFile('silent.wav', 1));
  await expect(page.locator('.notice')).toContainText(/silent|energy|no signal/i);
  await expect(page.getByText('test.wav')).toBeVisible();
  await set(page, 'Impulse blend', '40');
  await width(page);
  await a11y(page);
  await click(page, 'Chain');
  await click(page, 'Add effect');
  await page.getByLabel('New effect').selectOption('echo');
  await click(page, 'Add effect');
  await click(page, 'Move step 2 up');
  await expect(page.getByText('1 · Echo')).toBeVisible();
  await click(page, 'Remove step 2');
  await width(page);
  await a11y(page);
  await page.reload();
  await expect(toggle(page)).toBeDisabled();
  await expect(page.getByText(/Choose an impulse under/)).toBeVisible();
  await click(page, 'Space');
  await expect(page.getByText('test.wav')).toHaveCount(0);
  await set(page, 'Impulse blend', '0');
  await expect(toggle(page)).toBeEnabled();
});

test('Sing controls, exact verification, local model download, and offline playback isolation', async ({
  page,
}) => {
  const calls: string[] = [];
  page.on('request', (req) => {
    if (/\/(ort|models)\//.test(req.url())) calls.push(req.url());
  });
  await local(page);
  await click(page, 'Sing');
  await expect(slider(page, 'Vocal level')).toBeDisabled();
  await click(page, 'Mix');
  await set(page, 'Vocal level', '35');
  await set(page, 'Voice position', '-30');
  await page.getByRole('button', { name: /Focus Finer/ }).click();
  await toggle(page).click();
  await expect(page.getByText('Processing', { exact: true })).toBeVisible();
  if (await button(page, 'Play').count()) await click(page, 'Play');
  await page.getByText('Audio diagnostics').click();
  await expect(page.locator('dl div').filter({ hasText: 'Algorithmic delay' })).toContainText(
    /4[0-9]\.\d+ ms/,
  );
  await click(page, 'Instrumental');
  await expect(slider(page, 'Vocal level')).toBeDisabled();
  await expect(slider(page, 'Voice position')).toBeDisabled();
  await click(page, 'Vocals only');
  await expect(slider(page, 'Voice position')).toBeEnabled();
  await click(page, 'Mix');
  await expect(slider(page, 'Vocal level')).toHaveValue('0.35');
  await click(page, 'Pause');
  await toggle(page).click();
  expect(calls).toEqual([]);
  await page.getByText('Model files & verification').click();
  await click(page, 'Verify model');
  await expect(page.getByText(/4,096 predictions match/)).toBeVisible();
  const file = page.waitForEvent('download');
  await click(page, 'Download model');
  const response = await file;
  expect(response.suggestedFilename()).toBe('aurisail-focus-1.onnx');
  const fs = await import('node:fs/promises');
  expect(await fs.readFile(await response.path())).toEqual(
    await fs.readFile('public/models/focus-1.onnx'),
  );
  await page.setViewportSize({ width: 320, height: 680 });
  await width(page);
  await a11y(page);
  await page.reload();
  await click(page, 'Sing');
  await expect(slider(page, 'Voice position')).toHaveValue('-30');
  await expect(toggle(page)).not.toBeChecked();
});
test('tampering stops verification and a model switch cancels async work', async ({ page }) => {
  await page.goto('/#audio');
  await click(page, 'Sing');
  await page.getByText('Model files & verification').click();
  await page.route('**/light-1.onnx', (route) => route.fulfill({ body: Buffer.alloc(562) }));
  await click(page, 'Verify model');
  await expect(page.getByText(/Could not verify the files/)).toBeVisible();
  let release: () => void = () => {};
  const wait = new Promise<void>((ok) => {
    release = ok;
  });
  try {
    await page.route('**/focus-1.onnx', async (route) => {
      await wait;
      await route.abort().catch(() => {});
    });
    await page.getByRole('button', { name: /Focus Finer/ }).click();
    await click(page, 'Verify model');
    await click(page, 'Cancel');
    await expect(page.getByText('Check canceled.')).toBeVisible();
    await click(page, 'Verify model');
    await page.getByRole('button', { name: /Light Lower/ }).click();
    await expect(button(page, 'Verify model')).toBeVisible();
    await expect(page.getByText('Check canceled.')).toHaveCount(0);
  } finally {
    release();
  }
  await page.goto('/#preview');
  await open(page);
  await click(page, 'Sing');
  await page.getByText('Model files & verification').click();
  await expect(button(page, 'Verify model')).toHaveCount(0);
  await expect(button(page, 'Download model')).toHaveCount(0);
});
