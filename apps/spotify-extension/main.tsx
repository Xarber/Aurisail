// SPDX-License-Identifier: AGPL-3.0-only
import type { Host } from '../../packages/spotify-adapter/index.ts';
import { attach } from './mount.tsx';
const local = window as Window & { Spicetify?: Host; __aurisailRemove?: () => void };
local.__aurisailRemove?.();
local.__aurisailRemove = attach(() => local.Spicetify);
