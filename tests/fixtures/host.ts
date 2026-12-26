// SPDX-License-Identifier: AGPL-3.0-only
import { attach } from '../../apps/spotify-extension/mount.tsx';
import type { Host } from '../../packages/spotify-adapter/index.ts';
localStorage.setItem('aurisail.welcome', '1');
const events = new EventTarget();
let count = 0,
  calls = 0,
  playing = false,
  position = 4200;
const write = (id: string, v: number) => {
  const entry = document.getElementById(id);
  if (entry) entry.textContent = String(v);
};
function sync() {
  write('calls', ++calls);
  events.dispatchEvent(new Event('onplaypause'));
}
class Button {
  element = document.createElement('button');
  constructor(name: string, _icon: unknown, onClick: () => void) {
    this.element.textContent = name;
    this.element.onclick = onClick;
  }
  register() {
    document.body.append(this.element);
  }
  deregister() {
    this.element.remove();
  }
}
const host: Host = {
  Menu: { Item: Button },
  Playbar: { Button },
  Player: {
    data: {
      item: {
        uri: 'spotify:track:0123456789012345678901',
        name: 'Test transmission',
        artists: [{ name: 'Aurisail fixture' }],
      },
      restrictions: { canSeek: true, canPause: true, canResume: true, canSkipNext: false },
    },
    getProgress: () => position,
    getDuration: () => 220000,
    isPlaying: () => playing,
    addEventListener(name, fn) {
      events.addEventListener(name, fn);
      write('count', ++count);
    },
    removeEventListener(name, fn) {
      events.removeEventListener(name, fn);
      write('count', --count);
    },
    play() {
      playing = true;
      sync();
    },
    pause() {
      playing = false;
      sync();
    },
    seek(ms) {
      position = ms;
      sync();
    },
    next() {
      throw Error('Unavailable next invoked');
    },
  },
  Platform: {
    History: {
      push(path) {
        document.title = path;
      },
    },
  },
};
const stop = attach(() => host);
document.getElementById('remove')?.addEventListener('click', stop);
