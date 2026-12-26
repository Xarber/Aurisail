// SPDX-License-Identifier: AGPL-3.0-only
import { expect, type Page } from '@playwright/test';
import { AxeBuilder } from '@axe-core/playwright';

export function silence(seconds = 31) {
  const n = seconds * 8000 * 2;
  const b = Buffer.alloc(44 + n);
  b.write('RIFF', 0);
  b.writeUInt32LE(36 + n, 4);
  b.write('WAVEfmt ', 8);
  b.writeUInt32LE(16, 16);
  b.writeUInt16LE(1, 20);
  b.writeUInt16LE(1, 22);
  b.writeUInt32LE(8000, 24);
  b.writeUInt32LE(16000, 28);
  b.writeUInt16LE(2, 32);
  b.writeUInt16LE(16, 34);
  b.write('data', 36);
  b.writeUInt32LE(n, 40);
  return b;
}
export function audioFile(name = 'One - Small waves.wav', seconds = 31) {
  return { name, mimeType: 'audio/wav', buffer: silence(seconds) };
}
export function button(page: Page, name: string) {
  return page.getByRole('button', { name, exact: true });
}
export async function a11y(page: Page) {
  await page.evaluate(() => document.fonts.ready);
  const { violations } = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
    .analyze();
  expect(violations.map((v) => [v.id, v.nodes.map((n) => [n.target, n.failureSummary])])).toEqual([]);
}
export async function width(page: Page) {
  const overflow = await page.evaluate(() =>
    Array.from(document.querySelectorAll('body,.app,.workspace,.content,.dialog,.landing,.stage,.mini'))
      .filter((el) => el.clientWidth > 0 && el.scrollWidth > el.clientWidth + 2)
      .map((el) => [el.className, el.clientWidth, el.scrollWidth]),
  );
  expect(overflow).toEqual([]);
}
