/** Why Board AI's chat cannot be asked just now, and what the window says then (issue #541). */
import { useContext } from 'react';
import { useOnline } from '../../hooks/useOnline';
import type { AssistState } from '../../types/assist';
import { AiBoardContext } from '../ai/aiUi';
import { openLog } from '../aiteam/logLink';
import { clockText, dayText } from './roundText';
import './boardAnswer.css';

/** What keeps a question from being asked: the words of the field, and the note above it. */
export interface Held {
  why: 'offline' | 'limit' | 'no_account';
  field: string;
  note: string;
}

/** What holds the chat back now; null while it can be asked. */
export function useHeld(state: AssistState | undefined): Held | null {
  const online = useOnline();
  if (!online) {
    const note = 'Not connected. You can ask when the connection is back.';
    return { why: 'offline', field: 'Not connected', note };
  }
  const blocked = state?.boardAi.blocked;
  if (blocked?.why === 'no_account') {
    const note = 'No Claude account is connected, so Board AI cannot answer.';
    return { why: 'no_account', field: 'No Claude account is connected', note };
  }
  // a limit that has opened since the state was read holds nothing back
  if (blocked?.why !== 'limit' || !blocked.until || Date.parse(blocked.until) <= Date.now()) return null;
  const field = `Held back by your limit until ${opens(new Date(blocked.until))}`;
  return { why: 'limit', field, note: `${field}. The page Today and the log still work.` };
}

/** "08:00", or with its day when that is not today: a weekly limit opens days away. */
function opens(at: Date): string {
  const day = dayText(at);
  return day === 'today' ? clockText(at) : `${day.replace(/^on /, '')} ${clockText(at)}`;
}

/** The note above the field, with the way to connect an account when that is what is missing. */
export function HeldNote({
  held,
  projectId,
  onLeave,
}: Readonly<{ held: Held; projectId: string; onLeave: () => void }>) {
  const { openAiTab } = useContext(AiBoardContext);
  return (
    <output className="as-held">
      <span>{held.note}</span>
      {held.why === 'no_account' && (
        <button
          type="button"
          className="as-held-link"
          onClick={() => {
            openAiTab?.('accounts');
            onLeave();
          }}
        >
          Connect an account
        </button>
      )}
      {held.why === 'limit' && (
        <button
          type="button"
          className="as-held-link"
          onClick={() => {
            openLog(projectId, projectId, { filters: {}, entry: null });
            onLeave();
          }}
        >
          Open the log
        </button>
      )}
    </output>
  );
}
