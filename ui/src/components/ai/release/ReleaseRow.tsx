/** One ticket of a release: its state, why it is so, and what a person can do with it. */
import { useRef, useState, type ReactNode } from 'react';
import type { ReleaseTicket } from '../../../types/aiReleases';
import { LineIcon } from '../../ui/LineIcon';
import { Fold } from '../code/checksMotion';
import { STAYS, STOP_FIRST, type RowAction, type RowView } from './releaseLogic';
import { Button, Menu, Note, StateChip, TextLink, type MenuItem } from './releaseParts';

const ACTION_WORDS: Record<RowAction, string> = {
  again: 'Try once more',
  leave: 'Leave it for later',
  accept: 'Accept anyway',
};

/** Why the last action with this ticket failed; `again` does it once more. */
export interface RowProblem {
  text: string;
  again?: () => void;
}

/** What changed in the list a moment ago. */
export type JustNow = 'added' | 'changed';

export interface RowProps {
  ticket: ReleaseTicket;
  view: RowView;
  justNow: JustNow | null;
  problem: RowProblem | null;
  /** The board's question about the ticket; it stands in the place of the buttons. */
  question?: ReactNode;
  onOpen: () => void;
  onAnswer: () => void;
  onAction: (action: RowAction) => void;
}

function Reason({ view }: Readonly<{ view: RowView }>) {
  const [first, ...rest] = view.say;
  return (
    <>
      {first && <p>{first}</p>}
      {view.list.length > 0 && (
        <ul className="rl-missing">
          {view.list.map((line) => (
            <li key={line}>{line}</li>
          ))}
        </ul>
      )}
      {rest.map((line) => (
        <p key={line}>{line}</p>
      ))}
      {view.quote && <p>“{view.quote}”</p>}
    </>
  );
}

function More({ view, justNow, problem, question, onAnswer, onAction }: Readonly<Omit<RowProps, 'ticket' | 'onOpen'>>) {
  return (
    <div className="rl-more">
      {justNow && <p>{justNow === 'added' ? 'Added just now' : 'Changed just now'}</p>}
      {view.asks && (
        <div className="rl-line">
          <StateChip chip={{ text: 'Waits for your answer', tone: 'warn' }} mark="asks" />
          <Button small onClick={onAnswer}>
            Answer
          </Button>
        </div>
      )}
      <Reason view={view} />
      {question && <div className="rl-asked">{question}</div>}
      {!question && view.acts.length > 0 && (
        <div className="rl-acts">
          {view.acts.map(({ action, why }) => (
            <Button
              key={action}
              small
              icon={action === 'again' ? 'undo' : undefined}
              why={why}
              onClick={() => onAction(action)}
            >
              {ACTION_WORDS[action]}
            </Button>
          ))}
        </div>
      )}
      {!question && view.hint && <p>{view.hint}</p>}
      {problem && (
        <Note
          tone="bad"
          action={
            problem.again && (
              <TextLink focus onClick={problem.again}>
                Try again
              </TextLink>
            )
          }
        >
          {problem.text}
        </Note>
      )}
    </div>
  );
}

/** More, with its menu. The focus goes back to the button when the menu closes. */
function RowMenu({
  ticketKey,
  view,
  onAction,
}: Readonly<{ ticketKey: string; view: RowView; onAction: (action: RowAction) => void }>) {
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const close = () => {
    setOpen(false);
    button.current?.focus();
  };
  const choose = (action: RowAction) => {
    close();
    onAction(action);
  };
  const items: MenuItem[] = view.menu.map(({ action, why }) =>
    action === 'accept'
      ? { key: action, text: 'Accept anyway', onChoose: () => choose('accept') }
      : { key: action, text: 'Move out', small: why ? STOP_FIRST : STAYS, off: !!why, onChoose: () => choose('leave') },
  );
  return (
    <>
      <button
        type="button"
        className="rl-icon-btn"
        ref={button}
        aria-label={`More for ${ticketKey}`}
        aria-haspopup="menu"
        aria-expanded={open}
        // the press that closes the menu beside it must not open it again
        onMouseDown={(e) => open && e.stopPropagation()}
        onClick={() => (open ? close() : setOpen(true))}
      >
        <LineIcon name="more" size={16} />
      </button>
      {open && <Menu items={items} onClose={close} />}
    </>
  );
}

/** One ticket in the list of a release. */
export function ReleaseRow(props: Readonly<RowProps>) {
  const { ticket, view, justNow, problem, onOpen, onAction } = props;
  let title: ReactNode = (
    <button type="button" className="rl-title-link" data-row-title={ticket.key} onClick={onOpen}>
      {ticket.title}
    </button>
  );
  if (ticket.deleted) {
    const words = ticket.state === 'in' ? 'Deleted. Its code is in the release.' : 'Deleted';
    title = (
      <span className="rl-muted" data-row-title={ticket.key} tabIndex={-1}>
        {words}
      </span>
    );
  }
  const hasMore =
    !!justNow ||
    !!problem ||
    !!props.question ||
    view.asks ||
    view.say.length > 0 ||
    view.list.length > 0 ||
    view.acts.length > 0 ||
    !!view.quote;
  const fresh = justNow ? ` rl-ticket-${justNow}` : '';
  return (
    <li className={`rl-ticket${fresh}`} data-row={ticket.key} data-state={ticket.state}>
      <span className="rl-mono rl-muted">{ticket.key}</span>
      <span className="rl-ticket-name">{title}</span>
      <span className="rl-ticket-side">
        <StateChip chip={view.chip} mark={view.mark} />
        {view.menu.length > 0 ? (
          <RowMenu ticketKey={ticket.key} view={view} onAction={onAction} />
        ) : (
          <span className="rl-ticket-gap" />
        )}
      </span>
      <Fold show={hasMore}>
        <More {...props} />
      </Fold>
    </li>
  );
}
