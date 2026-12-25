import type { JSONContent } from '@tiptap/core';
import { useWholeLines } from './wholeLines';
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  useIdeaList,
  useBestMatches,
  useTagSuggestions,
  useEditIdeaPage,
  useSortedThisWeek,
  sortedThisWeekLine,
} from '../../api/ideas';
import type { IdeaActivityEntry, IdeaRow, IdeaScope, SimilarItem } from '../../types/idea';
import type { IdeaAdvice } from '../../api/ideaAi';
import { COMMENT_MARK, keptToDoc } from '../../richdoc/kept';
import { RichDocView } from '../docs/RichDocView';
import { plural } from '../docs/docsShared';
import {
  AiChip,
  Kbd,
  StagePill,
  StateCard,
  archivedLine,
  demandLine,
  inboxAge,
  inboxAgo,
  inboxSince,
  parkedBefore,
  shortDate,
  sourceLine,
} from './ideaShared';
import { openIdeaSource, sourceLinkLabel } from './ideaSource';
import { useIdeaMoves, type Decision, type FromAdvice } from './useIdeaMoves';
import { rememberMerge, useRecentMerges, useStandingMerges, type Undoable } from './ideaUndo';
import { IdeaProjectDialog, MERGE_TARGETS, SAME_IDEA } from './TriageDialogs';
import { WaitingBanner } from './WaitingBanner';
import { TICKET_DOT } from '../docs/editor/constants';
import { StillCanvases } from '../canvas/still';
import { useIdeaCapture } from './captureContext';
import { pageEvidence } from './pageEvidence';
import { MarkdownRenderer } from '../MarkdownRenderer';
import { useProjectRights } from './ideaRights';
import { DigestCard } from './DigestCard';
import { AdviceBar, AdviceCard, AdviceCount, AdviceSwitch, RowAdvice, useAcceptAdvice } from './IdeaAiExtras';
import { IdeaIcon, type IdeaIconName } from './ideaIcons';

interface Props {
  /** The idea in focus first; the newest when it is left out. */
  startWith?: string;
  scope: IdeaScope;
  projectId?: string;
  onOpenIdea: (id: string) => void;
  onOpenTicket: (id: string) => void;
  onPromote: (idea: IdeaRow) => void;
  onBack: () => void;
  onOpenSettings?: () => void;
  /** The project switcher, drawn in the triage header after the title. */
  switcher?: ReactNode;
}

/** How long a decision stands under the list with its Undo; Z takes it back for as long as Triage is open. */
const UNDO_MS = 9000;

const DID_ICONS: Record<Undoable['did'], IdeaIconName> = {
  Keep: 'flask',
  Park: 'bars',
  'Park all': 'bars',
  Archive: 'archive',
  Merge: 'merge',
  Move: 'undo',
};

const who = (name: string | null) => (name === 'user' ? 'You' : (name ?? ''));

