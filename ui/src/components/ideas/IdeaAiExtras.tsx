import {
  answerKept,
  askDone,
  askSignal,
  hearAnswers,
  keepAsk,
  keepMade,
  MAKING,
  TIMED_OUT,
  keptAsk,
  leaveAsk,
  stopAsk,
} from './askMemory';
import { useCallback, useEffect, useRef, useState, useLayoutEffect } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import {
  ADVICE_CHUNK,
  useAdviceState,
  readAdvice,
  useAskIdeas,
  useIdeaAdvice,
  useIdeaAiStatus,
  useRequestAdvice,
  useUpdateIdeaAiSettings,
  type AdviceOutcome,
  type AskAction,
  type AskResult,
  type AskSource,
  type IdeaAdvice,
  type IdeaAiStatus,
} from '../../api/ideaAi';
import { ideaRuleError, useCreateTestTicket, useMergeIdea, useMoveIdea } from '../../api/ideas';
import { FooterNote, ModalShell, Spacer } from '../docs/docsShared';
import { useProjectRights } from './ideaRights';
import { dateIn, shortDate, demandLine } from './ideaShared';
import type { Undoable } from './ideaUndo';
import { STAGE_LABELS, type IdeaScope, type IdeaStage, type SimilarItem } from '../../types/idea';
import { openIdeaSource } from './ideaSource';
import { MarkdownRenderer } from '../MarkdownRenderer';
import { relativeTime } from '../../utils/relativeTime';
import { useToast } from '../Toast';
import { AiUnavailable } from './IdeaAiPanel';
import type { Decision } from './useIdeaMoves';
import { LineIcon } from '../ui/LineIcon';
import { IdeaIcon } from './ideaIcons';

const money = (n: number) => (n < 0.01 ? `$${n.toFixed(3)}` : `$${n.toFixed(2)}`);
/** " · $0.004" once a run reported a real cost, nothing otherwise (the design shows no estimate before a run). */
const costPart = (n: number) => (n > 0 ? ` · ${money(n)}` : '');
const VERB: Record<IdeaAdvice['action'], string> = {
  keep: 'Keep',
  park: 'Park',
  merge: 'Merge',
  archive: 'Archive',
  none: 'No suggestion',
};
/** What "Accept …" in the summary row takes in one go (IAI-1); archive is always one by one. */
const BULK: IdeaAdvice['action'][] = ['keep', 'merge', 'park'];

const count = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

/** Advice made earlier is read whenever AI help and triage advice are on, also at the cap. */
const adviceShown = (status?: IdeaAiStatus) => !!status?.settings.triageAdvice && status.state !== 'off';

/** The failures whose own words tell the person what to do; anything else is just "did not answer". */
const SAID = new Set([
  'cap',
  'off',
  'paused',
  'limit',
  'unavailable',
  'old_cli',
  'not_member',
  'moved',
  'stopped_waiting',
]);

/** Said of a question the person, or the time limit, gave up on. */
const STOPPED = 'Stopped waiting for the answer.';

/**
 * "Idea AI did not answer. Nothing was changed." with Try again. What the model or the CLI printed is never shown.
 * @param props.code - Why, as the server names it; only the codes a person can act on add their `message`.
 * @param props.note - One more sentence, such as how many ideas have no advice.
 */
function NoAnswer({
  member,
  code,
  message,
  note,
  onRetry,
  busy,
  byHand,
  stopped,
  onOpenSettings,
}: {
  member?: string | null;
  code?: string;
  message?: string;
  note?: string;
  onRetry?: () => void;
  busy?: boolean;
  /** In Triage the ideas can also be sorted without advice. */
  byHand?: boolean;
  /** Some ideas were read before the AI stopped. */
  stopped?: boolean;
  onOpenSettings?: () => void;
}) {
  const signedOut = code === 'signed_out';
  return (
    <div className="is-banner is-banner-risk is-no-answer" role="alert" data-testid="no-answer">
      <LineIcon name="warning" size={16} />
      <div>
        <b>
          {member ?? 'Idea AI'} {stopped ? 'stopped part way' : 'did not answer'}
        </b>
        <div>
          {/* the server's sentence ends with what the CLI printed, which is not shown */}
          {signedOut ? 'Claude Code is signed out. Sign it in, then try again. ' : ''}
          {message && SAID.has(code ?? '') ? `${message} ` : ''}
          {note ? `${note} ` : ''}Nothing was changed.
          {byHand && (onRetry ? ' Try again, or sort by hand.' : ' You can sort by hand.')}
        </div>
        {signedOut && onOpenSettings && (
          <button type="button" className="is-btn is-btn-sm" onClick={onOpenSettings}>
            Open AI settings
          </button>
        )}
        {onRetry && (
          <button type="button" className="is-btn is-btn-sm" onClick={onRetry} disabled={busy}>
            <LineIcon name="refresh" size={13} />
            Try again
          </button>
        )}
      </div>
    </div>
  );
}

/** What is left to say about a request for advice that did not reach every idea. */
interface AdviceFailure {
  ids: string[];
  code?: string;
  message?: string;
  note?: string;
  stopped?: boolean;
}

