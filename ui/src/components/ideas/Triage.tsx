import type { JSONContent } from '@tiptap/core';
import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import {
  ideaRuleError,
  useIdeaList,
  useParkMany,
  useBestMatches,
  useTagSuggestions,
  useUndoIdeaMove,
  useEditIdeaPage,
  useSortedThisWeek,
  sortedThisWeekLine,
} from '../../api/ideas';
import type { IdeaRow, IdeaScope } from '../../types/idea';
import type { IdeaAdvice } from '../../api/ideaAi';
import { relativeTime } from '../../utils/relativeTime';
import { useToast } from '../Toast';
import { keptToDoc } from '../../richdoc/kept';
import { RichDocView } from '../docs/RichDocView';
import { plural } from '../docs/docsShared';
import { AiChip, Kbd, StagePill, StateCard, archivedLine, dateIn, demandLine, sourceLine } from './ideaShared';
import { openIdeaSource, sourceLinkLabel } from './ideaSource';
import { useIdeaMoves, type Decision, type FromAdvice } from './useIdeaMoves';
import { useIdeaCapture } from './captureContext';
import { pageEvidence } from './pageEvidence';
import { MarkdownRenderer } from '../MarkdownRenderer';
import { useProjectRights } from './ideaRights';
import { DigestCard } from './DigestCard';
import { AdviceBar, AdviceCard, AdviceSwitch, RowAdvice, useAcceptAdvice } from './IdeaAiExtras';
import { IdeaIcon, type IdeaIconName } from './ideaIcons';

interface Props {
  scope: IdeaScope;
  projectId?: string;
  onOpenIdea: (id: string) => void;
  onOpenTicket: (id: string) => void;
  onPromote: (idea: IdeaRow) => void;
  onBack: () => void;
  onOpenSettings?: () => void;
  /** The project switcher, drawn in the triage header after the title. */
  switcher?: ReactNode;
  /** The List / Stages / Matrix tabs, so another view stays one click away. */
  views?: ReactNode;
  /** Buttons of the Idea Space header that stay reachable in triage (Ask, New idea, notifications). */
  actions?: ReactNode;
}

const WAITING_DAYS = 14;

