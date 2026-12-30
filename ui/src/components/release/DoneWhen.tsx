/** "Done when" on the goal page: a line each, changed, deleted with Undo, or added (`goal.field.*`). */
import { useEffect, useRef, useState } from 'react';
import { newRequestKey } from '../../api/requestKey';
import { Note, TextLink } from '../ai/release/releaseParts';
import type { GoalLine } from '../../types/aiReleases';
import { Editor, afterSave, type Draft } from './GoalEditor';
import { COULD_NOT_PUT_BACK, NO_LINE_YET, NOT_WRITTEN } from './goalLogic';
import type { GoalActions } from './useGoal';
import { useKept } from './useKept';

/** How long "Line deleted" keeps its Undo. */
const UNDO_MS = 10_000;

/**
 * An open line. It is tied to the line by its id and never by its place, so whatever happens to the list meanwhile it
 * is saved over its own line, or over nothing.
 */
interface OpenLine extends Draft {
  id: string;
  /** What the line said when the person opened it; null for a line they add. */
  was: string | null;
  /** Where it stood, for showing it when the line is gone. */
  at: number;
}

/** The line deleted last, which can be put back. */
interface DeletedLine {
  id: string;
  text: string;
  at: number;
  /** Words typed in the line and not saved when it was deleted. */
  typed?: string;
  /** Putting it back did not work: the server's sentence, or that nothing came through. */
  trouble?: string;
}

const NOTHING_OPEN: OpenLine[] = [];

const hasUnsaved = (open: OpenLine[]) => open.some((one) => one.text !== (one.was ?? ''));

interface DoneWhenProps {
  lines: GoalLine[];
  read: boolean;
  actions: GoalActions;
  releaseKey: string;
  warn: string | null;
  /** Nothing but the goal sentence is written yet, so no line is missing. */
  untouched: boolean;
}

/** The draft with other words in it. Who goes on typing in a line that could not be deleted keeps it. */
const typed = (draft: OpenLine, text: string): OpenLine => ({
  ...draft,
  text,
  trouble: draft.trouble?.deleting && !draft.trouble.conflict ? null : draft.trouble,
});

/** What the line says now, '' when it was removed; null while this window has not loaded the change. */
function nowOf(line: GoalLine | null, draft: OpenLine): string | null {
  if (!line) return draft.was === null ? null : '';
  return line.text === draft.was ? null : line.text;
}

/** What stands in the list: the kept lines, the open ones whose line is gone where they stood, and new ones last. */
function rowsOf(lines: GoalLine[], open: OpenLine[]) {
  const drafts = new Map(open.map((one) => [one.id, one]));
  const rows: { id: string; line: GoalLine | null; draft: OpenLine | null }[] = lines.map((line) => ({
    id: line.id,
    line,
    draft: drafts.get(line.id) ?? null,
  }));
  const kept = new Set(lines.map((line) => line.id));
  for (const draft of open) {
    if (kept.has(draft.id)) continue;
    rows.splice(draft.was === null ? rows.length : draft.at, 0, { id: draft.id, line: null, draft });
  }
  return rows;
}

