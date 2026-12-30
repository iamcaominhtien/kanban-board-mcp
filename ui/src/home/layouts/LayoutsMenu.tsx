/** The Layouts menu: the suggestion, the six layouts, the wish to AI, "Arrange widgets" and "Reset". */
import { useEffect, useRef, useState, type FormEvent } from 'react';
import type { Box, Place } from '../layout';
import { LAYOUTS, type Layout } from '../settings';
import { useLeave } from '../useLeave';
import { useHeard } from '../useHeard';
import { loading as skeleton } from '../arrange/Gallery';
import { KINDS } from './layouts';
import type { Suggestion } from './suggest';
import { Thumb } from './Thumb';
import { useWish, useWishOff, WISH_MAX, type Proposal } from './useWish';

export interface LayoutsMenuProps {
  box: Box;
  current: Layout;
  suggestion: Suggestion | null;
  /** The places on screen: what a wish starts from. */
  places: readonly Place[];
  waiting: number;
  /** The layouts are still being read. */
  loading: boolean;
  /** The layouts cannot be read from this computer. */
  unreadable: boolean;
  onRead: () => void;
  askAi: boolean;
  onChoose: (layout: Layout) => void;
  onProposal: (proposal: Proposal) => void;
  onArrange: () => void;
  /** Puts the layout on screen back to its first places; `false` when it could not be stored. */
  onReset: () => boolean;
  onClose: () => void;
  /** The focus went to another control: close, and leave the focus there. */
  onLeft: () => void;
}

/** "Reset Board and shelf?": Reset has the focus, Escape is Cancel. */
function ResetQuestion({ name, onReset, onCancel }: { name: string; onReset: () => void; onCancel: () => void }) {
  const root = useRef<HTMLDialogElement>(null);
  const reset = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    reset.current?.focus();
  }, []);
  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'Tab') {
      // two buttons: Tab goes from one to the other, never behind the veil
      e.preventDefault();
      const [first, second] = [...(root.current?.querySelectorAll('button') ?? [])];
      (document.activeElement === first ? second : first)?.focus();
      return;
    }
    if (e.key !== 'Escape') return;
    e.stopPropagation();
    onCancel();
  };
  useHeard(root, 'keydown', onKey, true);
  return (
    <>
      <div className="veil" />
      <dialog open ref={root} className="panel panel-ask" aria-label={`Reset ${name}?`} aria-modal="true">
        <h2 className="panel-title">Reset {name}?</h2>
        <p className="ask-line">Its widgets go back to their first places. Other layouts keep theirs.</p>
        <div className="btns btns-end">
          <button type="button" className="bt bt-sand" onClick={onCancel}>
            Cancel
          </button>
          <button ref={reset} type="button" className="bt" onClick={onReset}>
            Reset
          </button>
        </div>
      </dialog>
    </>
  );
}

/** The wish: a field, its button and what it costs; off with the reason when Claude cannot be asked. */
function WishForm({ off, wish }: { off: string | null | undefined; wish: ReturnType<typeof useWish> }) {
  const [words, setWords] = useState('');
  const submit = (e: FormEvent) => {
    e.preventDefault();
    wish.send(words);
  };
  return (
    <form onSubmit={submit}>
      <label className="field-label" htmlFor="home-wish">
        Or say what you want to see
      </label>
      <div className="field-row">
        <input
          className="field"
          id="home-wish"
          value={words}
          maxLength={WISH_MAX}
          placeholder="I want to see tokens and reviews"
          disabled={Boolean(off)}
          onChange={(e) => {
            setWords(e.target.value);
            if (!e.target.value) wish.setLine(null);
          }}
        />
        {!off && (
          <button type="submit" className="bt" aria-disabled={wish.asking}>
            {wish.asking ? 'Asking…' : 'Ask AI'}
          </button>
        )}
      </div>
      <div className="foot">{off ?? 'Uses your Claude plan.'}</div>
    </form>
  );
}

