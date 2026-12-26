import { Fragment, useEffect, useRef, useState } from 'react';
import {
  ideaRuleError,
  useAddAssumption,
  useAddEvidence,
  useCreateTestTicket,
  useDeleteAssumption,
  useDeleteEvidence,
  useEditAssumption,
} from '../../api/ideas';
import { useTicket } from '../../api/tickets';
import type { AssumptionImpact, AssumptionState, Idea, IdeaAssumption, IdeaEvidence } from '../../types/idea';
import { useToast } from '../Toast';
import { ageLabel } from './ideaShared';
import { AddEvidence, hasEvidenceDraft } from './AddEvidence';
import { AssumptionInput, refusedKey } from './AssumptionInput';
import { RowMenu } from './RowMenu';
import { hasDraft } from './useDraft';
import { TicketPicker } from './TicketPicker';
import { TicketChip, TicketMiniCard } from './ideaCards';
import {
  beliefText,
  EVIDENCE_TYPES,
  evidenceSummary,
  evidenceTitle,
  evidenceType,
  IMPACT_NAMES,
  isGone,
  STATE_NAMES,
} from './evidence';
import { useOpenEvidence, type EvidenceTarget } from './useOpenEvidence';
import { LineIcon } from '../ui/LineIcon';
import { MenuSelect } from '../ui/MenuSelect';
import { useIdeaAiStatus } from '../../api/ideaAi';
import { IdeaIcon } from './ideaIcons';
import { absoluteTime } from '../../utils/relativeTime';

const IMPACTS: AssumptionImpact[] = ['high', 'medium', 'low'];
const STATES: AssumptionState[] = ['untested', 'testing', 'validated', 'disproved'];

/** An assumption's id, or `new` for the field that adds one. */
export interface AssumptionFocus {
  id: string;
}

interface Props {
  idea: Idea;
  readOnly: boolean;
  onOpenTicket: (id: string) => void;
  /** Show another tab of the idea: where a comment or a log entry kept as evidence is. */
  onOpenTab: (tab: 'comments' | 'log') => void;
  /** The project a ticket key belongs to. */
  ticketProject: (key: string) => string | undefined;
  /** Where to put the reader: the row of an assumption, opened and in view, or the field for a new one. A new object
   * asks again, also for the same place. */
  focus?: AssumptionFocus | null;
  /** Open Shape with AI to draft assumptions (shown while AI help is on). */
  onSuggest?: () => void;
}

/** "Suggest with AI": opens Shape with AI; nothing is drawn while AI help is off for the idea's project. */
function SuggestButton({
  projectId,
  onClick,
  plain,
}: {
  projectId: string | null;
  onClick?: () => void;
  /** Without the purple of the AI buttons (the no-assumptions card). */
  plain?: boolean;
}) {
  const status = useIdeaAiStatus(projectId).data;
  if (!onClick || !status || status.state === 'off') return null;
  return (
    <button
      type="button"
      className={`is-btn is-btn-sm${plain ? '' : ' is-btn-ai'}`}
      onClick={onClick}
      data-testid="suggest-assumptions"
    >
      <IdeaIcon name="sparkle" size={13} />
      Suggest with AI
    </button>
  );
}

/**
 * The card of an idea with no assumptions: what to write, and the two ways to start.
 * @param props.onAdd - Go to the field that adds one; left out where that field is already in view.
 * @param props.readOnly - For someone who may only read: no button is drawn.
 */
export function NoAssumptions({
  projectId,
  readOnly,
  onAdd,
  onSuggest,
}: {
  projectId: string | null;
  readOnly: boolean;
  onAdd?: () => void;
  onSuggest?: () => void;
}) {
  return (
    <div className="is-no-assumptions" data-testid="no-assumptions">
      <div>
        No assumptions yet. Write what must be true for this to work. Readiness stays <b>Not started</b> until you do.
      </div>
      {!readOnly && (
        <div className="is-no-assumptions-actions">
          {onAdd && (
            <button type="button" className="is-btn is-btn-sm" onClick={onAdd}>
              Add an assumption
            </button>
          )}
          <SuggestButton plain projectId={projectId} onClick={onSuggest} />
        </div>
      )}
    </div>
  );
}

