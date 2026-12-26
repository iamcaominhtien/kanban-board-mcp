import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { ideaRuleError, useMoveIdea, useParkMany, useUndoIdeaMoves, useUndoMerge } from '../../api/ideas';
import type { Idea, IdeaStage } from '../../types/idea';
import { STAGE_LABELS } from '../../types/idea';
import { FooterNote, ModalShell, Spacer, plural } from '../docs/docsShared';
import { useToast } from '../Toast';
import { ArchiveDialog, KeepDialog, MergeDialog, type MergeSuggestion, PARK_MONTH, ParkDialog } from './TriageDialogs';
import { dateIn } from './ideaShared';
import { forgetMerge, rememberMerge, type Undoable } from './ideaUndo';

type Subject = Pick<Idea, 'id' | 'title' | 'projectId' | 'tags' | 'body' | 'description' | 'stage'>;

export type Decision = 'keep' | 'park' | 'merge' | 'archive';

/** What an accepted AI advice brings to a decision. */
export interface FromAdvice {
  /** Days the advice suggests parking for (Park opens on that date). */
  parkDays?: number | null;
  /** The idea the advice says to merge into (Merge opens with it chosen). */
  target?: MergeSuggestion;
  /** Called once the move is done, to mark the advice accepted. */
  onAccepted?: () => void;
}

interface Options {
  /** Promote was asked for (the Building stage is reached through Promote only). */
  onPromote: (idea: Subject) => void;
  /** Called after any change with what undoes it, e.g. to advance a triage list to the next idea. */
  onChanged?: (done: Undoable) => void;
  /** The caller shows the decision and its Undo itself, so no toast does. */
  ownUndo?: boolean;
}

/**
 * How an undo ended: how many ideas came back, and what is left that pressing Undo again can still take back (the
 * server did not answer), without the ideas that came back or that it refused.
 */
export interface UndoResult {
  undone: number;
  left: Undoable | null;
}

/** Whether a request that failed with this status is worth sending again. */
const canRetry = (status: number) => status < 400 || status >= 500;

/**
 * Says why some of the ideas of an undo could not be taken back.
 * @returns what pressing Undo again can still take back: those whose request is worth sending again, or null.
 */
function sayRefused(
  toast: ReturnType<typeof useToast>,
  done: Undoable,
  undone: number,
  refused: { id: string; message: string; status: number }[],
): Undoable | null {
  const why = refused[0].message;
  const which = done.ideas.find((i) => i.id === refused[0].id)?.title ?? refused[0].id;
  const some = undone ? `${undone} of ${done.ideas.length} are back. ` : '';
  toast.error(undone ? 'Not all of them could be undone' : 'Could not undo', `${some}“${which}”: ${why}`);
  const again = new Set(refused.filter((r) => canRetry(r.status)).map((r) => r.id));
  const left = { ...done, ideas: done.ideas.filter((i) => again.has(i.id)) };
  return left.ideas.length ? left : null;
}

/**
 * The one place that turns "move this idea to that stage" into the right dialog or request.
 * Keep, Park, Merge and Archive open their small dialogs; a move that skips the readiness checks asks first; every
 * accepted move shows a toast with Undo, and an undo that fails says so.
 * @returns `request(idea, to)`, `decide(idea, decision)` and `parkAll(ideas)` to call, `undo(done)` to take a decision
 * back, `parking` while ideas are being parked, and `dialogs` to render.
 */
