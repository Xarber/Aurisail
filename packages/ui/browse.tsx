// SPDX-License-Identifier: AGPL-3.0-only
import { useEffect, useState } from 'react';
import {
  ArrowUpRight,
  ArrowRight,
  Plus,
  Play,
  Search,
  ArrowLeft,
  Check,
  Heart,
  Music2,
  Disc3,
  Podcast,
  ListMusic,
  UsersRound,
  FolderOpen,
  AudioLines,
} from 'lucide-react';
import type { Track } from '../protocol/index.ts';
import { filterTracks, type Scope, type Order } from '../settings/library.ts';
import { toggle } from '../settings/index.ts';
import { useArt, ArtLogo } from '../artwork/gallery.tsx';
import { Episode } from './chapters.tsx';
import { useRoom } from './context.tsx';
import type { Styles } from './assets.tsx';
import { Button, IconButton, Pick } from './primitives.tsx';
import { Empty, Cover, TrackList, TrackRow, NewList, More } from './parts.tsx';

function StockLink({ route }: { route: string }) {
  const { stock } = useRoom();
  return stock ? (
    <Button icon={ArrowUpRight} onClick={() => stock(route)}>
      Open in Spotify
    </Button>
  ) : null;
}
function Shelf({ title, tracks }: { title: string; tracks: readonly Track[] }) {
  const { choose, preferences: p } = useRoom();
  return tracks.length ? (
    <section className="shelf">
      <h2>{title}</h2>
      <div className="tiles">
        {tracks.slice(0, 8).map((item) => (
          <div key={item.id} className="tile">
            <button type="button" onClick={() => choose(item)}>
              <Cover item={item} />
              <strong className="clip" dir="auto">
                {item.title}
              </strong>
              {!p.appearance.hideArtist && (
                <small className="clip" dir="auto">
                  {item.artist ?? 'Local file'}
                </small>
              )}
            </button>
            <More item={item} />
          </div>
        ))}
      </div>
    </section>
  ) : null;
}
function Lead({ item }: { item: Track }) {
  const { frame: f, t, choose, preferences, go } = useRoom();
  const cover = useArt().view(item);
  return (
    <section className="lead" style={{ '--tone': cover?.accent, '--shade': cover?.shade } as Styles}>
      <div className="lead-text">
        <span className="eyebrow">
          <AudioLines size={17} aria-hidden />
          {item.kind === 'episode' ? 'Episode' : t('Now playing')}
        </span>
        <ArtLogo item={item} />
        <h2 dir="auto">{item.title}</h2>
        {!preferences.appearance.hideArtist && (
          <p dir="auto">{[item.artist, item.album].filter(Boolean).join(' · ')}</p>
        )}
        <div className="cluster">
          <Button primary icon={f.playing ? ArrowUpRight : Play} onClick={() => choose(item, true)}>
            {f.playing ? t('Now playing') : t('Play')}
          </Button>
          <More item={item} />
        </div>
      </div>
      <button
        type="button"
        className="lead-cover"
        aria-label="Show full player"
        onClick={() => go('player')}
      >
        <Cover item={item} featured />
      </button>
    </section>
  );
}
export function Home() {
  const { preferences: p, t, go, frame, items, library, next, player } = useRoom();
  const pins = items.filter((i) => library.pins.includes(i.id));
  const local = player.source === 'local';
  return (
    <div className="content browse">
      <div className="spread page-title">
        <h1>{t('Home')}</h1>
        <StockLink route="spotify:home" />
      </div>
      {frame.track ? <Lead item={frame.track} /> : <Empty />}
      {frame.track && p.appearance.shortcuts && (
        <div className="quick-links">
          {(
            [
              ['likes', t('Liked songs'), Heart],
              ['album', t('Albums'), Disc3],
              ['artist', t('Artists'), UsersRound],
              ['episode', t('Episodes'), Podcast],
            ] as const
          ).map(([by, label, Icon]) => (
            <button
              type="button"
              className="row"
              key={by}
              onClick={() => go('library', { by, value: '' })}
            >
              <Icon size={20} />
              {label}
              <ArrowRight size={16} />
            </button>
          ))}
        </div>
      )}
      <Shelf title="Pinned" tracks={pins} />
      {p.appearance.recommendations && (
        <Shelf
          title={local ? 'Recently opened' : 'Up next'}
          tracks={local ? items.slice().reverse() : next}
        />
      )}
      {items.length > 0 && (
        <>
          <div className="spread block-title">
            <h2>{t('Your collection')}</h2>
            <Button icon={ArrowRight} onClick={() => go('library')}>
              {t('Library')}
            </Button>
          </div>
          <TrackList items={items.slice(0, 5)} />
        </>
      )}
    </div>
  );
}
export function Queue() {
  const { frame, next, t, open, local } = useRoom();
  return (
    <div className="content browse">
      <div className="spread page-title">
        <h1>{t('Queue')}</h1>
        {local && (
          <Button icon={Plus} onClick={() => open({ type: 'files' })}>
            Add files
          </Button>
        )}
      </div>
      {frame.track ? (
        <>
          <h2>{t('Now playing')}</h2>
          <TrackRow item={frame.track} />
          <h2 className="block-title">Up next · {next.length}</h2>
          <TrackList items={next} empty="Your queue ends here." />
        </>
      ) : (
        <Empty />
      )}
    </div>
  );
}
function Countdown({ target }: { target: string }) {
  const [now, set] = useState(Date.now);
  useEffect(() => {
    const timer = setInterval(() => set(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  const seconds = Math.floor((Date.parse(target) - now) / 1000);
  return seconds > 0 ? (
    <p className="mono">
      Release in {Math.floor(seconds / 86400)}d {Math.floor(seconds / 3600) % 24}h{' '}
      {Math.floor(seconds / 60) % 60}m {seconds % 60}s
    </p>
  ) : null;
}
function Entity({ items, scope }: { items: readonly Track[]; scope: Scope }) {
  const { library, update, choose } = useRoom();
  const { view } = useArt();
  const subject =
    scope.by === 'artist' || scope.by === 'album' || scope.by === 'show' ? scope.by : undefined;
  const first = items[0];
  if (!first) return null;
  const name = scope.value;
  const date = library.overrides[first.id]?.date;
  const release = library.overrides[first.id]?.releaseAt;
  const follows = library.artists.includes(name);
  const favorites = items.filter((x) => library.likes.includes(x.id));
  return (
    <>
      <section
        className={`entity row ${scope.by}`}
        style={{ '--tone': view(first, subject).accent } as Styles}
      >
        <Cover item={first} subject={subject} featured />
        <div className="grow">
          <div className="eyebrow">{scope.by}</div>
          <ArtLogo item={first} subject={subject} />
          <h1 dir="auto">{name}</h1>
          <p className="muted">
            {[date, `${items.length} items`, `${favorites.length} liked`].filter(Boolean).join(' · ')}
          </p>
          {release && <Countdown target={release} />}
          <div className="cluster">
            <Button icon={Play} primary onClick={() => choose(first, true)}>
              Play first
            </Button>
            {scope.by === 'artist' && (
              <Button
                icon={follows ? Check : Plus}
                aria-pressed={follows}
                onClick={() => update({ artists: toggle(library.artists, name) })}
              >
                {follows ? 'Following locally' : 'Follow locally'}
              </Button>
            )}
          </div>
        </div>
      </section>
      {scope.by === 'artist' && <Shelf title="Liked songs" tracks={favorites} />}
    </>
  );
}
export function Browse() {
  const { items, route, go, back, t, library, local, open, preferences: p } = useRoom();
  const { view } = useArt();
  const [term, search] = useState('');
  const [order, sort] = useState<Order>('queue');
  const isSearch = route.page === 'search';
  const scope = route.scope ?? { by: 'all', value: '' };
  const index = !scope.value && ['artist', 'album', 'show', 'playlist'].includes(scope.by);
  const entity = Boolean(scope.value);
  const rows = filterTracks(items, library, index ? { by: 'all', value: '' } : scope, term, order);
  const groups = new Map<string, Track | undefined>();
  if (index) {
    if (scope.by === 'playlist') {
      for (const pl of library.playlists) {
        if (pl.name.toLowerCase().includes(term.toLowerCase()))
          groups.set(
            pl.name,
            items.find((i) => pl.items.includes(i.id)),
          );
      }
    } else {
      for (const row of rows) {
        if (
          (scope.by === 'album' && row.kind === 'episode') ||
          (scope.by === 'show' && row.kind !== 'episode')
        )
          continue;
        const name = scope.by === 'artist' ? row.artist : row.album;
        if (name && !groups.has(name)) groups.set(name, row);
      }
    }
  }
  const categories = [
    ['all', 'All', ListMusic],
    ['track', 'Tracks', Music2],
    ['likes', 'Liked songs', Heart],
    ['album', 'Albums', Disc3],
    ['artist', 'Artists', UsersRound],
    ['playlist', 'Playlists', ListMusic],
    ['episode', 'Episodes', Podcast],
    ['show', 'Shows', Podcast],
  ] as const;
  const unfiltered = entity ? filterTracks(items, library, scope) : [];
  if (p.modules.podcasts && scope.by === 'episode' && scope.value && unfiltered[0])
    return <Episode item={unfiltered[0]} key={unfiltered[0].id} />;
  const title = isSearch ? t('Search') : t('Library');
  return (
    <div className="content browse">
      {entity ? (
        <>
          <div className="cluster">
            <IconButton icon={ArrowLeft} label={t('Back')} onClick={back} />
            <span className="eyebrow">{title}</span>
          </div>
          <Entity items={unfiltered} scope={scope} />
          {!unfiltered.length && <h1 className="page-title">{scope.value}</h1>}
        </>
      ) : (
        <div className="spread page-title">
          <h1>{title}</h1>
          {local && (
            <Button icon={FolderOpen} onClick={() => open({ type: 'files' })}>
              {t('Open files')}
            </Button>
          )}
          <StockLink route={isSearch ? 'spotify:search' : 'spotify:collection'} />
        </div>
      )}
      <div className="row find-sort">
        <label className="find grow">
          <Search size={20} />
          <input
            aria-label={isSearch ? 'Search collection' : 'Filter collection'}
            type="search"
            value={term}
            maxLength={240}
            placeholder={entity ? `Find in ${scope.by}` : 'Tracks, artists, albums or shows'}
            onChange={(e) => search(e.currentTarget.value)}
          />
        </label>
        {!index && (
          <Pick<Order>
            label="Sort tracks"
            choices={[
              ['queue', 'In order'],
              ['title', 'Title'],
              ['artist', 'Artist'],
              ['duration', 'Duration'],
              ['recent', 'Newest first'],
            ]}
            value={order}
            change={sort}
          />
        )}
      </div>
      {!entity && (
        <div className="cluster filters">
          {categories
            .filter(([by]) => p.modules.podcasts || !['episode', 'show'].includes(by))
            .map(([by, label, Icon]) => (
              <Button
                key={by}
                icon={Icon}
                aria-pressed={scope.by === by}
                onClick={() => go(route.page, { by, value: '' })}
              >
                {t(label)}
              </Button>
            ))}
        </div>
      )}
      {isSearch && term && rows[0] && !index && (
        <div className="top-result" style={{ '--tone': view(rows[0]).accent } as Styles}>
          <span className="eyebrow">Top result</span>
          <TrackRow item={rows[0]} />
        </div>
      )}
      {index ? (
        <>
          <div className="spread block-title">
            <h2>{t(categories.find(([key]) => key === scope.by)?.[1] ?? 'Collection')}</h2>
            {scope.by === 'playlist' && <NewList />}
          </div>
          {groups.size ? (
            <div className="entity-list">
              {Array.from(groups).map(([name, item]) => (
                <button
                  className="row"
                  type="button"
                  key={name}
                  onClick={() => go('library', { by: scope.by, value: name })}
                >
                  {item ? (
                    <Cover
                      item={item}
                      subject={
                        scope.by === 'artist' || scope.by === 'album' || scope.by === 'show'
                          ? scope.by
                          : undefined
                      }
                    />
                  ) : (
                    <ListMusic />
                  )}
                  <strong dir="auto" className="clip grow">
                    {name}
                  </strong>
                  {scope.by === 'artist' && library.artists.includes(name) && <Check size={18} />}
                  <ArrowRight size={16} />
                </button>
              ))}
            </div>
          ) : (
            <p className="empty-text">No entries here yet.</p>
          )}
        </>
      ) : items.length ? (
        <TrackList
          items={rows}
          empty={
            scope.by === 'playlist'
              ? 'Add a track from its More menu, or reopen the local files used in this playlist.'
              : 'No matching items.'
          }
        />
      ) : (
        <Empty />
      )}
    </div>
  );
}
