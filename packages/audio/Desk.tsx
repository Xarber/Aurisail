// SPDX-License-Identifier: AGPL-3.0-only
import { useState } from 'react';
import {
  Activity,
  Mic2,
  SlidersVertical,
  Orbit,
  Combine,
  AudioLines,
  Download,
  Upload,
  Save,
  Headphones,
  Trash2,
  Power,
  Check,
  Speaker,
  ChevronDown,
  Settings2,
} from 'lucide-react';
import { useAudio } from './provider.tsx';
import { Sing } from './Sing.tsx';
import { Devices } from './Devices.tsx';
import { Equalizer } from './Equalizer.tsx';
import { Master, Dynamics, Space, Chain } from './Rack.tsx';
import {
  factories,
  findProfile,
  assign,
  saveProfile,
  removeProfile,
  named,
  portable,
  type Preset,
} from './model.ts';
import { readPreset } from './import.ts';
import { useRoom } from '../ui/context.tsx';
import { Modal, Toggle, Button, IconButton, FileButton, Pick } from '../ui/primitives.tsx';
import { saveFile, boundedText, message } from '../ui/assets.tsx';

const views = [
  ['Equalizer', SlidersVertical, Equalizer],
  ['Dynamics', Activity, Dynamics],
  ['Space', Orbit, Space],
  ['Chain', Combine, Chain],
  ['Sing', Mic2, Sing],
] as const;
type Action = { type: 'save' | 'library' } | { type: 'remove' | 'apply' | 'replace'; value: Preset };