/** The list. Every open line stays open with its words, whoever changes the others. */
export function DoneWhen({ lines, read, actions, releaseKey, warn, untouched }: Readonly<DoneWhenProps>) {
  const [open, setOpen] = useKept<OpenLine[]>(`${releaseKey}/lines`, NOTHING_OPEN, hasUnsaved);
  const [deleted, setDeleted] = useState<DeletedLine | null>(null);
  const list = useRef<HTMLUListElement>(null);
  const add = useRef<HTMLDivElement>(null);
  // the line whose editor the person has just opened, and the one that gets the focus when its editor is gone
  const opened = useRef<string | null>(null);
  const back = useRef<string | null>(null);
  // the line just put back: it takes the focus as soon as it stands in the list again
  const restored = useRef<string | null>(null);
  useEffect(() => {
    if (!deleted) return;
    const timer = globalThis.setTimeout(() => setDeleted(null), UNDO_MS);
    return () => globalThis.clearTimeout(timer);
  }, [deleted]);
  const rows = rowsOf(lines, open);
  useEffect(() => {
    const isBack = restored.current !== null && rows.some((row) => row.id === restored.current);
    const target = isBack ? restored.current : back.current;
    if (target === null) return;
    back.current = null;
    if (isBack) restored.current = null;
    if (document.activeElement !== document.body) return;
    const at = rows.findIndex((row) => row.id === target);
    const row = at < 0 ? null : list.current?.children[at]?.querySelector<HTMLElement>('button.gl-line');
    (row ?? add.current?.querySelector('button'))?.focus();
  });

  const change = (id: string, next: (now: OpenLine) => OpenLine | null) =>
    setOpen((all) => all.map((one) => (one.id === id ? next(one) : one)).filter((one) => one !== null));
  const close = (id: string) => {
    back.current = id;
    change(id, () => null);
  };
  const standing = (id: string) => lines.find((line) => line.id === id)?.text ?? null;
  /** What an edit is made over: after a refusal the person has seen what stands there now. */
  const basis = (one: OpenLine) => (one.trouble?.conflict ? standing(one.id) : one.was);

  const remove = async (one: OpenLine) => {
    const text = basis(one);
    const at = lines.findIndex((line) => line.id === one.id);
    if (text === null || at < 0) {
      close(one.id);
      return;
    }
    const saved = await actions.writeLine(one.id, { text: '', was: text });
    if (saved.ok) {
      close(one.id);
      // words typed in the line before “Delete” are nowhere else: “Undo” gives them back too
      const words = one.text.trim();
      const mine = words !== '' && one.text !== one.was && words !== text;
      setDeleted({ id: one.id, text, at, typed: mine ? one.text : undefined });
    } else {
      const { said, conflict } = saved;
      change(one.id, (now) => ({
        ...now,
        trouble: { said, conflict, deleting: true, nothingMine: now.text === now.was },
      }));
    }
  };
  const save = async (one: OpenLine) => {
    const text = one.text.trim();
    // a line saved empty is a deleted line, and can be put back
    if (!text) {
      await remove(one);
      return;
    }
    const was = basis(one);
    // a line that somebody removed goes back where it stood
    const place = one.was === null ? {} : { at: one.at };
    const again = was === null && one.trouble?.conflict ? { back: true as const, ...place } : {};
    const saved = await actions.writeLine(one.id, { text, was, ...again });
    if (saved.ok) back.current = one.id;
    change(one.id, (now) => afterSave(now, one.text, text, saved, now.text === now.was));
  };
  // the delete arrived and only its answer was lost: the line is deleted, and can be put back like any other
  const lost = open.find(
    ({ id, text, was, trouble }) => trouble?.deleting && !trouble.conflict && text === was && standing(id) === null,
  );
  useEffect(() => {
    if (!lost) return;
    setOpen((all) => all.filter((one) => one.id !== lost.id));
    setDeleted({ id: lost.id, text: lost.text, at: lost.at });
  }, [lost, setOpen]);
  /** The line is back: the focus goes to it, or into its editor when typed words come back with it, unsaved. */
  const reopen = ({ id, text, at, typed }: DeletedLine) => {
    if (typed === undefined) {
      restored.current = id;
      return;
    }
    opened.current = id;
    setOpen((all) => [...all.filter((one) => one.id !== id), { id, was: text, at, text: typed, trouble: null }]);
  };
  const undo = async () => {
    if (!deleted) return;
    const saved = await actions.writeLine(deleted.id, {
      text: deleted.text,
      was: null,
      at: deleted.at,
      back: true,
    });
    // when it did not work the words are only here: another ten seconds to try again
    if (saved.ok) reopen(deleted);
    const trouble = saved.ok ? '' : (saved.said ?? COULD_NOT_PUT_BACK);
    setDeleted((now) => {
      if (now?.id !== deleted.id) return now;
      return saved.ok ? null : { ...now, trouble };
    });
  };
  const start = (id: string, was: string | null, at: number) => {
    opened.current = id;
    setOpen((all) => [...all, { id, was, at, text: was ?? '', trouble: null }]);
  };
  const adding = open.some((one) => one.was === null && standing(one.id) === null);
  const startNew = () => {
    // one new line at a time: the open one is where the person goes on
    if (adding) list.current?.querySelector<HTMLElement>('li[data-new] textarea')?.focus();
    else start(newRequestKey(), null, lines.length);
  };

  return (
    <div className="gl-stack">
      <h2 className="gl-label">Done when</h2>
      {deleted && !(deleted.trouble && standing(deleted.id) !== null) && (
        <Note
          tone={deleted.trouble ? 'bad' : 'plain'}
          action={
            <TextLink focus onClick={() => void undo()}>
              Undo
            </TextLink>
          }
        >
          {deleted.trouble ?? 'Line deleted'}
        </Note>
      )}
      {rows.length === 0 && <p className="gl-muted">{untouched || read ? NOT_WRITTEN : NO_LINE_YET}</p>}
      {rows.length > 0 && (
        <ul className="gl-lines" ref={list}>
          {rows.map(({ id, line, draft }, at) => (
            <li key={id} data-new={(!line && draft?.was === null) || undefined}>
              {draft && (
                <Editor
                  label="Line of “Done when”"
                  draft={draft}
                  now={nowOf(line, draft)}
                  tall={false}
                  multiline={false}
                  off={read}
                  focus={opened.current === id}
                  warn={warn}
                  onChange={(text) => change(id, (now) => typed(now, text))}
                  onSave={() => save(draft)}
                  onClose={() => close(id)}
                  onDelete={line ? () => remove(draft) : undefined}
                />
              )}
              {!draft && line && <Line text={line.text} read={read} onOpen={() => start(id, line.text, at)} />}
            </li>
          ))}
        </ul>
      )}
      {!read && (
        <div className="gl-add" ref={add}>
          <TextLink onClick={startNew}>Add a line</TextLink>
        </div>
      )}
    </div>
  );
}

function Line({ text, read, onOpen }: Readonly<{ text: string; read: boolean; onOpen: () => void }>) {
  const words = (
    <>
      <i aria-hidden="true" />
      <span>{text}</span>
    </>
  );
  if (read) return <p className="gl-line">{words}</p>;
  return (
    <button type="button" className="gl-line" onClick={onOpen}>
      {words}
    </button>
  );
}
