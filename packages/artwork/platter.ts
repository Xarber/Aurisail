// SPDX-License-Identifier: AGPL-3.0-only
export const turnMs = 30000;
const tau = Math.PI * 2;
export type Drag = { initial: number; angle: number; turns: number; position: number };
export function move(drag: Drag, angle: number, duration: number): Drag {
  const delta = Math.atan2(Math.sin(angle - drag.angle), Math.cos(angle - drag.angle)) / tau;
  const turns = drag.turns + delta;
  return {
    ...drag,
    angle,
    turns,
    position: Math.max(0, Math.min(duration, Math.round(drag.initial + turns * turnMs))),
  };
}
