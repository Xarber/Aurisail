// SPDX-License-Identifier: AGPL-3.0-only
import { test, expect, type Page } from '@playwright/test';
import { writeFile } from 'node:fs/promises';
import { audioFile, a11y, button, width, silence } from './helpers.ts';
const open = async (page: Page) => {
  await button(page, 'More · Small waves').first().click();
  await button(page, 'Artwork & logos').click();
};
async function choose(page: Page, path: string) {
  await page.locator('.dialog input[type=file]').setInputFiles(path);
  await expect(page.locator('.proof')).toHaveCount(1);
  await button(page, 'Save edition').click();
  await expect(button(page, 'Done')).toBeVisible();
}
const picture = (p: Page) => p.locator('.record-surface .edition-image');
test('real video loop is muted, scoped and replaced by its poster under reduced motion', async ({
  page,
}, info) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  const path = info.outputPath('One - Small waves.wav');
  await writeFile(path, silence());
  await page.goto('/#home');
  const load = async () => {
    await page.locator('.empty-player input[type=file]').first().setInputFiles(path);
    await page.locator('.mini-title').click();
  };
  await load();
  await open(page);
  await choose(page, 'public/art/pale.webp');
  await choose(page, 'tests/fixtures/loop.mp4');
  await expect(page.locator('.edition-card')).toHaveCount(2);
  await a11y(page);
  await button(page, 'Done').click();
  const video = picture(page).locator('video');
  await expect
    .poll(() =>
      video.evaluate(
        (v: HTMLVideoElement) =>
          v.muted && v.defaultMuted && v.volume === 0 && !v.paused && v.currentTime > 0,
      ),
    )
    .toBe(true);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await expect(video).toHaveCount(0);
  await expect(picture(page).locator('img')).toBeVisible();
  await page.reload();
  await load();
  await expect(picture(page).locator('img')).toBeVisible();
  await open(page);
  await button(page, 'pale').click();
  await expect(button(page, 'pale')).toHaveAttribute('aria-pressed', 'true');
  await button(page, 'Delete loop').click();
  await button(page, 'Delete edition').click();
  await expect(page.locator('.edition-card')).toHaveCount(1);
  await button(page, 'Done').click();
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await expect(picture(page).locator('img')).toHaveJSProperty('naturalWidth', 1254);
  await expect(video).toHaveCount(0);
  await button(page, 'Minimize player').click();
  await expect(page.locator('.mini .edition-image img')).toBeVisible();
  await button(page, 'Settings').click();
  await page.getByRole('searchbox').fill('editions');
  await page.getByRole('switch', { name: 'Use thumbnails only' }).click();
  await page.locator('.mini-title').click();
  await expect(picture(page).locator('img')).toHaveJSProperty('naturalWidth', 192);
});
test('static artist logo editor removes edges, recolors, reopens and rejects unsuitable contents', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/#home');
  await page
    .locator('.empty-player input[type=file]')
    .first()
    .setInputFiles([audioFile(), audioFile('One - Night.wav')]);
  await page.locator('.mini-title').click();
  await open(page);
  const input = page.locator('.dialog input[type=file]');
  await input.setInputFiles({
    name: 'invalid.png',
    buffer: Buffer.from('<svg xmlns="https://invalid/"/>'),
    mimeType: 'image/png',
  });
  await expect(page.locator('.notice')).toContainText('Use a valid PNG');
  await page.getByLabel('Apply artwork to').selectOption('artist-logo');
  await input.setInputFiles('tests/fixtures/loop.mp4');
  await expect(page.locator('.notice')).toContainText('still logo');
  await input.setInputFiles('public/icons/192.png');
  const toggle = (name: string) => page.getByRole('switch', { name, exact: true });
  await toggle('Remove background').click();
  await toggle('Recolor').click();
  await page.getByLabel('Edition name').fill('Harbor');
  await expect(page.getByLabel('Logo color')).toHaveValue('#ff9669');
  await width(page);
  await a11y(page);
  await button(page, 'Save edition').click();
  await button(page, 'Edit Harbor').click();
  await expect(toggle('Recolor')).toHaveAttribute('aria-checked', 'true');
  await button(page, 'Cancel').click();
  await button(page, 'Done').click();
  await expect(page.locator('.record-column .artist-mark')).toBeVisible();
  await button(page, 'Next').click();
  await expect(page.locator('.song-name')).toContainText('Night');
  await expect(page.locator('.record-column .artist-mark')).toBeVisible();
  await page.locator('.song-name').getByRole('button', { name: 'One', exact: true }).click();
  await expect(page.locator('.entity.artist .artist-mark')).toBeVisible();
  await width(page);
});
test('slide the sleeve, turn to seek, switch to CD and navigate by keyboard', async ({ page }) => {
  await page.goto('/#preview');
  await button(page, 'Artwork display').click();
  await button(page, 'Vinyl').click();
  await button(page, 'Inspect vinyl').click();
  const disc = page.locator('.platter-seek');
  const box = await disc.boundingBox();
  if (!box) throw Error('Missing turntable');
  const { x, y, width: w, height: h } = box;
  await page.mouse.move(x + 0.8 * w, y + h / 2);
  await page.mouse.down();
  await page.mouse.move(x + 0.5 * w, y + h * 0.8, { steps: 10 });
  await page.mouse.up();
  await expect(page.getByRole('slider', { name: 'Playback position' })).toHaveAttribute(
    'aria-valuetext',
    /^0:07 /,
  );
  await button(page, 'Artwork display').click();
  await button(page, 'Compact disc').click();
  await button(page, 'Inspect compact disc').click();
  const input = page.getByRole('slider', { name: 'Turn disc to seek' });
  await input.focus();
  await page.keyboard.press('ArrowRight');
  await expect(page.getByRole('slider', { name: 'Playback position' })).toHaveAttribute(
    'aria-valuetext',
    /^0:0[89] /,
  );
  await width(page);
  await a11y(page);
  await button(page, 'Close case').click();
  await expect(input).toHaveCount(0);
});
