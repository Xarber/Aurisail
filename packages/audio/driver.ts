// SPDX-License-Identifier: AGPL-3.0-only
import type { LocalPlayer } from '../player-core/local.ts';
import { named, type Sound } from './model.ts';
export interface Meter {
  rate: number;
  frames?: number;
  delay?: number;
  deviceDelay?: number;
  latency?: number;
  input?: number;
  output?: number;
  rms?: number;
  compression?: number;
  limiting?: number;
  invalid?: number;
  missed?: number;
  gaps?: number;
  skipped?: number;
  blocks?: number;
  processed?: number;
}
export class Monitor {
  private value: Meter = { rate: 48000 };
  private listeners = new Set<() => void>();
  snapshot = () => this.value;
  subscribe = (cb: () => void) => {
    this.listeners.add(cb);
    return () => {
      this.listeners.delete(cb);
    };
  };
  publish(v: Meter) {
    this.value = v;
    for (const cb of this.listeners) cb();
  }
}
type Source = Awaited<ReturnType<LocalPlayer['bus']['connect']>>;
type Job = {
  accept: (curve: Float32Array) => void;
  reject: (why: Error) => void;
  timeout: ReturnType<typeof setTimeout>;
};
const loading = new WeakMap<AudioContext, Promise<void>>();
function install(c: AudioContext) {
  const before = loading.get(c);
  if (before) return before;
  if (!c.audioWorklet) throw Error('Local processing needs an AudioWorklet on a secure page.');
  const result = c.audioWorklet.addModule('/audio/worklet.mjs').catch(() => {
    loading.delete(c);
    throw Error('The local audio processor could not load.');
  });
  loading.set(c, result);
  return result;
}
const gone = () => Error('The local processor stopped.');
export class AudioLink {
  private worker: Worker;
  private loaded: Promise<void>;
  private start?: () => void;
  private fail?: (e: Error) => void;
  private jobs = new Map<number, Job>();
  private serial = 0;
  private node?: AudioWorkletNode;
  private source?: Source;
  private closed = false;
  private wired = false;
  private filter?: ArrayBuffer;
  private audio?: HTMLAudioElement;
  private detachClock?: () => void;
  private drain?: ReturnType<typeof setTimeout>;
  private pipelineMs = 0;
  private monitor: Monitor;
  private alert: (reason: string) => void;
  private boot: ReturnType<typeof setTimeout>;
  private events = ['pause', 'playing', 'emptied', 'ended', 'seeking', 'seeked', 'waiting'];
  constructor(
    monitor: Monitor,
    alert: (reason: string) => void,
    create = () =>
      new Worker('/audio/processor.mjs', { type: 'module', name: 'Aurisail local processing' }),
  ) {
    this.monitor = monitor;
    this.alert = alert;
    this.worker = create();
    this.loaded = new Promise((ok, no) => {
      this.start = ok;
      this.fail = no;
    });
    void this.loaded.catch(() => {});
    this.boot = setTimeout(this.fault, 10000);
    this.worker.onmessage = this.message;
    this.worker.onerror = this.worker.onmessageerror = this.fault;
  }
  get active() {
    return this.wired;
  }
  get rate() {
    return this.source?.context.sampleRate ?? 48000;
  }
  private fault = () => {
    if (this.closed) return;
    const wasPlaying = this.wired;
    if (wasPlaying) this.audio?.pause();
    this.stop();
    this.alert(
      wasPlaying
        ? 'Playback paused. The local processor fell behind or stopped.'
        : 'Local audio processor unavailable. Check your installation.',
    );
  };
  private message = ({ data }: MessageEvent) => {
    if (this.closed) return;
    switch (data.type) {
      case 'loaded':
        clearTimeout(this.boot);
        this.start?.();
        break;
      case 'fault':
        this.fault();
        break;
      case 'ready':
      case 'invalid': {
        const job = this.jobs.get(data.id);
        if (!job) return;
        this.jobs.delete(data.id);
        clearTimeout(job.timeout);
        if (data.type === 'invalid') job.reject(Error(data.message));
        else job.accept(data.curve);
        break;
      }
      case 'meter':
        if (this.wired && !this.audio?.paused && !this.audio?.seeking) {
          const { input, output, rms, compression, limiting, latency, invalid } = data;
          this.monitor.publish({
            ...this.monitor.snapshot(),
            input,
            output,
            rms,
            compression,
            limiting,
            latency,
            invalid,
          });
        }
        break;
      case 'timing':
        if (this.wired) {
          const { frames, delay, missed } = data;
          this.monitor.publish({ ...this.monitor.snapshot(), frames, delay, missed });
        }
        break;
    }
  };
  private reset = ({ type }: Event) => {
    const a = this.audio;
    if (!a || !this.node) return;
    if (a.ended && type === 'pause') return;
    clearTimeout(this.drain);
    if (a.ended && type === 'ended' && this.pipelineMs > 0) {
      this.drain = setTimeout(() => this.reset(new Event('drained')), this.pipelineMs);
      return;
    }
    const running = !a.paused && !a.ended && !a.seeking && type !== 'waiting' && type !== 'emptied';
    this.node.port.postMessage({ type: 'clear', running });
    const { rate, deviceDelay, delay, frames, missed, latency } = this.monitor.snapshot();
    this.monitor.publish({ rate, deviceDelay, delay, frames, missed, latency });
  };
  async update(sound: Sound, filter?: ArrayBuffer, previewRate = 48000) {
    await this.loaded;
    if (this.closed) throw gone();
    const id = ++this.serial;
    const live = Boolean(this.source);
    const changed = this.filter !== filter || this.jobs.size > 0;
    const payload = {
      type: 'set',
      id,
      live,
      rate: live ? this.rate : previewRate,
      preset: { ...named('Session', sound), settings: { ...sound, enabled: live } },
      filter: changed ? (filter ?? null) : undefined,
    };
    return new Promise<Float32Array>((accept, reject) => {
      const timeout = setTimeout(this.fault, 6000);
      this.jobs.set(id, {
        accept: (curve) => {
          if (live) this.filter = filter;
          accept(curve);
        },
        reject,
        timeout,
      });
      try {
        this.worker.postMessage(payload);
      } catch {
        this.fault();
      }
    });
  }
  async open(local: LocalPlayer, sound: Sound, filter?: ArrayBuffer) {
    if (this.source || this.closed) throw gone();
    const source = await local.bus.connect();
    if (this.closed) throw gone();
    this.source = source;
    const { context, input, output } = source;
    const [curve] = await Promise.all([this.update(sound, filter), install(context)]);
    if (this.closed || context.state === 'closed') throw gone();
    this.audio = local.audio;
    const node = new AudioWorkletNode(context, 'aurisail', {
      channelCount: 2,
      channelCountMode: 'explicit',
      outputChannelCount: [2],
      numberOfInputs: 1,
      numberOfOutputs: 1,
    });
    this.node = node;
    node.onprocessorerror = this.fault;
    node.port.onmessage = this.message;
    node.port.onmessageerror = this.fault;
    const { port1, port2 } = new MessageChannel();
    this.worker.postMessage({ type: 'attach', port: port1 }, [port1]);
    node.port.postMessage(
      { type: 'attach', port: port2, running: !this.audio.paused && !this.audio.seeking },
      [port2],
    );
    for (const type of this.events) this.audio.addEventListener(type, this.reset);
    // Keep the dry edge connected until worker setup and output connection succeed.
    node.connect(output);
    input.connect(node);
    input.disconnect(output);
    this.wired = true;
    const unsubscribe = this.monitor.subscribe(() => {
      const { delay = 0, latency = 0, rate, deviceDelay = 0 } = this.monitor.snapshot();
      this.pipelineMs = Math.min(2000, Math.ceil(((delay + latency) * 1000) / rate));
      const estimated = Number.isFinite(deviceDelay) ? Math.max(0, deviceDelay) * 1000 : 0;
      local.setOutputDelay(this.pipelineMs + estimated);
    });
    this.detachClock = () => {
      unsubscribe();
      local.setOutputDelay(0);
    };
    this.monitor.publish({ rate: this.rate, deviceDelay: context.outputLatency });
    return curve;
  }
  stop() {
    if (this.closed) return;
    this.closed = true;
    clearTimeout(this.drain);
    this.detachClock?.();
    this.detachClock = undefined;
    clearTimeout(this.boot);
    this.fail?.(gone());
    for (const job of this.jobs.values()) {
      clearTimeout(job.timeout);
      job.reject(gone());
    }
    this.jobs.clear();
    for (const type of this.events) this.audio?.removeEventListener(type, this.reset);
    this.worker.terminate();
    const node = this.node;
    const source = this.source;
    if (node && source) {
      node.onprocessorerror = null;
      node.port.postMessage({ type: 'close' });
      node.port.close();
      if (source.context.state !== 'closed') {
        if (this.wired) source.input.connect(source.output);
        try {
          source.input.disconnect(node);
        } catch {
          /* input was never connected */
        }
        node.disconnect();
      }
    }
    if (this.wired) this.monitor.publish({ rate: this.rate });
    this.node = undefined;
    this.source = undefined;
    this.audio = undefined;
    this.filter = undefined;
    this.wired = false;
  }
}