function failureOf(out: AdviceOutcome, asked: number): AdviceFailure | null {
  if (out.left.length === 0) return null;
  const why = out.stopped ?? out.errors[0];
  const stopped = !!out.stopped && out.advice.length + out.none.length > 0;
  const fresh = stopped ? 'new ' : '';
  return {
    stopped,
    ids: out.left,
    code: why?.code,
    message: why?.message,
    note: asked > 1 ? `${out.left.length} of ${count(asked, 'idea')} got no ${fresh}advice.` : undefined,
  };
}

/** "Merge and Park", "Keep, Merge and Park". */
function joinVerbs(actions: IdeaAdvice['action'][]): string {
  const words = BULK.filter((a) => actions.includes(a)).map((a) => VERB[a]);
  return words.length > 1 ? `${words.slice(0, -1).join(', ')} and ${words[words.length - 1]}` : (words[0] ?? '');
}

/** One line of the bulk accept confirmation: what will happen to the idea. */
function moveLine(a: IdeaAdvice, title: string): string {
  if (a.action === 'merge') return `Merge “${title}” into “${a.targetTitle ?? a.targetId}”`;
  if (a.action === 'park') return `Park “${title}” until ${shortDate(dateIn(a.parkDays ?? 30))}`;
  return `Keep “${title}”: it moves to Exploring`;
}

/**
 * "Accept Merge and Park": one confirmation that lists every move, then each move is made as its own dialog would
 * (IAI-1). It is an extra action: the Accept of each row still opens that row's dialog.
 */
function BulkAcceptDialog({
  items,
  titles,
  onClose,
  onDecided,
}: {
  items: IdeaAdvice[];
  titles: Record<string, string>;
  onClose: () => void;
  onDecided?: (what: Undoable) => void;
}) {
  const toast = useToast();
  const move = useMoveIdea();
  const merge = useMergeIdea();
  const state = useAdviceState();
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState<string[]>([]);
  const title = (a: IdeaAdvice) => titles[a.ideaId] ?? a.ideaId;

  /** Makes one advised move as its own dialog would; a move that is not a merge is added to `moved`. */
  async function make(a: IdeaAdvice, moved: Undoable['ideas']) {
    if (a.action === 'merge' && a.targetId) {
      await merge.mutateAsync({ id: a.ideaId, from: 'inbox', intoId: a.targetId });
      onDecided?.({
        kind: 'merge',
        did: 'Merge',
        targetId: a.targetId,
        message: `Merged “${title(a)}”`,
        ideas: [{ id: a.ideaId, title: title(a), at: null }],
        when: Date.now(),
      });
      return;
    }
    const to =
      a.action === 'park'
        ? ({ to: 'parked', parkUntil: dateIn(a.parkDays ?? 30), via: 'Park' } as const)
        : ({ to: 'exploring', via: 'Keep' } as const);
    const after = await move.mutateAsync({ id: a.ideaId, from: 'inbox', ...to });
    moved.push({ id: a.ideaId, title: title(a), at: after.stageChangedAt });
  }

  async function accept() {
    setBusy(true);
    const failed: string[] = [];
    const moved: Undoable['ideas'] = [];
    let done = 0;
    for (const a of items) {
      try {
        await make(a, moved);
        state.mutate({ id: a.id, state: 'accepted' });
        done += 1;
      } catch (e) {
        failed.push(`${title(a)}: ${ideaRuleError(e).message}`);
      }
    }
    setBusy(false);
    // the moves are one decision: one Undo (or Z) takes them all back
    if (moved.length)
      onDecided?.({
        kind: 'move',
        did: 'Move',
        message: `Accepted ${moved.length} suggestion${moved.length === 1 ? '' : 's'}`,
        ideas: moved,
        when: Date.now(),
      });
    // where the decision has a strip with Undo, the strip says it; merges have a strip each, so then the total is said
    if (done && (!onDecided || done > moved.length))
      toast.success(`Accepted ${done} suggestion${done === 1 ? '' : 's'}`);
    if (failed.length) setErrors(failed);
    else onClose();
  }

  return (
    <ModalShell
      width={460}
      ariaLabel="Accept these suggestions"
      title={`Accept ${joinVerbs(items.map((a) => a.action))}?`}
      subtitle="Each move is made as its own dialog would make it. Archive is always one by one."
      onClose={onClose}
      footer={
        <>
          {errors.length > 0 && <FooterNote>{errors.join(' · ')}</FooterNote>}
          <Spacer />
          <button type="button" className="is-btn" onClick={onClose}>
            {errors.length ? 'Close' : 'Cancel'}
          </button>
          {!errors.length && (
            <button
              type="button"
              className="is-btn is-btn-primary"
              onClick={accept}
              disabled={busy}
              data-testid="bulk-accept-confirm"
            >
              Accept {items.length} move{items.length === 1 ? '' : 's'}
            </button>
          )}
        </>
      }
    >
      <ul className="is-root is-dlg-body" data-testid="bulk-accept-moves" style={{ margin: 0, paddingLeft: 32 }}>
        {items.map((a) => (
          <li key={a.id} style={{ padding: '3px 0' }}>
            {moveLine(a, title(a))}
            <div className="is-muted">{a.reason}</div>
          </li>
        ))}
      </ul>
    </ModalShell>
  );
}

