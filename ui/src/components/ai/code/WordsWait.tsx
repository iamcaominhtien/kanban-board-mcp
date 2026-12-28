import { useCheckFolder } from '../../../api/aiChecks';
import { LineIcon } from '../../ui/LineIcon';
import { WORDS_WAIT } from './checksLogic';
import './checks.css';

/** Above the question of a run: that words sent to it wait for the checks in the ticket's folder. */
export function WordsWait({ ticketId, runId }: Readonly<{ ticketId: string | null; runId: string }>) {
  const folder = useCheckFolder(ticketId ?? '', !!ticketId).data;
  if (!folder?.wordsWait?.includes(runId)) return null;
  return (
    <output className="ck-note ck-note-plain" data-testid="words-wait">
      <LineIcon name="clock" size={13} />
      <span className="ck-grow">{WORDS_WAIT}</span>
    </output>
  );
}
