/** The closed comment box. It shows what was typed there and never sent, which a reload would otherwise hide. */
import { useReducer, useState, type CSSProperties } from 'react';
import { draftKey, readJson, writeJson } from './commentUtils';

/** A stored draft as its writer reads it: a mention by name, without the member's id. */
const shown = (text: string) => text.replace(/@\[([^\]]+)\]\(member:[^)]+\)/g, '@$1');

/**
 * @param props.ticketId - Ticket the draft belongs to.
 * @param props.onOpen - Opens the comment box, which starts with the draft.
 * @param props.style - Look of the box's button.
 */
export function CollapsedComposer({
  ticketId,
  onOpen,
  style,
}: {
  ticketId: string;
  onOpen: () => void;
  style: CSSProperties;
}) {
  // the draft is read from storage: discarding it has to draw the box again
  const [, redraw] = useReducer((n: number) => n + 1, 0);
  const [sure, setSure] = useState(false);
  const unsent = readJson<string>(draftKey(ticketId), '');
  return (
    <>
      <button
        type="button"
        data-testid="comment-collapsed"
        onClick={onOpen}
        // Tab opens an empty box; one with words waits for a press, so Discard next to it can be reached
        onFocus={unsent ? undefined : onOpen}
        style={style}
      >
        {unsent ? (
          <span style={{ display: 'block', maxHeight: 96, overflow: 'auto', overflowWrap: 'anywhere' }}>
            <b style={{ color: '#2E6F40' }}>Unsent comment:</b>{' '}
            <span style={{ color: '#3A4A3E', whiteSpace: 'pre-wrap' }}>{shown(unsent)}</span>
          </span>
        ) : (
          'Add a comment…'
        )}
      </button>
      {unsent && (
        <button
          type="button"
          className="st-btn st-btn-sm"
          data-testid="comment-draft-discard"
          onClick={() => {
            if (!sure) return setSure(true);
            writeJson(draftKey(ticketId), null);
            setSure(false);
            redraw();
          }}
        >
          {sure ? 'Discard for good' : 'Discard'}
        </button>
      )}
    </>
  );
}