/** Triage: a short list on the left, one idea in focus on the right, one key per decision. */
export function Triage({
  scope,
  projectId,
  onOpenIdea,
  onOpenTicket,
  onPromote,
  onBack,
  onOpenSettings,
  switcher,
  views,
  actions,
}: Props) {
  const toast = useToast();
  const capture = useIdeaCapture();
  const list = useIdeaList({ scope, projectId, stages: ['inbox'], sort: 'created', similar: true });
  const parkMany = useParkMany();
  const undo = useUndoIdeaMove();
  const edit = useEditIdeaPage();
  const [sorted, setSorted] = useState(0);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [lastMoved, setLastMoved] = useState<string | null>(null);

  const ideas = useMemo(() => list.data ?? [], [list.data]);
  const current = ideas.find((i) => i.id === selectedId) ?? ideas[0] ?? null;
  const index = current ? ideas.findIndex((i) => i.id === current.id) : -1;
  const waiting = ideas.filter((i) => Date.now() - new Date(i.createdAt).getTime() > WAITING_DAYS * 86400000);

  const moves = useIdeaMoves({
    onPromote: (i) => onPromote(i as IdeaRow),
    onChanged: (id) => {
      setSorted((n) => n + 1);
      setLastMoved(id);
      // the next idea opens after each decision
      const next = ideas[ideas.findIndex((i) => i.id === id) + 1] ?? ideas.find((i) => i.id !== id);
      setSelectedId(next?.id ?? null);
    },
  });

  const best = useBestMatches(current ? `${current.title} ${current.body || current.description}` : '', {
    exclude: current?.id,
    projectId: current?.projectId,
    source: current?.sourceRef.id,
  });
  const dup = best.idea && best.idea.score >= 0.4 ? best.idea : undefined;
  const { ticket: relatedTicket, doc: relatedDoc } = best;
  const backTo = current && sourceLinkLabel(current);
  const focusText = current && textBesideQuote(current.body || current.description, current.sourceRef.quote);
  const dupRights = useProjectRights(dup?.projectId ?? null);
  // the server merges only into an idea that is still open
  const canMerge = !!current?.canEdit && !!dup?.stage && ['inbox', 'exploring', 'ready', 'parked'].includes(dup.stage);
  const tagHints = (
    useTagSuggestions(current ? `${current.title} ${current.body}` : '', current?.id).data ?? []
  ).filter((t) => !current?.tags.includes(t));

  const acceptAdvice = useAcceptAdvice();
  // an accepted advice parks for the days it suggests, and is marked accepted once the move is done
  const fromAdvice = (a: IdeaAdvice): FromAdvice => ({ parkDays: a.parkDays, onAccepted: () => acceptAdvice(a.id) });
  // a viewer decides nothing: the keys and the buttons are off, and the note above says why
  const decide = useCallback((d: Decision) => current?.canEdit && moves.decide(current, d), [current, moves]);
  const parkable = waiting.filter((i) => i.canEdit);

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      const t = e.target as HTMLElement | null;
      if (t && (/^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName) || t.isContentEditable)) return;
      if (e.ctrlKey || e.metaKey || e.altKey || document.querySelector('[role="dialog"]')) return;
      const k = e.key.toLowerCase();
      if (k === 'k') decide('keep');
      else if (k === 'p') decide('park');
      else if (k === 'm') decide('merge');
      else if (k === 'x') decide('archive');
      else if (k === 'z' && lastMoved) {
        undo.mutate(lastMoved, {
          onSuccess: () => {
            toast.info('Undone');
            setSorted((n) => Math.max(0, n - 1));
          },
          onError: (error) => toast.error('Could not undo', ideaRuleError(error).message),
        });
        setLastMoved(null);
      } else if (e.key === 'ArrowDown' && ideas.length) setSelectedId(ideas[Math.min(ideas.length - 1, index + 1)].id);
      else if (e.key === 'ArrowUp' && ideas.length) setSelectedId(ideas[Math.max(0, index - 1)].id);
      else return;
      e.preventDefault();
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [decide, ideas, index, lastMoved, undo, toast]);

  async function parkAll() {
    try {
      await parkMany.mutateAsync({ ids: parkable.map((i) => i.id), parkUntil: dateIn(30) });
      toast.success(`Parked ${plural(parkable.length, 'idea')} for a month`);
    } catch (e) {
      toast.error('Could not park them', ideaRuleError(e).message);
    }
  }

  const total = sorted + ideas.length;
  // the empty Inbox says what this person sorted in the last 7 days, from the activity the moves wrote (ICT-9)
  const weekLine = sortedThisWeekLine(useSortedThisWeek(scope, projectId, !list.isLoading && ideas.length === 0).data);
  const aiProject = scope === 'project' ? (projectId ?? null) : null;
  const head = (
    <div className="is-triage-head">
      <button type="button" className="is-btn is-btn-sm" onClick={onBack} data-testid="triage-back">
        <IdeaIcon name="arrowLeft" size={14} />
        Idea Space
      </button>
      <h2 className="is-triage-h">Triage</h2>
      {switcher}
      {views}
      <span className="is-muted is-triage-sub">Sort what came in. Aim for under two minutes.</span>
      <span className="is-grow" />
      <AdviceSwitch projectId={aiProject} />
      {total > 0 && (
        <>
          <span className="is-bar is-triage-progress" aria-hidden="true">
            <i className="is-seg-validated" style={{ width: `${(sorted / total) * 100}%` }} />
          </span>
          <span className="is-muted is-triage-count">
            {sorted} of {total} sorted
          </span>
        </>
      )}
      {actions}
    </div>
  );

  const digest = scope !== 'all' && (
    <div className="is-triage-digest">
      <DigestCard
        key={projectId ?? ''}
        place="inbox"
        projectId={aiProject}
        onOpenInbox={(id) => id && setSelectedId(id)}
        onOpenIdea={onOpenIdea}
        onOpenTicket={onOpenTicket}
      />
    </div>
  );

  if (list.isLoading)
    return (
      <div className="is-triage-root">
        {head}
        <div className="is-empty">Loading the Inbox…</div>
      </div>
    );

  if (!current) {
    return (
      <div className="is-triage-root">
        {head}
        {digest}
        <div className="is-body">
          <div className="is-empty" data-testid="inbox-empty">
            <span className="is-empty-icon" aria-hidden="true">
              <IdeaIcon name="check" size={22} strokeWidth={2} />
            </span>
            <h3>Inbox is empty</h3>
            <div>
              {weekLine ??
                (sorted > 0
                  ? `You sorted ${plural(sorted, 'idea')} in this pass.`
                  : 'Nothing is waiting to be sorted.')}
            </div>
            <div style={{ marginTop: 14, display: 'flex', gap: 8, justifyContent: 'center' }}>
              <button
                type="button"
                className="is-btn is-btn-primary"
                onClick={() =>
                  capture.open({ projectId: scope === 'project' ? projectId : scope === 'none' ? null : undefined })
                }
              >
                <IdeaIcon name="plus" size={14} />
                New idea
              </button>
              <button type="button" className="is-btn" onClick={onBack}>
                Back to the list
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  const from = sourceLine(current);
  const backFromParked = current.activityTrail.some((e) => e.label.startsWith('Back in the Inbox'));
  const oldest = ideas[ideas.length - 1];

  return (
    <div className="is-triage-root" data-testid="triage">
      {head}
      {digest}
      {(waiting.length > 0 || !current.canEdit) && (
        <div className="is-triage-notes">
          {waiting.length > 0 && (
            <div className="is-banner is-banner-warn" role="status">
              <div style={{ flex: 1 }}>
                <b>{plural(waiting.length, 'idea')}</b> {waiting.length === 1 ? 'has' : 'have'} been waiting more than{' '}
                {WAITING_DAYS} days. An idea that waits too long stops being fresh.
              </div>
              <button
                type="button"
                className="is-btn is-btn-sm"
                onClick={parkAll}
                disabled={parkMany.isPending || parkable.length === 0}
              >
                Park all for a month
              </button>
            </div>
          )}
          {!current.canEdit && (
            <StateCard icon="lock" title="View only" testId="view-only">
              Only owners and members can move ideas. You can still add one, and vote.
            </StateCard>
          )}
        </div>
      )}
      <div className="is-triage">
        <aside className="is-inbox-list" aria-label="Inbox">
          <div className="is-inbox-title">
            <b>Inbox</b> <span className="is-count-amber">{ideas.length} to sort</span>
            <span className="is-grow" />
            <span className="is-muted">newest first</span>
          </div>
          {ideas.some((i) => i.canEdit) && (
            <AdviceBar
              projectId={aiProject}
              ideaIds={ideas.filter((i) => i.canEdit).map((i) => i.id)}
              titles={Object.fromEntries(ideas.map((i) => [i.id, i.title]))}
              onOpenSettings={onOpenSettings}
            />
          )}
          <div className="is-inbox-scroll">
            {ideas.map((i) => {
              const src = sourceLine(i);
              return (
                <div key={i.id} className="is-inbox-row" aria-current={i.id === current.id}>
                  <button
                    type="button"
                    className="is-inbox-item"
                    aria-current={i.id === current.id}
                    onClick={() => setSelectedId(i.id)}
                  >
                    <span className="is-inbox-name">
                      {i.title} {i.source === 'ai' && <AiChip />}
                      {i.similar && (
                        <span className="is-warn is-warn-similar">
                          <IdeaIcon name="merge" size={11} strokeWidth={2} />
                          Similar
                        </span>
                      )}{' '}
                      {!i.projectId && scope !== 'project' && <span className="is-warn is-warn-grey">No project</span>}
                    </span>
                    <span className="is-muted is-inbox-meta">
                      <span className="is-row-who">
                        <IdeaIcon name={src ? (INBOX_SOURCE_ICONS[i.source] ?? 'page') : 'edit'} size={12} />
                        {src ?? (i.createdBy === 'user' ? 'You' : (i.createdBy ?? ''))}
                      </span>
                      <span className="is-grow" />
                      {relativeTime(i.createdAt)}
                    </span>
                  </button>
                  <RowAdvice
                    readOnly={!i.canEdit}
                    projectId={aiProject}
                    ideaId={i.id}
                    ideaIds={ideas.map((x) => x.id)}
                    onAccept={(decision, advice) => {
                      setSelectedId(i.id);
                      moves.decide(i, decision, fromAdvice(advice));
                    }}
                  />
                </div>
              );
            })}
          </div>
          {oldest && (
            <div className="is-inbox-foot">
              Oldest waiting: <b>{relativeTime(oldest.createdAt)}</b>
            </div>
          )}
        </aside>

        <section className="is-focus" aria-label="Idea in focus">
          <h2 className="is-focus-title">{current.title}</h2>
          <div className="is-row-sub" style={{ marginTop: 0 }}>
            <StagePill stage={current.stage} />
            {backFromParked && (
              <span className="is-warn is-warn-blue">
                <IdeaIcon name="calendar" size={11} strokeWidth={2} />
                Back from parked
              </span>
            )}
            {from && <span>{from}</span>}
            {current.createdBy && <span>· {current.createdBy === 'user' ? 'You' : current.createdBy}</span>}
            <span>· {relativeTime(current.createdAt)}</span>
            <span className="is-mono is-muted">{current.id}</span>
          </div>
          {current.sourceRef.quote && <blockquote className="is-quote">“{current.sourceRef.quote}”</blockquote>}
          {backTo && (
            <div className="is-muted is-source-link">
              {current.sourceRef.quote ? 'Quoted text. ' : ''}
              <button type="button" className="is-link" onClick={() => openIdeaSource(current)}>
                {backTo}
              </button>
            </div>
          )}
          {current.sourceRef.why && (
            <div className="is-banner is-banner-ai">
              <div>
                <b>Why:</b> {current.sourceRef.why}
              </div>
            </div>
          )}
          {focusText && <FocusBody text={focusText} projectId={current.projectId ?? ''} />}

          {dup && (
            <div className="is-dup" data-testid="duplicate">
              <div className="is-label" style={{ color: '#7a5a06', display: 'flex', alignItems: 'center', gap: 6 }}>
                <IdeaIcon name="merge" size={14} />
                {dup.stage === 'archived' ? 'Looks like an archived idea' : 'Possible duplicate'} ·{' '}
                {Math.round(dup.score * 100)}% similar
              </div>
              <div className="is-row-title">{dup.title}</div>
              <div className="is-muted">{dup.stage === 'archived' ? archivedLine(dup) : demandLine(dup)}</div>
              <div style={{ display: 'flex', gap: 8, marginTop: 8 }}>
                <button type="button" className="is-btn is-btn-sm" onClick={() => onOpenIdea(dup.id)}>
                  Open
                </button>
                {dup.stage === 'archived'
                  ? dupRights.write && (
                      <button
                        type="button"
                        className="is-btn is-btn-sm"
                        onClick={() =>
                          void moves.request(
                            { ...current, ...dup, projectId: dup.projectId ?? null, stage: 'archived' },
                            'exploring',
                          )
                        }
                      >
                        Restore it
                      </button>
                    )
                  : canMerge && (
                      <button type="button" className="is-btn is-btn-sm" onClick={() => decide('merge')}>
                        Merge into it
                      </button>
                    )}
              </div>
              {(canMerge || dup.stage === 'archived') && (
                <div className="is-muted" style={{ marginTop: 6 }}>
                  {dup.stage === 'archived'
                    ? 'Restore it to work on it again. After that this one can be merged into it.'
                    : 'Merging adds this text and its source to that idea and counts you as a +1. Nothing is lost.'}
                </div>
              )}
            </div>
          )}

          {((tagHints.length > 0 && current.canEdit) || relatedTicket || relatedDoc) && (
            <div className="is-suggest-tags" style={{ marginTop: 12 }}>
              {current.canEdit && tagHints.length > 0 && <span className="is-muted">Suggested tags</span>}
              {(current.canEdit ? tagHints : []).map((t) => (
                <button
                  key={t}
                  type="button"
                  className="is-tag is-tag-btn"
                  onClick={() => edit.mutate({ id: current.id, tags: [...current.tags, t] })}
                >
                  + {t}
                </button>
              ))}
              {relatedTicket && (
                <span className="is-muted">
                  {current.canEdit && tagHints.length > 0 && '· '}related ticket{' '}
                  <button type="button" className="is-link is-mono" onClick={() => onOpenTicket(relatedTicket.id)}>
                    {relatedTicket.id}
                  </button>
                </span>
              )}
              {relatedDoc && (
                <span className="is-muted">
                  {((current.canEdit && tagHints.length > 0) || relatedTicket) && '· '}related Doc{' '}
                  <button
                    type="button"
                    className="is-link"
                    onClick={() =>
                      openIdeaSource({ source: 'doc', sourceRef: { id: relatedDoc.id, label: relatedDoc.title } })
                    }
                  >
                    {relatedDoc.title}
                  </button>
                </span>
              )}
            </div>
          )}

          <div style={{ marginTop: 14 }}>
            <AdviceCard
              readOnly={!current.canEdit}
              projectId={current.projectId}
              ideaId={current.id}
              onAccept={(decision, advice) => current && moves.decide(current, decision, fromAdvice(advice))}
            />
          </div>

          <button type="button" className="is-link" style={{ marginTop: 12 }} onClick={() => onOpenIdea(current.id)}>
            Open the page
          </button>
          <span className="is-grow" />
          <div className="is-label" style={{ margin: '18px 0 8px' }}>
            What do you want to do with it?
          </div>
          <fieldset className="is-decisions" disabled={!current.canEdit} aria-label="Decide">
            <DecisionButton
              k="K"
              icon="flask"
              tone="keep"
              label="Keep"
              hint="Start exploring it"
              onClick={() => decide('keep')}
            />
            <DecisionButton k="P" icon="bars" label="Park" hint="Come back on a date" onClick={() => decide('park')} />
            <DecisionButton
              k="M"
              icon="merge"
              tone="merge"
              suggested={!!dup && canMerge}
              label="Merge"
              hint="Into a similar idea"
              onClick={() => decide('merge')}
            />
            <DecisionButton
              k="X"
              icon="archive"
              label="Archive"
              hint="Not doing it, with a reason"
              onClick={() => decide('archive')}
            />
          </fieldset>
          <div className="is-muted is-triage-keys">
            <IdeaIcon name="keyboard" size={14} />
            <Kbd>↑</Kbd> <Kbd>↓</Kbd> move between ideas · the next one opens after each decision · <Kbd>Z</Kbd> undo
          </div>
        </section>
      </div>
      {moves.dialogs}
    </div>
  );
}

const INBOX_SOURCE_ICONS: Partial<Record<IdeaRow['source'], IdeaIconName>> = {
  ai: 'sparkle',
  doc: 'book',
  comment: 'comment',
  ticket: 'comment',
  selection: 'book',
  picture: 'image',
  import: 'download',
};

function DecisionButton({
  k,
  icon,
  tone,
  suggested,
  label,
  hint,
  onClick,
}: {
  k: string;
  icon: IdeaIconName;
  tone?: 'keep' | 'merge';
  suggested?: boolean;
  label: string;
  hint: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      className={`is-decision ${tone ? `is-decision-${tone}` : ''} ${suggested ? 'is-decision-on' : ''}`}
      onClick={onClick}
      data-testid={`decide-${label.toLowerCase()}`}
    >
      <IdeaIcon name={icon} size={18} strokeWidth={2} className="is-decision-icon" />
      <b>{label}</b>
      <span className="is-muted">{hint}</span>
      <Kbd>{k}</Kbd>
    </button>
  );
}

/** The text of an idea without the highlight it starts with (as a quote or as plain text), which has its own place. */
function textBesideQuote(text: string, quote: string | undefined): string {
  if (!quote) return text;
  const plain = text.trim();
  return (
    plain.startsWith(quote.trim()) ? plain.slice(quote.trim().length) : plain.replace(/^(?:>.*(?:\n|$))+/, '')
  ).trim();
}

const FORMATTED_LINE = /^(?:<!-- (?:.* )?-->|&nbsp;|> \[!\w+\].*|\$\$.*)\s*$|\$[^\s$](?:[^$\n]*[^\s$])?\$(?!\d)/m;
const TAG = /<(u|sup|sub|b|i|s|mark|span)(?: data-[^<>]*)?>/g;

/** Whether the text has what a formatted page keeps: comment lines, tags, a callout's kind, a formula (kept.ts). */
function isFormatted(text: string): boolean {
  if (FORMATTED_LINE.test(text)) return true;
  const names = new Map<string, number>();
  for (const m of text.matchAll(TAG)) if (!names.has(m[1])) names.set(m[1], m.index);
  return [...names].some(([name, at]) => text.lastIndexOf(`</${name}>`) > at);
}

/** An embed can run scripts, and triage shows ideas nobody chose to open: a line of text stands in its place. */
function withoutEmbeds(node: JSONContent): JSONContent {
  if (node.type === 'htmlEmbed') {
    const title: unknown = node.attrs?.title;
    const text = `HTML embed${title && typeof title === 'string' ? `: ${title}` : ''} (open the page to see it)`;
    return { type: 'paragraph', content: [{ type: 'text', text }] };
  }
  return node.content ? { ...node, content: node.content.map(withoutEmbeds) } : node;
}

/** What the idea says. A formatted page is drawn as its own page draws it; a text with pictures or links shows them. */
function FocusBody({ text, projectId }: { text: string; projectId: string }) {
  const page = useMemo(() => (isFormatted(text) ? withoutEmbeds(keptToDoc(text)) : null), [text]);
  if (!page && pageEvidence(text).length === 0) return <p className="is-focus-body">{text}</p>;
  return (
    <div className="is-focus-body is-focus-body-rich" data-testid="focus-body">
      {page ? <RichDocView doc={page} projectId={projectId} /> : <MarkdownRenderer>{text}</MarkdownRenderer>}
    </div>
  );
}
