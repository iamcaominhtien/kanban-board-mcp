import { useState, type ReactNode } from 'react';
import type { ShapeEdit, ShapeResult, ShapeTurn } from '../../api/ideaAi';
import type { AssumptionImpact } from '../../types/idea';
import type { Idea } from '../../types/idea';
import { LineIcon } from '../ui/LineIcon';
import { beliefText, IMPACT_NAMES } from './evidence';

/** The sizes an effort guess may have. */
const EFFORTS = ['XS', 'S', 'M', 'L', 'XL'];

/** The text an added assumption is matched by: spaces and the opening "We believe" do not make it another one. */
const sameAs = (text: string) => beliefText(text).replace(/\s+/g, ' ').toLowerCase();

/** An assumption of a draft as it will be added: the person's words where they changed them. */
export const draftAssumptions = (turn: ShapeTurn) => turn.edit?.assumptions ?? turn.result?.assumptions ?? [];

/** Whether the i-th assumption of a draft is on the idea already: added from here, or the same words are there. */
export function isAdded(turn: ShapeTurn, i: number, idea: Idea): boolean {
  if (turn.added?.includes(`a${i}`)) return true;
  const text = draftAssumptions(turn)[i]?.text ?? '';
  return !!text.trim() && idea.assumptions.some((a) => sameAs(a.text) === sameAs(text));
}

interface DraftProps {
  turn: ShapeTurn;
  result: ShapeResult;
  idea: Idea;
  /** Change the person's version of the draft, from what it is at that moment. */
  onEdit: (change: (now: ShapeEdit) => ShapeEdit) => void;
  onEditing: (on: boolean) => void;
}

/** "Edit" turns the draft into fields; "Done" keeps what was typed. */
function EditButton({ turn, onEditing }: { turn: ShapeTurn; onEditing: (on: boolean) => void }) {
  return (
    <button type="button" className="is-btn is-btn-sm" onClick={() => onEditing(!turn.editing)}>
      {turn.editing ? 'Done' : 'Edit'}
    </button>
  );
}

/**
 * One text of a draft being edited. It holds its own text while it is typed in: the conversation it is saved to tells
 * the panel a moment later, and a field fed back late would move the caret to the end.
 */