/** Impact or status as a coloured pill: a button that opens a menu, or only the pill for someone who may not change it. */
function Pill<T extends string>({
  label,
  value,
  options,
  names,
  tone,
  dots = false,
  readOnly,
  onChange,
}: {
  label: string;
  value: T;
  options: T[];
  names: Record<T, string>;
  /** The class that colours a value: `is-<tone>-<value>`. */
  tone: string;
  /** Draw a dot of the value's colour before its name. */
  dots?: boolean;
  readOnly: boolean;
  onChange: (value: T) => void;
}) {
  const dot = (v: T) => (dots ? <span className={`is-dot is-dot-${v}`} aria-hidden="true" /> : undefined);
  const colour = `is-pill is-${tone}-${value}`;
  if (readOnly)
    return (
      <span className={colour}>
        {dot(value)}
        {names[value]}
      </span>
    );
  return (
    <MenuSelect
      variant="chip"
      className={colour}
      label={label}
      value={value}
      icon={dot(value)}
      menuWidth={160}
      options={options.map((v) => ({ value: v, label: names[v], icon: dot(v) }))}
      onChange={onChange}
    />
  );
}

/** "What must be true": each assumption says how bad it is if wrong, what proof exists and how it is being tested. */
export function IdeaAssumptions({ idea, readOnly, onOpenTicket, onOpenTab, ticketProject, focus, onSuggest }: Props) {
  const toast = useToast();
  const add = useAddAssumption();
  const edit = useEditAssumption();
  const del = useDeleteAssumption();
  const test = useCreateTestTicket();
  // what was being written when the tab was left is shown again
  const newKey = `assumption:${idea.id}`;
  const [adding, setAdding] = useState(() => !readOnly && (hasDraft(newKey) || hasDraft(refusedKey(newKey))));
  const [openId, setOpenId] = useState<string | null>(
    () => (!readOnly && idea.assumptions.find((a) => hasEvidenceDraft(idea.id, a.id))?.id) || null,
  );
  // every row with a half-written note opens again, not only the first
  const [halfWritten, setHalfWritten] = useState<string[]>(() =>
    readOnly ? [] : idea.assumptions.filter((a) => hasEvidenceDraft(idea.id, a.id)).map((a) => a.id),
  );
  // set at the first click: a second one can come before the button is drawn as disabled
  const creating = useRef(false);
  const editKey = (id: string) => `assumption:${idea.id}:${id}`;
  const [editingId, setEditingId] = useState<string | null>(
    () => (!readOnly && idea.assumptions.find((a) => hasDraft(editKey(a.id)))?.id) || null,
  );
  const root = useRef<HTMLDivElement>(null);
  // where the focus goes once the row or the field that had it is gone
  const [refocus, setRefocus] = useState<string | null>(null);

  useEffect(() => {
    if (!focus) return;
    if (focus.id === 'new') {
      setAdding(true);
      return;
    }
    setOpenId(focus.id);
    const row = root.current?.querySelector<HTMLElement>(`[data-testid="assumption-${CSS.escape(focus.id)}"]`);
    row?.querySelector<HTMLElement>('button[aria-expanded]')?.focus({ preventScroll: true });
    row?.scrollIntoView({ block: 'center' });
  }, [focus]);

  useEffect(() => {
    if (!refocus) return;
    root.current?.querySelector<HTMLElement>(refocus)?.focus();
    setRefocus(null);
  }, [refocus]);

  const fail = (title: string) => (e: unknown) => toast.error(title, ideaRuleError(e).message);
  const change = (a: IdeaAssumption, what: { impact?: AssumptionImpact; status?: AssumptionState }) =>
    edit.mutate(
      { id: idea.id, assumptionId: a.id, ...what },
      { onError: fail(`Could not change the ${what.impact ? 'impact' : 'status'}`) },
    );

  async function createTest(a: IdeaAssumption) {
    if (creating.current) return;
    creating.current = true;
    try {
      const res = await test.mutateAsync({ id: idea.id, assumptionId: a.id });
      toast.success(
        `Created ${res.ticket.id}`,
        'It tests this assumption. When it is Done you are asked what it showed.',
        6000,
        {
          label: 'Open ticket',
          onClick: () => onOpenTicket(res.ticket.id),
        },
      );
    } catch (e) {
      fail('Could not create the test')(e);
    } finally {
      creating.current = false;
    }
  }

  async function linkTest(a: IdeaAssumption, ticketId: string | null): Promise<boolean> {
    try {
      await edit.mutateAsync({ id: idea.id, assumptionId: a.id, testTicketId: ticketId });
      if (!ticketId)
        toast.info(
          `Unlinked ${a.testTicketId}`,
          a.state === 'testing' ? 'The assumption stays Testing until you change its status.' : 'The ticket is kept.',
        );
      return true;
    } catch (e) {
      fail(ticketId ? 'Could not link the ticket' : 'Could not unlink the ticket')(e);
      return false;
    }
  }

  function remove(a: IdeaAssumption) {
    const proof = evidenceSummary(a.evidence);
    const own = a.evidence.some((e) => ['note', 'link', 'file'].includes(e.kind));
    const files = own ? ', with the notes, links and files in it' : '';
    const lost = proof ? ` and its list of evidence (${proof})${files}` : '';
    const kept = [
      a.testTicketId && `the ticket ${a.testTicketId}`,
      proof && 'the comments, tickets and drawings it points to',
    ].filter(Boolean);
    const stay = kept.length
      ? `\n\nThis cannot be undone. Kept: ${kept.join(', and ')}.`
      : '\n\nThis cannot be undone.';
    if (!window.confirm(`Delete “We believe ${beliefText(a.text)}”${lost}?${stay}`)) return;
    del.mutate(
      { id: idea.id, assumptionId: a.id },
      {
        onSuccess: () => {
          setOpenId((id) => (id === a.id ? null : id));
          setRefocus('[data-add-assumption]');
        },
        onError: fail('Could not delete'),
      },
    );
  }

  const none = idea.assumptions.length === 0;
  const addField = (
    <AssumptionInput
      label="New assumption"
      draftKey={newKey}
      saveLabel="Add"
      onSave={(text) => add.mutateAsync({ id: idea.id, text })}
      onLost={(text, reason) => toast.error('An assumption was not added', `“${text}”: ${reason}`, 20000)}
      onClose={() => {
        setAdding(false);
        setRefocus('[data-add-assumption]');
      }}
    />
  );
  return (
    <div ref={root} className="is-assumptions" data-testid="assumptions-tab">
      {/* one box for both cases: the field for a new one keeps its place, and what is typed in it, when the first
          assumption turns the card into the table */}
      <div className={none ? undefined : 'is-atable-box'}>
        {none ? (
          <NoAssumptions
            projectId={idea.projectId}
            readOnly={readOnly}
            onAdd={adding ? undefined : () => setAdding(true)}
            onSuggest={onSuggest}
          />
        ) : (
          <table className="is-table is-atable">
            <thead>
              <tr>
                <th>Assumption</th>
                <th>Impact if wrong</th>
                <th>Status</th>
                <th>Evidence and test</th>
                <th aria-label="Open" />
              </tr>
            </thead>
            {idea.assumptions.map((a) => {
              const open = openId === a.id || halfWritten.includes(a.id);
              const proof = evidenceSummary(a.evidence);
              return (
                <tbody key={a.id} className={open ? 'is-open' : undefined}>
                  <tr
                    className={`is-row${a.ai ? ' is-row-ai' : ''}${open && focus?.id === a.id ? ' is-row-target' : ''}`}
                    onClick={(e) => {
                      // a row being edited, and what acts on its own, leave the row as it is
                      if (editingId === a.id || (e.target as Element).closest('[data-own-click]')) return;
                      setHalfWritten((ids) => ids.filter((id) => id !== a.id));
                      setOpenId(open ? null : a.id);
                    }}
                    data-testid={`assumption-${a.id}`}
                  >
                    <td className="is-a-text">
                      {editingId === a.id ? (
                        <AssumptionInput
                          label="Assumption text"
                          initial={a.text}
                          draftKey={editKey(a.id)}
                          saveLabel="Save"
                          onSave={(text) => edit.mutateAsync({ id: idea.id, assumptionId: a.id, text })}
                          onLost={(_, reason) => toast.error('The assumption was not changed', reason, 20000)}
                          onClose={() => {
                            setEditingId(null);
                            setRefocus(`[data-testid="assumption-${CSS.escape(a.id)}"] .is-row-menu`);
                          }}
                        />
                      ) : (
                        <span>
                          <b>We believe</b> {beliefText(a.text)}{' '}
                          {a.ai && (
                            <span className="is-added-ai" title="Added from the AI chat. It is yours once you edit it.">
                              <IdeaIcon name="sparkle" size={11} /> Added from AI chat
                            </span>
                          )}
                        </span>
                      )}
                    </td>
                    <td onClick={(e) => e.stopPropagation()}>
                      <Pill
                        label="Impact if wrong"
                        tone="impact"
                        value={a.impact}
                        options={IMPACTS}
                        names={IMPACT_NAMES}
                        readOnly={readOnly}
                        onChange={(impact) => change(a, { impact })}
                      />
                    </td>
                    <td onClick={(e) => e.stopPropagation()}>
                      <Pill
                        label="Status"
                        tone="state"
                        dots
                        value={a.state}
                        options={STATES}
                        names={STATE_NAMES}
                        readOnly={readOnly}
                        onChange={(status) => change(a, { status })}
                      />
                    </td>
                    <td>
                      <div className="is-a-proof">
                        {proof ? (
                          <span className="is-a-count">
                            <IdeaIcon name="clipboard" size={12} />
                            <span>
                              {/* a line may end between two counts, not inside one */}
                              {proof.split(', ').map((count, i, all) => (
                                <Fragment key={count}>
                                  <span className="is-nowrap">
                                    {count}
                                    {i < all.length - 1 && ','}
                                  </span>{' '}
                                </Fragment>
                              ))}
                            </span>
                          </span>
                        ) : (
                          <span className="is-hint">No evidence</span>
                        )}
                        <span data-own-click>
                          {a.testTicketId ? (
                            <TicketChip ticketId={a.testTicketId} onOpen={onOpenTicket} />
                          ) : (
                            !readOnly &&
                            (a.state === 'untested' || a.state === 'testing') && (
                              <button
                                type="button"
                                className="is-hint is-a-test"
                                onClick={() => createTest(a)}
                                disabled={test.isPending}
                              >
                                <IdeaIcon name="flask" size={12} />
                                Create test
                              </button>
                            )
                          )}
                        </span>
                      </div>
                    </td>
                    <td onClick={(e) => e.stopPropagation()}>
                      <span className="is-a-tools">
                        {!readOnly && editingId !== a.id && (
                          <RowMenu
                            label="Assumption actions"
                            items={[
                              { label: 'Edit', onSelect: () => setEditingId(a.id) },
                              ...(a.testTicketId
                                ? [{ label: `Unlink test ${a.testTicketId}`, onSelect: () => void linkTest(a, null) }]
                                : []),
                              { label: 'Delete…', danger: true, onSelect: () => remove(a) },
                            ]}
                          />
                        )}
                        <button
                          type="button"
                          className="is-icon-btn"
                          aria-expanded={open}
                          aria-label={open ? 'Close the assumption' : 'Open the assumption'}
                          onClick={() => setOpenId(open ? null : a.id)}
                        >
                          <LineIcon name={open ? 'chevronDown' : 'chevronRight'} size={14} />
                        </button>
                      </span>
                    </td>
                  </tr>
                  {open && (
                    <tr>
                      <td colSpan={5} className="is-detail">
                        <Detail
                          idea={idea}
                          a={a}
                          readOnly={readOnly}
                          creating={test.isPending}
                          ticketProject={ticketProject}
                          onOpenTicket={onOpenTicket}
                          onOpenTab={onOpenTab}
                          onCreateTest={() => void createTest(a)}
                          onLinkTest={(id) => linkTest(a, id)}
                          onStatus={(status) => change(a, { status })}
                        />
                      </td>
                    </tr>
                  )}
                </tbody>
              );
            })}
          </table>
        )}
        {!readOnly && (adding || !none) && (
          <div className={`is-atable-foot${none ? ' is-atable-foot-alone' : ''}`}>
            {adding ? (
              addField
            ) : (
              <>
                <button type="button" className="is-a-add" data-add-assumption="" onClick={() => setAdding(true)}>
                  <IdeaIcon name="plus" size={14} />
                  Add an assumption
                </button>
                <SuggestButton projectId={idea.projectId} onClick={onSuggest} />
              </>
            )}
          </div>
        )}
      </div>
      {!readOnly && idea.assumptions.some((a) => a.ai) && (
        <div className="is-muted is-atable-note">
          An assumption added from the chat keeps a purple <b>AI</b> chip until you edit it. Then it is yours.
        </div>
      )}
    </div>
  );
}

