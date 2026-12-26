// SPDX-License-Identifier: AGPL-3.0-only
import { useState, type ReactNode } from 'react';
import {
  Palette,
  Sparkles,
  Search,
  SlidersHorizontal,
  EyeOff,
  Languages,
  Keyboard,
  Timer,
  MousePointer2,
  Download,
  Upload,
  LockKeyhole,
  Settings2,
  BookOpen,
  Ban,
  SunMoon,
  Grid2X2,
  AudioLines,
  Info,
  X,
  Type,
  Check,
  Navigation,
} from 'lucide-react';
import {
  defaults,
  decodeSettings,
  type Preferences,
  type Look,
  type Gesture,
  toggle,
} from '../settings/index.ts';
import { useRoom } from './context.tsx';
import { Logo, saveFile, message, boundedText, sourceURL } from './assets.tsx';
import { DesktopSettings } from '../system/provider.tsx';
import { ArtSettings } from '../artwork/editor.tsx';
import { TextStyle } from '../lyrics-renderer/options.tsx';
import { languages } from './language.tsx';
import {
  Section,
  Button,
  IconButton,
  Field,
  Toggle,
  Pick,
  Slider,
  Modal,
  FileButton,
} from './primitives.tsx';
import { storeRecord, loadLocalFont } from './blobs.tsx';

