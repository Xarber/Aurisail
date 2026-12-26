// SPDX-License-Identifier: AGPL-3.0-only
import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from 'react';
import { useRoom } from '../ui/context.tsx';
import { message } from '../ui/assets.tsx';
import { useStored } from '../ui/storage.tsx';
import { AudioLink, Monitor } from './driver.ts';
import {
  NativeDesk,
  type AudioPort,
  type NativeSnapshot,
  type Inventory,
  type Selection,
} from './native.ts';
export const DesktopAudioPort = createContext<AudioPort | undefined>(undefined);
const emptySubscribe = () => () => {};
const noRoute = () => undefined;
import {
  audioSettings,
  deviceKey,
  findProfile,
  flat,
  shelf,
  stock,
  type Shelf,
  type Sound,
} from './model.ts';

interface SoundRoom {
  desktop?: NativeDesk;
  device?: NativeSnapshot;
  begin: (devices: Inventory, pick: Selection) => Promise<void>;
  state: 'off' | 'starting' | 'active';
  start: (on: boolean) => void;
  canUse: boolean;
  canDesign: boolean;
  monitor: Monitor;
  audio: Sound;
  set: (patch: Partial<Sound>) => void;
  program: (sound: Sound) => void;
  library: Shelf;
  save: (v: Shelf) => boolean;
  response?: Float32Array;
  error?: string;
  rate: number;
  preview: (rate: number) => void;
  filter?: string;
  load: (wav?: File) => Promise<void>;
  output: (id: string) => Promise<void>;
  key: string;
}
const AudioSpace = createContext<SoundRoom | null>(null);
export function useAudio() {
  const v = useContext(AudioSpace);
  if (!v) throw Error('Missing audio session');
  return v;
}

