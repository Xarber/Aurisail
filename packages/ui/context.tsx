// SPDX-License-Identifier: AGPL-3.0-only
import { createContext, useContext } from 'react';
import type { Player, SleepTimer } from '../player-core/player.ts';
import type { LocalPlayer } from '../player-core/local.ts';
import type { Frame, Track, Control } from '../protocol/index.ts';
import type { Page, Preferences } from '../settings/index.ts';
import type { Library, Scope } from '../settings/library.ts';
import type { Edit } from './storage.tsx';
export type Runtime = 'web' | 'extension' | 'native';
export type Route = { page: Page; scope?: Scope };
export type Sheet =
  | { type: 'context' | 'details' | 'artwork'; track: Track }
  | { type: 'gallery' }
  | { type: 'newList'; item?: Track }
  | { type: 'timer' | 'files' | 'import' | 'output' | 'shortcuts' | 'tabs' | 'tour' };
export interface Room {
  runtime: Runtime;
  active: boolean;
  player: Player;
  local?: LocalPlayer;
  frame: Frame;
  items: readonly Track[];
  next: readonly Track[];
  preferences: Preferences;
  edit: Edit<Preferences>;
  temporary: boolean;
  library: Library;
  update: Edit<Library>;
  route: Route;
  go: (page: Page, scope?: Scope) => void;
  back: () => void;
  open: (sheet: Sheet | null) => void;
  note: (msg: string) => void;
  t: (key: string) => string;
  command: (command: Control) => void;
  choose: (item: Track, play?: boolean) => void;
  like: (item: Track) => void;
  demo: (on: boolean) => void;
  timer: SleepTimer;
  close?: () => void;
  stock?: (path: string) => void;
}
export const RoomContext = createContext<Room | null>(null);
export function useRoom() {
  const value = useContext(RoomContext);
  if (!value) throw Error('Missing listening context');
  return value;
}