/** "✧ 3 suggestions" beside the Inbox heading; `fallback` while there are none. */
export function AdviceCount({
  projectId,
  ideaIds,
  fallback,
}: {
  projectId: string | null;
  ideaIds: string[];
  fallback: string;
}) {
  const status = useIdeaAiStatus(projectId).data;
  const advice = useIdeaAdvice(ideaIds, adviceShown(status), true).data;
  const n = adviceShown(status) ? (advice ?? []).filter((a) => a.action !== 'none').length : 0;
  if (n === 0) return <span className="is-muted">{fallback}</span>;
  return (
    <span className="is-advice-n">
      <IdeaIcon name="sparkle" size={11} />
      {count(n, 'suggestion')}
    </span>
  );
}

/** What the summary row says about the new ideas, before and after the AI read them. */
function adviceLine(member: string, ideas: number, read: number, open: number) {
  if (read === 0) {
    const what = ideas === 1 ? 'new idea' : `${ideas} new ideas`;
    return `${member} can read the ${what} and suggest Keep, Park, Merge or Archive.`;
  }
  const many = read < ideas ? `${read} of the ${ideas}` : `the ${ideas}`;
  const what = ideas === 1 ? 'the new idea' : `${many} new ideas`;
  const next = open ? 'You decide. Archive is always one by one.' : 'It had no suggestion.';
  return `${member} read ${what}. ${next}`;
}

/** The words of the button that asks for advice; a long request says how far it is. */
function adviceButton(pending: boolean, ideas: number, done: number) {
  if (!pending) return 'Get advice';
  return ideas > ADVICE_CHUNK ? `Reading… ${done} of ${ideas}` : 'Reading…';
}

/**
 * The summary row at the top of the Inbox list: ask the AI to read the new ideas and suggest what to do with each. It
 * never presses a button; "Accept" on a row opens the same dialog a person would use. At the cap the advice already
 * made stays.
 */
export function AdviceBar({
  projectId,
  ideaIds,
  onOpenSettings,
  onDecided,
  titles = {},
}: {
  projectId: string | null;
  ideaIds: string[];
  onOpenSettings?: () => void;
  /** Told of what a bulk accept did, so that it can be undone. */
  onDecided?: (what: Undoable) => void;
  /** Idea titles by id, for the moves listed by "Accept Merge and Park". */
  titles?: Record<string, string>;
}) {
  const toast = useToast();
  const status = useIdeaAiStatus(projectId).data;
  const advice = useIdeaAdvice(ideaIds, adviceShown(status), true);
  const request = useRequestAdvice();
  const [bulk, setBulk] = useState(false);
  const [failure, setFailure] = useState<AdviceFailure | null>(null);
  const [done, setDone] = useState(0);
  const qc = useQueryClient();
  // one request at a time, also for two clicks in the same instant
  const asking = useRef(false);
  // the advice there was when the last request was sent: only what came after it was read by that request
  const before = useRef(new Set<string | number>());
  if (!status || !adviceShown(status)) return null;
  const on = status.state === 'on';
  const read = advice.data ?? [];
  const open = read.filter((a) => a.action !== 'none');
  const bulkItems = open.filter((a) => BULK.includes(a.action) && !a.stale && (a.action !== 'merge' || a.targetId));
  const member = status.member ?? 'Idea AI';
  // an idea sorted since the request failed is not paid for again
  const toRetry = failure?.ids.filter((id) => ideaIds.includes(id)) ?? [];

  async function ask(ids: string[]) {
    if (asking.current) return;
    asking.current = true;
    before.current = new Set((advice.data ?? []).map((a) => a.id));
    setFailure(null);
    setDone(0);
    try {
      const res = await request.mutateAsync({ ids, onProgress: setDone });
      setFailure(failureOf(res, ids.length));
      if (res.advice.length + res.none.length > 0) {
        const quiet = res.none.length;
        toast.info(
          count(res.advice.length, 'suggestion'),
          quiet ? `${quiet} left to you: the AI was not sure.` : undefined,
        );
      }
    } finally {
      asking.current = false;
    }
  }

  /** Try again: what was read before the answer was lost is shown, not paid for again. */
  async function retry(ids: string[]) {
    const read = await readAdvice(ids).catch((): IdeaAdvice[] => []);
    const got = (a: IdeaAdvice) => !a.stale && !before.current.has(a.id);
    const unread = ids.filter((id) => !read.some((a) => a.ideaId === id && got(a)));
    if (unread.length) return ask(unread);
    setFailure(null);
    await qc.invalidateQueries({ queryKey: ['ideas', 'ai'] });
  }

  const line = adviceLine(member, ideaIds.length, read.length, open.length);

  return (
    <>
      {!on && <AiUnavailable status={status} onOpenSettings={onOpenSettings} />}
      {(on || open.length > 0) && (
        <div className="is-advice-sum" data-testid="advice-bar">
          <IdeaIcon name="sparkle" size={14} color="#6D5DD3" />
          <div className="is-grow">
            {line}
            {on && status.runner && <span className="is-muted"> Runs on {status.runner}.</span>}
            {on && read.length > 0 && !request.isPending && (
              <>
                {' '}
                <button type="button" className="is-link" onClick={() => void ask(ideaIds)}>
                  Ask again
                </button>
              </>
            )}
          </div>
          {bulkItems.length > 0 && (
            <button type="button" className="is-btn is-btn-sm" onClick={() => setBulk(true)} data-testid="bulk-accept">
              <IdeaIcon name="check" size={13} />
              Accept {joinVerbs(bulkItems.map((a) => a.action))}
            </button>
          )}
          {on && (read.length === 0 || request.isPending) && (
            <button
              type="button"
              className="is-btn is-btn-sm"
              onClick={() => void ask(ideaIds)}
              disabled={request.isPending || ideaIds.length === 0}
            >
              {adviceButton(request.isPending, ideaIds.length, done)}
            </button>
          )}
          {bulk && (
            <BulkAcceptDialog items={bulkItems} titles={titles} onClose={() => setBulk(false)} onDecided={onDecided} />
          )}
        </div>
      )}
      {failure && toRetry.length > 0 && (
        <NoAnswer
          member={status.member}
          {...failure}
          byHand
          busy={request.isPending}
          onRetry={on ? () => void retry(toRetry) : undefined}
          onOpenSettings={onOpenSettings}
        />
      )}
    </>
  );
}

