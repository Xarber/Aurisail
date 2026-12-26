// SPDX-License-Identifier: AGPL-3.0-only
import { createContext, use, memo, useEffect, useMemo, useRef, useState } from 'react';
import { CircleHelp, LocateFixed, ExternalLink } from 'lucide-react';
import type { LyricsPreferences } from '../lyrics-providers/catalog.ts';
import { type Cue, type Lyrics, content, direction, translation } from '../lyrics-core/model.ts';
import { progress, estimateWords, timeline } from '../lyrics-core/timeline.ts';
import { IconButton, Button, Modal } from '../ui/primitives.tsx';
import { useRoom } from '../ui/context.tsx';
import type { Styles } from '../ui/assets.tsx';
import { useLyrics, useLyricTime } from './service.tsx';
import { useVisuals } from '../shader-editor/provider.tsx';
const LyricClock = createContext(0);
interface LineProps {
  cue: Cue;
  active: boolean;
  prefs: LyricsPreferences;
  lang?: string;
  seek?: (cue: Cue) => void;
  recent: boolean;
}
const Line = memo(function Line({ cue, active, prefs, lang, seek, recent }: LineProps) {
  const at = active ? use(LyricClock) : 0;
  const [detail, show] = useState(false);
  const parts = useMemo(() => (prefs.estimate ? estimateWords(cue) : cue.parts), [cue, prefs.estimate]);
  const target = prefs.translate ? translation(cue, prefs.language, lang) : undefined;
  const text = content(cue);
  const dir = direction(text);
  const words = (
    <>
      <span className="lines-text" dir={dir} lang={lang}>
        {parts.map((p, i) => {
          const fraction =
            p.start === undefined || p.end === undefined ? 1 : progress(at, p.start, p.end);
          const reading = (prefs.ruby && p.ruby) || (prefs.phonetic && p.sound);
          const value = (
            <span
              className={`lyric-part ${active && fraction > 0 && fraction < 1 ? 'sounding' : ''}`}
              style={{ '--done': `${fraction * 100}%` } as Styles}
            >
              {p.text}
            </span>
          );
          return (
            <span className="timed-part" key={`${p.text}:${String(i)}`}>
              {reading ? (
                <ruby>
                  {value}
                  <rt>{reading}</rt>
                </ruby>
              ) : (
                value
              )}
            </span>
          );
        })}
      </span>
      {target && (
        <span className="supporting" lang={prefs.language} dir="auto">
          {target}
        </span>
      )}
      {cue.roman && prefs.roman && (
        <span className="supporting" dir="auto">
          {cue.roman}
        </span>
      )}
      {cue.phonetic && prefs.phonetic && (
        <span className="supporting" dir="auto">
          {cue.phonetic}
        </span>
      )}
    </>
  );
  return (
    <div
      className={`lyric-line voice-${cue.voice}${active ? ' singing' : ''}${recent ? ' near' : ''}`}
      aria-current={active ? 'true' : undefined}
    >
      {cue.start !== undefined && seek ? (
        <button type="button" className="line-text" onClick={() => seek(cue)}>
          {words}
        </button>
      ) : (
        <div className="line-text">{words}</div>
      )}
      {cue.annotation && (
        <IconButton icon={CircleHelp} label="Read annotation" onClick={() => show(true)} />
      )}
      {cue.annotation && detail && (
        <Modal title="Annotation" close={() => show(false)}>
          <p dir="auto">{text}</p>
          <div className="stack">
            <p dir="auto">{cue.annotation.text}</p>
            <small>{cue.annotation.credit}</small>
            {cue.annotation.link && (
              <a href={cue.annotation.link} target="_blank" rel="noreferrer" className="row">
                View on Genius
                <ExternalLink size={16} />
              </a>
            )}
          </div>
        </Modal>
      )}
    </div>
  );
});
// Only singing lines subscribe to the high-resolution clock. The full list
// is reconciled on cue changes, not on every word animation frame.
const Lines = memo(function Lines({
  doc,
  indices,
  target,
  prefs,
  seek,
}: {
  doc: Lyrics;
  indices: string;
  target: number;
  prefs: LyricsPreferences;
  seek?: (cue: Cue) => void;
}) {
  const active = new Set(indices ? indices.split(',').map(Number) : []);
  return doc.cues.map((cue, i) => (
    <Line
      // biome-ignore lint/suspicious/noArrayIndexKey: immutable ordered transcript with simultaneous lines
      key={`${i}:${String(cue.start)}`}
      cue={cue}
      active={active.has(i)}
      prefs={prefs}
      lang={doc.lang}
      seek={seek}
      recent={Math.abs(i - target) <= 1}
    />
  ));
});
export function LyricsLines({
  doc,
  compact = false,
  owner,
}: {
  doc: Lyrics;
  compact?: boolean;
  owner?: Document;
}) {
  const { prefs, seek } = useLyrics();
  const { settings } = useVisuals();
  const { preferences, frame } = useRoom();
  const at = useLyricTime(owner);
  const locate = useMemo(() => timeline(doc), [doc]);
  const { active, index, gap } = locate(at);
  const scrolling = useRef<HTMLElement>(null);
  const [until, hold] = useState(0);
  const manual = until > 0;
  const timed = index >= 0;
  const reduce = preferences.reduced || matchMedia('(prefers-reduced-motion: reduce)').matches;
  const target = active.find((i) => doc.cues[i]?.voice !== 'backing') ?? index;
  useEffect(() => {
    const parent = scrolling.current;
    if (!parent || !timed || manual || compact) return;
    const item = parent.children[target];
    if (item && 'offsetTop' in item) {
      let measuring = true;
      const resize = new ResizeObserver(() => {
        if (measuring) {
          measuring = false;
          return;
        }
        if (!parent.isConnected) return;
        parent.scrollTop =
          (item as HTMLElement).offsetTop -
          Math.max(0, (parent.clientHeight - (item as HTMLElement).offsetHeight) * 0.43);
      });
      resize.observe(parent);
      resize.observe(item);
      const top =
        (item as HTMLElement).offsetTop -
        Math.max(0, (parent.clientHeight - (item as HTMLElement).offsetHeight) * 0.43);
      parent.scrollTo({ top, behavior: reduce ? 'instant' : 'smooth' });
      return () => resize.disconnect();
    }
  }, [timed, manual, target, reduce, compact]);
  useEffect(() => {
    if (!manual) return;
    const timer = setTimeout(() => hold(0), Math.max(0, until - performance.now()));
    return () => clearTimeout(timer);
  }, [manual, until]);
  const stop = () => {
    if (timed && !compact) hold(performance.now() + 7000);
  };
  const current = doc.cues[Math.max(0, target)];
  const enabled = frame.controls.includes('seek');
  return (
    <div
      className={`lyrics-viewport style-${prefs.style}${settings.kinetic && preferences.modules.visuals && !reduce ? ' kinetic' : ''}${prefs.glow && !reduce ? ' glow' : ''}${prefs.blur && !manual && timed ? ' blur' : ''}${compact ? ' single' : ''}${timed ? ' timed' : ''}`}
      style={{ '--lyric-scale': prefs.size } as Styles}
    >
      <LyricClock.Provider value={at}>
        {compact ? (
          current && (
            <Line
              cue={current}
              active={active.includes(target)}
              prefs={prefs}
              lang={doc.lang}
              seek={enabled ? seek : undefined}
              recent
            />
          )
        ) : (
          <section
            className="line-scroll"
            ref={scrolling}
            aria-label="Lyrics and transcript"
            // biome-ignore lint/a11y/noNoninteractiveTabindex: necessary for scrolling an untimed transcript without seek buttons by keyboard
            tabIndex={0}
            onWheel={stop}
            onTouchMove={stop}
            onKeyDown={(e) => {
              if (['ArrowDown', 'ArrowUp', 'PageDown', 'PageUp', 'Tab', 'Home', 'End'].includes(e.key))
                stop();
            }}
          >
            <Lines
              doc={doc}
              target={target}
              indices={active.join()}
              prefs={prefs}
              seek={enabled ? seek : undefined}
            />
          </section>
        )}
      </LyricClock.Provider>
      {timed && !manual && gap && (
        <div className="lyric-gap" role="status" aria-label="Instrumental break">
          <span style={{ transform: `scaleX(${gap.progress})` }} />
        </div>
      )}
      {manual && (
        <Button className="resume" primary icon={LocateFixed} onClick={() => hold(0)}>
          Follow playback
        </Button>
      )}
    </div>
  );
}
