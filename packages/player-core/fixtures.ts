// SPDX-License-Identifier: AGPL-3.0-only
import type { Track } from '../protocol/index.ts';
export const collection: Track[] = [
  {
    id: 'sample:current',
    kind: 'track',
    title: 'Slow Current',
    artist: 'Mara Vale',
    album: 'Horizon Studies',
    duration: 232000,
  },
  {
    id: 'sample:pale',
    kind: 'track',
    title: 'Pale Signals',
    artist: 'Kiyo West',
    album: 'Below the Line',
    duration: 247000,
  },
  {
    id: 'sample:fold',
    kind: 'track',
    title: 'Paper Skies',
    artist: 'Mara Vale',
    album: 'Horizon Studies',
    duration: 192000,
  },
  {
    id: 'sample:steps',
    kind: 'episode',
    title: 'Cities after dusk',
    artist: 'Lina Morel',
    album: 'The Quiet Hour',
    duration: 1862000,
  },
];
export const covers: Record<string, { path: string; accent: string; shade: string }> = {
  'sample:current': { path: 'art/current.webp', accent: '#ff9669', shade: '#642917' },
  'sample:pale': { path: 'art/pale.webp', accent: '#94d7fc', shade: '#093553' },
  'sample:fold': { path: 'art/fold.svg', accent: '#c9affa', shade: '#453352' },
  'sample:steps': { path: 'art/steps.svg', accent: '#dfc05f', shade: '#523d26' },
};
