// SPDX-License-Identifier: AGPL-3.0-only
import { useCallback, useEffect, useRef, useState, type PointerEvent } from 'react';
import {
  Pause,
  Play,
  SkipBack,
  SkipForward,
  Volume2,
  VolumeX,
  Shuffle,
  Repeat,
  Repeat1,
  Timer,
  Maximize2,
  Minimize2,
  ChevronDown,
  Monitor,
  Mic2,
  RotateCcw,
  RotateCw,
  ListMusic,
  ArrowLeftRight,
} from 'lucide-react';
import { time, scrub, delta } from '../player-core/player.ts';
import type { Gesture } from '../settings/index.ts';
import type { Track } from '../protocol/index.ts';
import { useRoom } from './context.tsx';
import { IconButton, Button, Slider, Pick } from './primitives.tsx';
import { ArtMenu, RecordPlayer } from '../artwork/record.tsx';
import { ArtLogo } from '../artwork/gallery.tsx';
import { ChapterControl } from './chapters.tsx';
import { UnderCover } from '../lyrics-renderer/panel.tsx';
import { TextPanel } from '../lyrics-renderer/panel.tsx';
import { Cover, Like, More, TrackList, Empty } from './parts.tsx';

export function PlayButton({ big = false }: { big?: boolean }) {
  const { frame: f, t, command } = useRoom();
  const action = f.playing ? 'pause' : 'play';
  return (
    <IconButton
      className={`primary play ${big ? 'big' : ''}`}
      label={t(f.playing ? 'Pause' : 'Play')}
      disabled={!f.controls.includes(action)}
      onClick={() => command({ action })}
    >
      {f.playing ? (
        <Pause size={big ? 26 : 19} fill="currentColor" />
      ) : (
        <Play size={big ? 25 : 18} fill="currentColor" />
      )}
    </IconButton>
  );
}
export function Jump({ prev = false, big = false }: { prev?: boolean; big?: boolean }) {
  const { frame: f, command, t } = useRoom();
  const episode = f.track?.kind === 'episode';
  const Icon = episode ? (prev ? RotateCcw : RotateCw) : prev ? SkipBack : SkipForward;
  return (
    <IconButton
      label={episode ? (prev ? 'Back 15 seconds' : 'Forward 15 seconds') : t(prev ? 'Previous' : 'Next')}
      onClick={() =>
        command(episode ? delta(f, prev ? -15 : 15) : { action: prev ? 'previous' : 'next' })
      }
      disabled={!f.controls.includes(episode ? 'seek' : prev ? 'previous' : 'next')}
    >
      <Icon size={big ? 26 : 19} fill={episode ? 'none' : 'currentColor'} />
      {episode && <span className="jump">15</span>}
    </IconButton>
  );
}
export function Seek({ compact = false }: { compact?: boolean }) {
  const { frame: f, command } = useRoom();
  const total = f.track?.duration ?? 0;
  const [position, setPosition] = useState<number>();
  const pending = useRef<{ id?: string; value: number } | null>(null);
  const dragging = useRef(false);
  const current = position ?? f.position;
  const finish = () => {
    const last = pending.current;
    pending.current = null;
    dragging.current = false;
    setPosition(undefined);
    if (last && last.id === f.track?.id) command(scrub(f, last.value));
  };
  return (
    <div dir="ltr" className={`seek ${compact ? 'compact' : ''}`}>
      <Slider
        events={{
          onPointerDown(e) {
            e.currentTarget.setPointerCapture(e.pointerId);
            dragging.current = true;
          },
          onPointerUp: finish,
          onPointerCancel: finish,
          onBlur: finish,
        }}
        label="Playback position"
        className="progress"
        disabled={!f.controls.includes('seek')}
        value={total ? current / total : 0}
        step={0.001}
        display={`${time(current)} of ${time(total)}`}
        change={(value) => {
          if (dragging.current) {
            setPosition(Math.round(value * total));
            pending.current = { id: f.track?.id, value };
          } else command(scrub(f, value));
        }}
      />
      <div className="spread mono">
        <span>{time(current)}</span>
        <span>{time(total)}</span>
      </div>
    </div>
  );
}
function Volume() {
  const { frame: f, command } = useRoom();
  const last = useRef(0.5);
  const level = f.volume;
  if (level == null || !f.controls.includes('volume')) return null;
  return (
    <div dir="ltr" className="volume row">
      <IconButton
        label={level ? 'Mute' : 'Unmute'}
        size={18}
        icon={level ? Volume2 : VolumeX}
        onClick={() => {
          if (level) last.current = level;
          command({ action: 'volume', value: level ? 0 : last.current });
        }}
      />
      <Slider
        label="Volume"
        value={level}
        change={(value) => command({ action: 'volume', value })}
        display={`${Math.round(level * 100)}%`}
      />
    </div>
  );
}
export function Mini() {
  const { preferences: p, frame: f, go, t } = useRoom();
  const start = useRef(0);
  const item = f.track;
  if (!item) return null;
  return (
    <div
      className={`mini glass ${p.miniStyle}`}
      onPointerDown={(e) => {
        start.current = e.clientY;
      }}
      onPointerUp={(e) => {
        if (start.current - e.clientY > 50) go('player');
      }}
    >
      <button
        type="button"
        className="row mini-title grow"
        title={t('Now playing')}
        onClick={() => go('player')}
      >
        <Cover item={item} />
        <span className="grow">
          <strong dir="auto" className="clip">
            {item.title}
          </strong>
          {!p.appearance.hideArtist && (
            <small className="clip" dir="auto">
              {item.artist}
            </small>
          )}
        </span>
      </button>
      {p.miniLike && <Like item={item} />}
      <div className="mini-transport row" dir="ltr">
        {p.miniPrevious && <Jump prev />}
        <PlayButton />
        <Jump />
      </div>
      <Seek compact />
      <Volume />
      <IconButton label={t('Queue')} icon={ListMusic} onClick={() => go('queue')} />
      <IconButton label="Expand player" icon={Maximize2} onClick={() => go('player')} />
      <div className="line">
        <span style={{ transform: `scaleX(${f.position / item.duration})` }} />
      </div>
    </div>
  );
}
export function useGesture() {
  const { frame: f, command, like, go, back, route } = useRoom();
  return (action: Gesture) => {
    if (!f.track) return;
    switch (action) {
      case 'toggle':
        command({ action: f.playing ? 'pause' : 'play' });
        break;
      case 'previous':
      case 'next':
        command({ action });
        break;
      case 'seekBack':
      case 'seekAhead':
        command(delta(f, action === 'seekBack' ? -15 : 15));
        break;
      case 'like':
        like(f.track);
        break;
      case 'expand':
        if (route.page === 'player') back();
        else go('player');
    }
  };
}
function Surface({ item }: { item: Track }) {
  const { preferences, back, local, frame } = useRoom();
  const gesture = useGesture();
  const [feedback, show] = useState('');
  const last = useRef({ at: 0, zone: '' });
  const held = useRef<(() => void) | undefined>(undefined);
  const wait = useRef(0);
  const cancel = useCallback(() => {
    clearTimeout(wait.current);
    const restore = held.current;
    held.current = undefined;
    if (restore) {
      restore();
      show('');
      last.current = { at: 0, zone: '' };
    }
    return Boolean(restore);
  }, []);
  const eligible = local && frame.playing && preferences.holdSpeed ? item.id : null;
  useEffect(() => {
    if (!eligible) return;
    const blur = () => {
      cancel();
    };
    window.addEventListener('blur', blur);
    document.addEventListener('visibilitychange', blur);
    return () => {
      window.removeEventListener('blur', blur);
      document.removeEventListener('visibilitychange', blur);
      cancel();
    };
  }, [eligible, cancel]);
  const down = useRef<{ x: number; y: number; id: number } | undefined>(undefined);
  useEffect(() => {
    if (!feedback || held.current) return;
    const timeout = window.setTimeout(() => show(''), 800);
    return () => clearTimeout(timeout);
  }, [feedback]);
  function end(e: PointerEvent<HTMLButtonElement>) {
    const origin = down.current;
    if (!origin || origin.id !== e.pointerId) return;
    down.current = undefined;
    if (cancel()) return;
    const dx = e.clientX - origin.x,
      dy = e.clientY - origin.y;
    if (Math.abs(dy) > 72 && Math.abs(dy) > Math.abs(dx)) {
      if (dy > 0) back();
      return;
    }
    if (Math.abs(dx) > 60) {
      gesture(dx < 0 ? 'next' : 'previous');
      return;
    }
    const rect = e.currentTarget.getBoundingClientRect();
    const x = (e.clientX - rect.left) / rect.width;
    const zone = x < 1 / 3 ? 'left' : x > 2 / 3 ? 'right' : 'middle';
    if (e.timeStamp - last.current.at < 350 && last.current.zone === zone) {
      const action = preferences.gestures[zone];
      gesture(action);
      last.current = { at: 0, zone: '' };
      if (action !== 'off')
        show(
          {
            seekBack: '−15 s',
            seekAhead: '+15 s',
            toggle: 'Play / pause',
            next: 'Next',
            previous: 'Previous',
            like: 'Favorite',
            expand: 'Player',
          }[action],
        );
    } else last.current = { at: e.timeStamp, zone };
  }
  return (
    <button
      type="button"
      className="record-surface"
      aria-label="Cover gestures. Double tap left, middle or right. Use Enter to toggle playback."
      onClick={(e) => {
        if (e.detail === 0) gesture('toggle');
      }}
      onPointerDown={(e) => {
        if (!e.isPrimary || e.button !== 0) return;
        cancel();
        if (eligible && local)
          wait.current = window.setTimeout(() => {
            held.current = local.holdSpeed(eligible);
            if (held.current) show(`${local.audio.playbackRate}×`);
          }, 480);
        down.current = { x: e.clientX, y: e.clientY, id: e.pointerId };
        e.currentTarget.setPointerCapture(e.pointerId);
      }}
      onPointerMove={(e) => {
        const origin = down.current;
        if (origin && !held.current && Math.hypot(e.clientX - origin.x, e.clientY - origin.y) > 14)
          clearTimeout(wait.current);
      }}
      onLostPointerCapture={() => {
        cancel();
        down.current = undefined;
      }}
      onPointerCancel={() => {
        cancel();
        down.current = undefined;
      }}
      onPointerUp={end}
    >
      <Cover item={item} className="large" key={item.id} />
      {feedback && <span className="gesture-feedback">{feedback}</span>}
    </button>
  );
}
export function TimerButton() {
  const { timer, t, open } = useRoom();
  const [remaining, set] = useState(timer.remaining());
  useEffect(() => {
    const id = setInterval(() => set(timer.remaining()), 500);
    return () => clearInterval(id);
  }, [timer]);
  return remaining === null ? (
    <IconButton icon={Timer} label={t('Sleep timer')} onClick={() => open({ type: 'timer' })} />
  ) : (
    <Button
      icon={Timer}
      aria-label="Cancel or change sleep timer"
      onClick={() => open({ type: 'timer' })}
    >
      {time(remaining)}
    </Button>
  );
}
export function Transport() {
  const { preferences: p, frame: f, t, command, open, go, local, edit } = useRoom();
  const item = f.track;
  if (!item) return null;
  const episode = item.kind === 'episode';
  return (
    <div className="control-panel">
      <div className="row song-name">
        <div className="grow">
          <h1 dir="auto">{item.title}</h1>
          {!p.appearance.hideArtist && item.artist && (
            <button
              type="button"
              dir="auto"
              onClick={() => go('library', { by: 'artist', value: item.artist ?? '' })}
            >
              {item.artist}
            </button>
          )}
        </div>
        <Like item={item} />
        <More item={item} />
      </div>
      <Seek key={item.id} />
      <div className="transport" dir="ltr">
        {episode ? (
          <IconButton
            label="Previous episode"
            icon={SkipBack}
            disabled={!f.controls.includes('previous')}
            onClick={() => command({ action: 'previous' })}
          />
        ) : (
          <IconButton
            label={t('Shuffle')}
            icon={Shuffle}
            aria-pressed={f.shuffle}
            disabled={!f.controls.includes('shuffle')}
            onClick={() => command({ action: 'shuffle' })}
          />
        )}
        <Jump prev big />
        <PlayButton big />
        <Jump big />
        {episode ? (
          <IconButton
            label="Next episode"
            icon={SkipForward}
            disabled={!f.controls.includes('next')}
            onClick={() => command({ action: 'next' })}
          />
        ) : (
          <IconButton
            label={t('Repeat') + (f.repeat === 2 ? ' one' : '')}
            icon={f.repeat === 2 ? Repeat1 : Repeat}
            aria-pressed={Boolean(f.repeat)}
            disabled={!f.controls.includes('repeat')}
            onClick={() => command({ action: 'repeat' })}
          />
        )}
      </div>
      <div className="cluster secondary-controls">
        {p.modules.podcasts && episode && <ChapterControl key={item.id} item={item} />}
        {p.modules.timer && <TimerButton />}
        {f.controls.includes('rate') && (
          <Pick
            label="Playback speed"
            value={String(f.rate)}
            choices={[0.5, 0.75, 1, 1.1, 1.25, 1.5, 1.75, 2, 2.5, 3].map(
              (n) => [String(n), `${n}×`] as const,
            )}
            change={(v) => command({ action: 'rate', value: Number(v) })}
          />
        )}
        {!p.appearance.hideDevice && local && (
          <IconButton icon={Monitor} label="Audio output" onClick={() => open({ type: 'output' })} />
        )}
        <Volume />
        <IconButton
          icon={p.layout === 'cinema' ? Minimize2 : Maximize2}
          label={p.layout === 'cinema' ? 'Show sidebar' : 'Cinema view'}
          onClick={() => edit({ layout: p.layout === 'cinema' ? 'split' : 'cinema' })}
        />
        <IconButton label={t('Queue')} icon={ListMusic} onClick={() => go('queue')} />
      </div>
    </div>
  );
}
export function PlayerStage() {
  const { frame: f, back, preferences: p, t, go, next, edit } = useRoom();
  const item = f.track;
  if (!item) return <Empty />;
  return (
    <div className={`stage ${p.layout}`}>
      <div className="stage-toolbar spread">
        <IconButton icon={ChevronDown} label="Minimize player" onClick={back} />
        <div className="eyebrow clip">{item.kind === 'episode' ? 'Episode' : t('Now playing')}</div>
        <div className="row">
          <ArtMenu />
          <IconButton
            icon={ArrowLeftRight}
            label="Compact or split view"
            onClick={() => edit({ layout: p.layout === 'compact' ? 'split' : 'compact' })}
          />
        </div>
      </div>
      <div className="stage-grid">
        <div className="record-column">
          {p.modules.artwork && p.art.mode !== 'cover' ? (
            <RecordPlayer item={item} key={item.id + p.art.mode} />
          ) : (
            <Surface item={item} key={item.id} />
          )}
          <ArtLogo item={item} />
          {p.layout === 'split' && <UnderCover />}
          <Transport />
          {p.layout !== 'split' && <TextPanel compact />}
        </div>
        {p.layout === 'split' && (
          <aside className="side-view">
            <TextPanel
              queue={
                <>
                  <div className="spread">
                    <h2>{t('Queue')}</h2>
                    <Button icon={ListMusic} onClick={() => go('queue')}>
                      See all
                    </Button>
                  </div>
                  <TrackList items={next.slice(0, 6)} empty="You’re at the end of the queue." />
                  {item.album && (
                    <Button
                      icon={Mic2}
                      onClick={() =>
                        go('library', {
                          by: item.kind === 'episode' ? 'show' : 'album',
                          value: item.album ?? '',
                        })
                      }
                    >
                      {item.album}
                    </Button>
                  )}
                </>
              }
            />
          </aside>
        )}
      </div>
    </div>
  );
}
