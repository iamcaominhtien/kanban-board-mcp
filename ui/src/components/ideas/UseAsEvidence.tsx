import { ideaRuleError, useAddEvidence, useIdea, useIdeaForTicket } from '../../api/ideas';
import type { Idea } from '../../types/idea';
import { MenuSelect } from '../ui/MenuSelect';
import { useToast } from '../Toast';
import type { NewEvidence } from './AddEvidence';
import { beliefText, commentEvidence, evidenceKey, type CommentPiece } from './evidence';

/**
 * "Use as evidence": a menu of the idea's assumptions; choosing one attaches the piece to it. Nothing is drawn for an
 * idea without assumptions.
 * @param props.piece - What is attached.
 */
export function UseAsEvidence({
  idea,
  piece,
  className,
}: {
  idea: Pick<Idea, 'id' | 'assumptions'>;
  piece: NewEvidence;
  className?: string;
}) {
  const add = useAddEvidence();
  const toast = useToast();
  if (idea.assumptions.length === 0) return null;
  return (
    <MenuSelect
      variant="chip"
      className={`is-use ${className ?? ''}`}
      label="Use as evidence"
      placeholder="Use as evidence"
      value={null}
      menuWidth={320}
      disabled={add.isPending}
      options={idea.assumptions.map((a) => {
        const used = a.evidence.some((e) => evidenceKey(e) === evidenceKey(piece));
        return {
          value: a.id,
          label: beliefText(a.text),
          hint: used ? 'It is evidence for this one already' : undefined,
          disabled: used,
        };
      })}
      onChange={(assumptionId) =>
        add.mutate(
          { id: idea.id, assumptionIds: [assumptionId], ...piece },
          {
            onSuccess: () =>
              toast.success(
                'Added as evidence',
                `For “${beliefText(idea.assumptions.find((a) => a.id === assumptionId)?.text ?? '')}”.`,
              ),
            onError: (e) => toast.error('Could not add the evidence', ideaRuleError(e).message),
          },
        )
      }
    />
  );
}

/**
 * "Use as evidence" on a comment of a ticket that came from an idea or tests one of its assumptions. Nothing is drawn
 * when the idea can no longer be changed.
 */
export function TicketCommentEvidence({ comment }: { comment: CommentPiece & { ticketId: string } }) {
  const links = useIdeaForTicket(comment.ticketId).data;
  const idea = useIdea(links?.tests?.ideaId ?? links?.fromIdea?.id ?? '').data;
  if (!idea || !idea.canEdit || idea.stage === 'archived' || idea.stage === 'shipped') return null;
  return <UseAsEvidence idea={idea} piece={commentEvidence(comment)} />;
}
