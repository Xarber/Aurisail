// SPDX-License-Identifier: AGPL-3.0-only
import { useEffect, useRef, useState } from 'react';
import { Pause, Play, SkipBack, SkipForward, ListMusic, Mic2, X } from 'lucide-react';
import type { MediaAction, PanelPort, Snapshot } from './model.ts';
import { time } from '../player-core/player.ts';
import { foreground } from '../settings/index.ts';
import { asset, type Styles } from '../ui/assets.tsx';
import { IconButton } from '../ui/primitives.tsx';
import '@fontsource-variable/manrope';
import '@fontsource-variable/newsreader';
import '../ui/base.css';
import './panel.css';

export function ListeningPanel({ port }: { port: PanelPort }) {
  const [view, set] = useState<Snapshot>();
  const [problem, warn] = useState('');
  const [queue, toggle] = useState(false);
  const [preview, scrub] = useState<number>();
  const reading = useRef(false);
  useEffect(() => {
    let closed = false;
    let known = 0;
    let artwork: string | undefined;
    let timer = 0;
    const poll = async () => {
      if (closed || reading.current) return;
      reading.current = true;
      try {
        const data = await port.read(known);
        if (closed) return;
        if (data.imageId !== known) {
          known = data.imageId;
          artwork = data.image;
        }
        set({ ...data, image: artwork });
        timer = window.setTimeout(poll, document.hidden ? 1200 : data.now?.playing ? 250 : 550);
      } catch {
        if (!closed) {
          set(undefined);
          warn('Waiting for the listening room.');
          timer = window.setTimeout(poll, 1600);
        }
      } finally {
        reading.current = false;
      }
    };
    const close = (e: KeyboardEvent) => {
      if (e.key === 'Escape') void port.close();
    };
    window.addEventListener('keydown', close);
    void poll();
    return () => {
      closed = true;
      window.clearTimeout(timer);
      window.removeEventListener('keydown', close);
    };
  }, [port]);
  const now = view?.now;
  const text = view?.text;
  const accent = text?.accent ?? '#a5f0dc';
  const position = preview ?? now?.position ?? 0;
  const epoch = now?.epoch;
  useEffect(() => {
    if (epoch) scrub(undefined);
  }, [epoch]);
  useEffect(() => {
    if (!problem) return;
    const id = window.setTimeout(() => warn(''), 3600);
    return () => window.clearTimeout(id);
  }, [problem]);
  async function send(action: MediaAction) {
    if (!now) return;
    try {
      await port.send(now.epoch, action);
      warn('');
    } catch {
      warn('The player has changed. Try again.');
    }
  }
  const cover = view?.image ?? asset('aurisail.svg');
  const current = text?.line;
  const ahead = text?.ahead;
  const stage = view?.mode === 'stage';
  const compact = view?.mode === 'compact';
  const displayQueue = queue && Boolean(text?.up.length);
  const style: Styles = {
    '--accent': accent,
    '--on': foreground(accent),
    '--amount': now ? `${(100 * position) / now.duration}%` : '0%',
  };
  return (
    <main
      className="aurisail listening-panel"
      data-theme={text?.light ? 'light' : 'dark'}
      data-mode={view?.mode}
      data-reduced={text?.reduced}
      style={style}
    >
      {now ? (
        <>
          <header className="panel-track">
            <img width="80" height="80" src={cover} alt="" />
            <div>
              <h1 dir="auto" title={now.title}>
                {now.title}
              </h1>
              <p dir="auto">{now.artist ?? now.album ?? (now.playing ? 'Playing' : 'Paused')}</p>
            </div>
            {!!text?.up.length && (
              <IconButton
                icon={displayQueue ? Mic2 : ListMusic}
                label={displayQueue ? 'Show lyrics' : 'Up next'}
                aria-pressed={displayQueue}
                onClick={() => toggle(!displayQueue)}
              />
            )}
            <IconButton label="Close panel" icon={X} onClick={() => void port.close()} />
          </header>
          {displayQueue ? (
            <ol className="panel-up" aria-label="Up next">
              {text?.up.map((label, i) => (
                <li key={`${label}-${String(i)}`} dir="auto">
                  {label}
                </li>
              ))}
            </ol>
          ) : (
            (!compact || current || ahead) && (
              <div className="panel-lines">
                {current ? (
                  <h2 key={current} dir="auto">
                    {current}
                  </h2>
                ) : (
                  <h2 dir="auto">{ahead ? (compact ? '' : '· · ·') : now.title}</h2>
                )}
                {ahead && (!compact || !current) && <p dir="auto">{ahead}</p>}
              </div>
            )
          )}
          <footer>
            <div className="panel-time">
              <span>{time(position)}</span>
              <input
                type="range"
                min={0}
                max={now.duration}
                step={1}
                value={position}
                aria-label="Seek"
                aria-valuetext={time(position)}
                disabled={!now.seek}
                onChange={(e) => scrub(e.target.valueAsNumber)}
                onKeyUp={() => {
                  if (preview !== undefined) {
                    void send({ kind: 'seek', position: preview });
                    scrub(undefined);
                  }
                }}
                onPointerUp={(e) => {
                  void send({ kind: 'seek', position: e.currentTarget.valueAsNumber });
                  scrub(undefined);
                }}
                onPointerCancel={() => scrub(undefined)}
                onBlur={() => scrub(undefined)}
              />
              <span>{time(now.duration)}</span>
            </div>
            <div className="panel-actions">
              <IconButton
                label="Previous"
                icon={SkipBack}
                size={stage ? 32 : 21}
                disabled={!now.previous}
                onClick={() => void send({ kind: 'previous' })}
              />
              <IconButton
                label={now.playing ? 'Pause' : 'Play'}
                icon={now.playing ? Pause : Play}
                size={stage ? 34 : 22}
                className="panel-toggle"
                disabled={!now.toggle}
                onClick={() => void send({ kind: 'toggle' })}
              />
              <IconButton
                label="Next"
                icon={SkipForward}
                size={stage ? 32 : 21}
                disabled={!now.next}
                onClick={() => void send({ kind: 'next' })}
              />
            </div>
          </footer>
        </>
      ) : (
        <div className="panel-rest">
          <img src={asset('aurisail.svg')} width="60" height="60" alt="Aurisail" />
          <p>Choose a track in the listening room.</p>
          <IconButton label="Close panel" icon={X} onClick={() => void port.close()} />
        </div>
      )}
      {problem && (
        <div role="status" className="panel-problem">
          {problem}
        </div>
      )}
    </main>
  );
}