/** An opened assumption: its evidence and its test side by side, then the two ways to settle it. */
function Detail({
  idea,
  a,
  readOnly,
  creating,
  ticketProject,
  onOpenTicket,
  onOpenTab,
  onCreateTest,
  onLinkTest,
  onStatus,
}: {
  idea: Idea;
  a: IdeaAssumption;
  readOnly: boolean;
  /** A test ticket is being created. */
  creating: boolean;
  onCreateTest: () => void;
  /** Resolves to whether the ticket was linked. */
  onLinkTest: (ticketId: string) => Promise<boolean>;
  onStatus: (status: AssumptionState) => void;
} & Pick<Props, 'ticketProject' | 'onOpenTicket' | 'onOpenTab'>) {
  const toast = useToast();
  const evidence = useAddEvidence();
  const removal = useDeleteEvidence();
  const target = useOpenEvidence({ idea, readOnly, onOpenTicket, onOpenTab });
  const removing = useRef(new Set<string>());

  function remove(e: IdeaEvidence) {
    if (removing.current.has(e.id)) return;
    removing.current.add(e.id);
    removal.mutate(
      { id: idea.id, evidenceId: e.id },
      {
        onSuccess: () =>
          toast.info('Evidence removed', evidenceTitle(e), 8000, {
            label: 'Undo',
            onClick: () =>
              // a promise, not a callback: the row may be closed before the answer comes
              void evidence
                .mutateAsync({ id: idea.id, assumptionIds: [a.id], kind: e.kind, ref: e.ref, title: e.title })
                .catch((err) => toast.error('Could not put it back', ideaRuleError(err).message)),
          }),
        onError: (err) => {
          removing.current.delete(e.id);
          toast.error('Could not remove the evidence', ideaRuleError(err).message);
        },
      },
    );
  }

  return (
    <>
      <div className="is-detail-grid">
        <div>
          <div className="is-label">Evidence</div>
          {a.evidence.map((e) => (
            <EvidenceRow
              key={e.id}
              evidence={e}
              target={target(e)}
              onRemove={readOnly || removal.isPending ? undefined : () => remove(e)}
            />
          ))}
          {readOnly ? (
            a.evidence.length === 0 && <div className="is-hint">No evidence</div>
          ) : (
            <AddEvidence
              idea={idea}
              assumptions={[a]}
              ticketProject={ticketProject}
              onAdd={async (v) => {
                await evidence.mutateAsync({ id: idea.id, ...v });
              }}
            />
          )}
        </div>
        <div>
          <div className="is-label">Test</div>
          <TestBox
            a={a}
            projectId={idea.projectId}
            readOnly={readOnly}
            creating={creating}
            ticketProject={ticketProject}
            onOpenTicket={onOpenTicket}
            onCreateTest={onCreateTest}
            onLinkTest={onLinkTest}
          />
        </div>
      </div>
      <div className="is-detail-actions">
        {!readOnly && a.state !== 'validated' && (
          <button
            type="button"
            className="is-btn is-btn-sm"
            data-testid={`mark-validated-${a.id}`}
            onClick={() => onStatus('validated')}
          >
            <IdeaIcon name="check" size={13} />
            Mark validated
          </button>
        )}
        {!readOnly && a.state !== 'disproved' && (
          <button
            type="button"
            className="is-btn is-btn-sm"
            data-testid={`mark-disproved-${a.id}`}
            onClick={() => onStatus('disproved')}
          >
            <IdeaIcon name="close" size={13} />
            Mark disproved
          </button>
        )}
        <span className="is-grow" />
        <LastChange idea={idea} assumptionId={a.id} />
      </div>
    </>
  );
}

