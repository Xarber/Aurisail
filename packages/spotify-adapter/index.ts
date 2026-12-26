// SPDX-License-Identifier: AGPL-3.0-only
import {
  type Action,
  type Control,
  type Track,
  type Frame,
  frameSchema,
  trackSchema,
} from '../protocol/index.ts';
import { type Player, canRun, Events, idle } from '../player-core/player.ts';

// Minimal shape of documented Spicetify APIs. Never enumerate player fields
// or forward the host object, even for an authenticated observer.
export interface HostButton {
  deregister(): void;
  register(): void;
}
export interface Host {
  Player: {
    data?: unknown;
    getProgress(): number;
    getDuration(): number;
    isPlaying(): boolean;
    getVolume?(): number;
    getShuffle?(): boolean;
    getRepeat?(): number;
    next?(): void;
    back?(): void;
    play?(): void;
    pause?(): void;
    seek?(position: number): void;
    setVolume?(level: number): void;
    toggleShuffle?(): void;
    toggleRepeat?(): void;
    addEventListener(type: string, listener: () => void): void;
    removeEventListener(type: string, listener: () => void): void;
  };
  Queue?: { nextTracks?: unknown[] };
  Playbar?: {
    Button: new (
      label: string,
      icon: string,
      click: () => void,
      disabled: boolean,
      active: boolean,
      register: boolean,
    ) => HostButton;
  };
  Menu?: { Item: new (label: string, enabled: boolean, click: () => void, icon?: string) => HostButton };
  Platform?: { History?: { push: (path: string) => void } };
}
const object = (v: unknown): Record<string, unknown> =>
  v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {};
const clean = (v: unknown) =>
  typeof v === 'string'
    ? v
        .replace(/\p{Cc}/gu, ' ')
        .trim()
        .slice(0, 240) || undefined
    : undefined;
function localId(uri: string) {
  // Never send the raw local URI, which can include private file metadata.
  let value = 0;
  for (const c of uri) value = (Math.imul(value, 31) + c.charCodeAt(0)) >>> 0;
  return `local:${value.toString(36)}`;
}

export function projectTrack(input: unknown, duration?: number): Track | null {
  const t = object(input);
  const uri = typeof t.uri === 'string' ? t.uri : '';
  const match = /^spotify:(track|episode):[a-zA-Z0-9]{1,64}$/.exec(uri);
  const local = uri.startsWith('spotify:local:') && uri.length <= 2048;
  if ((!match && !local) || t.type === 'ad' || t.provider === 'ad' || t.mediaType === 'ad') return null;
  const meta = object(t.metadata);
  if (
    meta.is_advertisement === true ||
    meta.is_advertisement === 'true' ||
    meta.is_ad === 'true' ||
    meta.is_ad === true
  )
    return null;
  const artist = object(Array.isArray(t.artists) ? t.artists[0] : null);
  const name = clean(t.name) ?? clean(meta.title);
  const d = duration ?? object(t.duration).milliseconds ?? Number(meta.duration);
  return (
    trackSchema.safeParse({
      id: local ? localId(uri) : uri,
      kind: local ? 'local' : match?.[1],
      title: name,
      artist: clean(artist.name) ?? clean(meta.artist_name) ?? clean(meta.show_name),
      album: clean(object(t.album).name) ?? clean(meta.album_title),
      duration: typeof d === 'number' ? Math.round(d) : null,
    }).data ?? null
  );
}
type Method = 'play' | 'pause' | 'next' | 'back' | 'seek' | 'toggleShuffle' | 'toggleRepeat';
const rules: [Action, Method, string, string][] = [
  ['play', 'play', 'Resume', 'Resuming'],
  ['pause', 'pause', 'Pause', 'Pausing'],
  ['previous', 'back', 'SkipPrevious', 'SkippingPrevious'],
  ['next', 'next', 'SkipNext', 'SkippingNext'],
  ['seek', 'seek', 'Seek', 'Seeking'],
  ['shuffle', 'toggleShuffle', 'ToggleShuffle', 'TogglingShuffle'],
  ['repeat', 'toggleRepeat', 'ToggleRepeatContext', 'TogglingRepeatContext'],
];
function allowed(restrictions: Record<string, unknown>, can: string, verb: string) {
  const reasons = restrictions[`disallow${verb}Reasons`];
  return (
    restrictions[`can${can}`] === true &&
    (reasons === undefined || (Array.isArray(reasons) && !reasons.length))
  );
}
export function fromHost(host: Host): Frame {
  try {
    const p = host.Player,
      data = object(p.data),
      track = projectTrack(data.item, p.getDuration());
    if (!track) return idle();
    const playing = p.isPlaying(),
      restrictions = object(data.restrictions);
    const controls: Action[] = [];
    for (const [action, method, can, verb] of rules) {
      if (
        (action === 'play' && playing) ||
        (action === 'pause' && !playing) ||
        (action === 'repeat' && !allowed(restrictions, 'ToggleRepeatTrack', 'TogglingRepeatTrack'))
      )
        continue;
      if (typeof p[method] === 'function' && allowed(restrictions, can, verb)) controls.push(action);
    }
    const vol = p.getVolume?.();
    const volume =
      typeof vol === 'number' && Number.isFinite(vol) && vol >= 0 && vol <= 1 ? vol : undefined;
    if (volume !== undefined && p.setVolume) controls.push('volume');
    const position = Math.max(0, Math.min(track.duration, Math.round(p.getProgress())));
    return (
      frameSchema.safeParse({
        track,
        position,
        playing: playing && !data.isBuffering,
        controls,
        rate: data.speed ?? 1,
        volume,
        shuffle: p.getShuffle?.(),
        repeat: p.getRepeat?.(),
      }).data ?? idle()
    );
  } catch {
    return idle();
  }
}

