// SPDX-License-Identifier: AGPL-3.0-only
import { useEffect, useRef, useState, useMemo, type RefObject } from 'react';
import { useRoom } from '../ui/context.tsx';
import { useArt, useArtURL } from '../artwork/gallery.tsx';
import { rgb } from '../artwork/pixels.ts';
import { useLyrics } from '../lyrics-renderer/service.tsx';
import { estimate } from '../player-core/player.ts';
import { asset, message, type Styles } from '../ui/assets.tsx';
import { createRenderer } from '../shader-engine/engine.ts';
import { makeTexture, flatTexture, type Renderer } from '../shader-engine/renderer.ts';
import { controls, type Surface } from '../shader-engine/manifest.ts';
import { Pacing, pixelSize, pack, phrases, type Vector } from '../shader-engine/frame.ts';
import { useAudio } from '../audio/provider.tsx';
import { type Spectrum, simulated, silence } from '../shader-engine/audio.ts';
import { floatCount } from '../shader-engine/program.ts';
import { useVisuals } from './provider.tsx';
import { selected } from './settings.ts';
import { useMotionAllowed } from '../ui/motion.tsx';

export type Telemetry = {
  renderer: Renderer['name'];
  interval?: number;
  gpu?: number;
  width: number;
  height: number;
  scale: number;
  source: Spectrum['source'];
  values: Float32Array;
};
export type Compilation = { code: string; error?: string; renderer?: Renderer['name'] };
type Observer = { current: (result: Telemetry) => void };
interface Props {
  source: string;
  values: number[];
  surface: Surface | 'preview';
  paused?: boolean;
  observe?: Observer;
  compiled?: (result: Compilation) => void;
}
function useCurrent<T>(value: T) {
  const ref = useRef(value);
  ref.current = value;
  return ref;
}
function useRenderer(element: RefObject<HTMLDivElement | null>, report: (error: string) => void) {
  const {
    settings: { backend },
  } = useVisuals();
  const [gl, fallback] = useState(false),
    [renderer, mount] = useState<Renderer>();
  const failure = useCurrent(report);
  useEffect(() => {
    if (backend !== 'auto') fallback(false);
  }, [backend]);
  useEffect(() => {
    const host = element.current;
    if (!host) return;
    let disposed = false,
      device: Renderer | undefined,
      lost = false;
    const failed = () => {
      if (disposed || lost) return;
      lost = true;
      if (backend === 'auto' && device?.name === 'webgpu') fallback(true);
      else {
        failure.current('Graphics unavailable. Try switching renderers.');
        mount(undefined);
      }
      device?.canvas.remove();
      device?.dispose();
    };
    void createRenderer(host.ownerDocument, backend === 'auto' && gl ? 'webgl2' : backend, failed)
      .then((value) => {
        if (disposed || lost) {
          value.dispose();
          return;
        }
        device = value;
        value.canvas.setAttribute('aria-hidden', 'true');
        host.replaceChildren(value.canvas);
        mount(value);
      })
      .catch(failed);
    return () => {
      disposed = true;
      mount(undefined);
      device?.canvas.remove();
      device?.dispose();
    };
  }, [gl, backend, element, failure]);
  return renderer;
}
const none = silence();
export function EffectCanvas({ source, values, surface, paused, observe, compiled }: Props) {
  const { preferences, frame, player, active, local, note } = useRoom();
  const { desktop } = useAudio();
  const { settings, tilt } = useVisuals();
  const { entry, advance } = useLyrics();
  const { view } = useArt();
  const art = frame.track ? view(frame.track) : undefined;
  const path = useArtURL(art?.edition, 'thumb', true);
  const poster = art?.path ? asset(art.path) : path;
  const palette = {
    accent: art?.accent ?? preferences.appearance.accent,
    shade: art?.shade ?? '#163c3b',
    ink: '#f6f5f0',
  };
  const line = useMemo(() => phrases(entry?.text), [entry?.text]);
  const elem = useRef<HTMLDivElement>(null);
  const invalid = useCurrent((error: string) => {
    if (compiled) compiled({ error, code: source });
    else if (active) note(`Visual paused. ${error}`);
  });
  const renderer = useRenderer(elem, (error) => invalid.current(error));
  const callback = useCurrent(compiled);
  const animate = useMotionAllowed(
    preferences.reduced || Boolean(paused),
    renderer?.canvas.ownerDocument,
  );
  const clock = useRef({ frame, at: performance.now() });
  if (
    clock.current.frame.position !== frame.position ||
    clock.current.frame.track?.id !== frame.track?.id ||
    clock.current.frame.playing !== frame.playing ||
    clock.current.frame.rate !== frame.rate
  )
    clock.current = { frame, at: performance.now() };
  const state = useCurrent({
    settings,
    values,
    line,
    advance,
    palette,
    local,
    desktop,
    sample: player.source === 'preview',
    animate,
    active,
    observe,
  });
  const refresh = useRef<() => void>(() => {});
  const ready = useRef<Renderer | undefined>(undefined);
  const [old, mark] = useState('');
  useEffect(() => {
    if (!renderer) return;
    let current = true;
    void renderer
      .compile(source)
      .then((stage) => {
        if (!current) {
          stage.discard();
          return;
        }
        stage.activate();
        ready.current = renderer;
        mark(source);
        callback.current?.({ code: source, renderer: renderer.name });
        refresh.current();
      })
      .catch((e) => {
        if (current) invalid.current(message(e, 'The driver rejected this program.'));
      });
    return () => {
      current = false;
    };
  }, [renderer, source, invalid, callback]);
  useEffect(() => {
    if (!renderer) return;
    let current = true;
    renderer.texture(flatTexture(rgb(palette.accent)));
    refresh.current();
    if (poster)
      void makeTexture(poster, renderer.canvas.ownerDocument)
        .then((pixels) => {
          if (!current) return;
          renderer.texture(pixels);
          refresh.current();
        })
        .catch(() => {});
    return () => {
      current = false;
    };
  }, [renderer, poster, palette.accent]);
  useEffect(() => {
    const element = elem.current;
    if (!element || !renderer) return;
    const { canvas } = renderer;
    const doc = canvas.ownerDocument;
    const win = doc.defaultView;
    if (!win) return;
    const pointer: Vector = [0, 0];
    let cancelled = false,
      visible = true,
      frameId = 0,
      dirty = true;
    let width = element.clientWidth,
      height = element.clientHeight;
    let last = 0,
      start = 0,
      ticks = 0,
      time = 0;
    let scale = state.current.settings.scale;
    const timing = new Pacing();
    const uniforms = new Float32Array(floatCount);
    const request = () => {
      if (
        !cancelled &&
        visible &&
        !doc.hidden &&
        state.current.active &&
        !frameId &&
        ready.current === renderer
      )
        frameId = win.requestAnimationFrame(draw);
    };
    const update = () => {
      dirty = true;
      request();
    };
    refresh.current = update;
    const stop = () => {
      last = 0;
      start = 0;
      ticks = 0;
      win.cancelAnimationFrame(frameId);
      frameId = 0;
    };
    const draw = (now: number) => {
      frameId = 0;
      const live = state.current;
      if (cancelled || !live.active || doc.hidden || !visible || !width || !height) return;
      if (!dirty && !live.animate) return;
      if (!dirty && !timing.due(now, live.settings.fps)) {
        request();
        return;
      }
      if (dirty) timing.due(now, live.settings.fps);
      const interval = last ? now - last : 0;
      last = now;
      const delta = live.animate ? Math.min(100, interval) / 1000 : 0;
      time += delta;
      const gpu = renderer.gpuTime();
      if (interval > 0 && interval < 500 && !dirty) scale = timing.adapt(live.settings, interval, gpu);
      if (dirty) scale = live.settings.scale;
      const [w, h] = pixelSize(width, height, win.devicePixelRatio, scale);
      if (canvas.width !== w) canvas.width = w;
      if (canvas.height !== h) canvas.height = h;
      const clockNow = clock.current;
      const ms = estimate(clockNow.frame, Math.min(350, performance.now() - clockNow.at));
      const spectrum = live.sample
        ? simulated(ms)
        : (live.desktop?.spectrum(performance.now()) ??
          live.local?.bus.spectrum(performance.now()) ??
          none);
      const phase = live.line(ms + live.advance);
      pack(uniforms, time, delta, w, h, {
        frame: { ...clockNow.frame, position: ms },
        spectrum,
        phrase: phase,
        params: live.values,
        pointer,
        tilt: tilt.current,
        palette: live.palette,
      });
      try {
        renderer.draw(uniforms);
      } catch {
        stop();
        cancelled = true;
        invalid.current('The renderer stopped. Try a different backend.');
        return;
      }
      if (!start) start = now;
      else ticks++;
      if (live.observe && (dirty || now - start >= 500)) {
        live.observe.current({
          renderer: renderer.name,
          interval: now - start >= 500 && ticks ? (now - start) / ticks : undefined,
          gpu,
          width: w,
          height: h,
          scale,
          source: spectrum.source,
          values: uniforms.slice(),
        });
        if (now - start >= 500 || !live.animate) {
          start = now;
          ticks = 0;
        }
      }
      dirty = false;
      if (live.animate) request();
      else last = 0;
    };
    const resize = new ResizeObserver(() => {
      width = element.clientWidth;
      height = element.clientHeight;
      update();
    });
    resize.observe(element);
    const observer =
      typeof IntersectionObserver !== 'undefined'
        ? new IntersectionObserver(([entry]) => {
            visible = Boolean(entry?.isIntersecting);
            if (visible) update();
            else stop();
          })
        : undefined;
    observer?.observe(element);
    const visibility = () => {
      if (doc.hidden) stop();
      else update();
    };
    const move = (event: PointerEvent) => {
      if (!state.current.animate || !visible || !event.isPrimary) return;
      const parent = element.parentElement?.getBoundingClientRect();
      if (!parent) return;
      pointer[0] = Math.max(
        -1,
        Math.min(1, ((event.clientX - parent.x) / Math.max(1, parent.width)) * 2 - 1),
      );
      pointer[1] = Math.max(
        -1,
        Math.min(1, ((event.clientY - parent.y) / Math.max(1, parent.height)) * 2 - 1),
      );
    };
    doc.addEventListener('visibilitychange', visibility);
    element.parentElement?.addEventListener('pointermove', move, { passive: true });
    const parent = element.parentElement;
    update();
    return () => {
      cancelled = true;
      stop();
      refresh.current = () => {};
      resize.disconnect();
      observer?.disconnect();
      doc.removeEventListener('visibilitychange', visibility);
      parent?.removeEventListener('pointermove', move);
    };
  }, [renderer, state, tilt, invalid]);
  const key = [
    values.join(','),
    active,
    animate,
    frame.track?.id,
    settings.scale,
    settings.fps,
    settings.adaptive,
  ].join(':');
  const previous = useRef('');
  useEffect(() => {
    if (previous.current !== key) refresh.current();
    previous.current = key;
  }, [key]);
  return (
    <div
      ref={elem}
      aria-hidden
      className="visual-layer"
      data-surface={surface}
      data-backend={renderer?.name}
      data-visible={!!old}
      style={{ '--visual-strength': surface === 'preview' ? 1 : settings.amount } as Styles}
    />
  );
}
export function VisualLayer({ surface }: { surface: Surface }) {
  const { frame, preferences, route } = useRoom();
  const { settings } = useVisuals();
  if (
    !preferences.modules.visuals ||
    preferences.appearance.theme === 'black' ||
    preferences.appearance.flat ||
    route.page === 'studio'
  )
    return null;
  const effect = selected(settings, surface, frame.track?.id);
  if (!effect) return null;
  return (
    <EffectCanvas
      surface={surface}
      values={controls(effect, settings.controls[effect.id])}
      source={effect.source}
    />
  );
}
