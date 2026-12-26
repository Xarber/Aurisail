// SPDX-License-Identifier: AGPL-3.0-only
import { describe, it, expect } from 'vitest';
import { accepts, frameSchema, parsePacket, Session, type Frame } from '../packages/protocol/index.ts';
const f: Frame = {
  track: { id: 'local:1', kind: 'local', title: 'Fixture', duration: 1000 },
  playing: true,
  position: 30,
  controls: ['seek', 'pause', 'rate'],
  rate: 1,
};
const state = JSON.stringify({ type: 'state', seq: 1, frame: f });
const seek = JSON.stringify({
  type: 'control',
  track: 'local:1',
  seq: 2,
  command: { action: 'seek', value: 400 },
});
describe('media session', () => {
  it('binds permissions to a connection, never to a supplied role', () => {
    const host = new Session('host', 100),
      guest = new Session('view', 100),
      remote = new Session('control', 100);
    expect(host.receive(state, 1, null)).toMatchObject({ frame: f });
    expect(host.receive(seek, 1, f)).toBeNull();
    expect(guest.receive(state, 1, f)).toBeNull();
    expect(guest.receive(seek, 1, f)).toBeNull();
    expect(remote.receive(state, 1, f)).toBeNull();
    expect(remote.receive(seek, 1, null)).toBeNull();
    expect(remote.receive(seek, 1, f)?.type).toBe('control');
    expect(remote.receive(seek, 1, f)).toBeNull();
    expect(remote.receive(seek.replace('"seq":2', '"seq":3'), 100, f)).toBeNull();
    host.revoke();
    expect(host.receive(state.replace('"seq":1', '"seq":2'), 4, null)).toBeNull();
  });
  it('rejects unknown fields, controls, binary content and out-of-budget input', () => {
    for (const s of [
      '{',
      new Uint8Array(2),
      state.replace('"Fixture"', '"Fixture","pcm":"bytes"'),
      state.replace('"title"', '"cookie":"x","title"'),
      seek.replace('seek', 'shell'),
      seek.replace('400', '-1'),
      seek.replace('400', '1e900'),
      ' '.repeat(9000),
      '世'.repeat(3000),
      state.replace('local:1', 'https://foo'),
      state.replace('Fixture', '\\n'),
    ]) {
      expect(parsePacket(s)).toBeNull();
    }
  });
  it('checks track, bounds, stale state and source capabilities', () => {
    expect(new Session('control', 40).receive(seek.replace('local:1', 'local:2'), 1, f)).toBeNull();
    expect(accepts(f, { action: 'seek', value: 1500 })).toBe(false);
    expect(accepts(f, { action: 'next' })).toBe(false);
    expect(accepts(f, { action: 'rate', value: 1.5 })).toBe(true);
    expect(
      accepts(
        { ...f, track: { id: 'song', title: 'Fixture', duration: 1000, kind: 'track' } },
        { action: 'rate', value: 1.5 },
      ),
    ).toBe(false);
    expect(frameSchema.safeParse({ ...f, position: 2000 }).success).toBe(false);
    expect(frameSchema.safeParse({ ...f, track: null }).success).toBe(false);
    expect(
      frameSchema.safeParse({ ...f, track: null, playing: false, position: 0, controls: [] }).success,
    ).toBe(true);
  });
});
