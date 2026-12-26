// SPDX-License-Identifier: AGPL-3.0-only
import {
  createContext,
  useContext,
  useState,
  useEffect,
  useRef,
  type ReactNode,
  type RefObject,
} from 'react';
import { useRoom } from '../ui/context.tsx';
import { type Edit, useStored } from '../ui/storage.tsx';
import { visualDefaults, visualSchema, type Visuals } from './settings.ts';
import { message } from '../ui/assets.tsx';
import type { Vector } from '../shader-engine/frame.ts';

interface VisualContext {
  settings: Visuals;
  edit: Edit<Visuals>;
  sensor: boolean;
  tilt: RefObject<Vector>;
  sense: (on: boolean) => void;
  analysis: boolean;
  analyse: (on: boolean) => void;
}
const Context = createContext<VisualContext | null>(null);
export function useVisuals() {
  const v = useContext(Context);
  if (!v) throw Error('Missing visual settings');
  return v;
}
const limit = (v: number | null) =>
  v == null || !Number.isFinite(v) ? 0 : Math.min(1, Math.max(-1, v / 45));
export function VisualProvider({ children }: { children: ReactNode }) {
  const { player, preferences, local, note } = useRoom();
  const sample = player.source === 'preview';
  const [stored, persist] = useStored('visuals.v1', visualSchema, visualDefaults, note);
  const [demo, stage] = useState(visualDefaults);
  const [analysis, show] = useState(false);
  const [sensor, listen] = useState(false);
  const tilt = useRef<Vector>([0, 0]);
  const generation = useRef(0);
  const enabled = preferences.modules.visuals;
  useEffect(() => {
    show(Boolean(local?.bus.enabled && enabled));
    if (!enabled || sample) listen(false);
    return () => {
      generation.current++;
      void local?.bus.analyse(false);
    };
  }, [local, enabled, sample]);
  useEffect(() => {
    if (!sensor || !enabled) return;
    const update = (e: DeviceOrientationEvent) => {
      tilt.current = [limit(e.gamma), limit(e.beta)];
    };
    window.addEventListener('deviceorientation', update);
    return () => {
      tilt.current = [0, 0];
      window.removeEventListener('deviceorientation', update);
    };
  }, [enabled, sensor]);
  async function sense(on: boolean) {
    if (!on) {
      listen(false);
      return;
    }
    if (!enabled || sample) return;
    const revision = generation.current;
    const api = window.DeviceOrientationEvent as
      (typeof DeviceOrientationEvent & { requestPermission?: () => Promise<string> }) | undefined;
    try {
      if (!api || (api.requestPermission && (await api.requestPermission()) !== 'granted'))
        throw Error();
      if (revision === generation.current) listen(true);
    } catch {
      note('Orientation is unavailable or permission was declined.');
    }
  }
  async function analyse(on: boolean) {
    if (!enabled || !local) return;
    const revision = generation.current;
    try {
      await local.bus.analyse(on);
      if (revision === generation.current) show(local.bus.enabled);
    } catch (e) {
      note(message(e, 'Local analysis could not start on this output.'));
    }
  }
  const edit: Edit<Visuals> = sample
    ? (patch) => {
        const next = visualSchema.safeParse(
          typeof patch === 'function' ? patch(demo) : { ...demo, ...patch },
        );
        if (!next.success) {
          note('Check the effect settings.');
          return false;
        }
        stage(next.data);
        return true;
      }
    : persist;
  return (
    <Context.Provider
      value={{ settings: sample ? demo : stored, edit, sensor, tilt, sense, analysis, analyse }}
    >
      {children}
    </Context.Provider>
  );
}
