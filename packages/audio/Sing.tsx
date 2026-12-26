// SPDX-License-Identifier: AGPL-3.0-only
import { useEffect, useRef, useState } from 'react';
import {
  Mic2,
  AudioLines,
  Piano,
  Power,
  CircleGauge,
  ScanLine,
  ShieldCheck,
  Download,
  X,
  SlidersHorizontal,
} from 'lucide-react';
import manifest from '../../config/voice-models.json';
import { useAudio } from './provider.tsx';
import { Bank, Dial, Fold } from './controls.tsx';
import type { Sound } from './model.ts';
import { saveFile } from '../ui/assets.tsx';
import { Button } from '../ui/primitives.tsx';
import { useRoom } from '../ui/context.tsx';

type Voice = Sound['voice'];
type Entry = (typeof manifest.models)[number];
const modes = [
  ['off', 'Off', Power],
  ['mix', 'Mix', SlidersHorizontal],
  ['instrumental', 'Instrumental', Piano],
  ['vocals', 'Vocals only', Mic2],
] as const;
const format = (v: number) => (v === 0 ? 'Center' : `${Math.abs(v)}° ${v < 0 ? 'left' : 'right'}`);
const polar = (theta: number, r: number) => {
  const t = (theta * Math.PI) / 180;
  return { x: 165 + Math.sin(t) * r, y: 130 - Math.cos(t) * r };
};
// Position/level illustration. No connection to analysis or sample data.
function Position({ mode, level, azimuth }: Voice) {
  const gain = mode === 'mix' ? level : mode === 'vocals' ? 1 : 0;
  const point = polar(azimuth, 94);
  return (
    <div className="sing-field" aria-hidden="true">
      <svg aria-hidden="true" viewBox="0 0 330 155" fill="none">
        {[46, 70, 94, 118].map((r) => (
          <path
            key={r}
            d={`M${165 - r} 130 a ${r} ${r} 0 0 1 ${r * 2} 0`}
            stroke="currentColor"
            opacity={r === 94 ? 0.65 : 0.19}
            strokeDasharray={r === 94 ? '' : '3 4'}
          />
        ))}
        {Array.from({ length: 37 }, (_, i) => {
          const start = polar(i * 5 - 90, 118);
          const end = polar(i * 5 - 90, i % 3 === 0 ? 109 : 114);
          return (
            <line
              key={start.x}
              x1={start.x}
              y1={start.y}
              x2={end.x}
              y2={end.y}
              stroke="currentColor"
              opacity=".6"
            />
          );
        })}
        <path d="M37 130h256 M165 122V19" stroke="currentColor" strokeDasharray="3 4" opacity=".35" />
        <path
          d="M155 130v-4a10 10 0 0 1 20 0v4m-20 0h2v6h-3v-6Zm20 0h-2v6h3v-6Z"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinejoin="round"
        />
        <g fill="currentColor" fontSize="12" fontWeight="700" textAnchor="middle">
          <text x="23" y="134">
            L
          </text>
          <text x="307" y="134">
            R
          </text>
        </g>
        {gain > 0 && (
          <g className="sing-spot">
            <line x1="165" y1="110" x2={point.x} y2={point.y} stroke="currentColor" strokeWidth="1.5" />
            <circle cx={point.x} cy={point.y} r={8 + gain * 14} fill="currentColor" opacity=".16" />
            <circle cx={point.x} cy={point.y} r={6 + gain * 3} fill="currentColor" />
            <circle cx={point.x} cy={point.y} r={2.2} fill="var(--bg)" />
          </g>
        )}
      </svg>
    </div>
  );
}
function Transfer({ model }: { model: Entry }) {
  const [result, display] = useState('');
  const [progress, report] = useState<number>();
  const cancel = useRef<(() => void) | undefined>(undefined);
  useEffect(() => () => cancel.current?.(), []);
  const running = progress !== undefined;
  function launch(verify: boolean) {
    if (cancel.current) return;
    const failure = 'Could not verify the files. Check your connection or installation.';
    try {
      const worker = new Worker('/audio/verify.mjs', { type: 'module', name: 'Aurisail model check' });
      const retry = setTimeout(() => finish(failure), 45000);
      cancel.current = () => {
        clearTimeout(retry);
        worker.terminate();
        cancel.current = undefined;
      };
      function finish(text: string) {
        cancel.current?.();
        display(text);
        report(undefined);
      }
      report(0);
      display('Checking file integrity…');
      worker.onmessage = async ({ data }) => {
        if (!cancel.current) return;
        if (data.type === 'progress') report(data.percent);
        else if (data.type === 'running') display('Comparing 4,096 predictions…');
        else if (verify && data.type === 'verified')
          finish('Verified · All 4,096 predictions match the built-in table.');
        else if (
          !verify &&
          data.type === 'file' &&
          data.file instanceof ArrayBuffer &&
          data.file.byteLength === model.bytes
        ) {
          try {
            const saved = await saveFile(
              `aurisail-${model.id}-${model.version}.onnx`,
              new Blob([data.file], { type: 'application/octet-stream' }),
            );
            finish(
              saved
                ? 'Verified model sent to your selected destination.'
                : 'Model verified. Export canceled.',
            );
          } catch {
            finish('The file could not be saved here.');
          }
        } else finish(failure);
      };
      worker.onerror = worker.onmessageerror = () => finish(failure);
      worker.postMessage({ id: model.id, verify });
    } catch {
      cancel.current?.();
      display(failure);
      report(undefined);
    }
  }
  return (
    <div className="stack sing-check">
      <div className="cluster">
        {running ? (
          <Button
            icon={X}
            onClick={() => {
              cancel.current?.();
              report(undefined);
              display('Check canceled.');
            }}
          >
            Cancel
          </Button>
        ) : (
          <>
            <Button icon={ShieldCheck} onClick={() => launch(true)}>
              Verify model
            </Button>
            <Button icon={Download} onClick={() => launch(false)}>
              Download model
            </Button>
          </>
        )}
      </div>
      {running && <progress value={progress} max="100" aria-label="Model transfer" />}
      <span role="status">{result}</span>
    </div>
  );
}
export function Sing() {
  const { audio, set, rate, canDesign } = useAudio();
  const { player } = useRoom();
  const v = audio.voice;
  const edit = (changes: Partial<Voice>) => set({ voice: { ...v, ...changes } });
  const model = manifest.models.find((m) => m.id === v.model);
  const memory = (navigator as Navigator & { deviceMemory?: number }).deviceMemory;
  return (
    <div className="rack-stack">
      <Bank title="Sing" icon={Mic2}>
        <small>
          Estimates a centered voice in stereo audio. You may hear other instruments in the result. Use
          only material you can process.
        </small>
        <fieldset className="rack-room" aria-label="Vocal mode">
          {modes.map(([mode, label, Icon]) => (
            <button
              type="button"
              aria-pressed={v.mode === mode}
              onClick={() => edit({ mode })}
              key={mode}
            >
              <Icon aria-hidden size={16} />
              {label}
            </button>
          ))}
        </fieldset>
        <div className="sing-controls">
          <Position {...v} />
          <div className="rack-stack">
            <Dial
              label="Vocal level"
              max={1.5}
              value={v.mode === 'instrumental' ? 0 : v.mode === 'vocals' ? 1 : v.level}
              disabled={v.mode !== 'mix'}
              change={(level) => edit({ level })}
            />
            <Dial
              label="Voice position"
              min={-90}
              max={90}
              step={1}
              value={v.azimuth}
              disabled={v.mode === 'off' || v.mode === 'instrumental'}
              format={format}
              change={(azimuth) => edit({ azimuth })}
            />
          </div>
        </div>
      </Bank>
      <Bank title="Separation model" icon={AudioLines}>
        <div className="sing-models">
          {(['light', 'focus'] as const).map((id, i) => {
            const Icon = i ? ScanLine : CircleGauge;
            const frames = manifest.models.find((m) => m.id === id)?.fft;
            return (
              <button
                type="button"
                key={id}
                aria-pressed={v.model === id}
                onClick={() => edit({ model: id })}
              >
                <strong>
                  <Icon aria-hidden size={18} />
                  {i ? 'Focus' : 'Light'}
                </strong>
                <small>
                  {i ? 'Finer frequency detail' : 'Lower delay'}
                  {frames && ` · ${((frames * 1000) / rate).toFixed(1)} ms`}
                </small>
              </button>
            );
          })}
        </div>
        <small>
          Built in · Delay added when Sing is on. Switching models briefly resets the effects.
        </small>
        {memory && memory <= 2 && v.model === 'focus' ? (
          <small role="status">
            This device reports limited memory. Choose Light for lower processing cost.
          </small>
        ) : null}
      </Bank>
      {model && (
        <Fold title="Model files & verification" icon={ShieldCheck}>
          <dl>
            <div>
              <dt>Source</dt>
              <dd>{model.author}</dd>
            </div>
            <div>
              <dt>License</dt>
              <dd>{model.license}</dd>
            </div>
            <div>
              <dt>ONNX v{model.version}</dt>
              <dd>{model.bytes} bytes</dd>
            </div>
            <div>
              <dt>Window</dt>
              <dd>{model.fft} frames</dd>
            </div>
          </dl>
          <p className="sing-digest">SHA-256 · {model.sha256}</p>
          {canDesign && player.source !== 'preview' ? (
            <>
              <p>
                Optional verification uses a separate ONNX Runtime download (about 15 MB on the web).
                Audio stays out of the check.
              </p>
              <Transfer model={model} key={model.id} />
            </>
          ) : (
            <p>Open the companion outside the demo to download or verify a model.</p>
          )}
        </Fold>
      )}
    </div>
  );
}
