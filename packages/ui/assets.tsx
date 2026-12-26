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
type Exporter = (name: string, blob: Blob) => Promise<boolean>;
let writer: Exporter | undefined;
export function configureExports(exporter: Exporter) {
  writer = exporter;
}
export async function saveFile(name: string, data: Blob | string, type = 'application/json') {
  const blob = typeof data === 'string' ? new Blob([data], { type }) : data;
  if (writer) return writer(name, blob);
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = name;
  anchor.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 15_000);
  return true;
}
export async function boundedText(file: File, max = 1024 * 1024) {
  if (file.size > max) throw Error('This file is too large to import.');
  return file.text();
}
export function message(e: unknown, fallback = 'This change could not be saved.') {
  return e instanceof Error && e.name === 'Error' && e.message.length < 180 ? e.message : fallback;
}
