import { useEffect, useMemo, useRef, useState } from 'react';
import type { AcceptanceCriterion } from '../types';
import { MarkdownRenderer } from './MarkdownRenderer';
import { textareaAdapter } from './ai/editor/adapters';
import { EditorAiSelectionBar, useEditorAi } from './ai/editor/useEditorAi';
import styles from './criteria/criteria.module.css';
import { CriterionForm, type CriterionChange, type FormAi } from './criteria/CriterionForm';
import { Icon } from './criteria/Icon';
import { Line, Skeleton, Spinner } from './criteria/Lines';
import { ResultChip } from './criteria/ResultChip';
import { useSaves, type Save } from './criteria/useSaves';
import { useTimed } from './criteria/useTimed';
import { chipKind, type KnownState } from './criteria/words';
import { LineIcon } from './ui/LineIcon';

const NO_RIGHT = 'You can read this project, not change it.';
const LOST = 'Not connected. Try again when the board answers.';

export interface AcceptanceCriteriaSectionProps {
  acceptanceCriteria: AcceptanceCriterion[];
  /** Each change returns a promise that fails when the board did not take it. */
  onAdd: (text: string, check: string) => unknown;
  onUpdate: (id: string, change: CriterionChange) => unknown;
  /** `done` is the tick wanted, so that trying again never undoes it. */
  onToggle: (id: string, done: boolean) => unknown;
  onDelete: (id: string) => unknown;
  /** How old the result of a criterion is; `undefined` while the board asks git. */
  stateOf?: (criterion: AcceptanceCriterion) => KnownState;
  /** Opens the run that recorded a result. */
  onOpenRun?: (runId: string) => void;
  /** Rows somebody else changed in the last seconds. */
  changed?: ReadonlySet<string>;
  /** Set while the board does not answer: when it last did. */
  offlineSince?: string;
  readOnly?: boolean;
  loading?: boolean;
  loadFailed?: boolean;
  onReload?: () => void;
  /** AI on the criteria (Improve, Split, Draft more): the project and ticket they belong to. Left out, no AI. */
  ai?: { projectId: string; ticketId: string };
}

/** The ticket's criteria: each with its tick, its check, and what running the check showed. */
export function AcceptanceCriteriaSection(props: AcceptanceCriteriaSectionProps) {
  const { acceptanceCriteria: criteria, onDelete, ai: aiProp, loading, loadFailed, offlineSince, readOnly } = props;
  const [isAdding, setIsAdding] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const saves = useSaves();
  const gone = useTimed();
  const noRight = readOnly ? NO_RIGHT : undefined;
  const off = offlineSince ? LOST : noRight;

  // AI on the criterion being written or edited: Improve, Split; "Draft more" asks for criteria that are missing
  const sectionRef = useRef<HTMLDivElement>(null);
  const textRef = useRef<HTMLTextAreaElement>(null);
  const aiAdapter = useMemo(
    () =>
      textareaAdapter(
        () => textRef.current,
        () => sectionRef.current,
      ),
    [],
  );
  const editingRef = useRef<string | null>(null);
  editingRef.current = editingId;
  const editorAi = useEditorAi({
    surface: 'acceptance_criteria',
    projectId: aiProp?.projectId,
    ticketId: aiProp?.ticketId,
    adapter: aiAdapter,
    enabled: !!aiProp,
    onAccepted: (action) => {
      // a split criterion is replaced by the smaller ones
      if (action === 'split' && editingRef.current) {
        const id = editingRef.current;
        saves.run(id, 'delete', () => onDelete(id));
        setEditingId(null);
      }
    },
  });
  const formAi: FormAi | undefined = aiProp && { textRef, onInput: editorAi.onInput, onKeyDown: editorAi.onKeyDown };

  // a result that went away because the words or the check changed, in this window or another
  const before = useRef(new Map<string, AcceptanceCriterion>());
  const { mark } = gone;
  useEffect(() => {
    for (const item of criteria) {
      const was = before.current.get(item.id);
      before.current.set(item.id, item);
      const reworded = was && (was.text !== item.text || (was.check ?? '') !== (item.check ?? ''));
      if (reworded && was.result && !item.result) mark(item.id);
    }
  }, [criteria, mark]);

  // the keyboard stays where it was: a form that closes, or a row that goes, hands the focus on
  const addRef = useRef<HTMLButtonElement>(null);
  const closed = useRef<string | null>(null); // the id of the row, or 'add'
  const removedAt = useRef<number | null>(null);
  useEffect(() => {
    const from = closed.current;
    if (!from || editingId || isAdding) return;
    closed.current = null;
    const edit = sectionRef.current?.querySelector<HTMLElement>(`[data-edit="${from}"]`);
    (edit ?? addRef.current)?.focus();
  }, [editingId, isAdding]);
  useEffect(() => {
    const at = removedAt.current;
    if (at === null || (document.activeElement && document.activeElement !== document.body)) return;
    const rows = sectionRef.current?.querySelectorAll<HTMLElement>('input[data-tick]');
    removedAt.current = null;
    (rows?.[Math.min(at, rows.length - 1)] ?? addRef.current)?.focus();
  }, [criteria.length]);

  const ticked = criteria.filter((c) => c.done).length;
  const ready = !loading && !loadFailed;

  return (
    <div className={`${styles.scope} acceptance-criteria`} ref={sectionRef}>
      <div className={styles.head}>
        <h3 className={styles.heading}>Acceptance criteria</h3>
        {aiProp && editorAi.available && !off && (
          <button
            type="button"
            data-testid="ac-draft-more"
            title="Draft more criteria with AI"
            className={styles.btn}
            onClick={() => editorAi.run('more_criteria')}
          >
            <LineIcon name="sparkle" size={12} /> Draft more
          </button>
        )}
        {ready && criteria.length > 0 && (
          <span className={styles.muted}>
            {ticked} of {criteria.length} ticked
          </span>
        )}
      </div>
      {editorAi.layer}
      {aiProp && <EditorAiSelectionBar ai={editorAi} adapter={aiAdapter} />}

      {offlineSince && <Line tone="warn">Not connected. This is what the board last said, at {offlineSince}.</Line>}
      {readOnly && !offlineSince && (
        <Line tone="plain" icon="lock">
          {NO_RIGHT}
        </Line>
      )}
      {loading && <Skeleton />}
      {loadFailed && (
        <Line tone="bad" onRetry={props.onReload}>
          Couldn't load the criteria.
        </Line>
      )}

      {ready && criteria.length === 0 && !isAdding && (
        <p className={styles.muted}>No criteria yet. Write what must be true when this ticket is done.</p>
      )}
      {ready && criteria.length > 0 && (
        <ul className={styles.list}>
          {criteria.map((item) =>
            editingId === item.id ? (
              <li key={item.id} className={styles.crit}>
                <CriterionForm
                  initialText={item.text}
                  initialCheck={item.check ?? ''}
                  ai={formAi}
                  onSave={(change) => props.onUpdate(item.id, change)}
                  onCancel={() => {
                    closed.current = item.id;
                    setEditingId(null);
                  }}
                />
              </li>
            ) : (
              <Criterion
                key={item.id}
                item={item}
                changed={props.changed?.has(item.id)}
                kind={chipKind(item, props.stateOf?.(item))}
                onOpenRun={props.onOpenRun}
                onToggle={() => props.onToggle(item.id, !item.done)}
                onDelete={() => onDelete(item.id)}
                off={off}
                busy={saves.busy.get(item.id)}
                failed={saves.failed.has(item.id)}
                retry={saves.retries.get(item.id)}
                resultGone={gone.ids.has(item.id) && !item.result}
                run={(kind, change) => saves.run(item.id, kind, change)}
                onEdit={() => setEditingId(item.id)}
                onRemove={() => {
                  removedAt.current = criteria.indexOf(item);
                }}
              />
            ),
          )}
        </ul>
      )}

      {isAdding && (
        <CriterionForm
          isNew
          ai={formAi}
          onSave={({ text = '', check = '' }) => props.onAdd(text, check)}
          onCancel={() => {
            closed.current = 'add';
            setIsAdding(false);
          }}
        />
      )}
      {ready && !isAdding && !off && (
        <button
          ref={addRef}
          type="button"
          className={`${styles.btn} ${styles.start}`}
          onClick={() => setIsAdding(true)}
        >
          <Icon name="plus" />
          Add criterion
        </button>
      )}
    </div>
  );
}

