/**
 * "Before it goes out" (design/detail/go.md), under the tickets of a release: the six lines, the pictures, and Go. The
 * board computes all of it (`GET /releases/{key}/before-go`); a person looks, answers, and presses Go.
 */
import { useEffect, useRef, useState, type ComponentProps, type ReactNode } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { releaseApi, releaseKeys, useBeforeGo } from '../../../api/aiReleases';
import { extractError } from '../../../api/extractError';
import { useOnline } from '../../../hooks/useOnline';
import type { BeforeGo as Data, BeforeGoLine } from '../../../types/aiReleases';
import { LineIcon } from '../../ui/LineIcon';
import { countLine, failureNext, failureWords, LINE_WORDS, STATE_WORDS } from './goLogic';
import { GoBar } from './GoBar';
import { GoPictures } from './GoPictures';
import { Button, Note, TextLink } from './releaseParts';
import { FilesFineWindow } from './ReleaseWindows';
import './go.css';

/** How long "Changed just now" stays. */
const CHANGED_MS = 10_000;

interface Said {
  tone: 'plain' | 'warn';
  text: string;
  /** Somebody else pressed Go a moment before: said for a moment. */
  second?: boolean;
  /** Said of a list that was not ticked: it leaves once the list is ticked again. */
  untilTicked?: boolean;
  /** Said when no answer came back: how the release stood then. It leaves once that changes. */
  stood?: string;
  /** It answers a press of Go, so it is said at the button. */
  atGo?: boolean;
}

const NO_ANSWER = 'No answer from the board, so it is not known whether that was done.';

/** The server's own words when it refused, null when nothing came back. */
function refusal(error: unknown): string | null {
  const status = (error as { response?: { status?: number } }).response?.status ?? 0;
  return [400, 401, 403, 404, 409, 422].includes(status) ? extractError(error) : null;
}

const linesOf = (data: Data) => data.lines.map((l) => `${l.state}:${l.text ?? ''}`).join('|');

const isSent = (data: Data) => data.state === 'handed_over' || data.state === 'released';

/** What tells that something became of what was pressed. */
const standing = (data: Data) => `${data.state}|${linesOf(data)}|${data.failed?.detail ?? ''}`;

/**
 * Whether the list changed by itself a moment ago: not at the first look, and not by what was just pressed. `press`
 * is called when a person presses something, `pressed` with the list that the press left, also when it changed
 * nothing.
 */
function useChangedByItself(data: Data | undefined) {
  const [changed, setChanged] = useState(false);
  const before = useRef<string | null>(null);
  const mine = useRef(false);
  useEffect(() => {
    if (!data) return;
    const now = linesOf(data);
    const was = before.current;
    before.current = now;
    if (was !== null && was !== now && !mine.current) setChanged(true);
  }, [data]);
  useEffect(() => {
    if (!changed) return;
    const timer = window.setTimeout(() => setChanged(false), CHANGED_MS);
    return () => window.clearTimeout(timer);
  }, [changed]);
  const press = () => {
    mine.current = true;
  };
  const pressed = (now: Data | undefined) => {
    if (now) before.current = linesOf(now);
    mine.current = false;
  };
  return { changed, press, pressed };
}

