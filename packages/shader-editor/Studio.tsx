// SPDX-License-Identifier: AGPL-3.0-only
import { useEffect, useRef, useState } from 'react';
import {
  Activity,
  Aperture,
  AudioLines,
  Braces,
  Check,
  CloudSun,
  Download,
  MonitorUp,
  Orbit,
  Palette,
  Pause,
  Play,
  Plus,
  RotateCcw,
  Settings2,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  Waves,
  Wind,
  Shuffle,
  X,
} from 'lucide-react';
import { useRoom } from '../ui/context.tsx';
import {
  Button,
  IconButton,
  Field,
  Toggle,
  Pick,
  Slider,
  FileButton,
  Modal,
} from '../ui/primitives.tsx';
import { message, boundedText, saveFile } from '../ui/assets.tsx';
import { useMotionAllowed } from '../ui/motion.tsx';
import { library, forSurface } from '../shader-engine/library.ts';
import {
  controls,
  choose,
  parseManifest,
  surfaces,
  type Manifest,
  type Surface,
} from '../shader-engine/manifest.ts';
import { useVisuals } from './provider.tsx';
import { selected, removeProgram, addProgram } from './settings.ts';
import { EffectCanvas, type Telemetry, type Compilation } from './Canvas.tsx';
import { Editor, labels, NewProgram } from './Editor.tsx';
import { Inspector, Inputs, status, RenderOptions, PreviewWindow } from './Inspector.tsx';
const paths = [Waves, Aperture, AudioLines, Orbit, Wind, CloudSun];
const tabs = [
  ['Tune', SlidersHorizontal],
  ['Code', Braces],
  ['Inspect', Activity],
] as const;
const pct = (v: number) => `${Math.round(v * 100)}%`;
export default function Studio() {
  const { preferences, go, note, frame, player, edit: change } = useRoom();
  const { settings: s, edit } = useVisuals();
  const [surface, target] = useState<Surface>('player');
  const [pick, set] = useState(s.player.id);
  const [mode, tab] = useState<(typeof tabs)[number][0]>('Tune');
  const [drafts, write] = useState<Record<string, string>>({});
  const [compilation, report] = useState<Compilation>();
  const [data, refresh] = useState<Telemetry>();
  const [paused, pause] = useState(false);
  const [dialog, open] = useState<'new' | 'remove' | 'options'>();
  const [incoming, confirm] = useState<Manifest>();
  const [win, send] = useState<Window>();
  const observer = useRef(refresh);
  const motion = useMotionAllowed(preferences.reduced);
  const list = forSurface(surface, s.custom);
  const item = choose(list, pick);
  const current = selected(s, surface, frame.track?.id);
  const code = Object.hasOwn(drafts, item.id) ? (drafts[item.id] ?? item.source) : item.source;
  const dirty = code !== item.source;
  const [source, compile] = useState(code);
  const valid = compilation?.code === code && !compilation.error;
  const params = controls(item, s.controls[item.id]);
  const custom = s.custom.some((a) => a.id === item.id);
  const shuffle = s[surface].mode === 'shuffle';
  const active = !shuffle && current?.id === item.id;
  const restricted = preferences.appearance.flat || preferences.appearance.theme === 'black';
  function save(m: Manifest) {
    const next = addProgram(s, m);
    if (edit(next)) {
      const to = m.surfaces.includes(surface) ? surface : (m.surfaces[0] ?? 'player');
      target(to);
      set(m.id);
      confirm(undefined);
      open(undefined);
      tab('Tune');
      note(player.source === 'preview' ? 'Copy added for this demo.' : 'Effect added to this device.');
    }
  }
  function update(mode: 'off' | 'fixed' | 'shuffle') {
    edit({ [surface]: { mode, id: item.id } });
  }
  function pop() {
    if (win && !win.closed) {
      win.focus();
      return;
    }
    const out = window.open('', '_blank', 'popup,width=940,height=680');
    if (!out) return note('Allow pop-ups to use a second screen.');
    out.opener = null;
    send(out);
  }
  useEffect(() => {
    if (!dirty) {
      compile(code);
      return;
    }
    const id = window.setTimeout(() => compile(code), 380);
    return () => clearTimeout(id);
  }, [code, dirty]);
  if (!preferences.modules.visuals)
    return (
      <div className="content stack page-title">
        <h1>Visuals are off</h1>
        <p>Enable the module to use the editor and shader backgrounds.</p>
        <div>
          <Button
            primary
            icon={Sparkles}
            onClick={() => change({ modules: { ...preferences.modules, visuals: true } })}
          >
            Enable visuals
          </Button>
        </div>
      </div>
    );
  return (
    <div className="content studio">
      <div className="spread page-title">
        <h1>Visual studio</h1>
        <div className="cluster">
          <FileButton
            icon={Plus}
            accept=".json,application/json"
            files={async ([file]) => {
              if (file)
                try {
                  confirm(parseManifest(await boundedText(file, 16384)));
                } catch (e) {
                  note(message(e));
                }
            }}
          >
            Import
          </FileButton>
          <IconButton icon={Settings2} label="Rendering settings" onClick={() => open('options')} />
        </div>
      </div>
      <div className="studio-columns">
        <section className="stack viewer">
          <div className="viewport-preview">
            <EffectCanvas
              surface="preview"
              values={params}
              paused={paused}
              source={source}
              observe={observer}
              compiled={report}
            />
            <div className="preview-tools">
              <span>{paused || !motion ? 'Still frame' : status(data)}</span>
              {motion && (
                <IconButton
                  icon={paused ? Play : Pause}
                  label={paused ? 'Resume preview' : 'Pause preview'}
                  onClick={() => pause(!paused)}
                />
              )}
              <IconButton icon={MonitorUp} label="Open live preview window" onClick={pop} />
            </div>
            {compilation?.error && (
              <p role="status" className="preview-error">
                {data ? 'Last working preview' : 'No preview'} · {compilation.error}
              </p>
            )}
          </div>
          <div className="spread">
            <h2>{labels[surface]} effects</h2>
            <Pick
              label="Destination"
              value={surface}
              choices={surfaces.map((v) => [v, labels[v]] as const)}
              change={(v) => {
                target(v);
                set(s[v].id);
              }}
            />
          </div>
          <div className="presets">
            {list.map((effect) => {
              const index = library.findIndex((s) => s.id === effect.id);
              const Icon = paths[index] ?? Sparkles;
              return (
                <button
                  type="button"
                  className="row"
                  aria-pressed={effect.id === item.id}
                  key={effect.id}
                  onClick={() => set(effect.id)}
                >
                  <Icon size={20} />
                  <span className="clip">{effect.name}</span>
                  {current?.id === effect.id && <Check size={15} aria-label="In use" />}
                </button>
              );
            })}
          </div>
        </section>
        <div className="editor stack">
          <div className="studio-tabs row">
            {tabs.map(([name, Icon]) => (
              <Button aria-pressed={name === mode} key={name} onClick={() => tab(name)} icon={Icon}>
                {name}
                {name === 'Code' && dirty ? ' *' : ''}
              </Button>
            ))}
          </div>
          <div className="spread">
            <div className="grow">
              <h2>{item.name}</h2>
              <p className="muted">
                {item.author} · {item.license} · v{item.version}
              </p>
              {item.credits?.length ? (
                <details>
                  <summary>Original credits</summary>
                  {item.credits.map((c, i) => (
                    <p key={c.id + String(i)}>
                      {c.name} by {c.author} · {c.license}
                    </p>
                  ))}
                </details>
              ) : null}
            </div>
            <div className="row">
              {custom && (
                <IconButton label="Remove effect" icon={Trash2} onClick={() => open('remove')} />
              )}
              <IconButton
                label="Export saved effect"
                icon={Download}
                disabled={dirty}
                onClick={() => saveFile(`${item.id}.aurisail.json`, JSON.stringify(item))}
              />
            </div>
          </div>
          {mode === 'Code' ? (
            <Editor
              code={code}
              change={(v) => write({ ...drafts, [item.id]: v })}
              original={item}
              result={compilation}
              openSave={() => open('new')}
            />
          ) : mode === 'Inspect' ? (
            <Inspector data={data} />
          ) : (
            <>
              <div className="studio-controls">
                {item.controls.map((p, i) => {
                  const v = params[i] ?? p.value;
                  return (
                    <div key={`p-${String(i)}`}>
                      <span className="spread">
                        {p.label}
                        <span className="mono">{Number(v.toFixed(3))}</span>
                      </span>
                      <Slider
                        label={p.label}
                        min={p.min}
                        max={p.max}
                        step={(p.max - p.min) / 200}
                        value={v}
                        change={(n) => {
                          const out = [...params];
                          out[i] = n;
                          edit({ controls: { ...s.controls, [item.id]: out } });
                        }}
                      />
                    </div>
                  );
                })}
                <div>
                  <span className="spread">
                    Background opacity<span className="mono">{pct(s.amount)}</span>
                  </span>
                  <Slider
                    label="Background opacity"
                    min={0.08}
                    max={0.42}
                    value={s.amount}
                    change={(amount) => edit({ amount })}
                  />
                </div>
              </div>
              <div className="cluster">
                {dirty ? (
                  <Button primary icon={Plus} disabled={!valid} onClick={() => open('new')}>
                    Save a copy to apply
                  </Button>
                ) : (
                  <Button
                    primary={!active}
                    icon={active ? X : Palette}
                    disabled={!valid && !active}
                    onClick={() => update(active ? 'off' : 'fixed')}
                  >
                    {active ? 'Turn off' : `Use on ${labels[surface].toLowerCase()}`}
                  </Button>
                )}
                <IconButton
                  label="Reset parameters"
                  icon={RotateCcw}
                  onClick={() => edit({ controls: { ...s.controls, [item.id]: controls(item) } })}
                />
                {current && (
                  <Button onClick={() => go(surface === 'navigation' ? 'home' : 'player')}>
                    View in app
                  </Button>
                )}
              </div>
              {restricted && (
                <p className="studio-note">
                  Flat and AMOLED themes hide backgrounds. Change Appearance to see them in the app.
                </p>
              )}
              <div className="sheet">
                <Field
                  label="Shuffle per track"
                  hint={
                    current ? `Now using ${current.name}` : `Off on ${labels[surface].toLowerCase()}`
                  }
                  icon={Shuffle}
                >
                  <Toggle
                    label="Shuffle per track"
                    checked={shuffle}
                    change={(v) => update(v ? 'shuffle' : 'off')}
                  />
                </Field>
                {surface === 'lyrics' && (
                  <Field
                    icon={Sparkles}
                    label="Lift active words"
                    hint="For timed text in the built-in renderer."
                  >
                    <Toggle
                      checked={s.kinetic}
                      label="Lift active words"
                      change={(kinetic) => edit({ kinetic })}
                    />
                  </Field>
                )}
                <Inputs />
              </div>
            </>
          )}
        </div>
      </div>
      {win && <PreviewWindow win={win} source={source} values={params} close={() => send(undefined)} />}
      {dialog === 'options' && <RenderOptions close={() => open(undefined)} />}
      {dialog === 'new' && (
        <NewProgram
          source={{ ...item, source: code }}
          values={params}
          close={() => open(undefined)}
          save={save}
        />
      )}
      {dialog === 'remove' && (
        <Modal
          title={`Remove ${item.name}?`}
          close={() => open(undefined)}
          description="This removes the local program, resets its sliders and turns off any surface that selected it. Export a copy first to keep it."
        >
          <Button
            icon={Trash2}
            onClick={() => {
              if (edit(removeProgram(s, item.id))) {
                open(undefined);
                set('');
              }
            }}
          >
            Remove from device
          </Button>
        </Modal>
      )}
      {incoming && (
        <Modal
          title={`Import ${incoming.name}?`}
          close={() => confirm(undefined)}
          description="Only add effects you trust. Programs can flash or use significant GPU time."
        >
          <div className="stack">
            <p>
              {incoming.author} · {incoming.license} · v{incoming.version}
            </p>
            <p>{incoming.surfaces.map((s) => labels[s]).join(' · ')}</p>
            <Button
              primary
              icon={Plus}
              onClick={() => {
                try {
                  save(incoming);
                } catch (e) {
                  note(message(e));
                }
              }}
            >
              Add effect
            </Button>
          </div>
        </Modal>
      )}
    </div>
  );
}
