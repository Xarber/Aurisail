// SPDX-License-Identifier: AGPL-3.0-only
import { useEffect, useState } from 'react';
import {
  ArrowUpRight,
  ArrowDown,
  AudioLines,
  Pause,
  Play,
  SkipBack,
  SkipForward,
  MonitorSmartphone,
  Disc3,
  MicVocal,
  Download,
  ArrowRight,
  ExternalLink,
} from 'lucide-react';
import { collection, covers } from '../../packages/player-core/fixtures.ts';
import { preview } from '../../packages/player-core/timeline.ts';
import { scrub, time } from '../../packages/player-core/player.ts';
import { Logo, asset, sourceURL, type Styles } from '../../packages/ui/assets.tsx';
import { Button, IconButton, Slider } from '../../packages/ui/primitives.tsx';
import { useClock } from '../../packages/ui/clock.tsx';
import './landing.css';
interface PromptEvent extends Event {
  prompt: () => Promise<{ outcome: string }>;
}
let invitation: PromptEvent | null = null;
window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  invitation = e as PromptEvent;
  window.dispatchEvent(new Event('install-ready'));
});
window.addEventListener('appinstalled', () => {
  invitation = null;
});
export function Install() {
  const [prompt, update] = useState<PromptEvent | null>(invitation);
  const [installed, set] = useState(
    () =>
      matchMedia('(display-mode:standalone)').matches ||
      (navigator as Navigator & { standalone?: boolean }).standalone,
  );
  useEffect(() => {
    const ready = () => update(invitation);
    const done = () => set(true);
    window.addEventListener('install-ready', ready);
    window.addEventListener('appinstalled', done);
    return () => {
      window.removeEventListener('install-ready', ready);
      window.removeEventListener('appinstalled', done);
    };
  }, []);
  if (installed) return null;
  if (prompt)
    return (
      <Button
        icon={Download}
        onClick={async () => {
          try {
            await prompt.prompt();
          } finally {
            invitation = null;
            update(null);
          }
        }}
      >
        Install web app
      </Button>
    );
  return (
    <details>
      <summary>Install in your browser</summary>
      <p>
        {/iPhone|iPad|iPod/.test(navigator.userAgent) ||
        (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
          ? 'In Safari, choose Share and then Add to Home Screen.'
          : 'In the browser menu, choose Install if available. On a Mac in Safari, use File → Add to Dock.'}
      </p>
    </details>
  );
}
export function Sampler() {
  const [player] = useState(() => preview(collection));
  const frame = useClock(player);
  const track = frame.track;
  const cover = track && covers[track.id];
  if (!track || !cover) return null;
  const index = collection.indexOf(track) + 1;
  const play = () => player.run({ action: frame.playing ? 'pause' : 'play' }, track.id);
  return (
    <section
      aria-label="Silent record preview"
      className="sampler"
      style={{ '--tone': cover.accent, '--shade': cover.shade } as Styles}
    >
      <div className="record-plot">
        <div className={`disc ${frame.playing ? 'turning' : ''}`} aria-hidden>
          <span className="disc-label">
            <img src={asset(cover.path)} alt="" />
          </span>
        </div>
        <button
          type="button"
          className="sleeve"
          onClick={play}
          aria-label={frame.playing ? 'Pause silent preview' : 'Start silent preview'}
        >
          <img
            key={track.id}
            width="640"
            height="640"
            src={asset(cover.path)}
            fetchPriority="high"
            alt={`${track.title} cover`}
          />
        </button>
      </div>
      <div className="deck">
        <div className="spread">
          <div className="row">
            <div className="deck-count">0{index}</div>
            <div className="track-info" aria-live="polite">
              <strong>{track.title}</strong>
              <span>{track.artist}</span>
            </div>
          </div>
          <div className="row deck-controls" dir="ltr">
            <IconButton
              label="Previous preview"
              onClick={() => player.run({ action: 'previous' }, track.id)}
            >
              <SkipBack fill="currentColor" size={18} />
            </IconButton>
            <IconButton
              label={frame.playing ? 'Pause preview' : 'Play preview'}
              className="primary"
              onClick={play}
            >
              {frame.playing ? (
                <Pause size={18} fill="currentColor" />
              ) : (
                <Play size={18} fill="currentColor" />
              )}
            </IconButton>
            <IconButton label="Next preview" onClick={() => player.run({ action: 'next' }, track.id)}>
              <SkipForward fill="currentColor" size={18} />
            </IconButton>
          </div>
        </div>
        <Slider
          label="Preview position"
          value={frame.position / track.duration}
          step={0.001}
          change={(f) => player.run(scrub(frame, f), track.id)}
          display={time(frame.position)}
        />
        <div className="spread deck-meta">
          <span className="row">
            <AudioLines size={14} aria-hidden />
            Silent preview
          </span>
          <span className="mono">
            {time(frame.position)} / {time(track.duration)}
          </span>
        </div>
      </div>
    </section>
  );
}
export function GitHubMark() {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" width="19" height="19" aria-hidden="true">
      <path d="M12 .7a11.5 11.5 0 0 0-3.64 22.4c.58.1.79-.25.79-.56v-2.21c-3.2.7-3.88-1.36-3.88-1.36-.52-1.34-1.28-1.69-1.28-1.69-1.05-.72.08-.7.08-.7 1.16.08 1.77 1.19 1.77 1.19 1.03 1.76 2.7 1.25 3.36.96.1-.74.4-1.25.73-1.54-2.55-.29-5.24-1.28-5.24-5.69 0-1.26.45-2.29 1.19-3.1-.12-.29-.52-1.46.12-3.05 0 0 .97-.31 3.16 1.18a10.93 10.93 0 0 1 5.76 0c2.2-1.49 3.16-1.18 3.16-1.18.64 1.59.24 2.76.12 3.05.74.81 1.19 1.84 1.19 3.1 0 4.42-2.7 5.4-5.26 5.68.41.36.78 1.06.78 2.14v3.22c0 .31.2.67.79.56A11.5 11.5 0 0 0 12 .7Z" />
    </svg>
  );
}
export function Landing({ open }: { open: (demo: boolean) => void }) {
  return (
    <div className="aurisail landing" data-theme="light">
      <div className="landing-front">
        <header className="landing-nav spread">
          <Logo />
          <nav className="row" aria-label="Site">
            <a href="#features">Features</a>
            <a href="#install">Install</a>
            <a className="row" href={sourceURL} target="_blank" rel="noreferrer">
              <GitHubMark />
              GitHub
            </a>
          </nav>
          <Button className="entry" primary onClick={() => open(false)}>
            Open app <ArrowUpRight size={17} />
          </Button>
        </header>
        <main className="hero">
          <section className="intro">
            <span className="eyebrow">
              <span className="wave-rule" aria-hidden />
              Desktop music companion
            </span>
            <h1>
              Make music
              <br />
              <em>feel yours.</em>
            </h1>
            <p>
              Give Spotify Desktop a personal touch with a custom player, time-synced lyrics and artwork
              that moves with you.
            </p>
            <div className="cluster actions">
              <Button primary onClick={() => open(false)}>
                Open web app <ArrowRight size={19} />
              </Button>
              <Button onClick={() => open(true)}>
                <Play size={15} fill="currentColor" />
                Try the demo
              </Button>
            </div>
          </section>
          <Sampler />
        </main>
        <div className="landing-foot spread">
          <a href="#features" className="row">
            <ArrowDown size={16} />
            Explore features
          </a>
          <span>
            macOS <i /> Windows <i /> Linux <i /> Web
          </span>
        </div>
      </div>
      <section className="feature-intro" id="features">
        <div className="land-inner">
          <h2>
            One place to <em>listen.</em>
          </h2>
          <div className="selling">
            <article>
              <Disc3 />
              <h3>Your own player</h3>
              <p>
                Choose your colors, arrange tabs and make a mini player. Open local files or connect a
                compatible Spicetify installation.
              </p>
            </article>
            <article>
              <MicVocal />
              <h3>Words in time</h3>
              <p>
                Bring your own timed text. Follow a verse, adjust the timing or jump straight to a line.
              </p>
            </article>
            <article>
              <MonitorSmartphone />
              <h3>Local by design</h3>
              <p>
                Start without an account. Your audio stays on the playback device. The demo uses an
                isolated, silent timeline.
              </p>
            </article>
          </div>
        </div>
      </section>
      <section id="install" className="land-inner install-area">
        <div>
          <h2>
            Start <em>listening.</em>
          </h2>
          <p>Use your browser now. Desktop packages are in development.</p>
          <div className="cluster">
            <Button primary onClick={() => open(false)}>
              Open web app <ArrowUpRight size={18} />
            </Button>
            <Install />
          </div>
        </div>
        <div className="private-links">
          <a href={`${sourceURL}/releases`} target="_blank" rel="noreferrer">
            Private releases <ExternalLink size={16} />
          </a>
          <a href={`${sourceURL}/blob/testing/doc/INSTALLATION.md`} target="_blank" rel="noreferrer">
            Installation guide <ExternalLink size={16} />
          </a>
          <a href={`${sourceURL}/tree/testing/doc`} target="_blank" rel="noreferrer">
            Documentation <ExternalLink size={16} />
          </a>
        </div>
      </section>
      <footer className="land-inner spread">
        <div className="cluster">
          <Logo />
          <a className="row" href={sourceURL}>
            <GitHubMark />
            Private GitHub
          </a>
        </div>
        <span>AGPL-3.0-only · Independent of Spotify AB</span>
      </footer>
    </div>
  );
}
