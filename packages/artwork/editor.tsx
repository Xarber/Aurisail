// SPDX-License-Identifier: AGPL-3.0-only
import { useState, useRef, useEffect, useMemo } from 'react';
import {
  Images,
  Trash2,
  Check,
  EyeOff,
  PencilLine,
  Upload,
  Download,
  CheckCircle,
  WandSparkles,
} from 'lucide-react';
import type { Track } from '../protocol/index.ts';
import { displays } from './record.tsx';
import { useRoom } from '../ui/context.tsx';
import {
  Button,
  IconButton,
  Section,
  Modal,
  Field,
  Toggle,
  Pick,
  Slider,
  FileButton,
} from '../ui/primitives.tsx';
import { message, saveFile } from '../ui/assets.tsx';
import { database } from '../ui/blobs.tsx';
import { useArt, EditionImage } from './gallery.tsx';
import { scopes, labels, size, target, isLogo, type Edition, type Scope } from './catalog.ts';
import { type Prepared, decode, prepare, logo, sample, resize } from './decode.ts';
import { transformSchema, type Transform } from './pixels.ts';
import { readArt } from './store.ts';
const bytes = (v: number) =>
  v >= 1048576 ? `${(v / 1048576).toFixed(1)} MiB` : `${Math.ceil(v / 1024)} KiB`;
const localName = (item: Track, scope: Scope) =>
  scope === 'track' ? item.title : scope.startsWith('artist') ? item.artist : item.album;
