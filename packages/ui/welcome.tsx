// SPDX-License-Identifier: AGPL-3.0-only
import { useEffect, useState } from 'react';
import { ArrowRight, ArrowLeft, Check, Disc3, Library, Settings2, BookOpen } from 'lucide-react';
import releases from '../../config/releases.json';
import { useRoom } from './context.tsx';
import { Logo, asset } from './assets.tsx';
import { Modal, Button, Pick } from './primitives.tsx';
import { read, write } from './storage.tsx';
const steps = [
  {
    page: 'player',
    title: 'Meet your player',
    text: 'Select a track to open the full player. Minimize it to keep your controls close while you browse.',
    icon: Disc3,
  },
  {
    page: 'library',
    title: 'Bring your collection',
    text: 'Open your own recordings, find a track and use its menu to organize local playlists.',
    icon: Library,
  },
  {
    page: 'settings',
    title: 'Find your look',
    text: 'Choose an appearance now. You can adjust colors, tabs and shortcuts in Settings.',
    icon: Settings2,
  },
] as const;
const icons: Record<string, typeof Disc3> = { disc: Disc3, library: Library, controls: Settings2 };
export function ReleaseRows({ rows }: { rows: (typeof releases)[number]['highlights'] }) {
  return (
    <div className="stack">
      {rows.slice(0, 3).map((row) => {
        const Icon = icons[row.icon] ?? BookOpen;
        return (
          <div key={row.title} className="row release-row">
            <Icon size={24} />
            <div>
              <strong>{row.title}</strong>
              <p className="muted">{row.text}</p>
            </div>
          </div>
        );
      })}
    </div>
  );
}
export const currentNote = releases.find((r) => r.version === __AS_VERSION__);
export function acknowledge() {
  if (currentNote) write('release', currentNote.id);
}
export function Startup({
  welcome,
  manual,
  close,
  theme,
}: {
  welcome: boolean;
  manual: boolean;
  close: () => void;
  theme: string;
}) {
  const { active, runtime, player, preferences, edit, note } = useRoom();
  const [wanted, set] = useState(() => welcome && read('welcome') !== '1');
  const [index, show] = useState(0);
  const [screen, narrow] = useState(() => window.innerWidth < 740);
  const [missing, hide] = useState(false);
  useEffect(() => {
    const resize = () => narrow(window.innerWidth < 740);
    window.addEventListener('resize', resize);
    return () => window.removeEventListener('resize', resize);
  }, []);
  useEffect(() => {
    if (manual) show(0);
  }, [manual]);
  if (!active || (!manual && (!wanted || player.source === 'preview'))) return null;
  const step = steps[index];
  if (!step) return null;
  const finish = () => {
    if (!manual && player.source !== 'preview') {
      if (!write('welcome', '1')) note('The introduction could not be saved on this device.');
      acknowledge();
    }
    show(0);
    set(false);
    close();
  };
  const last = index === steps.length - 1;
  const Icon = step.icon;
  const src =
    runtime === 'web' && !missing
      ? asset(
          `screens/web/${screen ? 'mobile/' : 'desktop/'}${step.page}-${theme === 'light' ? 'light' : 'dark'}.webp`,
        )
      : null;
  return (
    <Modal title="Welcome to Aurisail" full close={finish} locked>
      <div className="tour">
        <div className="spread">
          <Logo />
          <Button onClick={finish}>Skip</Button>
        </div>
        <div className="tour-layout" key={step.page}>
          <div className="stack tour-copy">
            <span className="eyebrow" role="status">
              <Icon size={18} />
              {`Step ${index + 1} of ${steps.length}`}
            </span>
            <h2>{step.title}</h2>
            <p>
              {runtime === 'extension' && index === 1
                ? 'Your current item and queue stay under Spotify’s control. Closing the overlay returns you to the stock interface.'
                : step.text}
            </p>
            {last && (
              <div className="row">
                Appearance{' '}
                <Pick
                  label="Appearance"
                  choices={['system', 'dark', 'light', ['black', 'AMOLED']]}
                  value={preferences.appearance.theme}
                  change={(value) => edit({ appearance: { ...preferences.appearance, theme: value } })}
                />
              </div>
            )}
          </div>
          {src ? (
            <div className={`screen-shot ${screen ? 'phone' : 'browser'}`}>
              <img
                alt={`Aurisail ${step.page} with demo content`}
                src={src}
                onError={() => hide(true)}
              />
            </div>
          ) : (
            <div className="intro-symbol">
              <Icon size={86} />
            </div>
          )}
        </div>
        <div className="tour-controls spread">
          <div className="row">
            {index > 0 && (
              <Button icon={ArrowLeft} onClick={() => show((n) => n - 1)}>
                Back
              </Button>
            )}
            <div className="steps" aria-hidden>
              {steps.map((s, i) => (
                <span key={s.page} className={index === i ? 'on' : ''} />
              ))}
            </div>
          </div>
          <Button primary onClick={() => (last ? finish() : show((n) => n + 1))}>
            {last ? 'Get started' : 'Continue'}
            {last ? <Check size={18} /> : <ArrowRight size={18} />}
          </Button>
        </div>
      </div>
    </Modal>
  );
}
