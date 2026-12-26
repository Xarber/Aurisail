// SPDX-License-Identifier: AGPL-3.0-only
import type { CSSProperties } from 'react';
export function asset(path: string) {
  return __AS_ASSETS__[path] ?? `/${path}`;
}
export type Styles = CSSProperties & Partial<Record<`--${string}`, string | number>>;
export function Logo({ icon = 'dusk', text = true }: { icon?: string; text?: boolean }) {
  return (
    <span className="brand">
      <img
        data-icon={icon}
        width="40"
        height="40"
        src={asset('aurisail.svg')}
        alt={text ? '' : 'Aurisail'}
      />
      {text && 'Aurisail'}
    </span>
  );
}
export const sourceURL = 'https://github.com/Xarber/Aurisail';
export function saveFile(name: string, data: Blob | string, type = 'application/json') {
  const url = URL.createObjectURL(typeof data === 'string' ? new Blob([data], { type }) : data);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = name;
  anchor.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 15_000);
}
export async function boundedText(file: File, max = 1024 * 1024) {
  if (file.size > max) throw Error('This file is too large to import.');
  return file.text();
}
export function message(e: unknown, fallback = 'This change could not be saved.') {
  return e instanceof Error && e.name === 'Error' && e.message.length < 180 ? e.message : fallback;
}
