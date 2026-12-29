/** The window "Approve" opens first when a ticket is not ready or was not read (issue #496). */
import { useState } from 'react';
import type { Release } from '../../types/aiReleases';
import { Button, Dialog } from '../ai/release/releaseParts';
import { confirmWords } from './planLogic';

/** "Approve anyway?" about the tickets. It keeps the words it opened with: the plan may change behind it. */
export function NotReadyWindow({
  release,
  onClose,
  onApprove,
  quick,
}: Readonly<{ release: Release; onClose: () => void; onApprove: () => void; quick?: boolean }>) {
  const [words, setWords] = useState(() => confirmWords(release));
  // the server refused before this page had heard what is not ready: the words come with the next look
  const late = words ? null : confirmWords(release);
  if (late) setWords(late);
  if (!words) return null;
  return (
    <Dialog
      title={words.title}
      quick={quick}
      onClose={onClose}
      buttons={
        <>
          <Button focus onClick={onClose}>
            Cancel
          </Button>
          <Button primary onClick={onApprove}>
            Approve anyway
          </Button>
        </>
      }
    >
      {words.tickets.map((line) => (
        <p key={line}>{line}</p>
      ))}
      <p className={words.tickets.length ? 'rl-muted' : undefined}>{words.line}</p>
    </Dialog>
  );
}
