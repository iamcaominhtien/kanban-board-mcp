/** "The log" among the settings of Board AI: the days of this project and the check of all projects. */
import { useState } from 'react';
import { useLogCare, useLogCareActions, type LogCare } from '../../api/aiLog';
import { useOnline } from '../../hooks/useOnline';
import { DaysList } from './DaysList';
import { buildLogLink } from './logAddress';
import { UNFINISHED, checkOff, useCheckRequest } from './LogCheck';
import { brokenWords, checkWords, keptWords } from './logCareWords';
import { DAYS, Question, SaidLine, useChoice, useKeepFocus, useTheirChange, whyOff } from './LogKeep';
import './aiLog.css';

const UNDECIDED = 'Nothing is deleted yet. After your yes, older text is gone for good.';
const NOT_YOURS = 'Only an admin of this project can change this';

/** Why a control of this part does nothing, or nothing: here both are changed by the same people. */
const offHere = (care: LogCare, offline: boolean, why: string) => (!offline && !care.canChange ? NOT_YOURS : why);

interface RowProps {
  projectId: string;
  care: LogCare;
  offline: boolean;
  actions: ReturnType<typeof useLogCareActions>;
}

function DaysRow({ care, offline, actions }: Readonly<RowProps>) {
  const { keep } = care;
  const choice = useChoice(keep, actions);
  const [picked, setPicked] = useState<number | null>(null);
  useTheirChange(keep, care.you, choice.busy, choice.setSaid);
  const off = offHere(care, offline, whyOff(care, offline));
  const decided = keep.days !== null;
  const days = keep.days ?? picked ?? keep.suggested;
  const { box, primary } = useKeepFocus<HTMLLIElement>(keep, choice.said, picked);
  return (
    <li className="bh-row bh-setting" ref={box}>
      <div className="bh-words">
        <p className="bh-name">Keep the text of entries for</p>
        <p className="bh-muted">{decided ? keptWords(keep, care.you).body : UNDECIDED}</p>
        <SaidLine said={choice.said} />
      </div>
      <span className="lg-row">
        <DaysList
          value={days}
          options={decided ? [...DAYS, 0] : DAYS}
          off={off}
          onPick={(d) => (decided ? void choice.choose(d) : setPicked(d))}
        />
        {decided ? null : (
          <button
            type="button"
            ref={primary}
            className="lg-btn lg-primary"
            aria-disabled={!!off || choice.busy}
            title={off || undefined}
            onClick={() => !off && !choice.busy && void choice.choose(days)}
          >
            {choice.busy ? <span className="lg-spin" aria-hidden="true" /> : null}
            Empty after {days} days
          </button>
        )}
      </span>
      <Question keep={keep} choice={choice} />
    </li>
  );
}

function CheckRow({ projectId, care, offline, actions }: Readonly<RowProps>) {
  const request = useCheckRequest(care, actions.check);
  const { busy } = request;
  const broken = care.state === 'broken' && !busy ? care.broken : null;
  const off = offHere(care, offline, checkOff({ care, empty: false, offline }));
  const words = checkWords(busy ? { ...care, state: 'running' } : care, false);
  const check = () => {
    if (!off && !busy) void request.run();
  };
  return (
    <li className="bh-row bh-setting">
      <div className="bh-words">
        <p className="bh-name">{broken ? 'The log' : words.title}</p>
        {broken ? (
          <p className="lg-said-bad" role="alert">
            {brokenWords(broken).short}
          </p>
        ) : (
          <p className="bh-muted">{words.body}</p>
        )}
        {request.unfinished ? (
          <p className="bh-wrong" role="alert">
            {UNFINISHED}
          </p>
        ) : null}
        {care.canChange ? null : <p className="bh-muted">Only an admin of this project can change these two.</p>}
      </div>
      <span className="lg-row">
        {broken ? (
          <a
            className="lg-btn lg-primary"
            href={buildLogLink(broken.projectId ?? projectId, { filters: {}, entry: null })}
          >
            Open the log
          </a>
        ) : null}
        <button
          type="button"
          className="lg-btn"
          aria-busy={busy}
          aria-disabled={!!off || busy}
          title={off || undefined}
          onClick={check}
        >
          {busy ? <span className="lg-spin" aria-hidden="true" /> : null}
          {busy ? 'Checking the log' : 'Check the log now'}
        </button>
      </span>
    </li>
  );
}

/** The part "The log" of the settings; nothing until the board said how the log is. */
export function LogSettings({ projectId }: Readonly<{ projectId: string }>) {
  const care = useLogCare(projectId).data;
  const actions = useLogCareActions(projectId);
  const offline = !useOnline();
  if (!care) return null;
  const props = { projectId, care, offline, actions };
  return (
    <section className="bh-section" data-testid="log-settings">
      <h3 className="bh-h">The log</h3>
      <ul className="bh-rows">
        <DaysRow {...props} />
        <CheckRow {...props} />
      </ul>
    </section>
  );
}
