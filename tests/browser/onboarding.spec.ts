// SPDX-License-Identifier: AGPL-3.0-only
import { test, expect } from '@playwright/test';
import { button, a11y, width } from './helpers.ts';
test('web tour is optional, uses real screen captures, acknowledges once, returns and replays', async ({
  page,
}) => {
  await page.goto('/');
  await button(page, 'Open web app').first().click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toContainText('Meet your player');
  await expect(dialog.locator('img[alt*=content]')).toHaveAttribute('src', /desktop\/player-dark/);
  await expect
    .poll(() =>
      dialog.locator('img[alt*=content]').evaluate((img) => (img as HTMLImageElement).naturalWidth),
    )
    .toBe(1440);
  await a11y(page);
  await button(page, 'Continue').click();
  await button(page, 'Back').click();
  await button(page, 'Continue').click();
  await button(page, 'Continue').click();
  await dialog.getByLabel('Appearance').selectOption('light');
  await button(page, 'Get started').click();
  await expect(dialog).toHaveCount(0);
  await page.reload();
  await expect(page.locator('.app')).toHaveAttribute('data-theme', 'light');
  await expect(dialog).toHaveCount(0);
  await button(page, 'Settings').click();
  await button(page, 'Replay introduction').click();
  await expect(dialog).toContainText('Meet your player');
  await button(page, 'Skip').click();
  await button(page, 'About Aurisail').click();
  await button(page, 'Open app').click();
  await expect(page.locator('.app')).toBeVisible();
  await expect(dialog).toHaveCount(0);
});
test('mobile tour and short screen keyboard access', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 570 });
  await page.goto('/');
  await button(page, 'Open app').click();
  await expect(page.getByRole('dialog').locator('img[alt*=content]')).toHaveAttribute(
    'src',
    /mobile\/player-dark/,
  );
  await width(page);
  await button(page, 'Continue').click();
  await page.setViewportSize({ width: 740, height: 295 });
  await button(page, 'Skip').focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  expect(await page.evaluate(() => localStorage.getItem('aurisail.welcome'))).toBe('1');
});
