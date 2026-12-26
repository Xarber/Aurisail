// SPDX-License-Identifier: AGPL-3.0-only
import { expect, test } from '@playwright/test';
import { audioFile, a11y, button, width } from './helpers.ts';
test('landing demo, real preview clock, queue navigation, isolated state and return', async ({
  page,
}) => {
  await page.goto('/');
  await button(page, 'Next preview').click();
  await expect(page.locator('.track-info')).toContainText('Pale Signals');
  await button(page, 'Play preview').click();
  await expect(button(page, 'Pause preview')).toBeVisible();
  await a11y(page);
  await button(page, 'Try the demo').click();
  await expect(page.locator('.app')).toHaveAttribute('data-source', 'preview');
  await button(page, 'Play').click();
  await expect(button(page, 'Pause')).toBeVisible();
  await button(page, 'Next').click();
  await expect(page.locator('.song-name')).toContainText('Pale Signals');
  await page.locator('.song-name .like').click();
  await page.locator('.nav-item').first().click();
  await expect(page.locator('.mini')).toContainText('Pale Signals');
  await page.locator('.mini-title').click();
  await button(page, 'Settings').click();
  await button(page, 'AMOLED').click();
  await expect(page.locator('.app')).toHaveAttribute('data-theme', 'black');
  await button(page, 'Exit demo').click();
  await expect(page.locator('.app')).toHaveAttribute('data-source', 'local');
  await expect(page.locator('.app')).toHaveAttribute('data-theme', 'dark');
  expect(
    await page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('aurisail.'))),
  ).toEqual([]);
  await button(page, 'About Aurisail').click();
  await expect(page.locator('.landing')).toBeVisible();
});
test('real browser opens silent local WAVs, preserves saved items, and supports playlist actions', async ({
  page,
}) => {
  const requests: string[] = [];
  page.on('request', (req) => {
    if (
      !req.url().startsWith('blob:') &&
      !req.url().startsWith('data:') &&
      !req.url().startsWith('http://127.0.0.1:5183')
    )
      requests.push(req.url());
  });
  await page.goto('/#home');
  await page
    .locator('.empty-player input[type=file]')
    .first()
    .setInputFiles([audioFile(), audioFile('Two - New waves.wav')]);
  await expect(page.locator('.tracks .track-row')).toHaveCount(2);
  await page.locator('.track-row .track-main').first().click();
  await expect(button(page, 'Pause')).toBeVisible();
  await page.getByLabel('Playback speed').selectOption('1.5');
  await button(page, 'Pause').click();
  await button(page, 'Favorite · Small waves').first().click();
  await button(page, 'More · Small waves').first().click();
  await button(page, 'Edit local details').click();
  await page.getByLabel('Title', { exact: true }).fill('Evening');
  await page.getByLabel('Album or show').fill('Drift');
  await button(page, 'Save').click();
  await expect(page.locator('.song-name')).toContainText('Evening');
  await button(page, 'More · Evening').first().click();
  await button(page, 'New playlist').click();
  await page.getByLabel('Playlist name').fill('Desk');
  await button(page, 'Create playlist').click();
  await expect(page.locator('.entity')).toContainText('Desk');
  await expect(page.locator('.tracks .track-row')).toHaveCount(1);
  await page.getByRole('searchbox').fill('other');
  await expect(page.locator('.tracks .track-row')).toHaveCount(0);
  const data = await page.evaluate(() => localStorage.getItem('aurisail.library.v1'));
  expect(JSON.parse(data ?? '{}').likes).toHaveLength(1);
  expect(data).not.toContain('blob:');
  expect(requests).toEqual([]);
  await page.reload();
  await expect(page.locator('.empty-player')).toBeVisible();
  expect(await page.evaluate(() => localStorage.getItem('aurisail.library.v1'))).toEqual(data);
});
test('episode seeking, rate, timer and guarded shortcuts', async ({ page }) => {
  await page.goto('/#preview');
  await expect(page.locator('.song-name')).toContainText('Slow Current');
  await page.keyboard.press('[');
  await expect(page.locator('.song-name')).toContainText('Cities after dusk');
  await button(page, 'Forward 15 seconds').click();
  await expect(page.getByRole('slider', { name: 'Playback position' })).toHaveAttribute(
    'aria-valuetext',
    /^0:15/,
  );
  await button(page, 'Back 15 seconds').click();
  await page.getByLabel('Playback speed').selectOption('2');
  await button(page, 'Sleep timer').click();
  await page.getByLabel('Custom minutes').fill('3');
  await button(page, 'Set minutes').click();
  await button(page, 'Cancel or change sleep timer').click();
  await page.getByRole('button', { name: /Cancel timer/ }).click();
  await page.keyboard.press('/');
  await page.getByRole('searchbox').fill('a,f/[b]');
  await page.keyboard.press('m');
  await expect(page.getByRole('searchbox')).toHaveValue('a,f/[b]m');
});
test('editable and recoverable preferences, menu fallback and denied imports', async ({ page }) => {
  await page.goto('/#settings');
  await button(page, 'Light').click();
  await page.getByRole('searchbox').fill('tabs');
  await button(page, 'Edit tabs').click();
  await page.getByLabel('Label 1').fill('Browse');
  await button(page, 'Move down home').click();
  await button(page, 'Save').click();
  await expect(page.locator('.nav-item').nth(1)).toHaveText('Browse');
  await page.reload();
  await expect(page.locator('.app')).toHaveAttribute('data-theme', 'light');
  await expect(page.locator('.nav-item').nth(1)).toHaveText('Browse');
  await page
    .locator('input[accept*="json"]')
    .first()
    .setInputFiles({
      name: 'invalid.json',
      mimeType: 'application/json',
      buffer: Buffer.from('{"schema":999}'),
    });
  await expect(page.getByRole('status')).toContainText('Unsupported settings');
  await button(page, 'All pages').click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await a11y(page);
});
test('isolated Spicetify menu lifecycle and capability restrictions', async ({ page }) => {
  await page.goto('/tests/fixtures/extension.html');
  const controls = button(page, 'Aurisail');
  await expect(controls).toHaveCount(2);
  await controls.first().click();
  await expect(page.locator('#count')).toHaveText('4');
  await expect(button(page, 'Next')).toBeDisabled();
  await button(page, 'Play').click();
  await expect(page.locator('#calls')).toHaveText('1');
  await button(page, 'Return to Spotify').click();
  await expect(page.locator('#count')).toHaveText('0');
  await controls.last().click();
  await expect(page.locator('.app')).toHaveAttribute('data-source', 'spotify');
  await button(page, 'Home').click();
  await button(page, 'Open in Spotify').click();
  await expect(page).toHaveTitle('/');
  await expect(page.locator('#count')).toHaveText('0');
  await button(page, 'Remove extension').click();
  await expect(controls).toHaveCount(0);
});
for (const [w, h] of [
  [320, 568],
  [844, 390],
  [1440, 900],
] as const) {
  test(`no horizontal overflow and semantic landmarks at ${w}`, async ({ page }) => {
    await page.setViewportSize({ width: w, height: h });
    await page.goto('/');
    await expect(page.locator('.landing')).toBeVisible();
    await width(page);
    await button(page, 'Try the demo').click();
    await expect(page.locator('.app')).toBeVisible();
    await width(page);
    if (w !== 844) await a11y(page);
    for (const label of ['Home', 'Search', 'Library', 'Queue']) {
      await page.locator('.tabs').getByRole('button', { name: label }).click();
      await width(page);
      if (w === 1440) await a11y(page);
    }
  });
}

test('web history navigates in place and switches data sources on hash links', async ({ page }) => {
  await page.goto('/#home');
  await page
    .locator('.empty-player input[type=file]')
    .first()
    .setInputFiles(audioFile('Sensitive Artist - Hidden track.wav'));
  await button(page, 'Settings').click();
  await expect(page).toHaveURL(/#settings$/);
  await page.goBack();
  await expect(page.locator('.tracks .track-row')).toHaveCount(1);
  await page.goForward();
  await expect(page.getByRole('heading', { name: 'Settings', exact: true })).toBeVisible();
  await page.goto('/#preview');
  await expect(page.locator('.app')).toHaveAttribute('data-source', 'preview');
  await expect(page.getByText('Hidden track', { exact: true })).toHaveCount(0);
  await page.goto('/#library');
  await expect(page.locator('.app')).toHaveAttribute('data-source', 'local');
  await expect(page.locator('.tracks .track-row').first()).toContainText('Hidden track');
  expect(await page.evaluate(() => location.hash + JSON.stringify(history.state))).not.toMatch(
    /Sensitive|Hidden|file:/,
  );
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Library', exact: true })).toBeVisible();
});
