// SPDX-License-Identifier: AGPL-3.0-only
import { test, expect } from '@playwright/test';
import { a11y, button, width } from './helpers.ts';

test('desktop view with simulated private driver checks permission, isolation, live control and revocation', async ({
  page: p,
}) => {
  await p.goto('/tests/fixtures/devices.html');
  const click = (label: string) => button(p, label).click();
  const pick = (name: string, index: number) =>
    p.getByRole('combobox', { name }).selectOption(String(index));
  await click('Application audio');
  await pick('Playback source', 0);
  await pick('Listening output', 1);
  await expect(p.getByText('Choose an output at the same sample rate.')).toBeVisible();
  await pick('Listening output', 2);
  await p.getByText('Output profile', { exact: true }).click();
  await click('Save current');
  await expect(button(p, 'Load settings')).toBeVisible();
  await click('Forget');
  await click('Remove assignment');
  await p.getByText('Output profile', { exact: true }).click();
  const enable = button(p, 'Review and start');
  await p.getByRole('checkbox', { name: /I have permission/ }).check();
  await expect(enable).toBeDisabled();
  await p.getByRole('checkbox', { name: /Only this application/ }).check();
  await p.getByRole('switch', { name: 'Visual analysis' }).click();
  await expect(enable).toBeEnabled();
  await a11y(p);
  await width(p);
  await enable.click();
  await expect(p.locator('.rack-banner')).toContainText('Headphones');
  await expect(button(p, 'Stop application audio')).toBeVisible();
  await p.getByText('Audio diagnostics').click();
  await expect(p.locator('dl div').filter({ hasText: 'Discontinuities' })).toContainText('2');
  await p.getByRole('slider', { name: 'Post-gain', exact: true }).press('ArrowLeft');
  await expect(p.locator('body')).toHaveAttribute('data-adjust', '1');
  await click('Stop analysis');
  await click('Reset buffers');
  await expect(p.locator('body')).toHaveAttribute('data-revoke-analysis', '1');
  await a11y(p);
  await width(p);
  await click('Settings');
  await click('Stop application audio');
  await expect(p.locator('body')).toHaveAttribute('data-stop', '1');
  await expect(button(p, 'Stop application audio')).toHaveCount(0);
});
test('compact device refresh removes grants, web and silent demo never get device controls', async ({
  page: p,
}) => {
  await p.setViewportSize({ width: 355, height: 600 });
  await p.goto('/tests/fixtures/devices.html');
  await button(p, 'Application audio').click();
  await p.getByRole('combobox', { name: 'Playback source' }).selectOption('0');
  await p.getByRole('combobox', { name: 'Listening output' }).selectOption('2');
  await p.getByRole('checkbox').first().check();
  await width(p);
  await a11y(p);
  await button(p, 'Refresh devices').click();
  await expect(p.getByRole('combobox', { name: 'Playback source' })).toHaveValue('');
  await expect(p.getByRole('checkbox')).toHaveCount(0);
  await button(p, 'Cancel').click();
  await expect(p.locator('body')).not.toHaveAttribute('data-begin', '1');
  await p.goto('/#audio');
  await expect(p.getByRole('heading', { name: 'Sound desk' })).toBeVisible();
  await expect(button(p, 'Application audio')).toHaveCount(0);
  await p.goto('/#preview');
  await p.reload();
  await button(p, 'All pages').click();
  await button(p, 'Sound desk').click();
  await expect(p.locator('.rack-banner')).toContainText('Silent demo');
  await expect(button(p, 'Application audio')).toHaveCount(0);
});
