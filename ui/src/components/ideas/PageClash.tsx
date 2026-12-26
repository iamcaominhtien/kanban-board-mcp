/** What a person is asked when their page text and the server's do not agree. */
import { useEffect, useMemo, useRef, useState } from 'react';
import { lineDiff } from '../canvas/lineDiff';
import { currentActor } from '../notifications/notificationUi';
import { ModalShell, Spacer } from '../docs/docsShared';
import { useToast } from '../Toast';
import { ideaRuleError } from '../../api/ideas';
import { AUTOSAVE_MS, type PageClash, type PageDraft } from './usePageSave';
import { keyed } from './keyed';
import { useScrollStop } from './useScrollStop';

/** Copies `text`, and says whether it worked. */
export function useCopy() {
  const toast = useToast();
  return (text: string) => {
    void Promise.resolve(navigator.clipboard?.writeText(text))
      .then(() => toast.success('Copied your text'))
      .catch(() => toast.error('Could not copy', 'Select the text and copy it by hand.'));
  };
}

/** One of the two texts, with the lines the other does not have marked and the first of them in view. */
function Version({ label, lines }: { label: string; lines: { text: string; differs: boolean }[] }) {
  const box = useRef<HTMLPreElement>(null);
  useEffect(() => {
    const first = box.current?.querySelector<HTMLElement>('mark');
    if (box.current && first) box.current.scrollTop = Math.max(0, first.offsetTop - 40);
  }, [lines]);
  useScrollStop(box);
  const empty = lines.every((line) => !line.text);
  return (
    <div className="is-clash-version">
      <div className="is-label">{label}</div>
      <pre ref={box} aria-label={label}>
        {empty
          ? '(empty)'
          : keyed(lines, (line) => line.text).map(([key, line]) =>
              line.differs ? <mark key={key}>{line.text || ' '}</mark> : <span key={key}>{line.text || ' '}</span>,
            )}
      </pre>
    </div>
  );
}

/** The words for who changed the page, seen by the person asked to choose. */
function changedBy(by: string | null) {
  if (by === null) return { title: 'This page changed after you wrote your text', label: 'The page now' };
  if (by.toLowerCase() === currentActor().toLowerCase()) {
    return { title: 'This page was changed in another window while you were writing', label: 'The other window' };
  }
  const who = by === 'user' ? 'Someone else' : by;
  return {
    title: `${who} changed this page while you were writing`,
    label: by === 'user' ? 'Their text' : `${who}'s text`,
  };
}

/**
 * True once nothing has been typed for as long as an autosave waits, so a dialog that opens then takes no keys meant for
 * the page.
 * @param lastTyped - When a key last changed the page.
 */
