// SPDX-License-Identifier: AGPL-3.0-only
import { useEffect, useState } from 'react';
import {
  ListOrdered,
  BookOpen,
  Upload,
  Download,
  BookmarkPlus,
  Trash2,
  ArrowLeft,
  Podcast,
  Play,
  Disc,
  Check,
  Clock3,
} from 'lucide-react';
import { useRoom } from './context.tsx';
import { Cover, More, Like, TrackList } from './parts.tsx';
import { time } from '../player-core/player.ts';
import {
  type Chapter,
  readChapters,
  validateChapters,
  addChapter,
  chapterIndex,
  exportChapters,
  sampleChapters,
} from '../player-core/chapters.ts';
import { Button, IconButton, Modal, FileButton } from './primitives.tsx';
import { boundedText, saveFile, message } from './assets.tsx';
import { database } from './blobs.tsx';
import type { Track } from '../protocol/index.ts';

function useChapters(item: Track) {
  const { player, note } = useRoom();
  const sample = player.source === 'preview';
  const privateData = player.source === 'local' || player.source === 'spotify';
  const simulated = sample && item.id === 'sample:steps' ? sampleChapters : [];
  const [rows, show] = useState<Chapter[]>(simulated);
  const [ready, set] = useState(!privateData);
  const [busy, mark] = useState(false);
  const key = `chapters:1:${item.id}`;
  const duration = item.duration;
  useEffect(() => {
    if (!privateData) return;
    let alive = true;
    void database()
      .then((db) => db.get('records', key))
      .then((raw) => {
        if (!alive) return;
        const valid = validateChapters(raw ?? [], duration);
        show(valid);
        set(true);
      })
      .catch(() => {
        if (alive) note('Stored chapters are unavailable. Existing markers were left intact.');
      });
    return () => {
      alive = false;
    };
  }, [key, privateData, duration, note]);
  async function save(next: Chapter[]) {
    if (!privateData || !ready || busy) return false;
    mark(true);
    try {
      const checked = validateChapters(next, duration);
      const db = await database();
      const tx = db.transaction('records', 'readwrite');
      const before = validateChapters((await tx.store.get(key)) ?? [], duration);
      if (JSON.stringify(before) !== JSON.stringify(rows)) {
        await tx.done;
        show(before);
        note('Chapters changed in another view. Check the latest list and try again.');
        return false;
      }
      if (checked.length) await tx.store.put(checked, key);
      else await tx.store.delete(key);
      await tx.done;
      show(checked);
      return true;
    } catch (e) {
      note(message(e, 'Could not save your chapters.'));
      return false;
    } finally {
      mark(false);
    }
  }
  return { rows, ready, canEdit: privateData && ready && !busy, save };
}
export function Chapters({ item, close }: { item: Track; close?: () => void }) {
  const { rows, ready, canEdit, save } = useChapters(item);
  const { frame, command, note, player } = useRoom();
  const active = frame.track?.id === item.id;
  const seekable = active && frame.controls.includes('seek');
  const current = active ? chapterIndex(rows, frame.position) : -1;
  const [pending, review] = useState<Chapter[]>();
  const [bookmark, stamp] = useState<number>();
  const [deleting, confirm] = useState<Chapter>();
  const load = async ([file]: File[]) => {
    if (!file) return;
    try {
      review(readChapters(await boundedText(file), item.duration));
    } catch (e) {
      note(message(e, 'Check your chapter format and timestamps.'));
    }
  };
  return (
    <div className="stack">
      {rows.length > 0 ? (
        <div className="chapter-list">
          {rows.map((entry, i) => (
            <div className="row" key={entry.ms}>
              <button
                type="button"
                className="chapter-mark row grow"
                aria-current={current === i ? 'true' : undefined}
                disabled={!seekable}
                onClick={() => {
                  command({ action: 'seek', value: entry.ms });
                  close?.();
                }}
              >
                <small className="mono">{time(entry.ms)}</small>
                <span className="grow" dir="auto">
                  {entry.title}
                </span>
                {current === i && <Check size={17} />}
              </button>
              {canEdit && (
                <IconButton
                  icon={Trash2}
                  label={`Delete chapter · ${entry.title}`}
                  onClick={() => confirm(entry)}
                />
              )}
            </div>
          ))}
        </div>
      ) : (
        <p className="muted">
          {ready ? 'Add a marker here or import chapter titles and times.' : 'Checking saved chapters…'}
        </p>
      )}
      {!active && <small>Open this episode in the player to jump to a chapter.</small>}
      {canEdit && (
        <div className="cluster">
          {active && (
            <Button
              icon={BookmarkPlus}
              onClick={() => {
                const s = player.read();
                if (s.track?.id === item.id) stamp(s.position);
              }}
              disabled={frame.position >= item.duration}
            >
              Mark position
            </Button>
          )}
          <FileButton icon={Upload} accept=".vtt,.json" files={load}>
            Import chapters
          </FileButton>
          {rows.length > 0 && (
            <Button icon={Download} onClick={() => saveFile('chapters.json', exportChapters(rows))}>
              Export JSON
            </Button>
          )}
        </div>
      )}
      {bookmark !== undefined && (
        <Modal title={`New chapter at ${time(bookmark)}`} close={() => stamp(undefined)}>
          <form
            className="stack"
            onSubmit={async (e) => {
              e.preventDefault();
              try {
                const label = String(new FormData(e.currentTarget).get('marker'));
                if (await save(addChapter(rows, { title: label, ms: bookmark }, item.duration)))
                  stamp(undefined);
              } catch (e) {
                note(message(e));
              }
            }}
          >
            <label className="stack">
              Chapter title
              <input required maxLength={240} name="marker" />
            </label>
            <div>
              <Button primary type="submit" disabled={!canEdit}>
                Save marker
              </Button>
            </div>
          </form>
        </Modal>
      )}
      {pending && (
        <Modal
          title={`Import ${pending.length} chapters?`}
          description={
            rows.length
              ? 'This replaces the chapter list for this episode. Export existing markers first to keep them.'
              : 'Only chapter titles and times are saved on this device.'
          }
          close={() => review(undefined)}
        >
          <div className="stack">
            {pending.slice(0, 4).map((c) => (
              <span key={c.ms}>
                {time(c.ms)} · {c.title}
              </span>
            ))}
            <div className="cluster">
              <Button onClick={() => review(undefined)}>Cancel</Button>
              <Button
                primary
                disabled={!canEdit}
                onClick={async () => {
                  if (await save(pending)) review(undefined);
                }}
              >
                {rows.length ? 'Replace chapters' : 'Save chapters'}
              </Button>
            </div>
          </div>
        </Modal>
      )}
      {deleting && (
        <Modal
          title="Remove marker?"
          description={`This permanently deletes “${deleting.title}” from this device.`}
          close={() => confirm(undefined)}
        >
          <div className="cluster">
            <Button onClick={() => confirm(undefined)}>Cancel</Button>
            <Button
              primary
              disabled={!canEdit}
              onClick={async () => {
                if (await save(rows.filter((r) => r.ms !== deleting.ms))) confirm(undefined);
              }}
            >
              Delete marker
            </Button>
          </div>
        </Modal>
      )}
    </div>
  );
}
export function ChapterControl({ item }: { item: Track }) {
  const [open, show] = useState(false);
  const { go, player } = useRoom();
  if (player.source === 'remote') return null;
  return (
    <>
      <IconButton label="Chapters" icon={ListOrdered} onClick={() => show(true)} />
      {open && (
        <Modal title="Chapters" description={item.title} close={() => show(false)}>
          <Chapters item={item} close={() => show(false)} />
          <div className="block-title">
            <Button icon={BookOpen} onClick={() => go('library', { by: 'episode', value: item.id })}>
              Episode details
            </Button>
          </div>
        </Modal>
      )}
    </>
  );
}
export function Episode({ item }: { item: Track }) {
  const { back, go, library, t, choose, frame, items, player } = useRoom();
  const data = library.overrides[item.id];
  const current = frame.track?.id === item.id;
  const others = items.filter(
    (t) => item.album && t.id !== item.id && t.kind === 'episode' && t.album === item.album,
  );
  return (
    <div className="content browse episode-page">
      <div className="row">
        <IconButton icon={ArrowLeft} label={t('Back')} onClick={back} />
        <span className="eyebrow">
          <Podcast size={17} /> Episode
        </span>
      </div>
      <section className="entity row">
        <Cover item={item} />
        <div className="grow">
          {item.album && (
            <Button icon={Disc} onClick={() => go('library', { by: 'show', value: item.album ?? '' })}>
              {item.album}
            </Button>
          )}
          <h1 dir="auto">{item.title}</h1>
          <p className="row muted">
            <Clock3 size={16} />{' '}
            {[
              item.artist,
              data?.date,
              (current ? `${time(frame.position)} / ` : '') + time(item.duration),
            ]
              .filter(Boolean)
              .join(' · ')}
          </p>
          <div className="cluster">
            <Button primary icon={Play} onClick={() => choose(item, !current)}>
              {current ? 'Open player' : 'Play episode'}
            </Button>
            <Like item={item} />
            <More item={item} />
          </div>
        </div>
      </section>
      {data?.summary && (
        <p className="episode-summary" dir="auto">
          {data.summary}
        </p>
      )}
      {player.source !== 'remote' && (
        <section>
          <h2 className="block-title">Chapters</h2>
          <Chapters item={item} />
        </section>
      )}
      {others.length > 0 && (
        <section>
          <h2 className="block-title">From the same show</h2>
          <TrackList items={others} />
        </section>
      )}
    </div>
  );
}