function Field({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  const [text, setText] = useState(value);
  return (
    <textarea
      className="is-input is-draft-field"
      aria-label={label}
      rows={Math.min(10, Math.max(2, Math.ceil(text.length / 42)))}
      value={text}
      onChange={(e) => {
        setText(e.target.value);
        onChange(e.target.value);
      }}
    />
  );
}

/** A draft of the page's Problem and Idea. */
export function ProblemDraft({
  turn,
  result,
  busy,
  onAdd,
  onEdit,
  onEditing,
}: DraftProps & { busy: boolean; onAdd: () => void }) {
  const added = turn.added?.includes('problem') ?? false;
  const problem = turn.edit?.problem ?? result.problem ?? '';
  const text = turn.edit?.idea ?? result.idea ?? '';
  return (
    <div className="is-draft">
      <div className="is-label">Draft · problem and idea</div>
      {turn.editing && !added ? (
        <>
          <Field label="Problem" value={problem} onChange={(v) => onEdit((e) => ({ ...e, problem: v }))} />
          <Field label="Idea" value={text} onChange={(v) => onEdit((e) => ({ ...e, idea: v }))} />
        </>
      ) : (
        <>
          {problem && <p>{problem}</p>}
          {text && <p>{text}</p>}
        </>
      )}
      <div className="is-shape-actions">
        <button
          type="button"
          className="is-btn is-btn-sm"
          disabled={added || busy || !!turn.pending?.includes('problem') || (!problem.trim() && !text.trim())}
          onClick={onAdd}
        >
          {added ? 'Added' : 'Add to the page'}
        </button>
        {!added && <EditButton turn={turn} onEditing={onEditing} />}
      </div>
    </div>
  );
}

/** The drafted assumptions as cards, each with "Add", and "Add all" or "Add the other N" below. */
export function AssumptionsDraft({
  turn,
  result,
  idea,
  busy,
  onAdd,
  onEdit,
  onEditing,
}: DraftProps & { busy: boolean; onAdd: (indexes: number[]) => void }) {
  const list = draftAssumptions(turn);
  const open = list.map((_, i) => i).filter((i) => !isAdded(turn, i, idea));
  const change = (i: number, patch: Partial<{ text: string; impact: AssumptionImpact }>) =>
    onEdit((e) => ({
      ...e,
      assumptions: (e.assumptions ?? result.assumptions ?? []).map((a, at) => ({
        text: a.text,
        impact: a.impact,
        ...(at === i ? patch : {}),
      })),
    }));
  const intro =
    list.length === 1
      ? 'One thing has to be true for this to work. Add it if you agree:'
      : `${list.length} things have to be true for this to work. Add the ones you agree with:`;
  return (
    <>
      <div>{list.length ? intro : 'No assumption to suggest.'}</div>
      {list.map((a, i) => {
        const added = !open.includes(i);
        const cheapest = result.assumptions?.[i]?.cheapestTest;
        return (
          <div key={i} className="is-draft-card" data-testid="draft-assumption">
            <div className="is-grow">
              {turn.editing && !added ? (
                <>
                  <Field label={`Assumption ${i + 1}`} value={a.text} onChange={(text) => change(i, { text })} />
                  <select
                    className="is-input"
                    aria-label={`Impact of assumption ${i + 1}`}
                    value={a.impact}
                    onChange={(e) => change(i, { impact: e.target.value as AssumptionImpact })}
                  >
                    {Object.entries(IMPACT_NAMES).map(([value, name]) => (
                      <option key={value} value={value}>
                        {name}
                      </option>
                    ))}
                  </select>
                  {a.text.trim().length > 500 && (
                    <div className="is-muted" role="alert">
                      {a.text.trim().length} of 500 characters: shorten it to add it.
                    </div>
                  )}
                </>
              ) : (
                <>
                  <div>
                    <b>We believe</b> {beliefText(a.text)}
                  </div>
                  <span className={`is-impact is-impact-${a.impact}`}>{IMPACT_NAMES[a.impact] ?? a.impact}</span>
                  {cheapest && <div className="is-muted">Cheapest test: {cheapest}</div>}
                </>
              )}
            </div>
            {added ? (
              <span className="is-added">
                <LineIcon name="check" size={13} /> Added
              </span>
            ) : (
              <button
                type="button"
                className="is-btn is-btn-sm"
                disabled={busy || !!turn.pending?.includes(`a${i}`) || !a.text.trim()}
                onClick={() => onAdd([i])}
              >
                <LineIcon name="plus" size={12} /> Add
              </button>
            )}
          </div>
        );
      })}
      {open.length > 0 && (
        <div className="is-shape-actions">
          {list.length > 1 && (
            <button
              type="button"
              className="is-btn is-btn-sm is-btn-primary"
              disabled={busy}
              onClick={() => onAdd(open)}
            >
              <LineIcon name="check" size={13} />{' '}
              {open.length === list.length ? `Add all ${list.length}` : `Add the other ${open.length}`}
            </button>
          )}
          <EditButton turn={turn} onEditing={onEditing} />
        </div>
      )}
    </>
  );
}

/** The cheapest test drafted for each assumption; `actions` are the buttons of one test, given its text. */
export function TestsDraft({
  turn,
  result,
  idea,
  actions,
  onEdit,
  onEditing,
}: DraftProps & { actions: (assumptionId: string, assumption: string, test: string) => ReactNode }) {
  // a test for an assumption the idea does not have (any more) has nothing to be linked to
  const tests = (result.tests ?? []).filter((t) => idea.assumptions.some((a) => a.id === t.assumptionId));
  const texts = turn.edit?.tests ?? tests.map((t) => t.test);
  return (
    <div className="is-draft">
      <div className="is-label">Draft · cheapest test for each</div>
      {tests.map((t, i) => {
        const assumption = idea.assumptions.find((x) => x.id === t.assumptionId)?.text ?? '';
        return (
          <div key={t.assumptionId} className="is-draft-item">
            <div className="is-muted">{assumption}</div>
            {turn.editing ? (
              <Field
                label={`Test ${i + 1}`}
                value={texts[i] ?? ''}
                onChange={(v) =>
                  onEdit((e) => ({
                    ...e,
                    tests: (e.tests ?? tests.map((x) => x.test)).map((x, at) => (at === i ? v : x)),
                  }))
                }
              />
            ) : (
              <div>{texts[i]}</div>
            )}
            <div className="is-shape-actions">{actions(t.assumptionId, assumption, texts[i] ?? '')}</div>
          </div>
        );
      })}
      {tests.length === 0 ? (
        <div className="is-muted">No test to suggest.</div>
      ) : (
        <div className="is-shape-actions">
          <EditButton turn={turn} onEditing={onEditing} />
        </div>
      )}
    </div>
  );
}

/** The effort guess drafted from the repository. */
export function EffortDraft({
  turn,
  result,
  busy,
  onAdd,
  onEdit,
  onEditing,
}: DraftProps & { busy: boolean; onAdd: () => void }) {
  const added = turn.added?.includes('effort') ?? false;
  const effort = turn.edit?.effort ?? result.effort ?? '';
  const files = result.files ?? [];
  return (
    <div className="is-draft">
      <div className="is-label">Draft · effort guess</div>
      {turn.editing && !added ? (
        <select
          className="is-input"
          aria-label="Effort"
          value={effort}
          onChange={(e) => {
            const size = e.target.value;
            onEdit((now) => ({ ...now, effort: size }));
          }}
        >
          {[...new Set([...EFFORTS, effort])].filter(Boolean).map((size) => (
            <option key={size} value={size}>
              {size}
            </option>
          ))}
        </select>
      ) : (
        <div>
          <b>{effort}</b> (AI estimate)
        </div>
      )}
      <p>{result.why}</p>
      {files.length > 0 && <div className="is-muted">Based on: {files.join(', ')}</div>}
      <div className="is-shape-actions">
        <button
          type="button"
          className="is-btn is-btn-sm"
          disabled={added || busy || !!turn.pending?.includes('effort') || !effort}
          onClick={onAdd}
        >
          {added ? 'Saved' : 'Use as effort guess'}
        </button>
        {!added && <EditButton turn={turn} onEditing={onEditing} />}
      </div>
    </div>
  );
}
