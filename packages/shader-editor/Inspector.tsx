// SPDX-License-Identifier: AGPL-3.0-only
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Activity, Fullscreen, Layers, Smartphone, Cpu, Waves, Monitor, AudioLines } from 'lucide-react';
import { Field, Toggle, Pick, Slider, IconButton, Section, Modal } from '../ui/primitives.tsx';
import base from '../ui/base.css?inline';
import studio from './studio.css?inline';
import { useRoom } from '../ui/context.tsx';
import { type Telemetry, EffectCanvas } from './Canvas.tsx';
import { useAudio } from '../audio/provider.tsx';
import { useVisuals } from './provider.tsx';
import { readings, type Visuals } from './settings.ts';
const names = {
  sample: 'Simulated spectrum',
  local: 'Local audio',
  none: 'No spectrum input',
  native: 'Native analysis',
};
export function status(data?: Telemetry) {
  if (!data) return 'Waiting for first frame';
  const driver = data.renderer === 'webgpu' ? 'WebGPU' : 'WebGL 2';
  return [
    driver,
    `${data.width} × ${data.height}`,
    data.interval ? `${(1000 / data.interval).toFixed(1)} fps` : undefined,
  ]
    .filter(Boolean)
    .join(' · ');
}
export function Inspector({ data }: { data?: Telemetry }) {
  if (!data) return <p className="muted">No readings yet.</p>;
  const bars = data.values.slice(32, 64);
  return (
    <div className="stack inspector">
      <div className="row">
        <AudioLines size={17} />
        <strong>{names[data.source]}</strong>
      </div>
      <div className="bins" aria-label="Frequency bands from low to high" role="img">
        {Array.from(bars, (v, i) => (
          <i
            key={`band-${String(i)}`}
            style={{ transform: `scaleY(${Math.max(0.025, Math.min(1, v))})` }}
            title={`Band ${i + 1} · ${v.toFixed(3)}`}
          />
        ))}
      </div>
      <dl>
        <div>
          <dt>Backend</dt>
          <dd>{data.renderer === 'webgpu' ? 'WebGPU' : 'WebGL 2'}</dd>
        </div>
        <div>
          <dt>Render size</dt>
          <dd>
            {data.width} × {data.height}
          </dd>
        </div>
        <div>
          <dt>Target scale</dt>
          <dd>{Math.round(data.scale * 100)}%</dd>
        </div>
        <div>
          <dt>Frame interval</dt>
          <dd>{data.interval ? `${data.interval.toFixed(2)} ms` : '—'}</dd>
        </div>
        <div>
          <dt>GPU pass</dt>
          <dd>{data.gpu ? `${data.gpu.toFixed(3)} ms` : 'Unavailable'}</dd>
        </div>
      </dl>
      <h3>Live uniforms</h3>
      <dl>
        {readings(data.values).map(([field, value]) => (
          <div key={field}>
            <dt>{field}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
      <details>
        <summary>All frequency bands</summary>
        <dl>
          {Array.from(bars, (v, i) => (
            <div key={`bin-${String(i)}`}>
              <dt>Band {i + 1}</dt>
              <dd>{v.toFixed(3)}</dd>
            </div>
          ))}
        </dl>
      </details>
    </div>
  );
}
export function PreviewWindow({
  win,
  source,
  values,
  close,
}: {
  win: Window;
  source: string;
  values: number[];
  close: () => void;
}) {
  const [stats, report] = useState<Telemetry>();
  const [error, warn] = useState<string>();
  const observer = useRef(report);
  const dismiss = useRef(close);
  dismiss.current = close;
  useEffect(() => {
    if (win.closed) return;
    win.document.title = 'Aurisail · Live preview';
    win.document.body.style.margin = '0';
    const reset = () => dismiss.current();
    win.addEventListener('pagehide', reset);
    return () => {
      win.removeEventListener('pagehide', reset);
      if (!win.closed) win.close();
    };
  }, [win]);
  if (win.closed) return null;
  return createPortal(
    <div className="aurisail remote-preview">
      <style>{base + studio}</style>
      <div className="viewport-preview">
        <EffectCanvas
          surface="preview"
          values={values}
          source={source}
          observe={observer}
          compiled={(r) => warn(r.error)}
        />
        <div className="preview-tools">
          <span>{error || status(stats)}</span>
          <IconButton
            label="Full screen"
            icon={Fullscreen}
            onClick={() => void win.document.documentElement.requestFullscreen?.().catch(() => {})}
          />
        </div>
      </div>
      <Inspector data={stats} />
    </div>,
    win.document.body,
  );
}
export function Inputs() {
  const { local, player } = useRoom();
  const { desktop, device } = useAudio();
  const { sensor, sense, analysis, analyse } = useVisuals();
  const sample = player.source === 'preview';
  return (
    <>
      {device && desktop && (
        <Field
          label="Application audio"
          icon={Waves}
          hint={
            device.analysis
              ? 'Frequency levels stay on this computer.'
              : 'Restart the route in Sound desk to enable analysis.'
          }
        >
          {device.analysis && (
            <Toggle
              label="Application analysis"
              checked
              disabled={device.state !== 'active'}
              change={() => void desktop.change('revokeAnalysis')}
            />
          )}
        </Field>
      )}
      {local && !device && (
        <Field
          icon={Waves}
          label="Analyze local files"
          hint="Use frequency levels for effects until this session ends. Nothing is recorded."
        >
          <Toggle label="Analyze local files" checked={analysis} change={analyse} />
        </Field>
      )}
      {sample && (
        <Field
          icon={Waves}
          label="Simulated spectrum"
          hint="Silent demo. The bands move with the sample clock."
        />
      )}
      {!sample && 'DeviceOrientationEvent' in window && (
        <Field
          icon={Smartphone}
          label="Device tilt"
          hint="Use available orientation readings while this window is open."
        >
          <Toggle label="Device tilt" checked={sensor} change={sense} />
        </Field>
      )}
      {!sample && !local && !device && (
        <Field
          label="Playback clock"
          icon={Activity}
          hint="Host audio is unavailable here. Effects can use timing and local artwork."
        />
      )}
    </>
  );
}
export function RenderOptions({ close }: { close: () => void }) {
  const { settings: s, edit } = useVisuals();
  return (
    <Modal title="Rendering" close={close}>
      <Section title="Quality" icon={Cpu}>
        <Field icon={Monitor} label="Renderer">
          <Pick
            label="Renderer"
            choices={[
              ['auto', 'Automatic'],
              ['webgpu', 'WebGPU'],
              ['webgl2', 'WebGL 2'],
            ]}
            value={s.backend}
            change={(backend) => edit({ backend })}
          />
        </Field>
        <Field label="Frame limit">
          <Pick
            label="Frame limit"
            choices={['15', '24', '30', '45', '60']}
            value={String(s.fps)}
            change={(v) => edit({ fps: Number(v) as Visuals['fps'] })}
          />
        </Field>
        <Field label="Target resolution" hint={`${Math.round(s.scale * 100)}%`}>
          <Slider
            label="Target resolution"
            min={0.25}
            step={0.05}
            value={s.scale}
            change={(scale) => edit({ scale })}
          />
        </Field>
        <Field label="Adaptive resolution" hint="Reduce work when frames fall behind.">
          <Toggle
            checked={s.adaptive}
            change={(adaptive) => edit({ adaptive })}
            label="Adaptive resolution"
          />
        </Field>
      </Section>
      <Section title="Inputs" icon={Layers}>
        <Inputs />
      </Section>
      <p className="studio-note">
        Effects pause off screen. Reduced motion keeps a single frame. Drivers can limit GPU timing
        precision.
      </p>
    </Modal>
  );
}