/** One piece of evidence of an opened assumption: its icon, its words (a click opens it) and what it is. */
function EvidenceRow({
  evidence: e,
  target,
  onRemove,
}: {
  evidence: IdeaEvidence;
  target: EvidenceTarget | null;
  onRemove?: () => void;
}) {
  const type = evidenceType(e);
  const title = evidenceTitle(e);
  const gone = useGoneTicket(e);
  return (
    <div className="is-ev-card" data-testid="evidence-row">
      <IdeaIcon name={EVIDENCE_TYPES[type].icon} size={13} color="#5B6B60" />
      <span className="is-grow is-ev-title">
        <EvidenceName title={title} target={gone ? null : target} />
      </span>
      {gone && <span className="is-hint">{gone}</span>}
      {/* a quote says itself that it is a comment */}
      {type !== 'comment' && !gone && <span className="is-hint">{EVIDENCE_TYPES[type].name}</span>}
      {onRemove && (
        <button
          type="button"
          className="is-icon-btn is-ev-remove"
          aria-label={`Remove ${title}`}
          title="Remove"
          onClick={onRemove}
        >
          <IdeaIcon name="close" size={12} />
        </button>
      )}
    </div>
  );
}

/** Why the ticket a piece of evidence points to, or whose comment it is, cannot be opened; '' when it can. */
export function useGoneTicket(e: Pick<IdeaEvidence, 'kind' | 'ref'>): string {
  const key =
    e.kind === 'ticket' || e.kind === 'comment'
      ? /^(?:comment:)?([A-Z][A-Z0-9]*-\d+)(?::|$)/.exec(e.ref.trim())?.[1]
      : '';
  const { error } = useTicket(key ?? '');
  if (!key || !isGone(error)) return '';
  return e.kind === 'ticket' ? 'Gone, or you cannot see it' : `${key} is gone, or you cannot see it`;
}

