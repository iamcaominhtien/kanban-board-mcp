import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useRelease } from '../../../api/aiReleases';
import { useProject } from '../../../api/projects';
import { useMembers } from '../../../api/members';
import type { Ticket } from '../../../types';
import { MarkdownRenderer } from '../../MarkdownRenderer';
import { LineIcon } from '../../ui/LineIcon';
import page from '../../StoryPage.module.css';
import { dayWords } from './releaseLogic';
import { ReleaseView } from './ReleaseView';
import { Menu } from './releaseParts';

const STATUS_WORDS: Record<string, string> = {
  backlog: 'Backlog',
  todo: 'To do',
  'in-progress': 'In progress',
  review: 'Review',
  testing: 'Testing',
  done: 'Done',
  wont_do: "Won't do",
};

const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

function SideLine({ label, value }: Readonly<{ label: string; value: string }>) {
  return (
    <div>
      <span className="rl-form-label">{label}</span>
      <p>{value}</p>
    </div>
  );
}

/** The goal of the release as its goal page has it, the notes of its ticket, and the criteria. */
function Goal({ ticket }: Readonly<{ ticket: Ticket }>) {
  const goal = useRelease(ticket.id).data?.goal?.goal;
  return (
    <>
      <section>
        <h2 className="rl-caps">Goal</h2>
        {goal && <p className="rl-goal">{goal}</p>}
        {ticket.description.trim() ? (
          <div className="rl-goal">
            <MarkdownRenderer>{ticket.description}</MarkdownRenderer>
          </div>
        ) : (
          !goal && <p className="rl-muted">No goal written yet.</p>
        )}
      </section>
      <section>
        <h2 className="rl-caps">Acceptance criteria</h2>
        {ticket.acceptanceCriteria.length === 0 && <p className="rl-muted">None yet.</p>}
        {ticket.acceptanceCriteria.map((c) => (
          <p key={c.id}>{c.text}</p>
        ))}
      </section>
    </>
  );
}

interface ReleaseFrameProps {
  ticket: Ticket;
  onClose: () => void;
  /** "Open as ticket": the ordinary ticket window, where the title and the goal are changed. */
  onOpenAsTicket: () => void;
  children: ReactNode;
}

/** The frame a release's pages share: where it sits, the menu, and Esc to leave. */
export function ReleaseFrame({ ticket, onClose, onOpenAsTicket, children }: Readonly<ReleaseFrameProps>) {
  const project = useProject(ticket.projectId);
  const [menuOpen, setMenuOpen] = useState(false);
  const more = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !e.defaultPrevented) onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  const closeMenu = () => {
    setMenuOpen(false);
    more.current?.focus();
  };
  return (
    <div className={page.page} role="dialog" aria-label={`Release ${ticket.id}`} data-testid="release-page">
      <nav className={page.crumb} aria-label="Where you are">
        <button type="button" onClick={onClose}>
          {project.data?.name ?? 'Project'}
        </button>
        <LineIcon name="chevronRight" size={13} color="#9AA8A0" />
        <button type="button" onClick={onClose}>
          Board
        </button>
        <LineIcon name="chevronRight" size={13} color="#9AA8A0" />
        <b>
          <span className={page.mono}>{ticket.id}</span>
        </b>
        <span style={{ flex: 1 }} />
        <span className="rl" style={{ position: 'relative' }}>
          <button
            type="button"
            className="rl-icon-btn"
            ref={more}
            aria-label="More"
            aria-haspopup="menu"
            aria-expanded={menuOpen}
            data-testid="release-page-more"
            onMouseDown={(e) => menuOpen && e.stopPropagation()}
            onClick={() => (menuOpen ? closeMenu() : setMenuOpen(true))}
          >
            <LineIcon name="more" size={16} />
          </button>
          {menuOpen && (
            <Menu
              onClose={closeMenu}
              items={[
                {
                  key: 'ticket',
                  text: 'Open as ticket',
                  small: 'Change its title, goal and criteria',
                  onChoose: onOpenAsTicket,
                },
              ]}
            />
          )}
        </span>
      </nav>
      {children}
    </div>
  );
}

interface ReleasePageProps {
  ticket: Ticket;
  allTickets?: Ticket[];
  onClose: () => void;
  onOpenTicket: (key: string) => void;
  onOpenAsTicket: () => void;
  /** The links to the other pages of the release, and what else stands above it. */
  nav?: ReactNode;
}

/** A release as a page in the app, in the frame of the page of a story: where it sits, and the release itself. */
export function ReleasePage({
  ticket,
  allTickets = [],
  onClose,
  onOpenTicket,
  onOpenAsTicket,
  nav,
}: Readonly<ReleasePageProps>) {
  const members = useMembers(ticket.projectId);
  const assignee = members.data?.find((m) => m.id === ticket.assignee)?.name ?? 'Unassigned';

  return (
    <ReleaseFrame ticket={ticket} onClose={onClose} onOpenAsTicket={onOpenAsTicket}>
      <div className="rl-scroll">
        {nav}
        <ReleaseView
          ticket={ticket}
          allTickets={allTickets}
          onOpenTicket={onOpenTicket}
          side={
            <aside className="rl-stack" aria-label="Details">
              <SideLine label="Status" value={STATUS_WORDS[ticket.status] ?? ticket.status} />
              <SideLine label="Priority" value={capital(ticket.priority)} />
              <SideLine label="Assignee" value={assignee} />
              <SideLine label="Created" value={dayWords(ticket.createdAt)} />
            </aside>
          }
        >
          <Goal ticket={ticket} />
        </ReleaseView>
      </div>
    </ReleaseFrame>
  );
}
