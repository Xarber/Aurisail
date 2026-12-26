// SPDX-License-Identifier: AGPL-3.0-only
import { it, expect, vi } from 'vitest';
import { frameSchema } from '../../packages/protocol/index.ts';
it('can project a changing host into a closed control frame', () => {
  const fake = {
    uri: 'spotify:track:Abc',
    name: 'Demo',
    metadata: { session: 'private' },
    getProgress: () => 12,
    seek: vi.fn(),
  };
  const probe = (host: typeof fake | null, canSeek: boolean) => {
    if (!host || !/^spotify:track:\w+$/.test(host.uri)) return null;
    return frameSchema.parse({
      track: { kind: 'track', id: host.uri, title: host.name, duration: 100 },
      playing: true,
      position: host.getProgress(),
      rate: 1,
      controls: canSeek ? ['seek'] : [],
    });
  };
  expect(probe(null, true)).toBeNull();
  expect(probe({ ...fake, uri: 'spotify:ad:abc' }, true)).toBeNull();
  expect(probe(fake, false)?.controls).toEqual([]);
  expect(JSON.stringify(probe(fake, true))).not.toContain('private');
  expect(fake.seek).not.toHaveBeenCalled();
});
