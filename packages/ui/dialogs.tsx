// SPDX-License-Identifier: AGPL-3.0-only
import { useState } from 'react';
import {
  ArrowUpRight,
  Images,
  Disc3,
  UserRound,
  Pin,
  PinOff,
  FilePenLine,
  Ban,
  Heart,
  BookOpen,
  Monitor,
  Speaker,
  Clock,
  Plus,
  Trash2,
  ArrowUp,
  ArrowDown,
  Save,
  Keyboard,
} from 'lucide-react';
import { useAudio } from '../audio/provider.tsx';
import { ArtEditor } from '../artwork/editor.tsx';
import { type Sheet, useRoom } from './context.tsx';
import { Button, IconButton, Pick, Modal, Toggle } from './primitives.tsx';
import { Cover, ImportAudio, Mark } from './parts.tsx';
import { time } from '../player-core/player.ts';
import type { Track } from '../protocol/index.ts';
import { type Tab, destinations, baseTabs, swap, toggle, tabIcons } from '../settings/index.ts';
import { metadata } from '../settings/library.ts';
import { pageLabels, icons } from './navigation.tsx';

export function Details({ item }: { item: Track }) {
  const { library, update, open, note, t } = useRoom();
  const existing = library.overrides[item.id];
  const close = () => open(null);
  return (
    <Modal
      title="Edit local details"
      description="Only your Aurisail library changes. Reopen this file to see the saved title."
      close={close}
    >
      <form
        className="stack"
        onSubmit={(e) => {
          e.preventDefault();
          const form = new FormData(e.currentTarget);
          const release = form.get('release');
          const parsed = metadata.safeParse({
            title: form.get('title'),
            artist: form.get('artist') || undefined,
            album: form.get('album') || undefined,
            summary: form.get('summary') || undefined,
            date: form.get('date') || undefined,
            releaseAt: release ? new Date(String(release)).toISOString() : undefined,
          });
          if (!parsed.success) {
            note('Check the title and dates.');
            return;
          }
          if (update({ overrides: { ...library.overrides, [item.id]: parsed.data } })) close();
        }}
      >
        <label className="stack">
          Title
          <input name="title" defaultValue={item.title} required maxLength={240} />
        </label>
        <label className="stack">
          Artist or host
          <input name="artist" defaultValue={item.artist} maxLength={240} />
        </label>
        <label className="stack">
          Album or show
          <input name="album" defaultValue={item.album} maxLength={240} />
        </label>
        {item.kind === 'episode' && (
          <label className="stack">
            Episode summary
            <textarea name="summary" defaultValue={existing?.summary} rows={4} maxLength={4000} />
          </label>
        )}
        <label className="stack">
          Release date
          <input type="date" name="date" defaultValue={existing?.date} />
        </label>
        <label className="stack">
          Optional countdown · local time
          <input
            type="datetime-local"
            name="release"
            defaultValue={existing?.releaseAt ? localDate(existing.releaseAt) : ''}
          />
        </label>
        <div className="cluster">
          <Button type="submit" icon={Save} primary>
            {t('Save')}
          </Button>
          {existing && (
            <Button
              onClick={() => {
                const overrides = { ...library.overrides };
                delete overrides[item.id];
                if (update({ overrides })) close();
              }}
            >
              Use file details
            </Button>
          )}
        </div>
      </form>
    </Modal>
  );
}
function localDate(iso: string) {
  const d = new Date(iso);
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
}
function ContextMenu({ item }: { item: Track }) {
  const { library, update, open, go, like, t, stock, preferences: p, edit, player } = useRoom();
  const pinned = library.pins.includes(item.id);
  const liked = library.likes.includes(item.id);
  const artist = item.artist,
    album = item.album;
  const close = () => open(null);
  return (
    <Modal title={item.title} close={close}>
      <div className="row">
        <Cover item={item} />
        <div className="grow clip">
          <strong>{artist}</strong>
          <p className="muted clip">{album}</p>
        </div>
        <small>{time(item.duration)}</small>
      </div>
      <div className="action-list">
        <Button icon={Heart} aria-pressed={liked} onClick={() => like(item)}>
          {t('Liked songs')}
          <Mark selected={liked} />
        </Button>
        <Button
          icon={pinned ? PinOff : Pin}
          onClick={() => update({ pins: toggle(library.pins, item.id) })}
        >
          {pinned ? 'Unpin from Home' : 'Pin to Home'}
        </Button>
        {p.modules.podcasts && item.kind === 'episode' && (
          <Button icon={BookOpen} onClick={() => go('library', { by: 'episode', value: item.id })}>
            Episode details
          </Button>
        )}
        {artist && (
          <Button icon={UserRound} onClick={() => go('library', { by: 'artist', value: artist })}>
            View {artist}
          </Button>
        )}
        {album && (
          <Button
            icon={Disc3}
            onClick={() =>
              go('library', { by: item.kind === 'episode' ? 'show' : 'album', value: album })
            }
          >
            {item.kind === 'episode' ? 'View show' : 'View album'}
          </Button>
        )}
        {p.modules.artwork && (player.source === 'local' || player.source === 'spotify') && (
          <Button icon={Images} onClick={() => open({ type: 'artwork', track: item })}>
            Artwork &amp; logos
          </Button>
        )}
        {player.source === 'local' && (
          <Button icon={FilePenLine} onClick={() => open({ type: 'details', track: item })}>
            Edit local details
          </Button>
        )}
        {stock && (
          <Button icon={ArrowUpRight} onClick={() => stock(item.id)}>
            Open in Spotify
          </Button>
        )}
        {p.modules.blocking && item.kind !== 'episode' && player.source !== 'remote' && (
          <>
            <Button icon={Ban} onClick={() => edit({ blockedTracks: toggle(p.blockedTracks, item.id) })}>
              {p.blockedTracks.includes(item.id) ? 'Unblock track' : 'Block track'}
            </Button>
            {artist && (
              <Button
                icon={Ban}
                onClick={() => edit({ blockedArtists: toggle(p.blockedArtists, artist) })}
              >
                {p.blockedArtists.includes(artist) ? 'Unblock artist' : 'Block artist'}
              </Button>
            )}
          </>
        )}
        <h3>Local playlists</h3>
        {library.playlists.map((list, i) => (
          <Button
            key={list.name}
            icon={BookOpen}
            aria-pressed={list.items.includes(item.id)}
            onClick={() =>
              update({
                playlists: library.playlists.map((pl, k) =>
                  i === k ? { ...pl, items: toggle(pl.items, item.id) } : pl,
                ),
              })
            }
          >
            {list.name}
            <Mark selected={list.items.includes(item.id)} />
          </Button>
        ))}
        <Button icon={Plus} onClick={() => open({ type: 'newList', item })}>
          New playlist
        </Button>
      </div>
    </Modal>
  );
}
function NewPlaylist({ item }: { item?: Track }) {
  const { open, note, update, library, go } = useRoom();
  const [name, set] = useState('');
  return (
    <Modal
      title="New local playlist"
      description="Only track references are saved. Open the same files again to restore the playable list."
      close={() => open(null)}
    >
      <form
        className="stack"
        onSubmit={(e) => {
          e.preventDefault();
          const label = name.trim();
          if (library.playlists.some((x) => x.name.toLowerCase() === label.toLowerCase())) {
            note('That playlist name is already in use.');
            return;
          }
          if (
            update({ playlists: [...library.playlists, { name: label, items: item ? [item.id] : [] }] })
          )
            go('library', { by: 'playlist', value: label });
        }}
      >
        <label className="stack">
          Playlist name
          <input value={name} onChange={(e) => set(e.currentTarget.value)} maxLength={64} required />
        </label>
        <Button primary type="submit" disabled={!name.trim()}>
          Create playlist
        </Button>
      </form>
    </Modal>
  );
}
function Timer() {
  const { timer, t, open, note } = useRoom();
  const [minutes, set] = useState('30');
  const close = () => open(null);
  function start(n: number) {
    timer.start(n);
    note(`Sleep timer set for ${n} minutes.`);
    close();
  }
  return (
    <Modal
      title={t('Sleep timer')}
      description="Pause this source at the deadline. Keep Aurisail open. Sleep or background restrictions can delay the pause."
      close={close}
    >
      <div className="stack">
        <div className="cluster">
          {[5, 15, 30, 45, 60, 90].map((n) => (
            <Button key={n} icon={Clock} onClick={() => start(n)}>
              {n} min
            </Button>
          ))}
        </div>
        <form
          className="row"
          onSubmit={(e) => {
            e.preventDefault();
            start(Number(minutes));
          }}
        >
          <input
            className="grow"
            type="number"
            aria-label="Custom minutes"
            required
            min="1"
            max="1440"
            step="1"
            value={minutes}
            onChange={(e) => set(e.currentTarget.value)}
          />
          <Button primary type="submit">
            Set minutes
          </Button>
        </form>
        {timer.remaining() !== null && (
          <Button
            onClick={() => {
              timer.cancel();
              note('Sleep timer canceled.');
              close();
            }}
          >
            Cancel timer · {time(timer.remaining() ?? 0)}
          </Button>
        )}
      </div>
    </Modal>
  );
}
export function FileDialog() {
  const { open, preferences, local } = useRoom();
  return (
    <Modal
      title="Open local audio"
      description="Choose recordings you have permission to play. You can add up to 250 files per session. Clearing the queue releases file access and keeps your saved preferences."
      close={() => open(null)}
    >
      <div className="cluster">
        <ImportAudio primary />
        {preferences.modules.podcasts && <ImportAudio episode />}
        {local && local.library().length > 0 && (
          <Button
            icon={Trash2}
            onClick={() => {
              local.clear();
              open(null);
            }}
          >
            Clear queue
          </Button>
        )}
      </div>
    </Modal>
  );
}
function Output() {
  const { local, note, open, go, preferences } = useRoom();
  const audio = useAudio();
  const options = navigator.mediaDevices as
    (MediaDevices & { selectAudioOutput?: () => Promise<MediaDeviceInfo> }) | undefined;
  const [device, set] = useState('System output');
  const choose = async () => {
    if (!local || !options?.selectAudioOutput) return;
    try {
      const next = await options.selectAudioOutput();
      await audio.output(next.deviceId);
      set(next.label || 'Selected output');
    } catch {
      note('Audio output selection was unavailable or canceled.');
    }
  };
  return (
    <Modal
      title="Audio output"
      description="Only local playback follows this setting. Manage Spotify Connect in Spotify."
      close={() => open(null)}
    >
      <div className="stack">
        <div className="row">
          <Monitor size={22} />
          {local?.bus.sink ? (device === 'System output' ? 'Selected output' : device) : 'System output'}
        </div>
        {preferences.modules.audio && (
          <Button icon={Speaker} onClick={() => go('audio')}>
            Sound desk{audio.state === 'active' ? ' · Active' : ''}
          </Button>
        )}
        {local && 'preservesPitch' in local.audio && (
          <div className="spread">
            <span>Pitch follows speed</span>
            <Toggle
              label="Pitch follows speed"
              checked={local.status().linked}
              change={(v) => local.linkPitch(v)}
            />
          </div>
        )}
        {options?.selectAudioOutput && local && 'setSinkId' in local.audio ? (
          <div className="cluster">
            <Button icon={Speaker} primary onClick={choose}>
              Choose output
            </Button>
            <Button
              onClick={() =>
                void audio
                  .output('')
                  .then(() => set('System output'))
                  .catch(() => note('System output unavailable.'))
              }
            >
              Reset
            </Button>
          </div>
        ) : (
          <p className="muted">Use your system’s sound settings to switch devices.</p>
        )}
      </div>
    </Modal>
  );
}
function Tabs() {
  const { preferences, edit, open, t } = useRoom();
  const [tabs, set] = useState<Tab[]>(preferences.tabs);
  const change = (index: number, patch: Partial<Tab>) =>
    set(tabs.map((tab, i) => (i === index ? { ...tab, ...patch } : tab)));
  const extra = tabs.length < 6 && destinations.find((d) => !tabs.some((x) => x.page === d));
  const close = () => open(null);
  return (
    <Modal
      title="Navigation tabs"
      close={close}
      description="Reorder, rename or remap up to six tabs. The menu always keeps every destination available."
      wide
    >
      <div className="stack">
        {tabs.map((tab, i) => {
          const Icon = icons[tab.icon];
          return (
            <div className="cluster tab-edit" key={tab.page}>
              <Icon size={20} />
              <Pick
                label={`Destination ${i + 1}`}
                value={tab.page}
                choices={destinations.filter((d) => d === tab.page || !tabs.some((x) => x.page === d))}
                change={(page) => change(i, { page })}
              />
              <Pick
                label={`Icon ${i + 1}`}
                choices={tabIcons}
                value={tab.icon}
                change={(icon) => change(i, { icon })}
              />
              <input
                aria-label={`Label ${i + 1}`}
                className="grow"
                placeholder={t(pageLabels[tab.page])}
                value={tab.label ?? ''}
                maxLength={64}
                onChange={(e) => change(i, { label: e.currentTarget.value || undefined })}
              />
              <IconButton
                icon={ArrowUp}
                disabled={i === 0}
                label={`Move up ${tab.page}`}
                onClick={() => set(swap(tabs, i, i - 1))}
              />
              <IconButton
                icon={ArrowDown}
                disabled={i === tabs.length - 1}
                label={`Move down ${tab.page}`}
                onClick={() => set(swap(tabs, i, i + 1))}
              />
              <IconButton
                icon={Trash2}
                disabled={tabs.length < 2}
                label={`Remove ${tab.page}`}
                onClick={() => set(tabs.filter((_, k) => k !== i))}
              />
            </div>
          );
        })}
        <div className="cluster">
          {extra && (
            <Button icon={Plus} onClick={() => set([...tabs, { page: extra, icon: 'star' }])}>
              Add tab
            </Button>
          )}
          <Button onClick={() => set(baseTabs)}>Defaults</Button>
          <Button
            icon={Save}
            primary
            onClick={() => {
              if (edit({ tabs })) close();
            }}
          >
            {t('Save')}
          </Button>
        </div>
      </div>
    </Modal>
  );
}
export function Sheets({ sheet }: { sheet: Sheet }) {
  const { open } = useRoom();
  switch (sheet.type) {
    case 'files':
      return <FileDialog />;
    case 'artwork':
      return <ArtEditor item={sheet.track} />;
    case 'gallery':
      return <ArtEditor />;
    case 'details':
      return <Details item={sheet.track} />;
    case 'context':
      return <ContextMenu item={sheet.track} />;
    case 'newList':
      return <NewPlaylist item={sheet.item} />;
    case 'output':
      return <Output />;
    case 'timer':
      return <Timer />;
    case 'tabs':
      return <Tabs />;
    case 'shortcuts':
      return (
        <Modal title="Keyboard shortcuts" close={() => open(null)}>
          <div className="stack">
            {[
              ['Space', 'Play or pause'],
              ['← / →', 'Seek 15 seconds'],
              ['[ / ]', 'Previous or next'],
              ['M', 'Mute or unmute'],
              ['F', 'Toggle player'],
              ['/', 'Search'],
              [',', 'Settings'],
              ['?', 'Show shortcuts'],
              ['Escape', 'Close dialog or return'],
            ].map(([key, title]) => (
              <div key={key} className="spread">
                <span className="row">
                  <Keyboard size={18} />
                  {title}
                </span>
                <kbd>{key}</kbd>
              </div>
            ))}
          </div>
        </Modal>
      );
    default:
      return null;
  }
}
