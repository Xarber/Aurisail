// SPDX-License-Identifier: AGPL-3.0-only
import {
  House,
  Search,
  Library,
  Disc3,
  ListMusic,
  Settings2,
  Sparkles,
  Star,
  Radio,
  Headphones,
  Music2,
  Moon,
  Settings,
  Menu,
  ChevronLeft,
  Monitor,
  FileAudio,
  X,
  AudioLines,
  Square,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { destinations, type Page, type Tab } from '../settings/index.ts';
import { useRoom } from './context.tsx';
import { IconButton, Button, Modal } from './primitives.tsx';
import { Logo } from './assets.tsx';
import { useAudio } from '../audio/provider.tsx';
export const pageLabels: Record<Page, string> = {
  home: 'Home',
  search: 'Search',
  library: 'Library',
  queue: 'Queue',
  player: 'Now playing',
  settings: 'Settings',
  studio: 'Visual studio',
  audio: 'Sound desk',
};
export const icons = {
  home: House,
  search: Search,
  library: Library,
  disc: Disc3,
  queue: ListMusic,
  sliders: Settings2,
  sparkles: Sparkles,
  star: Star,
  radio: Radio,
  headphones: Headphones,
  music: Music2,
  moon: Moon,
};
const allIcons = {
  home: House,
  search: Search,
  library: Library,
  player: Disc3,
  queue: ListMusic,
  settings: Settings,
  studio: Sparkles,
  audio: Headphones,
};
function NavItem({ tab }: { tab: Tab }) {
  const { t, route, preferences, go } = useRoom();
  const Icon = icons[tab.icon];
  const label = tab.label || t(pageLabels[tab.page]);
  const long = useRef(false);
  const timer = useRef<number>(0);
  const stop = () => window.clearTimeout(timer.current);
  useEffect(
    () => () => {
      window.clearTimeout(timer.current);
    },
    [],
  );
  return (
    <button
      type="button"
      className="nav-item"
      title={label}
      aria-label={label}
      aria-current={tab.page === route.page ? 'page' : undefined}
      onPointerDown={() => {
        long.current = false;
        if (tab.page === 'home')
          timer.current = window.setTimeout(() => {
            long.current = true;
            go('settings');
          }, 650);
      }}
      onPointerCancel={stop}
      onPointerLeave={stop}
      onPointerUp={stop}
      onClick={(e) => {
        if (!long.current || e.detail === 0) go(tab.page);
        long.current = false;
      }}
    >
      <Icon size={20} />
      {preferences.labels && <span className="clip">{label}</span>}
    </button>
  );
}
export function Navigation({ landing, hidden }: { landing?: () => void; hidden: boolean }) {
  const { preferences: p, route, player, demo, t, go, back, close, local, open } = useRoom();
  const [menu, set] = useState(false);
  const { desktop, device } = useAudio();
  const sample = player.source === 'preview';
  const badge = {
    preview: 'Silent demo',
    spotify: 'Spotify Desktop',
    remote: 'Remote session',
    idle: 'Offline',
    local: 'This device',
  }[player.source];
  const navigate = (page: Page) => {
    set(false);
    go(page);
  };
  const logo = <Logo icon={p.appearance.icon} />;
  return (
    <>
      <header className={`topbar ${hidden && !device ? 'tucked' : ''}`}>
        <div className="row left-cluster">
          {route.page !== 'home' && (
            <IconButton className="back" label={t('Back')} icon={ChevronLeft} onClick={back} />
          )}
          {landing ? (
            <button type="button" className="logo-link" aria-label="About Aurisail" onClick={landing}>
              {logo}
            </button>
          ) : (
            logo
          )}
        </div>
        <nav className="tabs glass" aria-label="Main">
          {p.tabs.map((tab) => (
            <NavItem key={tab.page} tab={tab} />
          ))}
        </nav>
        <div className="row tools">
          {device && desktop ? (
            <Button
              icon={Square}
              className="stop-device"
              aria-label="Stop application audio"
              onClick={desktop.stop}
            >
              Stop
            </Button>
          ) : sample ? (
            <Button className="demo-close" onClick={() => demo(false)} icon={X}>
              {t('Exit demo')}
            </Button>
          ) : (
            <span className="source-tag">
              {local ? <FileAudio size={15} /> : <Monitor size={15} />} {badge}
            </span>
          )}
          <IconButton
            label={t('Settings')}
            className="settings-nav"
            icon={Settings}
            onClick={() => go('settings')}
          />
          <IconButton label="All pages" icon={Menu} onClick={() => set(true)} />
          {close && <IconButton icon={X} label="Return to Spotify" onClick={close} />}
        </div>
      </header>
      {menu && (
        <Modal title="All pages" close={() => set(false)}>
          <div className="action-list">
            {destinations.map((page) => (
              <Button icon={allIcons[page]} key={page} onClick={() => navigate(page)}>
                {t(pageLabels[page])}
              </Button>
            ))}
            {local && (
              <Button
                icon={FileAudio}
                onClick={() => {
                  set(false);
                  open({ type: 'files' });
                }}
              >
                {t('Open files')}
              </Button>
            )}
            <Button
              icon={AudioLines}
              onClick={() => {
                set(false);
                demo(!sample);
              }}
            >
              {sample ? t('Exit demo') : 'Try silent demo'}
            </Button>
            {close && (
              <Button icon={X} onClick={close}>
                Return to Spotify
              </Button>
            )}
          </div>
        </Modal>
      )}
    </>
  );
}