export function AudioProvider({ children }: { children: ReactNode }) {
  const { player, preferences, local, route, runtime, note } = useRoom();
  const allowed = preferences.modules.audio;
  const sample = player.source === 'preview';
  const [stored, persist] = useStored<Shelf>('audio.v1', shelf, stock, note);
  const [demo, simulate] = useState(stock);
  const info = sample ? demo : stored;
  const [monitor] = useState(() => new Monitor());
  const [state, status] = useState<SoundRoom['state']>('off');
  const [error, warn] = useState('');
  const [response, show] = useState<Float32Array>();
  const [filter, keep] = useState<{ name: string; data: ArrayBuffer }>();
  const [key, device] = useState('system');
  const [rate, preview] = useState(48000);
  const link = useRef<AudioLink | undefined>(undefined);
  const previewLink = useRef<AudioLink | undefined>(undefined);
  const generation = useRef(0);
  const fileSerial = useRef(0);
  const canDesign =
    allowed &&
    runtime !== 'extension' &&
    typeof Worker !== 'undefined' &&
    typeof WebAssembly !== 'undefined';
  const canUse =
    canDesign && !!local && typeof AudioWorkletNode !== 'undefined' && globalThis.isSecureContext;
  const audio = info.current;
  const port = useContext(DesktopAudioPort);
  const allowNative = !!port && allowed && !sample && runtime === 'native' && player.source !== 'remote';
  const desktop = useMemo(
    () => (allowNative && port ? new NativeDesk(port, note) : undefined),
    [port, allowNative, note],
  );
  const native = useSyncExternalStore(
    desktop?.subscribe ?? emptySubscribe,
    desktop?.snapshot ?? noRoute,
  );
  useEffect(() => {
    if (!desktop) return;
    const stop = () => desktop.stop();
    const play = () => {
      if (desktop.snapshot()) {
        stop();
        note('Application audio stopped for local file playback.');
      }
    };
    local?.audio.addEventListener('play', play);
    window.addEventListener('pagehide', stop);
    return () => {
      local?.audio.removeEventListener('play', play);
      window.removeEventListener('pagehide', stop);
      stop();
    };
  }, [desktop, local, note]);
  useEffect(() => {
    if (!desktop || native?.state !== 'active') return;
    if (native.analysis && !preferences.modules.visuals) void desktop.change('revokeAnalysis');
    const timer = setTimeout(() => void desktop.adjust(audio, filter?.data), 40);
    return () => clearTimeout(timer);
  }, [native?.state, desktop, audio, filter, native?.analysis, preferences.modules.visuals]);
  async function begin(devices: Inventory, pick: Selection) {
    if (!desktop || link.current || (local && !local.audio.paused))
      throw Error('Pause local playback and turn off file effects first.');
    const output = devices.choices[pick.output];
    if (output) preview(output.rate);
    await desktop.begin(
      devices,
      { ...pick, analysis: pick.analysis && preferences.modules.visuals },
      audio,
      filter?.data,
    );
  }
  function save(v: Shelf) {
    if (sample) {
      const parsed = shelf.safeParse(v);
      if (!parsed.success) {
        note('The profile library could not accept this change.');
        return false;
      }
      simulate(parsed.data);
      return true;
    }
    return persist(v);
  }
  function set(patch: Partial<Sound>) {
    const next = audioSettings.safeParse({ ...audio, ...patch, enabled: false });
    if (!next.success) {
      note('Choose values within the audio limits.');
      return;
    }
    save({ ...info, current: next.data });
  }
  const visible = route.page === 'audio' && canDesign;
  useEffect(() => {
    const revision = ++generation.current;
    status('off');
    if (sample) preview(48000);
    device('system');
    warn('');
    show(undefined);
    keep(undefined);
    if (local?.bus.sink)
      void deviceKey(local.bus.sink)
        .then((id) => {
          if (generation.current === revision) device(id);
        })
        .catch(() => note('This output could not be identified.'));
    if (!allowed && local && link.current?.active) local.audio.pause();
    return () => {
      generation.current++;
      fileSerial.current++;
      if (link.current?.active) local?.audio.pause();
      link.current?.stop();
      link.current = undefined;
    };
  }, [local, allowed, note, sample]);
  useEffect(() => {
    if (!visible || state !== 'off') return;
    try {
      const driver = new AudioLink(new Monitor(), (reason) => {
        if (previewLink.current === driver) {
          previewLink.current = undefined;
          warn(reason);
        }
      });
      previewLink.current = driver;
      return () => {
        driver.stop();
        if (previewLink.current === driver) previewLink.current = undefined;
      };
    } catch {
      warn('The audio designer could not load.');
    }
  }, [visible, state]);
  useEffect(() => {
    if (state === 'starting') return;
    const live = state === 'active';
    const current = live ? link.current : previewLink.current;
    if (!current || (!live && !visible)) return;
    let canceled = false;
    const delay = window.setTimeout(
      () => {
        void current
          .update(audio, live ? filter?.data : undefined, rate)
          .then((curve) => {
            if (canceled) return;
            warn('');
            show(curve);
          })
          .catch((e) => {
            if (canceled) return;
            warn(message(e, 'That change could not be applied.'));
            if (!live) show(undefined);
          });
      },
      live ? 38 : 20,
    );
    return () => {
      canceled = true;
      clearTimeout(delay);
    };
  }, [state, audio, filter, visible, rate]);

  function stop() {
    desktop?.stop();
    link.current?.stop();
    link.current = undefined;
    status('off');
    warn('');
  }
  function program(sound: Sound) {
    if (state !== 'off' || desktop?.snapshot()) {
      local?.audio.pause();
      stop();
    }
    set(sound);
  }
  async function start(on: boolean) {
    if (!on) {
      stop();
      return;
    }
    if (desktop?.snapshot() || link.current || !local || !canUse) return;
    warn('');
    status('starting');
    let current: AudioLink | undefined;
    try {
      current = new AudioLink(monitor, (reason) => {
        if (link.current === current) {
          link.current = undefined;
          status('off');
          warn(reason);
          note(reason);
        }
      });
      link.current = current;
      const curve = await current.open(local, audio, filter?.data);
      if (link.current !== current) return;
      show(curve);
      preview(current.rate);
      status('active');
    } catch (e) {
      if (current && link.current !== current) return;
      stop();
      const reason = message(e, 'The local processor could not start.');
      warn(reason);
      note(reason);
    }
  }
  async function load(wav?: File) {
    const token = ++fileSerial.current;
    if (!wav) {
      keep(undefined);
      set({ convolution: 0 });
      return;
    }
    if (!canDesign) return;
    let check: AudioLink | undefined;
    try {
      if (wav.size > 2097152 || wav.size < 44) throw Error('Use a WAV impulse of at most 2 MiB.');
      const data = await wav.arrayBuffer();
      if (fileSerial.current !== token) return;
      check = new AudioLink(new Monitor(), () => {});
      await check.update(flat(), data, rate);
      if (fileSerial.current !== token) return;
      keep({ name: wav.name, data });
      note('Impulse checked. Set the blend to hear it.');
    } catch (e) {
      if (token === fileSerial.current) note(message(e, 'This impulse could not be loaded.'));
    } finally {
      check?.stop();
    }
  }
  async function output(id: string) {
    if (!local) return;
    const revision = generation.current;
    const next = await deviceKey(id);
    if (revision !== generation.current) return;
    if (link.current) {
      local.audio.pause();
      stop();
    }
    await local.bus.output(id);
    if (revision !== generation.current) return;
    device(next);
    const preset = findProfile(info, next);
    if (preset) {
      set(preset.settings);
      note('Output profile ready. Enable effects when you are ready.');
    } else note('Output changed. Review your settings before enabling effects.');
  }
  return (
    <AudioSpace.Provider
      value={{
        desktop,
        device: native,
        begin,
        state: native?.state ?? state,
        start,
        monitor: native && desktop ? desktop.meter : monitor,
        audio,
        set,
        program,
        canUse,
        canDesign,
        library: info,
        save,
        response,
        error: native?.error ?? error,
        rate: native?.rate ?? rate,
        preview,
        filter: filter?.name,
        load,
        output,
        key,
      }}
    >
      {children}
    </AudioSpace.Provider>
  );
}
