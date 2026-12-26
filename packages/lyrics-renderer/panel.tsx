// SPDX-License-Identifier: AGPL-3.0-only
import { lazy, Suspense, useEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import {
  SlidersHorizontal,
  Maximize2,
  PictureInPicture2,
  ListMusic,
  Mic2,
  AudioLines,
  Fullscreen,
  ArrowLeft,
} from 'lucide-react';
import { useSystem } from '../system/provider.tsx';
import { useRoom } from '../ui/context.tsx';
import { IconButton, Button, Modal, OverlayParent } from '../ui/primitives.tsx';
import { Cover } from '../ui/parts.tsx';
import { quality } from '../lyrics-core/model.ts';
import { LyricsLines } from './lines.tsx';
import { TextImport, TextOptions } from './options.tsx';
import { useLyrics } from './service.tsx';
import { VisualLayer } from '../shader-editor/Canvas.tsx';
import effects from '../shader-editor/studio.css?inline';
import base from '../ui/base.css?inline';
import css from './lyrics.css?inline';
const Animated = lazy(() => import('./Amll.tsx'));
function Display({ compact = false, owner }: { compact?: boolean; owner?: Document }) {
  const { prefs, entry, loading, failures } = useLyrics();
  const { preferences, frame } = useRoom();
  const animated =
    prefs.style === 'amll' &&
    !preferences.reduced &&
    !matchMedia('(prefers-reduced-motion: reduce)').matches &&
    !compact &&
    !owner;
  if (loading)
    return (
      <p role="status" className="muted">
        Checking text sources…
      </p>
    );
  if (!entry)
    return (
      <div className="stack no-lines">
        <Mic2 size={26} />
        <h3>Follow the words.</h3>
        <p className="muted">
          {failures.length
            ? 'A source was unavailable. Import a local copy or retry in settings.'
            : 'Choose an authorized LRC, TTML, text, VTT or SRT file for this item.'}
        </p>
        <TextImport />
      </div>
    );
  const doc = entry.text;
  if (
    animated &&
    quality(doc) > 0 &&
    doc.cues.length < 550 &&
    !doc.cues.some(
      (line, i) => line.voice === 'backing' && (i === 0 || doc.cues[i - 1]?.voice === 'backing'),
    )
  )
    return (
      <Suspense fallback={<LyricsLines doc={doc} />}>
        <Animated doc={doc} />
      </Suspense>
    );
  return <LyricsLines key={frame.track?.id} doc={doc} compact={compact} owner={owner} />;
}
function Popout({ win, hide }: { win: Window; hide: () => void }) {
  const parent = useRef<HTMLDivElement>(null);
  const { preferences, frame } = useRoom();
  const removed = useRef(hide);
  removed.current = hide;
  useEffect(() => {
    win.document.title = 'Aurisail · Text display';
    win.document.body.style.margin = '0';
    const close = () => removed.current();
    win.addEventListener('pagehide', close);
    return () => {
      win.removeEventListener('pagehide', close);
      if (!win.closed) win.close();
    };
  }, [win]);
  if (win.closed) return null;
  return createPortal(
    <OverlayParent.Provider value={parent}>
      <div
        ref={parent}
        className="aurisail text-display"
        data-theme={preferences.appearance.theme}
        data-reduced={preferences.reduced}
      >
        <style>{base + css + effects}</style>
        <VisualLayer surface="lyrics" />
        <div className="spread">
          <div className="grow clip">
            <h2 className="clip">{frame.track?.title}</h2>
            <p className="muted">{frame.track?.artist}</p>
          </div>
          <IconButton
            icon={Fullscreen}
            label="Full screen"
            onClick={() => void win.document.documentElement.requestFullscreen?.().catch(() => {})}
          />
        </div>
        <Display owner={win.document} />
      </div>
    </OverlayParent.Provider>,
    win.document.body,
  );
}
function Theatre({ close, options }: { close: () => void; options: () => void }) {
  const { frame, preferences, command, note } = useRoom();
  const [fade, set] = useState(false);
  const delay = useRef(0);
  const owns = useRef(false);
  function awake() {
    clearTimeout(delay.current);
    set(false);
    if (frame.playing && !preferences.reduced) delay.current = window.setTimeout(() => set(true), 3300);
  }
  useEffect(() => {
    if (frame.playing && !preferences.reduced) delay.current = window.setTimeout(() => set(true), 3300);
    else set(false);
    return () => clearTimeout(delay.current);
  }, [frame.playing, preferences.reduced]);
  useEffect(
    () => () => {
      clearTimeout(delay.current);
      if (owns.current && document.fullscreenElement) void document.exitFullscreen().catch(() => {});
    },
    [],
  );
  const track = frame.track;
  if (!track) return null;
  return (
    <Modal title="Full lyrics" full close={close}>
      <section
        className={`text-theatre ${fade && frame.playing ? 'faded' : ''}`}
        onPointerMove={awake}
        aria-label="Lyrics display"
      >
        <VisualLayer surface="lyrics" />
        <div className="theatre-bar spread">
          <button type="button" className="row" onClick={close} title="Return to player">
            <ArrowLeft size={18} />
            <Cover item={track} />
            <span>
              <strong>{track.title}</strong>
              <small>{track.artist}</small>
            </span>
          </button>
          <div className="row">
            <IconButton icon={SlidersHorizontal} label="Text settings" onClick={options} />
            <IconButton
              icon={Fullscreen}
              label="Toggle browser full screen"
              onClick={async () => {
                try {
                  if (document.fullscreenElement) {
                    await document.exitFullscreen();
                    owns.current = false;
                  } else {
                    await document.documentElement.requestFullscreen();
                    owns.current = true;
                  }
                } catch {
                  note('Use the window controls to maximize this display.');
                }
              }}
            />
          </div>
        </div>
        <Display />
        <div className="cluster theatre-controls">
          <Button
            disabled={!frame.controls.includes('previous')}
            onClick={() => command({ action: 'previous' })}
          >
            Previous
          </Button>
          <Button
            primary
            disabled={!frame.controls.includes(frame.playing ? 'pause' : 'play')}
            onClick={() => command({ action: frame.playing ? 'pause' : 'play' })}
          >
            {frame.playing ? 'Pause' : 'Play'}
          </Button>
          <Button
            disabled={!frame.controls.includes('next')}
            onClick={() => command({ action: 'next' })}
          >
            Next
          </Button>
        </div>
      </section>
    </Modal>
  );
}
export function TextPanel({ queue, compact = false }: { queue?: ReactNode; compact?: boolean }) {
  const { frame, t, note, preferences, player } = useRoom();
  const system = useSystem();
  const { prefs, entry, edit } = useLyrics();
  const [full, expand] = useState(false);
  const [out, send] = useState<Window>();
  const [options, set] = useState(false);
  const item = frame.track;
  if (!item || !preferences.modules.lyrics) return queue;
  const spoken = item.kind === 'episode';
  const title = spoken ? 'Transcript' : t('Lyrics');
  const inline = compact && prefs.position === 'compact';
  const showingQueue = !compact && prefs.position !== 'panel';
  function detach() {
    if (system) {
      if (player.source === 'preview') return note('Choose a local track to open a desktop panel.');
      void system.run({ op: 'panel', mode: 'lyrics' });
      return;
    }
    if (out && !out.closed) {
      out.focus();
      return;
    }
    const display = window.open('', '_blank', 'popup,width=680,height=760');
    if (!display) {
      note('This display needs permission to open another window.');
      return;
    }
    display.opener = null;
    send(display);
  }
  return (
    <>
      {compact ? (
        <div className="compact-text">
          {inline && entry && <Display compact />}
          <div className="cluster">
            <Button icon={Mic2} onClick={() => expand(true)}>
              {title}
            </Button>
            <IconButton icon={SlidersHorizontal} label="Text settings" onClick={() => set(true)} />
          </div>
        </div>
      ) : (
        <div className="text-panel">
          {!showingQueue && !full && <VisualLayer surface="lyrics" />}
          <div className="spread text-tabs">
            <div className="cluster">
              <Button
                icon={Mic2}
                aria-pressed={!showingQueue}
                onClick={() => edit({ position: 'panel' })}
              >
                {title}
              </Button>
              <Button
                icon={ListMusic}
                aria-pressed={showingQueue}
                onClick={() => edit({ position: 'queue' })}
              >
                {t('Queue')}
              </Button>
            </div>
            <div className="row">
              <IconButton label="Text settings" icon={SlidersHorizontal} onClick={() => set(true)} />
              <IconButton icon={PictureInPicture2} label="Detach lyrics" onClick={detach} />
              <IconButton icon={Maximize2} label="Full lyrics" onClick={() => expand(true)} />
            </div>
          </div>
          {showingQueue ? (
            queue
          ) : (
            <>
              <Display />
              {entry && (
                <div className="row text-credits">
                  <AudioLines size={16} />{' '}
                  <span>
                    {entry.text.credit ?? entry.text.format.toUpperCase()}
                    {prefs.estimate && quality(entry.text) === 1 ? ' · Estimated word timing' : ''}
                  </span>
                </div>
              )}
            </>
          )}
        </div>
      )}
      {full && <Theatre close={() => expand(false)} options={() => set(true)} />}
      {options && <TextOptions key={item.id} close={() => set(false)} />}
      {out && <Popout win={out} hide={() => send(undefined)} />}
    </>
  );
}
export function UnderCover() {
  const { entry, prefs } = useLyrics();
  const { preferences } = useRoom();
  if (!preferences.modules.lyrics || !entry || prefs.position !== 'compact') return null;
  return (
    <div className="compact-text">
      <Display compact />
    </div>
  );
}
