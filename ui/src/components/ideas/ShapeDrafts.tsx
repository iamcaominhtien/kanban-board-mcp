import { useState } from 'react';
import type { ShapeEdit, ShapeResult, ShapeTurn } from '../../api/ideaAi';
import type { AssumptionImpact, Idea } from '../../types/idea';
import { LineIcon } from '../ui/LineIcon';
import { IdeaIcon } from './ideaIcons';
import { beliefText, IMPACT_NAMES } from './evidence';

/** The sizes an effort guess may have. */
const EFFORTS = ['XS', 'S', 'M', 'L', 'XL'];

/** The text an added assumption is matched by: spaces and the opening "We believe" do not make it another one. */
export const sameAs = (text: string) => beliefText(text).replace(/\s+/g, ' ').toLowerCase();

/** A paragraph as the page keeps it: the editor may add backslashes and change the spacing when it saves. */
const paragraph = (text: string) => text.replace(/\\/g, '').replace(/\s+/g, ' ').trim().toLowerCase();

/** Whether every paragraph of `text` is already a paragraph of the idea's page. */
export function onPage(idea: Idea, text: string): boolean {
  const there = new Set(idea.body.split(/\n\s*\n/).map(paragraph));
  return text
    .split(/\n\s*\n/)
    .map(paragraph)
    .every((p) => !p || there.has(p));
}

/** An assumption of a draft as it will be added: the person's words where they changed them. */
export const draftAssumptions = (turn: ShapeTurn) => turn.edit?.assumptions ?? turn.result?.assumptions ?? [];

/**
 * Whether the i-th assumption of a draft is on the idea already: added from here, or the same words are there.
 * While the draft is being edited, words the person changed are not looked for unless it is about to be `sending`:
 * a field must not vanish because what is in it reads like an assumption for a moment.
 */
export function isAdded(turn: ShapeTurn, i: number, idea: Idea, sending = false): boolean {
  if (turn.added?.includes(`a${i}`)) return true;
  const text = draftAssumptions(turn)[i]?.text ?? '';
  if (turn.editing && !sending && text !== turn.result?.assumptions?.[i]?.text) return false;
  return !!text.trim() && idea.assumptions.some((a) => sameAs(a.text) === sameAs(text));
}

/** Whether the person changed words in this draft that they have not added, saved or posted. */
export function hasUnsavedEdits(turn: ShapeTurn): boolean {
  const { edit, result } = turn;
  if (!edit || !result) return false;
  const open = (part: string) => !turn.added?.includes(part);
  const changed = (now: string | undefined, was: string | undefined) => now !== undefined && now !== (was ?? '');
  return (
    ((changed(edit.problem, result.problem) || changed(edit.idea, result.idea)) && open('problem')) ||
    (changed(edit.effort, result.effort) && open('effort')) ||
    !!edit.assumptions?.some((a, i) => {
      const was = result.assumptions?.[i];
      return (a.text !== was?.text || a.impact !== was?.impact) && open(`a${i}`);
    }) ||
    Object.entries(edit.tests ?? {}).some(
      ([id, text]) =>
        changed(text, result.tests?.find((t) => t.assumptionId === id)?.test) && open(`t${id}`) && open(`c${id}`),
    )
  );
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
  idea,
  busy,
  onAdd,
  onEdit,
  onEditing,
}: DraftProps & { busy: boolean; onAdd: () => void }) {
  const problem = turn.edit?.problem ?? result.problem ?? '';
  const text = turn.edit?.idea ?? result.idea ?? '';
  // the same words drafted again, or pasted by hand, are on the page already. Not looked for while the person is
  // changing them.
  const changing = turn.editing && (problem !== (result.problem ?? '') || text !== (result.idea ?? ''));
  const added =
    (turn.added?.includes('problem') ?? false) ||
    (!changing && !!(problem.trim() || text.trim()) && onPage(idea, problem) && onPage(idea, text));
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
      {!added && !!idea.body.trim() && <div className="is-muted">It is added below what the page already says.</div>}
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
  // no row is added, removed or moved in a draft: a row's place is what it is known by
  const rows = list.map((a, position) => ({ ...a, id: `drafted-${position}` }));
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
      {rows.map((a, i) => {
        const added = !open.includes(i);
        const cheapest = result.assumptions?.[i]?.cheapestTest;
        return (
          <div key={a.id} className="is-draft-card" data-testid="draft-assumption">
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

/** What the two buttons under a drafted test do, given its words. */
interface TestActions {
  onCreateTest: (assumptionId: string, test: string) => void;
  onPostTest: (assumptionId: string, assumption: string, test: string) => void;
}

/** The two buttons under one drafted test: create its ticket, or post it to the comments. */
function TestButtons({
  turn,
  idea,
  assumptionId,
  assumption,
  test,
  onCreateTest,
  onPostTest,
}: TestActions & { turn: ShapeTurn; idea: Idea; assumptionId: string; assumption: string; test: string }) {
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
        onClick={() => onCreateTest(assumptionId, test)}
      >
        <IdeaIcon name="flask" size={12} /> {made ? 'Created' : 'Create test ticket'}
      </button>
      <button
        type="button"
        className="is-btn is-btn-sm"
        disabled={posted || saving(`c${assumptionId}`) || !test.trim()}
        onClick={() => onPostTest(assumptionId, assumption, test)}
      >
        <IdeaIcon name="comment" size={12} /> {posted ? 'Posted' : 'Post to comments'}
      </button>
    </>
  );
}

/** The cheapest test drafted for each assumption, with the buttons of each. */
export function TestsDraft({
  turn,
  result,
  idea,
  onCreateTest,
  onPostTest,
  onEdit,
  onEditing,
}: DraftProps & TestActions) {
  // a test for an assumption the idea does not have (any more) has nothing to be linked to; one test each
  const tests = (result.tests ?? []).filter(
    (t, i, all) =>
      idea.assumptions.some((a) => a.id === t.assumptionId) &&
      all.findIndex((x) => x.assumptionId === t.assumptionId) === i,
  );
  return (
    <div className="is-draft">
      <div className="is-label">Draft · cheapest test for each</div>
      {tests.map((t, i) => {
        const assumption = idea.assumptions.find((x) => x.id === t.assumptionId)?.text ?? '';
        const text = turn.edit?.tests?.[t.assumptionId] ?? t.test;
        return (
          <div key={t.assumptionId} className="is-draft-item">
            <div className="is-muted">{assumption}</div>
            {turn.editing ? (
              <Field
                label={`Test ${i + 1}`}
                value={text}
                onChange={(v) => onEdit((e) => ({ ...e, tests: { ...e.tests, [t.assumptionId]: v } }))}
              />
            ) : (
              <div>{text}</div>
            )}
            <div className="is-shape-actions">
              <TestButtons
                turn={turn}
                idea={idea}
                assumptionId={t.assumptionId}
                assumption={assumption}
                test={text}
                onCreateTest={onCreateTest}
                onPostTest={onPostTest}
              />
            </div>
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
  idea,
  busy,
  onAdd,
  onEdit,
  onEditing,
}: DraftProps & { busy: boolean; onAdd: () => void }) {
  const effort = turn.edit?.effort ?? result.effort ?? '';
  // the idea's own size is not "Saved" while the person is still choosing: they may be passing over it
  // a size the person picked is theirs, not the model's estimate
  const source = effort === (result.effort ?? '') ? ' (AI estimate)' : '';
  const added =
    (turn.added?.includes('effort') ?? false) || (!turn.editing && idea.effortGuess === `${effort}${source}`);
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
          <b>{effort}</b>
          {source}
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
