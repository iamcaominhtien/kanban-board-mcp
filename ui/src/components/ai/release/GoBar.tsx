/** Go and "Not yet": the button, the window before it, and the sentence that becomes a ticket. */
import type { ReactNode } from 'react';
import { useEffect, useRef, useState } from 'react';
import type { BeforeGo } from '../../../types/aiReleases';
import { composing } from '../../release/composing';
import { Button, Dialog, Note, TextLink, focusNow } from './releaseParts';
import { confirmWords, goWords, sendingWords, NOT_CONNECTED, GO_RIGHT } from './goLogic';

interface Made {
  key: string;
  title: string;
}

/** What is written in the field of "Not yet", kept while the field is away. */
interface Draft {
  text: string;
  /** One key for one text: sent again after a lost answer, it makes no second ticket. */
  requestKey: string;
}

let presses = 0;
function newDraft(): Draft {
  presses += 1;
  return { text: '', requestKey: `not-yet-${Date.now()}-${presses}` };
}

interface NotYetProps {
  draft: Draft;
  onText: (text: string) => void;
  /** Makes the ticket and reads the release again; rejects when nothing was made. */
  onSend: (text: string, requestKey: string) => Promise<string>;
  onMade: (made: Made) => void;
  onCancel: () => void;
}

function NotYet({ draft, onText, onSend, onMade, onCancel }: Readonly<NotYetProps>) {
  const { text, requestKey } = draft;
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const sending = useRef(false);
  const empty = !text.trim();
  const send = async () => {
    if (sending.current || empty) return;
    sending.current = true;
    setBusy(true);
    setFailed(false);
    try {
      const key = await onSend(text.trim(), requestKey);
      onMade({ key, title: text.trim().split('\n')[0] });
    } catch {
      setFailed(true);
      setBusy(false);
      sending.current = false;
    }
  };
  return (
    <div className="go-stack">
      <label className="go-label">
        <span>What is missing?</span>
        <textarea
          className="go-field"
          ref={focusNow}
          rows={4}
          value={text}
          readOnly={busy}
          placeholder="Say what you miss"
          onChange={(e) => onText(e.target.value)}
          onKeyDown={(e) => {
            if (composing(e.nativeEvent)) return;
            if (e.key === 'Escape') {
              e.preventDefault();
              if (!busy) onCancel();
            }
            if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) void send();
          }}
        />
      </label>
      {failed && (
        <Note
          tone="bad"
          action={
            <TextLink focus onClick={() => void send()}>
              Try again
            </TextLink>
          }
        >
          Couldn&apos;t make the ticket. Your words are kept.
        </Note>
      )}
      <div className="go-row">
        <Button primary busy={busy} why={empty ? 'Write what is missing first' : null} onClick={() => void send()}>
          Make a ticket
        </Button>
        <Button why={busy ? 'The ticket is being made' : null} onClick={onCancel}>
          Cancel
        </Button>
      </div>
    </div>
  );
}

interface GoBarProps {
  data: BeforeGo;
  offline: boolean;
  /** Go is on its way. */
  busy: boolean;
  onGo: () => void;
  onNotYet: NotYetProps['onSend'];
  onOpenTicket: (key: string) => void;
  holdNotYet?: string | null;
  /** What went wrong at the last Go, said above the button. */
  failure?: ReactNode;
  /** The words of `failure`: when they change after a press, the bar is brought into view again. */
  told?: string;
}

/** Why nothing can be written while Go is on its way. */
function onItsWay({ handover }: BeforeGo) {
  return handover === 'local' ? 'It is being merged' : 'It is being sent';
}

/** The two buttons and the line under them; "Not yet" takes their place with its field. */
export function GoBar({
  data,
  offline,
  busy,
  onGo,
  onNotYet,
  onOpenTicket,
  holdNotYet = null,
  failure,
  told = '',
}: Readonly<GoBarProps>) {
  const [asking, setAsking] = useState(false);
  const [writing, setWriting] = useState(false);
  // Esc or Cancel puts the field away, not what was written in it
  const [draft, setDraft] = useState(newDraft);
  const [made, setMade] = useState<Made | null>(null);
  const goRef = useRef<HTMLDivElement>(null);
  // after a press, why it did not work stays in view with the button, also when that pushed them below the fold
  const bar = useRef<HTMLDivElement>(null);
  const pressed = useRef(false);
  useEffect(() => {
    if (busy) pressed.current = true;
    else if (pressed.current) bar.current?.scrollIntoView?.({ block: 'nearest' });
  }, [busy, told]);
  const notYetRef = useRef<HTMLDivElement>(null);
  const { why, line } = goWords(data, offline);
  const back = (to: HTMLDivElement | null) => focusNow(to?.querySelector('button') ?? null);

  if (writing) {
    return (
      <NotYet
        draft={draft}
        onText={(text) => setDraft((now) => ({ ...now, text }))}
        onSend={onNotYet}
        onMade={(one) => {
          setWriting(false);
          setMade(one);
          setDraft(newDraft());
        }}
        onCancel={() => {
          setWriting(false);
          window.setTimeout(() => back(notYetRef.current));
        }}
      />
    );
  }
  const off = offline ? NOT_CONNECTED : null;
  const notYetWhy = off ?? (data.canChange ? null : GO_RIGHT) ?? (busy ? onItsWay(data) : holdNotYet);
  const close = () => {
    setAsking(false);
    window.setTimeout(() => back(goRef.current));
  };
  // said while the new ticket is not in yet, with the bar under it
  const fresh = data.lines.some((l) => l.key === 'tickets' && l.ok) ? null : made;
  return (
    <div className="go-bar" ref={bar}>
      {failure}
      {fresh && (
        <div className="go-stack">
          <Note>
            {fresh.key} is in release {data.version}. The release runs again.
          </Note>
          <div className="go-row">
            <TextLink focus onClick={() => onOpenTicket(fresh.key)}>
              {fresh.title}
            </TextLink>
          </div>
        </div>
      )}
      <div className="go-row">
        <div className="go-go" ref={goRef}>
          <Button primary busy={busy} why={why} onClick={() => setAsking(true)}>
            Go, release {data.version}
          </Button>
        </div>
        <div className="go-not-yet" ref={notYetRef}>
          <Button why={notYetWhy} onClick={() => setWriting(true)}>
            Not yet
          </Button>
        </div>
      </div>
      <output className="go-why">{busy ? sendingWords(data) : line}</output>
      {asking && !why && (
        <Dialog
          title={`Go, release ${data.version}?`}
          onClose={close}
          buttons={
            <>
              <Button focus onClick={close}>
                Cancel
              </Button>
              <Button
                primary
                onClick={() => {
                  close();
                  onGo();
                }}
              >
                Go
              </Button>
            </>
          }
        >
          <p>{confirmWords(data)}</p>
        </Dialog>
      )}
    </div>
  );
}