/** Triage: a short list on the left, one idea in focus on the right, one key per decision. */
export function Triage({
  startWith,
  scope,
  projectId,
  onOpenIdea,
  onOpenTicket,
  onPromote,
  onBack,
  onOpenSettings,
  switcher,
}: Props) {
  const capture = useIdeaCapture();
  const list = useIdeaList({ scope, projectId, stages: ['inbox'], sort: 'created', similar: true });
  const edit = useEditIdeaPage();
  const [sorted, setSorted] = useState(0);
  const [selectedId, setSelectedId] = useState<string | null>(startWith ?? null);
  const [choosingProject, setChoosingProject] = useState(false);
  // what this visit decided, newest last: Z takes them back one by one
  const decided = useRef<Undoable[]>([]);
  const [last, setLast] = useState<Undoable | null>(null);
  const merges = useStandingMerges(useRecentMerges());

  // newest first, by when an idea came into the Inbox: one that returned from Parked is new here again
  const ideas = useMemo(
    () => [...(list.data ?? [])].sort((a, b) => Date.parse(inboxSince(b)) - Date.parse(inboxSince(a))),
    [list.data],
  );
  const current = ideas.find((i) => i.id === selectedId) ?? ideas[0] ?? null;
  const index = current ? ideas.findIndex((i) => i.id === current.id) : -1;

  const moves = useIdeaMoves({
    onPromote: (i) => onPromote(i as IdeaRow),
    ownUndo: true,
    onChanged: (done) => {
      const gone = new Set(done.ideas.map((i) => i.id));
      decided.current.push(done);
      setLast(done);
      setSorted((n) => n + gone.size);
      // the next idea opens after each decision; the one in focus stays when it was not among them
      if (current && !gone.has(current.id)) return setSelectedId(current.id);
      const next =
        ideas.slice(index + 1).find((i) => !gone.has(i.id)) ?? [...ideas].reverse().find((i) => !gone.has(i.id));
      setSelectedId(next?.id ?? null);
    },
  });

  // a bulk accept of advice is taken back like any other decision
  const remember = (done: Undoable) => {
    // a merge stays on offer for its ten minutes, as one made by hand does
    if (done.kind === 'merge') rememberMerge(done);
    decided.current.push(done);
    setLast(done);
    setSorted((n) => n + done.ideas.length);
  };

  // an idea decided here that comes back was taken back elsewhere: it is not counted as sorted any more
  const gone = useRef(new Set<string>());
  useEffect(() => {
    if (!list.data) return;
    const here = new Set(ideas.map((i) => i.id));
    let back = 0;
    for (const { id } of decided.current.flatMap((d) => d.ideas)) {
      if (!here.has(id)) gone.current.add(id);
      else if (gone.current.delete(id)) back += 1;
    }
    if (back) setSorted((n) => Math.max(0, n - back));
  }, [ideas, list.data]);

  useEffect(() => {
    if (!last) return;
    const timer = setTimeout(() => setLast(null), UNDO_MS);
    return () => clearTimeout(timer);
  }, [last]);

  // one undo after the other: two quick presses of Z are two decisions, taken back in order
  const undoing = useRef<Promise<unknown>>(Promise.resolve());
  const { undo } = moves;
  const takeBack = useCallback(
    (what: Undoable | undefined) => {
      if (!what) return;
      const mine = decided.current.includes(what);
      decided.current = decided.current.filter((d) => d !== what);
      what.ideas.forEach((i) => gone.current.delete(i.id));
      setLast((shown) => (shown === what ? null : shown));
      undoing.current = undoing.current.then(async () => {
        const { undone, left } = await undo(what);
        if (left && mine) decided.current.push(left);
        if (undone === 0) return;
        if (mine) setSorted((n) => Math.max(0, n - undone));
        setSelectedId(what.ideas[0].id);
      });
    },
    [undo],
  );

  const best = useBestMatches(current ? `${current.title} ${current.body || current.description}` : '', {
    exclude: current?.id,
    projectId: current?.projectId,
    source: current?.sourceRef.id,
  });
  const dup = best.idea && best.idea.score >= SAME_IDEA ? best.idea : undefined;
  const relatedTicket = best.ticket;
  // a Doc that says the same belongs with the duplicate; one that is only near it is named under it
  const sameDoc = best.doc && (dup || best.doc.score >= SAME_IDEA) ? best.doc : undefined;
  const relatedDoc = sameDoc ? undefined : best.doc;
  const backTo = current && sourceLinkLabel(current);
  const focusText = current && textBesideQuote(current.body || current.description, current.sourceRef.quote);
  const dupRights = useProjectRights(dup?.projectId ?? null);
  const canMerge = !!current?.canEdit && !!dup?.stage && MERGE_TARGETS.includes(dup.stage);
  const suggestedTags =
    useTagSuggestions(current ? `${current.title} ${current.body || current.description}` : '', current?.id).data ?? [];
  const tagHints = current?.canEdit ? suggestedTags : [];
  const parked = current && parkedBefore(current);

  const acceptAdvice = useAcceptAdvice();
  // an accepted advice parks for the days it suggests, and is marked accepted once the move is done
  const fromAdvice = (a: IdeaAdvice): FromAdvice => ({
    parkDays: a.parkDays,
    target: a.targetId ? { id: a.targetId, title: a.targetTitle ?? a.targetId, stage: a.targetStage } : undefined,
    onAccepted: () => acceptAdvice(a.id),
  });
  // a viewer decides nothing: the keys and the buttons are off, and the note above says why
  const decide = useCallback((d: Decision) => current?.canEdit && moves.decide(current, d), [current, moves]);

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
      else if (k === 'z' && !e.repeat) takeBack(decided.current[decided.current.length - 1]);
      else if (e.key === 'ArrowDown' && ideas.length) setSelectedId(ideas[Math.min(ideas.length - 1, index + 1)].id);
      else if (e.key === 'ArrowUp' && ideas.length) setSelectedId(ideas[Math.max(0, index - 1)].id);
      else return;
      e.preventDefault();
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [decide, ideas, index, takeBack]);

  // the row in focus stays in view while the arrows walk a long list
  const listRef = useRef<HTMLDivElement>(null);
  // a low window cuts what the idea says by the decisions: between two lines, not through one
  const wholeLines = useWholeLines();
  const currentId = current?.id;
  useEffect(() => {
    const show = () => listRef.current?.querySelector('[aria-current="true"]')?.scrollIntoView({ block: 'nearest' });
    show();
    window.addEventListener('resize', show);
    return () => window.removeEventListener('resize', show);
  }, [currentId]);

  const total = sorted + ideas.length;
  // the empty Inbox says what this person sorted in the last 7 days, from the activity the moves wrote (ICT-9)
  const weekLine = sortedThisWeekLine(useSortedThisWeek(scope, projectId, !list.isLoading && ideas.length === 0).data);
  const aiProject = scope === 'project' ? (projectId ?? null) : null;
  const head = (
    <div className="is-triage-head">
      <button type="button" className="is-btn is-btn-md" onClick={onBack} data-testid="triage-back">
        <IdeaIcon name="arrowLeft" size={14} />
        Idea Space
      </button>
      <h2 className="is-triage-h">Triage</h2>
      {switcher}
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

  // the last decision for a few seconds, and every merge for as long as it can be undone
  // a merge of this visit is in `merges` already, unless the server no longer has it
  const offered = last && last.kind !== 'merge' ? [last, ...merges] : merges;
  const undoStrips = offered.length > 0 && (
    <div className="is-undo-strips" role="status" data-testid="undo-strips">
      {offered.map((d) => (
        <div key={`${d.ideas[0].id}-${d.when}`} className="is-undo-strip">
          <IdeaIcon name={DID_ICONS[d.did]} size={14} />
          <span className="is-undo-text">{d.message}</span>
          <button type="button" onClick={() => takeBack(d)}>
            {d.kind === 'merge' ? 'Undo merge' : 'Undo'}
          </button>
          {d === last && <Kbd>Z</Kbd>}
        </div>
      ))}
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
            </div>
            {undoStrips}
          </div>
        </div>
      </div>
    );
  }

  const from = sourceLine(current);
  const oldest = ideas[ideas.length - 1];

  return (
    <div className="is-triage-root" data-testid="triage" tabIndex={-1}>
      {head}
      {digest}
      <div className="is-triage-notes">
        <WaitingBanner
          inbox={ideas}
          busy={moves.parking}
          onTriage={(i) => setSelectedId(i.id)}
          onParkAll={(waiting) => void moves.parkAll(waiting)}
        />
        {!current.canEdit && (
          <StateCard icon="lock" title="View only" testId="view-only">
            Only owners and members can move ideas. You can still add one, and vote.
          </StateCard>
        )}
      </div>
      <div className="is-triage">
        <aside className="is-inbox-list" aria-label="Inbox">
          <div className="is-inbox-title">
            <b>Inbox</b> <span className="is-count-amber">{ideas.length} to sort</span>
            <span className="is-grow" />
            <AdviceCount
              projectId={aiProject}
              ideaIds={ideas.filter((i) => i.canEdit).map((i) => i.id)}
              fallback="newest first"
            />
          </div>
          {ideas.some((i) => i.canEdit) && (
            <AdviceBar
              projectId={aiProject}
              ideaIds={ideas.filter((i) => i.canEdit).map((i) => i.id)}
              titles={Object.fromEntries(ideas.map((i) => [i.id, i.title]))}
              onOpenSettings={onOpenSettings}
              onDecided={remember}
            />
          )}
          <div className="is-inbox-scroll" ref={listRef}>
            {ideas.map((i) => {
              const src = rowSource(i);
              const returned = parkedBefore(i);
              const age = inboxAge(inboxSince(i));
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
                      )}
                      {returned && <BackChip />}
                      {!i.projectId && scope !== 'project' && <span className="is-warn is-warn-grey">No project</span>}
                    </span>
                    <span className="is-muted is-inbox-meta">
                      <span className="is-row-who">
                        <IdeaIcon name={src ? (INBOX_SOURCE_ICONS[i.source] ?? 'page') : 'edit'} size={12} />
                        <span className="is-inbox-src">{src ?? who(i.createdBy)}</span>
                      </span>
                      <span className="is-grow" />
                      <span className="is-nowrap">
                        {/* it came back on a day, not at an hour */}
                        {returned && /min|h$|Now/.test(age) ? 'Today' : age}
                      </span>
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
          {undoStrips}
          {oldest && (
            <div className="is-inbox-foot">
              Oldest waiting: <b>{inboxAge(inboxSince(oldest)).toLowerCase()}</b>
            </div>
          )}
        </aside>

        <section className="is-focus" aria-label="Idea in focus">
          <div className="is-focus-scroll" key={current.id} ref={wholeLines}>
            <div className="is-focus-head">
              <div className="is-grow">
                <h2 className="is-focus-title">{current.title}</h2>
                <div className="is-focus-sub">
                  <StagePill stage={current.stage} />
                  {parked && <BackChip />}
                  <span className="is-row-who">
                    <IdeaIcon name={from ? (INBOX_SOURCE_ICONS[current.source] ?? 'page') : 'edit'} size={12} />
                    {[from, who(current.createdBy), inboxAgo(inboxSince(current))].filter(Boolean).join(' · ')}
                  </span>
                  <span className="is-mono">{current.id}</span>
                </div>
              </div>
              <button
                type="button"
                className="is-btn is-focus-open"
                aria-label="Open the page"
                title="Open the page"
                onClick={() => onOpenIdea(current.id)}
              >
                <IdeaIcon name="expand" size={15} />
              </button>
            </div>
            {parked && (
              <div className="is-returned" data-testid="back-from-parked">
                <span className="is-returned-label">
                  <IdeaIcon name="calendar" size={13} strokeWidth={2} />
                  Back from parked
                </span>
                <b>{current.title}</b>
                <span className="is-muted">{parkedLine(parked, current.parkNote)}</span>
                {current.canEdit && (
                  <div className="is-returned-do">
                    <button type="button" className="is-btn is-btn-md is-btn-primary" onClick={() => decide('keep')}>
                      Keep
                    </button>
                    <button type="button" className="is-btn is-btn-md" onClick={() => decide('park')}>
                      Park again
                    </button>
                    <button type="button" className="is-btn is-btn-md" onClick={() => decide('archive')}>
                      Archive
                    </button>
                  </div>
                )}
              </div>
            )}
            <AdviceCard
              readOnly={!current.canEdit}
              projectId={current.projectId}
              ideaId={current.id}
              onOpenIdea={onOpenIdea}
              onOpenSettings={onOpenSettings}
              onAccept={(decision, advice) => current && moves.decide(current, decision, fromAdvice(advice))}
            />
            {current.sourceRef.quote ? (
              <blockquote className="is-focus-quote">
                “{current.sourceRef.quote}”
                <footer>
                  Quoted text.{' '}
                  {backTo && (
                    <button type="button" onClick={() => openIdeaSource(current)}>
                      {backTo}
                    </button>
                  )}
                </footer>
              </blockquote>
            ) : (
              backTo && (
                <button type="button" className="is-link" onClick={() => openIdeaSource(current)}>
                  {backTo}
                </button>
              )
            )}
            {current.sourceRef.why && (
              <div className="is-banner is-banner-ai">
                <div>
                  <b>Why:</b> {current.sourceRef.why}
                </div>
              </div>
            )}
            {focusText && (
              <FocusBody text={focusText} projectId={current.projectId ?? ''} onOpen={() => onOpenIdea(current.id)} />
            )}

            {(dup || sameDoc) && (
              <div className="is-dup" data-testid="duplicate">
                <div className="is-dup-title">
                  <IdeaIcon name="merge" size={14} />
                  {!dup
                    ? 'A Doc already says something like this'
                    : `${dup.stage === 'archived' ? 'Looks like an archived idea' : 'Possible duplicate'} · ${Math.round(dup.score * 100)}% similar`}
                </div>
                {dup && (
                  <div className="is-dup-match">
                    <div className="is-grow">
                      <b>{dup.title}</b>
                      <span className="is-muted">{dup.stage === 'archived' ? archivedLine(dup) : demandLine(dup)}</span>
                    </div>
                    {dup.stage === 'archived' && dupRights.write && (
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
                    )}
                    <button type="button" className="is-btn is-btn-sm" onClick={() => onOpenIdea(dup.id)}>
                      Open
                    </button>
                  </div>
                )}
                {sameDoc && (
                  <div className="is-dup-match" data-testid="duplicate-doc">
                    <div className="is-grow">
                      <b>{sameDoc.title}</b>
                      <span className="is-muted">Doc · {Math.round(sameDoc.score * 100)}% similar</span>
                    </div>
                    <button type="button" className="is-btn is-btn-sm" onClick={() => openDoc(sameDoc)}>
                      Open
                    </button>
                  </div>
                )}
                {(canMerge || dup?.stage === 'archived') && (
                  <div className="is-dup-note">
                    {dup?.stage === 'archived'
                      ? 'Restore it to work on it again. After that this one can be merged into it.'
                      : 'Merging adds this text and its source to that idea and counts you as a +1. Nothing is lost.'}
                  </div>
                )}
              </div>
            )}

            {(tagHints.length > 0 || relatedTicket || relatedDoc) && (
              <div className="is-focus-hints">
                {tagHints.length > 0 && <span className="is-muted">Suggested tags</span>}
                {tagHints.map((t) => {
                  const on = current.tags.includes(t);
                  return (
                    <button
                      key={t}
                      type="button"
                      className="is-tag-solid"
                      aria-pressed={on}
                      title={on ? `Remove the tag ${t}` : `Add the tag ${t}`}
                      onClick={() =>
                        edit.mutate({
                          id: current.id,
                          tags: on ? current.tags.filter((x) => x !== t) : [...current.tags, t],
                        })
                      }
                    >
                      {on && <IdeaIcon name="check" size={10} strokeWidth={2.5} />}
                      {t}
                    </button>
                  );
                })}
                {relatedTicket && (
                  <>
                    <span className="is-muted">{tagHints.length > 0 && '· '}related ticket</span>
                    <button
                      type="button"
                      className="is-ticket-chip is-chip-btn"
                      title={relatedTicket.title}
                      onClick={() => onOpenTicket(relatedTicket.id)}
                    >
                      <span
                        className="is-dot"
                        style={{ background: TICKET_DOT[relatedTicket.status ?? ''] ?? '#9AA8A0' }}
                      />
                      {relatedTicket.id}
                    </button>
                  </>
                )}
                {relatedDoc && (
                  <>
                    <span className="is-muted">{(tagHints.length > 0 || relatedTicket) && '· '}related Doc</span>
                    <button type="button" className="is-link" onClick={() => openDoc(relatedDoc)}>
                      {relatedDoc.title}
                    </button>
                  </>
                )}
              </div>
            )}

            {!current.projectId && current.canEdit && (
              <div className="is-focus-hints" data-testid="no-project">
                <span className="is-muted">
                  You can keep it, park it or archive it. To promote it, choose a project.
                </span>
                <button type="button" className="is-btn is-btn-sm" onClick={() => setChoosingProject(true)}>
                  <IdeaIcon name="folder" size={13} />
                  Choose a project
                </button>
              </div>
            )}
          </div>
          <div className="is-focus-foot">
            <div className="is-label">What do you want to do with it?</div>
            <fieldset className="is-decisions" disabled={!current.canEdit} aria-label="Decide">
              <DecisionButton
                k="K"
                icon="flask"
                tone="keep"
                label="Keep"
                hint="Start exploring it"
                onClick={() => decide('keep')}
              />
              <DecisionButton
                k="P"
                icon="bars"
                label="Park"
                hint="Come back on a date"
                onClick={() => decide('park')}
              />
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
          </div>
        </section>
      </div>
      {choosingProject && <IdeaProjectDialog idea={current} to={null} onClose={() => setChoosingProject(false)} />}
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

/** The blue chip of an idea whose park is over. */
function BackChip() {
  return (
    <span className="is-warn is-warn-blue">
      <IdeaIcon name="calendar" size={11} strokeWidth={2} />
      Back from parked
    </span>
  );
}

/** "Claude Code, KAN-231": the source as short as a row has room for; the focus pane has the whole of it. */
function rowSource(idea: IdeaRow): string | null {
  if (idea.source === 'comment' && idea.sourceRef.label) return `from ${idea.sourceRef.label}`;
  if (idea.source !== 'ai') return sourceLine(idea);
  return [idea.sourceRef.by ?? idea.createdBy ?? 'An AI team', idea.sourceRef.id].filter(Boolean).join(', ');
}

/** "You parked this on 30 Sep. Your note then: “wait for the mobile app”." */
function parkedLine(parked: IdeaActivityEntry, note: string | null): string {
  const mine = !parked.author || parked.author === 'user';
  const line = `${mine ? 'You' : parked.author} parked this on ${shortDate(parked.at)}.`;
  return note ? `${line} ${mine ? 'Your' : 'Their'} note then: “${note}”.` : line;
}

const openDoc = (doc: SimilarItem) => openIdeaSource({ source: 'doc', sourceRef: { id: doc.id, label: doc.title } });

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

// a "$" that leads into a word closes no formula: "$HOME/$USER" are two names
const FORMATTED_LINE = /^(?:&nbsp;|> \[!\w+\].*|\$\$.*)\s*$|\$[^\s$](?:[^$\n]*[^\s$])?\$(?![\p{L}\d_])/mu;
const TWO_NAMES = /(?<![\\$])\$([^\s$](?:[^$\n]*[^\s$])?)\$(?=[\p{L}_])/gu;
const TAG = /<(u|sup|sub|b|i|s|mark|span)(?: data-[^<>]*)?>/g;

/** Whether a comment stands on lines of its own, one or several: it starts a line and its end closes one. */
function hasCommentLines(text: string): boolean {
  let open = false;
  for (const line of text.split('\n')) {
    if (!open && !/^<!--(?:\s|$)/.test(line)) continue;
    open = !line.includes('-->');
    const end = line.trimEnd();
    // the closing sign ends the line, on its own or after a space
    if (!open && end.endsWith('-->') && (end.length === 3 || end[end.length - 4].trim() === '')) return true;
  }
  return false;
}

/** Whether the text has what a formatted page keeps: comment lines, tags, a callout's kind, a formula (kept.ts). */
function isFormatted(text: string): boolean {
  if (FORMATTED_LINE.test(text) || hasCommentLines(text)) return true;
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
  // a comment is shown on the page only, where it can be edited
  if (!node.content) return node;
  const content = node.content.flatMap((c): JSONContent[] => {
    if (!c.text?.includes(COMMENT_MARK)) return [withoutEmbeds(c)];
    // the comment alone: the words beside it in the same text stay
    const text = c.text.replace(/\u2063<!--[\s\S]*?-->/g, '');
    return text ? [{ ...c, text }] : [];
  });
  return { ...node, content };
}

/** A line or a span of markdown that a plain paragraph would show as typed. */
const MARKS = /(?:^(?:#{1,6} |[-*+] |\d+\. |> |```|\|.*\|$))|(?:\*\*[^*\n]+\*\*)|(?:`[^`\n]+`)/m;

/**
 * What the idea says. A formatted page is drawn as its own page draws it; a text with pictures or links shows them, and
 * a canvas is a still picture. A long text fades out at the end of its box, over a way to the whole of it.
 */
function FocusBody({ text, projectId, onOpen }: { text: string; projectId: string; onOpen: () => void }) {
  const page = useMemo(
    () => (isFormatted(text) ? withoutEmbeds(keptToDoc(text.replace(TWO_NAMES, '\\$$$1\\$$'))) : null),
    [text],
  );
  const box = useRef<HTMLDivElement>(null);
  const [long, setLong] = useState(false);
  const [atEnd, setAtEnd] = useState(false);
  useEffect(() => {
    const el = box.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    // pictures and drawings arrive later and make it longer
    const measure = () => {
      setLong(el.scrollHeight > el.clientHeight + 4);
      setAtEnd(el.scrollTop + el.clientHeight >= el.scrollHeight - 4);
    };
    const watch = new ResizeObserver(measure);
    watch.observe(el);
    for (const child of el.children) watch.observe(child);
    measure();
    el.addEventListener('scroll', measure, { passive: true });
    return () => {
      watch.disconnect();
      el.removeEventListener('scroll', measure);
    };
  }, [text]);
  // headings, lists, bold or code would read as their marks in a plain paragraph
  const rich = page || pageEvidence(text).length > 0 || MARKS.test(text);
  return (
    <div className="is-focus-text">
      <div
        ref={box}
        className={`is-focus-body ${rich ? 'is-focus-body-rich' : ''} ${long && !atEnd ? 'is-focus-body-more' : ''}`}
        data-testid="focus-body"
      >
        {!rich ? (
          <p>{text}</p>
        ) : (
          <StillCanvases.Provider value={true}>
            {page ? <RichDocView doc={page} projectId={projectId} /> : <MarkdownRenderer>{text}</MarkdownRenderer>}
          </StillCanvases.Provider>
        )}
      </div>
      {long && (
        <button type="button" className="is-link" onClick={onOpen}>
          Read all of it
        </button>
      )}
    </div>
  );
}