/** The menu under "Layouts". */
export function LayoutsMenu(props: LayoutsMenuProps) {
  const { box, current, suggestion, unreadable, onClose } = props;
  const root = useRef<HTMLDialogElement>(null);
  useLeave(root);
  const [asked, setAsked] = useState(false);
  const off = useWishOff(true, props.askAi);
  /** "Cancel" gave the menu back: "Reset" gets the focus again. */
  const cancelled = useRef(false);
  const wish = useWish({ box, places: props.places, waiting: props.waiting, onProposal: props.onProposal });

  // the focus goes to the first control, also when "Try again" or a question gave way to the menu
  useEffect(() => {
    if (asked) return;
    root.current?.querySelector<HTMLButtonElement>(cancelled.current ? '[data-reset]' : 'button')?.focus();
    cancelled.current = false;
  }, [asked, unreadable]);

  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    const outside = (e: Event) => {
      const target = e.target as Element;
      if (root.current?.parentElement?.contains(target) || target.closest?.('[data-focus="layouts"]')) return;
      close.current();
    };
    document.addEventListener('pointerdown', outside);
    return () => document.removeEventListener('pointerdown', outside);
  }, []);

  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'Tab') {
      // Tab past the last control leaves the menu, as past any other
      const all = [...(root.current?.querySelectorAll<HTMLElement>('button, input:not(:disabled)') ?? [])];
      if (document.activeElement === all[e.shiftKey ? 0 : all.length - 1]) {
        e.preventDefault();
        onClose();
      }
      return;
    }
    if (e.key !== 'Escape') return;
    e.preventDefault();
    if (wish.asking) wish.stop();
    else onClose();
  };
  // Tab leaves a menu and closes it
  const onBlur = (e: FocusEvent) => {
    const next = e.relatedTarget as Node | null;
    if (!next || asked || root.current?.contains(next)) return;
    // "Layouts" closes the menu with its own click
    if (!(next as Element).closest('[data-focus="layouts"]')) props.onLeft();
  };
  useHeard(root, 'keydown', onKey);
  useHeard(root, 'focusout', onBlur);
  const reset = () => {
    setAsked(false);
    const done = props.onReset();
    const name = KINDS[current].name;
    wish.setLine(done ? { text: `${name} is as it was at first.` } : { text: "Couldn't save Home.", bad: true });
  };

  const cancel = () => {
    cancelled.current = true;
    setAsked(false);
  };

  return (
    <div>
      <dialog
        open
        ref={root}
        className="panel panel-layouts"
        aria-label="Layouts"
        style={{ left: box.right - 568, top: 108, height: Math.min(720, box.height - 150) }}
      >
        {props.loading && skeleton}
        {!props.loading && unreadable && (
          <div className="line line-bad" role="alert">
            <span className="grow">Couldn&apos;t read your layouts.</span>
            <button type="button" className="bt bt-sand" onClick={props.onRead}>
              Try again
            </button>
          </div>
        )}
        {!props.loading && !unreadable && (
          <>
            {suggestion && (
              <button type="button" className="suggest" onClick={() => props.onChoose(suggestion.layout)}>
                <b>
                  Suggested now: {KINDS[suggestion.layout].name} <span aria-hidden="true">→</span>
                </b>
                {suggestion.why}
              </button>
            )}
            {wish.line && (
              <div className={wish.line.bad ? 'line line-bad' : 'line'} role={wish.line.bad ? 'alert' : 'status'}>
                <span className="grow">{wish.line.text}</span>
              </div>
            )}
            <div className="tiles">
              {LAYOUTS.map((layout) => (
                <button
                  key={layout}
                  type="button"
                  className="tile"
                  aria-pressed={layout === current}
                  aria-label={`${KINDS[layout].name}. ${KINDS[layout].sub}`}
                  onClick={() => props.onChoose(layout)}
                >
                  <Thumb layout={layout} />
                  <b>{KINDS[layout].name}</b>
                  <span className="tile-sub">{KINDS[layout].sub}</span>
                </button>
              ))}
            </div>
            <WishForm off={off} wish={wish} />
            <div className="foot">
              <button type="button" className="bt bt-sand" onClick={props.onArrange}>
                Arrange widgets
              </button>
              <button type="button" className="bt bt-sand" data-reset onClick={() => setAsked(true)}>
                Reset
              </button>
            </div>
          </>
        )}
      </dialog>
      {asked && <ResetQuestion name={KINDS[current].name} onReset={reset} onCancel={cancel} />}
    </div>
  );
}
