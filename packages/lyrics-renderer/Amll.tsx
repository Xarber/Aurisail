// SPDX-License-Identifier: AGPL-3.0-only
import { LyricPlayer, type LyricLineMouseEvent } from '@applemusic-like-lyrics/core';
import styles from '@applemusic-like-lyrics/core/style.css?inline';
import { useEffect, useRef, useState, useEffectEvent } from 'react';
import { toAMLL } from '../lyrics-core/timeline.ts';
import type { Lyrics } from '../lyrics-core/model.ts';
import { useRoom } from '../ui/context.tsx';
import { useLyrics } from './service.tsx';
import { LyricsLines } from './lines.tsx';
export default function AnimatedLines({ doc }: { doc: Lyrics }) {
  const { player, note, frame } = useRoom();
  const { prefs, advance, seek } = useLyrics();
  const holder = useRef<HTMLDivElement>(null);
  const [failed, set] = useState(false);
  const cue = useEffectEvent((event: Event) => {
    if (!frame.controls.includes('seek')) return;
    const clicked = event as LyricLineMouseEvent;
    const time = clicked.line.getLine().startTime;
    const item = doc.cues[clicked.lineIndex];
    const cueAtTime = item?.start === time ? item : doc.cues.find((c) => c.start === time);
    if (cueAtTime) seek(cueAtTime);
  });
  const language = prefs.translate ? prefs.language : '';
  const { roman, blur } = prefs;
  useEffect(() => {
    const main = holder.current;
    if (!main || failed) return;
    let engine: LyricPlayer | undefined;
    let request = 0;
    let prior = performance.now(),
      playing: boolean | undefined,
      previous = -1;
    const click = (event: Event) => cue(event);
    const fallback = () => {
      set(true);
      note('Animated rendering unavailable. Using the text view.');
    };
    try {
      engine = new LyricPlayer();
      // Preserve source timing. The default AMLL pre-roll can shift a start by 600 ms.
      engine.setLyricProcessConfig({
        optimizeOptions: {
          resetLineTimestamps: false,
          syncMainAndBackgroundLines: false,
          normalizeSpaces: false,
          cleanUnintentionalOverlaps: false,
          tryAdvanceStartTime: false,
        },
      });
      const lines = toAMLL(doc, language, roman);
      if (!language) for (const l of lines) l.translatedLyric = '';
      main.append(engine.getElement());
      engine.setEnableBlur(blur);
      engine.setLyricLines(lines, Math.max(0, player.read().position + advance));
      engine.addEventListener('line-click', click);
      const tick = (now: number) => {
        if (!engine) return;
        try {
          if (document.visibilityState !== 'hidden') {
            const state = player.read();
            if (state.playing !== playing) {
              playing = state.playing;
              if (playing) engine.resume();
              else engine.pause();
            }
            const time = Math.max(0, state.position + advance);
            const moved = previous !== time;
            if (moved) engine.setCurrentTime(time, previous > time || time - previous > 350 || !playing);
            previous = time;
            engine.update(Math.min(100, Math.max(0, now - prior)));
          }
          prior = now;
          request = requestAnimationFrame(tick);
        } catch {
          fallback();
        }
      };
      request = requestAnimationFrame(tick);
    } catch {
      fallback();
    }
    return () => {
      cancelAnimationFrame(request);
      engine?.removeEventListener('line-click', click);
      engine?.dispose();
      main.replaceChildren();
    };
  }, [doc, player, advance, failed, language, roman, blur, note]);
  if (failed) return <LyricsLines doc={doc} />;
  return (
    <div className="amll-region" style={{ fontSize: `${prefs.size * 2}em` }}>
      <style>{styles}</style>
      <div className="amll-mount" aria-hidden ref={holder} />
      <div className="visually-hidden">
        <LyricsLines doc={doc} />
      </div>
    </div>
  );
}