export function ArtSettings() {
  const { preferences, edit, open, frame, player } = useRoom();
  const { art } = preferences;
  const { index, ready } = useArt();
  const set = (v: Partial<typeof art>) => edit({ art: { ...art, ...v } });
  const canImport = ready && frame.track && player.source !== 'remote';
  return (
    <Section title="Artwork" icon={Images}>
      {ready && (
        <Field
          label="Artwork on this device"
          hint={`${index.entries.length} editions · ${bytes(size(index))} of 192 MiB`}
        >
          <div className="cluster">
            {canImport && (
              <Button
                icon={PencilLine}
                onClick={() => frame.track && open({ type: 'artwork', track: frame.track })}
              >
                Current item
              </Button>
            )}
            <Button icon={Images} onClick={() => open({ type: 'gallery' })}>
              Library
            </Button>
          </div>
        </Field>
      )}
      <Field label="Display type">
        <Pick
          label="Display type"
          value={art.mode}
          choices={displays}
          change={(mode) => set({ mode })}
        />
      </Field>
      <Field label="Background">
        <Pick
          label="Artwork background"
          value={art.background}
          choices={[
            ['soft', 'Soft focus'],
            ['fluid', 'Drift'],
            ['edge', 'Full bleed'],
            ['off', 'No image'],
          ]}
          change={(background) => set({ background })}
        />
      </Field>
      {(
        [
          ['motion', 'Animate artwork', 'Only visible covers can animate.'],
          ['animatePlaying', 'Pause with playback'],
          ['logos', 'Show logos'],
          ['drift', 'Animate logos'],
          ['lowData', 'Use thumbnails only', 'Keep images small and disable animated covers.'],
        ] as const
      ).map(([key, title, hint]) => (
        <Field key={key} label={title} hint={hint}>
          <Toggle label={title} checked={art[key]} change={(value) => set({ [key]: value })} />
        </Field>
      ))}
    </Section>
  );
}
type Draft = { data: Prepared; scope: Scope; name: string; edit: Transform };
function Preview({
  draft,
  update,
  save,
  busy,
  back,
}: {
  draft: Draft;
  update: (d: Draft) => void;
  save: () => void;
  busy: boolean;
  back: () => void;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  const { edit, data, scope } = draft;
  const mark = isLogo(scope);
  const apply = (v: Partial<Transform>) => update({ ...draft, edit: { ...edit, ...v } });
  const picture = useMemo(() => {
    try {
      return { canvas: mark ? logo(data.source, edit) : data.source };
    } catch (e) {
      return { error: message(e, 'Could not render logo.') };
    }
  }, [data, edit, mark]);
  const colors = useMemo(() => sample(data.source), [data]);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.width = el.height = 480;
    if (!picture.canvas) return;
    const source = resize(picture.canvas, 480);
    const ratio =
      ((mark ? edit.size / 100 : 1) * 480) /
      (mark ? Math.max(source.width, source.height) : Math.min(source.width, source.height));
    const w = source.width * ratio,
      h = source.height * ratio;
    el.getContext('2d')?.drawImage(source, (480 - w) / 2, (480 - h) / 2, w, h);
  }, [picture, edit.size, mark]);
  return (
    <div className="art-preview">
      <div className="stack">
        <canvas
          ref={ref}
          aria-label="Preview of local artwork"
          className={`proof${mark ? ' checkered' : ''}`}
        />
        <small className="muted">
          {data.header.width} × {data.header.height} ·{' '}
          {data.moving ? 'Poster of animated artwork' : 'Still image'}
        </small>
        {!mark && (
          <div className="row">
            <i style={{ background: colors.accent }} />
            {colors.accent}
            <i style={{ background: colors.shade }} />
            {colors.shade}
          </div>
        )}
        {picture.error && <p role="alert">{picture.error}</p>}
      </div>
      <div className="stack">
        <label className="stack">
          Edition name
          <input
            autoComplete="off"
            maxLength={64}
            value={draft.name}
            onChange={(e) => update({ ...draft, name: e.target.value })}
          />
        </label>
        {mark && (
          <Section title="Logo adjustments" icon={WandSparkles}>
            <Field label="Remove background" hint="Match connected edges to the upper left pixel.">
              <Toggle
                label="Remove background"
                checked={edit.remove}
                change={(remove) => apply({ remove })}
              />
            </Field>
            {edit.remove && (
              <Field label="Tolerance" hint={String(edit.threshold)}>
                <Slider
                  label="Tolerance"
                  value={edit.threshold}
                  change={(threshold) => apply({ threshold })}
                  min={0}
                  max={170}
                  step={1}
                />
              </Field>
            )}
            <Field label="Trim transparent edges">
              <Toggle
                label="Trim transparent edges"
                checked={edit.trim}
                change={(trim) => apply({ trim })}
              />
            </Field>
            <Field label="Recolor">
              <div className="row">
                {edit.recolor && (
                  <input
                    type="color"
                    aria-label="Logo color"
                    value={edit.recolor}
                    onChange={(e) => apply({ recolor: e.target.value })}
                  />
                )}
                <Toggle
                  label="Recolor"
                  checked={Boolean(edit.recolor)}
                  change={(on) => apply({ recolor: on ? '#ff9669' : undefined })}
                />
              </div>
            </Field>
            <Field label="Display width" hint={`${edit.size}%`}>
              <Slider
                label="Display width"
                value={edit.size}
                min={20}
                max={100}
                step={1}
                change={(size) => apply({ size })}
              />
            </Field>
          </Section>
        )}
        <p className="muted">
          Save a new edition on this device. Use only material you have permission to display.
          {data.moving ? ' Animated artwork keeps its original file, including embedded metadata.' : ''}
        </p>
        <div className="cluster">
          <Button
            primary
            icon={Check}
            disabled={busy || !picture.canvas || !draft.name.trim()}
            onClick={save}
          >
            {busy ? 'Saving…' : 'Save edition'}
          </Button>
          <Button disabled={busy} onClick={back}>
            Cancel
          </Button>
        </div>
      </div>
    </div>
  );
}
export function ArtEditor({ item }: { item?: Track }) {
  const { open, note } = useRoom();
  const { index, apply, ready } = useArt();
  const [scope, setScope] = useState<Scope>('track');
  const [draft, set] = useState<Draft>();
  const [busy, mark] = useState(false);
  const [selected, remove] = useState<Edition>();
  const [query, search] = useState('');
  const pending = useRef<AbortController | null>(null);
  useEffect(() => () => pending.current?.abort(), []);
  const entries = item
    ? index.entries.filter((x) => x.scope === scope && x.subject === target(item, scope))
    : index.entries.filter((x) =>
        [x.name, labels[x.scope], x.subject].some((v) =>
          v.toLowerCase().includes(query.trim().toLowerCase()),
        ),
      );
  const close = () => open(null);
  async function start(blob: Blob, name: string, existing?: Transform) {
    if (!item || busy) return;
    mark(true);
    const controller = new AbortController();
    pending.current = controller;
    try {
      const data = await decode(blob, isLogo(scope), controller.signal);
      if (!controller.signal.aborted)
        set({
          name: name.trim().slice(0, 64),
          data,
          scope,
          edit: existing ?? transformSchema.parse({}),
        });
    } catch (e) {
      if (!controller.signal.aborted) note(message(e, 'Could not read the selected artwork.'));
    } finally {
      mark(false);
    }
  }
  async function save() {
    if (!draft || !item || busy) return;
    const subject = target(item, draft.scope);
    if (!subject) return;
    mark(true);
    try {
      const edit = isLogo(draft.scope) ? draft.edit : undefined;
      const out = await prepare(draft.data, edit);
      const { width, height, type, motion } = draft.data.header;
      const entry: Edition = {
        name: draft.name.trim(),
        width,
        height,
        type,
        motion,
        edit,
        active: true,
        id: crypto.randomUUID(),
        created: Date.now(),
        subject,
        scope: draft.scope,
        accent: out.accent,
        shade: out.shade,
        bytes: out.bytes,
      };
      if (await apply({ op: 'add', entry }, out.assets)) {
        set(undefined);
        note('New edition selected.');
      }
    } catch (e) {
      note(message(e, 'Could not prepare this image.'));
    } finally {
      mark(false);
    }
  }
  const action = async (entry: Edition, mode: 'edit' | 'export') => {
    try {
      const data = await readArt(await database(), entry, mode === 'edit' ? 'original' : 'poster');
      if (mode === 'edit') await start(data, `${entry.name} copy`, entry.edit);
      else saveFile(`aurisail-art.${data.type === 'image/png' ? 'png' : 'webp'}`, data);
    } catch (e) {
      note(message(e, 'Could not open this asset.'));
    }
  };
  return (
    <Modal
      title={
        draft
          ? isLogo(scope)
            ? 'Review logo'
            : 'Review cover'
          : item
            ? 'Artwork & logos'
            : 'Artwork library'
      }
      wide
      description={
        item
          ? localName(item, scope)
          : 'Only artwork saved on this device. Removing an edition never changes the original file.'
      }
      close={busy ? () => {} : close}
    >
      {!ready ? (
        <p role="status">Artwork storage unavailable.</p>
      ) : draft ? (
        <Preview draft={draft} update={set} busy={busy} save={save} back={() => set(undefined)} />
      ) : (
        <div className="stack">
          {item ? (
            <div className="spread art-targets">
              <Pick
                label="Apply artwork to"
                choices={scopes.filter((s) => target(item, s)).map((s) => [s, labels[s]] as const)}
                value={scope}
                change={setScope}
                disabled={busy}
              />
              <FileButton
                primary
                icon={Upload}
                disabled={busy}
                accept={`image/png,image/jpeg,image/webp,image/gif${isLogo(scope) ? '' : ',video/mp4'}`}
                files={(files) => {
                  const f = files[0];
                  if (f) void start(f, f.name.replace(/\.[^.]+$/, '') || 'Edition');
                }}
              >
                {busy ? 'Opening…' : isLogo(scope) ? 'Choose logo' : 'Choose cover'}
              </FileButton>
            </div>
          ) : (
            <input
              aria-label="Find saved artwork"
              type="search"
              value={query}
              onChange={(e) => search(e.target.value)}
              placeholder="Edition or subject"
            />
          )}
          {item && (
            <small className="muted">
              {isLogo(scope)
                ? 'Still logo · PNG, JPEG, GIF or WebP'
                : 'PNG, JPEG, GIF, WebP or silent MP4 up to 30 seconds'}{' '}
              · Up to 16 MiB
            </small>
          )}
          {entries.length === 0 ? (
            <div className="empty-art">
              <Images size={32} />
              <p>
                {query
                  ? 'No matching editions.'
                  : item
                    ? 'Add your first edition for this subject.'
                    : 'Open the More menu on a track or episode to add artwork.'}
              </p>
            </div>
          ) : (
            <div className="edition-grid">
              {entries.map((entry) => (
                <article key={entry.id} className={`edition-card${entry.active ? ' selected' : ''}`}>
                  <button
                    type="button"
                    className="choose-edition stack"
                    aria-pressed={entry.active}
                    onClick={() => void apply({ op: 'select', id: entry.id })}
                    disabled={busy}
                  >
                    <span className={`proof${entry.edit ? ' checkered' : ''}`}>
                      <EditionImage item={entry} large priority={3} />
                      {entry.active && <CheckCircle className="chosen" size={26} />}
                    </span>
                    <span className="clip">{entry.name}</span>
                  </button>
                  <small className="muted">
                    {labels[entry.scope]} · {bytes(entry.bytes)}
                  </small>
                  <div className="cluster">
                    {entry.active && (
                      <IconButton
                        icon={EyeOff}
                        label={`Deselect ${entry.name}`}
                        onClick={() => void apply({ op: 'hide', id: entry.id })}
                      />
                    )}
                    {entry.edit && item && (
                      <IconButton
                        icon={PencilLine}
                        label={`Edit ${entry.name}`}
                        onClick={() => void action(entry, 'edit')}
                      />
                    )}
                    <IconButton
                      icon={Download}
                      label={`Export still · ${entry.name}`}
                      onClick={() => void action(entry, 'export')}
                    />
                    <IconButton
                      icon={Trash2}
                      label={`Delete ${entry.name}`}
                      onClick={() => remove(entry)}
                    />
                  </div>
                </article>
              ))}
            </div>
          )}
          <div className="spread">
            <small className="muted">{bytes(size(index))} of 192 MiB</small>
            <Button primary onClick={close}>
              Done
            </Button>
          </div>
        </div>
      )}
      {selected && (
        <Modal
          title="Delete edition?"
          description={`This permanently removes “${selected.name}” from your local artwork library.`}
          close={() => remove(undefined)}
        >
          <div className="cluster">
            <Button onClick={() => remove(undefined)}>Cancel</Button>
            <Button
              primary
              onClick={async () => {
                if (await apply({ op: 'remove', id: selected.id })) remove(undefined);
              }}
            >
              Delete edition
            </Button>
          </div>
        </Modal>
      )}
    </Modal>
  );
}