export function createSpotify(host: Host): Player {
  const p = host.Player;
  const events = new Events();
  const names = ['songchange', 'onplaypause', 'onprogress', 'appchange'];
  let disposed = false;
  const attached: string[] = [];
  const dispose = () => {
    disposed = true;
    for (const name of attached.splice(0)) {
      try {
        p.removeEventListener(name, events.notify);
      } catch {
        /* a replaced host may already be gone */
      }
    }
    events.clear();
  };
  try {
    for (const name of names) {
      p.addEventListener(name, events.notify);
      attached.push(name);
    }
  } catch (error) {
    dispose();
    throw error;
  }
  return {
    source: 'spotify',
    read: () => (disposed ? idle() : fromHost(host)),
    subscribe: events.on,
    dispose,
    queue() {
      if (disposed || !fromHost(host).track) return [];
      try {
        return (host.Queue?.nextTracks ?? [])
          .slice(0, 100)
          .map((row) => projectTrack(object(row).contextTrack ?? row))
          .filter((t) => t !== null);
      } catch {
        return [];
      }
    },
    run(command: Control, expectedId: string) {
      if (disposed || !canRun(fromHost(host), command, expectedId)) return false;
      try {
        switch (command.action) {
          case 'play':
            p.play?.();
            break;
          case 'pause':
            p.pause?.();
            break;
          case 'next':
            p.next?.();
            break;
          case 'previous':
            p.back?.();
            break;
          case 'seek':
            p.seek?.(command.value === 1 ? 0 : command.value);
            break;
          case 'volume':
            p.setVolume?.(command.value);
            break;
          case 'shuffle':
            p.toggleShuffle?.();
            break;
          case 'repeat':
            p.toggleRepeat?.();
            break;
          default:
            return false;
        }
        return true; // dispatched only. The next host event confirms actual state.
      } catch {
        return false;
      }
    },
  };
}
export function destination(uri: string) {
  if (uri === 'spotify:home') return '/';
  if (uri === 'spotify:collection') return '/collection';
  if (uri === 'spotify:search') return '/search';
  const match = /^spotify:(album|artist|playlist|show|episode|track):([0-9A-Za-z]{22})$/.exec(uri);
  return match ? `/${match[1]}/${match[2]}` : null;
}
export function navigate(host: Host, uri: string) {
  const path = destination(uri);
  if (!path || !host.Platform?.History?.push) return false;
  try {
    host.Platform.History.push(path);
    return true;
  } catch {
    return false;
  }
}
