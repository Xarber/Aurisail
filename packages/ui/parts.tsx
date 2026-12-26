// SPDX-License-Identifier: AGPL-3.0-only
import {
  Disc3,
  FileAudio2,
  Plus,
  Heart,
  Ellipsis,
  AudioLines,
  Podcast,
  FolderOpen,
  Music,
  Play,
  ArrowUpRight,
  Check,
  Pin,
} from 'lucide-react';
import { useCallback } from 'react';
import { asset, type Styles, message } from './assets.tsx';
import { time } from '../player-core/player.ts';
import { audioTypes } from '../player-core/local.ts';
import type { Track } from '../protocol/index.ts';
import { EditionImage, useArt } from '../artwork/gallery.tsx';
import type { PageSubject } from '../artwork/catalog.ts';
import { useRoom } from './context.tsx';
import { IconButton, Button, FileButton } from './primitives.tsx';
export function Cover({
  item,
  className = '',
  subject,
  featured = false,
}: {
  item: Track;
  className?: string;
  subject?: PageSubject;
  featured?: boolean;
}) {
  const { view } = useArt();
  const cover = view(item, subject);
  const hero = className.includes('large');
  return (
    <span
      className={`cover ${className}`}
      style={{ '--tone': cover?.accent, '--shade': cover?.shade } as Styles}
    >
      {cover.edition ? (
        <EditionImage
          item={cover.edition}
          large={hero || featured}
          priority={hero ? 8 : featured ? 4 : 1}
        />
      ) : cover.path ? (
        <img src={asset(cover.path)} alt="" draggable="false" loading={className ? 'eager' : 'lazy'} />
      ) : item.kind === 'episode' ? (
        <Podcast />
      ) : (
        <Disc3 />
      )}
    </span>
  );
}
export function Like({ item }: { item: Track }) {
  const { like, library, t } = useRoom();
  const liked = library.likes.includes(item.id);
  return (
    <IconButton
      label={`${t('Favorite')} · ${item.title}`}
      onClick={() => like(item)}
      aria-pressed={liked}
      className="like"
    >
      <Heart size={20} fill={liked ? 'currentColor' : 'none'} />
    </IconButton>
  );
}
export function More({ item }: { item: Track }) {
  const { open, t } = useRoom();
  return (
    <IconButton
      icon={Ellipsis}
      label={`${t('More')} · ${item.title}`}
      onClick={() => open({ type: 'context', track: item })}
    />
  );
}
export function TrackRow({ item, index }: { item: Track; index?: number }) {
  const { frame, choose, preferences, player, library, go } = useRoom();
  const active = frame.track?.id === item.id;
  const selectable = Boolean(player.select) || active;
  return (
    <div className={`track-row ${active ? 'current' : ''}`}>
      {index !== undefined && (
        <span className="track-index mono">
          {active && frame.playing ? <AudioLines size={17} /> : String(index + 1).padStart(2, '0')}
        </span>
      )}
      <button
        type="button"
        className="track-main row grow"
        onClick={() => choose(item, true)}
        disabled={!selectable}
        aria-current={active ? 'true' : undefined}
      >
        <Cover item={item} />
        <span className="grow">
          <strong className="clip" dir="auto">
            {item.title}
          </strong>
          {!preferences.appearance.hideArtist && (
            <small className="clip" dir="auto">
              {item.artist ?? (item.kind === 'episode' ? 'Podcast' : 'Local file')}
            </small>
          )}
        </span>
      </button>
      {library.pins.includes(item.id) && <Pin size={14} aria-label="Pinned" />}
      {item.album && (
        <button
          type="button"
          className="album-link clip"
          onClick={() =>
            go('library', { by: item.kind === 'episode' ? 'show' : 'album', value: item.album ?? '' })
          }
        >
          {item.album}
        </button>
      )}
      <small className="duration mono">{time(item.duration)}</small>
      <Like item={item} />
      <More item={item} />
    </div>
  );
}
export function TrackList({
  items,
  empty = 'No matching tracks.',
}: {
  items: readonly Track[];
  empty?: string;
}) {
  const counts = new Map<string, number>();
  return items.length ? (
    <div className="tracks">
      {items.map((item, i) => (
        <TrackRow
          item={item}
          index={i}
          key={`${item.id}-${counts.set(item.id, (counts.get(item.id) ?? 0) + 1).get(item.id)}`}
        />
      ))}
    </div>
  ) : (
    <p className="empty-text">{empty}</p>
  );
}
export function ImportAudio({
  episode = false,
  primary = false,
}: {
  episode?: boolean;
  primary?: boolean;
}) {
  const { local, note, t, open, go } = useRoom();
  const add = useCallback(
    async (files: File[]) => {
      if (!local) return;
      open(null);
      note('Checking local files…');
      try {
        const { added, skipped } = await local.add(files, episode);
        if (added) go('library');
        note(
          `${added} added${skipped ? ` · ${skipped} unsupported, duplicate or over the queue limit` : ''}`,
        );
      } catch (e) {
        note(message(e));
      }
    },
    [local, episode, go, note, open],
  );
  if (!local) return null;
  return (
    <FileButton
      primary={primary}
      files={add}
      multiple
      accept={audioTypes}
      icon={episode ? Podcast : FolderOpen}
      disabled={local.status().importing}
    >
      {episode ? 'Open episodes' : t('Open files')}
    </FileButton>
  );
}
export function Empty() {
  const { player, demo, t, stock, preferences } = useRoom();
  const isSpotify = player.source === 'spotify';
  return (
    <section className="empty-player">
      <div className="empty-record" aria-hidden>
        <span>
          <Music size={28} />
        </span>
      </div>
      <div className="stack">
        <div className="eyebrow">
          <FileAudio2 size={16} /> {isSpotify ? 'Spotify Desktop' : 'This device'}
        </div>
        <h2>{isSpotify ? 'Ready when you are.' : 'What’s in rotation?'}</h2>
        <p>
          {isSpotify
            ? 'Play an available song or episode in Spotify to follow it here.'
            : 'Open audio you have permission to play. Files stay on this device for the session.'}
        </p>
        <div className="cluster">
          {stock ? (
            <Button primary icon={ArrowUpRight} onClick={() => stock('spotify:home')}>
              Open Spotify
            </Button>
          ) : (
            <ImportAudio primary />
          )}
          <Button icon={Play} onClick={() => demo(true)}>
            Try silent demo
          </Button>
        </div>
        {!isSpotify && preferences.modules.podcasts && (
          <div>
            <ImportAudio episode />
          </div>
        )}
      </div>
      <span className="visually-hidden">{t('Your collection')}</span>
    </section>
  );
}
export function NewList() {
  const { open } = useRoom();
  return (
    <Button icon={Plus} onClick={() => open({ type: 'newList' })}>
      New playlist
    </Button>
  );
}
export function Mark({ selected }: { selected: boolean }) {
  const { preferences } = useRoom();
  return selected ? (
    <span className={`mark ${preferences.appearance.circled ? 'circled' : ''}`}>
      <Check size={16} aria-hidden />
    </span>
  ) : null;
}
