// SPDX-License-Identifier: AGPL-3.0-only
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type RefObject,
} from 'react';
import { useMotionAllowed } from '../ui/motion.tsx';
import { useRoom } from '../ui/context.tsx';
import { asset, message, type Styles } from '../ui/assets.tsx';
import { database } from '../ui/blobs.tsx';
import type { Player } from '../player-core/player.ts';
import { covers } from '../player-core/fixtures.ts';
import type { Track } from '../protocol/index.ts';
import type { Preferences } from '../settings/index.ts';
import { blank, lookup, MotionBudget, type Edition, type PageSubject, type Change } from './catalog.ts';
import { fetchIndex, readArt, storeArt, URLPool } from './store.ts';
import type { Assets, AssetPart } from './decode.ts';

export interface View {
  path?: string;
  edition?: Edition;
  logo?: Edition;
  accent?: string;
  shade?: string;
  id: string;
}
export function useGallery(
  source: Player['source'],
  p: Preferences,
  note: (text: string) => void,
  playing: boolean,
  active: boolean,
) {
  const [index, set] = useState(blank);
  const [ready, sync] = useState(false);
  const [budget] = useState(() => new MotionBudget());
  const [pool] = useState(
    () => new URLPool(async (item, part) => readArt(await database(), item, part)),
  );
  const remote = source === 'remote',
    sample = source === 'preview';
  const real = !sample && !remote && p.modules.artwork;
  const visible = useMotionAllowed(p.reduced);
  const motion =
    active && visible && !p.art.lowData && p.art.motion && (!p.art.animatePlaying || playing);
  const refresh = useCallback(async () => {
    if (!real) return;
    try {
      const next = await fetchIndex(await database());
      set((prev) => (next.revision >= prev.revision ? next : prev));
      sync(true);
    } catch {
      sync(false);
      note('Local artwork is unavailable. Existing files are unchanged.');
    }
  }, [real, note]);
  useEffect(() => {
    if (real) {
      void refresh();
      window.addEventListener('focus', refresh);
    }
    return () => {
      pool.forget();
      window.removeEventListener('focus', refresh);
    };
  }, [real, refresh, pool]);
  const apply = useCallback(
    async (change: Change, assets?: Assets) => {
      if (!real || !ready) return false;
      try {
        const next = await storeArt(await database(), index.revision, change, assets);
        if (change.op === 'remove') pool.forget(change.id);
        set(next);
        return true;
      } catch (error) {
        note(message(error, 'Could not save artwork. Check available local storage.'));
        await refresh();
        return false;
      }
    },
    [real, ready, index.revision, refresh, pool, note],
  );
  const find = useMemo(() => lookup(real ? index : blank()), [real, index]);
  const view = useCallback(
    (item: Track, subject?: PageSubject): View => {
      const linked = find(item, subject);
      const demo = sample && p.modules.artwork ? covers[item.id] : undefined;
      const edition = linked.cover;
      return {
        id: edition?.id ?? item.id,
        path: demo?.path,
        edition,
        logo: p.art.logos ? linked.logo : undefined,
        accent: edition?.accent ?? demo?.accent,
        shade: edition?.shade ?? demo?.shade,
      };
    },
    [find, p.modules.artwork, p.art.logos, sample],
  );
  return { index: real ? index : blank(), pool, budget, apply, ready: real && ready, view, motion };
}
export const GalleryContext = createContext<ReturnType<typeof useGallery> | null>(null);
export function useArt() {
  const ctx = useContext(GalleryContext);
  if (!ctx) throw Error('Missing artwork collection.');
  return ctx;
}
export function Prefetch() {
  const { next, active, preferences, player } = useRoom();
  const { view, pool } = useArt();
  const nextItem = next[0];
  const edition = nextItem ? view(nextItem).edition : undefined;
  useEffect(() => {
    if (!active || !edition || preferences.art.lowData || player.source === 'remote') return;
    const lease = pool.retain(edition, 'thumb');
    void lease.load.catch(() => {});
    return lease.release;
  }, [active, pool, edition, preferences.art.lowData, player.source]);
  return null;
}
export function useArtURL(edition: Edition | undefined, part: AssetPart, visible: boolean) {
  const { pool } = useArt();
  const [item, show] = useState<{ key: string; url?: string }>();
  const key = `${edition?.id}:${part}`;
  useEffect(() => {
    if (!visible || !edition) return;
    const lease = pool.retain(edition, part);
    let mounted = true;
    void lease.load
      .then((url) => {
        if (mounted) show({ key, url });
      })
      .catch(() => {
        if (mounted) show({ key });
      });
    return () => {
      mounted = false;
      lease.release();
    };
  }, [pool, edition, key, part, visible]);
  return visible && item?.key === key ? (item.url ?? null) : undefined;
}
function useVisible<T extends HTMLElement>(ref: RefObject<T | null>) {
  const [visible, set] = useState(false);
  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    if (!('IntersectionObserver' in window)) {
      set(true);
      return;
    }
    const io = new IntersectionObserver((entries) => set(Boolean(entries.at(-1)?.isIntersecting)), {
      rootMargin: '35px',
    });
    io.observe(element);
    return () => io.disconnect();
  }, [ref]);
  return visible;
}
function Moving({ url, video }: { url: string; video: boolean }) {
  const ref = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.muted = true;
    el.defaultMuted = true;
    el.volume = 0;
    el.src = url;
    void el.play().catch(() => {
      el.hidden = true;
    });
    return () => {
      el.pause();
      el.removeAttribute('src');
      el.load();
    };
  }, [url]);
  return video ? (
    <video ref={ref} muted playsInline loop disableRemotePlayback disablePictureInPicture aria-hidden />
  ) : (
    <img src={url} alt="" draggable="false" />
  );
}
export function EditionImage({
  item,
  priority = 0,
  large = false,
  still = false,
}: {
  item: Edition;
  priority?: number;
  large?: boolean;
  still?: boolean;
}) {
  const { budget, motion } = useArt();
  const { preferences } = useRoom();
  const ref = useRef<HTMLSpanElement>(null);
  const visible = useVisible(ref);
  const [permit, set] = useState<string>();
  const run = visible && !still && motion && item.motion;
  useEffect(() => {
    if (!run) {
      set(undefined);
      return;
    }
    return budget.request({
      pixels: item.width * item.height,
      priority,
      notify: (allowed) => set(allowed ? item.id : undefined),
    });
  }, [budget, run, item, priority]);
  const poster = useArtURL(item, large && !preferences.art.lowData ? 'poster' : 'thumb', visible);
  const moving = useArtURL(item, 'motion', run && permit === item.id);
  return (
    <span className="edition-image" aria-hidden ref={ref}>
      {poster && <img src={poster} alt="" draggable="false" />}
      {poster === null && (
        <span className="image-error" title="Local art unavailable">
          !
        </span>
      )}
      {moving && <Moving key={moving} url={moving} video={item.type === 'video/mp4'} />}
    </span>
  );
}
export function ArtLogo({ item, subject }: { item: Track; subject?: PageSubject }) {
  const { preferences } = useRoom();
  const { view, motion } = useArt();
  const logo = view(item, subject).logo;
  const url = useArtURL(logo, 'poster', Boolean(logo));
  if (!url || !logo?.edit) return null;
  return (
    <img
      alt=""
      className={`artist-mark${motion && preferences.art.drift ? ' drift' : ''}`}
      src={url}
      draggable="false"
      style={{ '--logo-size': `${logo.edit.size}%` } as Styles}
    />
  );
}
export function Backdrop({ view }: { view?: View }) {
  const { preferences, frame } = useRoom();
  const { motion } = useArt();
  const { background } = preferences.art;
  const art = (view?.path || view?.edition) && background !== 'off';
  const style = art ? background : 'off';
  return (
    <div
      className={`backdrop background-${style}${motion && frame.playing ? ' flowing' : ''}`}
      aria-hidden
    >
      {art && view?.path ? (
        <img key={view.path} src={asset(view.path)} alt="" />
      ) : art && view?.edition ? (
        <EditionImage key={view.id} item={view.edition} large priority={3} still={style !== 'edge'} />
      ) : null}
    </div>
  );
}
