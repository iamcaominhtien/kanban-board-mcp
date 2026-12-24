/**
 * The three cards of a promoted ticket's right-hand column (design idea-promote-migration D): where it came from,
 * what to check before closing, and the drawings and pictures of the idea.
 */
import { useRef, type ReactNode } from 'react';
import { ideaRuleError, useCreateTestTicket, useIdeaForTicket } from '../../api/ideas';
import { resolveOrigin } from '../../api/resolveOrigin';
import type { IdeaAttachment, IdeaForTicket, IdeaToCheck } from '../../types/idea';
import type { Ticket } from '../../types';
import { canvasRefOf } from '../canvas/canvasRefs';
import { useCanvas } from '../canvas/CanvasContext';
import { useDiagrams } from '../diagrams/DiagramsContext';
import { useSketch } from '../sketch/SketchContext';
import { usePreview } from '../preview/PreviewContext';
import { useToast } from '../Toast';
import { BulbIcon } from './ideaShared';
import { summaryOf, useIdeaLinks } from './ideaLinks';
import './ideas.css';

type FromIdea = NonNullable<IdeaForTicket['fromIdea']>;

/** The statuses as the board's column headings write them. */
const STATUS_WORDS: Record<string, string> = {
  backlog: 'Backlog',
  todo: 'To do',
  'in-progress': 'In progress',
  review: 'Review',
  testing: 'Testing',
  done: 'Done',
  wont_do: "Won't do",
};

/** What an assumption answered since the ticket was made reads as. */
const ANSWERED: Partial<Record<IdeaToCheck['status'], string>> = { validated: 'Validated', disproved: 'Disproved' };

function Stroke({ d, size = 14, color = 'currentColor' }: { d: string; size?: number; color?: string }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke={color}
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      style={{ flexShrink: 0 }}
    >
      <path d={d} />
    </svg>
  );
}

const ICONS = {
  arrow: 'M5 19L19 5M10 5h9v9',
  log: 'M6 3h12v18H6zM9 8h6M9 12h6M9 16h3',
  activity: 'M4 12a8 8 0 1 0 2.5-5.8M4 4v4h4M12 8v4l3 2',
};

const KINDS: Record<IdeaAttachment['kind'], { name: string; color: string; icon: string }> = {
  sketch: {
    name: 'Sketch',
    color: '#5B3AA6',
    icon: 'M20 4c-5 1-9 5-10 9l2 2c4-1 8-5 8-11zM10 13c-3 0-5 2-5 5 0 1.5-1 2-2 2 3 2 9 1 9-4',
  },
  diagram: {
    name: 'Diagram',
    color: '#0E7490',
    icon: 'M3 3h8v8H3zM17 3a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM12 14l5 7H7z',
  },
  canvas: { name: 'Canvas', color: '#244E78', icon: 'M3 4h8v7H3zM13 4h8v10h-8zM3 13h8v7H3z' },
  picture: { name: 'Picture', color: '#5B6B60', icon: 'M3 4h18v16H3zM4 18l5-5 4 4 3-3 4 4M9 9.5h.01' },
};

/**
 * Where the ticket came from, with links into the idea, what was still open when it was made, and what the idea drew.
 * Nothing is drawn for a ticket no idea made, and a card with nothing to say is left out.
 * @param props.ticket - The ticket being viewed.
 * @param props.onToggle - Tick or untick an item of the ticket's checklist.
 */
export function IdeaRail({
  ticket,
  onToggle,
}: {
  ticket: Pick<Ticket, 'id' | 'fromIdeaId' | 'subTasks'>;
  onToggle: (itemId: string) => void;
}) {
  const q = useIdeaForTicket(ticket.fromIdeaId ? ticket.id : '');
  const idea = q.data?.fromIdea;
  if (!ticket.fromIdeaId || !idea) return null;
  return (
    <div className="is-root is-rail">
      <StartedAsIdea idea={idea} />
      {(idea.toCheck?.length ?? 0) > 0 && <ToCheck idea={idea} ticket={ticket} onToggle={onToggle} />}
      {(idea.attachments?.length ?? 0) > 0 && <Attachments items={idea.attachments} />}
    </div>
  );
}

function StartedAsIdea({ idea }: { idea: FromIdea }) {
  const { openIdea } = useIdeaLinks();
  // "first" is what was checked before the ticket was made; once that changes, the line says what is true now
  const first = idea.assumptionsChecked === idea.checkedFirst ? ' first' : '';
  const checked = idea.assumptionsTotal
    ? `${idea.assumptionsChecked} of ${idea.assumptionsTotal} assumptions checked${first}`
    : '';
  const summary = summaryOf(idea.votes, checked);
  const button = (icon: string, label: ReactNode, tab?: string) => (
    <button type="button" className="is-btn is-btn-sm" onClick={() => openIdea(idea.id, tab)}>
      <Stroke d={icon} />
      {label}
    </button>
  );
  return (
    <section className="is-rail-card is-from-idea" aria-label="Started as an idea" data-testid="started-as-idea">
      <div className="is-from-head">
        <BulbIcon size={15} />
        <b>Started as an idea</b>
        <span className="is-muted is-mono">{idea.id}</span>
      </div>
      <div className="is-rail-title">{idea.title}</div>
      {summary && <div className="is-muted">{summary}</div>}
      <div className="is-links">
        {button(ICONS.arrow, 'Open the idea')}
        {button(ICONS.log, `Idea log (${idea.logCount})`, 'log')}
        {button(ICONS.activity, 'Idea activity', 'activity')}
      </div>
    </section>
  );
}