/** "AI advice is on for this project" and its switch, in the triage header (the same setting as Settings › Idea Space). */
export function AdviceSwitch({ projectId }: { projectId: string | null }) {
  const status = useIdeaAiStatus(projectId).data;
  const update = useUpdateIdeaAiSettings(projectId);
  const toast = useToast();
  const rights = useProjectRights(projectId);
  if (!projectId || !status || !status.settings.enabled) return null;
  const on = status.settings.triageAdvice;
  return (
    <label className="is-advice-switch" title={`AI advice is ${on ? 'on' : 'off'} for this project`}>
      <span className="is-muted">AI advice is {on ? 'on' : 'off'} for this project</span>
      <input
        type="checkbox"
        role="switch"
        checked={on}
        disabled={update.isPending || !rights.own}
        title={rights.own ? undefined : 'Only project owners change the AI settings.'}
        aria-label="AI advice in triage"
        data-testid="advice-switch"
        onChange={(e) =>
          update.mutate(
            { triageAdvice: e.target.checked },
            { onError: (err) => toast.error('Could not change the setting', ideaRuleError(err).message) },
          )
        }
      />
    </label>
  );
}

const confidence = (a: IdeaAdvice) => a.confidence[0].toUpperCase() + a.confidence.slice(1);

/** The reason of a row; a merge says how alike the two are and which idea it means. */
function rowReason(a: IdeaAdvice): string {
  if (a.action !== 'merge' || a.stale || !a.similarity || !a.targetTitle) return a.reason;
  const stage = a.targetStage ? ` (${STAGE_LABELS[a.targetStage]})` : '';
  return `It is ${Math.round(a.similarity * 100)}% the same as “${a.targetTitle}”${stage}. ${a.reason}`;
}

/** The advice for one Inbox row: what to do, why, how sure; Accept opens the same dialog as the key would. */
export function RowAdvice({
  projectId,
  ideaId,
  ideaIds,
  onAccept,
  readOnly = false,
}: {
  projectId: string | null;
  ideaId: string;
  /** Shows the advice with nothing to press. */
  readOnly?: boolean;
  /** All the ids of the list, so this reads the same cached advice as the summary row. */
  ideaIds: string[];
  onAccept: (decision: Decision, advice: IdeaAdvice) => void;
}) {
  const status = useIdeaAiStatus(projectId).data;
  const shown = adviceShown(status);
  const all = useIdeaAdvice(ideaIds, shown, true).data?.filter((a) => a.ideaId === ideaId) ?? [];
  const advice = all.find((a) => a.action !== 'none');
  const notSure = all.find((a) => a.action === 'none');
  const state = useAdviceState();
  if (!shown) return null;
  if (!advice && notSure) {
    // the AI read it and had no suggestion (IAI-1): said so, nothing to accept
    return (
      <div className="is-row-advice is-row-unsure" data-testid={`row-advice-${ideaId}`}>
        <span className="is-muted" title={notSure.reason || undefined} data-testid={`row-not-sure-${ideaId}`}>
          No suggestion: not sure
        </span>
      </div>
    );
  }
  if (!advice) return null;
  return (
    <div className="is-row-advice" data-testid={`row-advice-${ideaId}`}>
      <span className="is-advice-chip">
        <IdeaIcon name="sparkle" size={11} />
        {VERB[advice.action]}
      </span>
      <div className="is-row-advice-reason">{rowReason(advice)}</div>
      <div className="is-row-advice-foot">
        <span className="is-muted">
          Confidence: <b>{confidence(advice)}</b>
          {advice.stale && (advice.targetGone ? ' · The idea to merge into is closed' : ' · Changed since the advice')}
        </span>
        <span className="is-grow" />
        {!readOnly && !advice.stale && (
          <button
            type="button"
            className="is-btn is-btn-sm"
            onClick={() => onAccept(advice.action as Decision, advice)}
          >
            <IdeaIcon name="check" size={13} />
            Accept
          </button>
        )}
        {!readOnly && (
          <button
            type="button"
            className="is-btn is-btn-sm"
            onClick={() => state.mutate({ id: advice.id, state: 'ignored' })}
          >
            Ignore
          </button>
        )}
      </div>
    </div>
  );
}