const gestures: [Gesture, string][] = [
  ['seekBack', 'Back 15s'],
  ['seekAhead', 'Forward 15s'],
  ['toggle', 'Play or pause'],
  ['next', 'Next'],
  ['previous', 'Previous'],
  ['like', 'Favorite'],
  ['expand', 'Minimize'],
  ['off', 'No action'],
];
const themes = [
  ['dark', 'Dark'],
  ['light', 'Light'],
  ['system', 'System'],
  ['black', 'AMOLED'],
] as const;
export function ThemeChooser() {
  const { preferences: p, edit } = useRoom();
  return (
    <div className="theme-chooser">
      {themes.map(([id, label]) => (
        <button
          type="button"
          className={`theme-option ${id}`}
          aria-pressed={p.appearance.theme === id}
          key={id}
          onClick={() => edit({ appearance: { ...p.appearance, theme: id } })}
        >
          <span className="sample-theme">
            <i />
            <i />
            <i />
          </span>
          <span className="row">
            {label}
            {p.appearance.theme === id && <Check size={16} />}
          </span>
        </button>
      ))}
    </div>
  );
}
function Switch({
  label,
  checked,
  change,
  hint,
}: {
  label: string;
  checked: boolean;
  change: (v: boolean) => void;
  hint?: string;
}) {
  return (
    <Field label={label} hint={hint}>
      <Toggle label={label} checked={checked} change={change} />
    </Field>
  );
}
export function Settings() {
  const {
    preferences: p,
    edit,
    open,
    temporary,
    note,
    player,
    t,
    close,
    items,
    runtime,
    go,
  } = useRoom();
  const [search, query] = useState('');
  const [replacement, propose] = useState<Preferences>();
  const a = p.appearance;
  const appearance = (values: Partial<Look>) => edit({ appearance: { ...a, ...values } });
  const [font, loaded] = useState('');
  const sample = player.source === 'preview';
  const importFont = async ([file]: File[]) => {
    if (!file || file.size > 6 * 1024 * 1024) return note('Choose a font under 6 MiB.');
    try {
      const buffer = await file.arrayBuffer();
      await loadLocalFont(buffer);
      if (!sample) await storeRecord('font', buffer);
      loaded(file.name);
      appearance({ typeface: 'custom' });
    } catch {
      note('Could not load this font. Choose a valid local WOFF2, OTF or TTF file.');
    }
  };
  const importPrefs = async ([file]: File[]) => {
    try {
      if (file) propose(decodeSettings(await boundedText(file)));
    } catch (e) {
      note(message(e));
    }
  };
  const match = (...words: string[]) =>
    search
      .trim()
      .toLowerCase()
      .split(/\s+/)
      .every((word) => words.join(' ').toLowerCase().includes(word));
  const sections: [string, ReactNode][] = [
    [
      `appearance theme art glass opacity accent black AMOLED light dark system typeface color font icon transparency circled preview style ${t('Appearance')}`,
      <Section title={t('Appearance')} icon={Palette} key="appearance">
        <ThemeChooser />
        <Field label="Surface">
          <Pick
            label="Surface"
            value={a.material}
            choices={['glass', 'solid']}
            change={(material) => appearance({ material })}
          />
        </Field>
        {a.material === 'glass' && (
          <Field label="Glass opacity" hint={`${a.opacity}%`}>
            <Slider
              min={30}
              max={100}
              step={1}
              label="Glass opacity"
              value={a.opacity}
              change={(opacity) => appearance({ opacity })}
            />
          </Field>
        )}
        <Switch
          label="Use artwork colors"
          checked={a.dynamic}
          change={(dynamic) => appearance({ dynamic })}
        />
        <Field label={a.dynamic ? 'Fallback accent' : 'Accent color'}>
          <input
            aria-label="Accent color"
            type="color"
            value={a.accent}
            onChange={(e) => appearance({ accent: e.currentTarget.value })}
          />
        </Field>
        <Field label="Typeface">
          <Pick
            label="Typeface"
            value={a.typeface}
            choices={[
              'manrope',
              'system',
              'serif',
              'mono',
              ...(a.typeface === 'custom' ? ['custom' as const] : []),
            ]}
            change={(typeface) => appearance({ typeface })}
          />
        </Field>
        {!sample && (
          <Field label="Personal font" hint={font || 'Use a local font you have permission to load.'}>
            <FileButton icon={Type} accept=".woff2,.ttf,.otf" files={importFont}>
              Choose font
            </FileButton>
          </Field>
        )}
        <Field label="In-app icon">
          <Logo text={false} icon={a.icon} />
          <Pick
            label="In-app icon"
            value={a.icon}
            choices={['dusk', 'sea', 'sun', 'mono']}
            change={(icon) => appearance({ icon })}
          />
        </Field>
        <Switch
          label="Circle selected marks"
          checked={a.circled}
          change={(circled) => appearance({ circled })}
        />
      </Section>,
    ],
    [
      `display accessibility reduce motion animation scaling contrast text language localization screen awake ${t('Language')}`,
      <Section title="Display & access" icon={Languages} key="access">
        <Field label={t('Language')} hint="Navigation and player labels">
          <Pick
            label="Language"
            value={p.language}
            choices={languages}
            change={(language) => edit({ language })}
          />
        </Field>
        <Field label="Text size" hint={`${Math.round(100 * p.scale)}%`}>
          <Slider
            label="Text size"
            min={0.85}
            max={1.6}
            step={0.05}
            value={p.scale}
            change={(scale) => edit({ scale })}
          />
        </Field>
        <Switch
          label="Reduce motion"
          hint="System preferences always apply."
          checked={p.reduced}
          change={(reduced) => edit({ reduced })}
        />
        <Switch
          label="Keep screen awake"
          checked={p.awake}
          hint="While the player is visible and playing, if supported."
          change={(awake) => edit({ awake })}
        />
      </Section>,
    ],
    [
      'navigation tabs icons labels scroll home mini player buttons layout floating slim compact full cinema view',
      <Section title="Navigation & player" icon={Navigation} key="nav">
        <Field label="Navigation tabs">
          <Button icon={Grid2X2} onClick={() => open({ type: 'tabs' })}>
            Edit tabs
          </Button>
        </Field>
        <Switch label="Show tab labels" checked={p.labels} change={(labels) => edit({ labels })} />
        <Switch
          label="Collapse bar while scrolling"
          checked={p.autoHide}
          change={(autoHide) => edit({ autoHide })}
        />
        <Field label="Player layout">
          <Pick
            label="Player layout"
            value={p.layout}
            choices={['split', 'cinema', 'compact']}
            change={(layout) => edit({ layout })}
          />
        </Field>
        <Field label="Mini player">
          <Pick
            label="Mini player"
            value={p.miniStyle}
            choices={['bar', 'floating', 'slim']}
            change={(miniStyle) => edit({ miniStyle })}
          />
        </Field>
        <Switch
          label="Previous in mini player"
          checked={p.miniPrevious}
          change={(miniPrevious) => edit({ miniPrevious })}
        />
        <Switch
          label="Favorite in mini player"
          checked={p.miniLike}
          change={(miniLike) => edit({ miniLike })}
        />
      </Section>,
    ],
    [
      'artwork art cover editions imports logo sleeve disc vinyl motion moving animated images low data blur background full bleed',
      p.modules.artwork ? <ArtSettings key="artwork" /> : null,
    ],
    [
      'declutter hide device artist gradient shortcuts recommendations plain flat black backdrop',
      <Section title="Declutter" icon={EyeOff} key="declutter">
        {(
          [
            ['hideArtist', 'Hide artist labels'],
            ['hideDevice', 'Hide output picker'],
            ['flat', 'Plain backdrop'],
            ['gradient', 'Home gradients'],
            ['shortcuts', 'Home shortcuts'],
            ['recommendations', 'Home shelf'],
          ] as const
        ).map(([key, title]) => (
          <Switch
            key={key}
            label={title}
            checked={a[key]}
            change={(value) => appearance({ [key]: value })}
          />
        ))}
      </Section>,
    ],
    [
      'desktop panel system media keys shortcuts monitor lyrics floating',
      runtime === 'native' ? <DesktopSettings key="desktop" /> : null,
    ],
    [
      'gestures controls keyboard shortcuts tap left middle right skip seek cover',
      <Section title="Shortcuts & gestures" icon={MousePointer2} key="input">
        <Switch
          label="Keyboard shortcuts"
          checked={p.keyboard}
          change={(keyboard) => edit({ keyboard })}
        />
        <Switch
          label="Hold cover to speed up local files"
          checked={p.holdSpeed}
          change={(holdSpeed) => edit({ holdSpeed })}
        />
        <Field label="Keys" hint="Long press the Home tab to open Settings.">
          <Button icon={Keyboard} onClick={() => open({ type: 'shortcuts' })}>
            View shortcuts
          </Button>
        </Field>
        {(['left', 'middle', 'right'] as const).map((zone) => (
          <Field label={`Double tap · ${zone}`} key={zone}>
            <Pick
              label={`Double tap ${zone}`}
              value={p.gestures[zone]}
              choices={gestures}
              change={(v) => edit({ gestures: { ...p.gestures, [zone]: v } })}
            />
          </Field>
        ))}
      </Section>,
    ],
    [
      'audio sound desk eq equalizer bass compressor volume limiter pitch room AutoEq gain presets headphones convolution spatial',
      p.modules.audio ? (
        <Section title="Audio" icon={AudioLines} key="audio">
          <Field label="Sound desk" hint="Shape local playback and tune headphones.">
            <Button onClick={() => go('audio')} icon={SlidersHorizontal}>
              Sound desk
            </Button>
          </Field>
        </Section>
      ) : null,
    ],
    [
      'visual studio shader effect graphics spectrum WGSL audio reactive editor frame graphics performance',
      p.modules.visuals ? (
        <Section title="Visuals" icon={Sparkles} key="visuals">
          <Field label="Visual studio" hint="Design backgrounds for the player, lyrics and navigation.">
            <Button onClick={() => go('studio')} icon={Sparkles}>
              Open studio
            </Button>
          </Field>
        </Section>
      ) : null,
    ],
    [
      'modules timer blocking artist track artwork lyrics podcasts episode visuals audio',
      <Section title="Modules" icon={SlidersHorizontal} key="modules">
        {(Object.keys(p.modules) as (keyof Preferences['modules'])[]).map((k) => (
          <Switch
            key={k}
            label={k[0]?.toUpperCase() + k.slice(1)}
            checked={p.modules[k]}
            change={(value) => edit({ modules: { ...p.modules, [k]: value } })}
          />
        ))}
        {p.modules.timer && (
          <Field label={t('Sleep timer')}>
            <Button icon={Timer} onClick={() => open({ type: 'timer' })}>
              Set timer
            </Button>
          </Field>
        )}
      </Section>,
    ],
    [
      'blocking artist track skipped list automatic',
      p.modules.blocking ? (
        <Section title="Blocked items" icon={Ban} key="block">
          <Field
            label="Block from the track menu"
            hint="Only eligible tracks with skip permission are skipped. The guard stops after five consecutive skips."
          />
          {(['blockedArtists', 'blockedTracks'] as const).flatMap((k) =>
            p[k].map((entry) => (
              <Field label={items.find((t) => t.id === entry)?.title ?? entry} key={k + entry}>
                <IconButton
                  icon={X}
                  label="Unblock"
                  onClick={() => edit({ [k]: toggle(p[k], entry) })}
                />
              </Field>
            )),
          )}
        </Section>
      ) : null,
    ],
    [
      'privacy data settings backup export import local telemetry storage',
      <Section title="Local data" icon={LockKeyhole} key="data">
        <Field
          label="Telemetry off"
          hint="No analytics or automatic crash uploads. Audio stays on the playback device."
        />
        <Field
          label="Settings backup"
          hint="Includes blocked artists and track IDs. Excludes accounts, media and history."
        >
          <Button
            icon={Download}
            onClick={() => saveFile('aurisail-settings.json', JSON.stringify(p, null, 2))}
          >
            Export
          </Button>
          <FileButton icon={Upload} accept="application/json,.json" files={importPrefs}>
            Import
          </FileButton>
        </Field>
        <Field label="Reset appearance" hint="Preserves your tabs, collections and files.">
          <Button icon={SunMoon} onClick={() => edit({ appearance: defaults().appearance })}>
            Reset
          </Button>
        </Field>
      </Section>,
    ],
    [
      'lyrics renderer amll glow text language romanization pronunciation translation karaoke',
      p.modules.lyrics ? <TextStyle key="lyric-style" /> : null,
    ],
    [
      'about version help onboarding introduction tutorial documentation spicetify spotify',
      <Section title="About" icon={Info} key="about">
        <Field label="Aurisail" hint={`${runtime} · ${__AS_CHANNEL__}`}>
          <span>v{__AS_VERSION__}</span>
        </Field>
        <Field label="Introduction">
          <Button icon={BookOpen} onClick={() => open({ type: 'tour' })}>
            Replay introduction
          </Button>
        </Field>
        {close && (
          <Field label="Spotify appearance">
            <Button onClick={close}>Return to stock</Button>
          </Field>
        )}
        <Field label="Project guide">
          <a href={`${sourceURL}/tree/testing/doc`} rel="noreferrer" target="_blank">
            Project documentation
          </a>
        </Field>
      </Section>,
    ],
  ];
  const shown = sections.filter(([terms, view]) => view && match(terms));
  return (
    <div className="content settings-page">
      <div className="spread page-title">
        <h1>{t('Settings')}</h1>
        <Settings2 size={26} />
      </div>
      <label className="find">
        <Search size={20} />
        <input
          aria-label="Search settings"
          type="search"
          value={search}
          onChange={(e) => query(e.currentTarget.value)}
          placeholder="Search settings"
        />
      </label>
      {temporary && (
        <p role="status" className="alert">
          Storage unavailable or unreadable. Your changes will last for this session.
        </p>
      )}
      {sample && (
        <p role="status" className="muted row">
          <AudioLines size={17} />
          Demo changes stay separate from your preferences.
        </p>
      )}
      {shown.map(([, view]) => view)}
      {!shown.length && <p className="empty-text">No matching settings.</p>}
      {replacement && (
        <Modal
          title="Use these settings?"
          description={`This replaces your current preferences, including blocked items. ${replacement.tabs.length} tabs, ${replacement.appearance.theme} theme, ${replacement.blockedArtists.length + replacement.blockedTracks.length} blocked items.`}
          close={() => propose(undefined)}
        >
          <div className="cluster">
            <Button onClick={() => propose(undefined)}>{t('Cancel')}</Button>
            <Button
              primary
              onClick={() => {
                if (edit(replacement)) {
                  propose(undefined);
                  note('Settings imported.');
                }
              }}
            >
              Apply settings
            </Button>
          </div>
        </Modal>
      )}
    </div>
  );
}
