import { useCallback, useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { useQueryClient, type QueryClient } from '@tanstack/react-query';
import {
  newRequestId,
  readShapeTurns,
  requestShape,
  stopShape,
  useIdeaAiStatus,
  useShapeProgress,
  useShapeReading,
  useShapeTurns,
  writeShapeTurns,
  type ExistingItem,
  type IdeaAiStatus,
  type ShapeEdit,
  type ShapeResult,
  type ShapeTurn,
} from '../../api/ideaAi';
import { ideaRuleError, useAddAssumption, useAddComment, useCreateTestTicket, useEditIdeaPage } from '../../api/ideas';
import type { Idea } from '../../types/idea';
import { MarkdownRenderer } from '../MarkdownRenderer';
import { useResizablePanel } from '../../hooks/useResizablePanel';
import { PanelMaxButton, PanelResizer, panelSizing } from '../PanelResizer';
import { useAiBoardState } from '../ai/aiUi';
import { useToast } from '../Toast';
import { AiSave } from './AiSave';
import { linkOutsidePictures } from '../../utils/outsidePictures';
import { IdeaIcon } from './ideaIcons';
import { LineIcon, type LineIconName } from '../ui/LineIcon';
import { openIdeaSource } from './ideaSource';
import { appendToPage } from './usePageSave';
import {
  AssumptionsDraft,
  draftAssumptions,
  EffortDraft,
  hasUnsavedEdits,
  isAdded,
  onPage,
  ProblemDraft,
  sameAs,
  TestsDraft,
} from './ShapeDrafts';

const money = (n: number) => (n < 0.01 ? `$${n.toFixed(3)}` : `$${n.toFixed(2)}`);
const counted = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** What an answer said, without the fields about who gave it: an earlier turn as a follow-up carries it. */
function saidBy(result: ShapeResult): string {
  const { kind: _kind, ai: _ai, member: _member, memberId: _id, cost: _cost, model: _model, ...said } = result;
  const text = 'answer' in said && typeof said.answer === 'string' ? said.answer : JSON.stringify(said);
  return text.slice(0, 4000);
}

/** Whether a turn is still waiting for its answer. */
const working = (t: ShapeTurn) => !t.result && !t.error && !t.stopped;

/** Send a turn's request and put what came of it on the turn, whether or not a panel is showing it. */
async function send(
  qc: QueryClient,
  ideaId: string,
  turn: ShapeTurn,
  earlier?: { question: string; answer: string }[],
) {
  const put = (patch: Partial<ShapeTurn>) =>
    writeShapeTurns(qc, ideaId, (all) =>
      all.map((t) => (t.id === turn.id && t.requestId === turn.requestId ? { ...t, ...patch } : t)),
    );
  try {
    const result = await requestShape({
      ideaId,
      kind: turn.kind,
      question: turn.question,
      earlier,
      requestId: turn.requestId,
    });
    put({ result });
    void qc.invalidateQueries({ queryKey: ['ideas', 'ai', 'status'] });
    return true;
  } catch (e) {
    const rule = ideaRuleError(e);
    put({ error: rule.message, stopped: rule.code === 'stopped' });
    return false;
  }
}

/** A failed helper's own words, then what to do, without saying again what those words already say. */
export function failureText(error: string): string {
  if (/nothing was (run|changed)/i.test(error)) return error;
  return `${error} Nothing was changed.${/try again/i.test(error) ? '' : ' Try again, or sort by hand.'}`;
}

/** " (07:00 your time)": midnight UTC on this computer's clock; nothing where the two are the same. */
function localMidnightUtc(): string {
  const next = new Date();
  next.setUTCHours(24, 0, 0, 0);
  if (next.getTimezoneOffset() === 0) return '';
  return ` (${next.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })} your time)`;
}

/**
 * Why AI help is not available, in the words of the design ("AI help is off", "AI help is not available right now", "paused until
 * tomorrow"); null when it is on.
 */
export function AiUnavailable({ status, onOpenSettings }: { status: IdeaAiStatus; onOpenSettings?: () => void }) {
  const { openAiPage } = useAiBoardState();
  if (status.state === 'on') return null;
  // a pause is lifted in Members, not in the settings of Idea Space
  const inMembers = !!openAiPage && !!status.message?.includes('in Members');
  const title = {
    off: 'AI help is off',
    unavailable: 'AI help is not available right now',
    cap: 'AI help paused until tomorrow',
  }[status.state];
  return (
    <div
      className={`is-banner ${status.state === 'cap' ? 'is-banner-warn' : ''}`}
      role="status"
      data-testid="ai-unavailable"
    >
      <div style={{ flex: 1 }}>
        <b>{title}</b>
        <div>
          {status.state === 'cap'
            ? `${status.limited ? 'Ideas outside one project used their' : 'This project used its'} $${status.cap.toFixed(2)} daily cap, which starts again at midnight UTC${localMidnightUtc()}. Suggestions already made are still there.`
            : status.message}
        </div>
      </div>
      {inMembers ? (
        <button type="button" className="is-btn is-btn-sm" onClick={() => openAiPage!()}>
          Open Members
        </button>
      ) : (
        onOpenSettings && (
          <button type="button" className="is-btn is-btn-sm" onClick={onOpenSettings}>
            {status.state === 'cap' ? 'Change the cap' : 'Open settings'}
          </button>
        )
      )}
    </div>
  );
}

/**
 * Keep with "Ask an AI member to suggest a problem statement and assumptions" on (ICT-5): after the idea is kept, the
 * same two Shape requests as the "Draft the problem" and "Suggest assumptions" starters run. Their drafts wait for the
 * idea's Shape with AI panel (it opens with them); nothing is added to the idea until a person adds it there.
 * @returns `suggest(ideaId, title)`, which runs in the background and tells the person with a toast.
 */
export function useSuggestOnKeep() {
  const qc = useQueryClient();
  const toast = useToast();
  const suggest = useCallback(
    async (ideaId: string, ideaTitle: string) => {
      const base = Date.now();
      const turns: ShapeTurn[] = STARTERS.slice(0, 2).map((a, i) => ({
        id: base + i,
        kind: a.kind,
        title: a.label,
        requestId: newRequestId(),
        startedAt: base,
        unseen: true,
      }));
      writeShapeTurns(qc, ideaId, (all) => [...all, ...turns]);
      let ok = 0;
      for (const t of turns) if (await send(qc, ideaId, t)) ok += 1;
      if (ok > 0) {
        toast.success(`Suggestions ready for “${ideaTitle}”`, 'Open the idea: they wait in Shape with AI to be added.');
      } else {
        writeShapeTurns(qc, ideaId, (all) => all.filter((x) => !turns.some((t) => t.id === x.id)));
        toast.error(
          'Idea AI did not answer',
          'The idea was kept as Exploring without a suggestion. Try again, or sort by hand.',
          undefined,
          { label: 'Try again', onClick: () => void suggest(ideaId, ideaTitle) },
        );
      }
    },
    [qc, toast],
  );
  return suggest;
}

interface Starter {
  kind: ShapeResult['kind'];
  /** The row of an empty chat. */
  label: string;
  /** The chip above the input. */
  chip: string;
  icon: LineIconName | 'flask';
}

const STARTERS: Starter[] = [
  { kind: 'problem', label: 'Draft the problem and the idea', chip: 'Draft the problem', icon: 'edit' },
  {
    kind: 'assumptions',
    label: 'Suggest assumptions and cheapest tests',
    chip: 'Suggest assumptions',
    icon: 'flask',
  },
  { kind: 'exists', label: 'Check what already exists', chip: 'Anything like this already?', icon: 'search' },
  { kind: 'effort', label: 'Guess the effort from the code', chip: 'Effort guess', icon: 'bolt' },
];
const TESTS: Starter = {
  kind: 'tests',
  label: 'Cheapest test for each assumption',
  chip: 'Cheapest test for each',
  icon: 'flask',
};

const EXISTING_KINDS: Record<ExistingItem['kind'], string> = {
  idea: 'Idea',
  ticket: 'Ticket',
  doc: 'Docs page',
  repo: 'File in the repository',
  other: 'Not on the board',
};

/** A question typed and not sent, kept like the conversation so that closing the panel loses no words. */
const questionKey = (ideaId: string) => ['ideas', 'ai', 'shape-question', ideaId] as const;

function useTypedQuestion(ideaId: string) {
  const qc = useQueryClient();
  const [text, setText] = useState(() => qc.getQueryData<string>(questionKey(ideaId)) ?? '');
  const set = (value: string) => {
    qc.setQueryDefaults(questionKey(ideaId), { gcTime: Infinity });
    qc.setQueryData(questionKey(ideaId), value);
    setText(value);
  };
  return [text, set] as const;
}

interface Props {
  idea: Idea;
  onClose: () => void;
  onOpenIdea: (id: string) => void;
  onOpenTicket: (id: string) => void;
  onOpenSettings?: () => void;
  /** For an idea with no project: opens the project chooser. */
  onChooseProject?: () => void;
}

/** "Shape with AI": a chat docked beside the idea. Everything it proposes is a draft with an Add button. */
export function ShapePanel({ idea, onClose, onOpenIdea, onOpenTicket, onOpenSettings, onChooseProject }: Props) {
  const qc = useQueryClient();
  const toast = useToast();
  const panel = useResizablePanel('shape-ai', 430, { min: 320 });
  const sizing = panelSizing(panel);
  const status = useIdeaAiStatus(idea.projectId).data;
  const edit = useEditIdeaPage();
  const addAssumption = useAddAssumption();
  const addComment = useAddComment();
  const createTest = useCreateTestTicket();
  const turns = useShapeTurns(idea.id);
  // the price under the box is the newest one a run reported; before the first there is none to show
  const lastCost = turns.reduce((cost, t) => (t.result && t.result.cost > 0 ? t.result.cost : cost), 0);
  const [question, setQuestion] = useTypedQuestion(idea.id);
  const body = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const panelBox = useRef<HTMLElement>(null);
  // whose Add is being saved: its buttons wait
  const [busy, setBusy] = useState<number | null>(null);

  const open = status?.state === 'on';
  const runner = status?.runner ?? status?.member ?? 'Idea AI';
  const readsDocs = !!status?.settings.readDocs;
  const readsRepo = !!status && !status.limited && status.settings.readRepo;
  const reading = useShapeReading(idea.id, `${idea.projectId} ${readsDocs} ${readsRepo}`, open).data;

  // the drafts made for a project the idea has left go: they were read with that project's Docs and tickets
  useEffect(() => {
    const stale = (t: ShapeTurn) => !!t.projectId && t.projectId !== idea.projectId;
    if (turns.some(stale)) {
      // someone else may have moved the idea: edited words do not go without a word
      if (turns.some((t) => stale(t) && hasUnsavedEdits(t)))
        toast.info(
          'The idea moved to another project',
          'The drafts read in its old project were cleared, with your edits.',
        );
      writeShapeTurns(qc, idea.id, (all) => all.filter((t) => !stale(t)));
    }
    // what was asked on Keep is seen now, and belongs to the project the idea is in
    else if (turns.some((t) => t.unseen || t.projectId === undefined)) {
      writeShapeTurns(qc, idea.id, (all) =>
        all.map((t) => ({ ...t, unseen: false, projectId: t.projectId === undefined ? idea.projectId : t.projectId })),
      );
    }
  }, [turns, idea.id, idea.projectId, qc, toast]);

  // the newest message is at the bottom: a new turn or its answer is brought into view
  const newest = turns[turns.length - 1];
  const seen = `${turns.length} ${newest ? working(newest) : ''}`;
  useEffect(() => {
    const el = body.current;
    if (!el) return;
    // an answer is read from its question down, so it is not scrolled past
    const last = el.querySelector<HTMLElement>('.is-turn:last-of-type');
    if (last) el.scrollTop = last.offsetTop - 8;
  }, [seen]);

  const patch = (id: number, change: (t: ShapeTurn) => Partial<ShapeTurn>) =>
    writeShapeTurns(qc, idea.id, (all) => all.map((t) => (t.id === id ? { ...t, ...change(t) } : t)));
  const now = (id: number) => readShapeTurns(qc, idea.id).find((t) => t.id === id);

  async function run(kind: ShapeResult['kind'], title: string, q?: string, retryId?: number) {
    input.current?.focus();
    const all = readShapeTurns(qc, idea.id);
    // the same request is not paid for twice because a button was pressed twice
    if (all.some((t) => working(t) && t.kind === kind && t.question === q)) return;
    const id = retryId ?? Math.max(Date.now(), ...all.map((t) => t.id + 1));
    // unknown until the settings have loaded: such a turn is later treated as if it could have read everything
    const reads = status ? { docs: status.settings.readDocs, repo: status.settings.readRepo } : undefined;
    const turn: ShapeTurn = {
      id,
      title,
      kind,
      question: q,
      reads,
      requestId: newRequestId(),
      startedAt: Date.now(),
      projectId: idea.projectId,
    };
    writeShapeTurns(qc, idea.id, (list) => (retryId ? list.map((x) => (x.id === id ? turn : x)) : [...list, turn]));
    // a follow-up is read with what was said before it: each request is a conversation of its own for the AI. An answer
    // that may rest on something switched off since is not sent again.
    const at = all.findIndex((t) => t.id === id);
    const earlier =
      kind === 'ask'
        ? (at < 0 ? all : all.slice(0, at))
            .filter((t) => t.result && (reads?.docs || t.reads?.docs === false))
            .filter((t) => reads?.repo || t.reads?.repo === false)
            .slice(-6)
            .map((t) => ({ question: t.question ?? t.title, answer: saidBy(t.result!) }))
        : undefined;
    await send(qc, idea.id, turn, earlier);
  }

  async function stop(requestId: string) {
    try {
      await stopShape(requestId);
    } catch (e) {
      toast.error('Could not stop it', ideaRuleError(e).message);
    }
  }

  /**
   * Add one part of a draft, once: it is marked as being saved before it is sent (a second press, or the panel opened
   * again, finds the mark), and as added when the server has it.
   */
  async function apply(turnId: number, part: string, failed: string, save: () => Promise<unknown>) {
    const current = now(turnId);
    if (current?.added?.includes(part) || current?.pending?.includes(part)) return false;
    patch(turnId, (t) => ({ pending: [...(t.pending ?? []), part] }));
    const settled = (t: ShapeTurn) => (t.pending ?? []).filter((p) => p !== part);
    try {
      await save();
      patch(turnId, (t) => ({ pending: settled(t), added: [...(t.added ?? []), part] }));
      return true;
    } catch (e) {
      patch(turnId, (t) => ({ pending: settled(t) }));
      toast.error(failed, ideaRuleError(e).message);
      return false;
    }
  }

  /** Run the adds of one turn with its buttons waiting. */
  async function adding(turnId: number, work: () => Promise<unknown>) {
    setBusy(turnId);
    try {
      await work();
    } finally {
      setBusy(null);
      // the button pressed is gone or off now: the keyboard stays in the panel. Not when the person has moved on to
      // a field while it was saved, in the page or in another draft: what they type must not land in the question box.
      const held = document.activeElement;
      const onButton = held?.tagName === 'BUTTON' && !!panelBox.current?.contains(held);
      if (held === document.body || onButton) input.current?.focus();
    }
  }

  const addProblem = (turn: ShapeTurn) =>
    adding(turn.id, () => {
      const drafted = (part: 'problem' | 'idea') => (turn.edit?.[part] ?? turn.result?.[part] ?? '').trim();
      // only what the page does not say yet
      const [problem, text] = [drafted('problem'), drafted('idea')].map((words) => (onPage(idea, words) ? '' : words));
      if (!problem && !text) {
        toast.info('Already on the page', 'The page already says these words.');
        return Promise.resolve();
      }
      const page = [problem && `## Problem\n\n${problem}`, text && `## Idea\n\n${text}`].filter(Boolean).join('\n\n');
      return apply(turn.id, 'problem', 'Could not add', () =>
        appendToPage(edit.mutateAsync, idea, linkOutsidePictures(page)),
      );
    });

  const addAssumptions = (turn: ShapeTurn, indexes: number[]) =>
    adding(turn.id, async () => {
      // two drafts can say the same: the idea as this press saw it does not have the first one yet
      const sent = new Set<string>();
      for (const i of indexes) {
        const current = now(turn.id);
        if (!current || isAdded(current, i, idea, true)) continue;
        const a = draftAssumptions(current)[i];
        if (sent.has(sameAs(a.text))) continue;
        sent.add(sameAs(a.text));
        const ok = await apply(turn.id, `a${i}`, 'Could not add', () =>
          addAssumption.mutateAsync({ id: idea.id, text: a.text.trim(), impact: a.impact, ai: true }),
        );
        if (!ok) return;
      }
    });

  const addEffort = (turn: ShapeTurn) =>
    adding(turn.id, () => {
      const effort = turn.edit?.effort ?? turn.result?.effort;
      const source = effort === turn.result?.effort ? ' (AI estimate)' : '';
      return apply(turn.id, 'effort', 'Could not save', () =>
        edit.mutateAsync({ id: idea.id, effortGuess: `${effort}${source}`, ai: true }),
      );
    });

  /** The buttons under one drafted test. */
  const testActions = (turn: ShapeTurn) => (assumptionId: string, assumption: string, test: string) => {
    const made =
      (turn.added?.includes(`t${assumptionId}`) ?? false) ||
      !!idea.assumptions.find((a) => a.id === assumptionId)?.testTicketId;
    const posted = turn.added?.includes(`c${assumptionId}`) ?? false;
    const saving = (part: string) => turn.pending?.includes(part) ?? false;
    return (
      <>
        <button
          type="button"
          className="is-btn is-btn-sm"
          disabled={made || saving(`t${assumptionId}`) || !idea.projectId || !test.trim()}
          title={idea.projectId ? undefined : 'Choose a project first'}
          onClick={() =>
            void apply(turn.id, `t${assumptionId}`, 'Could not create the test', async () => {
              const res = await createTest.mutateAsync({
                id: idea.id,
                assumptionId,
                title: test.trim().slice(0, 200),
                test: test.trim(),
              });
              toast.success(`Created ${res.ticket.id}`, undefined, 5000, {
                label: 'Open ticket',
                onClick: () => onOpenTicket(res.ticket.id),
              });
            })
          }
        >
          <IdeaIcon name="flask" size={12} /> {made ? 'Created' : 'Create test ticket'}
        </button>
        <button
          type="button"
          className="is-btn is-btn-sm"
          disabled={posted || saving(`c${assumptionId}`) || !test.trim()}
          onClick={() =>
            void apply(turn.id, `c${assumptionId}`, 'Could not post', async () => {
              await addComment.mutateAsync({
                id: idea.id,
                body: linkOutsidePictures(`Cheapest test for “${assumption}”: ${test.trim()}`),
                ai: true,
              });
              toast.success('Posted to comments');
            })
          }
        >
          <IdeaIcon name="comment" size={12} /> {posted ? 'Posted' : 'Post to comments'}
        </button>
      </>
    );
  };

  function renderResult(turn: ShapeTurn) {
    const r = turn.result!;
    const draft = {
      turn,
      result: r,
      idea,
      onEdit: (change: (now: ShapeEdit) => ShapeEdit) => patch(turn.id, (t) => ({ edit: change(t.edit ?? {}) })),
      onEditing: (on: boolean) => patch(turn.id, () => ({ editing: on })),
    };
    if (r.kind === 'problem') {
      return <ProblemDraft {...draft} busy={busy === turn.id} onAdd={() => void addProblem(turn)} />;
    }
    if (r.kind === 'assumptions') {
      return <AssumptionsDraft {...draft} busy={busy === turn.id} onAdd={(i) => void addAssumptions(turn, i)} />;
    }
    if (r.kind === 'tests') return <TestsDraft {...draft} actions={testActions(turn)} />;
    if (r.kind === 'effort') {
      return <EffortDraft {...draft} busy={busy === turn.id} onAdd={() => void addEffort(turn)} />;
    }
    if (r.kind === 'exists') {
      const opens: Partial<Record<ExistingItem['kind'], (id: string, title: string) => void>> = {
        // the id alone: a second argument means something else to these two
        idea: (id) => onOpenIdea(id),
        ticket: (id) => onOpenTicket(id),
        // as the idea's own source link does: the Docs view of the page's project
        doc: (id, title) => openIdeaSource({ source: 'doc', sourceRef: { id, label: title } }),
      };
      return (
        <div className="is-draft">
          <div className="is-label">What already exists</div>
          <p>{r.summary || 'Nothing close was found.'}</p>
          {(r.items ?? []).map((i) => {
            const go = opens[i.kind];
            return (
              <div key={`${i.kind} ${i.id}`} className="is-draft-item">
                <div>
                  <span className="is-read-chip">{EXISTING_KINDS[i.kind] ?? EXISTING_KINDS.other}</span>{' '}
                  {go ? (
                    <button type="button" className="is-link" onClick={() => go(i.id, i.title)}>
                      {i.title || i.id}
                    </button>
                  ) : (
                    <span>{i.title || i.id}</span>
                  )}
                  {(i.kind === 'ticket' || i.kind === 'idea') && <span className="is-muted"> {i.id}</span>}
                </div>
                <div>{i.why}</div>
              </div>
            );
          })}
        </div>
      );
    }
    return (
      <div className="is-answer">
        <MarkdownRenderer
          untrusted
          docs={idea.projectId ? { projectId: idea.projectId, onOpenTicket, ticketsAsText: true } : undefined}
        >
          {r.answer ?? ''}
        </MarkdownRenderer>
        <AiSave
          key={turn.id}
          idea={idea}
          text={r.answer ?? ''}
          aiMember={r.member ?? status?.member ?? undefined}
          onPostComment={() =>
            addComment.mutateAsync({ id: idea.id, body: linkOutsidePictures(r.answer ?? ''), ai: true })
          }
          kept={turn.saved}
          onKeep={(change) => patch(turn.id, (t) => ({ saved: { ...t.saved, ...change } }))}
        />
      </div>
    );
  }

  // what can work with the switches as they are
  const offered = [...STARTERS.slice(0, 2), TESTS, STARTERS[3], STARTERS[2]].filter((s) => {
    if (s.kind === 'effort') return readsRepo;
    // nothing to check against without Docs and tickets or a repository (an idea with no project has none)
    if (s.kind === 'exists') return readsDocs || readsRepo;
    if (s.kind === 'tests') return idea.assumptions.some((a) => a.state !== 'validated');
    return true;
  });
  const rows = STARTERS.filter((s) => offered.includes(s));
  // only what a request would really be given is named, as the chips above do
  const related = !reading
    ? readsDocs && 'related Docs and tickets'
    : [reading.docs && 'Docs', reading.tickets && 'tickets'].filter(Boolean).join(' and ');
  const scope = [
    'the idea',
    related && (related.startsWith('related') ? related : `related ${related}`),
    (reading ? !!reading.repo : readsRepo) && 'the repository (read only)',
  ].filter(Boolean) as string[];
  const sees =
    scope.length > 2 ? `${scope.slice(0, -1).join(', ')}, and ${scope[scope.length - 1]}` : scope.join(' and ');

  /** Empty the conversation; words a person typed into a draft and did not add are not thrown away unasked. */
  function newChat() {
    if (
      turns.some(hasUnsavedEdits) &&
      !window.confirm('Start a new chat? The drafts you edited and have not added will be lost.')
    )
      return;
    writeShapeTurns(qc, idea.id, () => []);
  }

  function ask(e: FormEvent) {
    e.preventDefault();
    const q = question.trim();
    if (!q || turns.some((t) => working(t) && t.question === q)) return;
    void run('ask', q, q);
    setQuestion('');
  }

  return (
    <aside
      ref={panelBox}
      className={`is-ai-panel is-shape ${sizing.className}`}
      style={sizing.style}
      aria-label="Shape with AI"
      data-testid="shape-panel"
    >
      <PanelResizer panel={panel} label="Resize Shape with AI" />
      <header className="is-ai-head">
        <span className="is-ai-avatar" aria-hidden="true">
          <IdeaIcon name="sparkle" size={15} />
        </span>
        <div className="is-grow">
          <div className="is-ai-title">Shape with AI</div>
          {status && (
            <div className="is-ai-runner" data-testid="shape-runner">
              <span className={`is-dot ${open ? 'is-dot-on' : ''}`} aria-hidden="true" />
              {runner} · local runner
            </div>
          )}
        </div>
        <button
          type="button"
          className="is-btn is-btn-ghost is-btn-sm"
          onClick={newChat}
          disabled={!turns.length || turns.some(working)}
          aria-label="New chat"
          title="New chat"
        >
          <LineIcon name="plus" size={15} />
        </button>
        <PanelMaxButton panel={panel} className="is-btn is-btn-ghost is-btn-sm" />
        <button type="button" className="is-btn is-btn-ghost is-btn-sm" onClick={onClose} aria-label="Close">
          <LineIcon name="close" size={14} />
        </button>
      </header>
      {open && (
        <div className="is-reading" data-testid="shape-reading">
          <span className="is-muted">Reading</span>
          <span className="is-read-chip">
            <IdeaIcon name="bulb" size={11} /> This idea
          </span>
          {idea.commentCount > 0 && (
            <span className="is-read-chip">
              <IdeaIcon name="comment" size={11} /> {counted(idea.commentCount, 'comment')}
            </span>
          )}
          {!!reading?.docs && (
            <span className="is-read-chip">
              <IdeaIcon name="doc" size={11} /> {counted(reading.docs, 'related Doc')}
            </span>
          )}
          {!!reading?.tickets && (
            <span className="is-read-chip">
              <IdeaIcon name="clipboard" size={11} /> {counted(reading.tickets, 'related ticket')}
            </span>
          )}
          {reading?.repo && (
            <span className="is-read-chip">
              <IdeaIcon name="branch" size={11} /> repo {reading.repo}
            </span>
          )}
        </div>
      )}
      {status && !open && <AiUnavailable status={status} onOpenSettings={onOpenSettings} />}
      <div className="is-ai-body" ref={body}>
        {status?.limited && open && (
          <div className="is-limited" role="status" data-testid="shape-no-project">
            <IdeaIcon name="folder" size={15} />
            <div>
              <b>This idea is not in a project</b>
              <div>
                {runner} can still read the idea{readsDocs ? ' and related tickets and Docs' : ''}, but there is no
                repository, so no effort guess. Choose a project for the full help.
              </div>
              {onChooseProject && (
                <button type="button" className="is-btn is-btn-sm" onClick={onChooseProject}>
                  Choose a project
                </button>
              )}
            </div>
          </div>
        )}
        {turns.length === 0 && open && (
          <div className="is-empty-chat" data-testid="shape-empty">
            <div className="is-empty-chat-head">
              <span className="is-ai-avatar" aria-hidden="true">
                <IdeaIcon name="sparkle" size={15} />
              </span>
              <div>
                <b>Shape this idea with {runner}</b>
                <div className="is-muted">It reads {sees}.</div>
              </div>
            </div>
            {rows.map((s) => (
              <button key={s.kind} type="button" className="is-starter" onClick={() => void run(s.kind, s.label)}>
                {s.icon === 'flask' ? <IdeaIcon name="flask" size={14} /> : <LineIcon name={s.icon} size={14} />}
                <span className="is-grow">{s.label}</span>
                <span aria-hidden="true">→</span>
              </button>
            ))}
          </div>
        )}
        {turns.map((t) => (
          <div key={t.id} className="is-turn">
            <div className="is-turn-you">{t.question ?? t.title}</div>
            <div className="is-turn-ai">
              <span className="is-ai-avatar is-ai-avatar-sm" aria-hidden="true">
                <IdeaIcon name="sparkle" size={13} />
              </span>
              <div className="is-turn-said">
                {t.result ? (
                  <>
                    {renderResult(t)}
                    {/* a cost is shown only where the run reported one */}
                    {t.result.cost > 0 && <div className="is-muted is-turn-by">{money(t.result.cost)}</div>}
                  </>
                ) : t.stopped ? (
                  <div className="is-working" data-testid="shape-stopped">
                    <span className="is-grow is-muted">{t.error}</span>
                    <button
                      type="button"
                      className="is-btn is-btn-sm"
                      onClick={() => void run(t.kind, t.title, t.question, t.id)}
                    >
                      Try again
                    </button>
                  </div>
                ) : t.error ? (
                  <div className="is-failed" role="alert">
                    <IdeaIcon name="warning" size={15} />
                    <div>
                      <b>{runner} could not answer</b>
                      <div>
                        {t.error}
                        {/[.!?]$/.test(t.error.trim()) ? '' : '.'}
                        {/nothing was (run|changed)/i.test(t.error) ? '' : ' Nothing was changed.'}
                      </div>
                      <div className="is-shape-actions">
                        {onOpenSettings && (
                          <button type="button" className="is-btn is-btn-sm" onClick={onOpenSettings}>
                            Open AI settings
                          </button>
                        )}
                        <button
                          type="button"
                          className="is-btn is-btn-sm"
                          onClick={() => void run(t.kind, t.title, t.question, t.id)}
                        >
                          Try again
                        </button>
                      </div>
                    </div>
                  </div>
                ) : (
                  <Working
                    turn={t}
                    code={(t.kind === 'effort' || t.kind === 'exists') && !!reading?.repo}
                    comments={idea.commentCount}
                    onStop={stop}
                  />
                )}
              </div>
            </div>
          </div>
        ))}
      </div>
      {open && (
        <form className="is-ai-input" onSubmit={ask}>
          <div className="is-starter-chips">
            {offered.map((s) => (
              <button
                key={s.kind}
                type="button"
                className="is-starter-chip"
                disabled={turns.some((t) => working(t) && t.kind === s.kind)}
                onClick={() => void run(s.kind, s.kind === 'tests' ? s.label : s.chip)}
              >
                {s.chip}
              </button>
            ))}
          </div>
          <div className="is-ai-inrow">
            <input
              ref={input}
              className="is-input"
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              placeholder="Ask about this idea…"
              aria-label="Ask about this idea"
              maxLength={1000}
            />
            <button type="submit" className="is-send" aria-label="Send" disabled={!question.trim()}>
              <LineIcon name="send" size={15} />
            </button>
          </div>
          {status && !status.limited && !status.settings.readRepo && (
            <div className="is-muted is-ai-foot">
              No effort guess: “Read the linked repository” is off in Settings › Idea Space.
            </div>
          )}
          <div className="is-muted is-ai-foot">
            <span className="is-grow">
              {lastCost > 0 ? `About ${money(lastCost)} per answer · ` : ''}suggestions are drafts
            </span>
            <span>
              <kbd>Enter</kbd> send
            </span>
          </div>
        </form>
      )}
    </aside>
  );
}

/** What a running request is doing: the steps the server saw, the time so far, and Stop. */
function Working({
  turn,
  code,
  comments,
  onStop,
}: {
  turn: ShapeTurn;
  code: boolean;
  comments: number;
  onStop: (requestId: string) => Promise<void>;
}) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  const progress = useShapeProgress(turn.requestId).data;
  const done = [`Read the idea${comments ? ` and ${counted(comments, 'comment')}` : ''}`, ...(progress?.steps ?? [])];
  const seconds = Math.max(0, Math.round((now - (turn.startedAt ?? now)) / 1000));
  return (
    <div className="is-progress" aria-live="polite">
      <div className="is-progress-title">
        <span className="is-spin" aria-hidden="true" />
        <b>{code ? 'Reading the code…' : 'Reading the idea…'}</b>
      </div>
      <ul>
        {done.map((step, i) => (
          <li key={`${i} ${step}`}>
            <LineIcon name="check" size={12} /> {step}
          </li>
        ))}
      </ul>
      <div className="is-progress-foot">
        {turn.requestId && (
          <button
            type="button"
            className="is-btn is-btn-sm"
            data-testid="shape-stop"
            onClick={() => void onStop(turn.requestId!)}
          >
            Stop
          </button>
        )}
        {/* a cost is shown only when the run has reported one, never guessed */}
        <span className="is-muted">
          {seconds}s{progress?.cost ? ` · ${money(progress.cost)} so far` : ''}
        </span>
      </div>
    </div>
  );
}

