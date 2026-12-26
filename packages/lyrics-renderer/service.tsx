// SPDX-License-Identifier: AGPL-3.0-only
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { useRoom } from '../ui/context.tsx';
import { useStored, type Edit } from '../ui/storage.tsx';
import { blobRecord, storeRecord, removeRecord } from '../ui/blobs.tsx';
import { demoLyrics } from '../lyrics-core/demo.ts';
import { useClock } from '../ui/clock.tsx';
import { seekTo } from '../lyrics-core/timeline.ts';
import type { Cue } from '../lyrics-core/model.ts';
import type { Track } from '../protocol/index.ts';
import {
  type Entry,
  type LyricsPreferences,
  type Provider,
  type Source,
  lookup,
  cached,
  prefSchema,
  defaults,
  preferred,
  localEntry,
} from '../lyrics-providers/catalog.ts';
import { authorized, type Access } from '../lyrics-providers/remote.ts';
export const vault = { get: blobRecord, put: storeRecord, delete: removeRecord };
export type Connections = Partial<Record<'licensed' | 'secondary', Access>>;
interface ResponseState {
  key: string;
  entry: Entry | null;
  failed: Source[];
}
interface TextState {
  prefs: LyricsPreferences;
  edit: Edit<LyricsPreferences>;
  entry: Entry | null;
  advance: number;
  loading: boolean;
  failures: Source[];
  refresh: () => void;
  override: (entry: Entry | null) => void;
  connections: Connections;
  connect: (connections: Connections) => void;
  seek: (cue: Cue) => void;
}
const TextContext = createContext<TextState | null>(null);
export function useLyrics() {
  const state = useContext(TextContext);
  if (!state) throw Error('Missing lyric context');
  return state;
}
function providers(track: Track, prefs: LyricsPreferences, connections: Connections): Provider[] {
  const list: Provider[] = [];
  for (const id of preferred(track, prefs)) {
    if (id === 'licensed' || id === 'secondary') {
      const access = connections[id];
      if (access) list.push(authorized(id, access, vault));
    } else list.push({ id, fetch: (track) => cached(vault, track, id) });
  }
  return list;
}
export function TextProvider({ children }: { children: ReactNode }) {
  const { player, frame, preferences, note, command, next } = useRoom();
  const sample = player.source === 'preview';
  const [saved, store] = useStored('timing.v1', prefSchema, defaults, note);
  const [example, stage] = useState(defaults);
  const prefs = sample ? example : saved;
  const edit: Edit<LyricsPreferences> = sample
    ? (patch) => {
        stage((old) =>
          prefSchema.parse(typeof patch === 'function' ? patch(old) : { ...old, ...patch }),
        );
        return true;
      }
    : store;
  const [connections, connect] = useState<Connections>({});
  const [response, set] = useState<ResponseState>();
  const [nonce, bump] = useState(0);
  const refresh = useCallback(() => bump((v) => v + 1), []);
  const track = preferences.modules.lyrics ? frame.track : null;
  const id = track?.id;
  const key = JSON.stringify([
    track,
    nonce,
    connections,
    id && prefs.selected[id],
    prefs.order,
    prefs.ranking,
    player.source,
  ]);
  const values = useRef({ track, prefs });
  useEffect(() => {
    values.current = { track, prefs };
  }, [track, prefs]);
  useEffect(() => {
    const t = values.current.track;
    const p = values.current.prefs;
    if (!t) {
      set(undefined);
      return;
    }
    if (sample) {
      const text = demoLyrics(t.id);
      set({
        key,
        entry: text
          ? { ...localEntry('original', text), allowTranslate: false, allowShare: false }
          : null,
        failed: [],
      });
      return;
    }
    const controller = new AbortController();
    const run = async () => {
      try {
        const { entry, failures } = await lookup(
          t,
          providers(t, p, player.source === 'remote' ? {} : connections),
          controller.signal,
          p.selected[t.id] ? 'first' : p.ranking,
        );
        if (!controller.signal.aborted) set({ key, entry, failed: failures });
      } catch {
        if (!controller.signal.aborted) set({ key, entry: null, failed: [...p.order] });
      }
    };
    void run();
    return () => controller.abort();
  }, [sample, connections, key, player.source]);
  const upcoming = next[0]?.id;
  useEffect(() => {
    if (!upcoming || !prefs.prefetch || !id || sample || player.source === 'remote') return;
    // Only warm an already local index. No network look-ahead.
    void blobRecord(`lyrics:1:${upcoming}:original`).catch(() => {});
  }, [id, upcoming, prefs.prefetch, sample, player.source]);
  const latest = response?.key === key ? response : undefined;
  const expiration = latest?.entry?.expires;
  useEffect(() => {
    if (!expiration) return;
    let timer: number;
    function expire() {
      if (!expiration) return;
      const left = expiration - Date.now();
      if (left <= 0)
        set((prev) =>
          prev?.key === key && prev.entry?.expires === expiration ? { ...prev, entry: null } : prev,
        );
      else timer = window.setTimeout(expire, Math.min(left, 86400000));
    }
    expire();
    return () => clearTimeout(timer);
  }, [expiration, key]);
  const advance = id ? (prefs.offsets[id] ?? 0) : 0;
  const duration = track?.duration;
  const seek = useCallback(
    (cue: Cue) => {
      if (duration === undefined) return;
      const value = seekTo(cue, advance, duration);
      if (value !== null) command({ action: 'seek', value });
    },
    [duration, advance, command],
  );
  const value: TextState = {
    entry: latest?.entry ?? null,
    loading: Boolean(track && !latest),
    failures: latest?.failed ?? [],
    prefs,
    edit,
    advance,
    connections,
    connect,
    seek,
    refresh,
    override: (entry) => set({ entry, key, failed: [] }),
  };
  return <TextContext.Provider value={value}>{children}</TextContext.Provider>;
}
export function useLyricTime(owner?: Document) {
  const { advance } = useLyrics();
  const { player, frame, active } = useRoom();
  const state = useClock(player, active && frame.playing ? 40 : 400, owner);
  return useMemo(() => state.position + advance, [state.position, advance]);
}
