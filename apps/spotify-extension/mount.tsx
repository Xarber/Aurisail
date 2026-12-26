// SPDX-License-Identifier: AGPL-3.0-only
import { createRoot, type Root } from 'react-dom/client';
import {
  createSpotify,
  navigate,
  type Host,
  type HostButton,
} from '../../packages/spotify-adapter/index.ts';
import { Shell } from '../../packages/ui/Shell.tsx';
import artwork from '../../packages/artwork/artwork.css?inline';
import lyrics from '../../packages/lyrics-renderer/lyrics.css?inline';
import base from '../../packages/ui/base.css?inline';
import desk from '../../packages/audio/desk.css?inline';
import studio from '../../packages/shader-editor/studio.css?inline';
import room from '../../packages/ui/room.css?inline';

export function register(host: Host) {
  const handles: HostButton[] = [];
  let closed = false;
  let mounted:
    { outer: HTMLElement; dialog: HTMLDialogElement; root: Root; dispose: () => void } | undefined;
  let previous: HTMLElement | null = null;
  function hide() {
    const view = mounted;
    mounted = undefined;
    if (!view) return;
    try {
      view.dialog.close();
      view.root.unmount();
    } finally {
      view.dispose();
      view.outer.remove();
      previous?.focus({ preventScroll: true });
      previous = null;
    }
  }
  function toggle() {
    if (closed) return;
    if (mounted) {
      hide();
      return;
    }
    const source = createSpotify(host);
    const outer = document.createElement('div');
    outer.dataset.aurisail = 'player';
    const shadow = outer.attachShadow({ mode: 'open' });
    const css = document.createElement('style');
    css.textContent = `:host{all:initial}dialog.aurisail-window{padding:0;inset:0;border:0;margin:0;width:100vw;max-width:none;height:100dvh;max-height:none;overflow:hidden;background:#10151d;}${base}${room}${lyrics}${artwork}${studio}${desk}`;
    const dialog = document.createElement('dialog');
    dialog.className = 'aurisail-window';
    dialog.setAttribute('aria-label', 'Aurisail');
    shadow.append(css, dialog);
    previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    document.body.append(outer);
    const root = createRoot(dialog);
    mounted = { outer, dialog, root, dispose: source.dispose };
    dialog.addEventListener('cancel', (e) => {
      e.preventDefault();
      if (!dialog.querySelector('[role=dialog]')) hide();
    });
    try {
      dialog.showModal();
      root.render(
        <Shell
          runtime="extension"
          source={source}
          initialPage="player"
          close={hide}
          stock={(path) => {
            if (navigate(host, path)) hide();
          }}
        />,
      );
    } catch (error) {
      hide();
      throw error;
    }
  }
  function add(make: () => HostButton) {
    try {
      const item = make();
      item.register();
      handles.push(item);
    } catch {
      /* A second surface may still be available. */
    }
  }
  const Button = host.Playbar?.Button;
  const Item = host.Menu?.Item;
  if (Button) add(() => new Button('Aurisail', 'fullscreen', toggle, false, false, false));
  if (Item) add(() => new Item('Aurisail', false, toggle, 'fullscreen'));
  if (!handles.length) throw Error('Spicetify controls unavailable');
  return () => {
    closed = true;
    hide();
    for (const item of handles.splice(0)) {
      try {
        item.deregister();
      } catch {
        /* Already removed by host */
      }
    }
  };
}
export function attach(read: () => Host | undefined) {
  let tries = 0;
  let restore: (() => void) | undefined;
  let timer: number | undefined;
  function init() {
    const host = read();
    if (host?.Player?.addEventListener && (host.Menu?.Item || host.Playbar?.Button)) {
      try {
        restore = register(host);
        return;
      } catch {
        /* wait for a ready control surface */
      }
    }
    if (++tries < 100) timer = window.setTimeout(init, 250);
  }
  init();
  const stop = () => {
    window.clearTimeout(timer);
    restore?.();
    restore = undefined;
    window.removeEventListener('pagehide', stop);
  };
  window.addEventListener('pagehide', stop);
  return stop;
}
