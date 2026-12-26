// SPDX-License-Identifier: AGPL-3.0-only
import { Bands, silence, type Spectrum } from '../shader-engine/audio.ts';
type Context = AudioContext & { setSinkId?: (id: string) => Promise<void> };
interface Route {
  context: Context;
  input: MediaElementAudioSourceNode;
  output: GainNode;
}
const idle = silence();

// This object belongs to one local-file element. A remote or host player
// cannot attach a graph. No microphone, stream destination or recorder.
export class OutputBus {
  private audio: HTMLAudioElement;
  private create: () => Context;
  private session?: Route;
  private connecting?: Promise<Route>;
  private closed = false;
  private tap?: AnalyserNode;
  private bins = new Float32Array(1024);
  private smoother = new Bands();
  private next = 0;
  private latest = idle;
  private revision = 0;
  private target = '';
  constructor(
    element: HTMLAudioElement,
    create: () => Context = () => new AudioContext({ latencyHint: 'interactive' }),
  ) {
    this.audio = element;
    this.create = create;
  }
  get enabled() {
    return Boolean(this.tap);
  }
  get sink() {
    return this.session ? this.target : this.audio.sinkId || '';
  }
  async output(id: string) {
    if (this.closed || this.connecting) throw Error('Playback graph is busy.');
    if (this.session) {
      if (!this.session.context.setSinkId) throw Error('Use system output settings.');
      await this.session.context.setSinkId(id);
    } else await this.audio.setSinkId(id);
    this.target = id;
  }
  private async open() {
    const context = this.create();
    try {
      await context.resume();
      this.target = this.audio.sinkId || '';
      if (this.target) {
        if (!context.setSinkId) throw Error('Switch to the default output before using local analysis.');
        await context.setSinkId(this.target);
      }
      if (this.closed) throw Error('Playback closed.');
      const output = context.createGain();
      output.connect(context.destination);
      const input = context.createMediaElementSource(this.audio);
      input.connect(output);
      this.session = { context, input, output };
      this.audio.addEventListener('play', this.resume);
      return this.session;
    } catch (error) {
      await context.close().catch(() => {});
      throw error;
    }
  }
  private resume = () => {
    const context = this.session?.context;
    if (context && context.state !== 'running') void context.resume().catch(() => {});
  };
  async connect() {
    if (this.closed) throw Error('Playback closed.');
    if (this.session) {
      await this.session.context.resume();
      return this.session;
    }
    this.connecting ??= this.open().finally(() => {
      this.connecting = undefined;
    });
    return this.connecting;
  }
  reset() {
    this.bins.fill(-Infinity);
    this.next = 0;
    this.latest = idle;
    this.smoother.reset();
  }
  async analyse(on: boolean) {
    const current = ++this.revision;
    if (!on) {
      if (this.session && this.tap) this.session.output.disconnect(this.tap);
      this.tap = undefined;
      this.reset();
      return;
    }
    if (this.tap) return;
    const { context, output } = await this.connect();
    if (this.closed || current !== this.revision) return;
    const node = context.createAnalyser();
    node.fftSize = 2048;
    node.smoothingTimeConstant = 0;
    output.connect(node);
    this.tap = node;
  }
  spectrum(now: number): Spectrum {
    if (!this.tap || this.audio.paused || this.session?.context.state !== 'running') return idle;
    if (now >= this.next || now < this.next - 100) {
      this.tap.getFloatFrequencyData(this.bins);
      this.latest = this.smoother.read(this.bins, this.session.context.sampleRate, now);
      this.next = now + 15;
    }
    return this.latest;
  }
  dispose() {
    if (this.closed) return;
    this.closed = true;
    void this.analyse(false);
    this.audio.removeEventListener('play', this.resume);
    const session = this.session;
    if (session) {
      session.input.disconnect();
      session.output.disconnect();
      void session.context.close().catch(() => {});
      this.session = undefined;
    }
  }
}
