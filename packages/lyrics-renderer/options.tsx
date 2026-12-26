// SPDX-License-Identifier: AGPL-3.0-only
import { useEffect, useRef, useState } from 'react';
import {
  ArrowUp,
  ArrowDown,
  Download,
  Upload,
  Languages,
  Clock,
  Type,
  Database,
  RefreshCw,
  Globe,
  Trash2,
  Check,
  AlignLeft,
} from 'lucide-react';
import {
  Button,
  IconButton,
  Pick,
  Slider,
  Field,
  Section,
  Toggle,
  Modal,
  FileButton,
} from '../ui/primitives.tsx';
import { languages } from '../ui/language.tsx';
import { boundedText, message, saveFile } from '../ui/assets.tsx';
import { useRoom } from '../ui/context.tsx';
import { swap } from '../settings/index.ts';
import { quality, type Lyrics } from '../lyrics-core/model.ts';
import { parseLyrics, fileFormat } from '../lyrics-core/parse.ts';
import {
  cached,
  put,
  remove,
  slots,
  sources,
  localEntry,
  type Slot,
  type Source,
} from '../lyrics-providers/catalog.ts';
import { endpoint, translateLines } from '../lyrics-providers/remote.ts';
import { useLyrics, vault } from './service.tsx';

const names: Record<Source, string> = {
  original: 'Local file',
  alternate: 'Alternate text',
  captions: 'Transcript',
  licensed: 'Authorized service 1',
  secondary: 'Authorized service 2',
};
export const timingLabel = ['Plain text', 'Timed lines', 'Timed segments'];
export function TextImport({ after }: { after?: () => void }) {
  const { frame, player, note } = useRoom();
  const { edit, refresh, override } = useLyrics();
  const track = frame.track;
  const [slot, pick] = useState<Slot>(track?.kind === 'episode' ? 'captions' : 'original');
  const [ready, set] = useState<{ doc: Lyrics; id: string; slot: Slot; exists: boolean }>();
  const [save, keep] = useState(true);
  const [busy, move] = useState(false);
  if (!track || player.source === 'preview') return null;
  const id = track.id;
  async function read([file]: File[]) {
    if (!file || !track) return;
    try {
      const doc = parseLyrics(await boundedText(file), fileFormat(file.name));
      const exists = await cached(vault, track, slot).catch(() => null);
      if (player.read().track?.id === id) set({ doc, id, slot, exists: Boolean(exists) });
    } catch (e) {
      note(message(e, 'Check the format and timing of your file.'));
    }
  }
  async function apply() {
    if (!ready || ready.id !== id || !track || busy) return;
    move(true);
    try {
      const entry = localEntry(ready.slot, ready.doc);
      if (save) {
        await put(vault, track, entry);
        edit((prev) => ({
          ...prev,
          selected: { ...prev.selected, [id]: ready.slot },
          position: 'panel',
        }));
        refresh();
      } else override(entry);
      set(undefined);
      note(save ? 'Local text saved for this item.' : 'Text opened for this view.');
      after?.();
    } catch {
      note('Storage unavailable. Turn off saving to open it temporarily.');
    } finally {
      move(false);
    }
  }
  return (
    <div className="cluster">
      <Pick<Slot>
        label="Import destination"
        choices={slots.map((s) => [s, names[s]] as const)}
        value={slot}
        change={pick}
      />
      <FileButton icon={Upload} files={read} accept=".lrc,.ttml,.xml,.txt,.srt,.vtt,.json">
        Import text
      </FileButton>
      {ready && ready.id === id && (
        <Modal
          title="Use this text?"
          description={`For ${track.title} · ${ready.doc.cues.length} lines · ${timingLabel[quality(ready.doc)]}. Only use text you have permission to display.`}
          close={() => set(undefined)}
        >
          <div className="stack">
            <div className="spread">
              Save on this device
              <Toggle label="Save on this device" checked={save} change={keep} />
            </div>
            {ready.exists && save && (
              <p className="alert">
                This replaces your saved {names[ready.slot].toLowerCase()} for this item. Export a copy
                first to keep it.
              </p>
            )}
            <div className="cluster">
              <Button onClick={() => set(undefined)}>Cancel</Button>
              <Button primary onClick={apply} disabled={busy}>
                {save ? (ready.exists ? 'Replace saved text' : 'Save text') : 'Open once'}
              </Button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}
function Connection({ source }: { source: 'licensed' | 'secondary' }) {
  const { connections, connect } = useLyrics();
  const { note } = useRoom();
  const active = connections[source];
  const [value, set] = useState('');
  const [cache, keep] = useState(false);
  return (
    <details className="endpoint">
      <summary>
        {names[source]} · {active ? 'Connected' : 'Off'}
      </summary>
      {active ? (
        <div className="stack">
          <span>{active.url}</span>
          <Button
            onClick={() => {
              const copy = { ...connections };
              delete copy[source];
              connect(copy);
            }}
          >
            Disconnect
          </Button>
        </div>
      ) : (
        <div className="stack">
          <p>
            This session will send each requested title, artist, album, duration and item type to this
            service. Only connect a provider you trust and are licensed to use. No account credentials
            are sent.
          </p>
          <label className="stack">
            Provider URL
            <input
              type="url"
              autoComplete="off"
              placeholder="https://"
              value={value}
              onChange={(e) => set(e.currentTarget.value)}
            />
          </label>
          <div className="spread">
            Cache if licensed
            <Toggle label="Allow licensed offline cache" checked={cache} change={keep} />
          </div>
          <div>
            <Button
              icon={Globe}
              onClick={() => {
                try {
                  connect({ ...connections, [source]: { url: endpoint(value), cache } });
                  note('Provider enabled for this session.');
                } catch (e) {
                  note(message(e));
                }
              }}
            >
              Allow lookups
            </Button>
          </div>
        </div>
      )}
    </details>
  );
}
export function TextStyle() {
  const { prefs, edit } = useLyrics();
  const { preferences } = useRoom();
  return (
    <Section title="Text style" icon={Type}>
      <Field
        label="Renderer"
        hint={
          prefs.style === 'amll'
            ? 'Animated lyrics use the readable view for reduced motion, untimed text and small displays.'
            : undefined
        }
      >
        <Pick
          label="Renderer"
          value={prefs.style}
          choices={[
            ['focus', 'Focus'],
            ['paper', 'Editorial'],
            ['plain', 'Plain'],
            ['amll', 'AMLL'],
          ]}
          change={(style) => edit({ style })}
        />
      </Field>
      <Field label="Display">
        <Pick
          label="Display"
          value={prefs.position}
          choices={[
            ['panel', 'Beside artwork'],
            ['compact', 'Under cover'],
            ['queue', 'Show queue'],
          ]}
          change={(position) => edit({ position })}
        />
      </Field>
      <Field label="Lyric size" hint={`${Math.round(prefs.size * 100)}%`}>
        <Slider
          label="Lyric size"
          min={0.75}
          max={2}
          step={0.05}
          value={prefs.size}
          change={(size) => edit({ size })}
        />
      </Field>
      <Field label="Translation language">
        <Pick
          label="Translation language"
          value={prefs.language}
          choices={languages}
          change={(language) => edit({ language })}
        />
      </Field>
      {(
        [
          ['translate', 'Show translation'],
          ['roman', 'Romanization'],
          ['phonetic', 'Pronunciation'],
          ['ruby', 'Furigana'],
          ['glow', 'Highlight glow'],
          ['blur', 'Blur distant lines'],
          ['estimate', 'Estimate untimed words'],
          ['prefetch', 'Preload next local text'],
        ] as const
      ).map(([k, label]) => (
        <Field
          key={k}
          label={label}
          hint={
            k === 'estimate' ? 'Estimated word positions use equal time spans within a line.' : undefined
          }
        >
          <Toggle
            label={label}
            checked={prefs[k]}
            change={(v) => edit({ [k]: v })}
            disabled={k === 'glow' && preferences.reduced}
          />
        </Field>
      ))}
    </Section>
  );
}
export function TextOptions({ close }: { close: () => void }) {
  const { frame, player, note } = useRoom();
  const { prefs, edit, refresh, entry, advance, connections, override } = useLyrics();
  const track = frame.track;
  const [deleting, confirm] = useState<Source>();
  const [translate, set] = useState(false);
  const [busy, start] = useState(false);
  const current = useRef<AbortController | null>(null);
  useEffect(() => () => current.current?.abort(), []);
  if (!track) return null;
  const id = track.id,
    sample = player.source === 'preview';
  const address = connections.licensed?.url ?? connections.secondary?.url;
  const move = (n: number) => edit({ offsets: { ...prefs.offsets, [id]: n } });
  const translateNow = async () => {
    if (!address || !entry || busy || sample) return;
    const controller = new AbortController();
    current.current = controller;
    start(true);
    try {
      const next = await translateLines(entry, prefs.language, address, controller.signal);
      if (!controller.signal.aborted && player.read().track?.id === id) {
        override(next);
        note('Translation added for this view.');
        set(false);
      }
    } catch {
      if (!controller.signal.aborted) note('The service did not supply a valid translation.');
    } finally {
      start(false);
    }
  };
  return (
    <Modal
      title={track.kind === 'episode' ? 'Transcript settings' : 'Lyrics settings'}
      close={close}
      wide
    >
      <div className="text-options">
        <div>
          <Section title={track.title} icon={AlignLeft}>
            <Field
              label={sample ? 'Original demo text' : entry ? names[entry.source] : 'No source selected'}
              hint={
                entry
                  ? [timingLabel[quality(entry.text)], entry.text.credit, entry.license]
                      .filter(Boolean)
                      .join(' · ')
                  : 'Import plain text, LRC, TTML, VTT, SRT or version 1 JSON.'
              }
            >
              {!sample && <IconButton icon={RefreshCw} label="Refresh sources" onClick={refresh} />}
            </Field>
            {!sample && (
              <div className="field">
                <TextImport after={close} />
              </div>
            )}
            <Field
              icon={Clock}
              label="Timing advance"
              hint={`${advance} ms · Positive shows text earlier.`}
            >
              <Slider
                label="Timing advance"
                value={advance}
                min={-30000}
                max={30000}
                step={50}
                change={move}
              />
              <div className="cluster">
                <Button disabled={advance <= -30000} onClick={() => move(advance - 50)}>
                  −50
                </Button>
                <Button onClick={() => move(0)}>Reset</Button>
                <Button disabled={advance >= 30000} onClick={() => move(advance + 50)}>
                  +50
                </Button>
              </div>
            </Field>
            {entry?.allowShare && slots.some((s) => s === entry.source) && !sample && (
              <Field label="Save a copy">
                <Button
                  icon={Download}
                  onClick={() => saveFile('aurisail-text.json', JSON.stringify(entry.text, null, 2))}
                >
                  Export JSON
                </Button>
              </Field>
            )}
          </Section>
          {!sample && (
            <Section title="Sources" icon={Database}>
              <Field label="For this item">
                <Pick<Source | 'auto'>
                  label="Preferred source"
                  value={prefs.selected[id] ?? 'auto'}
                  choices={[['auto', 'Automatic'], ...sources.map((k) => [k, names[k]] as const)]}
                  change={(value) => {
                    const selected = { ...prefs.selected };
                    if (value === 'auto') delete selected[id];
                    else selected[id] = value;
                    edit({ selected });
                  }}
                />
              </Field>
              <Field label="Fallback">
                <Pick
                  label="Fallback"
                  choices={[
                    ['first', 'First available'],
                    ['best', 'Best timing'],
                  ]}
                  value={prefs.ranking}
                  change={(ranking) => edit({ ranking })}
                />
              </Field>
              {prefs.order.map((key, i) => (
                <Field key={key} label={names[key]}>
                  <div className="row">
                    <IconButton
                      label={`Promote ${names[key]}`}
                      icon={ArrowUp}
                      disabled={!i}
                      onClick={() => edit({ order: swap(prefs.order, i, i - 1) })}
                    />
                    <IconButton
                      label={`Demote ${names[key]}`}
                      icon={ArrowDown}
                      disabled={i === prefs.order.length - 1}
                      onClick={() => edit({ order: swap(prefs.order, i, i + 1) })}
                    />
                    <IconButton
                      label={`Delete stored ${names[key]}`}
                      icon={Trash2}
                      onClick={() => confirm(key)}
                    />
                  </div>
                </Field>
              ))}
              {player.source !== 'remote' && (
                <>
                  <Connection source="licensed" />
                  <Connection source="secondary" />
                </>
              )}
              {player.source !== 'remote' && entry?.allowTranslate && address && (
                <Field label="Translate on demand">
                  <Button icon={Languages} onClick={() => set(true)}>
                    Translate
                  </Button>
                </Field>
              )}
            </Section>
          )}
        </div>
        <TextStyle />
      </div>
      {deleting && (
        <Modal
          title="Delete stored text?"
          description={`This permanently removes the ${names[deleting]} entry for this item from this device. A connected provider may supply it again.`}
          close={() => confirm(undefined)}
        >
          <div className="cluster">
            <Button onClick={() => confirm(undefined)}>Cancel</Button>
            <Button
              onClick={async () => {
                try {
                  await remove(vault, track, deleting);
                  refresh();
                  confirm(undefined);
                  note('Stored copy removed.');
                } catch {
                  note('Storage unavailable.');
                }
              }}
            >
              Delete from device
            </Button>
          </div>
        </Modal>
      )}
      {translate && address && (
        <Modal
          title="Send text for translation?"
          description={`The text of all lines will be sent to ${new URL(address).origin} for translation to ${prefs.language}. Continue only if you have permission. The result lasts for this view.`}
          close={() => set(false)}
        >
          <div className="cluster">
            <Button onClick={() => set(false)}>Cancel</Button>
            <Button icon={Check} primary disabled={busy} onClick={translateNow}>
              Send text
            </Button>
          </div>
        </Modal>
      )}
    </Modal>
  );
}
