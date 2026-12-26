// SPDX-License-Identifier: AGPL-3.0-only
import { OutputBus } from './graph.ts';
import { canRun, Events, idle, type Player } from './player.ts';
import { trackSchema, type Control, type Frame, type Track } from '../protocol/index.ts';

export const maxQueue = 250;
export const audioTypes =
  'audio/mpeg,audio/mp4,audio/flac,audio/ogg,audio/wav,audio/aac,audio/webm,.m4a,.flac,.opus,.aiff,.wav';
export type Clip = { track: Track; file: File };
const cleanLabel = (text: string) =>
  text
    .replace(/\p{Cc}/gu, ' ')
    .trim()
    .slice(0, 240);
export async function identity(file: File) {
  const material = new TextEncoder().encode(JSON.stringify([file.name, file.size, file.lastModified]));
  const bytes = await crypto.subtle.digest('SHA-256', material);
  return `file:${Array.from(new Uint8Array(bytes).slice(0, 16), (n) => n.toString(16).padStart(2, '0')).join('')}`;
}
export function audioDuration(file: File, create = () => new Audio()): Promise<number> {
  return new Promise((resolve, reject) => {
    const probe = create();
    const url = URL.createObjectURL(file);
    const done = () => {
      clearTimeout(timeout);
      probe.onloadedmetadata = probe.onerror = null;
      const ms = Math.round(probe.duration * 1000);
      probe.removeAttribute('src');
      probe.load();
      URL.revokeObjectURL(url);
      if (Number.isFinite(ms) && ms > 0) resolve(ms);
      else reject(Error('Duration unavailable for this format.'));
    };
    const timeout = setTimeout(done, 8000);
    probe.preload = 'metadata';
    probe.onloadedmetadata = probe.onerror = done;
    probe.src = url;
  });
}

