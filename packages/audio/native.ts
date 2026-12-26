// SPDX-License-Identifier: AGPL-3.0-only
// Only a trusted local shell may provide this typed port.
import { z } from 'zod';
import { type Sound, type Preset, portable } from './model.ts';
import { Monitor } from './driver.ts';
import type { Spectrum } from '../shader-engine/audio.ts';
const id = z.int().min(1).max(0xffffffff);
const rate = z.int().min(8000).max(192000);
const count = z.int().nonnegative();
const choice = z.strictObject({
  index: count.max(255),
  label: z.string().min(1).max(360),
  kind: z.enum(['cable', 'application', 'output']),
  rate: z.union([rate, z.literal(0)]),
});
const devices = z
  .strictObject({
    kind: z.literal('devices'),
    backend: z.string().max(64),
    list: id,
    choices: z.array(choice).max(256),
  })
  .refine((v) => v.choices.every((p, i) => p.index === i && (p.rate || p.kind === 'application')));
const profile = z.strictObject({
  kind: z.literal('profile'),
  saved: z.strictObject({ revision: z.string().regex(/^[a-f0-9]{64}$/), preset: portable }).nullable(),
});
const ready = z.strictObject({ kind: z.literal('ready'), session: id, rate });
const updated = z.strictObject({ kind: z.literal('updated'), pending: z.boolean() });
const done = z.strictObject({ kind: z.literal('done') });
const unit = z.number().min(0).max(1.001);
const spectrum = z.strictObject({
  bands: z.array(unit).length(32),
  level: unit,
  beat: unit,
  bass: unit,
  mid: unit,
  treble: unit,
});
const nonnegative = z.number().nonnegative();
const status = z.strictObject({
  kind: z.literal('status'),
  reading: z
    .strictObject({
      blocks: count,
      processed: count,
      invalidFrames: count,
      gaps: count,
      skippedReadings: count,
      revision: count,
      meter: z.strictObject({
        frames: count,
        invalid: count,
        inputPeak: nonnegative,
        outputPeak: nonnegative,
        rms: nonnegative,
        compressionDb: nonnegative,
        limitingDb: nonnegative,
        latencyFrames: count,
        bypass: z.boolean(),
      }),
      spectrum: spectrum.nullable(),
    })
    .nullable(),
});
export type Choice = z.infer<typeof choice>;
export type Inventory = z.infer<typeof devices>;
export type Assignment = z.infer<typeof profile>['saved'];
export type Selection = {
  list: number;
  source: number;
  output: number;
  authorized: boolean;
  isolated: boolean;
  analysis: boolean;
};
type Filter = { mode: 'keep' | 'clear' } | { mode: 'load'; wav: string };
type Config = { audio: Sound; filter: Filter };
export type NativeRequest =
  | { op: 'scan' }
  | { op: 'recall'; list: number; output: number }
  | { op: 'save'; list: number; output: number; expected?: string; preset: Preset }
  | { op: 'forget'; list: number; output: number; expected: string }
  | ({ op: 'begin' } & Selection & Config)
  | ({ op: 'adjust'; session: number; order: number } & Config)
  | { op: 'inspect' | 'stop' | 'revokeAnalysis' | 'reset'; session: number };
export type AudioPort = (value: NativeRequest) => Promise<unknown>;

