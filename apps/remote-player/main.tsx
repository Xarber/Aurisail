// SPDX-License-Identifier: AGPL-3.0-only
import { createRoot } from 'react-dom/client';
import { lazy, Suspense, useEffect, useState } from 'react';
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
  useEffect(() => {
    const pop = () => show(Boolean(history.state?.landing));
    window.addEventListener('popstate', pop);
    return () => window.removeEventListener('popstate', pop);
  }, []);
  function enter(test: boolean) {
    if (!test) write('entered', '1');
    history.replaceState({ landing: true }, '', location.pathname);
    history.pushState({ landing: false }, '', test ? '#preview' : location.pathname);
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
              onSample={(v) => {
                demo(v);
                history.replaceState({ landing: false }, '', v ? '#preview' : location.pathname);
              }}
            />
          </Suspense>
        </div>
      )}
    </>
  );
}
const root = document.getElementById('root');
if (root) createRoot(root).render(<Website />);