/** The most characters of a note shown before "Show all". */
const LONG_TEXT = 280;

/** A text, cut when it is long until the rest is asked for. */
function LongText({ text }: { text: string }) {
  const [all, setAll] = useState(false);
  if (text.length <= LONG_TEXT) return <>{text}</>;
  return (
    <>
      {all ? text : `${text.slice(0, LONG_TEXT).trimEnd()}… `}{' '}
      <button type="button" className="is-ev-used" aria-expanded={all} onClick={() => setAll(!all)}>
        {all ? 'Show less' : 'Show all'}
      </button>
    </>
  );
}

/** The name of a piece of evidence, as a link or a button when it leads somewhere. */
export function EvidenceName({ title, target }: { title: string; target: EvidenceTarget | null }) {
  if (!target) return <LongText text={title} />;
  if ('href' in target)
    return (
      <a className="is-ev-open" href={target.href} target="_blank" rel="noreferrer noopener">
        {title}
      </a>
    );
  return (
    <button type="button" className="is-ev-open" onClick={target.open}>
      {title}
    </button>
  );
}

/** The test of an assumption: its ticket as a card, or the two ways to get one. */
function TestBox({
  a,
  projectId,
  readOnly,
  creating,
  ticketProject,
  onOpenTicket,
  onCreateTest,
  onLinkTest,
}: {
  a: IdeaAssumption;
  projectId: string | null;
  readOnly: boolean;
  creating: boolean;
  onCreateTest: () => void;
  onLinkTest: (ticketId: string) => Promise<boolean>;
} & Pick<Props, 'ticketProject' | 'onOpenTicket'>) {
  const [linking, setLinking] = useState(false);
  const [busy, setBusy] = useState(false);
  const { data: ticket, error } = useTicket(a.testTicketId ?? '');
  const gone = isGone(error);
  const closed = ticket?.status === 'done' || ticket?.status === 'wont_do';
  const hasTest = !!a.testTicketId;
  const ways = !readOnly && (!hasTest || gone);
  return (
    <>
      {hasTest ? (
        <>
          <TicketMiniCard ticketId={a.testTicketId!} due onOpen={onOpenTicket} />
          {!gone && !closed && (a.state === 'untested' || a.state === 'testing') && (
            <div className="is-hint">When {a.testTicketId} is Done, you are asked: validated or disproved?</div>
          )}
        </>
      ) : (
        <div className="is-hint">No test yet.</div>
      )}
      {ways && (
        <div className="is-test-ways">
          {!hasTest && (
            <button type="button" className="is-btn is-btn-sm" onClick={onCreateTest} disabled={creating}>
              <IdeaIcon name="flask" size={13} />
              Create test
            </button>
          )}
          <button
            type="button"
            className="is-btn is-btn-sm"
            aria-expanded={linking}
            onClick={() => setLinking(!linking)}
          >
            <IdeaIcon name="link" size={13} />
            {hasTest ? 'Link another ticket' : 'Link existing ticket'}
          </button>
        </div>
      )}
      {ways && linking && (
        <div
          className="is-ev-form"
          role="none"
          onKeyDown={(e) => {
            if (e.key !== 'Escape') return;
            e.stopPropagation();
            setLinking(false);
          }}
        >
          <TicketPicker
            projectId={projectId}
            ticketProject={ticketProject}
            disabled={busy}
            onPick={(t) => {
              setBusy(true);
              void onLinkTest(t.id).then((ok) => {
                setBusy(false);
                if (ok) setLinking(false);
              });
            }}
          />
        </div>
      )}
    </>
  );
}

