// SPDX-License-Identifier: AGPL-3.0-only
import { useState, useRef } from 'react';
import { Download, Plus, Trash2, Undo2, ArrowRight } from 'lucide-react';
import { Modal, Pick, Button, IconButton, Toggle } from '../ui/primitives.tsx';
import { message } from '../ui/assets.tsx';
import {
  licenses,
  readManifest,
  surfaces,
  type Manifest,
  type Surface,
} from '../shader-engine/manifest.ts';
import { SourceError, validateBody } from '../shader-engine/manifest.ts';
import type { Compilation } from './Canvas.tsx';
export const labels: Record<Surface, string> = {
  player: 'Player',
  lyrics: 'Lyrics',
  navigation: 'Navigation',
};
export function Editor({
  code,
  change,
  original,
  result,
  openSave,
}: {
  code: string;
  change: (code: string) => void;
  original: Manifest;
  result?: Compilation;
  openSave: () => void;
}) {
  const ref = useRef<HTMLTextAreaElement>(null);
  let detail: string | undefined,
    line = 0,
    summary = '';
  try {
    const { cost, tokens } = validateBody(code);
    summary = `${tokens} tokens · ${cost} / 110 units`;
    if (result?.code === code && result.error) {
      detail = result.error;
      line = Number(/^Line (\d+)/.exec(detail)?.[1]);
    }
  } catch (e) {
    if (e instanceof SourceError) line = e.line;
    detail = message(e, 'Check your expression.');
  }
  const ready = result?.code === code && !detail;
  function jump() {
    const el = ref.current;
    if (!el || !line) return;
    const start =
      code
        .split('\n')
        .slice(0, line - 1)
        .join('\n').length + (line > 1 ? 1 : 0);
    el.focus();
    el.setSelectionRange(start, start + (code.split('\n')[line - 1]?.length ?? 0));
    el.scrollTop = Math.max(0, (line - 3) * 20);
  }
  return (
    <div className="stack code-pane">
      <div className="spread">
        <strong>WGSL fragment</strong>
        <IconButton
          icon={Undo2}
          disabled={original.source === code}
          label="Reset code"
          onClick={() => change(original.source)}
        />
      </div>
      <textarea
        dir="ltr"
        spellCheck={false}
        aria-label="WGSL source"
        aria-invalid={Boolean(detail)}
        aria-describedby="code-feedback"
        ref={ref}
        value={code}
        onChange={(e) => change(e.target.value)}
        maxLength={4608}
        autoCapitalize="none"
        autoCorrect="off"
      />
      <div id="code-feedback" role="status" className={detail ? 'studio-error' : 'muted'}>
        {detail ?? (ready ? `Compiled · ${summary}` : 'Compiling…')}
        {detail && line > 0 && <IconButton icon={ArrowRight} label="Locate error" onClick={jump} />}
      </div>
      <Button icon={Download} primary disabled={!ready} onClick={openSave}>
        Save a copy
      </Button>
      <details>
        <summary>Writing a visual</summary>
        <p>
          Write one typed let per line and return a vec3f color. Keep numbers decimal. Use the x, y, z
          and w fields of params for sliders.
        </p>
        <code dir="ltr">return mix(shade, accent, uv.x);</code>
        <p>
          Use uv, time, delta, aspect, playing, position, duration, progress, pointer, tilt, pi, accent,
          shade, ink, level, bass, mid, treble, beat, lyric, syllable and gap.
        </p>
        <p>
          Read the cover with sampleArt(uv), a frequency with band(0.0) or noise with grain(uv). Loops
          and resource declarations are disabled.
        </p>
      </details>
    </div>
  );
}
export function NewProgram({
  source,
  values,
  close,
  save,
}: {
  source: Manifest;
  values: number[];
  close: () => void;
  save: (m: Manifest) => void;
}) {
  const [item, put] = useState<Manifest>(() => ({
    ...source,
    author: 'Local author',
    credits: [
      ...(source.credits ?? []),
      { name: source.name, id: source.id, author: source.author, license: source.license },
    ],
    name: `${source.name} study`.slice(0, 64),
    id: `${source.id.slice(0, 36)}-${crypto.randomUUID().slice(0, 6)}`,
    version: '1.0.0',
    controls: source.controls.map((p, i) => ({ ...p, value: values[i] ?? p.value })),
  }));
  const [err, set] = useState('');
  const patch = (part: Partial<Manifest>) => put((old) => ({ ...old, ...part }));
  function submit() {
    try {
      save(readManifest(item));
    } catch (e) {
      set(message(e, 'Check the identifier, author and slider ranges.'));
    }
  }
  return (
    <Modal
      title="Save a copy"
      close={close}
      description={`Based on ${source.name} by ${source.author} · ${source.license}. Keep the original credit and license for derivatives.`}
    >
      <div className="stack effect-form">
        <div className="effect-fields">
          {(['name', 'id', 'version', 'author'] as const).map((key) => (
            <label key={key}>
              {key === 'id' ? 'Identifier' : key.slice(0, 1).toUpperCase() + key.slice(1)}
              <input
                value={item[key]}
                dir={key === 'id' ? 'ltr' : 'auto'}
                maxLength={key === 'id' ? 48 : 64}
                onChange={(e) => patch({ [key]: e.target.value })}
              />
            </label>
          ))}
        </div>
        <div className="spread">
          License
          <Pick
            label="Effect license"
            choices={licenses.map((l) => [l, l] as const)}
            value={item.license}
            disabled={source.license === 'AGPL-3.0-only'}
            change={(license) => patch({ license })}
          />
        </div>
        <div className="cluster">
          {surfaces.map((s) => (
            <Button
              key={s}
              aria-pressed={item.surfaces.includes(s)}
              primary={item.surfaces.includes(s)}
              onClick={() =>
                patch({
                  surfaces: item.surfaces.includes(s)
                    ? item.surfaces.filter((x) => x !== s)
                    : [...item.surfaces, s],
                })
              }
            >
              {labels[s]}
            </Button>
          ))}
        </div>
        {item.controls.map((p, i) => (
          <div key={`control-${String(i)}`} className="effect-control">
            <div className="spread">
              <strong>params.{'xyzw'[i]}</strong>
              {i === item.controls.length - 1 && (
                <IconButton
                  label="Remove last control"
                  icon={Trash2}
                  onClick={() => patch({ controls: item.controls.slice(0, -1) })}
                />
              )}
            </div>
            <div className="effect-fields">
              {(['label', 'min', 'max', 'value'] as const).map((field) => (
                <label key={field}>
                  {field === 'value' ? 'Default' : field[0]?.toUpperCase() + field.slice(1)}
                  <input
                    aria-label={`${field} ${i + 1}`}
                    type={field === 'label' ? 'text' : 'number'}
                    step="any"
                    value={field === 'label' ? p.label : Number.isNaN(p[field]) ? '' : p[field]}
                    onChange={(e) => {
                      const v = field === 'label' ? e.target.value : e.target.valueAsNumber;
                      patch({
                        controls: item.controls.map((c, n) => (i === n ? { ...c, [field]: v } : c)),
                      });
                    }}
                  />
                </label>
              ))}
            </div>
          </div>
        ))}
        {item.controls.length < 4 && (
          <Button
            icon={Plus}
            onClick={() =>
              patch({ controls: [...item.controls, { label: 'Amount', min: 0, max: 1, value: 0.5 }] })
            }
          >
            Add a control
          </Button>
        )}
        <div className="spread">
          I have permission to use this code.
          <Rights onSubmit={submit} />
        </div>
        {err && (
          <p role="alert" className="studio-error">
            {err}
          </p>
        )}
      </div>
    </Modal>
  );
}
function Rights({ onSubmit }: { onSubmit: () => void }) {
  const [ready, set] = useState(false);
  return (
    <span className="cluster">
      <Toggle label="Permission to use this code" checked={ready} change={set} />
      <Button primary onClick={onSubmit} disabled={!ready}>
        Save
      </Button>
    </span>
  );
}
