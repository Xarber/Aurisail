// SPDX-License-Identifier: AGPL-3.0-only
import { useEffect, useRef, useState } from 'react';
import {
  AppWindow,
  Check,
  Headphones,
  RefreshCw,
  ShieldCheck,
  Speaker,
  Trash2,
  Waves,
  Save,
} from 'lucide-react';
import { useRoom } from '../ui/context.tsx';
import { message } from '../ui/assets.tsx';
import { Field, Toggle, Pick, Button, Modal } from '../ui/primitives.tsx';
import { named } from './model.ts';
import { useAudio } from './provider.tsx';
import type { NativeDesk, Assignment, Choice, Inventory } from './native.ts';

function options(list: Choice[], title: string): (readonly [string, string])[] {
  return [
    ['', title],
    ...list.map(
      (row) => [String(row.index), row.label + (row.rate ? ` · ${row.rate / 1000} kHz` : '')] as const,
    ),
  ];
}
function RoutePicker({
  desk,
  close,
  refresh,
}: {
  desk: NativeDesk;
  close: () => void;
  refresh: () => void;
}) {
  const { audio, program, begin, device, filter } = useAudio();
  const { preferences, local, note } = useRoom();
  const [list, devices] = useState<Inventory>();
  const [from, pick] = useState('');
  const [to, send] = useState('');
  const [authorized, allow] = useState(false);
  const [isolated, isolate] = useState(false);
  const [analysis, analyze] = useState(false);
  const [profile, assign] = useState<Assignment>();
  const [profileMessage, say] = useState('');
  const [ask, confirm] = useState<'replace' | 'forget'>();
  const [error, warn] = useState('');
  const [saving, save] = useState(false);
  const pending = useRef(false);
  const src = from ? list?.choices[Number(from)] : undefined;
  const dest = to ? list?.choices[Number(to)] : undefined;
  const sources = list?.choices.filter((c) => c.kind !== 'output') ?? [];
  const outputs = list?.choices.filter((c) => c.kind === 'output') ?? [];
  const wrongRate = !!(src?.rate && dest && src.rate !== dest.rate);
  const paused = local?.audio.paused !== false;
  const cable = src?.kind === 'cable';
  const ready =
    list &&
    src &&
    dest &&
    authorized &&
    (!cable || isolated) &&
    !wrongRate &&
    paused &&
    !device &&
    !saving &&
    (!audio.convolution || filter);
  function reset() {
    allow(false);
    isolate(false);
    analyze(false);
    confirm(undefined);
    warn('');
  }
  function dismiss() {
    if (pending.current) desk.stop();
    close();
  }
  useEffect(() => {
    let current = true;
    void desk
      .scan()
      .then((data) => {
        if (current) devices(data);
      })
      .catch((e) => {
        if (current) warn(message(e, 'Device scan failed.'));
      });
    return () => {
      current = false;
    };
  }, [desk]);
  useEffect(() => {
    let current = true;
    assign(undefined);
    say('');
    confirm(undefined);
    if (list && dest)
      void desk
        .profile({ op: 'recall', list: list.list, output: dest.index })
        .then((data) => {
          if (current) assign(data);
        })
        .catch((e) => {
          if (current) say(message(e));
        });
    return () => {
      current = false;
    };
  }, [list, dest, desk]);
  async function remember(remove = false) {
    if (!list || !dest || saving) return;
    if (profile && !ask) {
      confirm(remove ? 'forget' : 'replace');
      return;
    }
    save(true);
    say('');
    try {
      const base = { list: list.list, output: dest.index };
      const stored = await desk.profile(
        remove && profile
          ? { op: 'forget', ...base, expected: profile.revision }
          : {
              op: 'save',
              ...base,
              expected: profile?.revision,
              preset: named('Output settings', audio),
            },
      );
      assign(stored);
      say(
        stored
          ? 'Saved for this output. Impulses and permissions are excluded.'
          : 'Removed this output profile.',
      );
    } catch (e) {
      say(message(e));
    } finally {
      save(false);
      confirm(undefined);
    }
  }
  async function start() {
    if (!list || !src || !dest || !ready || pending.current) return;
    warn('');
    pending.current = true;
    try {
      await begin(list, {
        list: list.list,
        source: src.index,
        output: dest.index,
        authorized,
        isolated,
        analysis,
      });
      if (desk.snapshot()?.state === 'active') {
        note('Application audio connected.');
        close();
      }
    } catch (e) {
      allow(false);
      isolate(false);
      warn(message(e, 'Unable to start. Refresh devices and try again.'));
    } finally {
      pending.current = false;
    }
  }
  return (
    <Modal
      title="Application audio"
      close={dismiss}
      description="Choose one playback source on this computer. Effects run locally until you stop. No audio is saved or sent."
    >
      <div className="stack device-picker">
        <div className="spread">
          <strong role="status">
            {list?.backend ?? (error ? 'Devices unavailable' : 'Finding active applications…')}
          </strong>
          <Button icon={RefreshCw} disabled={!!device || saving || (!list && !error)} onClick={refresh}>
            Refresh devices
          </Button>
        </div>
        {list && (
          <>
            <div className="stack">
              <span className="row">
                <AppWindow size={18} />
                Playback source
              </span>
              <Pick
                label="Playback source"
                value={from}
                disabled={!!device || saving}
                choices={options(sources, 'Select an application')}
                change={(v) => {
                  pick(v);
                  reset();
                }}
              />
            </div>
            {!sources.length && (
              <p className="muted">
                No eligible source. Start your authorized material in another app and refresh.
              </p>
            )}
            {(list.backend.includes('WASAPI') || list.backend.includes('PulseAudio') || cable) && (
              <details>
                <summary>Routing requirements</summary>
                <p>
                  Use a stereo output separate from the source. Windows and PulseAudio require the app
                  alone on a dedicated, non-default virtual output. PipeWire needs WirePlumber stream
                  movement. BlackHole must carry only the chosen app. Restore manual assignments in your
                  system mixer after stopping.
                </p>
              </details>
            )}
            <div className="stack">
              <span className="row">
                <Speaker size={18} />
                Listening output
              </span>
              <Pick
                label="Listening output"
                disabled={!!device || saving}
                value={to}
                choices={options(outputs, 'Select an output')}
                change={(v) => {
                  send(v);
                  reset();
                }}
              />
            </div>
            {!outputs.length && (
              <p className="muted">Connect a compatible stereo output, then refresh.</p>
            )}
            {dest && (
              <details className="device-profile">
                <summary>
                  <Headphones aria-hidden size={16} />
                  Output profile{profile ? ' · Available' : ''}
                </summary>
                <div className="stack">
                  <small>
                    Save a copy of the current controls for this output. Impulse files and permissions
                    stay separate.
                  </small>
                  {ask ? (
                    <>
                      <strong>
                        {ask === 'forget'
                          ? 'Remove this assignment?'
                          : 'Replace the saved settings for this output?'}
                      </strong>
                      <div className="cluster">
                        <Button disabled={saving} onClick={() => confirm(undefined)}>
                          Cancel
                        </Button>
                        <Button
                          disabled={saving}
                          onClick={() => void remember(ask === 'forget')}
                          primary
                        >
                          {ask === 'forget' ? 'Remove assignment' : 'Replace settings'}
                        </Button>
                      </div>
                    </>
                  ) : (
                    <div className="cluster">
                      {profile && (
                        <Button
                          disabled={saving || !!device}
                          icon={Check}
                          onClick={() => {
                            program(profile.preset.settings);
                            say('Saved settings loaded. Check levels before starting.');
                          }}
                        >
                          Load settings
                        </Button>
                      )}
                      {profile !== undefined && (
                        <Button
                          disabled={saving || !!device}
                          icon={Save}
                          onClick={() => void remember()}
                        >
                          Save current
                        </Button>
                      )}
                      {profile && (
                        <Button
                          disabled={saving || !!device}
                          icon={Trash2}
                          onClick={() => void remember(true)}
                        >
                          Forget
                        </Button>
                      )}
                    </div>
                  )}
                  {profileMessage && <p role="status">{profileMessage}</p>}
                </div>
              </details>
            )}
            {src && dest && (
              <>
                {preferences.modules.visuals && (
                  <Field
                    icon={Waves}
                    label="Visual analysis"
                    hint="Use local frequency levels in Visual studio during this session."
                  >
                    <Toggle
                      label="Visual analysis"
                      disabled={!!device}
                      checked={analysis}
                      change={analyze}
                    />
                  </Field>
                )}
                <strong className="row">
                  <ShieldCheck size={18} />
                  Start at low volume
                </strong>
                {cable && (
                  <label className="accept">
                    <input
                      type="checkbox"
                      checked={isolated}
                      disabled={!!device}
                      onChange={(e) => isolate(e.currentTarget.checked)}
                    />
                    Only this application uses the isolated virtual output.
                  </label>
                )}
                <label className="accept">
                  <input
                    type="checkbox"
                    checked={authorized}
                    disabled={!!device}
                    onChange={(e) => allow(e.currentTarget.checked)}
                  />
                  I have permission to process this material locally.
                </label>
              </>
            )}
          </>
        )}
        {(error || wrongRate || !paused) && (
          <p role="alert" className="alert">
            {error ||
              (!paused ? 'Pause local files first.' : 'Choose an output at the same sample rate.')}
          </p>
        )}
        <div className="cluster">
          <Button onClick={dismiss}>Cancel</Button>
          <Button disabled={!ready} primary icon={ShieldCheck} onClick={() => void start()}>
            {device ? 'Confirm on this computer…' : 'Review and start'}
          </Button>
        </div>
      </div>
    </Modal>
  );
}

export function Devices() {
  const { state, device, desktop, filter, audio } = useAudio();
  const [open, show] = useState(false);
  const [scan, retry] = useState(0);
  if (!desktop) return null;
  return (
    <>
      {!device && (
        <Button
          icon={AppWindow}
          disabled={state !== 'off' || (!filter && audio.convolution > 0)}
          onClick={() => show(true)}
        >
          Application audio
        </Button>
      )}
      {device?.state === 'active' && (
        <>
          {device.analysis && (
            <Button icon={Waves} onClick={() => void desktop.change('revokeAnalysis')}>
              Stop analysis
            </Button>
          )}
          <Button icon={RefreshCw} onClick={() => void desktop.change('reset')}>
            Reset buffers
          </Button>
        </>
      )}
      {open && (
        <RoutePicker
          key={scan}
          refresh={() => retry((i) => i + 1)}
          desk={desktop}
          close={() => show(false)}
        />
      )}
    </>
  );
}
