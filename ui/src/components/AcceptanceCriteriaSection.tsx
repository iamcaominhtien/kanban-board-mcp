import { useMemo, useRef, useState } from 'react';
import type { AcceptanceCriterion } from '../types';
import { MarkdownRenderer } from './MarkdownRenderer';
import { textareaAdapter } from './ai/editor/adapters';
import { EditorAiSelectionBar, useEditorAi } from './ai/editor/useEditorAi';
import styles from './criteria/criteria.module.css';
import { CriterionForm, type FormAi } from './criteria/CriterionForm';
import { Icon } from './criteria/Icon';
import { Line, Skeleton, Spinner } from './criteria/Lines';
import { ResultChip } from './criteria/ResultChip';
import { useSaves, type Save } from './criteria/useSaves';
import { useTimed } from './criteria/useTimed';
import { chipKind, type KnownState } from './criteria/words';
import { LineIcon } from './ui/LineIcon';

const NO_RIGHT = 'You can read this project, not change it.';
const LOST = 'Not connected. Try again when the board answers.';
const NEW = 'new';

export interface AcceptanceCriteriaSectionProps {
  acceptanceCriteria: AcceptanceCriterion[];
  /** Each change returns a promise that fails when the board did not take it. */
  onAdd: (text: string, check: string) => unknown;
  onUpdate: (id: string, text: string, check: string) => unknown;
  onToggle: (id: string) => unknown;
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
  const off = offlineSince ? LOST : readOnly ? NO_RIGHT : undefined;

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
        onDelete(editingRef.current);
        setEditingId(null);
      }
    },
  });
  const formAi: FormAi | undefined = aiProp && { textRef, onInput: editorAi.onInput, onKeyDown: editorAi.onKeyDown };

  function save(item: AcceptanceCriterion, text: string, check: string) {
    setEditingId(null);
    if (text === item.text && check === (item.check ?? '')) return;
    saves.run(item.id, 'saving', async () => {
      await props.onUpdate(item.id, text, check);
      if (item.result) gone.mark(item.id);
    });
  }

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
                  onSave={(text, check) => save(item, text, check)}
                  onCancel={() => setEditingId(null)}
                />
              </li>
            ) : (
              <Criterion
                key={item.id}
                item={item}
                section={props}
                off={off}
                busy={saves.busy.get(item.id)}
                failed={saves.failed.has(item.id)}
                retry={saves.retries.get(item.id)}
                resultGone={gone.ids.has(item.id) && !item.result}
                run={(kind, change) => saves.run(item.id, kind, change)}
                onEdit={() => setEditingId(item.id)}
              />
            ),
          )}
        </ul>
      )}

      {isAdding && (
        <CriterionForm
          isNew
          ai={formAi}
          failed={saves.failed.has(NEW) ? "Couldn't save. The criterion was not added." : undefined}
          onRetry={saves.retries.get(NEW)}
          onSave={(text, check) => saves.run(NEW, 'saving', () => props.onAdd(text, check))}
          onCancel={() => setIsAdding(false)}
        />
      )}
      {ready && !isAdding && !off && (
        <button type="button" className={`${styles.btn} ${styles.start}`} onClick={() => setIsAdding(true)}>
          <Icon name="plus" />
          Add criterion
        </button>
      )}
    </div>
  );
}

interface CriterionProps {
  item: AcceptanceCriterion;
  section: AcceptanceCriteriaSectionProps;
  off?: string;
  busy?: string;
  failed: boolean;
  retry?: () => void;
  resultGone: boolean;
  run: (kind: string, change: Save) => void;
  onEdit: () => void;
}

function Criterion({ item, section, off, busy, failed, retry, resultGone, run, onEdit }: CriterionProps) {
  const kind = chipKind(item, section.stateOf?.(item));
  const changed = section.changed?.has(item.id);
  const toggle = () => {
    if (!off && !busy) run('toggle', () => section.onToggle(item.id));
  };
  return (
    <li className={`${styles.crit} ${item.done ? styles.done : ''} ${changed ? styles.flash : ''}`}>
      {busy === 'toggle' || busy === 'saving' ? (
        <output className={styles.tick}>
          <Spinner />
          <span className={styles.sr}>Saving</span>
        </output>
      ) : (
        <button
          type="button"
          role="checkbox"
          aria-checked={item.done}
          aria-label={item.text}
          aria-disabled={off ? true : undefined}
          title={off}
          className={styles.tick}
          onClick={toggle}
        >
          <i>{item.done && <Icon name="check" size={11} />}</i>
        </button>
      )}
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
          <button type="button" className={styles.iconBtn} aria-label="Edit criterion" onClick={onEdit}>
            <Icon name="edit" size={16} />
          </button>
          <button
            type="button"
            className={styles.iconBtn}
            aria-label="Delete criterion"
            onClick={() => run('delete', () => section.onDelete(item.id))}
          >
            <Icon name="close" size={16} />
          </button>
        </span>
      )}
      {kind && (
        <div className={styles.result}>
          <ResultChip criterion={item} kind={kind} onOpenRun={section.onOpenRun} />
        </div>
      )}
    </li>
  );
}
