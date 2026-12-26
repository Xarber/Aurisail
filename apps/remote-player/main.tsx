// SPDX-License-Identifier: AGPL-3.0-only
import { createRoot } from 'react-dom/client';
import { lazy, Suspense, useEffect, useState, useCallback, useRef } from 'react';
import type { Route } from '../../packages/ui/context.tsx';
import '@fontsource-variable/manrope';
import '@fontsource-variable/newsreader';
import '@fontsource-variable/newsreader/wght-italic.css';
import '../../packages/ui/base.css';
import '../../packages/ui/room.css';
import '../../packages/artwork/artwork.css';
import '../../packages/lyrics-renderer/lyrics.css';
import '../../packages/shader-editor/studio.css';
import '../../packages/audio/desk.css';
import { Landing } from './Landing.tsx';
import { read, write } from '../../packages/ui/storage.tsx';
import { destinations, type Page } from '../../packages/settings/index.ts';
const Shell = lazy(() => import('../../packages/ui/Shell.tsx').then((m) => ({ default: m.Shell })));
function currentPage() {
  const path = location.hash.slice(1) as Page;
  return destinations.includes(path) ? path : undefined;
}
function Website() {
  const [entered, set] = useState(
    () => !!currentPage() || location.hash === '#preview' || read('entered') === '1',
  );
  const [landing, show] = useState(!entered || history.state?.landing === true);
  const [sample, demo] = useState(location.hash === '#preview');
  const [initialPage] = useState(currentPage);
  const [request, navigate] = useState<Route>();
  const current = useRef<Route>({ page: sample ? 'player' : (initialPage ?? 'home') });
  const sampling = useRef(sample);
  const selectSample = useCallback((active: boolean) => {
    if (sampling.current === active) return;
    sampling.current = active;
    demo(active);
    history.replaceState({ landing: false }, '', active ? '#preview' : '#home');
  }, []);
  const route = useCallback((next: Route) => {
    current.current = next;
    // Never store titles, searches, playlist names or track identifiers in browser history.
    if (sampling.current || location.hash === `#${next.page}`) return;
    history.pushState({ landing: false }, '', `#${next.page}`);
  }, []);
  useEffect(() => {
    const pop = () => {
      if (history.state?.landing && !location.hash) {
        show(true);
        return;
      }
      const page = currentPage();
      const test = location.hash === '#preview';
      if (!page && !test && location.hash) return;
      set(true);
      show(false);
      if (test !== sampling.current) {
        sampling.current = test;
        demo(test);
      }
      const next: Route = { page: test ? 'player' : (page ?? 'home') };
      current.current = next;
      navigate(next);
    };
    window.addEventListener('popstate', pop);
    return () => window.removeEventListener('popstate', pop);
  }, []);
  function enter(test: boolean) {
    if (!test) write('entered', '1');
    history.replaceState({ landing: true }, '', location.pathname);
    const previous = sampling.current;
    sampling.current = test;
    const target = test ? '#preview' : previous ? '#home' : `#${current.current.page}`;
    history.pushState({ landing: false }, '', target);
    set(true);
    show(false);
    demo(test);
    window.scrollTo(0, 0);
  }
  function about() {
    history.pushState({ landing: true }, '', location.pathname);
    show(true);
    window.scrollTo(0, 0);
  }
  return (
    <>
      {landing && <Landing open={enter} />}
      {entered && (
        <div hidden={landing}>
          <Suspense
            fallback={
              <div className="aurisail splash" role="status">
                Opening Aurisail…
              </div>
            }
          >
            <Shell
              runtime="web"
              active={!landing}
              landing={about}
              initialPage={initialPage}
              welcome={!initialPage && !sample}
              sample={sample}
              requestedRoute={request}
              onRoute={route}
              onSample={selectSample}
            />
          </Suspense>
        </div>
      )}
    </>
  );
}
const root = document.getElementById('root');
if (root) createRoot(root).render(<Website />);
