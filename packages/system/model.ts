// SPDX-License-Identifier: AGPL-3.0-only
import { z } from 'zod';
import { accepts, type Control, type Frame } from '../protocol/index.ts';
import { content, type Lyrics } from '../lyrics-core/model.ts';
import { timeline } from '../lyrics-core/timeline.ts';
import type { Spectrum } from '../shader-engine/audio.ts';
export const buttonNames = ['play', 'pause', 'toggle', 'previous', 'next'] as const;
export type Transport = (typeof buttonNames)[number];
const epoch = z.int().min(1).max(0xffffffff);
const ms = z.int().min(0).max(604800000);
const unit = z.number().min(0).max(1);
const label = z.string().min(1).max(480);
export const nowSchema = z
  .strictObject({
    epoch,
    title: label,
    artist: label.nullish(),
    album: label.nullish(),
    duration: ms.positive(),
    position: ms,
    playing: z.boolean(),
    rate: z.number().min(0.25).max(4),
    volume: unit.nullish(),
    toggle: z.boolean(),
    previous: z.boolean(),
    next: z.boolean(),
    seek: z.boolean(),
  })
  .refine((s) => s.position <= s.duration);
export type Now = z.infer<typeof nowSchema>;
export const displayText = z.strictObject({
  line: z.string().max(1600).nullable(),
  ahead: z.string().max(1600).nullable(),
  up: z.array(label).max(4),
  accent: z.string().regex(/^#[0-9a-f]{6}$/i),
  light: z.boolean(),
  reduced: z.boolean(),
});
export type DisplayText = z.infer<typeof displayText>;
export const actionSchema = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.enum(buttonNames) }),
  z.strictObject({ kind: z.literal('seek'), position: ms }),
  z.strictObject({ kind: z.literal('volume'), value: unit }),
]);
export type MediaAction = z.infer<typeof actionSchema>;
export const desktopEvent = z.strictObject({ epoch, action: actionSchema });
export const panelMode = z.enum(['compact', 'lyrics', 'stage']);
export type PanelMode = z.infer<typeof panelMode>;
export const snapshotSchema = z.strictObject({
  mode: panelMode,
  now: nowSchema.nullable(),
  text: displayText.nullable(),
  imageId: epoch.or(z.literal(0)),
  image: z
    .string()
    .max(131072)
    .regex(/^data:image\/png;base64,[A-Za-z0-9+/]+=*$/)
    .optional(),
});
export type Snapshot = z.infer<typeof snapshotSchema>;
export const status = z.strictObject({
  platform: z.enum(['macos', 'windows', 'linux']),
  keys: z.boolean(),
  automation: z.boolean(),
  motion: z.boolean(),
  tray: z.boolean(),
  panel: z.boolean(),
});
export type Status = z.infer<typeof status>;
export const screenList = z
  .array(
    z.strictObject({
      id: z.string().max(80),
      width: z.int().positive(),
      height: z.int().positive(),
      current: z.boolean(),
    }),
  )
  .max(48);
export type Displays = z.infer<typeof screenList>;
export const motion = z.enum(['calibrating', 'ready', 'nod', 'shake']);
export type Motion = z.infer<typeof motion>;
export type Change =
  | { op: 'pulse'; now: Now; text: DisplayText; media: boolean; awake: boolean }
  | { op: 'artwork'; epoch: number; data: string | null }
  | { op: 'feedback'; strong: boolean }
  | { op: 'motion'; sensitivity: number | null }
  | { op: 'keys' | 'automation'; on: boolean }
  | { op: 'stop' | 'status' | 'displays' }
  | { op: 'panel'; mode: PanelMode | 'close'; display?: string };
export type Response =
  { type: 'status'; value: Status } | { type: 'displays'; value: Displays } | { type: 'done' };
