// SPDX-License-Identifier: AGPL-3.0-only
import { describe, it, expect } from 'vitest';
import {
  Epoch,
  Pattern,
  caption,
  displayLabel,
  card,
  transport,
  response,
  snapshotSchema,
} from '../packages/system/model.ts';
import { idle } from '../packages/player-core/player.ts';
import { silence, simulated } from '../packages/shader-engine/audio.ts';
import { normalize } from '../packages/lyrics-core/model.ts';
import type { Frame } from '../packages/protocol/index.ts';
const frame: Frame & { track: NonNullable<Frame['track']> } = {
  track: { id: 'local:testing', kind: 'local', title: 'Desk', artist: 'Studio', duration: 20_000 },
  playing: true,
  rate: 1.75,
  volume: 0.52,
  position: 1234,
  controls: ['pause', 'next', 'volume', 'seek'],
};
describe('playback integrations', () => {
  it('retains the local clock but limits metadata and display content', () => {
    const value = card(frame, 3);
    expect(value).toMatchObject({
      title: 'Desk',
      artist: 'Studio',
      duration: 20_000,
      rate: 1.75,
      volume: 0.52,
      position: 1234,
      previous: false,
      next: true,
      toggle: true,
    });
    expect(value).not.toHaveProperty('id');
    expect(JSON.stringify(value)).not.toContain('local:testing');
    expect(card({ ...frame, controls: [] }, 1)?.volume).toBeNull();
    expect(card(idle(), 2)).toBeNull();
    expect(card({ ...frame, position: 50000 }, 1)).toBeNull();
    expect(card({ ...frame, track: { ...frame.track, title: '\n\t' } }, 1)).toBeNull();
    expect(displayLabel(' x\n🎧📕\u202ey', 3)).toBe('x 🎧');
    expect(
      response.safeParse({
        type: 'displays',
        value: [{ id: 'one', width: 200, height: 200, current: true }],
      }).success,
    ).toBe(true);
    const snap = { mode: 'lyrics', now: value, text: null, imageId: 0 };
    expect(snapshotSchema.safeParse(snap).success).toBe(true);
    expect(snapshotSchema.safeParse({ ...snap, image: 'https://example.org' }).success).toBe(false);
  });
  it('invalidates an old event even when the same file returns', () => {
    const epoch = new Epoch();
    const initial = epoch.current(frame.track.id);
    const event = { epoch: initial, action: { kind: 'toggle' } };
    expect(epoch.accept(event, frame)).toEqual({ action: 'pause' });
    expect(epoch.current(frame.track.id)).toBe(initial);
    expect(epoch.accept({ ...event, evil: true }, frame)).toBeNull();
    expect(epoch.accept(event, idle())).toBeNull();
    expect(epoch.accept({ ...event, action: { kind: 'previous' } }, frame)).toBeNull();
    epoch.current();
    epoch.current(frame.track.id);
    expect(epoch.accept(event, frame)).toBeNull();
    expect(transport(frame, { kind: 'seek', position: 20100 })).toBeNull();
    expect(transport(frame, { kind: 'volume', value: 0.2 })).toEqual({ action: 'volume', value: 0.2 });
    expect(transport(frame, { kind: 'next' })).toEqual({ action: 'next' });
    expect(transport(frame, { kind: 'play' })).toBeNull();
    expect(transport(frame, { kind: 'pause' })).toEqual({ action: 'pause' });
    const paused: Frame = { ...frame, playing: false, controls: ['play'] };
    expect(transport(paused, { kind: 'pause' })).toBeNull();
    expect(transport(paused, { kind: 'play' })).toEqual({ action: 'play' });
    expect(transport(paused, { kind: 'toggle' })).toEqual({ action: 'play' });
  });
  it('shows only active voices and next text', () => {
    const at = caption(
      normalize(
        [
          { parts: [{ text: 'Blue' }], start: 100, end: 500 },
          { parts: [{ text: 'Sky' }], start: 400, end: 600, voice: 'duet' },
          { parts: [{ text: 'Again' }], start: 1200, end: 1600 },
        ],
        { format: 'json' },
      ),
    );
    expect(caption()(0)).toEqual({ line: null, ahead: null });
    expect(at(0)).toEqual({ line: null, ahead: 'Blue' });
    expect(at(410)).toEqual({ line: 'Blue  ·  Sky', ahead: 'Again' });
    expect(at(830)).toEqual({ line: null, ahead: 'Again' });
    expect(at(1500)).toEqual({ line: 'Again', ahead: null });
    expect(at(1800)).toEqual({ line: null, ahead: null });
  });
  it('suppresses sample data, repeated peaks, and closely spaced tactile events', () => {
    const pattern = new Pattern();
    const measured = { ...silence(), source: 'local' as const, beat: 1, bass: 0.6 };
    expect(pattern.sample(undefined, 'beat', 1)).toBe(false);
    expect(pattern.sample(simulated(0), 'beat', 5)).toBe(false);
    expect(pattern.sample(measured, 'off', 9)).toBe(false);
    expect(pattern.sample(measured, 'beat', 10)).toBe(true);
    expect(pattern.sample(measured, 'beat', 320)).toBe(false);
    expect(pattern.sample({ ...measured, beat: 0 }, 'beat', 350)).toBe(false);
    expect(pattern.sample(measured, 'beat', 375)).toBe(true);
    expect(pattern.sample({ ...measured, bass: 0 }, 'bass', 425)).toBe(false);
    expect(pattern.sample(measured, 'bass', 501)).toBe(false);
    expect(pattern.sample({ ...measured, bass: 0.01 }, 'bass', 650)).toBe(false);
    expect(pattern.sample(measured, 'bass', 725)).toBe(true);
  });
});
