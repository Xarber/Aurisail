// SPDX-License-Identifier: AGPL-3.0-only
import { maxMs } from './model.ts';
export function parseTime(value: string) {
  const v = value.trim().replace(',', '.');
  const offset = /^(\d+(?:\.\d+)?)(ms|s|m|h)$/.exec(v);
  const clock = /^(?:(\d{1,3}):)?(\d{1,5}):(\d{1,2})(?:\.(\d{1,6}))?$/.exec(v);
  let t = NaN;
  if (offset) {
    t =
      Number(offset[1]) *
      (offset[2] === 'ms' ? 1 : offset[2] === 's' ? 1000 : offset[2] === 'm' ? 60000 : 3600000);
  } else if (clock && +String(clock[3]) < 60 && (!clock[1] || Number(clock[2]) < 60)) {
    t =
      ((Number(clock[1] ?? 0) * 60 + Number(clock[2])) * 60 +
        Number(clock[3]) +
        Number(`0.${clock[4] ?? '0'}`)) *
      1000;
  }
  if (!Number.isFinite(t) || t < 0 || t > maxMs)
    throw Error('Unsupported or invalid timestamp. Use minutes and seconds, or explicit time units.');
  return Math.round(t);
}
