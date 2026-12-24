import { useEffect, useState } from 'react';
import { useIdeaCapture } from './captureContext';
import { pickedText, prefillFrom, type PickedText } from './ideaSource';
import { BulbIcon } from './ideaShared';
import './makeIdea.css';

/**
 * "Make idea" for a bar on the highlighted text (the AI bar of an editor, the bar of a Docs page). While it shows, the
 * floating button stays away.
 * @param props.onDone - Called after a click, to close the bar.
 */
export function MakeIdeaAction({ onDone }: { onDone: () => void }) {
  const { open, claim, available } = useIdeaCapture();
  const [canMake, setCanMake] = useState(() => !!pickedText());
  useEffect(() => claim(), [claim]);
  useEffect(() => {
    const check = () => setCanMake(!!pickedText());
    check();
    document.addEventListener('selectionchange', check);
    document.addEventListener('mouseup', check);
    return () => {
      document.removeEventListener('selectionchange', check);
      document.removeEventListener('mouseup', check);
    };
  }, []);
  if (!available || !canMake) return null;
  return (
    <button
      type="button"
      className="is-make-idea-btn"
      data-testid="make-idea"
      onMouseDown={(e) => e.preventDefault()}
      onClick={() => {
        const picked = pickedText();
        if (!picked) return;
        open(prefillFrom(picked));
        window.getSelection()?.removeAllRanges();
        onDone();
      }}
    >
      <BulbIcon size={13} /> Make idea
    </button>
  );
}

const WIDTH = 118;
const HEIGHT = 38;

/**
 * The floating "Make idea" under a text highlighted inside an element marked with `ideaPlace`.
 * @param props.covered - A bar on the text has its own "Make idea": this one hides.
 */
export function SelectionIdeaButton({ covered }: { covered: boolean }) {
  const { open } = useIdeaCapture();
  const [picked, setPicked] = useState<PickedText | null>(null);

  useEffect(() => {
    const check = () => setPicked(pickedText());
    const later = () => window.setTimeout(check, 0);
    // a highlight that goes away takes the button with it; a new one waits for the end of the drag
    const onChange = () => window.getSelection()?.isCollapsed && setPicked(null);
    document.addEventListener('mouseup', later);
    document.addEventListener('keyup', later);
    document.addEventListener('selectionchange', onChange);
    return () => {
      document.removeEventListener('mouseup', later);
      document.removeEventListener('keyup', later);
      document.removeEventListener('selectionchange', onChange);
    };
  }, []);

  if (!picked || covered) return null;
  const { rect } = picked;
  // Alt+N leaves an editor alone
  const inEditor = (document.activeElement as HTMLElement | null)?.isContentEditable;
  const below = rect.bottom + 6;
  return (
    <div
      className="is-make-idea"
      style={{
        left: Math.min(window.innerWidth - WIDTH - 8, Math.max(8, rect.right - 60)),
        top: below + HEIGHT > window.innerHeight ? Math.max(8, rect.top - HEIGHT - 6) : below,
      }}
    >
      <button
        type="button"
        className="is-make-idea-btn"
        data-testid="make-idea"
        title={`Make an idea of the highlighted text${inEditor ? '' : ' (Alt+N)'}`}
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => {
          open(prefillFrom(picked));
          window.getSelection()?.removeAllRanges();
          setPicked(null);
        }}
      >
        <BulbIcon size={13} /> Make idea
      </button>
    </div>
  );
}
