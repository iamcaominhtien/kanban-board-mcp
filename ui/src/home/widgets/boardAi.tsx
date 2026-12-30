/**
 * "Board AI": one field that asks in the app's Board AI panel. Where the board has the page of the day
 * (`GET /api/projects/{id}/board-ai`), it also shows its first line and how much needs a yes.
 */
import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import { client } from '../../api/client';
import type { HomeSnapshot } from '../types';
import { short } from './format';
import { RINGS_AI } from './moreArt';
import { Drawn } from '../paint/drawings';
import type { WidgetProps } from './types';
import { useFocusBack } from './useFocusBack';
import { Art, Empty, Frame, Head } from './Widget';

/** The longest question the field takes. */
const MOST = 2000;

interface Day {
  line: string;
  needsYes: number;
}

interface Read {
  day?: { text?: unknown };
  needsYes?: { total?: unknown };
}

const dayOf = ({ day, needsYes }: Read): Day => ({
  line: typeof day?.text === 'string' ? (day.text.split('\n').find((l) => l.trim()) ?? '') : '',
  needsYes: typeof needsYes?.total === 'number' ? needsYes.total : 0,
});

/** The page of the day, read again with every new answer of Home; `null` where the board has none. */
function useDay(snapshot: HomeSnapshot | null): Day | null {
  const project = snapshot?.project?.id;
  const [read, setRead] = useState<{ project: string; day: Day } | null>(null);
  useEffect(() => {
    if (!project) return undefined;
    let live = true;
    client
      .get<Read>(`/api/projects/${project}/board-ai`, { timeout: 5000 })
      .then(({ data }) => live && setRead({ project, day: dayOf(data ?? {}) }))
      // no such page, or no answer: nothing old is shown as new
      .catch(() => live && setRead(null));
    return () => {
      live = false;
    };
  }, [project, snapshot]);
  return read && read.project === project ? read.day : null;
}

interface FieldProps {
  off: boolean;
  onSend: (text: string) => void;
  onClose: () => void;
}

function Field({ off, onSend, onClose }: FieldProps) {
  const [text, setText] = useState('');
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    input.current?.focus();
  }, []);
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (text.trim()) onSend(text.trim());
  };
  const escape = (e: KeyboardEvent) => {
    if (e.key !== 'Escape') return;
    e.preventDefault();
    onClose();
  };
  return (
    <form className="field-row" onSubmit={submit}>
      <input
        ref={input}
        className="wg-ask-field wg-over"
        aria-label="Ask about this board"
        value={text}
        maxLength={MOST}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={escape}
      />
      <span className="wg-btns">
        <button type="submit" className="an" disabled={off} onKeyDown={escape}>
          Send
        </button>
      </span>
    </form>
  );
}

/** Asking Board AI from Home, and what it has for today. */
export function BoardAi(props: WidgetProps) {
  const { snapshot, off, ask } = props;
  const day = useDay(snapshot);
  const [asking, setAsking] = useState(false);
  const focusBack = useFocusBack('button.wg-ask-field');
  const project = snapshot?.project;
  const ready = Boolean(snapshot?.boardAi?.ready);
  const close = () => {
    focusBack();
    setAsking(false);
  };
  const send = (text: string) => {
    if (!project || off) return;
    ask({ command: 'ask-board-ai', project: project.id, text });
    close();
  };
  const openPanel = () => project && ask({ command: 'open-board-ai', project: project.id });
  const yes = day?.needsYes ?? 0;
  return (
    <Frame
      {...props}
      id="board_ai"
      name="Board AI"
      tone="cypress"
      what="Board AI"
      empty={!ready}
      onOpen={ready && !asking ? openPanel : undefined}
      openLabel="Open Board AI"
    >
      {ready ? (
        <>
          {/* the count stands where the rings are */}
          {yes === 0 && (
            <Art size="2x1">
              <Drawn own={RINGS_AI} paint={(d) => d.big(258, 32, 31, 'help')} />
            </Art>
          )}
          {yes > 0 ? (
            <h2 className="wg-h">
              <span>Board AI</span>
              <button type="button" className="wg-link wg-over" disabled={off} onClick={openPanel}>
                {short(yes)} {yes === 1 ? 'needs' : 'need'} your yes
              </button>
            </h2>
          ) : (
            <Head>Board AI</Head>
          )}
          {day?.line && !asking && (
            <span className={`wg-b b-19 up-8 w-215${yes > 0 ? ' wg-b-one' : ''}`}>{day.line}</span>
          )}
          {asking ? (
            <Field key={project?.id} off={off} onSend={send} onClose={close} />
          ) : (
            <button type="button" className="wg-ask-field wg-over" disabled={off} onClick={() => setAsking(true)}>
              Ask about this board
            </button>
          )}
        </>
      ) : (
        <Empty title="Board AI" words="No AI account is connected." />
      )}
    </Frame>
  );
}