/** "Changed to Testing by Hoa Mai, 2h ago": the latest state change of this assumption in the idea's activity
 * (IP-8). Entries written before they named their assumption are not matched, so nothing shows for them. */
export function LastChange({ idea, assumptionId }: { idea: Idea; assumptionId: string }) {
  const trail = idea.activityTrail ?? [];
  let last: (typeof trail)[number] | undefined;
  for (let i = trail.length - 1; i >= 0; i--) {
    const e = trail[i];
    if (e.kind === 'assumption' && e.meta?.assumption === assumptionId && typeof e.meta?.to === 'string') {
      last = e;
      break;
    }
  }
  if (!last) return null;
  const to = String(last.meta?.to);
  // the status can go back by itself, when the test ticket is deleted: then this is no longer the last change
  const now = idea.assumptions?.find((a) => a.id === assumptionId)?.state;
  if (now && now !== to) return null;
  const by = !last.author
    ? 'someone'
    : last.author === 'user'
      ? 'you'
      : last.author === 'agent'
        ? 'an AI agent'
        : last.author;
  return (
    <span className="is-hint" data-testid={`assumption-change-${assumptionId}`} title={absoluteTime(last.at)}>
      Changed to {STATE_NAMES[to as AssumptionState] ?? to} by {by}, {ageLabel(last.at)}
    </span>
  );
}