/** What the last press said. It goes by itself when it no longer holds. */
function useSaid(data: Data | undefined) {
  const [said, setSaid] = useState<Said | null>(null);
  const ticked = !!data?.ok;
  const now = data ? standing(data) : '';
  useEffect(() => {
    if (said?.untilTicked && ticked) setSaid(null);
    if (said?.stood !== undefined && said.stood !== now) setSaid(null);
    if (!said?.second) return;
    const timer = window.setTimeout(() => setSaid(null), CHANGED_MS);
    return () => window.clearTimeout(timer);
  }, [said, ticked, now]);
  return [said, setSaid] as const;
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
        <span>{line.head ?? LINE_WORDS[line.key]}</span>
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
  const { pr, ci, closedPr } = data;
  const link = pr?.url ? (
    <a className="go-link" href={pr.url} target="_blank" rel="noreferrer">
      Open the run
    </a>
  ) : null;
  return (
    <>
      {said && <Note tone={said.tone}>{said.text}</Note>}
      {!said && changed && <Note>Changed just now</Note>}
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

/** The failure of the last Go, while the release still waits for another. */
const failureOf = (data: Data) => (data.state === 'ready' ? (data.failed ?? null) : null);

/** Why Go did not work, said beside the button, where the person who pressed it is. */
function GoFailed({ data, said, onAccept }: Readonly<{ data: Data; said: Said | null; onAccept?: () => void }>) {
  const failed = failureOf(data);
  const held = data.held;
  // the board refuses with the failure itself: once the list tells it, the refusal is not said a second time
  const told = [failed?.detail, held].some((part) => part && said?.text.includes(part));
  const other = said && !told ? said : null;
  return (
    <>
      {other && <Note tone={other.tone}>{other.text}</Note>}
      {held && (
        <Note tone="bad" action={onAccept && <TextLink onClick={onAccept}>Accept anyway</TextLink>}>
          Not sent. {held}
        </Note>
      )}
      {failed && (
        <div>
          <Note tone="bad">{failureWords(failed, data)}</Note>
          <p className="go-line-why go-detail">{failed.detail}</p>
          {data.ok && <p className="go-detail">{failureNext(failed)}</p>}
        </div>
      )}
    </>
  );
}

type GoAreaProps = Omit<ComponentProps<typeof GoBar>, 'failure' | 'told'> & {
  /** What the last press of Go said. */
  said: Said | null;
  /** Why the files were not accepted, null when they were. */
  onAcceptFiles: (heldMark?: string) => Promise<string | null>;
};

/** Go with why it did not work, and the window that accepts the files it was held back for. */
function GoArea({ said, onAcceptFiles, ...bar }: Readonly<GoAreaProps>) {
  const [asking, setAsking] = useState(false);
  const { data, offline } = bar;
  const off = offline || !data.canChange;
  // nothing is held any more: the window goes, and does not come back by itself at the next Go that is held
  if (asking && !data.held) setAsking(false);
  const accept = async (heldMark?: string) => {
    const why = await onAcceptFiles(heldMark);
    if (!why) setAsking(false);
    return why;
  };
  return (
    <>
      <GoBar
        {...bar}
        failure={<GoFailed data={data} said={said} onAccept={off ? undefined : () => setAsking(true)} />}
        told={[failureOf(data)?.detail, data.held, said?.text].join('|')}
      />
      {asking && data.held && (
        <FilesFineWindow
          said={data.held}
          files={data.heldFiles}
          heldMark={data.heldMark}
          onClose={() => setAsking(false)}
          onAccept={accept}
        />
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
        {[...new Set(bugs)].map((bug) => (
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
  /** A page that puts the parts in places of its own; without it they stand in one column. */
  children?: (parts: BeforeGoParts) => ReactNode;
  /** Why "Not yet" is off for now, beside the reasons the list itself has. */
  holdNotYet?: string | null;
}

/** The parts of "Before it goes out": the list with its head, the pictures, and Go or where the release went. */
export interface BeforeGoParts {
  list: ReactNode;
  pictures: ReactNode;
  bar: ReactNode;
}

/** The section of one release: its list, its pictures and Go. */
export function BeforeGo({ releaseKey, onOpenTicket, children, holdNotYet = null }: Readonly<BeforeGoProps>) {
  const qc = useQueryClient();
  const query = useBeforeGo(releaseKey);
  const online = useOnline();
  const [busy, setBusy] = useState(false);
  const data = query.data;
  const [said, setSaid] = useSaid(data);
  const { changed, press, pressed } = useChangedByItself(data);

  if (!data) {
    const list = (
      <section className="go-stack" aria-labelledby="before-go-head">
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
    if (children) return children({ list, pictures: null, bar: null });
    return (
      <div className="go" id="before-go">
        {list}
      </div>
    );
  }

  const offline = !online || query.isError;
  const off = offline || !data.canChange;
  const keep = (now: Data) => {
    qc.setQueryData(releaseKeys.beforeGo(releaseKey), now);
    void qc.invalidateQueries({ queryKey: releaseKeys.all });
    void qc.invalidateQueries({ queryKey: ['tickets'] });
  };
  const cached = () => qc.getQueryData<Data>(releaseKeys.beforeGo(releaseKey));
  const look = async () => {
    await qc.invalidateQueries({ queryKey: releaseKeys.all });
    void qc.invalidateQueries({ queryKey: ['tickets'] });
  };
  const reads = () => qc.getQueryState(releaseKeys.beforeGo(releaseKey))?.dataUpdateCount ?? 0;
  /** Says why a press did nothing: in the server's words, or that nothing came back and so nothing is known. */
  const say = (error: unknown, readBefore: number, atGo = false) => {
    const words = refusal(error);
    if (words) {
      setSaid({ tone: 'warn', text: words, untilTicked: words.startsWith('Not sent:'), atGo });
      return;
    }
    const seen = cached();
    if (!seen || isSent(seen)) return;
    const text = reads() > readBefore ? `${NO_ANSWER} The list was read again.` : NO_ANSWER;
    setSaid({ tone: 'warn', text, stood: standing(seen), atGo });
  };
  /** Sends what a person pressed; a refusal is said in the server's words, and the list is read again. */
  const send = async (what: () => Promise<unknown>) => {
    setSaid(null);
    press();
    try {
      await what();
      await look();
    } catch (error) {
      const before = reads();
      await look();
      say(error, before);
    } finally {
      pressed(cached());
    }
  };
  const go = async () => {
    setBusy(true);
    setSaid(null);
    press();
    try {
      const now = await releaseApi.go(releaseKey);
      keep(now);
      if (now.already) setSaid({ tone: 'plain', text: `${now.already} pressed Go just now.`, second: true });
    } catch (error) {
      const before = reads();
      await look();
      say(error, before, true);
    } finally {
      pressed(cached());
      setBusy(false);
    }
  };
  /** The window that asked says why it did not count, over the list as it is now. */
  const acceptFiles = async (heldMark?: string) => {
    setSaid(null);
    press();
    try {
      await releaseApi.filesFine(releaseKey, heldMark);
      setSaid({ tone: 'plain', text: 'Accepted. Press Go to send it.', atGo: true });
      await look();
      return null;
    } catch (error) {
      await look();
      const why = refusal(error) ?? 'The board could not take that. Try again.';
      // with nothing left to accept there is no window to say it in
      if (!cached()?.held) setSaid({ tone: 'warn', text: why });
      return why;
    } finally {
      pressed(cached());
    }
  };
  const notYet = async (text: string, requestKey: string) => {
    press();
    try {
      const { ticket } = await releaseApi.notYet(releaseKey, text, requestKey);
      await look();
      return ticket;
    } finally {
      pressed(cached());
    }
  };
  // before the last pass an opened picture counts only as "shown to you": it is noted without a word
  const shown = (url: string) =>
    void releaseApi
      .seen(releaseKey, [url])
      .then(look)
      .catch(() => undefined);
  // a sent or closed release has no Go to say it at
  const inBar = !!said?.atGo && !isSent(data) && data.state !== 'closed';
  const list = (
    <>
      <Told data={data} said={inBar ? null : said} changed={changed && !said} />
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
            onFix={() => void send(() => releaseApi.fixLine(releaseKey, line.key))}
            onRetry={() => void send(() => releaseApi.lastPass(releaseKey))}
          />
        ))}
      </ul>
      {!off && data.bugs.length > 0 && (
        <Bugs bugs={data.bugs} onAnswer={(choice) => void send(() => releaseApi.bugs(releaseKey, choice))} />
      )}
    </>
  );
  const pictures = (
    <GoPictures
      data={data}
      off={off}
      onShown={shown}
      onSeen={(urls) => void send(() => releaseApi.seen(releaseKey, urls))}
    />
  );
  let bar: ReactNode = null;
  if (isSent(data)) bar = <Sent data={data} second={!!said?.second} />;
  else if (data.state !== 'closed')
    bar = (
      <GoArea
        data={data}
        offline={offline}
        busy={busy}
        onGo={() => void go()}
        onNotYet={notYet}
        holdNotYet={holdNotYet}
        onOpenTicket={onOpenTicket}
        said={inBar ? said : null}
        onAcceptFiles={acceptFiles}
      />
    );
  if (children) return children({ list, pictures, bar });

  return (
    <section className="go" id="before-go" aria-labelledby="before-go-head">
      {list}
      {pictures}
      {bar}
    </section>
  );
}