/** The card of the idea page's right rail that opens the chat. Hidden while AI help is off. */
export function AiRailCard({ idea, onOpen }: { idea: Idea; onOpen: () => void }) {
  const status = useIdeaAiStatus(idea.projectId).data;
  if (!status || status.state === 'off') return null;
  return (
    <section className="is-rail-card is-rail-ai" data-testid="ai-rail-card">
      <div className="is-rail-ai-title">
        <LineIcon name="sparkle" size={15} strokeWidth={2} />
        Shape with AI
      </div>
      <p className="is-rail-ai-text">
        {status.state === 'on'
          ? `Chat with ${status.runner ?? status.member ?? 'the Idea AI'} about this idea. It drafts the problem, assumptions and tests; you add what you want.`
          : status.state === 'cap'
            ? `${status.limited ? 'Ideas outside one project used their' : 'This project used its'} $${status.cap.toFixed(2)} daily cap. Suggestions already made are still there.`
            : status.message}
      </p>
      <button
        type="button"
        className="is-btn is-btn-sm is-btn-ai is-rail-go"
        onClick={onOpen}
        disabled={status.state !== 'on'}
      >
        <IdeaIcon name="comment" size={13} strokeWidth={2} />
        Open chat
      </button>
    </section>
  );
}

/** The "Shape with AI" button of the page header; nothing is drawn while AI help is off. */
export function ShapeButton({
  projectId,
  onClick,
  active,
}: {
  projectId: string | null;
  onClick: () => void;
  active: boolean;
}): ReactNode {
  const status = useIdeaAiStatus(projectId).data;
  if (!status || status.state === 'off') return null;
  return (
    <button
      type="button"
      className="is-btn is-btn-ai"
      aria-pressed={active}
      onClick={onClick}
      data-testid="shape-button"
    >
      <span aria-hidden="true">
        <LineIcon name="sparkle" size={12} />
      </span>{' '}
      Shape with AI
    </button>
  );
}