export async function inspect(file: File, episode = false, duration = audioDuration): Promise<Clip> {
  if (
    !file.size ||
    file.size > 2 ** 32 ||
    !/\.(mp3|wav|flac|m4a|opus|aac|ogg|aiff?|weba|webm|mp4)$/i.test(file.name)
  )
    throw Error('Choose a supported local audio file up to 4 GiB.');
  const name = cleanLabel(file.name.replace(/\.[^.]+$/, ''));
  const sep = name.indexOf(' - ');
  const track = trackSchema.parse({
    id: await identity(file),
    kind: episode ? 'episode' : 'local',
    title: sep > 0 ? name.slice(sep + 3) : name,
    artist: sep > 0 ? name.slice(0, sep) : undefined,
    duration: await duration(file),
  });
  return { track, file };
}
export class LocalPlayer implements Player {
  readonly source = 'local';
  readonly bus: OutputBus;
  private list: Clip[] = [];
  private index = 0;
  private src?: string;
  private events = new Events();
  private repeat = 0;
  private shuffle = false;
  private initialOrder: string[] = [];
  private disposed = false;
  private error = '';
  private importing = false;
  private pitchLinked = false;
  private originalRate = 1;
  private generation = 0;
  private outputDelay = 0;
  private anchor = 0;
  private tail?: ReturnType<typeof setTimeout>;
  private drainingUntil = 0;
  private cancelTail = () => {
    clearTimeout(this.tail);
    this.tail = undefined;
    this.drainingUntil = 0;
  };
  private reanchor = () => {
    this.cancelTail();
    this.anchor = Math.max(0, this.audio.currentTime * 1000 || 0);
  };
  /** Only adjusts the displayed clock. Commands always target the source timeline. */
  setOutputDelay(ms: number) {
    const next = Number.isFinite(ms) ? Math.min(2000, Math.max(0, ms)) : 0;
    if (next === this.outputDelay || this.disposed) return;
    this.outputDelay = next;
    this.events.notify();
  }
  readonly subscribe = this.events.on;
  private readonly watched = [
    'playing',
    'pause',
    'timeupdate',
    'seeking',
    'seeked',
    'volumechange',
    'ratechange',
    'durationchange',
  ];
  constructor(
    readonly audio: HTMLAudioElement = new Audio(),
    private readonly scan = inspect,
  ) {
    this.bus = new OutputBus(audio);
    for (const name of this.watched) audio.addEventListener(name, this.events.notify);
    audio.addEventListener('ended', this.ended);
    audio.addEventListener('seeking', this.reanchor);
    audio.addEventListener('playing', this.reanchor);
    audio.addEventListener('error', this.failed);
  }
  private failed = () => {
    this.error = 'This file could not be played. Try another format.';
    this.events.notify();
  };
  private ended = () => {
    this.cancelTail();
    // Give the worker its final zero-padded quanta before replacing the
    // media element. A user command, new clip or disposal cancels this wait.
    if (this.outputDelay > 0 && this.audio.ended) {
      this.drainingUntil = performance.now() + this.outputDelay;
      this.tail = setTimeout(this.finish, this.outputDelay);
      this.events.notify();
    } else this.finish();
  };
  private finish = () => {
    this.cancelTail();
    if (this.repeat === 2) void this.load(this.index, true);
    else if (this.index < this.list.length - 1 || this.repeat === 1) void this.advance(1, true);
    else this.events.notify();
  };
  private release() {
    this.cancelTail();
    this.anchor = 0;
    this.audio.pause();
    this.bus.reset();
    if (this.src) {
      this.audio.removeAttribute('src');
      this.audio.load();
      URL.revokeObjectURL(this.src);
      this.src = undefined;
    }
  }
  private async play() {
    this.cancelTail();
    const url = this.src;
    try {
      await this.audio.play();
      return this.src === url && !this.disposed;
    } catch {
      if (this.src === url && !this.disposed) {
        this.error = 'Playback paused. Press Play to retry.';
        this.events.notify();
      }
      return false;
    }
  }
  private async load(index: number, play = false) {
    const row = this.list[index];
    if (!row || this.disposed) return false;
    this.release();
    this.error = '';
    this.index = index;
    this.src = URL.createObjectURL(row.file);
    this.audio.src = this.src;
    this.audio.preservesPitch = !this.pitchLinked;
    this.audio.defaultPlaybackRate = this.audio.playbackRate = this.originalRate;
    this.events.notify();
    return play ? this.play() : true;
  }
  private advance(step: number, play: boolean) {
    return this.load((this.index + step + this.list.length) % this.list.length, play);
  }
  status() {
    return { error: this.error, importing: this.importing, linked: this.pitchLinked };
  }
  holdSpeed(id: string) {
    const current = this.read();
    if (current.track?.id !== id || !current.playing || current.rate >= 3) return;
    const generation = this.generation;
    const fast = current.rate >= 2 ? 3 : 2;
    this.audio.playbackRate = fast;
    this.events.notify();
    return () => {
      if (this.generation !== generation || this.disposed || this.audio.playbackRate !== fast) return;
      this.audio.playbackRate = this.originalRate;
      this.events.notify();
    };
  }
  linkPitch(linked: boolean) {
    this.pitchLinked = linked;
    this.audio.preservesPitch = !linked;
    this.events.notify();
  }
  async add(files: readonly File[], episode = false) {
    if (this.disposed || this.importing) throw Error('File import is unavailable.');
    if (files.length > maxQueue) throw Error('Choose up to 250 files at once.');
    this.importing = true;
    const generation = this.generation;
    this.events.notify();
    let added = 0;
    try {
      for (const file of files) {
        if (this.disposed || this.list.length === maxQueue) break;
        let row: Clip;
        try {
          row = await this.scan(file, episode);
        } catch {
          continue;
        }
        if (this.disposed || generation !== this.generation) break;
        if (this.list.some((c) => c.track.id === row.track.id)) continue;
        this.list.push(row);
        this.initialOrder.push(row.track.id);
        added++;
        if (this.list.length === 1) await this.load(0);
        this.events.notify();
      }
    } finally {
      this.importing = false;
      this.events.notify();
    }
    return { added, skipped: files.length - added };
  }
  clear() {
    this.generation++;
    this.release();
    this.list = [];
    this.index = 0;
    this.initialOrder = [];
    this.error = '';
    this.events.notify();
  }
  library() {
    return this.list.map((x) => x.track);
  }
  queue() {
    return this.library().slice(this.index + 1);
  }
  select(id: string) {
    return this.load(
      this.list.findIndex((x) => x.track.id === id),
      !this.audio.paused,
    );
  }
  private shuffleList() {
    const item = this.list[this.index];
    if (!item) return;
    this.shuffle = !this.shuffle;
    if (this.shuffle) {
      this.list.splice(this.index, 1);
      this.list.unshift(item);
      for (let i = this.list.length - 1; i > 1; --i) {
        const j = 1 + Math.floor(Math.random() * i);
        const temp = this.list[i];
        if (temp && this.list[j]) {
          this.list[i] = this.list[j];
          this.list[j] = temp;
        }
      }
    } else
      this.list.sort(
        (a, b) => this.initialOrder.indexOf(a.track.id) - this.initialOrder.indexOf(b.track.id),
      );
    this.index = this.list.indexOf(item);
  }
  read(): Frame {
    const track = this.list[this.index]?.track;
    if (!track || this.disposed) return idle();
    const a = this.audio;
    const raw = a.currentTime * 1000 || 0;
    const tail = Math.max(0, this.drainingUntil - performance.now());
    const playing = (!a.paused && !a.ended) || tail > 0;
    const offset = tail || (playing && !a.seeking ? this.outputDelay : 0);
    const heard = Math.max(Math.min(raw, this.anchor), raw - offset * a.playbackRate);
    return {
      track,
      playing,
      position: Math.min(track.duration, Math.max(0, Math.round(heard))),
      rate: a.playbackRate,
      repeat: this.repeat,
      shuffle: this.shuffle,
      volume: a.volume,
      controls: [
        playing ? 'pause' : 'play',
        'previous',
        'next',
        'seek',
        'volume',
        'rate',
        'repeat',
        'shuffle',
      ],
    };
  }
  async run(command: Control, expectedId: string) {
    const frame = this.read();
    if (!canRun(frame, command, expectedId)) return false;
    this.error = '';
    try {
      switch (command.action) {
        case 'play':
          return this.play();
        case 'pause':
          this.cancelTail();
          this.audio.pause();
          break;
        case 'previous':
          return this.advance(-1, frame.playing);
        case 'next':
          return this.advance(1, frame.playing);
        case 'seek':
          this.audio.currentTime = command.value / 1000;
          this.reanchor();
          break;
        case 'volume':
          this.audio.volume = command.value;
          break;
        case 'rate':
          this.audio.playbackRate = command.value;
          this.originalRate = command.value;
          break;
        case 'repeat':
          this.repeat = (this.repeat + 1) % 3;
          break;
        case 'shuffle':
          this.shuffleList();
          break;
      }
      this.events.notify();
      return true;
    } catch {
      return false;
    }
  }
  dispose() {
    this.disposed = true;
    this.events.clear();
    this.bus.dispose();
    for (const name of this.watched) this.audio.removeEventListener(name, this.events.notify);
    this.audio.removeEventListener('ended', this.ended);
    this.audio.removeEventListener('seeking', this.reanchor);
    this.audio.removeEventListener('playing', this.reanchor);
    this.audio.removeEventListener('error', this.failed);
    this.clear();
  }
}