/** "Read 14 ideas and 3 Docs · 12 s ago". */
function readLine(a: IdeaAdvice): string {
  const docs = a.docsRead ? ` and ${count(a.docsRead, 'Doc')}` : '';
  const read = a.ideasRead ? `Read ${count(a.ideasRead, 'idea')}${docs} · ` : '';
  return `${read}${relativeTime(a.createdAt)}`;
}

/** The advice for the idea in focus: what to do and why; Accept does what a person would with one key. */
export function AdviceCard({
  projectId,
  ideaId,
  onAccept,
  onOpenIdea,
  onNotSure,
  onOpenSettings,
  readOnly = false,
}: {
  projectId: string | null;
  ideaId: string;
  onOpenSettings?: () => void;
  /** Shows the advice with nothing to press. */
  readOnly?: boolean;
  onAccept: (decision: Decision, advice: IdeaAdvice) => void;
  /** Opens the idea a merge is into. */
  onOpenIdea: (ideaId: string) => void;
  onNotSure?: () => void;
}) {
  const status = useIdeaAiStatus(projectId).data;
  const shown = adviceShown(status);
  const all = useIdeaAdvice([ideaId], shown, true).data;
  const state = useAdviceState();
  const request = useRequestAdvice();
  const [failure, setFailure] = useState<AdviceFailure | null>(null);
  if (!status || !shown || !all) return null;
  const advice = all.find((a) => a.action !== 'none');
  const on = status.state === 'on';
  async function again() {
    setFailure(null);
    setFailure(failureOf(await request.mutateAsync({ ids: [ideaId] }), 1));
  }
  const noAnswer = failure && (
    <NoAnswer
      member={status.member}
      {...failure}
      byHand
      busy={request.isPending}
      onRetry={on ? () => void again() : undefined}
      onOpenSettings={onOpenSettings}
    />
  );
  if (!advice) {
    return (
      <>
        {all.length > 0 && (
          <div className="is-advice-none" data-testid="advice-none">
            No suggestion. The AI did not find enough to say anything useful, so it left this one to you.
          </div>
        )}
        {noAnswer}
      </>
    );
  }
  const decision = advice.action as Decision;
  const reasons = advice.reasons?.length ? advice.reasons : [advice.reason].filter(Boolean);
  const merge = advice.action === 'merge';
  return (
    <section className="is-advice-card" data-testid="advice-card" aria-label="Advice">
      <div className="is-advice-head">
        <IdeaIcon name="sparkle" size={15} color="#6D5DD3" />
        <b>
          Why {status.member ?? 'the AI'} suggests {VERB[advice.action]}
          {advice.action === 'park' && advice.parkDays ? ` for ${advice.parkDays} days` : ''}
        </b>
      </div>
      {advice.hidden ? (
        <div className="is-advice-why is-muted">The reasons come from something you cannot open.</div>
      ) : (
        <ul className="is-advice-why">
          {(reasons.length ? reasons : ['The AI gave no reason.']).map((r) => (
            <li key={r}>{r}</li>
          ))}
        </ul>
      )}
      {merge && advice.targetId && advice.targetTitle && (
        <div className="is-advice-target">
          <div className="is-grow">
            <b>{advice.targetTitle}</b>
            <span className="is-muted">
              {demandLine({ stage: advice.targetStage, votes: advice.targetVotes } as SimilarItem)}
            </span>
          </div>
          <button type="button" className="is-btn is-btn-sm" onClick={() => onOpenIdea(advice.targetId ?? '')}>
            Open
          </button>
        </div>
      )}
      {advice.stale && (
        <div className="is-banner is-banner-warn">
          <div style={{ flex: 1 }}>
            {advice.targetGone ? (
              <b>The idea it would merge into is no longer open.</b>
            ) : (
              <>
                <b>This idea changed since the advice.</b> The idea was edited after {status.member ?? 'Idea AI'} read
                it.
              </>
            )}{' '}
            {!readOnly && 'Ask again before accepting.'}
          </div>
          {on && !readOnly && (
            <button
              type="button"
              className="is-btn is-btn-sm"
              onClick={() => void again()}
              disabled={request.isPending}
            >
              <LineIcon name="refresh" size={13} />
              Ask again
            </button>
          )}
        </div>
      )}
      <div className="is-advice-do">
        {!readOnly && !advice.stale && (
          <>
            <button
              type="button"
              className="is-btn is-btn-md is-btn-primary"
              onClick={() => onAccept(decision, advice)}
            >
              <IdeaIcon name={merge ? 'merge' : 'check'} size={13} />
              {merge ? 'Merge into it' : 'Accept'}
            </button>
            <button
              type="button"
              className="is-btn is-btn-md"
              onClick={() => {
                state.mutate({ id: advice.id, state: 'ignored' });
                onNotSure?.();
              }}
            >
              {merge ? 'Not the same' : 'Ignore'}
            </button>
          </>
        )}
        <span className="is-grow" />
        <span className="is-muted is-advice-read" title={costPart(advice.cost).replace(' · ', 'Cost ')}>
          {readLine(advice)}
        </span>
      </div>
      {noAnswer}
    </section>
  );
}

/** Marks advice accepted once the person did it. */
export function useAcceptAdvice() {
  const state = useAdviceState();
  return (id: string) => state.mutate({ id, state: 'accepted' });
}

