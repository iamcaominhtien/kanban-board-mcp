import { useEffect, useState } from 'react';
import { SHOWN_FOR_MS, useOutsideAis } from '../../api/outsideAis';
import { useOnline } from '../../hooks/useOnline';
import type { OutsideAi } from '../../types/outside';
import { hhmm, useNow } from '../ai/aiUi';
import { openSettingsAt } from '../aiteam/settingsLink';
import { LineIcon } from '../ui/LineIcon';
import css from './outside.module.css';
import { OutsideAvatar, OutsideName } from './OutsideName';
import { lastLine } from './words';

/** Ten minutes after its last call an AI is quiet. */
const AT_WORK_MS = 10 * 60 * 1000;

interface Props {
  projectId: string;
  onOpenTicket: (ticketId: string) => void;
}

/** The card of a question, in "Needs you" above: scrolled to, with the keyboard on its first answer. */
function goToQuestion(id: string, unfolded = false) {
  const card = document.querySelector<HTMLElement>(`[data-question="${CSS.escape(id)}"]`);
  if (!card) return;
  // the fourth and later questions stand as one line each: open it, then go to the card
  if (!unfolded && card.closest('[hidden]')) {
    document.querySelector<HTMLElement>(`[data-line="${CSS.escape(id)}"]`)?.click();
    window.setTimeout(() => goToQuestion(id, true));
    return;
  }
  card.scrollIntoView({ behavior: 'smooth', block: 'center' });
  card.querySelector<HTMLElement>('[data-option], input')?.focus({ preventScroll: true });
}

function Ticket({ ai, onOpenTicket }: { ai: OutsideAi; onOpenTicket: (ticketId: string) => void }) {
  const id = ai.ticketId;
  if (!id) return <span className={css.muted}>No ticket yet</span>;
  if (ai.ticketDeleted) return <span className={css.muted}>{id}, deleted</span>;
  return (
    <button type="button" className={css.ticket} onClick={() => onOpenTicket(id)}>
      {id} {ai.ticketTitle}
    </button>
  );
}

function State({ ai, now }: { ai: OutsideAi; now: number }) {
  if (ai.questionId) {
    const id = ai.questionId;
    return (
      <span className={css.state}>
        <span className={`${css.chip} ${css.warn}`}>Waits for your answer</span>
        <button type="button" className={css.answer} onClick={() => goToQuestion(id)}>
          Answer
        </button>
      </span>
    );
  }
  const atWork = now - new Date(ai.lastSeen).getTime() < AT_WORK_MS;
  if (!atWork) return <span className={css.chip}>Quiet</span>;
  return <span className={[css.chip, css.work].join(' ')}>At work</span>;
}

// only when nothing else has the focus: the button comes back after every failed poll
const takeFocus = (button: HTMLButtonElement | null) => {
  if (document.activeElement === document.body) button?.focus();
};

/** AI Team › AI from outside: the programs that called the board over MCP in the last 24 hours, and on what. */
export function OutsideList({ projectId, onOpenTicket }: Props) {
  const list = useOutsideAis(projectId);
  const online = useOnline();
  const now = useNow(15_000);
  // the time of the answer on screen, kept while the board cannot be reached
  const [saidAt, setSaidAt] = useState(0);
  useEffect(() => {
    if (list.dataUpdatedAt) setSaidAt(list.dataUpdatedAt);
  }, [list.dataUpdatedAt]);
  const lost = !online || (list.isError && !!list.data);
  const rows = (list.data ?? []).filter((ai) => now - new Date(ai.lastSeen).getTime() < SHOWN_FOR_MS);

  let body;
  if (!list.data && list.isError) {
    body = (
      <div className={`${css.note} ${css.failed}`} role="alert">
        <LineIcon name="warning" size={13} />
        <span className={css.grow}>Couldn't load the AIs from outside.</span>
        {/* the way to read it again is where the keyboard is */}
        <button type="button" className={css.link} ref={takeFocus} onClick={() => void list.refetch()}>
          Try again
        </button>
      </div>
    );
  } else if (!list.data) {
    body = (
      <div className={css.skeleton} aria-busy="true" data-testid="outside-loading">
        <span className={css.sr}>Loading</span>
        {[1, 2, 3].map((n) => (
          <div key={n} className={css.bar}>
            <i />
          </div>
        ))}
      </div>
    );
  } else if (!rows.length) {
    body = (
      <div className={css.empty}>
        <p>None in the last 24 hours. Claude Code and other tools show here once they call the board over MCP.</p>
        <button type="button" className={css.link} onClick={() => openSettingsAt({ page: 'integrations' })}>
          How to connect one
        </button>
      </div>
    );
  } else {
    body = (
      <ul className={css.rows}>
        {rows.map((ai) => (
          <li key={ai.id} className={css.row} data-testid="outside-row">
            <OutsideAvatar />
            <div className={css.grow}>
              <OutsideName label={ai.label} />
            </div>
            <div className={css.grow}>
              <div>
                <Ticket ai={ai} onOpenTicket={onOpenTicket} />
              </div>
              <span className={css.muted}>{lastLine(ai, now)}</span>
            </div>
            <State ai={ai} now={now} />
          </li>
        ))}
      </ul>
    );
  }

  return (
    <section className={`${css.scope} ${css.window}`} data-testid="outside-list">
      <div className={css.head}>
        <h2>AI from outside</h2>
        {rows.length > 0 && <span className={css.muted}>{rows.length}</span>}
      </div>
      {lost && saidAt > 0 && (
        <output className={css.note}>
          <LineIcon name="warning" size={13} />
          <span className={css.grow}>
            Not connected. This is what the board last said, at {hhmm(new Date(saidAt).toISOString())}.
          </span>
        </output>
      )}
      {body}
    </section>
  );
}
