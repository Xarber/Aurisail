// SPDX-License-Identifier: AGPL-3.0-only
import { createRoot } from 'react-dom/client';
import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import '@fontsource-variable/manrope';
import '@fontsource-variable/newsreader';
import '@fontsource-variable/newsreader/wght-italic.css';
import '../../packages/ui/base.css';
import '../../packages/ui/room.css';
import '../../packages/artwork/artwork.css';
import '../../packages/lyrics-renderer/lyrics.css';
import '../../packages/shader-editor/studio.css';
import '../../packages/audio/desk.css';
import { Shell } from '../../packages/ui/Shell.tsx';
import { configureExports } from '../../packages/ui/assets.tsx';
import { DesktopAudioPort } from '../../packages/audio/provider.tsx';
import type { AudioPort } from '../../packages/audio/native.ts';
import { SystemAccess } from '../../packages/system/provider.tsx';
import { response, type SystemPort } from '../../packages/system/model.ts';
function friendly(cause: unknown) {
  return typeof cause === 'string' && cause.length < 160 && !/[\\/]/.test(cause)
    ? cause
    : 'This action is unavailable on the current system.';
}
async function request<T>(command: string, args: Record<string, unknown>) {
  try {
    return await invoke<T>(command, args);
  } catch (cause) {
    throw Error(friendly(cause));
  }
}
const audio: AudioPort = (requestBody) => request('desktop_audio', { request: requestBody });
const system: SystemPort = {
  async change(call) {
    return response.parse(await request('system_change', { request: call }));
  },
  subscribe: (name, fn) => listen(name, (event) => fn(event.payload)),
};
document.addEventListener('click', (event) => {
  const link = event
    .composedPath()
    .find((item): item is HTMLAnchorElement => item instanceof HTMLAnchorElement);
  if (!link || link.hasAttribute('download') || !link.href.startsWith('https:')) return;
  event.preventDefault();
  if (!event.isTrusted) return;
  void request('open_link', { link: link.href }).catch(() =>
    window.alert('The link could not be opened safely.'),
  );
});
configureExports(async (name, blob) => {
  if (blob.size > 32 * 1024 * 1024) {
    window.alert('This export exceeds the 32 MiB desktop limit.');
    return false;
  }
  try {
    const data = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.addEventListener('load', () => resolve(String(reader.result).split(',')[1] ?? ''));
      reader.addEventListener('error', () => reject(Error('The export could not be read.')));
      reader.readAsDataURL(blob);
    });
    return await request<boolean>('export_file', { name, data });
  } catch (error) {
    window.alert(error instanceof Error ? error.message : 'Could not save this file.');
    return false;
  }
});
const root = document.getElementById('root');
if (root)
  createRoot(root).render(
    <DesktopAudioPort.Provider value={audio}>
      <SystemAccess.Provider value={system}>
        <Shell runtime="native" />
      </SystemAccess.Provider>
    </DesktopAudioPort.Provider>,
  );