function ToCheck({
  idea,
  ticket,
  onToggle,
}: {
  idea: FromIdea;
  ticket: Pick<Ticket, 'id' | 'subTasks'>;
  onToggle: (itemId: string) => void;
}) {
  const { openTicket } = useIdeaLinks();
  const toast = useToast();
  const create = useCreateTestTicket();
  const creating = useRef(false);
  // the ticket's own checklist says what is ticked, so the card, the checklist and the board's count agree
  const items = new Map((ticket.subTasks ?? []).map((s) => [s.id, s.done]));
  const rows = idea.toCheck.map((row) => {
    const itemId = row.checklistItemId && items.has(row.checklistItemId) ? row.checklistItemId : null;
    return { ...row, itemId, done: itemId ? items.get(itemId)! : false };
  });

  async function createTest(assumptionId: string) {
    if (creating.current) return;
    creating.current = true;
    try {
      const made = await create.mutateAsync({ id: idea.id, assumptionId });
      toast.success(`Created ${made.ticket.id}`, 'It tests this assumption.', 6000, {
        label: 'Open ticket',
        onClick: () => openTicket(made.ticket.id),
      });
    } catch (e) {
      toast.error('Could not create the test', ideaRuleError(e).message);
    } finally {
      creating.current = false;
    }
  }

  return (
    <section className="is-rail-card" aria-label="To check before closing" data-testid="to-check">
      <div className="is-rail-head">
        <b>To check before closing</b>
        <span className="is-muted">
          {rows.filter((r) => r.done).length} of {rows.length}
        </span>
      </div>
      {rows.map((row) => (
        <div key={row.assumptionId} className="is-check-item">
          <input
            type="checkbox"
            checked={row.done}
            disabled={!row.itemId}
            title={row.itemId ? undefined : 'Not in this ticket’s checklist'}
            aria-label={row.text}
            onChange={() => row.itemId && onToggle(row.itemId)}
          />
          <div className="is-check-text">
            {row.text}
            <div className="is-muted">
              {row.test ? (
                <>
                  Test{' '}
                  <button type="button" className="is-link is-mono" onClick={() => openTicket(row.test!.id)}>
                    {row.test.id}
                  </button>{' '}
                  · {STATUS_WORDS[row.test.status] ?? row.test.status}
                </>
              ) : (
                <>
                  No test yet
                  {idea.canEdit && !ANSWERED[row.status] && (
                    <>
                      {' · '}
                      <button
                        type="button"
                        className="is-link"
                        disabled={create.isPending}
                        onClick={() => void createTest(row.assumptionId)}
                      >
                        Create a test ticket
                      </button>
                    </>
                  )}
                </>
              )}
              {ANSWERED[row.status] && ` · ${ANSWERED[row.status]}`}
            </div>
          </div>
        </div>
      ))}
    </section>
  );
}

function Attachments({ items }: { items: IdeaAttachment[] }) {
  const sketch = useSketch();
  const diagrams = useDiagrams();
  const canvas = useCanvas();
  const preview = usePreview();

  function open(item: IdeaAttachment) {
    const id = item.ref.slice(item.ref.indexOf(':') + 1);
    if (item.kind === 'sketch') sketch.openViewer({ id, title: item.title });
    else if (item.kind === 'diagram') diagrams?.openViewer({ id, label: item.title, version: 0 });
    else if (item.kind === 'canvas') {
      const ref = canvasRefOf(item.ref);
      if (ref) canvas.openViewer({ id: ref.id, boardId: ref.boardId, pageId: ref.pageId });
    } else {
      // the viewer decides how to open a file by the extension of its name
      const file = decodeURIComponent(item.ref.split(/[?&]path=/)[1]?.split('&')[0] ?? item.ref.split(/[?#]/)[0]);
      const extension = /\.\w+$/.exec(file)?.[0] ?? '';
      const name = item.title.toLowerCase().endsWith(extension.toLowerCase()) ? item.title : item.title + extension;
      const src = item.ref.startsWith('/') ? `${resolveOrigin()}${item.ref}` : item.ref;
      preview.open([{ id: item.ref, name, src }]);
    }
  }

  return (
    <section className="is-rail-card" aria-label="Attachments from the idea" data-testid="idea-attachments">
      <b>Attachments from the idea</b>
      {items.map((item) => (
        <button key={item.ref} type="button" className="is-rail-file" onClick={() => open(item)}>
          <Stroke d={KINDS[item.kind].icon} color={KINDS[item.kind].color} />
          <span className="is-rail-file-name" title={item.title}>
            {item.title}
          </span>
          <span className="is-muted">{KINDS[item.kind].name}</span>
        </button>
      ))}
    </section>
  );
}
