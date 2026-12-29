/**
 * "Before it goes out" (design/detail/go.md), under the tickets of a release: the six lines, the pictures, and Go. The
 * board computes all of it (`GET /releases/{key}/before-go`); a person looks, answers, and presses Go.
 */
import { useEffect, useRef, useState, type MutableRefObject } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { releaseApi, releaseKeys, useBeforeGo } from '../../../api/aiReleases';
import { extractError } from '../../../api/extractError';
import { useOnline } from '../../../hooks/useOnline';
import type { BeforeGo as Data, BeforeGoLine } from '../../../types/aiReleases';
import { LineIcon } from '../../ui/LineIcon';
import { countLine, failureWords, LINE_WORDS, STATE_WORDS } from './goLogic';
import { GoBar } from './GoBar';
import { GoPictures } from './GoPictures';
import { Button, Note, TextLink } from './releaseParts';
import './go.css';

/** How long "Changed just now" stays. */
const CHANGED_MS = 10_000;

interface Said {
  tone: 'plain' | 'warn';
  text: string;
  /** Somebody else pressed Go a moment before. */
  second?: boolean;
}

/** The server's own words when it refused, null when nothing came back. */
function refusal(error: unknown): string | null {
  const status = (error as { response?: { status?: number } }).response?.status ?? 0;
  return [400, 403, 404, 409].includes(status) ? extractError(error) : null;
}

/** Whether the list changed by itself a moment ago: not at the first look, and not by what was just pressed. */
function useChangedByItself(data: Data | undefined, mine: MutableRefObject<boolean>) {
  const [changed, setChanged] = useState(false);
  const before = useRef<string | null>(null);
  useEffect(() => {
    if (!data) return;
    const now = data.lines.map((l) => `${l.state}:${l.text ?? ''}`).join('|');
    const was = before.current;
    before.current = now;
    if (was === null || was === now) return;
    if (mine.current) {
      mine.current = false;
      return;
    }
    setChanged(true);
  }, [data, mine]);
  useEffect(() => {
    if (!changed) return;
    const timer = window.setTimeout(() => setChanged(false), CHANGED_MS);
    return () => window.clearTimeout(timer);
  }, [changed]);
  return changed;
}

function Line({
  line,
  off,
  onFix,
  onRetry,
  onOpenTicket,
}: Readonly<{
  line: BeforeGoLine;
  off: boolean;
  onFix: () => void;
  onRetry: () => void;
  onOpenTicket: (key: string) => void;
}>) {
  const { ticket } = line;
  return (
    <li className={`go-line go-line-${line.state}`} data-line={line.key}>
      <span className="go-mark" aria-hidden="true">
        {line.state === 'done' && <LineIcon name="check" size={13} />}
        {line.state === 'failed' && <LineIcon name="close" size={13} />}
        {line.state === 'work' && <span className="ck-spin" />}
      </span>
      <span className="go-grow">
        <span>{LINE_WORDS[line.key]}</span>
        <span className="ck-sr">: {STATE_WORDS[line.state]}</span>
        {line.text && <span className="go-line-why">{line.text}</span>}
        {line.more && <span className="go-line-why">{line.more}</span>}
        {ticket && (
          <span className="go-line-why">
            <button type="button" className="go-link" onClick={() => onOpenTicket(ticket.key)}>
              {ticket.key} {ticket.title}
            </button>
          </span>
        )}
        {!off && line.fix && (
          <span className="go-row">
            <button type="button" className="go-link" onClick={onFix}>
              Make a ticket for it
            </button>
          </span>
        )}
        {!off && line.retry && (
          <span className="go-row">
            <button type="button" className="go-link" onClick={onRetry}>
              Try again
            </button>
          </span>
        )}
      </span>
    </li>
  );
}

/** What happened to the last Go, and to its pull request. */
function Told({ data, said, changed }: Readonly<{ data: Data; said: Said | null; changed: boolean }>) {
  const { failed, pr, ci, closedPr } = data;
  const link = pr?.url ? (
    <a className="go-link" href={pr.url} target="_blank" rel="noreferrer">
      Open the run
    </a>
  ) : null;
  return (
    <>
      {said && <Note tone={said.tone}>{said.text}</Note>}
      {!said && changed && <Note>Changed just now</Note>}
      {failed && data.state === 'ready' && (
        <div>
          <Note tone="bad">{failureWords(failed, data)}</Note>
          <p className="go-line-why go-detail">{failed.detail}</p>
        </div>
      )}
      {ci.length > 0 && (
        <Note tone="bad" action={link}>
          CI fails on pull request #{pr?.number}: {ci.join(', ')}. No run starts by itself.
        </Note>
      )}
      {closedPr && (
        <Note tone="warn">Pull request #{closedPr} was closed without merging. The release is ready again.</Note>
      )}
    </>
  );
}

/** Where the release is once it has been sent. */
function Sent({ data, second }: Readonly<{ data: Data; second: boolean }>) {
  const { pr, version, baseBranch: base } = data;
  if (data.state === 'released')
    return (
      <p className="go-muted">
        Release {version} is in {base}. Nothing was published.
      </p>
    );
  return (
    <>
      <p className="go-muted">
        {second
          ? `Pull request #${pr?.number}`
          : `Pull request #${pr?.number} to ${base} is open. ${base} does not have ${version} yet.`}
      </p>
      {pr?.url && (
        <div className="go-row">
          <a className="go-link" href={pr.url} target="_blank" rel="noreferrer">
            Pull request #{pr.number}
          </a>
        </div>
      )}
    </>
  );
}

