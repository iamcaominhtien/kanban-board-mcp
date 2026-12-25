import { useState, useRef } from 'react';
import { ideaRuleError, useAddEvidence, useDeleteEvidence, useIdeaEvidence } from '../../api/ideas';
import type { Idea, IdeaEvidenceItem } from '../../types/idea';
import { useToast } from '../Toast';
import { AddEvidence } from './AddEvidence';
import { EvidenceName, useGoneTicket } from './IdeaAssumptions';
import { UseAsEvidence } from './UseAsEvidence';
import { beliefText, commentParts, EVIDENCE_TYPES, evidenceTitle, evidenceType } from './evidence';
import { IdeaIcon } from './ideaIcons';
import { ageLabel } from './ideaShared';
import { asEvidence, unusedPageEvidence } from './pageEvidence';
import { useOpenEvidence, type EvidenceTarget } from './useOpenEvidence';

/** Evidence tab: each piece once as a card, with how many assumptions it supports; the page's drawings are listed too. */
export function IdeaEvidenceTab({
  idea,
  readOnly,
  ticketProject,
  onOpenTicket,
  onOpenTab,
}: {
  idea: Idea;
  readOnly: boolean;
  /** The project a ticket key belongs to. */
  ticketProject: (key: string) => string | undefined;
  onOpenTicket: (id: string) => void;
  /** Show another tab of the idea. */
  onOpenTab: (tab: 'comments' | 'log') => void;
}) {
  const list = useIdeaEvidence(idea.id);
  const add = useAddEvidence();
  const remove = useDeleteEvidence();
  const toast = useToast();
  const target = useOpenEvidence({ idea, readOnly, onOpenTicket, onOpenTab });
  const items = list.data ?? [];
  const onPage = unusedPageEvidence(idea);
  const removing = useRef(false);

  async function removeAll(e: IdeaEvidenceItem) {
    if (removing.current) return;
    removing.current = true;
    try {
      // one at a time: each answer is the whole idea, and the last one has to be the final state
      for (const evidenceId of e.ids) await remove.mutateAsync({ id: idea.id, evidenceId });
      toast.info('Evidence removed', evidenceTitle({ ...e, title: e.title }), 8000, {
        label: 'Undo',
        onClick: () =>
          // a promise, not a callback: the tab may be left before the answer comes
          void add
            .mutateAsync({
              id: idea.id,
              assumptionIds: e.assumptions.map((a) => a.id),
              kind: e.kind,
              ref: e.ref,
              title: e.title,
            })
            .catch((err) => toast.error('Could not put it back', ideaRuleError(err).message)),
      });
    } catch (err) {
      toast.error('Could not remove the evidence', ideaRuleError(err).message);
    } finally {
      // the next card has moved under the pointer: the second click of a double click must not take it too
      setTimeout(() => (removing.current = false), 600);
    }
  }

  return (
    <div data-testid="evidence-tab">
      {list.isSuccess && items.length === 0 && onPage.length === 0 && (
        <div className="is-empty">
          <h3>No evidence yet</h3>
          <div>
            Evidence is the proof for an assumption: a comment, a file, a link, a ticket, a sketch, a diagram or a note.
          </div>
        </div>
      )}
      {(items.length > 0 || onPage.length > 0) && (
        <div className="is-ev-list" role="list" aria-label="Evidence">
          {items.map((e) => (
            <EvidenceCard
              key={`${e.kind}:${e.ref}`}
              item={e}
              target={target(e)}
              onRemove={readOnly || remove.isPending ? undefined : () => void removeAll(e)}
            />
          ))}
          {onPage.map((d) => {
            const piece = asEvidence(d);
            const type = EVIDENCE_TYPES[d.kind];
            return (
              <div key={d.ref} className="is-ev-item" role="listitem" data-testid={`page-drawing-${d.ref}`}>
                <span className={`is-ev-icon is-ev-icon-${d.kind}`}>
                  <IdeaIcon name={type.icon} size={16} />
                </span>
                <div className="is-grow is-ev-main">
                  <span className="is-ev-name">
                    <EvidenceName title={d.title} target={target(piece)} />
                  </span>
                  <span className="is-hint">{type.name} · on the page, not used by an assumption yet</span>
                </div>
                {!readOnly && <UseAsEvidence idea={idea} piece={piece} />}
              </div>
            );
          })}
        </div>
      )}
      {!readOnly && (
        <div className="is-ev-tab-add">
          {idea.assumptions.length === 0 ? (
            <div className="is-muted">Write an assumption first: evidence always supports one.</div>
          ) : (
            <AddEvidence
              idea={idea}
              assumptions={idea.assumptions.map((a) => ({ id: a.id, text: beliefText(a.text), evidence: a.evidence }))}
              ticketProject={ticketProject}
              onAdd={async (v) => void (await add.mutateAsync({ id: idea.id, ...v }))}
            />
          )}
        </div>
      )}
    </div>
  );
}

/** One piece of evidence; "used by n assumptions" unfolds which ones, and who added it. */
function EvidenceCard({
  item: e,
  target,
  onRemove,
}: {
  item: IdeaEvidenceItem;
  target: EvidenceTarget | null;
  onRemove?: () => void;
}) {
  const [open, setOpen] = useState(false);
  const type = evidenceType(e);
  const title = evidenceTitle(e);
  const said = type === 'comment' ? commentParts(title) : { quote: title };
  const gone = useGoneTicket(e);
  const n = e.assumptions.length;
  const by = !e.createdBy ? '' : e.createdBy === 'user' ? 'you' : e.createdBy;
  return (
    <div className="is-ev-item" role="listitem">
      <span className={`is-ev-icon is-ev-icon-${type}`}>
        <IdeaIcon name={EVIDENCE_TYPES[type].icon} size={16} />
      </span>
      <div className="is-grow is-ev-main">
        <span className="is-ev-name">
          <EvidenceName title={said.quote} target={gone ? null : target} />
        </span>
        <span className="is-hint">
          {EVIDENCE_TYPES[type].name}
          {said.ticketId ? ` in ${said.ticketId}` : ''} · {gone && `${gone} · `}
          <button type="button" className="is-ev-used" aria-expanded={open} onClick={() => setOpen(!open)}>
            used by {n === 1 ? '1 assumption' : `${n} assumptions`}
          </button>
        </span>
        {open && (
          <>
            {e.assumptions.map((a) => (
              <span key={a.id} className="is-ev-supports">
                Supports: {beliefText(a.text)}
              </span>
            ))}
            <span className="is-hint">
              Added {by && `by ${by}, `}
              {ageLabel(e.createdAt)}
            </span>
          </>
        )}
      </div>
      {onRemove && (
        <button
          type="button"
          className="is-icon-btn is-ev-remove"
          aria-label={`Remove ${title}`}
          title="Remove"
          onClick={onRemove}
        >
          <IdeaIcon name="close" size={13} />
        </button>
      )}
    </div>
  );
}
