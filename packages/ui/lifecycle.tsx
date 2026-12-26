// SPDX-License-Identifier: AGPL-3.0-only
import { useEffect, useEffectEvent, useRef } from 'react';
import { BlockGuard, delta } from '../player-core/player.ts';
import type { Room } from './context.tsx';
export function useLifecycle(room: Room, modal: boolean, root: React.RefObject<HTMLElement | null>) {
  const { active, frame, player, preferences: p, timer, note, route } = room;
  const volume = useRef(0.5);
  const dispatch = useEffectEvent((event: KeyboardEvent) => {
    const target = event.composedPath()[0];
    if (
      !active ||
      !p.keyboard ||
      event.defaultPrevented ||
      event.isComposing ||
      event.altKey ||
      event.metaKey ||
      event.ctrlKey ||
      modal ||
      root.current?.querySelector('[role=dialog]')
    )
      return;
    if (
      target instanceof HTMLElement &&
      (target.isContentEditable ||
        target.closest('input,textarea,select,video,.line-scroll,[role="slider"],[role="textbox"]') ||
        (event.key === ' ' && target.closest('button,a,summary')))
    )
      return;
    switch (event.key.toLowerCase()) {
      case ' ':
        if (!event.repeat) room.command({ action: frame.playing ? 'pause' : 'play' });
        break;
      case 'arrowright':
      case 'arrowleft':
        room.command(delta(frame, event.key === 'ArrowRight' ? 15 : -15));
        break;
      case '[':
      case ']':
        if (!event.repeat) room.command({ action: event.key === '[' ? 'previous' : 'next' });
        break;
      case 'm':
        if (frame.volume) volume.current = frame.volume;
        room.command({ action: 'volume', value: frame.volume ? 0 : volume.current });
        break;
      case '/':
        room.go('search');
        break;
      case ',':
        room.go('settings');
        break;
      case 'f':
        if (route.page === 'player') room.back();
        else room.go('player');
        break;
      case '?':
        room.open({ type: 'shortcuts' });
        break;
      case 'escape':
        if (route.page === 'home' && room.close) room.close();
        else room.back();
        break;
      default:
        return;
    }
    event.preventDefault();
    event.stopPropagation();
  });
  useEffect(() => {
    if (!active) return;
    const onKey = (e: KeyboardEvent) => dispatch(e);
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [active]);
  const guard = useRef(new BlockGuard());
  useEffect(() => {
    if (
      p.modules.blocking &&
      ['spotify', 'local', 'preview'].includes(player.source) &&
      guard.current.check(frame, p.blockedTracks, p.blockedArtists)
    ) {
      room.command({ action: 'next' });
    }
  }, [frame, player, p.modules.blocking, p.blockedTracks, p.blockedArtists, room.command]);
  useEffect(() => {
    if (!p.modules.timer) {
      timer.cancel();
      return;
    }
    const tick = () =>
      void timer
        .check(player)
        .then((result) => {
          if (result === 'restricted') note('The sleep timer could not pause this source.');
          if (result === 'paused') note('Sleep timer sent a pause request.');
        })
        .catch(() => note('The sleep timer could not pause playback.'));
    const handle = window.setInterval(tick, 500);
    document.addEventListener('visibilitychange', tick);
    return () => {
      window.clearInterval(handle);
      document.removeEventListener('visibilitychange', tick);
    };
  }, [player, timer, note, p.modules.timer]);
  const wake =
    room.runtime !== 'native' &&
    p.awake &&
    active &&
    frame.playing &&
    route.page === 'player' &&
    player.source !== 'preview';
  useEffect(() => {
    if (!wake) return;
    if (!navigator.wakeLock) {
      note('Keeping the screen awake is unavailable here.');
      return;
    }
    let lock: WakeLockSentinel | undefined;
    let closed = false;
    const request = async () => {
      if (document.visibilityState !== 'visible' || closed || (lock && !lock.released)) return;
      try {
        const granted = await navigator.wakeLock.request('screen');
        if (closed) await granted.release();
        else lock = granted;
      } catch {
        if (!closed) note('The system declined the screen wake request.');
      }
    };
    void request();
    document.addEventListener('visibilitychange', request);
    return () => {
      closed = true;
      void lock?.release();
      document.removeEventListener('visibilitychange', request);
    };
  }, [wake, note]);
}
