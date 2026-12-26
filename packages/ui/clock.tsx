// SPDX-License-Identifier: AGPL-3.0-only
import { useEffect, useState } from 'react';
import type { Player } from '../player-core/player.ts';
import type { Frame } from '../protocol/index.ts';
export function useClock(player: Player, ms = 200, owner = document) {
  const [state, set] = useState(() => ({ frame: player.read(), player }));
  useEffect(() => {
    let cancelled = false;
    const tick = () => {
      if (cancelled) return;
      const frame = player.read();
      set((prev) => (prev.player === player && same(prev.frame, frame) ? prev : { player, frame }));
    };
    const refresh = () => {
      if (owner.visibilityState !== 'hidden') tick();
    };
    const detach = player.subscribe(tick);
    const interval = window.setInterval(refresh, ms);
    owner.addEventListener('visibilitychange', refresh);
    tick();
    return () => {
      cancelled = true;
      detach();
      window.clearInterval(interval);
      owner.removeEventListener('visibilitychange', refresh);
    };
  }, [player, ms, owner]);
  return player === state.player ? state.frame : player.read();
}
function same(a: Frame, b: Frame) {
  return (
    a.position === b.position &&
    a.playing === b.playing &&
    a.volume === b.volume &&
    a.shuffle === b.shuffle &&
    a.repeat === b.repeat &&
    a.rate === b.rate &&
    a.controls.join() === b.controls.join() &&
    (a.track === b.track || JSON.stringify(a.track) === JSON.stringify(b.track))
  );
}
