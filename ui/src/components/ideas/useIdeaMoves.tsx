import { useCallback, useState, type ReactNode } from 'react';
import { ideaRuleError, useMoveIdea, useParkMany, useUndoIdeaMoves, useUndoMerge } from '../../api/ideas';
import type { Idea, IdeaStage } from '../../types/idea';
import { STAGE_LABELS } from '../../types/idea';
import { FooterNote, ModalShell, Spacer, plural } from '../docs/docsShared';
import { useToast } from '../Toast';
import { ArchiveDialog, KeepDialog, MergeDialog, PARK_MONTH, ParkDialog } from './TriageDialogs';
import { dateIn } from './ideaShared';
import { forgetMerge, rememberMerge, type Undoable } from './ideaUndo';

type Subject = Pick<Idea, 'id' | 'title' | 'projectId' | 'tags' | 'body' | 'description' | 'stage'>;

export type Decision = 'keep' | 'park' | 'merge' | 'archive';

/** What an accepted AI advice brings to a decision. */
export interface FromAdvice {
  /** Days the advice suggests parking for (Park opens on that date). */
  parkDays?: number | null;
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
 * How an undo ended: how many ideas came back, and whether pressing Undo again can still help (the server did not
 * answer) or not (it refused).
 */
export interface UndoResult {
  undone: number;
  retry: boolean;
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
      const failed = (message: string, status: number, undone = 0): UndoResult => {
        toast.error(undone ? 'Not all of them could be undone' : 'Could not undo', message);
        return { undone, retry: status < 400 || status >= 500 };
      };
      if (done.kind === 'merge') {
        const sourceId = done.ideas[0].id;
        try {
          const target = await undoMerge.mutateAsync({ targetId: done.targetId, sourceId });
          forgetMerge(done);
          if (target.body.includes(`Merged from ${sourceId}:`))
            toast.info(
              `Undone: ${back} is back`,
              `Its text was changed in “${target.title}” since the merge, so it stays there too.`,
              9000,
              { label: 'OK', onClick: () => {} },
            );
          else toast.info(`Undone: ${back} is back`);
          return { undone: 1, retry: false };
        } catch (e) {
          const { message, status } = ideaRuleError(e);
          const result = failed(message, status);
          if (!result.retry) forgetMerge(done);
          return result;
        }
      }
      const { undone, refused } = await undoMoves.mutateAsync(done.ideas);
      if (refused.length === 0) {
        toast.info(`Undone: ${back} ${done.ideas.length === 1 ? 'is' : 'are'} back`);
        return { undone, retry: false };
      }
      const why = refused[0].message;
      const which = done.ideas.find((i) => i.id === refused[0].id)?.title ?? refused[0].id;
      const message = undone ? `${undone} of ${done.ideas.length} are back. “${which}”: ${why}` : why;
      return failed(message, refused[0].status, undone);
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
        const parked = await parkMany.mutateAsync({ ids: ideas.map((i) => i.id), parkUntil: dateIn(PARK_MONTH) });
        done({
          kind: 'move',
          message: `Parked ${plural(ideas.length, 'idea')} for a month`,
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
        const { stageChangedAt: at } = await move.mutateAsync({ id: idea.id, to, via: 'Drag' });
        done({
          kind: 'move',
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
  const finished = (advice?: FromAdvice) => (what: Undoable) => {
    close();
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
    else if (kind === 'merge') dialogs = <MergeDialog idea={idea} onClose={close} onDone={finished(advice)} />;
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
                    const moved = await move.mutateAsync({ id: idea.id, to: 'ready', force: true, via: 'Drag' });
                    finished()({
                      kind: 'move',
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
