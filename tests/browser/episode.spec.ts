// SPDX-License-Identifier: AGPL-3.0-only
import { expect, test } from '@playwright/test';
import { audioFile, a11y, button, width } from './helpers.ts';
test('chapter import, seek, bookmark, optional pitch link, local summary and deletion', async ({
  page,
}) => {
  await page.goto('/#home');
  await page
    .locator('.empty-player input[type=file]')
    .last()
    .setInputFiles(audioFile('On foot - The harbor.wav'));
  await page.locator('.mini-title').click();
  await expect(button(page, 'Transcript')).toBeVisible();
  await button(page, 'Audio output').click();
  const pitch = page.getByRole('switch', { name: 'Pitch follows speed' });
  await pitch.click();
  await expect(pitch).toHaveAttribute('aria-checked', 'true');
  await button(page, 'Close').click();
  await button(page, 'Chapters').click();
  await page.locator('.dialog input[type=file]').setInputFiles({
    name: 'index.json',
    mimeType: 'application/json',
    buffer: Buffer.from(
      JSON.stringify({
        version: '1.2.0',
        chapters: [
          { startTime: 0, title: 'Start' },
          { startTime: 6.25, title: 'Around the pier' },
          { startTime: 13, title: 'Hidden detail', toc: false },
        ],
      }),
    ),
  });
  await button(page, 'Save chapters').click();
  await expect(page.locator('.chapter-mark')).toHaveCount(2);
  await page.getByText('Around the pier').click();
  await expect(page.getByRole('slider', { name: 'Playback position' })).toHaveAttribute(
    'aria-valuetext',
    /^0:06 /,
  );
  await button(page, 'Forward 15 seconds').click();
  await button(page, 'Chapters').click();
  await button(page, 'Mark position').click();
  await page.getByLabel('Chapter title').fill('Toward the ferry');
  await button(page, 'Save marker').click();
  await expect(page.locator('.chapter-mark')).toHaveCount(3);
  await button(page, 'Episode details').click();
  await expect(page.locator('.episode-page')).toBeVisible();
  await expect(page.locator('.chapter-mark')).toHaveCount(3);
  await page.locator('.episode-page').getByRole('button', { name: 'More · The harbor' }).click();
  await button(page, 'Edit local details').click();
  await page.getByLabel('Album or show').fill('Ferry tales');
  await page.getByLabel('Episode summary').fill('A walk past the old boats in the harbor.');
  await button(page, 'Save').click();
  await expect(page.locator('.episode-summary')).toContainText('old boats');
  await button(page, 'Delete chapter · Toward the ferry').click();
  await button(page, 'Delete marker').click();
  await expect(page.locator('.chapter-mark')).toHaveCount(2);
  await a11y(page);
  await width(page);
  await button(page, 'Ferry tales').first().click();
  await expect(page.locator('.entity')).toContainText('Ferry tales');
});
test('holding a playing local file accelerates and reliably returns to the selected rate', async ({
  page,
}) => {
  await page.goto('/#home');
  await page.locator('.empty-player input[type=file]').first().setInputFiles(audioFile());
  await page.locator('.mini-title').click();
  await button(page, 'Play').click();
  const speed = page.getByLabel('Playback speed');
  await speed.selectOption('1.25');
  await page.locator('.record-surface').hover();
  await page.mouse.down();
  await expect(speed).toHaveValue('2');
  await page.mouse.up();
  await expect(speed).toHaveValue('1.25');
  await button(page, 'Pause').click();
  await expect(button(page, 'Play')).toBeVisible();
});