const ASK_STARTERS = ['What should we test next?', 'Which ideas are stale?', 'What is ready to promote?'];

const STAGE_DOT: Partial<Record<IdeaStage, string>> = {
  inbox: 'var(--stage-dot-inbox, #B07A0E)',
  exploring: 'var(--stage-dot-exploring, #2F6FB0)',
  ready: 'var(--stage-dot-ready, #2E6F40)',
  building: 'var(--stage-dot-building, #B4571F)',
  shipped: 'var(--stage-dot-shipped, #6D5DD3)',
};

/** What a source chip reads: a ticket's key, a Doc's or an idea's title. */
function sourceName(source: AskSource): string {
  if (source.kind === 'ticket') return source.id;
  return source.kind === 'doc' ? `Doc: ${source.title}` : source.title || source.id;
}

/** The words of the button for the test ticket of one assumption. */
function testTicketButton(ticket: string | undefined) {
  if (ticket === MAKING) return 'Creating…';
  return ticket ? `Created ${ticket}` : 'Create test ticket';
}

/** The colour of a source chip's dot. */
function sourceDot(source: AskSource): string {
  if (source.kind === 'doc') return '#2E6F40';
  // a ticket is drawn as everywhere else in Idea Space: green once done, orange before
  if (source.kind === 'ticket') return source.status === 'done' ? '#2E6F40' : '#E8861A';
  return (source.stage && STAGE_DOT[source.stage]) || '#9AA8A0';
}

/** The answer as Markdown; as plain text when that leaves nothing to read (it was all raw HTML). */
function AnswerText({
  answer,
  projectId,
  onOpenTicket,
}: {
  answer: string;
  projectId?: string;
  onOpenTicket: (id: string) => void;
}) {
  const box = useRef<HTMLDivElement>(null);
  const [plain, setPlain] = useState(false);
  useLayoutEffect(() => {
    // a picture or a drawing has no text and is still something to read
    const el = box.current;
    if (el && !el.textContent?.trim() && !el.querySelector('img, svg, canvas, video, iframe')) setPlain(true);
  }, [answer]);
  return (
    <div ref={box} className={plain ? 'is-answer-plain' : undefined}>
      {plain ? (
        answer
      ) : (
        <MarkdownRenderer untrusted docs={projectId ? { projectId, onOpenTicket, ticketsAsText: true } : undefined}>
          {answer}
        </MarkdownRenderer>
      )}
    </div>
  );
}

/** One question of the Ask panel and what came of it. */
interface AskTurn {
  id: number;
  q: string;
  a?: AskResult;
  error?: { code: string; message: string };
}

/** Whether a question has neither its answer nor its error yet. */
const waiting = (t: AskTurn) => !t.a && !t.error;