function Programs() {
  const { library, save, audio, program, key, state } = useAudio();
  const { local, note } = useRoom();
  const [dialog, open] = useState<Action>();
  const [title, name] = useState('');
  const [warning, warn] = useState('');
  const profile = findProfile(library, key);
  const same = [...factories, ...library.saved].find(
    (p) => JSON.stringify(p.settings) === JSON.stringify(audio),
  );
  const close = () => {
    open(undefined);
    warn('');
  };
  const back = () => {
    open({ type: 'library' });
    warn('');
  };
  function store(value: Preset) {
    try {
      if (save(saveProfile(library, value))) {
        note('Preset saved.');
        close();
      } else warn('This preset could not be saved.');
    } catch {
      warn('Choose a unique name and keep at most 36 presets within the storage limit.');
    }
  }
  function create() {
    const parsed = portable.safeParse({ name: title, schema: 1, settings: audio });
    if (!parsed.success) {
      warn('Choose a name up to 64 characters.');
      return;
    }
    if (library.saved.some((p) => p.name === parsed.data.name)) {
      open({ type: 'replace', value: parsed.data });
      return;
    }
    store(parsed.data);
  }
  async function load(file?: File) {
    if (!file) return;
    try {
      open({ type: 'apply', value: readPreset(await boundedText(file, 131072)) });
    } catch (e) {
      warn(message(e));
    }
  }
  const active = state !== 'off';
  function use(value: Preset) {
    program(value.settings);
    name(value.name);
    close();
  }
  function choose(value: Preset) {
    if (active) open({ type: 'apply', value });
    else use(value);
  }
  const exportPreset = (value: Preset) =>
    saveFile('aurisail-audio.json', JSON.stringify(named(value.name, value.settings)));
  return (
    <div className="cluster">
      <Button onClick={back} icon={Headphones}>
        <span className="clip">{same?.name ?? 'Custom'}</span>
        <ChevronDown size={16} />
      </Button>
      <Button
        icon={Save}
        onClick={() => {
          name(same && library.saved.includes(same) ? same.name : '');
          open({ type: 'save' });
        }}
      >
        Save preset
      </Button>
      {dialog?.type === 'library' && (
        <Modal
          title="Audio presets"
          close={close}
          description="Pick a starting sound, or import one of your own. Presets never enable processing."
        >
          <div className="stack">
            <div className="rack-room">
              {factories.map((p) => (
                <button type="button" onClick={() => choose(p)} key={p.name} aria-pressed={p === same}>
                  {p.name}
                </button>
              ))}
            </div>
            {library.saved.length > 0 && (
              <div className="stack">
                <h3>Saved here</h3>
                {library.saved.map((p) => (
                  <div key={p.name} className="spread">
                    <Button
                      onClick={() => choose(p)}
                      aria-pressed={p === same}
                      icon={p === same ? Check : AudioLines}
                    >
                      {p.name}
                    </Button>
                    <div className="row">
                      <IconButton
                        icon={Download}
                        label={`Export ${p.name}`}
                        onClick={() => exportPreset(p)}
                      />
                      <IconButton
                        icon={Trash2}
                        label={`Delete ${p.name}`}
                        onClick={() => open({ type: 'remove', value: p })}
                      />
                    </div>
                  </div>
                ))}
                {local && (
                  <>
                    <div className="stack">
                      <span className="row">
                        <Speaker size={18} />
                        {key === 'system' ? 'System output profile' : 'Selected output profile'}
                      </span>
                      <Pick
                        label="Output profile"
                        value={profile?.name ?? ''}
                        choices={[
                          ['', 'Keep current controls'],
                          ...library.saved.map((p) => [p.name, p.name] as const),
                        ]}
                        change={(v) => {
                          try {
                            if (save(assign(library, key, v)))
                              note(v ? 'Preset linked to this output.' : 'Output link removed.');
                          } catch {
                            warn('Could not link another output.');
                          }
                        }}
                      />
                    </div>
                    <small className="muted">
                      Recalls this preset when selecting the output. The default profile follows the
                      system route. Physical device selection needs browser support.
                    </small>
                  </>
                )}
              </div>
            )}
            <div className="cluster">
              <FileButton
                icon={Upload}
                accept=".json,application/json"
                files={(arr) => void load(arr[0])}
              >
                Import preset
              </FileButton>
              <Button icon={Download} onClick={() => exportPreset(named(same?.name ?? 'Custom', audio))}>
                Export current
              </Button>
            </div>
            {warning && (
              <p role="alert" className="alert">
                {warning}
              </p>
            )}
          </div>
        </Modal>
      )}
      {dialog?.type === 'save' && (
        <Modal
          title="Save preset"
          close={close}
          description="Stores the settings here. Impulse files and output device identifiers stay outside the preset."
        >
          <form
            className="stack"
            onSubmit={(e) => {
              e.preventDefault();
              create();
            }}
          >
            <label className="stack">
              Preset name
              <input
                type="text"
                value={title}
                onChange={(e) => name(e.currentTarget.value)}
                maxLength={64}
                required
              />
            </label>
            {warning && (
              <p role="alert" className="alert">
                {warning}
              </p>
            )}
            <div className="cluster">
              <Button onClick={close}>Cancel</Button>
              <Button primary type="submit" icon={Save}>
                Save
              </Button>
            </div>
          </form>
        </Modal>
      )}
      {dialog && 'value' in dialog && (
        <Modal
          close={close}
          title={`${(dialog.type === 'apply' ? 'Use ' : dialog.type === 'remove' ? 'Delete ' : 'Replace ') + dialog.value.name}?`}
          description={
            dialog.type === 'apply'
              ? 'Replaces current settings. Active processing will stop. Check levels before enabling the result.'
              : dialog.type === 'remove'
                ? 'Removes this preset and its output links. Your current controls stay unchanged.'
                : 'Replaces the saved settings for this name, including for any linked outputs.'
          }
        >
          <div className="stack">
            {dialog.type === 'apply' && (
              <p>
                {dialog.value.settings.bands.length} bands · {dialog.value.settings.gain} dB post-gain ·
                Limiter {dialog.value.settings.limiter ? 'on' : 'off'}
              </p>
            )}
            {warning && (
              <p role="alert" className="alert">
                {warning}
              </p>
            )}
            <div className="cluster">
              <Button onClick={back}>Cancel</Button>
              <Button
                primary
                onClick={() => {
                  if (dialog.type === 'apply') use(dialog.value);
                  else if (dialog.type === 'replace') store(dialog.value);
                  else if (save(removeProfile(library, dialog.value.name))) back();
                }}
              >
                {dialog.type === 'apply'
                  ? 'Use preset'
                  : dialog.type === 'replace'
                    ? 'Replace preset'
                    : 'Delete preset'}
              </Button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}
export default function SoundDesk() {
  const { preferences, player, go, open, local } = useRoom();
  const { canUse, canDesign, rate, preview, state, start, error, audio, filter, device, desktop } =
    useAudio();
  const [index, show] = useState(0);
  const [, , View] = views[index] ?? views[0];
  const needsFilter = audio.convolution > 0 && !filter;
  if (!preferences.modules.audio)
    return (
      <div className="content stack">
        <h1>Sound desk is off</h1>
        <Button icon={Settings2} onClick={() => go('settings')}>
          Manage modules
        </Button>
      </div>
    );
  return (
    <div className="content sound-desk">
      <div className="spread page-title">
        <h1>Sound desk</h1>
        <Programs />
      </div>
      <div className="rack-banner">
        <div className="row">
          <Power size={19} aria-hidden />
          <strong>
            {state === 'active'
              ? 'Processing'
              : state === 'starting'
                ? 'Starting…'
                : canUse
                  ? 'Audio effects'
                  : 'Design only'}
          </strong>
          {(canUse || device) && (
            <Toggle
              label="Audio effects"
              disabled={state === 'off' && needsFilter}
              checked={state !== 'off'}
              change={start}
            />
          )}
        </div>
        <p>
          {device
            ? `${device.source} → ${device.output} · ${device.rate / 1000} kHz`
            : desktop
              ? 'Choose an app or use the switch for local files. Start at low volume.'
              : canUse
                ? 'Local files only. Start at low volume.'
                : player.source === 'preview'
                  ? 'Silent demo. Choose a file outside the demo to listen.'
                  : !local
                    ? 'Use the companion with your own audio files.'
                    : 'Use a secure browser with Web Audio support.'}
        </p>
        <div className="cluster">
          {canDesign && state === 'off' && (
            <Pick
              label="Preview sample rate"
              value={String(rate)}
              choices={[...new Set([44100, 48000, rate])].map(
                (n) => [String(n), `${n / 1000} kHz`] as const,
              )}
              change={(v) => preview(Number(v))}
            />
          )}
          <Devices />
          {local && !device && (
            <Button icon={Speaker} onClick={() => open({ type: 'output' })}>
              Output
            </Button>
          )}
        </div>
      </div>
      {(needsFilter || error) && (
        <p className="alert" role="alert">
          {needsFilter
            ? 'Choose an impulse under Space, or set the blend to zero.'
            : state === 'active'
              ? `Previous sound retained. ${error}`
              : error}
        </p>
      )}
      <div className="desk-columns">
        <div className="rack-panel">
          <div className="rack-picker">
            {views.map(([label, Icon], i) => (
              <button type="button" key={label} aria-pressed={i === index} onClick={() => show(i)}>
                <Icon aria-hidden size={18} />
                {label}
              </button>
            ))}
          </div>
          <div className="desk-view" key={index}>
            <View />
          </div>
        </div>
        <Master />
      </div>
    </div>
  );
}
