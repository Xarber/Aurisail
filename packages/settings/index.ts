// SPDX-License-Identifier: AGPL-3.0-only
import { z } from 'zod';
export const destinations = [
  'home',
  'search',
  'library',
  'player',
  'queue',
  'settings',
  'studio',
  'audio',
] as const;
export type Page = (typeof destinations)[number];
export const tabIcons = [
  'home',
  'search',
  'library',
  'disc',
  'queue',
  'sliders',
  'sparkles',
  'star',
  'radio',
  'headphones',
  'music',
  'moon',
] as const;
export const shortLabel = z
  .string()
  .trim()
  .min(1)
  .max(64)
  .regex(/^[^\p{Cc}]+$/u);
export const color = z.string().regex(/^#[0-9a-f]{6}$/i);
const identifier = z.string().regex(/^[a-zA-Z0-9._:-]{1,112}$/);
const name = z
  .string()
  .trim()
  .min(1)
  .max(240)
  .regex(/^[^\p{Cc}]+$/u);
const gesture = z.enum(['off', 'seekBack', 'seekAhead', 'previous', 'next', 'toggle', 'like', 'expand']);
export type Gesture = z.infer<typeof gesture>;
export const tabSchema = z.strictObject({
  page: z.enum(destinations),
  icon: z.enum(tabIcons),
  label: shortLabel.optional(),
});
export type Tab = z.infer<typeof tabSchema>;
export const baseTabs: Tab[] = [
  { page: 'home', icon: 'home' },
  { page: 'search', icon: 'search' },
  { page: 'library', icon: 'library' },
  { page: 'queue', icon: 'queue' },
];
const tabs = z
  .array(tabSchema)
  .min(1)
  .max(6)
  .refine((a) => new Set(a.map((t) => t.page)).size === a.length, 'Choose different tab destinations.');
const options = z.strictObject({
  theme: z.enum(['system', 'dark', 'light', 'black']).default('dark'),
  material: z.enum(['glass', 'solid']).default('glass'),
  typeface: z.enum(['manrope', 'system', 'serif', 'mono', 'custom']).default('manrope'),
  accent: color.default('#a5f0dc'),
  dynamic: z.boolean().default(true),
  opacity: z.int().min(30).max(100).default(73),
  icon: z.enum(['dusk', 'sea', 'sun', 'mono']).default('dusk'),
  circled: z.boolean().default(true),
  flat: z.boolean().default(false),
  hideArtist: z.boolean().default(false),
  hideDevice: z.boolean().default(false),
  shortcuts: z.boolean().default(true),
  recommendations: z.boolean().default(true),
  gradient: z.boolean().default(true),
});
export type Look = z.infer<typeof options>;
export const gestures = z.strictObject({
  left: gesture.default('seekBack'),
  middle: gesture.default('toggle'),
  right: gesture.default('seekAhead'),
});
export const settingsSchema = z.strictObject({
  schema: z.literal(2).default(2),
  appearance: options.prefault({}),
  art: z
    .strictObject({
      mode: z.enum(['cover', 'vinyl', 'disc']).default('cover'),
      background: z.enum(['soft', 'fluid', 'edge', 'off']).default('soft'),
      motion: z.boolean().default(true),
      logos: z.boolean().default(true),
      drift: z.boolean().default(false),
      lowData: z.boolean().default(false),
      animatePlaying: z.boolean().default(false),
    })
    .prefault({}),
  tabs: tabs.default(baseTabs),
  labels: z.boolean().default(true),
  autoHide: z.boolean().default(false),
  miniPrevious: z.boolean().default(true),
  miniLike: z.boolean().default(true),
  miniStyle: z.enum(['bar', 'floating', 'slim']).default('floating'),
  language: z.enum(['en', 'it', 'de', 'es', 'fr', 'pt', 'nl', 'ja', 'ko', 'zh', 'ar']).default('en'),
  keyboard: z.boolean().default(true),
  gestures: gestures.prefault({}),
  holdSpeed: z.boolean().default(true),
  layout: z.enum(['split', 'cinema', 'compact']).default('split'),
  reduced: z.boolean().default(false),
  scale: z.number().min(0.85).max(1.6).default(1),
  blockedTracks: z.array(identifier).max(500).default([]),
  blockedArtists: z.array(name).max(500).default([]),
  awake: z.boolean().default(false),
  modules: z
    .strictObject({
      artwork: z.boolean().default(true),
      lyrics: z.boolean().default(true),
      visuals: z.boolean().default(true),
      audio: z.boolean().default(true),
      podcasts: z.boolean().default(true),
      timer: z.boolean().default(true),
      blocking: z.boolean().default(true),
    })
    .prefault({}),
  autoUpdates: z.boolean().default(true),
});
export type Preferences = z.infer<typeof settingsSchema>;
export const defaults = () => settingsSchema.parse({});
export const storageKey = 'aurisail.settings.v2';
export const previousKey = 'aurisail.settings.v1';
export function restore(value: unknown) {
  const old = z
    .strictObject({
      schema: z.literal(1),
      accent: color.optional(),
      theme: z.enum(['dark', 'light', 'black']).optional(),
      language: z.enum(['en', 'it']).optional(),
    })
    .safeParse(value);
  if (old.success) {
    const { accent, theme, language } = old.data;
    return settingsSchema.parse({ appearance: { accent, theme }, language });
  }
  if ((value as { schema?: unknown } | null)?.schema !== 2)
    throw Error('Choose an Aurisail settings export.');
  return settingsSchema.parse(value);
}
export function decodeSettings(raw: string) {
  if (raw.length > 1024 * 1024) throw Error('Settings files must be smaller than 1 MiB.');
  try {
    return restore(JSON.parse(raw));
  } catch {
    throw Error('Unsupported settings. Your current preferences are unchanged.');
  }
}
export interface StoragePort {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}
export function browserStorage(): StoragePort | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}
export function initial(storage: StoragePort | null) {
  try {
    const value = storage?.getItem(storageKey) ?? storage?.getItem(previousKey);
    return {
      preferences: value == null ? defaults() : decodeSettings(value),
      available: !!storage,
      damaged: false,
    };
  } catch {
    return { preferences: defaults(), available: false, damaged: true };
  }
}
export function save(storage: StoragePort | null, preferences: Preferences) {
  try {
    if (!storage) return false;
    storage.setItem(storageKey, JSON.stringify(settingsSchema.parse(preferences)));
    return true;
  } catch {
    return false;
  }
}
export function toggle<T>(values: readonly T[], item: T) {
  return values.includes(item) ? values.filter((x) => x !== item) : [...values, item];
}
export function swap<T>(values: readonly T[], from: number, to: number) {
  const result = values.slice();
  if (from >= 0 && to >= 0 && from < result.length && to < result.length)
    result.splice(to, 0, ...result.splice(from, 1));
  return result;
}
export function foreground(hex: string) {
  const linear = [1, 3, 5]
    .map((i) => Number.parseInt(hex.slice(i, i + 2), 16) / 255)
    .map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  const [r = 0, g = 0, b = 0] = linear;
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.179 ? '#000000' : '#ffffff';
}
