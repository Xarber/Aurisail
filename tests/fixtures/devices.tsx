// SPDX-License-Identifier: AGPL-3.0-only
// Test-only adapter injected into the real React screen, never a production entry.
import { createRoot } from 'react-dom/client';
import '@fontsource-variable/manrope';
import '@fontsource-variable/newsreader';
import '../../packages/ui/base.css';
import '../../packages/ui/room.css';
import '../../packages/audio/desk.css';
import '../../packages/artwork/artwork.css';
import '../../packages/shader-editor/studio.css';
import '../../packages/lyrics-renderer/lyrics.css';
import { Shell } from '../../packages/ui/Shell.tsx';
import { DesktopAudioPort } from '../../packages/audio/provider.tsx';
import type { AudioPort, Assignment } from '../../packages/audio/native.ts';
let saved: Assignment = null;
let scan = 0;
const fixture: AudioPort = async (c) => {
  const data = document.body.dataset;
  data[c.op] = String(Number(data[c.op] ?? 0) + 1);
  switch (c.op) {
    case 'scan':
      return {
        kind: 'devices',
        list: ++scan,
        backend: 'Simulated WASAPI',
        choices: [
          { index: 0, kind: 'cable', label: 'Fixture · Virtual endpoint', rate: 48000 },
          { index: 1, kind: 'output', label: 'Studio speakers', rate: 44100 },
          { index: 2, kind: 'output', label: 'Headphones', rate: 48000 },
        ],
      };
    case 'save':
      saved = { revision: '0'.repeat(64), preset: c.preset };
      return { kind: 'profile', saved };
    case 'forget':
      saved = null;
      return { kind: 'profile', saved };
    case 'recall':
      return { kind: 'profile', saved };
    case 'begin':
      return { kind: 'ready', session: c.list, rate: 48000 };
    case 'inspect':
      return {
        kind: 'status',
        reading: {
          blocks: 128,
          processed: 12345,
          invalidFrames: 0,
          gaps: 2,
          skippedReadings: 0,
          revision: 1,
          spectrum: null,
          meter: {
            frames: 1280,
            invalid: 0,
            inputPeak: 0.9,
            outputPeak: 0.8,
            rms: 0.56,
            compressionDb: 0,
            limitingDb: 0,
            latencyFrames: 256,
            bypass: false,
          },
        },
      };
    case 'adjust':
      return { kind: 'updated', pending: false };
    default:
      return { kind: 'done' };
  }
};
const el = document.getElementById('root');
if (el)
  createRoot(el).render(
    <DesktopAudioPort.Provider value={fixture}>
      <Shell runtime="native" initialPage="audio" welcome={false} />
    </DesktopAudioPort.Provider>,
  );
