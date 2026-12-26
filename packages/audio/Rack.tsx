// SPDX-License-Identifier: AGPL-3.0-only
import { useState, useSyncExternalStore } from 'react';
import {
  ArrowUp,
  ArrowDown,
  Activity,
  Waves,
  SlidersVertical,
  Combine,
  AudioLines,
  Orbit,
  Plus,
  Trash2,
  Upload,
  Shield,
  Volume2,
  Cpu,
  Layers,
  Speaker,
} from 'lucide-react';
import { useAudio } from './provider.tsx';
import { Button, IconButton, Pick, FileButton } from '../ui/primitives.tsx';
import { Bank, Dial, Fold, db } from './controls.tsx';
import { rooms, templates, move, type Sound, type Step } from './model.ts';
export function Dynamics() {
  const { audio, set } = useAudio();
  const { compressor: c, multiband: m } = audio;
  const comp = (v: Partial<Sound['compressor']>) => set({ compressor: { ...c, ...v } });
  const multi = (v: Partial<Sound['multiband']>) => set({ multiband: { ...m, ...v } });
  function band(k: 'thresholds' | 'ratios' | 'trim', i: number, value: number) {
    const next: [number, number, number] = [...m[k]];
    next[i] = value;
    multi({ [k]: next });
  }
  return (
    <div className="rack-stack">
      <Bank title="Compressor" icon={Waves} checked={c.enabled} enable={(enabled) => comp({ enabled })}>
        <div className="rack-grid">
          <Dial
            label="Threshold"
            min={-60}
            max={0}
            step={0.5}
            unit="dB"
            value={c.threshold}
            change={(threshold) => comp({ threshold })}
          />
          <Dial
            label="Ratio"
            min={1}
            max={30}
            step={0.1}
            unit="∶1"
            value={c.ratio}
            change={(ratio) => comp({ ratio })}
          />
          <Dial
            label="Attack"
            min={0.1}
            max={200}
            step={0.1}
            unit=" ms"
            value={c.attack}
            change={(attack) => comp({ attack })}
          />
          <Dial
            label="Release"
            min={10}
            max={2000}
            step={1}
            unit=" ms"
            value={c.release}
            change={(release) => comp({ release })}
          />
          <Dial
            label="Knee"
            min={0}
            max={24}
            step={0.5}
            unit=" dB"
            value={c.knee}
            change={(knee) => comp({ knee })}
          />
          <Dial
            label="Makeup"
            min={-12}
            max={12}
            step={0.1}
            unit="dB"
            value={c.makeup}
            change={(makeup) => comp({ makeup })}
          />
        </div>
      </Bank>
      <Bank
        title="Multiband compander"
        icon={SlidersVertical}
        checked={m.enabled}
        enable={(enabled) => multi({ enabled })}
      >
        <div className="rack-grid">
          <Dial
            label="Low split"
            min={50}
            max={500}
            step={1}
            unit=" Hz"
            value={m.low}
            change={(low) => multi({ low })}
          />
          <Dial
            label="High split"
            min={700}
            max={8000}
            step={1}
            unit=" Hz"
            value={m.high}
            change={(high) => multi({ high })}
          />
          <Dial
            label="Expansion"
            min={1}
            max={3}
            step={0.01}
            unit="∶1"
            value={m.expansion}
            change={(expansion) => multi({ expansion })}
          />
        </div>
        {(['Low', 'Mid', 'High'] as const).map((tag, i) => (
          <div className="rack-grid band-bank" key={tag}>
            <Dial
              label={`${tag} threshold`}
              min={-60}
              max={0}
              step={0.5}
              unit="dB"
              value={m.thresholds[i] ?? 0}
              change={(n) => band('thresholds', i, n)}
            />
            <Dial
              label={`${tag} ratio`}
              min={1}
              max={12}
              step={0.1}
              unit="∶1"
              value={m.ratios[i] ?? 1}
              change={(n) => band('ratios', i, n)}
            />
            <Dial
              label={`${tag} trim`}
              min={-12}
              max={12}
              step={0.1}
              unit="dB"
              value={m.trim[i] ?? 0}
              change={(n) => band('trim', i, n)}
            />
          </div>
        ))}
      </Bank>
      <Bank title="Tone" icon={AudioLines}>
        <div className="rack-grid">
          <Dial label="Tube drive" value={audio.drive} change={(drive) => set({ drive })} />
          <Dial
            label="Pitch"
            min={-12}
            max={12}
            step={0.1}
            unit=" st"
            value={audio.pitch}
            change={(pitch) => set({ pitch })}
          />
        </div>
        <small className="muted">
          Pitch is in semitones. Shifting adds processing delay and keeps the playback speed unchanged.
        </small>
      </Bank>
    </div>
  );
}
export function Space() {
  const { audio, set, load, filter, canDesign } = useAudio();
  return (
    <div className="rack-stack">
      <Bank title="Stereo field" icon={Orbit}>
        <div className="rack-grid">
          <Dial label="Width" max={2} value={audio.width} change={(width) => set({ width })} />
          <Dial label="Crossfeed" value={audio.crossfeed} change={(crossfeed) => set({ crossfeed })} />
          <Dial label="Spatial blend" value={audio.space} change={(space) => set({ space })} />
          <Dial
            label="Azimuth"
            min={-90}
            max={90}
            step={1}
            unit="°"
            value={audio.azimuth}
            change={(azimuth) => set({ azimuth })}
          />
        </div>
      </Bank>
      <Bank title="Room" icon={Speaker}>
        <div className="rack-room">
          {rooms.map((room) => (
            <button
              type="button"
              key={room}
              aria-pressed={room === audio.room}
              onClick={() => set({ room })}
            >
              {room}
            </button>
          ))}
        </div>
        <Dial label="Reverb" value={audio.reverb} change={(reverb) => set({ reverb })} />
      </Bank>
      <Bank title="Convolution" icon={Waves}>
        <div className="spread">
          <div className="cluster">
            <FileButton
              icon={Upload}
              accept=".wav,audio/wav"
              disabled={!canDesign}
              files={(files) => void load(files[0])}
            >
              Choose impulse
            </FileButton>
            <span className="muted">{filter || 'No impulse selected'}</span>
          </div>
          {filter && <IconButton icon={Trash2} label="Clear impulse" onClick={() => void load()} />}
        </div>
        <Dial
          label="Impulse blend"
          value={audio.convolution}
          change={(convolution) => set({ convolution })}
          disabled={!filter && !audio.convolution}
        />
        <small className="muted">
          Use your own mono or stereo WAV filter, up to 2 MiB and 4 seconds. It stays in memory for this
          session. A saved preset includes only the blend.
        </small>
      </Bank>
    </div>
  );
}
const stepNames = { tilt: 'Tilt EQ', matrix: 'Mid / side', echo: 'Echo', drive: 'Drive', trim: 'Trim' };
function Parameters({ step: s, index, set }: { step: Step; index: number; set: (v: Step) => void }) {
  const tag = `Step ${index + 1} `;
  switch (s.op) {
    case 'trim':
      return (
        <Dial
          label="Trim"
          name={`${tag}trim`}
          min={-18}
          max={6}
          step={0.1}
          unit="dB"
          value={s.db}
          change={(db) => set({ ...s, db })}
        />
      );
    case 'tilt':
      return (
        <>
          <Dial
            label="Pivot"
            name={`${tag}pivot`}
            min={40}
            max={8000}
            step={1}
            unit=" Hz"
            value={s.hz}
            change={(hz) => set({ ...s, hz })}
          />
          <Dial
            label="Tilt"
            name={`${tag}tilt`}
            min={-9}
            max={9}
            step={0.1}
            unit="dB"
            value={s.db}
            change={(db) => set({ ...s, db })}
          />
        </>
      );
    case 'matrix':
      return (
        <>
          <Dial
            name={`${tag}mid`}
            label="Mid"
            min={-1.5}
            max={1.5}
            step={0.01}
            unit="×"
            value={s.mid}
            change={(mid) => set({ ...s, mid })}
          />
          <Dial
            name={`${tag}side`}
            label="Side"
            min={-1.5}
            max={1.5}
            step={0.01}
            unit="×"
            value={s.side}
            change={(side) => set({ ...s, side })}
          />
        </>
      );
    case 'drive':
      return (
        <Dial
          label="Amount"
          name={`${tag}drive`}
          value={s.amount}
          change={(amount) => set({ ...s, amount })}
        />
      );
    case 'echo':
      return (
        <>
          <Dial
            label="Delay"
            name={`${tag}delay`}
            min={0.5}
            max={400}
            step={0.5}
            unit=" ms"
            value={s.ms}
            change={(ms) => set({ ...s, ms })}
          />
          <Dial label="Wet" name={`${tag}wet`} value={s.mix} change={(mix) => set({ ...s, mix })} />
          <Dial
            label="Feedback"
            name={`${tag}feedback`}
            min={-0.75}
            max={0.75}
            value={s.feedback}
            change={(feedback) => set({ ...s, feedback })}
          />
        </>
      );
  }
}
export function Chain() {
  const {
    audio: { patch },
    set,
  } = useAudio();
  const [op, select] = useState<Step['op']>('tilt');
  function add() {
    const value = templates.find((v) => v.op === op);
    if (value) set({ patch: [...patch, value] });
  }
  return (
    <div className="rack-stack">
      <Bank title="Effect chain" icon={Combine}>
        <div className="spread">
          <div className="cluster">
            <Pick
              label="New effect"
              value={op}
              choices={templates.map((v) => [v.op, stepNames[v.op]] as const)}
              change={select}
            />
            <Button primary icon={Plus} onClick={add} disabled={patch.length >= 12}>
              Add effect
            </Button>
          </div>
          <span className="muted">{patch.length} / 12</span>
        </div>
        <p className="muted">
          Each step takes the previous output. This chain runs after compression and before the tube
          stage.
        </p>
      </Bank>
      {patch.map((s, i) => (
        <div
          className="rack-bank"
          // biome-ignore lint/suspicious/noArrayIndexKey: operations can repeat and have no identity beyond their slot
          key={i}
        >
          <div className="spread">
            <h3>
              {i + 1} · {stepNames[s.op]}
            </h3>
            <div className="cluster">
              <IconButton
                label={`Move step ${i + 1} up`}
                icon={ArrowUp}
                disabled={i === 0}
                onClick={() => set({ patch: move(patch, i, i - 1) })}
              />
              <IconButton
                label={`Move step ${i + 1} down`}
                icon={ArrowDown}
                disabled={i === patch.length - 1}
                onClick={() => set({ patch: move(patch, i, i + 1) })}
              />
              <IconButton
                label={`Remove step ${i + 1}`}
                icon={Trash2}
                onClick={() => set({ patch: patch.filter((_, n) => n !== i) })}
              />
            </div>
          </div>
          <div className="rack-grid">
            <Parameters
              step={s}
              index={i}
              set={(next) => set({ patch: patch.map((v, n) => (n === i ? next : v)) })}
            />
          </div>
        </div>
      ))}
    </div>
  );
}
function power(n?: number) {
  return n === undefined ? '—' : n === 0 ? '−∞ dBFS' : `${(20 * Math.log10(n)).toFixed(1)} dBFS`;
}
function Level({ value, label }: { value?: number; label: string }) {
  const v = value ? Math.min(1, Math.max(0, 1 + Math.log10(value) / 3)) : 0;
  return (
    <div className="rack-level">
      <div className="spread">
        <span>{label}</span>
        <span>{power(value)}</span>
      </div>
      <div className="rack-meter">
        <i style={{ transform: `scaleX(${v})` }} />
      </div>
    </div>
  );
}
export function Levels() {
  const { monitor, state, device } = useAudio();
  const m = useSyncExternalStore(monitor.subscribe, monitor.snapshot);
  const frames = (n?: number) => (n === undefined ? '—' : `${((1000 * n) / m.rate).toFixed(2)} ms`);
  const stats = [
    ['Sample rate', state === 'active' ? `${m.rate / 1000} kHz` : '—'],
    [device ? 'Meter window' : 'Render block', m.frames === undefined ? '—' : `${m.frames} frames`],
    device ? ['Blocks processed', m.blocks ?? '—'] : ['Worklet buffer', frames(m.delay)],
    ['Algorithmic delay', frames(m.latency)],
    device
      ? ['Skipped readings', m.skipped ?? '—']
      : [
          'Device estimate',
          m.deviceDelay === undefined ? '—' : `${(m.deviceDelay * 1000).toFixed(2)} ms`,
        ],
    device ? ['Discontinuities', m.gaps ?? '—'] : ['Missed blocks', m.missed ?? '—'],
    ['Invalid frames', m.invalid ?? '—'],
    ['RMS', power(m.rms)],
    ['Compression', m.compression === undefined ? '—' : db(m.compression)],
    ['Limiting', m.limiting === undefined ? '—' : db(m.limiting)],
  ] as const;
  return (
    <div className="rack-levels">
      <div className="rack-bank">
        <h2 className="row">
          <Activity size={18} />
          Signal
        </h2>
        <Level label="Input" value={m.input} />
        <Level label="Output" value={m.output} />
        {m.missed !== undefined && m.missed > 0 && (
          <small className="alert">{m.missed} missed blocks. Reduce the processing load.</small>
        )}
      </div>
      <Fold title="Audio diagnostics" icon={Cpu}>
        <dl>
          {stats.map(([name, value]) => (
            <div key={name}>
              <dt>{name}</dt>
              <dd>{value}</dd>
            </div>
          ))}
        </dl>
        <small>
          {device
            ? 'Only the latest signal measurement is shown. Delay excludes input and output buffers.'
            : 'Measurements appear during local playback. Device timing is a browser estimate. Delays exclude source decoding.'}
        </small>
      </Fold>
    </div>
  );
}
export function Master() {
  const { audio, set } = useAudio();
  return (
    <div className="rack-stack">
      <Bank title="Output" icon={Volume2}>
        <Dial
          label="Preamp"
          min={-36}
          max={12}
          step={0.1}
          unit="dB"
          value={audio.preGain}
          change={(preGain) => set({ preGain })}
        />
        <Dial
          label="Post-gain"
          min={-36}
          max={12}
          step={0.1}
          unit="dB"
          value={audio.gain}
          change={(gain) => set({ gain })}
        />
        <Dial
          label="Bass"
          min={-9}
          max={12}
          step={0.1}
          unit="dB"
          value={audio.bass}
          change={(bass) => set({ bass })}
        />
        <Dial
          label="Balance"
          min={-1}
          max={1}
          value={audio.balance}
          change={(balance) => set({ balance })}
          format={(n) => (n === 0 ? 'Center' : `${Math.round(Math.abs(n * 100))}% ${n > 0 ? 'R' : 'L'}`)}
        />
      </Bank>
      <Bank title="Limiter" icon={Shield} checked={audio.limiter} enable={(limiter) => set({ limiter })}>
        <Dial
          label="Ceiling"
          min={-18}
          max={0}
          step={0.1}
          unit=" dBFS"
          value={audio.ceiling}
          change={(ceiling) => set({ ceiling })}
        />
      </Bank>
      {!audio.limiter && <p className="alert">Limiter off. Boosted levels may clip.</p>}
      <Levels />
      <Fold title="Processing order" icon={Layers}>
        <p>
          Preamp → pitch → EQ and correction → dynamics → effect chain → tube → width → impulse → room →
          spatial → balance → post-gain → limiter.
        </p>
      </Fold>
    </div>
  );
}