export const response = z.discriminatedUnion('type', [
  z.strictObject({ type: z.literal('status'), value: status }),
  z.strictObject({ type: z.literal('displays'), value: screenList }),
  z.strictObject({ type: z.literal('done') }),
]);
export interface SystemPort {
  change(request: Change): Promise<Response>;
  subscribe(
    event: 'desktop-transport' | 'desktop-motion',
    fn: (data: unknown) => void,
  ): Promise<() => void>;
}
export interface PanelPort {
  close(): Promise<void>;
  read(known: number): Promise<Snapshot>;
  send(epoch: number, action: MediaAction): Promise<void>;
}
export function displayLabel(text: string | undefined, limit = 240) {
  return (
    Array.from(text?.replace(/[\p{Cc}\u202a-\u202e\u2066-\u2069]/gu, ' ').trim() ?? '')
      .slice(0, limit)
      .join('') || null
  );
}
export function card(frame: Frame, generation: number): Now | null {
  const { track: t, controls, playing, rate, volume } = frame;
  if (!t) return null;
  const title = displayLabel(t.title);
  if (!title) return null;
  return (
    nowSchema.safeParse({
      epoch: generation,
      title,
      artist: displayLabel(t.artist),
      album: displayLabel(t.album),
      position: Math.round(frame.position),
      duration: t.duration,
      playing,
      rate,
      volume: controls.includes('volume') ? volume : null,
      toggle: controls.includes(playing ? 'pause' : 'play'),
      previous: controls.includes('previous'),
      next: controls.includes('next'),
      seek: controls.includes('seek'),
    }).data ?? null
  );
}
export function caption(doc?: Lyrics) {
  const locate = doc && timeline(doc);
  return (ms: number) => {
    const rows = doc?.cues;
    if (!rows || !locate || rows[0]?.start === undefined) return { line: null, ahead: null };
    const { index, active } = locate(ms);
    const line = displayLabel(
      active.flatMap((i) => (rows[i] ? [content(rows[i])] : [])).join('  ·  '),
      800,
    );
    const next = rows[ms < rows[0].start ? 0 : index + 1];
    return { line, ahead: next ? displayLabel(content(next), 800) : null };
  };
}
export function transport(frame: Frame, action: MediaAction): Control | null {
  let control: Control;
  switch (action.kind) {
    case 'seek':
      control = { action: 'seek', value: action.position };
      break;
    case 'volume':
      control = { action: 'volume', value: action.value };
      break;
    case 'toggle':
      control = { action: frame.playing ? 'pause' : 'play' };
      break;
    case 'play':
      if (frame.playing) return null;
      control = { action: 'play' };
      break;
    case 'pause':
      if (!frame.playing) return null;
      control = { action: 'pause' };
      break;
    default:
      control = { action: action.kind };
  }
  return accepts(frame, control) ? control : null;
}
// An epoch is local to this process. File IDs and service URIs never enter the OS transport.
export class Epoch {
  private id?: string;
  private serial = 0;
  current(id?: string) {
    if (id !== this.id) {
      this.id = id;
      this.serial = (this.serial + 1) >>> 0 || 1;
    }
    return this.serial;
  }
  accept(value: unknown, frame: Frame) {
    const event = desktopEvent.safeParse(value).data;
    if (!event || !this.id || event.epoch !== this.serial || frame.track?.id !== this.id) return null;
    return transport(frame, event.action);
  }
}
export type Touch = 'off' | 'controls' | 'beat' | 'bass';
export class Pattern {
  private last = -Infinity;
  private high = false;
  sample(input: Spectrum | undefined, mode: Touch, now: number) {
    if (
      !input ||
      !['native', 'local'].includes(input.source) ||
      mode === 'off' ||
      mode === 'controls' ||
      !Number.isFinite(now)
    )
      return false;
    const value = mode === 'beat' ? input.beat : input.bass;
    const gate = mode === 'beat' ? 0.68 : 0.39;
    if (value < gate * 0.65) this.high = false;
    if (this.high || !(value >= gate)) return false;
    this.high = true;
    if (now - this.last < 260) return false;
    this.last = now;
    return true;
  }
}
