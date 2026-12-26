// SPDX-License-Identifier: AGPL-3.0-only
import { z } from 'zod';

// No URLs, credentials, rich text, byte payloads, or arbitrary actions.
export const PROTOCOL_VERSION = 1;
export const MAX_FRAME = 8192;
const stamp = z
  .int()
  .nonnegative()
  .max(7 * 86400_000);
const label = z
  .string()
  .trim()
  .min(1)
  .max(240)
  .regex(/^[^\x00-\x1F\x7F]+$/u);
const itemId = z.string().regex(/^[a-zA-Z0-9._:-]{1,112}$/);
export const trackSchema = z.strictObject({
  id: itemId,
  kind: z.enum(['track', 'episode', 'local']),
  title: label,
  artist: label.optional(),
  album: label.optional(),
  duration: stamp.positive(),
});
export type Track = z.infer<typeof trackSchema>;
const buttons = ['play', 'pause', 'next', 'previous', 'shuffle', 'repeat'] as const;
export const controlSchema = z.discriminatedUnion('action', [
  z.strictObject({ action: z.enum(buttons) }),
  z.strictObject({ action: z.literal('seek'), value: stamp }),
  z.strictObject({ action: z.literal('volume'), value: z.number().min(0).max(1) }),
  z.strictObject({ action: z.literal('rate'), value: z.number().min(0.5).max(3) }),
]);
export type Control = z.infer<typeof controlSchema>;
export type Action = Control['action'];
const actionSchema = z.enum([...buttons, 'seek', 'volume', 'rate']);
export const frameSchema = z
  .strictObject({
    track: trackSchema.nullable(),
    position: stamp,
    playing: z.boolean(),
    rate: z.number().min(0.25).max(4),
    controls: z.array(actionSchema).max(9),
    volume: z.number().min(0).max(1).optional(),
    shuffle: z.boolean().optional(),
    repeat: z.int().min(0).max(2).optional(),
  })
  .refine((f) =>
    f.track ? f.position <= f.track.duration : !f.playing && f.position === 0 && f.controls.length === 0,
  );
export type Frame = z.infer<typeof frameSchema>;
export type Role = 'host' | 'view' | 'control';
const serial = z.int().positive();
export const packetSchema = z.discriminatedUnion('type', [
  z.strictObject({ type: z.literal('state'), seq: serial, frame: frameSchema }),
  z.strictObject({ type: z.literal('control'), seq: serial, track: itemId, command: controlSchema }),
]);
export type Packet = z.infer<typeof packetSchema>;
export function parsePacket(data: unknown): Packet | null {
  if (
    typeof data !== 'string' ||
    data.length > MAX_FRAME ||
    new TextEncoder().encode(data).length > MAX_FRAME
  )
    return null;
  try {
    return packetSchema.safeParse(JSON.parse(data)).data ?? null;
  } catch {
    return null;
  }
}

export function accepts(frame: Frame, command: Control) {
  return (
    !!frame.track &&
    frame.controls.includes(command.action) &&
    !(command.action === 'seek' && command.value > frame.track.duration) &&
    !(command.action === 'rate' && frame.track.kind === 'track')
  );
}

// Server-owned authentication and time, never read either from an incoming frame.
export class Session {
  private previous = 0;
  private revoked = false;
  constructor(
    readonly role: Role,
    readonly expiresAt: number,
  ) {}
  revoke() {
    this.revoked = true;
  }
  active(now: number) {
    return !this.revoked && now < this.expiresAt;
  }
  receive(data: unknown, now: number, latest: Frame | null): Packet | null {
    if (!this.active(now) || this.role === 'view') return null;
    const packet = parsePacket(data);
    if (!packet || packet.seq <= this.previous) return null;
    if (packet.type === 'control') {
      if (
        this.role !== 'control' ||
        latest?.track?.id !== packet.track ||
        !accepts(latest, packet.command)
      )
        return null;
    } else if (this.role !== 'host') return null;
    this.previous = packet.seq;
    return packet;
  }
}