interface CriterionProps {
  item: AcceptanceCriterion;
  changed?: boolean;
  kind: ReturnType<typeof chipKind>;
  onOpenRun?: (runId: string) => void;
  onToggle: () => unknown;
  onDelete: () => unknown;
  off?: string;
  busy?: string;
  failed: boolean;
  retry?: () => void;
  resultGone: boolean;
  run: (kind: string, change: Save) => void;
  onEdit: () => void;
  onRemove: () => void;
}

function Criterion(props: CriterionProps) {
  const { item, changed, kind, off, busy, failed, retry, resultGone, run, onEdit, onRemove } = props;
  const toggle = () => {
    if (!off && !busy) run('toggle', props.onToggle);
  };
  return (
    <li className={`${styles.crit} ${item.done ? styles.done : ''} ${changed ? styles.flash : ''}`}>
      {/* one box while it saves too, so that the keyboard stays on it */}
      <span className={styles.tick}>
        <input
          type="checkbox"
          data-tick
          checked={item.done}
          aria-label={item.text}
          aria-disabled={off ? true : undefined}
          aria-busy={busy === 'toggle' || undefined}
          title={off}
          onChange={toggle}
          // Enter ticks as Space does
          onKeyDown={(e) => {
            if (e.key !== 'Enter') return;
            e.preventDefault();
            toggle();
          }}
        />
        {busy === 'toggle' ? <Spinner /> : <i aria-hidden="true">{item.done && <Icon name="check" size={11} />}</i>}
      </span>
      {busy === 'toggle' && <output className={styles.sr}>Saving</output>}
      <div className={`${styles.text} ${styles.grow}`}>
        <span className={styles.name}>
          <MarkdownRenderer inline>{item.text}</MarkdownRenderer>
        </span>
        {item.check && <span className={styles.check}>{item.check}</span>}
        {changed && <span className={styles.who}>Changed just now</span>}
        {busy === 'delete' && <span className={styles.who}>Removing</span>}
        {resultGone && <Line tone="plain">The old result is gone, because the words changed.</Line>}
        {failed && (
          <Line tone="bad" onRetry={retry}>
            Couldn't save. The criterion is as it was before.
          </Line>
        )}
      </div>
      {!off && busy !== 'delete' && (
        <span className={styles.actions}>
          <button
            type="button"
            className={styles.iconBtn}
            aria-label="Edit criterion"
            data-edit={item.id}
            onClick={onEdit}
          >
            <Icon name="edit" size={16} />
          </button>
          <button
            type="button"
            className={styles.iconBtn}
            aria-label="Delete criterion"
            onClick={() => {
              onRemove();
              run('delete', props.onDelete);
            }}
          >
            <Icon name="close" size={16} />
          </button>
        </span>
      )}
      {kind && (
        <div className={styles.result}>
          <ResultChip criterion={item} kind={kind} onOpenRun={props.onOpenRun} />
        </div>
      )}
    </li>
  );
}
