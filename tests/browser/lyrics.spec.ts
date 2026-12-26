// SPDX-License-Identifier: AGPL-3.0-only
import { expect, test, type Page } from '@playwright/test';
import { audioFile, a11y, button, width } from './helpers.ts';
async function at(page: Page, ms: number, duration = 31000) {
  const slider = page.getByRole('slider', { name: 'Playback position' });
  await expect
    .poll(async () => Math.round(Number(await slider.getAttribute('value')) * duration))
    .toBe(ms);
}
async function local(page: Page) {
  await page.goto('/#home');
  const files = [audioFile(), audioFile('Two - Dusk.wav')];
  await page.locator('.empty-player input[type=file]').first().setInputFiles(files);
  await page.locator('.mini-title').click();
  await expect(button(page, 'Play')).toBeVisible();
}
test('TTML, overlapping voices, ruby, advance, export and stored text restore across tracks', async ({
  page,
}) => {
  await local(page);
  await page.locator('.no-lines input[type=file]').setInputFiles('tests/fixtures/dunes.ttml');
  await button(page, 'Save text').click();
  await expect(page.locator('ruby rt').first()).toHaveText('そら');
  await expect(page.locator('.line-text').first()).toContainText('Look at the sky');
  await page.locator('.voice-duet button').click();
  await expect(page.locator('.lyric-line.singing')).toHaveCount(2);
  await at(page, 2300);
  await button(page, 'Text settings').click();
  await button(page, '+50').click();
  await page.getByLabel('Translation language', { exact: true }).selectOption('it');
  const dl = page.waitForEvent('download');
  await button(page, 'Export JSON').click();
  expect((await dl).suggestedFilename()).toBe('aurisail-text.json');
  await a11y(page);
  await button(page, 'Close').click();
  await page.getByText('Passi sulla sabbia').click();
  await at(page, 2250);
  await button(page, 'Next').click();
  await expect(page.locator('.song-name')).toContainText('Dusk');
  await expect(page.locator('.line-text')).toHaveCount(0);
  await button(page, 'Previous').click();
  await expect(page.getByText('Passi sulla sabbia')).toBeVisible();
  await button(page, 'Text settings').click();
  await expect(page.getByLabel('Timing advance', { exact: true })).toHaveValue('50');
  await button(page, 'Delete stored Local file').click();
  await button(page, 'Delete from device').click();
  await button(page, 'Close').click();
  await expect(page.locator('.no-lines')).toBeVisible();
});
test('scroll reset, annotation, full view, detached captions, compact mode and isolated demo exit', async ({
  page,
}) => {
  await page.goto('/#preview');
  await button(page, 'Read annotation').click();
  await expect(page.getByRole('dialog')).toContainText('This original text');
  await button(page, 'Close').click();
  await page.locator('.line-scroll').focus();
  await page.keyboard.press('PageDown');
  await button(page, 'Follow playback').click();
  await button(page, 'Full lyrics').click();
  await expect(page.locator('.text-theatre')).toBeVisible();
  await a11y(page);
  await page.locator('button[title="Return to player"]').click();
  const popup = page.waitForEvent('popup');
  await button(page, 'Detach lyrics').click();
  const win = await popup;
  expect(await win.evaluate(() => !window.opener)).toBe(true);
  await win.locator('.line-text').nth(1).click();
  await at(page, 5600, 232000);
  await button(page, 'Next').click();
  await expect(win.locator('h2')).toHaveText('Pale Signals');
  await win.close();
  await button(page, 'Text settings').click();
  await page.getByLabel('Display', { exact: true }).selectOption('compact');
  await button(page, 'Close').click();
  await expect(page.locator('.record-column .line-text')).toHaveCount(1);
  await button(page, 'About Aurisail').click();
  await button(page, 'Open app').first().click();
  await expect(page.locator('.app')).toHaveAttribute('data-source', 'local');
});
test('AMLL interaction, click-to-seek, cleanup, and readable reduced-motion alternative', async ({
  page,
}) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.goto('/#preview');
  await button(page, 'Text settings').click();
  await page.getByLabel('Renderer', { exact: true }).selectOption('amll');
  await button(page, 'Close').click();
  const lines = page.locator('[data-amll-role=line-wrapper]');
  await lines.filter({ hasText: 'to let' }).first().click();
  await at(page, 5600, 232000);
  await lines.filter({ hasText: 'loose' }).first().click();
  await at(page, 16800, 232000);
  await button(page, 'Next').click();
  await expect(page.locator('.amll-mount')).toContainText('水面');
  await button(page, 'Previous').click();
  await expect(page.locator('.amll-lyric-player')).toHaveCount(1);
  await button(page, 'Play').click();
  await expect(button(page, 'Pause')).toBeVisible();
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await expect(page.locator('.amll-mount')).toHaveCount(0);
  await button(page, 'Pause').click();
  expect(errors).toEqual([]);
});
test('open once RTL and short viewport, reject invalid imports', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 680 });
  await local(page);
  const load = page.locator('.no-lines input[type=file]');
  await load.setInputFiles({
    name: 'invalid.ttml',
    mimeType: 'application/xml',
    buffer: Buffer.from('<!DOCTYPE xml><tt/>'),
  });
  await expect(page.locator('.notice')).toBeVisible();
  await load.setInputFiles({
    name: 'story.lrc',
    mimeType: 'text/plain',
    buffer: Buffer.from('[00:01.00]مساء الخير\n[00:03.00]يطلع القمر'),
  });
  await page.getByLabel('Save on this device', { exact: true }).click();
  await button(page, 'Open once').click();
  await expect(page.locator('.lines-text').first()).toHaveAttribute('dir', 'rtl');
  await page.locator('.line-text').first().click();
  await at(page, 1000);
  await width(page);
  await a11y(page);
  await button(page, 'Next').click();
  await button(page, 'Previous').click();
  await expect(page.locator('.no-lines')).toBeVisible();
});
test('a session provider sends only selected metadata, translation needs a separate action and permissions expire on reload', async ({
  page,
}) => {
  const calls: Record<string, unknown>[] = [];
  await page.route('https://words.invalid/api', async (route) => {
    const request = route.request();
    const headers = {
      'access-control-allow-origin': 'http://127.0.0.1:5183',
      'access-control-allow-headers': 'Content-Type',
      'access-control-allow-methods': 'POST, OPTIONS',
    };
    if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers });
    expect(request.headers().cookie).toBeUndefined();
    expect(request.headers().authorization).toBeUndefined();
    expect(request.headers().referer).toBeUndefined();
    const params = request.postDataJSON();
    calls.push(params);
    await route.fulfill({
      headers,
      json:
        params.method === 'lookup'
          ? {
              document: '[00:00.25]We follow the tide.',
              format: 'lrc',
              credit: 'Original test',
              license: 'Aurisail fixture',
              allowTranslate: true,
            }
          : { lines: ['Seguiamo la marea.'], credit: 'Aurisail translation' },
    });
  });
  await local(page);
  await button(page, 'Text settings').click();
  expect(calls).toEqual([]);
  await page.locator('.endpoint').first().locator('summary').click();
  await page.getByLabel('Provider URL').first().fill('https://words.invalid/api');
  await button(page, 'Allow lookups').click();
  await page.getByLabel('Translation language', { exact: true }).selectOption('it');
  await button(page, 'Translate').click();
  expect(calls).toEqual([
    {
      version: 1,
      method: 'lookup',
      title: 'Small waves',
      artist: 'One',
      duration: 31000,
      kind: 'local',
    },
  ]);
  await button(page, 'Send text').click();
  await expect(page.getByText('Seguiamo la marea.')).toHaveCount(1);
  expect(calls[1]).toEqual({
    version: 1,
    method: 'translate',
    language: 'it',
    lines: ['We follow the tide.'],
  });
  await expect(button(page, 'Export JSON')).toHaveCount(0);
  await page.reload();
  await local(page);
  await expect(page.locator('.no-lines')).toBeVisible();
  expect(calls).toHaveLength(2);
});
