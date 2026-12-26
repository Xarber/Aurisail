// SPDX-License-Identifier: AGPL-3.0-only
import type { Action, Track, Frame, Control } from '../protocol/index.ts';
import { type Player, canRun, Events, estimate, idle } from './player.ts';

// A silent, isolated timeline with no audio, network, statistics or host side effects.
export function preview(tracks: readonly Track[], clock = () => performance.now()): Player {
  const events = new Events();
  let index = 0,
    base = clock(),
    position = 0,
    playing = false,
    disposed = false,
    shuffle = false,
    repeat = 0,
    rate = 1;
  const controls: Action[] = ['previous', 'next', 'shuffle', 'repeat', 'seek'];
  function step(n: number) {
    const count = tracks.length;
    if (count === 0) return;
    index = (index + (shuffle && n === 1 && count > 2 ? 2 : n) + count) % count;
    base = clock();
    position = 0;
    rate = 1;
  }
  function read(): Frame {
    const track = tracks[index];
    if (!track || disposed) return idle();
    const frame: Frame = {
      track,
      rate,
      playing,
      position,
      shuffle,
      repeat,
      controls: [...controls, playing ? 'pause' : 'play'],
    };
    if (track.kind === 'episode') frame.controls.push('rate');
    frame.position = estimate(frame, clock() - base);
    if (playing && frame.position >= track.duration) {
      if (index === tracks.length - 1 && !repeat) {
        position = track.duration;
        playing = false;
      } else step(repeat === 2 ? 0 : 1);
      return read();
    }
    return frame;
  }
  return {
    source: 'preview',
    subscribe: events.on,
    read,
    queue: () => (disposed ? [] : tracks.slice(index + 1)),
    select(id) {
      const target = tracks.findIndex((item) => item.id === id);
      if (target < 0 || disposed) return false;
      index = target;
      step(0);
      events.notify();
      return true;
    },
    run(command: Control, expected: string) {
      const frame = read();
      if (!canRun(frame, command, expected)) return false;
      position = frame.position;
      base = clock();
      switch (command.action) {
        case 'play':
          if (position === frame.track?.duration) position = 0;
          playing = true;
          break;
        case 'pause':
          playing = false;
          break;
        case 'seek':
          position = command.value;
          break;
        case 'previous':
          step(-1);
          break;
        case 'next':
          step(1);
          break;
        case 'shuffle':
          shuffle = !shuffle;
          break;
        case 'repeat':
          repeat = (repeat + 1) % 3;
          break;
        case 'rate':
          rate = command.value;
          break;
        default:
          return false;
      }
      events.notify();
      return true;
    },
    dispose() {
      disposed = true;
      events.clear();
    },
  };
}