/** "Ask about ideas": a side panel; an answer lists the ideas, tickets and Docs it used. */
export function AskPanel({
  projectId,
  scope,
  onClose,
  onOpenIdea,
  onOpenTicket,
  onOpenSettings,
}: {
  projectId?: string;
  scope: IdeaScope;
  onClose: () => void;
  onOpenIdea: (id: string) => void;
  onOpenTicket: (id: string) => void;
  onOpenSettings?: () => void;
}) {
  const status = useIdeaAiStatus(projectId ?? null).data;
  const ask = useAskIdeas();
  const rights = useProjectRights(projectId ?? null);
  const memory = `${scope} ${projectId ?? ''}`;
  const [q, setQ] = useState(() => keptAsk(memory).q);
  const [turns, setTurns] = useState<AskTurn[]>(() => keptAsk<AskTurn>(memory).turns);
  const [creating, setCreating] = useState<AskAction | null>(null);
  // the test tickets made from here, by assumption, so that a button is not pressed for a second one
  const [made, setMade] = useState<Record<string, string>>(() => keptAsk(memory).made);
  // one question at a time, also for two presses in the same instant, or one asked before the panel was closed
  const [busy, setBusy] = useState(() => keptAsk<AskTurn>(memory).turns.some(waiting));
  const asking = useRef(busy);
  const input = useRef<HTMLInputElement | null>(null);
  // the question field takes the focus as the panel opens
  const openInput = useCallback((el: HTMLInputElement | null) => {
    input.current = el;
    el?.focus();
  }, []);
  // closing the panel loses neither the answers nor the questions
  useEffect(() => keepAsk(memory, turns, q, made), [memory, turns, q, made]);
  // the answer to a question asked before the panel was opened again; a layout effect, so none slips in between
  useLayoutEffect(
    () =>
      hearAnswers<AskTurn>(
        memory,
        (turn) => {
          setTurns((t) => t.map((x) => (x.id === turn.id ? turn : x)));
          if (waiting(turn)) return;
          asking.current = false;
          setBusy(false);
        },
        (assumptionId, ticket) => setMade((m) => ({ ...m, [assumptionId]: ticket })),
      ),
    [memory],
  );
  // Esc still closes the panel after a click beside it has taken the focus out
  useEffect(() => {
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && e.target === document.body && !creating && onClose();
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  }, [creating, onClose]);

  async function send(text: string, again?: number) {
    // the button that was pressed goes away or is disabled: the focus stays in the panel, so Esc still closes it
    input.current?.focus();
    if (asking.current) return false;
    asking.current = true;
    setBusy(true);
    const id = again ?? Date.now();
    const put = (turn: AskTurn) => {
      setTurns((t) => t.map((x) => (x.id === id ? turn : x)));
      answerKept(memory, turn);
    };
    if (again === undefined) setTurns((t) => [...t, { id, q: text }]);
    else put({ id, q: text });
    const signal = askSignal(id);
    try {
      put({ id, q: text, a: await ask.mutateAsync({ question: text, projectId, scope, signal }) });
    } catch (e) {
      const why = signal.reason === TIMED_OUT ? `No answer came in time. ${STOPPED}` : STOPPED;
      put({ id, q: text, error: signal.aborted ? { message: why, code: 'stopped_waiting' } : ideaRuleError(e) });
    } finally {
      askDone(id);
      asking.current = false;
      setBusy(false);
    }
    return true;
  }

  const on = status?.state === 'on' && status.settings.ask;
  const unasked = ASK_STARTERS.filter((s) => !turns.some((t) => t.q === s));
  const starters = unasked.length ? unasked : ASK_STARTERS;
  return (
    <div
      className="is-contents"
      role="none"
      onKeyDown={(e) => e.key === 'Escape' && !e.nativeEvent.isComposing && !creating && onClose()}
    >
      <aside
        className="is-ai-panel is-ai-panel-docked is-ask-panel"
        aria-label="Ask about ideas"
        data-testid="ask-panel"
      >
        <header className="is-ai-head">
          <IdeaIcon name="sparkle" size={15} color="#6D5DD3" />
          <b>Ask about ideas</b>
          <span style={{ flex: 1 }} />
          {/* the team that would answer is named before anything is sent: with the first one paused it is another */}
          {status?.member && (
            <span className="is-muted">{status.runner ? `${status.member} · ${status.runner}` : status.member}</span>
          )}
          <button type="button" className="is-btn is-btn-ghost is-btn-sm" onClick={onClose} aria-label="Close">
            <LineIcon name="close" size={14} />
          </button>
        </header>
        {status && status.state !== 'on' && <AiUnavailable status={status} onOpenSettings={onOpenSettings} />}
        {status?.state === 'on' && !status.settings.ask && (
          <div className="is-banner">Ask about ideas is turned off for this project.</div>
        )}
        <div className="is-ai-body">
          {turns.length === 0 && on && (
            <div className="is-muted">
              Ask about the ideas in this view. It reads up to 80 of them at a time, answers list what they used, and
              nothing is changed.
            </div>
          )}
          {turns.map((t) => (
            <div key={t.id} className="is-turn">
              <div className="is-turn-you">{t.q}</div>
              {t.a ? (
                <div className="is-answer" data-testid="ask-answer">
                  <div className="is-answer-head">
                    <IdeaIcon name="sparkle" size={13} />
                    {status?.member ?? t.a.member}
                  </div>
                  <AnswerText
                    answer={t.a.answer}
                    projectId={projectId}
                    onOpenTicket={(id) => {
                      leaveAsk();
                      onOpenTicket(id);
                    }}
                  />
                  {t.a.sources.length > 0 && (
                    <div className="is-source-chips">
                      {t.a.sources.map((s) => (
                        <button
                          key={s.id}
                          type="button"
                          className="is-source-chip"
                          onClick={() => {
                            if (s.kind !== 'idea') leaveAsk();
                            if (s.kind === 'ticket') onOpenTicket(s.id);
                            else if (s.kind === 'doc')
                              openIdeaSource({ source: 'doc', sourceRef: { id: s.id, label: s.title } });
                            else onOpenIdea(s.id);
                          }}
                          title={s.kind === 'doc' ? s.title : `${s.id} · ${s.title}`}
                        >
                          <span className="is-dot" style={{ background: sourceDot(s) }} />
                          <span className="is-source-chip-t">{sourceName(s)}</span>
                        </button>
                      ))}
                    </div>
                  )}
                  {(t.a.actions ?? []).length > 0 && (
                    <div className="is-answer-do" data-testid="ask-actions">
                      {(t.a.actions ?? []).map((act) => {
                        if (act.kind === 'open_idea')
                          return (
                            <button
                              key={`o-${act.ideaId}`}
                              type="button"
                              className="is-btn is-btn-sm"
                              title={`${act.ideaId} · ${act.ideaTitle}`}
                              onClick={() => onOpenIdea(act.ideaId)}
                            >
                              <IdeaIcon name="arrowUpRight" size={13} />
                              <span className="is-source-chip-t">
                                {(t.a?.actions ?? []).filter((a) => a.kind === 'open_idea').length > 1
                                  ? `Open “${act.ideaTitle}”`
                                  : 'Open the idea'}
                              </span>
                            </button>
                          );
                        const ticket = made[act.assumptionId ?? ''];
                        return (
                          <button
                            key={`t-${act.ideaId}-${act.assumptionId}`}
                            type="button"
                            className="is-btn is-btn-sm"
                            title={ticket && ticket !== MAKING ? `Open ${ticket}` : act.assumptionText}
                            disabled={ticket === MAKING}
                            onClick={() => {
                              if (!ticket) return setCreating(act);
                              leaveAsk();
                              onOpenTicket(ticket);
                            }}
                          >
                            <IdeaIcon name={ticket && ticket !== MAKING ? 'check' : 'flask'} size={13} />
                            {testTicketButton(ticket)}
                          </button>
                        );
                      })}
                    </div>
                  )}
                  <div className="is-muted is-answer-read" title={costPart(t.a.cost).replace(' · ', 'Cost ')}>
                    Read {count(t.a.ideasRead, 'idea')}
                    {t.a.assumptionsRead === undefined ? '' : `, ${count(t.a.assumptionsRead, 'assumption')}`}. Answers
                    can be wrong; check the sources.
                  </div>
                </div>
              ) : t.error ? (
                <NoAnswer
                  member={status?.member}
                  {...t.error}
                  busy={busy}
                  onRetry={on ? () => void send(t.q, t.id) : undefined}
                  onOpenSettings={onOpenSettings}
                />
              ) : (
                <div className="is-muted is-ask-waiting">
                  {'Reading the ideas…'}
                  <button type="button" className="is-link" onClick={() => stopAsk(t.id)}>
                    Stop waiting
                  </button>
                </div>
              )}
            </div>
          ))}
        </div>
        {on && !rights.write && (
          <div className="is-banner">Only members can ask the AI. You can still read what it suggested.</div>
        )}
        {on && rights.write && (
          <form
            className="is-ai-input"
            onSubmit={(e) => {
              e.preventDefault();
              // the question stays in the box while another one is being answered
              if (!q.trim() || busy) return;
              void send(q.trim());
              setQ('');
            }}
          >
            <div className="is-starter-chips">
              {starters.map((s) => (
                <button key={s} type="button" className="is-starter-chip" disabled={busy} onClick={() => void send(s)}>
                  {s}
                </button>
              ))}
            </div>
            <div className="is-ask-box">
              <input
                ref={openInput}
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder="Ask about your ideas…"
                aria-label="Ask about your ideas"
                maxLength={1000}
              />
              <button type="submit" aria-label="Send" disabled={!q.trim() || busy}>
                <LineIcon name="send" size={16} />
              </button>
            </div>
          </form>
        )}
        {creating && (
          <CreateTestTicketDialog
            action={creating}
            onClose={() => setCreating(null)}
            // kept with the conversation as well: the panel may be closed by the time the ticket exists
            onMade={(ticket) => {
              setMade((m) => ({ ...m, [creating.assumptionId ?? '']: ticket }));
              keepMade(memory, creating.assumptionId ?? '', ticket);
            }}
          />
        )}
      </aside>
    </div>
  );
}

