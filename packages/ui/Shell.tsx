// SPDX-License-Identifier: AGPL-3.0-only
import {
  Suspense,
  lazy,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { SleepTimer, type Player } from '../player-core/player.ts';
import { LocalPlayer } from '../player-core/local.ts';
import { preview } from '../player-core/timeline.ts';
import { GalleryContext, useGallery, Backdrop, Prefetch } from '../artwork/gallery.tsx';
import { collection } from '../player-core/fixtures.ts';
import type { Track, Control } from '../protocol/index.ts';
import { toggle, foreground, type Page, type Preferences, settingsSchema } from '../settings/index.ts';
import { librarySchema, decorate, emptyLibrary, type Scope, type Library } from '../settings/library.ts';
import { RoomContext, type Room, type Runtime, type Sheet, type Route } from './context.tsx';
import { useClock } from './clock.tsx';
import { useLifecycle } from './lifecycle.tsx';
import type { Styles } from './assets.tsx';
import { translate } from './language.tsx';
import { blobRecord, loadLocalFont } from './blobs.tsx';
import { OverlayParent } from './primitives.tsx';
import { useStored, usePreferences, type Edit } from './storage.tsx';
import { VisualProvider } from '../shader-editor/provider.tsx';
import { VisualLayer } from '../shader-editor/Canvas.tsx';
import { Navigation } from './navigation.tsx';
import { Browse, Home, Queue } from './browse.tsx';
import { PlayerStage, Mini } from './transport.tsx';
import { TextProvider } from '../lyrics-renderer/service.tsx';
import { Sheets } from './dialogs.tsx';
import { Startup } from './welcome.tsx';
import { Settings } from './settings.tsx';
import { SystemProvider } from '../system/provider.tsx';
import { AudioProvider } from '../audio/provider.tsx';
const SoundDesk = lazy(() => import('../audio/Desk.tsx'));
const Studio = lazy(() => import('../shader-editor/Studio.tsx'));
export interface ShellProps {
  runtime: Runtime;
  welcome?: boolean;
  source?: Player;
  active?: boolean;
  initialPage?: Page;
  // New identity requests navigation without remounting an active playback source.
  requestedRoute?: Route;
  sample?: boolean;
  landing?: () => void;
  close?: () => void;
  stock?: (path: string) => void;
  onRoute?: (route: Route) => void;
  onSample?: (active: boolean) => void;
  children?: ReactNode;
}
function useDark() {
  const [dark, set] = useState(() => matchMedia('(prefers-color-scheme: dark)').matches);
  useEffect(() => {
    const q = matchMedia('(prefers-color-scheme: dark)');
    const sync = () => set(q.matches);
    q.addEventListener('change', sync);
    return () => q.removeEventListener('change', sync);
  }, []);
  return dark;
}
export function Shell({
  runtime,
  source,
  active = true,
  welcome = true,
  initialPage = 'home',
  requestedRoute,
  landing,
  close,
  stock,
  onRoute,
  onSample,
  sample = false,
  children,
}: ShellProps) {
  const [provided] = useState(() => source ?? new LocalPlayer());
  const [player, setPlayer] = useState<Player>(() => (sample ? preview(collection) : provided));
  const demoing = player.source === 'preview';
  const local = player instanceof LocalPlayer ? player : undefined;
  const root = useRef<HTMLDivElement>(null);
  const main = useRef<HTMLElement>(null);
  const [timer] = useState(() => new SleepTimer());
  const [sheet, open] = useState<Sheet | null>(null);
  const [alert, notify] = useState('');
  const dismiss = useRef(0);
  const note = useCallback((text: string) => {
    notify(text);
    clearTimeout(dismiss.current);
    dismiss.current = window.setTimeout(() => notify(''), 3600);
  }, []);
  useEffect(
    () => () => {
      clearTimeout(dismiss.current);
      provided.dispose();
    },
    [provided],
  );
  useEffect(
    () => () => {
      if (player.source === 'preview') player.dispose();
    },
    [player],
  );
  const [saved, store, temporary] = usePreferences(note);
  const [real, updateReal, unavailable] = useStored('library.v1', librarySchema, emptyLibrary, note);
  const [session, setSession] = useState(saved);
  const [fiction, setFiction] = useState<Library>(() => ({
    ...emptyLibrary(),
    likes: ['sample:pale'],
    playlists: [{ name: 'Tidal studies', items: collection.slice(0, 3).map((i) => i.id) }],
  }));
  const preferences = demoing ? session : saved;
  const library = demoing ? fiction : real;
  const edit: Edit<Preferences> = !demoing
    ? store
    : (change) => {
        const next = settingsSchema.safeParse(
          typeof change === 'function' ? change(session) : { ...session, ...change },
        );
        if (!next.success) {
          note('Check your settings values.');
          return false;
        }
        setSession(next.data);
        return true;
      };
  const update: Edit<Library> = !demoing
    ? updateReal
    : (change) => {
        setFiction((prev) => (typeof change === 'function' ? change(prev) : { ...prev, ...change }));
        return true;
      };
  const t = useMemo(() => translate(preferences.language), [preferences.language]);
  const frame = useClock(player);
  const current = frame.track;
  const shown = useMemo(() => (current ? decorate(current, library) : null), [current, library]);
  const [, refresh] = useState(0);
  useEffect(() => player.subscribe(() => refresh((n) => n + 1)), [player]);
  const next = player.queue().map((item) => decorate(item, library));
  const items = (
    demoing ? collection : local ? local.library() : [...(current ? [current] : []), ...next]
  ).map((item) => decorate(item, library));
  const [route, set] = useState<Route>({ page: sample ? 'player' : initialPage });
  const history = useRef<Route[]>([]);
  const [tucked, hide] = useState(false);
  const last = useRef(0);
  const show = useCallback(
    (dest: Route) => {
      open(null);
      hide(false);
      set(dest);
      onRoute?.(dest);
    },
    [onRoute],
  );
  const go = useCallback(
    (page: Page, scope?: Scope) => {
      if (route.page !== page || route.scope?.by !== scope?.by || route.scope?.value !== scope?.value)
        history.current = [...history.current.slice(-28), route];
      show({ page, scope });
    },
    [route, show],
  );
  const back = useCallback(() => show(history.current.pop() ?? { page: 'home' }), [show]);
  useLayoutEffect(() => {
    if (!active) return;
    main.current?.scrollTo(0, 0);
    if (route.page === 'search')
      main.current?.querySelector<HTMLInputElement>('input[type=search]')?.focus();
    else main.current?.focus({ preventScroll: true });
  }, [route, active]);
  useEffect(() => {
    if (preferences.appearance.typeface !== 'custom') return;
    void blobRecord('font')
      .then((buf) => {
        if (buf instanceof ArrayBuffer) return loadLocalFont(buf);
        throw Error();
      })
      .catch(() => note('Custom font unavailable. Using a system font.'));
  }, [preferences.appearance.typeface, note]);
  const trackId = current?.id;
  const command = useCallback(
    (cmd: Control) => {
      const value = player.read();
      if (!trackId || value.track?.id !== trackId || !value.controls.includes(cmd.action)) return;
      void Promise.resolve(player.run(cmd, trackId))
        .then((result) => {
          if (!result) note('The playback source declined this command.');
        })
        .catch(() => note('Playback control failed.'));
    },
    [player, trackId, note],
  );
  function choose(item: Track, play = false) {
    if (current?.id !== item.id && !player.select) {
      note('Select this item in the source player.');
      return;
    }
    const selected = current?.id === item.id ? true : player.select?.(item.id);
    go('player');
    void Promise.resolve(selected)
      .then((ok) => {
        const live = player.read();
        if (!ok || live.track?.id !== item.id) {
          note('Could not select this item.');
          return;
        }
        if (play && live.controls.includes('play')) return player.run({ action: 'play' }, item.id);
      })
      .catch(() => note('Could not play this item.'));
  }
  function like(item: Track) {
    const before = library.likes.includes(item.id);
    if (update({ likes: toggle(library.likes, item.id) }))
      note(before ? 'Removed from local favorites.' : 'Saved to local favorites.');
  }
  const demo = useCallback(
    (turnOn: boolean, fromLocation = false) => {
      if (turnOn === demoing) return;
      timer.cancel();
      if (turnOn) {
        if (provided instanceof LocalPlayer) provided.audio.pause();
        setSession(saved);
        setPlayer(preview(collection));
      } else setPlayer(provided);
      history.current = [];
      if (fromLocation) {
        open(null);
        hide(false);
        set({ page: turnOn ? 'player' : 'home' });
      } else {
        onSample?.(turnOn);
        show({ page: turnOn ? 'player' : 'home' });
      }
    },
    [timer, provided, onSample, show, saved, demoing],
  );
  const previousSample = useRef(sample);
  useLayoutEffect(() => {
    if (previousSample.current !== sample) demo(sample, true);
    previousSample.current = sample;
  }, [sample, demo]);
  useLayoutEffect(() => {
    if (!requestedRoute) return;
    open(null);
    hide(false);
    history.current = [];
    set(requestedRoute);
  }, [requestedRoute]);
  const room: Room = {
    runtime,
    active,
    player,
    local,
    frame: { ...frame, track: shown },
    items,
    next,
    preferences,
    edit,
    temporary: !demoing && (temporary || unavailable),
    library,
    update,
    route,
    go,
    back,
    open,
    note,
    t,
    command,
    choose,
    like,
    demo,
    timer,
    close,
    stock,
  };
  useLifecycle(room, Boolean(sheet), root);
  const look = preferences.appearance;
  const dark = useDark();
  const theme = look.theme === 'system' ? (dark ? 'dark' : 'light') : look.theme;
  const gallery = useGallery(player.source, preferences, note, frame.playing, active);
  const cover = shown ? gallery.view(shown) : undefined;
  const accent = (look.dynamic && cover?.accent) || look.accent;
  const faces = {
    manrope: "'Manrope Variable',system-ui,sans-serif",
    serif: "'Newsreader Variable',Georgia,serif",
    mono: 'ui-monospace,monospace',
    system: 'system-ui,sans-serif',
    custom: "'Aurisail Private',system-ui,sans-serif",
  };
  const style: Styles = {
    '--text-size': `${preferences.scale * 16}px`,
    '--face': faces[look.typeface],
    '--accent': accent,
    '--on': foreground(accent),
    '--alpha': `${look.opacity}%`,
    '--tone': cover?.accent ?? accent,
    '--shade': cover?.shade ?? '#254b47',
  };
  const stage = route.page === 'player';
  const key = [route.page, route.scope?.by, route.scope?.value].join(':');
  return (
    <RoomContext.Provider value={room}>
      <GalleryContext.Provider value={gallery}>
        <Prefetch />
        <TextProvider>
          <VisualProvider>
            <AudioProvider>
              <SystemProvider>
                <OverlayParent.Provider value={root}>
                  <div
                    className={`aurisail app ${stage ? 'player-open ' : ''}${shown ? 'has-track ' : ''}${demoing ? 'sample ' : ''}${look.gradient ? 'gradients' : ''}`}
                    data-page={route.page}
                    data-source={player.source}
                    lang={preferences.language}
                    dir={preferences.language === 'ar' ? 'rtl' : 'ltr'}
                    data-theme={theme}
                    data-material={look.material}
                    data-reduced={preferences.reduced}
                    ref={root}
                    style={style}
                  >
                    {theme !== 'black' && !look.flat && <Backdrop view={cover} />}
                    <VisualLayer surface={stage ? 'player' : 'navigation'} />
                    <Navigation landing={landing} hidden={preferences.autoHide && tucked && !stage} />
                    <main
                      className="workspace"
                      ref={main}
                      tabIndex={-1}
                      onScroll={(e) => {
                        const y = e.currentTarget.scrollTop;
                        if (y < 40 || y < last.current - 4) hide(false);
                        else if (y > last.current + 5) hide(true);
                        last.current = y;
                      }}
                    >
                      <div className="page-motion" key={key}>
                        {route.page === 'home' ? (
                          <Home />
                        ) : route.page === 'audio' ? (
                          <Suspense fallback={<div role="status">Opening sound desk…</div>}>
                            <SoundDesk />
                          </Suspense>
                        ) : route.page === 'studio' ? (
                          <Suspense fallback={<div role="status">Opening studio…</div>}>
                            <Studio />
                          </Suspense>
                        ) : route.page === 'settings' ? (
                          <Settings />
                        ) : route.page === 'queue' ? (
                          <Queue />
                        ) : stage ? (
                          <PlayerStage />
                        ) : (
                          <Browse />
                        )}
                      </div>
                    </main>
                    {!stage && shown && <Mini />}
                    {local?.status().error && (
                      <div className="play-error" role="alert">
                        {local.status().error}
                      </div>
                    )}
                    <Startup
                      theme={theme}
                      welcome={welcome}
                      manual={sheet?.type === 'tour'}
                      close={() => open(null)}
                    />
                    {sheet && <Sheets sheet={sheet} />}
                    {children}
                    <div role="status" aria-live="polite">
                      {alert && <div className="notice">{alert}</div>}
                    </div>
                  </div>
                </OverlayParent.Provider>
              </SystemProvider>
            </AudioProvider>
          </VisualProvider>
        </TextProvider>
      </GalleryContext.Provider>
    </RoomContext.Provider>
  );
}