export function useIdeaMoves({ onPromote, onChanged, ownUndo }: Options) {
  const toast = useToast();
  const move = useMoveIdea();
  const parkMany = useParkMany();
  const undoMoves = useUndoIdeaMoves();
  const undoMerge = useUndoMerge();
  const [dialog, setDialog] = useState<{ kind: Decision | 'skip-checks'; idea: Subject; advice?: FromAdvice } | null>(
    null,
  );

  const undo = useCallback(
    async (done: Undoable): Promise<UndoResult> => {
      const back = done.ideas.length === 1 ? `“${done.ideas[0].title}”` : plural(done.ideas.length, 'idea');
      if (done.kind === 'merge') {
        const sourceId = done.ideas[0].id;
        try {
          const target = await undoMerge.mutateAsync({ targetId: done.targetId, sourceId });
          forgetMerge(done);
          const undoing = [...target.activityTrail].reverse().find((e) => e.meta?.undo && e.meta.source === sourceId);
          if (undoing?.label.endsWith('so it stays'))
            toast.showToast({
              variant: 'info',
              // a toast cuts a long title to one line: the idea's name goes where it can wrap
              title: 'Merge undone, but its text stays',
              message: `${back} is back. Its text was changed in “${target.title}” since the merge, so it stays there too.`,
              // two long names must not push the end of the sentence off the toast
              lines: 8,
              duration: 9000,
              action: { label: 'OK', onClick: () => {} },
            });
          else toast.info(`Merge undone: ${back} is back`);
          return { undone: 1, left: null };
        } catch (e) {
          const { message, status } = ideaRuleError(e);
          toast.error('Could not undo', `${back}: ${message}`);
          if (canRetry(status)) return { undone: 0, left: done };
          forgetMerge(done);
          return { undone: 0, left: null };
        }
      }
      const { undone, refused } = await undoMoves.mutateAsync(done.ideas);
      if (refused.length === 0) {
        toast.info(`${done.did} undone: ${back} ${done.ideas.length === 1 ? 'is' : 'are'} back`);
        return { undone, left: null };
      }
      return { undone, left: sayRefused(toast, done, undone, refused) };
    },
    [toast, undoMerge, undoMoves],
  );

  const done = useCallback(
    (what: Undoable) => {
      if (what.kind === 'merge') rememberMerge(what);
      if (!ownUndo) toast.success(what.message, undefined, 9000, { label: 'Undo', onClick: () => void undo(what) });
      onChanged?.(what);
    },
    [toast, undo, onChanged, ownUndo],
  );

  const parkAll = useCallback(
    async (ideas: Pick<Idea, 'id' | 'title'>[]) => {
      try {
        const ids = ideas.map((i) => i.id);
        const parked = await parkMany.mutateAsync({ ids, from: 'inbox', parkUntil: dateIn(PARK_MONTH) });
        if (parked.length === 0) return toast.info('Nothing left to park', 'Somebody has just sorted these ideas.');
        done({
          kind: 'move',
          did: 'Park all',
          message: `Parked ${plural(parked.length, 'idea')} for a month`,
          ideas: parked.map((i) => ({ id: i.id, title: i.title, at: i.stageChangedAt })),
          when: Date.now(),
        });
      } catch (e) {
        toast.error('Could not park them', ideaRuleError(e).message);
      }
    },
    [parkMany, done, toast],
  );

  const decide = useCallback(
    (idea: Subject, decision: Decision, advice?: FromAdvice) => setDialog({ kind: decision, idea, advice }),
    [],
  );

  const request = useCallback(
    async (idea: Subject, to: IdeaStage) => {
      if (idea.stage === to) return;
      if (idea.stage === 'building') {
        toast.error('Not allowed while the ticket is open', 'Close or remove the ticket first.');
        return;
      }
      if (to === 'building') return onPromote(idea);
      if (to === 'parked') return setDialog({ kind: 'park', idea });
      if (to === 'archived') return setDialog({ kind: 'archive', idea });
      if (to === 'shipped') {
        toast.error('Shipped follows the ticket', 'An idea ships by itself when its ticket is Done.');
        return;
      }
      if (to === 'exploring' && idea.stage === 'inbox') return setDialog({ kind: 'keep', idea });
      try {
        const { stageChangedAt: at } = await move.mutateAsync({ id: idea.id, from: idea.stage, to, via: 'Drag' });
        done({
          kind: 'move',
          did: 'Move',
          message: `Moved “${idea.title}” to ${STAGE_LABELS[to]}`,
          ideas: [{ id: idea.id, title: idea.title, at }],
          when: Date.now(),
        });
      } catch (e) {
        const rule = ideaRuleError(e);
        if (rule.code === 'not_ready') setDialog({ kind: 'skip-checks', idea });
        else toast.error('Could not move the idea', rule.message);
      }
    },
    [move, toast, done, onPromote],
  );

  const close = () => setDialog(null);
  const focusBack = useRef<number>();
  useEffect(() => () => window.clearTimeout(focusBack.current), []);
  const finished = (advice?: FromAdvice) => (what: Undoable) => {
    close();
    // what opened the dialog can be gone with the idea: the keyboard stays where the next one is, not on the page
    focusBack.current = window.setTimeout(() => {
      if (document.activeElement === document.body)
        document.querySelector<HTMLElement>('[data-testid="triage"]')?.focus();
    }, 50);
    advice?.onAccepted?.();
    done(what);
  };

  let dialogs: ReactNode = null;
  if (dialog) {
    const { kind, idea, advice } = dialog;
    if (kind === 'keep') dialogs = <KeepDialog idea={idea} onClose={close} onDone={finished(advice)} />;
    else if (kind === 'park')
      dialogs = (
        <ParkDialog idea={idea} days={advice?.parkDays ?? undefined} onClose={close} onDone={finished(advice)} />
      );
    else if (kind === 'archive') dialogs = <ArchiveDialog idea={idea} onClose={close} onDone={finished(advice)} />;
    else if (kind === 'merge')
      dialogs = <MergeDialog idea={idea} suggested={advice?.target} onClose={close} onDone={finished(advice)} />;
    else
      dialogs = (
        <ModalShell
          width={420}
          ariaLabel="Move without the checks"
          title="Move to Ready without the checks?"
          subtitle={idea.title}
          onClose={close}
          footer={
            <>
              <FooterNote>It is a signal, not a rule. The move is recorded in the idea’s history.</FooterNote>
              <Spacer />
              <button type="button" className="is-btn" onClick={close}>
                Cancel
              </button>
              <button
                type="button"
                className="is-btn is-btn-primary"
                onClick={async () => {
                  try {
                    const moved = await move.mutateAsync({
                      id: idea.id,
                      from: idea.stage,
                      to: 'ready',
                      force: true,
                      via: 'Drag',
                    });
                    finished()({
                      kind: 'move',
                      did: 'Move',
                      message: `Moved “${idea.title}” to Ready`,
                      ideas: [{ id: idea.id, title: idea.title, at: moved.stageChangedAt }],
                      when: Date.now(),
                    });
                  } catch (e) {
                    close();
                    toast.error('Could not move the idea', ideaRuleError(e).message);
                  }
                }}
              >
                Move anyway
              </button>
            </>
          }
        >
          <div className="is-root is-dlg-body" style={{ flex: 'none', background: 'transparent' }}>
            Not every high-impact assumption of this idea is validated yet. Ready means “everything that matters has
            been tested”.
          </div>
        </ModalShell>
      );
  }

  return { request, decide, parkAll, parking: parkMany.isPending, undo, dialogs };
}