function useTypingPaused(lastTyped: () => number) {
  const left = () => lastTyped() + AUTOSAVE_MS - Date.now();
  const [paused, setPaused] = useState(() => left() <= 0);
  useEffect(() => {
    if (paused) return;
    let timer: ReturnType<typeof setTimeout>;
    const check = () => {
      if (left() <= 0) setPaused(true);
      else timer = setTimeout(check, left());
    };
    check();
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [paused]);
  return paused;
}

/**
 * Two people changed one page: choose which text stays. Nothing is saved until one of them is chosen, and closing the
 * dialog only puts the choice off. It opens by itself once the person stops typing.
 */
export function PageClashDialog({
  clash,
  mine,
  readOnly,
  taking,
  lastTyped,
  onKeepMine,
  onTakeTheirs,
}: {
  clash: PageClash;
  mine: string;
  /** The page can no longer be changed: "Keep mine" is not offered, and theirs is only shown. */
  readOnly: boolean;
  /** "Take theirs" is under way. */
  taking: boolean;
  lastTyped: () => number;
  onKeepMine: () => void;
  onTakeTheirs: () => Promise<void>;
}) {
  // "later" after Escape or the close button, "now" after "Choose a version"
  const [asked, setAsked] = useState<'auto' | 'later' | 'now'>('auto');
  const paused = useTypingPaused(lastTyped);
  const open = asked === 'now' || (asked === 'auto' && paused);
  const toast = useToast();
  const copy = useCopy();
  const who = changedBy(clash.by);
  const [ours, theirs] = useMemo(() => {
    const rows = lineDiff(clash.body, mine);
    const side = (own: '+' | '-') =>
      rows.filter((r) => r.t === ' ' || r.t === own).map((r) => ({ text: r.s, differs: r.t === own }));
    return [side('+'), side('-')];
  }, [clash.body, mine]);
  if (!open) {
    return (
      <div className="is-banner is-banner-warn" style={{ marginBottom: 10 }} data-testid="page-clash-banner">
        <div style={{ flex: 1 }}>
          <b>Your text is not saved.</b> {who.title}. Choose which version to keep.
        </div>
        <button type="button" className="is-btn is-btn-sm" onClick={() => setAsked('now')}>
          Choose a version
        </button>
      </div>
    );
  }
  return (
    <ModalShell
      width={720}
      ariaLabel="Choose which page text to keep"
      title={<span style={{ overflowWrap: 'anywhere' }}>{who.title}</span>}
      subtitle={
        readOnly
          ? 'Lines that differ are highlighted. This page can no longer be changed; your text stays here to copy.'
          : 'Lines that differ are highlighted. The version you do not keep stays in the Activity of this idea.'
      }
      onClose={() => setAsked('later')}
      trapFocus
      testId="page-clash"
      bodyStyle={{ padding: '16px 22px' }}
      footer={
        <>
          <button type="button" className="is-btn is-btn-ghost" onClick={() => copy(mine)}>
            Copy my text
          </button>
          <Spacer />
          <button
            type="button"
            className="is-btn"
            disabled={taking}
            onClick={() => {
              onTakeTheirs().catch((e) => toast.error('Could not take their text', ideaRuleError(e).message));
            }}
          >
            {readOnly ? 'Show the page as it is now' : 'Take theirs'}
          </button>
          {!readOnly && (
            <button type="button" className="is-btn is-btn-primary" disabled={taking} onClick={onKeepMine}>
              Keep mine
            </button>
          )}
        </>
      }
    >
      <div className="is-clash">
        <Version label="Your text" lines={ours} />
        <Version label={who.label} lines={theirs} />
      </div>
    </ModalShell>
  );
}

/** The comment lines the editor writes itself, one kind to a pattern. A comment the writer typed is none of them. */
const EDITOR_LINES = [
  /^<!-- (?:pullQuote|columns|titled|column|\/columns|block|\/block)[^\n]*-->\n?/gm,
  /^<!-- (?:align|line-height|before|after|indent|dropcap|style)=[^\n]*-->\n?/gm,
  /^<!-- (?:file|numbers|lines|width|px|gap|ratio|color|icon|kind)=[^\n]*-->\n?/gm,
];

/** A stored page as its writer knows it: without the lines and tags that only say how it is formatted. */
function shown(text: string): string {
  return EDITOR_LINES.reduce((left, line) => left.replace(line, ''), text)
    .replace(/^&nbsp;$/gm, '')
    .replace(/<\/?(?:u|sup|sub|b|i|s|mark|span)(?:\s+data-[a-z-]+="[^"<>]*")*>/g, '')
    .trim();
}

/** Text left over from an earlier visit that never reached the server: use it, copy it or drop it. */
export function PageDraftOffer({
  draft,
  pageChanged,
  readOnly,
  onUse,
  onDiscard,
  words,
}: {
  draft: PageDraft;
  /** Other words than the idea page's: the title, the sentence under it, and the button that uses the text. */
  words?: { title?: string; hint: string; use: string };
  /** The page was written again after the left-over text. */
  pageChanged: boolean;
  readOnly: boolean;
  onUse: () => void;
  onDiscard: () => void;
}) {
  const copy = useCopy();
  const [sure, setSure] = useState(false);
  const box = useRef<HTMLPreElement>(null);
  useScrollStop(box);
  const since = pageChanged ? ' The page has changed since, so using it asks which to keep.' : '';
  const hint = words?.hint ?? `Use it or discard it; you can write again once you choose.${since}`;
  return (
    <div className="is-banner is-banner-warn is-draft-offer" data-testid="page-draft">
      <div className="is-clash-version" style={{ flex: 1 }}>
        <b>{words?.title ?? 'Text you wrote here was not saved.'}</b>{' '}
        {readOnly ? 'You cannot change this page now; copy it if you still need it.' : hint}
        <pre ref={box} aria-label="Unsaved text">
          {shown(draft.text) || '(empty)'}
        </pre>
      </div>
      <div className="is-draft-actions">
        {!readOnly && (
          <button type="button" className="is-btn is-btn-sm is-btn-primary" onClick={onUse}>
            {words?.use ?? 'Use my text'}
          </button>
        )}
        <button type="button" className="is-btn is-btn-sm" onClick={() => copy(draft.text)}>
          Copy it
        </button>
        <button type="button" className="is-btn is-btn-sm" onClick={() => (sure ? onDiscard() : setSure(true))}>
          {sure ? 'Discard for good' : 'Discard'}
        </button>
      </div>
    </div>
  );
}