function Bugs({ bugs, onAnswer }: Readonly<{ bugs: string[]; onAnswer: (choice: 'build' | 'leave') => void }>) {
  return (
    <div className="go-card">
      <p>
        <b>Two last runs found bugs. What now?</b>
      </p>
      <ul className="go-missing">
        {bugs.map((bug) => (
          <li key={bug}>{bug}</li>
        ))}
      </ul>
      <div className="go-row">
        <Button primary focus onClick={() => onAnswer('build')}>
          Build them
        </Button>
        <Button onClick={() => onAnswer('leave')}>Leave them for the next release</Button>
      </div>
    </div>
  );
}

const Skeleton = () => (
  <div className="go-stack" aria-busy="true">
    <span className="ck-sr">Loading</span>
    {[80, 70, 75, 45, 60, 50].map((width) => (
      <div className="ck-skel" style={{ width: `${width}%` }} key={width} />
    ))}
  </div>
);

interface BeforeGoProps {
  /** The key of the ticket of the release. */
  releaseKey: string;
  onOpenTicket: (key: string) => void;
}

/** The section of one release: its list, its pictures and Go. */
export function BeforeGo({ releaseKey, onOpenTicket }: Readonly<BeforeGoProps>) {
  const qc = useQueryClient();
  const query = useBeforeGo(releaseKey);
  const online = useOnline();
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState<Said | null>(null);
  const mine = useRef(false);
  const data = query.data;
  const changed = useChangedByItself(data, mine);

  if (!data) {
    return (
      <section className="go" id="before-go" aria-labelledby="before-go-head">
        <h2 className="go-h2" id="before-go-head" tabIndex={-1}>
          Before it goes out
        </h2>
        {query.isError ? (
          <Note
            tone="bad"
            action={
              <TextLink focus onClick={() => void query.refetch()}>
                Try again
              </TextLink>
            }
          >
            Couldn&apos;t load the list.
          </Note>
        ) : (
          <Skeleton />
        )}
      </section>
    );
  }

  const offline = !online || query.isError;
  const off = offline || !data.canChange;
  const keep = (now: Data) => {
    qc.setQueryData(releaseKeys.beforeGo(releaseKey), now);
    void qc.invalidateQueries({ queryKey: releaseKeys.all });
    void qc.invalidateQueries({ queryKey: ['tickets'] });
  };
  const look = async () => {
    await qc.invalidateQueries({ queryKey: releaseKeys.all });
    void qc.invalidateQueries({ queryKey: ['tickets'] });
  };
  /** Sends what a person pressed; a refusal is said in the server's words, and the list is read again. */
  const send = async (what: () => Promise<Data | unknown>, nothing: string) => {
    setSaid(null);
    mine.current = true;
    try {
      await what();
      await look();
    } catch (error) {
      await look();
      setSaid({ tone: 'warn', text: refusal(error) ?? nothing });
    }
  };
  const go = async () => {
    setBusy(true);
    setSaid(null);
    mine.current = true;
    try {
      const now = await releaseApi.go(releaseKey);
      keep(now);
      if (now.already) setSaid({ tone: 'plain', text: `${now.already} pressed Go just now.`, second: true });
    } catch (error) {
      await look();
      // a push or a merge that failed is said by the list itself
      if (!qc.getQueryData<Data>(releaseKeys.beforeGo(releaseKey))?.failed) {
        setSaid({ tone: 'warn', text: refusal(error) ?? "Couldn't send. Nothing was changed." });
      }
    } finally {
      setBusy(false);
    }
  };
  const notYet = async (text: string, requestKey: string) => {
    mine.current = true;
    const { ticket } = await releaseApi.notYet(releaseKey, text, requestKey);
    await look();
    return ticket;
  };
  const sent = data.state === 'handed_over' || data.state === 'released';

  return (
    <section className="go" id="before-go" aria-labelledby="before-go-head">
      <Told data={data} said={said} changed={changed} />
      <h2 className="go-h2" id="before-go-head" tabIndex={-1}>
        {countLine(data)}
      </h2>
      <ul className="go-list">
        {data.lines.map((line) => (
          <Line
            key={line.key}
            line={line}
            off={off}
            onOpenTicket={onOpenTicket}
            onFix={() =>
              void send(
                () => releaseApi.fixLine(releaseKey, line.key),
                "Couldn't make the ticket. Nothing was changed.",
              )
            }
            onRetry={() => void send(() => releaseApi.lastPass(releaseKey), "Couldn't start it. Nothing was changed.")}
          />
        ))}
      </ul>
      {!off && data.bugs.length > 0 && (
        <Bugs
          bugs={data.bugs}
          onAnswer={(choice) =>
            void send(() => releaseApi.bugs(releaseKey, choice), "Couldn't send. Nothing was changed.")
          }
        />
      )}
      <GoPictures
        data={data}
        off={off}
        onSeen={(urls) => void send(() => releaseApi.seen(releaseKey, urls), "Couldn't note it. Nothing was changed.")}
      />
      {sent ? (
        <Sent data={data} second={!!said?.second} />
      ) : (
        <GoBar
          data={data}
          offline={offline}
          busy={busy}
          onGo={() => void go()}
          onNotYet={notYet}
          onOpenTicket={onOpenTicket}
        />
      )}
    </section>
  );
}
