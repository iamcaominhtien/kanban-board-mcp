import { useEffect, useState } from 'react';
import type { DesignComponent, DesignToken } from '../../../api/canvases';
import { componentFrom } from '../edit/components';
import { AskDialog } from '../safety/AskDialog';
import { FieldDialog } from '../shell/FieldDialog';
import own from '../shell/Styles.module.css';
import { ComponentPreview } from './ComponentPreview';
import type { Fought } from './useLibrary';

/** "Save as component": what it will look like, and the name it gets. */
export function SaveComponentDialog({
  element,
  tokens,
  taken,
  onSave,
  onClose,
}: {
  element: Element;
  tokens: DesignToken[];
  /** The names the canvas's components have. */
  taken: string[];
  onSave: (name: string) => void;
  onClose: () => void;
}) {
  const [preview, setPreview] = useState<DesignComponent | null>(null);
  useEffect(() => {
    let gone = false;
    const vars = tokens.map((t) => `${t.name}: ${t.value};`).join(' ');
    void componentFrom(element, vars, 'ds-preview', 'Preview').then((made) => {
      if (!gone && 'component' in made) setPreview(made.component);
    });
    return () => {
      gone = true;
    };
  }, [element, tokens]);
  return (
    <FieldDialog
      testId="ds-save-component"
      title="Save as component"
      fields={[{ label: 'Name', value: '', maxLength: 80 }]}
      submit="Save"
      problem={([v]) =>
        !v.trim()
          ? ''
          : taken.some((n) => n.trim().toLowerCase() === v.trim().toLowerCase())
            ? 'There is already a component with this name.'
            : null
      }
      onDone={([v]) => onSave(v.trim())}
      onClose={onClose}
    >
      {preview && (
        <div className={own.comp}>
          <ComponentPreview component={preview} tokens={tokens} />
        </div>
      )}
    </FieldDialog>
  );
}

/** Asked before every copy of a component is changed. */
export function UpdateCopiesDialog({
  name,
  count,
  follows,
  borrowed,
  onUpdate,
  onClose,
}: {
  name: string;
  count: number;
  /** The selected copy was not changed and the component was: the copies take the component's look. */
  follows?: boolean;
  /** The component is from another canvas: only the copies here that lack its new look are updated. */
  borrowed?: boolean;
  onUpdate: () => void;
  onClose: () => void;
}) {
  const copies = count === 1 ? 'copy' : 'copies';
  return (
    <AskDialog
      testId="ds-update-copies"
      title={count === 1 ? 'Update the copy?' : `Update ${borrowed ? '' : 'all '}${count} copies?`}
      onDismiss={onClose}
      choices={[
        { label: 'Cancel', run: onClose, tone: 'quiet' },
        { label: `Update ${count} ${copies}`, run: onUpdate, tone: 'primary', focus: true },
      ]}
    >
      <p>
        {count === 1 ? 'The copy' : `The ${count} copies`} of “{name}” {count === 1 ? 'takes' : 'take'}{' '}
        {follows ? 'the new look of the component' : 'the look of the one you selected'}. Words you changed on a copy
        stay.
      </p>
    </AskDialog>
  );
}

/** Somebody saved the shared styles while this person was changing them. */
export function FoughtDialog({ fought }: { fought: Fought }) {
  return (
    <AskDialog
      testId="ds-conflict"
      title="Someone changed this while you were editing"
      onDismiss={() => fought.answer('later')}
      choices={[
        { label: 'Use theirs', run: () => fought.answer('theirs') },
        { label: 'Keep mine', run: () => fought.answer('mine'), tone: 'primary', focus: true },
      ]}
    >
      <p>{fought.byAi ? 'An AI team' : 'Someone else'} changed the shared styles. Your change is not saved yet.</p>
      {fought.about ? (
        <p>
          This is the “Update copies” of “{fought.about}” you put off. “Keep mine” updates the copies now. “Use theirs”
          leaves them as they are.
        </p>
      ) : (
        <p>“Keep mine” saves yours over theirs. “Use theirs” drops your change and shows theirs.</p>
      )}
    </AskDialog>
  );
}
