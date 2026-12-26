// SPDX-License-Identifier: AGPL-3.0-only
import {
  createContext,
  useContext,
  useEffect,
  useEffectEvent,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { Monitor, PictureInPicture2, Mic2, RefreshCw } from 'lucide-react';
import { useRoom } from '../ui/context.tsx';
import { Button, Field, Pick, Section, Toggle } from '../ui/primitives.tsx';
import { useLyrics } from '../lyrics-renderer/service.tsx';
import { useArt } from '../artwork/gallery.tsx';
import { message } from '../ui/assets.tsx';
import {
  Epoch,
  caption,
  card,
  displayLabel,
  type SystemPort,
  type Change,
  type Displays,
  type Status,
} from './model.ts';
export const SystemAccess = createContext<SystemPort | undefined>(undefined);
interface Session {
  media: boolean;
  publish: (on: boolean) => void;
  run: (request: Change) => Promise<void>;
  info?: Status;
  screens: Displays;
}
const Context = createContext<Session | undefined>(undefined);
export function useSystem() {
  return useContext(Context);
}
export function SystemProvider({ children }: { children: ReactNode }) {
  const port = useContext(SystemAccess);
  return port ? <Native port={port}>{children}</Native> : children;
}
function Native({ port, children }: { port: SystemPort; children: ReactNode }) {
  const { player, active, frame, command, next, route, preferences, note } = useRoom();
  const { entry, advance } = useLyrics();
  const { view } = useArt();
  const [media, publish] = useState(false);
  const [info, update] = useState<Status>();
  const [screens, list] = useState<Displays>([]);
  const [generation] = useState(() => new Epoch());
  const live = active && player.source !== 'preview' && Boolean(frame.track);
  const id = live ? frame.track?.id : undefined;
  const lines = useMemo(() => caption(entry?.text), [entry]);
  const pending = useRef(false);
  const send = useEffectEvent(() => {
    const fresh = player.read();
    if (!live || !frame.track || fresh.track?.id !== id || pending.current) return;
    const now = card({ ...fresh, track: frame.track }, generation.current(id));
    if (!now) return;
    const look = preferences.appearance;
    const text = {
      ...lines(fresh.position + advance),
      up: next
        .slice(0, 4)
        .map((t) => displayLabel(t.title))
        .filter((v): v is string => !!v),
      accent: (look.dynamic && view(frame.track).accent) || look.accent,
      light:
        look.theme === 'light' ||
        (look.theme === 'system' && matchMedia('(prefers-color-scheme: light)').matches),
      reduced: preferences.reduced,
    };
    pending.current = true;
    void port
      .change({ op: 'pulse', now, text, media, awake: preferences.awake && route.page === 'player' })
      .catch((error) => {
        if (media) publish(false);
        if (!failure.current) note(message(error, 'The native controller could not update.'));
        failure.current = true;
      })
      .finally(() => {
        pending.current = false;
      });
  });
  const failure = useRef(false);
  const receive = useEffectEvent((value: unknown) => {
    if (!live) return;
    const control = generation.accept(value, player.read());
    if (control) command(control);
  });
  useEffect(() => {
    const off = port
      .subscribe('desktop-transport', (data) => receive(data))
      .catch(() => {
        note('System controls unavailable.');
        return undefined;
      });
    return () => {
      void off.then((fn) => fn?.());
    };
  }, [port, note]);
  useEffect(() => {
    generation.current(id);
    if (!id) {
      publish(false);
      update(undefined);
      return;
    }
    failure.current = false;
    send();
    const timer = window.setInterval(
      () => send(),
      entry
        ? 300
        : (media || (preferences.awake && route.page === 'player')) && frame.playing
          ? 900
          : 1500,
    );
    return () => window.clearInterval(timer);
  }, [id, entry, media, frame.playing, preferences.awake, route.page, generation]);
  useEffect(() => {
    if (!live) return;
    const stop = () => {
      void port.change({ op: 'stop' }).catch(() => {});
    };
    window.addEventListener('pagehide', stop);
    return () => {
      window.removeEventListener('pagehide', stop);
      stop();
    };
  }, [live, port]);
  async function run(request: Change) {
    try {
      const answer = await port.change(request);
      if (answer.type === 'displays') list(answer.value);
      const state = answer.type === 'status' ? answer : await port.change({ op: 'status' });
      if (state.type === 'status') update(state.value);
    } catch (error) {
      note(message(error, 'Desktop control unavailable.'));
    }
  }
  const refresh = useEffectEvent(() => {
    void run({ op: 'displays' });
  });
  useEffect(() => {
    if (route.page === 'settings' && live) refresh();
  }, [route.page, live]);
  return <Context.Provider value={{ media, publish, run, info, screens }}>{children}</Context.Provider>;
}
export function DesktopSettings() {
  const session = useSystem();
  const { player, frame } = useRoom();
  const [target, select] = useState('');
  if (!session) return null;
  const { screens, media, publish, run, info } = session;
  const chosen = screens.find((d) => d.id === target) ?? screens.find((d) => !d.current) ?? screens[0];
  return (
    <Section title="Desktop controls" icon={Monitor}>
      {player.source === 'preview' || !frame.track ? (
        <Field label="Choose a local track" hint="System controls remain off during the sample tour." />
      ) : (
        <>
          <Field
            label="Share with system media controls"
            hint="Title and artist may appear on the lock screen. This permission lasts for this session."
          >
            <Toggle label="System media controls" checked={media} change={publish} />
          </Field>
          <Field
            label="Global transport keys"
            hint="Ctrl + Alt + Shift with J, K or L for previous, play or pause, and next."
          >
            <Toggle
              label="Global transport keys"
              checked={!!info?.keys}
              change={(on) => void run({ op: 'keys', on })}
            />
          </Field>
          {info?.platform === 'macos' && (
            <Field
              label="Local Shortcuts commands"
              hint="Allow this Mac user’s apps to send play, pause, toggle, next and previous."
            >
              <Toggle
                label="Local Shortcuts commands"
                checked={info.automation}
                change={(on) => void run({ op: 'automation', on })}
              />
            </Field>
          )}
          <Field label="Floating panel">
            <div className="row">
              <Button
                icon={PictureInPicture2}
                onClick={() => void run({ op: 'panel', mode: 'compact' })}
              >
                Player
              </Button>
              <Button icon={Mic2} onClick={() => void run({ op: 'panel', mode: 'lyrics' })}>
                Lyrics
              </Button>
            </div>
          </Field>
          <Field label="Full-screen display">
            <Button icon={RefreshCw} onClick={() => void run({ op: 'displays' })}>
              Refresh
            </Button>
            {chosen && (
              <>
                <Pick
                  label="Display"
                  value={chosen.id}
                  change={select}
                  choices={screens.map(
                    (s, i) =>
                      [
                        s.id,
                        `Display ${i + 1} · ${s.width} × ${s.height}${s.current ? ' · current' : ''}`,
                      ] as const,
                  )}
                />
                <Button onClick={() => void run({ op: 'panel', mode: 'stage', display: chosen.id })}>
                  Present
                </Button>
              </>
            )}
          </Field>
        </>
      )}
    </Section>
  );
}
