// SPDX-License-Identifier: AGPL-3.0-only
import { useState, useRef, type PointerEvent } from 'react';
import {
  Sparkles,
  Disc3,
  DiscAlbum,
  GalleryVerticalEnd,
  ArrowRightLeft,
  MinusCircle,
} from 'lucide-react';
import type { Track } from '../protocol/index.ts';
import { time } from '../player-core/player.ts';
import { useRoom } from '../ui/context.tsx';
import { Cover } from '../ui/parts.tsx';
import { Button, IconButton, Modal, Pick } from '../ui/primitives.tsx';
import type { Styles } from '../ui/assets.tsx';
import { useArt } from './gallery.tsx';
import { move, type Drag } from './platter.ts';

export const displays = [
  ['cover', 'Cover'],
  ['vinyl', 'Vinyl'],
  ['disc', 'Compact disc'],
] as const;
export function ArtMenu() {
  const { preferences, edit, open, frame, player, go } = useRoom();
  const [show, set] = useState(false);
  const { art } = preferences;
  if (!preferences.modules.artwork) return null;
  return (
    <>
      <IconButton label="Artwork display" icon={DiscAlbum} onClick={() => set(true)} />
      {show && (
        <Modal title="Artwork display" close={() => set(false)}>
          <div className="stack">
            <div className="cluster">
              {displays.map(([mode, label]) => (
                <Button
                  key={mode}
                  primary={art.mode === mode}
                  aria-pressed={art.mode === mode}
                  icon={mode === 'cover' ? GalleryVerticalEnd : mode === 'vinyl' ? DiscAlbum : Disc3}
                  onClick={() => {
                    edit({ art: { ...art, mode } });
                    set(false);
                  }}
                >
                  {label}
                </Button>
              ))}
            </div>
            <div className="spread">
              Background
              <Pick
                label="Artwork background"
                value={art.background}
                choices={[
                  ['soft', 'Soft focus'],
                  ['fluid', 'Drift'],
                  ['edge', 'Full bleed'],
                  ['off', 'No image'],
                ]}
                change={(background) => edit({ art: { ...art, background } })}
              />
            </div>
            {preferences.modules.visuals && (
              <Button icon={Sparkles} onClick={() => go('studio')}>
                Visual studio
              </Button>
            )}
            <small className="muted">
              Open the sleeve or case, then turn the disc to seek. One turn moves 30 seconds. The arrow
              keys move one second.
            </small>
            {frame.track && (player.source === 'local' || player.source === 'spotify') && (
              <Button
                icon={GalleryVerticalEnd}
                onClick={() => {
                  set(false);
                  if (frame.track) open({ type: 'artwork', track: frame.track });
                }}
              >
                Artwork &amp; logos
              </Button>
            )}
          </div>
        </Modal>
      )}
    </>
  );
}
function angle(e: PointerEvent<HTMLDivElement>) {
  const rect = e.currentTarget.getBoundingClientRect();
  const x = e.clientX - rect.x - rect.width / 2,
    y = e.clientY - rect.y - rect.height / 2;
  return Math.hypot(x, y) < rect.width * 0.065 ? null : Math.atan2(y, x);
}
export function RecordPlayer({ item }: { item: Track }) {
  const { frame: f, preferences: p, command } = useRoom();
  const { motion } = useArt();
  const [opened, open] = useState(false);
  const [drag, show] = useState<Drag>();
  const active = useRef<{ id: number; last: Drag } | undefined>(undefined);
  const cd = p.art.mode === 'disc';
  const allowed = f.controls.includes('seek');
  function start(e: PointerEvent<HTMLDivElement>) {
    if (!e.isPrimary || e.button !== 0 || !opened || !allowed) return;
    const a = angle(e);
    if (a === null) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    e.preventDefault();
    const last = { initial: f.position, angle: a, turns: 0, position: f.position };
    active.current = { id: e.pointerId, last };
    show(last);
  }
  function update(e: PointerEvent<HTMLDivElement>) {
    const record = active.current;
    if (!record || record.id !== e.pointerId) return;
    const a = angle(e);
    if (a !== null) {
      record.last = move(record.last, a, item.duration);
      show(record.last);
    }
    return record.last;
  }
  function done() {
    show(undefined);
    active.current = undefined;
  }
  const label = opened
    ? cd
      ? 'Close case'
      : 'Return to sleeve'
    : cd
      ? 'Open case'
      : 'Slide record out';
  return (
    <div
      className={`turntable record-${p.art.mode}${opened ? ' exposed' : ''}${motion && f.playing && !drag ? ' spinning' : ''}`}
    >
      <div className="disc-stage">
        <div className="platter" style={{ '--turn': `${String(drag?.turns ?? 0)}turn` } as Styles}>
          <div className="wax">
            <div className="label-art">
              <Cover item={item} featured />
            </div>
          </div>
          <div className="spectrum-reflection" />
          <div className="hub" />
        </div>
        <div className="disc-sleeve">
          <Cover item={item} featured />
        </div>
        {!opened ? (
          <button
            type="button"
            className="open-disc"
            aria-label={cd ? 'Inspect compact disc' : 'Inspect vinyl'}
            onClick={() => open(true)}
          />
        ) : (
          <div
            className="platter-seek"
            onPointerDown={start}
            onPointerMove={update}
            onPointerUp={(e) => {
              const last = update(e);
              if (!last) return;
              if (Math.abs(last.turns) > 0.003 && allowed)
                command({ action: 'seek', value: last.position });
              done();
            }}
            onLostPointerCapture={done}
            onPointerCancel={done}
          >
            <input
              type="range"
              aria-label="Turn disc to seek"
              aria-valuetext={time(drag?.position ?? f.position)}
              min={0}
              step={1000}
              max={item.duration}
              value={drag?.position ?? f.position}
              disabled={!allowed}
              onChange={(e) => command({ action: 'seek', value: e.currentTarget.valueAsNumber })}
            />
          </div>
        )}
        {drag && <span className="gesture-feedback mono">{time(drag.position)}</span>}
      </div>
      <div className="disc-actions">
        <Button icon={opened ? MinusCircle : ArrowRightLeft} onClick={() => open(!opened)}>
          {label}
        </Button>
      </div>
    </div>
  );
}