/**
 * "Create test ticket" from an Ask answer (IAI-3): the usual test ticket of an assumption, filled in with what the
 * answer suggested. Nothing is created until the person presses Create; the title can be changed first.
 */
export function CreateTestTicketDialog({
  action,
  onClose,
  onMade,
}: {
  action: AskAction;
  onClose: () => void;
  /** Told {@link MAKING} when Create is pressed, then the ticket, or '' when none was made. */
  onMade?: (ticketId: string) => void;
}) {
  const toast = useToast();
  const create = useCreateTestTicket();
  const [title, setTitle] = useState(action.title ?? `Test: ${action.assumptionText ?? ''}`);
  const [error, setError] = useState<string | null>(null);
  // the dialog can be closed, with or without its panel, while the ticket is being made
  const here = useRef(true);
  useEffect(() => {
    here.current = true;
    return () => {
      here.current = false;
    };
  }, []);

  async function submit() {
    if (!action.assumptionId || !title.trim()) return;
    setError(null);
    onMade?.(MAKING);
    try {
      const res = await create.mutateAsync({
        id: action.ideaId,
        assumptionId: action.assumptionId,
        title: title.trim(),
      });
      toast.success(
        `Created ${res.ticket.id}`,
        'It tests this assumption. When it is Done you are asked what it showed.',
      );
      onMade?.(res.ticket.id);
      if (here.current) onClose();
    } catch (e) {
      onMade?.('');
      if (here.current) setError(ideaRuleError(e).message);
      else toast.error("Couldn't create the test ticket", ideaRuleError(e).message);
    }
  }

  return (
    <ModalShell
      width={440}
      ariaLabel="Create a test ticket"
      title="Create a test ticket"
      subtitle={`For “${action.ideaTitle}”. Filled in from the answer; change what you want.`}
      onClose={onClose}
      footer={
        <>
          {error && <FooterNote>{error}</FooterNote>}
          <Spacer />
          <button type="button" className="is-btn" onClick={onClose}>
            Cancel
          </button>
          <button
            type="button"
            className="is-btn is-btn-primary"
            onClick={submit}
            disabled={create.isPending || !title.trim()}
            data-testid="create-test-confirm"
          >
            Create
          </button>
        </>
      }
    >
      <div className="is-root is-dlg-body" style={{ flex: 'none', background: 'transparent' }}>
        <label className="is-field">
          <span className="is-label">Title</span>
          <input
            className="is-input"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            aria-label="Title"
            maxLength={200}
          />
        </label>
        <div className="is-field">
          <span className="is-label">Tests the assumption</span>
          <span>{action.assumptionText}</span>
        </div>
      </div>
    </ModalShell>
  );
}