function transfer(data?: ArrayBuffer): Filter {
  if (!data) return { mode: 'clear' };
  if (data.byteLength > 2097152) throw Error('Use an impulse up to 2 MiB.');
  const bytes = new Uint8Array(data);
  let binary = '';
  for (let i = 0; i < bytes.length; i += 16384)
    binary += String.fromCharCode(...bytes.subarray(i, i + 16384));
  return { mode: 'load', wav: btoa(binary) };
}
async function request<T extends z.ZodType>(
  port: AudioPort,
  command: NativeRequest,
  schema: T,
): Promise<z.output<T>> {
  let reply: unknown;
  try {
    reply = await port(command);
  } catch (err) {
    throw Error(
      typeof err === 'string' && err.length < 180 && !/[\p{Cc}\p{Cf}]/u.test(err)
        ? err
        : 'The local audio service did not respond.',
    );
  }
  const parsed = schema.safeParse(reply);
  if (!parsed.success) throw Error('Unexpected response from the audio service.');
  return parsed.data;
}
type Change = { audio: Sound; filter?: ArrayBuffer };
type Session = {
  session: number;
  order: number;
  rate: number;
  analysis: boolean;
  updated?: Change;
  next?: Change;
  adjusting: boolean;
  active: boolean;
};
export type NativeSnapshot = {
  state: 'starting' | 'active';
  source: string;
  output: string;
  rate: number;
  analysis: boolean;
  error?: string;
};
export class NativeDesk {
  private port: AudioPort;
  private listeners = new Set<() => void>();
  private session?: Session;
  private current?: NativeSnapshot;
  private alarm?: ReturnType<typeof setTimeout>;
  private read?: Spectrum;
  private at = -Infinity;
  private notice: (text: string) => void;
  readonly meter = new Monitor();
  constructor(port: AudioPort, note: (text: string) => void) {
    this.port = port;
    this.notice = note;
  }
  subscribe = (cb: () => void) => {
    this.listeners.add(cb);
    return () => {
      this.listeners.delete(cb);
    };
  };
  snapshot = () => this.current;
  private set(state?: NativeSnapshot) {
    this.current = state;
    for (const listener of this.listeners) listener();
  }
  private message(error: unknown) {
    return error instanceof Error ? error.message : 'Check the local audio service.';
  }
  scan() {
    return request(this.port, { op: 'scan' }, devices);
  }
  async profile(cmd: Extract<NativeRequest, { op: 'recall' | 'save' | 'forget' }>) {
    return (await request(this.port, cmd, profile)).saved;
  }
  spectrum(now: number) {
    return this.session?.analysis && now >= this.at && now - this.at < 350 ? this.read : undefined;
  }
  async begin(list: Inventory, choice: Selection, audio: Sound, filter?: ArrayBuffer) {
    const source = list.choices[choice.source],
      output = list.choices[choice.output];
    if (
      this.session ||
      list.list !== choice.list ||
      !source ||
      !output ||
      source.kind === 'output' ||
      output.kind !== 'output' ||
      !choice.authorized ||
      (source.kind === 'cable' && !choice.isolated) ||
      (source.rate !== 0 && source.rate !== output.rate)
    )
      throw Error('Review the selected application, permissions and device rates.');
    const cfg = transfer(filter);
    const item: Session = {
      session: list.list,
      order: 0,
      rate: output.rate,
      analysis: choice.analysis,
      active: false,
      adjusting: false,
      updated: { audio, filter },
    };
    this.session = item;
    const info = {
      source: source.label,
      output: output.label,
      rate: output.rate,
      analysis: item.analysis,
    };
    this.set({ ...info, state: 'starting' });
    try {
      const answer = await request(this.port, { ...choice, op: 'begin', audio, filter: cfg }, ready);
      if (this.session !== item) {
        await this.close(item);
        return;
      }
      if (answer.session !== list.list || answer.rate !== item.rate)
        throw Error('The active route changed. Choose devices again.');
      item.active = true;
      this.meter.publish({ rate: item.rate });
      this.set({ ...info, state: 'active' });
      void this.inspect(item);
    } catch (error) {
      if (this.session === item) {
        this.stop();
        throw error;
      }
    }
  }
  private async close(item: Session) {
    try {
      await request(this.port, { op: 'stop', session: item.session }, done);
    } catch (error) {
      this.notice(this.message(error));
    }
  }
  stop = () => {
    const old = this.session;
    if (!old) return;
    this.session = undefined;
    clearTimeout(this.alarm);
    this.read = undefined;
    this.at = -Infinity;
    this.meter.publish({ rate: old.rate });
    this.set();
    void this.close(old);
  };
  private async inspect(item: Session) {
    if (this.session !== item) return;
    try {
      const { reading: r } = await request(this.port, { op: 'inspect', session: item.session }, status);
      if (this.session !== item) return;
      const now = performance.now();
      if (r) {
        const m = r.meter;
        this.read =
          item.analysis && r.spectrum
            ? { ...r.spectrum, bands: new Float32Array(r.spectrum.bands), source: 'native' }
            : undefined;
        this.at = now;
        this.meter.publish({
          rate: item.rate,
          frames: m.frames,
          latency: m.latencyFrames,
          invalid: r.invalidFrames,
          input: m.inputPeak,
          output: m.outputPeak,
          compression: m.compressionDb,
          limiting: m.limitingDb,
          rms: m.rms,
          gaps: r.gaps,
          skipped: r.skippedReadings,
          processed: r.processed,
          blocks: r.blocks,
        });
      } else if (now - this.at >= 350 && this.meter.snapshot().frames !== undefined) {
        this.meter.publish({ rate: item.rate });
      }
      this.alarm = setTimeout(() => void this.inspect(item), item.analysis ? 50 : 160);
    } catch (error) {
      if (this.session !== item) return;
      this.stop();
      this.notice(this.message(error));
    }
  }
  async change(op: 'reset' | 'revokeAnalysis') {
    const item = this.session;
    if (!item?.active || !this.current) return;
    if (op === 'revokeAnalysis') {
      item.analysis = false;
      this.set({ ...this.current, analysis: false });
    }
    this.read = undefined;
    this.meter.publish({ rate: item.rate });
    try {
      await request(this.port, { op, session: item.session }, done);
    } catch (error) {
      if (this.session === item) {
        this.stop();
        this.notice(this.message(error));
      }
    }
  }
  // Coalesce rapid sliders but never assume a failed impulse has been accepted.
  async adjust(audio: Sound, filter?: ArrayBuffer) {
    const item = this.session;
    if (!item?.active) return;
    item.next = { audio, filter };
    if (item.adjusting) return;
    item.adjusting = true;
    while (item.next && this.session === item) {
      const change = item.next;
      item.next = undefined;
      if (change.audio === item.updated?.audio && change.filter === item.updated.filter) continue;
      try {
        const next =
          change.filter === item.updated?.filter ? { mode: 'keep' as const } : transfer(change.filter);
        await request(
          this.port,
          {
            op: 'adjust',
            session: item.session,
            order: ++item.order,
            audio: change.audio,
            filter: next,
          },
          updated,
        );
        item.updated = change;
        if (this.session === item && this.current?.error)
          this.set({ ...this.current, error: undefined });
      } catch (error) {
        if (this.session === item && this.current)
          this.set({ ...this.current, error: this.message(error) });
      }
    }
    item.adjusting = false;
  }
}
