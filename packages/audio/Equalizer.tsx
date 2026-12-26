// SPDX-License-Identifier: AGPL-3.0-only
import { useId, useState, type PointerEvent } from 'react';
import { Eraser, Plus, RotateCcw, Trash2, Upload, Headphones, AudioLines } from 'lucide-react';
import { Button, IconButton, FileButton, Modal, Pick } from '../ui/primitives.tsx';
import { useRoom } from '../ui/context.tsx';
import { boundedText, message, type Styles } from '../ui/assets.tsx';
import { centers, type Band, type Sound } from './model.ts';
import { importCorrection } from './import.ts';
import { db, Dial, hz } from './controls.tsx';
import { useAudio } from './provider.tsx';

const names = {
  peak: 'Peak',
  lowShelf: 'Low shelf',
  highShelf: 'High shelf',
  lowPass: 'Low pass',
  highPass: 'High pass',
  notch: 'Notch',
} as const;
const level = (band: Band) => band.curve === 'peak' || band.curve.endsWith('Shelf');
const clamp = (v: number, min = 0, max = 1) => Math.max(min, Math.min(max, v));
const frequency = (v: number, end: number) => 20 * (end / 20) ** v;
const xFor = (v: number, end: number) => clamp(Math.log(v / 20) / Math.log(end / 20));
const yFor = (v: number) => clamp(0.5 - v / 36);
function Curve({
  bands,
  current,
  choose,
  modify,
}: {
  bands: Band[];
  current: number;
  choose: (n: number) => void;
  modify: (i: number, v: Partial<Band>) => void;
}) {
  const { response, rate, error, canDesign } = useAudio();
  const fill = useId().replace(/:/g, '');
  const end = Math.min(20000, rate * 0.49);
  const [point, see] = useState<number>();
  const [drag, grab] = useState<number>();
  const inspect = (e: PointerEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const v = clamp((e.clientX - rect.left) / rect.width);
    see(v);
    const item = drag === undefined ? undefined : bands[drag];
    if (e.buttons && item && drag !== undefined)
      modify(drag, {
        hz: Math.round(frequency(v, end)),
        db: level(item) ? Math.round((0.5 - clamp((e.clientY - rect.top) / rect.height)) * 72) / 2 : 0,
      });
  };
  const path = response
    ? Array.from(
        response,
        (v, i) =>
          `${(i ? 'L' : 'M') + ((1000 * i) / (response.length - 1)).toFixed(2)} ${(yFor(v) * 250).toFixed(2)}`,
      ).join(' ')
    : '';
  const index = point === undefined || !response ? undefined : Math.round(point * (response.length - 1));
  const selected = index === undefined ? undefined : response?.[index];
  return (
    <div className="eq-chart" dir="ltr">
      <div className="spread">
        <h2 className="row">
          <AudioLines size={18} />
          EQ response
        </h2>
        <span className="plot-value">
          {selected !== undefined && point !== undefined
            ? `${Math.round(frequency(point, end))} Hz · ${db(selected)}`
            : error && response
              ? 'Last valid curve'
              : response
                ? `Design · ${rate / 1000} kHz`
                : 'No curve'}
        </span>
      </div>
      <div
        className="eq-grid"
        onPointerMove={inspect}
        onPointerLeave={() => see(undefined)}
        onLostPointerCapture={() => grab(undefined)}
      >
        {[12, 6, 0, -6, -12].map((v) => (
          <i key={v} className={`eq-horizontal ${v ? '' : 'zero'}`} style={{ top: `${yFor(v) * 100}%` }}>
            <span>{v > 0 ? `+${v}` : v}</span>
          </i>
        ))}
        {[20, 50, 100, 200, 500, 1000, 2000, 5000, 10000, 20000]
          .filter((f) => f <= end)
          .map((v, i) => (
            <i
              key={v}
              className={`eq-vertical ${i % 2 ? 'minor' : 'major'}`}
              style={{ left: `${xFor(v, end) * 100}%` }}
            >
              <span>{hz(v)}</span>
            </i>
          ))}
        {path ? (
          <svg
            className="eq-path"
            viewBox="0 0 1000 250"
            preserveAspectRatio="none"
            aria-label="Calculated frequency response from 20 Hz, clipped to 18 dB above or below zero"
            role="img"
          >
            <defs>
              <linearGradient id={fill} x1="0" x2="0" y1="0" y2="1">
                <stop offset="0%" stopColor="currentColor" stopOpacity=".4" />
                <stop offset="100%" stopColor="currentColor" stopOpacity="0" />
              </linearGradient>
            </defs>
            <path fill={`url(#${fill})`} d={`${path} L1000 250 H0Z`} />
            <path
              fill="none"
              vectorEffect="non-scaling-stroke"
              stroke="currentColor"
              strokeWidth="2.6"
              d={path}
            />
          </svg>
        ) : (
          <span className="eq-message">
            {!canDesign
              ? 'Open the web or desktop player to calculate the curve.'
              : error
                ? 'Check the filter settings.'
                : 'Calculating…'}
          </span>
        )}
        {point !== undefined && response && (
          <i className="eq-read" style={{ left: `${point * 100}%` }} />
        )}
        {bands.map((b, i) => (
          <button
            type="button"
            // biome-ignore lint/suspicious/noArrayIndexKey: band edits retain the selected handle
            key={i}
            style={{ left: `${xFor(b.hz, end) * 100}%`, top: `${yFor(level(b) ? b.db : 0) * 100}%` }}
            aria-label={`Edit band ${i + 1} · ${b.hz} Hz`}
            title="Drag to tune, or use the controls below"
            className="eq-handle"
            aria-pressed={i === current}
            onClick={() => choose(i)}
            onPointerDown={(e) => {
              if (e.isPrimary) {
                choose(i);
                grab(i);
                e.currentTarget.setPointerCapture(e.pointerId);
              }
            }}
            onKeyDown={(e) => {
              if (['ArrowRight', 'ArrowLeft', 'ArrowUp', 'ArrowDown'].includes(e.key)) {
                e.preventDefault();
                e.stopPropagation();
                choose(i);
                if (e.key === 'ArrowRight' || e.key === 'ArrowLeft')
                  modify(i, {
                    hz: Math.round(clamp(b.hz * (e.key === 'ArrowRight' ? 1.06 : 1 / 1.06), 10, end)),
                  });
                else if (level(b))
                  modify(i, { db: clamp(b.db + (e.key === 'ArrowUp' ? 0.5 : -0.5), -30, 18) });
              }
            }}
          >
            {i + 1}
          </button>
        ))}
      </div>
    </div>
  );
}
function Correction() {
  const { audio, program, set } = useAudio();
  const { note } = useRoom();
  const [candidate, prepare] = useState<Sound>();
  const kind = audio.correction.kind;
  const label =
    audio.correction.kind === 'graphic'
      ? `${audio.correction.points.length} GraphicEQ points`
      : kind === 'ddc'
        ? 'DDC correction'
        : audio.bands.length
          ? `${audio.bands.length} parametric filters`
          : 'AutoEq, GraphicEQ or VDC';
  async function load(file?: File) {
    if (!file) return;
    try {
      prepare(importCorrection(await boundedText(file, 131072), audio));
    } catch (e) {
      note(message(e));
    }
  }
  return (
    <div className="correction">
      <div className="spread">
        <div className="row">
          <Headphones size={18} />
          <div>
            <h3>Headphone correction</h3>
            <span className="muted">{label}</span>
          </div>
        </div>
        <div className="cluster">
          {kind !== 'none' && (
            <IconButton
              label="Clear imported correction"
              icon={Eraser}
              onClick={() => set({ correction: { kind: 'none' } })}
            />
          )}
          <FileButton accept=".txt,.vdc,.ddc" files={(f) => void load(f[0])} icon={Upload}>
            Import EQ
          </FileButton>
        </div>
      </div>
      {candidate && (
        <Modal
          title="Use this correction?"
          close={() => prepare(undefined)}
          description="Use only corrections you have permission to use. This replaces preamp, parametric bands and correction. Active processing will stop."
        >
          <div className="stack">
            <strong>
              {candidate.correction.kind === 'graphic'
                ? `${candidate.correction.points.length} control points`
                : candidate.correction.kind === 'ddc'
                  ? `DDC · ${candidate.correction.hz44100.length} sections at 44.1 kHz, ${candidate.correction.hz48000.length} at 48 kHz`
                  : `${candidate.bands.length} filters · ${db(candidate.preGain)} preamp`}
            </strong>
            <div className="cluster">
              <Button onClick={() => prepare(undefined)}>Cancel</Button>
              <Button
                primary
                onClick={() => {
                  program(candidate);
                  prepare(undefined);
                }}
              >
                Use correction
              </Button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}
export function Equalizer() {
  const { audio, set, rate } = useAudio();
  const [index, select] = useState(0);
  const [mode, tab] = useState<'graphic' | 'parametric'>('graphic');
  const bands = audio.bands;
  const active = Math.max(0, Math.min(index, bands.length - 1));
  const current = bands[active];
  const choose = (i: number) => {
    select(i);
    tab('parametric');
  };
  const modify = (n: number, v: Partial<Band>) =>
    set({ bands: bands.map((b, i) => (i === n ? { ...b, ...v } : b)) });
  const add = () => {
    choose(bands.length);
    set({ bands: [...bands, { hz: 1000, db: 0, q: 1, curve: 'peak' }] });
  };
  return (
    <div className="eq-editor">
      <Curve bands={bands} current={active} choose={choose} modify={modify} />
      <div className="spread eq-switch">
        <div className="cluster">
          {(['graphic', 'parametric'] as const).map((v) => (
            <button type="button" key={v} aria-pressed={mode === v} onClick={() => tab(v)}>
              {v === 'graphic' ? '15 bands' : 'Parametric'}
            </button>
          ))}
        </div>
        {mode === 'graphic' ? (
          <IconButton
            label="Reset 15 bands"
            icon={RotateCcw}
            size={17}
            onClick={() => set({ equalizer: Array(15).fill(0) })}
          />
        ) : (
          <Button icon={Plus} disabled={bands.length >= 24} onClick={add}>
            Add band
          </Button>
        )}
      </div>
      {mode === 'graphic' ? (
        <div className="eq-faders" dir="ltr">
          {centers.map((v, n) => {
            const value = audio.equalizer[n] ?? 0;
            return (
              <label key={v} title={`${v} Hz · ${db(value)}`}>
                <span>{value > 0 ? `+${value}` : value}</span>
                <span className="fader" style={{ '--gain': `${((value + 15) / 30) * 100}%` } as Styles}>
                  <input
                    type="range"
                    min={-15}
                    max={15}
                    step={0.5}
                    value={value}
                    disabled={v >= 0.49 * rate}
                    aria-orientation="vertical"
                    aria-label={`${v} Hz`}
                    aria-valuetext={db(value)}
                    onChange={(e) =>
                      set({
                        equalizer: audio.equalizer.map((b, i) =>
                          i === n ? e.currentTarget.valueAsNumber : b,
                        ),
                      })
                    }
                  />
                </span>
                <span>{hz(v)}</span>
              </label>
            );
          })}
        </div>
      ) : current ? (
        <div className="peq">
          <div className="cluster">
            <Pick
              label="Selected band"
              value={String(active)}
              choices={bands.map((b, i) => [String(i), `Band ${i + 1} · ${hz(b.hz)} Hz`] as const)}
              change={(v) => select(Number(v))}
            />
            <Pick
              label="Filter type"
              value={current.curve}
              choices={Object.entries(names).map(([v, n]) => [v as Band['curve'], n] as const)}
              change={(curve) =>
                modify(active, { curve, db: level({ ...current, curve }) ? current.db : 0 })
              }
            />
            <IconButton
              icon={Trash2}
              label="Delete band"
              onClick={() => set({ bands: bands.filter((_, i) => i !== active) })}
            />
          </div>
          <div className="rack-grid">
            <Dial
              label="Frequency"
              min={10}
              max={Math.min(24000, Math.floor(rate * 0.499))}
              step={1}
              value={current.hz}
              unit=" Hz"
              change={(hz) => modify(active, { hz })}
            />
            {level(current) && (
              <Dial
                label="Band gain"
                min={-30}
                max={18}
                step={0.1}
                value={current.db}
                unit="dB"
                change={(db) => modify(active, { db })}
              />
            )}
            <Dial
              label="Quality factor"
              min={0.12}
              max={24}
              step={0.01}
              unit=""
              value={current.q}
              change={(q) => modify(active, { q })}
            />
          </div>
        </div>
      ) : (
        <p className="muted peq">
          Add a filter to shape the curve. Drag its handle or use the arrow keys.
        </p>
      )}
      <Correction />
    </div>
  );
}
