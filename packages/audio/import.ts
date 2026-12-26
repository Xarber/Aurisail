// SPDX-License-Identifier: AGPL-3.0-only
import {
  audioSettings,
  band,
  ddcRow,
  named,
  portable,
  type Band,
  type Preset,
  type Sound,
} from './model.ts';
export function readPreset(text: string): Preset {
  try {
    if (new TextEncoder().encode(text).length > 131072) throw Error();
    const p = portable.parse(JSON.parse(text));
    return named(p.name, p.settings);
  } catch {
    throw Error('Choose a version 1 Aurisail preset up to 128 KiB.');
  }
}
function number(text: string | undefined) {
  if (!text || !/^[-+]?(?:\d+(?:\.\d*)?|\.\d+)(?:[Ee][-+]?\d{1,3})?$/.test(text.trim()))
    throw Error('Invalid number in correction file.');
  return Number(text);
}
function ddc(text: string): Sound['correction'] {
  const rows = {
    hz44100: [] as ReturnType<typeof ddcRow.parse>[],
    hz48000: [] as ReturnType<typeof ddcRow.parse>[],
  };
  for (const row of text.split('\n')) {
    const m = /^SR_(44100|48000)\s*:\s*(.+)$/i.exec(row);
    if (!m) throw Error('Use SR_44100 or SR_48000 rows.');
    const target = m[1] === '44100' ? rows.hz44100 : rows.hz48000;
    const values = m[2]?.split(',') ?? [];
    if (!values.at(-1)?.trim()) values.pop();
    if (target.length || !values.length || values.length % 5 || values.length > 240)
      throw Error('Use one row per rate with 5 coefficients per filter.');
    for (let i = 0; i < values.length; i += 5) {
      const result = ddcRow.safeParse(values.slice(i, i + 5).map(number));
      if (!result.success) throw Error('Invalid or unstable DDC section.');
      target.push(result.data);
    }
  }
  return { kind: 'ddc', ...rows };
}
const supported = new Map<string, Band['curve']>([
  ['PK', 'peak'],
  ['PEQ', 'peak'],
  ['LS', 'lowShelf'],
  ['LSC', 'lowShelf'],
  ['HS', 'highShelf'],
  ['HSC', 'highShelf'],
  ['HP', 'highPass'],
  ['LP', 'lowPass'],
  ['NO', 'notch'],
]);
function parametric(rows: string[]) {
  const bands: Band[] = [];
  const seen = new Set<string>();
  let preGain: number | undefined;
  for (const row of rows) {
    const pre = /^Preamp:\s*([^\s]+)\s+dB$/i.exec(row);
    if (pre) {
      if (preGain !== undefined) throw Error('Only one preamp is supported.');
      preGain = number(pre[1]);
      continue;
    }
    if (/^Filter\s+\d+:\s*OFF(?:\s|$)/i.test(row)) continue;
    const m =
      /^Filter\s+(\d{1,4}):\s*ON\s+([a-z]+)\s+Fc\s+(\S+)\s+Hz(?:\s+Gain\s+(\S+)\s+dB)?(?:\s+Q\s+(\S+))?$/i.exec(
        row,
      );
    const id = m?.[1],
      curve = supported.get(m?.[2]?.toUpperCase() ?? '');
    if (!m || !id || seen.has(id) || !curve)
      throw Error('Choose an AutoEq parametric, GraphicEQ or VDC text file.');
    seen.add(id);
    const filter = curve === 'highPass' || curve === 'lowPass' || curve === 'notch';
    if ((filter && m[4]) || (!filter && !m[4]))
      throw Error('Check the Gain field for this filter type.');
    if ((curve === 'peak' || curve === 'notch') && !m[5]) throw Error('A peak or notch requires Q.');
    bands.push(
      band.parse({
        curve,
        hz: number(m[3]),
        db: filter ? 0 : number(m[4]),
        q: m[5] ? number(m[5]) : Math.SQRT1_2,
      }),
    );
    if (bands.length > 24) throw Error('Use at most 24 parametric bands.');
  }
  if (!bands.length) throw Error('No active filters found.');
  return { preGain: preGain ?? 0, bands };
}
export function importCorrection(raw: string, current: Sound): Sound {
  if (new TextEncoder().encode(raw).length > 131072)
    throw Error('Choose a correction file up to 128 KiB.');
  const rows = raw
    .split(/\r\n?|\n/)
    .map((v) => v.split('#', 1)[0]?.trim() ?? '')
    .filter(Boolean);
  const text = rows.join('\n');
  let changes: Partial<Sound>;
  try {
    if (/^GraphicEQ:/i.test(text)) {
      const tokens = text.slice(10).trim().replace(/;$/, '').split(';');
      if (tokens.length > 1024) throw Error('Use at most 1,024 points.');
      changes = {
        correction: {
          kind: 'graphic',
          points: tokens.map((v) => {
            const pair = v.trim().split(/\s+/);
            if (pair.length !== 2) throw Error('Use a frequency and a gain at each point.');
            return [number(pair[0]), number(pair[1])];
          }),
        },
      };
    } else if (/^SR_/i.test(text)) {
      changes = { correction: ddc(text) };
    } else changes = parametric(rows);
    return audioSettings.parse({
      ...current,
      preGain: 0,
      bands: [],
      correction: { kind: 'none' },
      ...changes,
    });
  } catch (e) {
    if (e instanceof Error && e.name === 'Error') throw e;
    throw Error('Check correction ranges and increasing frequencies.');
  }
}
