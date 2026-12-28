import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useTicketRuns } from '../../../api/ai';
import { checkApi, checkKeys, isUnfinished, useCheckFolder, useChecks } from '../../../api/aiChecks';
import { chosenActor } from '../../../api/actorHeader';
import { useOnline } from '../../../hooks/useOnline';
import type { Check, CheckFolder } from '../../../types/aiChecks';
import { openSettingsAt } from '../../aiteam/settingsLink';
import { LineIcon, type LineIconName } from '../../ui/LineIcon';
import { isLive } from '../activity/runFormat';
import { useNow } from '../aiUi';
import {
  CHECK_NAME,
  COMPUTER_BUSY,
  EDITS_ARE_PUT_BACK,
  FOLDER_GONE,
  HANDOVER_WAITS,
  NO_COMMANDS,
  NO_FOLDER,
  NO_RIGHT,
  NO_WORKTREE,
  RUN_AT_WORK,
  CHECK_KINDS,
  headingCommit,
  hourWords,
  isOld,
  isWorking,
  offReason,
  rowViews,
  startedByLine,
  uncommittedWords,
  type OutputView,
  type RowView,
} from './checksLogic';
import { Fold, Leaving, useChanged } from './checksMotion';
import './checks.css';

type Tone = 'plain' | 'warn' | 'bad';

const openCommands = () => openSettingsAt({ page: 'ai', setting: 'ai-repos' });
const focusNow = (el: HTMLButtonElement | null) => el?.focus();
/** The server's answer to a request it refused because of how things are, which the next look shows. */
const isRefusal = (error: unknown) =>
  [403, 409].includes((error as { response?: { status?: number } }).response?.status ?? 0);

function TextLink({
  children,
  onClick,
  focus = false,
  label,
  open,
}: Readonly<{ children: ReactNode; onClick: () => void; focus?: boolean; label?: string; open?: boolean }>) {
  return (
    <button
      type="button"
      className="ck-link"
      ref={focus ? focusNow : undefined}
      aria-label={label}
      aria-expanded={open}
      onClick={onClick}
    >
      {children}
    </button>
  );
}

/** One line that says what happened. A failure is an alert; everything else is read out quietly. */
function Note({
  tone,
  icon,
  text,
  action,
}: Readonly<{ tone: Tone; icon: LineIconName; text: string; action?: ReactNode }>) {
  const body = (
    <>
      <LineIcon name={icon} size={13} />
      <span className="ck-grow">{text}</span>
      {action}
    </>
  );
  const className = `ck-note ck-note-${tone}`;
  if (tone === 'bad')
    return (
      <div className={className} role="alert">
        {body}
      </div>
    );
  return <output className={className}>{body}</output>;
}

/** The end of what a command printed, scrolled to its end. */
function Output({ output }: Readonly<{ output: OutputView }>) {
  return (
    // a long output scrolls: the keyboard has to reach it. It is laid out from its end, so it opens there also when
    // it is drawn before it is on the screen
    <pre
      className="ck-output"
      ref={(el) => {
        if (el) el.tabIndex = 0;
      }}
      aria-label="End of the output"
    >
      <div>
        {output.cut && <small>last 200 lines</small>}
        {output.lines.map((line) => (
          <span key={line.at}>
            {line.red ? <em>{line.text}</em> : line.text}
            {'\n'}
          </span>
        ))}
      </div>
    </pre>
  );
}

/** A result comes to rest; waiting and running only appear. */
function chipMove(mark: string): string {
  return mark === 'queued' || mark === 'running' ? ' ck-chip-in' : ' ck-chip-in ck-chip-settle';
}

function Row({
  row,
  open,
  onToggle,
  commandsLink,
  fresh,
}: Readonly<{ row: RowView; open: boolean; onToggle: () => void; commandsLink: boolean; fresh: boolean }>) {
  const { chip, output } = row;
  const toggle = output && (open ? 'Hide output' : 'Show output');
  const moved = useChanged(row.mark);
  // a row also appears anew when a stop has ended it
  const stopped = moved && row.mark === 'cancelled';
  const move = stopped ? 'ck-row-stopped' : fresh && 'ck-row-new';
  const classes = ['ck-row', row.bad && 'ck-row-bad', move].filter(Boolean).join(' ');
  return (
    <div className={classes} data-testid={`check-${row.kind}`}>
      <b>{CHECK_NAME[row.kind]}</b>
      <span className="ck-mono ck-muted ck-command">{row.command}</span>
      <span className="ck-side">
        {row.time && <span className="ck-muted">{row.time}</span>}
        <span key={row.mark} className={`ck-chip ck-chip-${chip.tone}${moved ? chipMove(row.mark) : ''}`}>
          {chip.icon && <LineIcon name={chip.icon} size={11} />}
          {chip.busy && <span className="ck-spin" />}
          <span>{chip.text}</span>
        </span>
      </span>
      <Fold show={!!(row.say || commandsLink || toggle)}>
        <div className="ck-more">
          {row.say && <span>{row.say}</span>}
          {commandsLink && (
            <span>
              <TextLink onClick={openCommands}>Open the commands</TextLink>
            </span>
          )}
          {toggle && (
            <span>
              <TextLink onClick={onToggle} open={open} label={`${toggle} of ${CHECK_NAME[row.kind]}`}>
                {toggle}
              </TextLink>
            </span>
          )}
          <Fold show={!!output && open}>{output && <Output output={output} />}</Fold>
        </div>
      </Fold>
    </div>
  );
}

const SKELETON = [80, 60, 40].map((width) => <div key={width} className="ck-skel" style={{ width: `${width}%` }} />);

function Skeleton({ again }: Readonly<{ again: boolean }>) {
  return (
    <div className={again ? 'ck-stack ck-again' : 'ck-stack'} aria-busy="true" data-testid="checks-loading">
      <span className="ck-sr">Loading</span>
      {SKELETON}
    </div>
  );
}

const Frame = ({ head, children }: Readonly<{ head?: ReactNode; children: ReactNode }>) => (
  <section className="ck" aria-label="Checks" data-testid="ticket-checks">
    <div className="ck-head">
      <h2>Checks</h2>
      {head}
    </div>
    {children}
  </section>
);

/** Starting and stopping, and what of it did not reach the board. */
function useCheckActions(ticketId: string, rows: Check[]) {
  const qc = useQueryClient();
  const refresh = useCallback(() => qc.invalidateQueries({ queryKey: checkKeys.ticket(ticketId) }), [qc, ticketId]);
  const start = useMutation({
    mutationFn: () => checkApi.start(ticketId),
    onSuccess: (data) => {
      qc.setQueryData(checkKeys.rows(ticketId), data.checks);
      void refresh();
    },
    // a refusal is not a fault: the folder, read again, says what stands in the way
    onError: () => void refresh(),
  });
  const stop = useMutation({
    mutationFn: async () => {
      // the waiting ones first, or the next one starts as soon as the running one has stopped
      const waiting = rows.filter((r) => r.state === 'queued');
      for (const row of [...waiting, ...rows.filter((r) => r.state === 'running')]) {
        try {
          await checkApi.cancel(row.id);
        } catch (error) {
          // it ended by itself meanwhile
          if (!isRefusal(error)) throw error;
        }
      }
    },
    onSettled: () => void refresh(),
  });
  const running = rows.some(isUnfinished);
  const { reset: resetStop } = stop;
  useEffect(() => {
    if (!running) resetStop();
  }, [running, resetStop]);
  return {
    start,
    stop,
    refresh,
    startFailed: start.isError && !isRefusal(start.error),
    stopFailed: running && stop.isError,
    stopping: running && (stop.isPending || stop.isSuccess),
  };
}

/** A run of the ticket that starts or ends may leave changes behind: the folder is read again. */
function useFolderAfterRuns(ticketId: string): boolean {
  const qc = useQueryClient();
  const runs = useTicketRuns(ticketId).data;
  const live = Array.isArray(runs)
    ? runs
        .filter((r) => isLive(r.state))
        .map((r) => r.id)
        .join()
    : '';
  useEffect(() => {
    void qc.invalidateQueries({ queryKey: checkKeys.folder(ticketId) });
  }, [live, qc, ticketId]);
  return !!live;
}

interface NotesProps {
  folder: CheckFolder;
  rows: Check[];
  offline: boolean;
  offlineSince: number;
  runLive: boolean;
  actions: ReturnType<typeof useCheckActions>;
}

/** What stands in the way of the checks, under the heading. */
function blockingNote({ folder, rows, offline, offlineSince }: NotesProps): ReactNode {
  if (offline) {
    const text = `Not connected. This is what the board last said, at ${hourWords(offlineSince)}.`;
    return <Note tone="warn" icon="warning" text={text} />;
  }
  if (!folder.canRun) return <Note tone="plain" icon="lock" text={NO_RIGHT} />;
  if (rows.some(isUnfinished)) return null;
  if (folder.folder === 'off') {
    const link = <TextLink onClick={openCommands}>Open the setting</TextLink>;
    return <Note tone="plain" icon="clock" text={NO_FOLDER} action={link} />;
  }
  if (folder.folder === 'none') return <Note tone="plain" icon="clock" text={NO_WORKTREE} />;
  if (folder.folder === 'gone') return <Note tone="plain" icon="clock" text={FOLDER_GONE} />;
  if (CHECK_KINDS.every((kind) => !folder.commands[kind])) {
    const link = <TextLink onClick={openCommands}>Open the commands</TextLink>;
    return <Note tone="plain" icon="clock" text={NO_COMMANDS} action={link} />;
  }
  return null;
}

function Notes(props: Readonly<NotesProps>) {
  const { folder, rows, runLive, offline, actions } = props;
  const running = rows.some(isUnfinished);
  const waits = running && (rows.every((r) => !r.commit) ? 'run' : folder.waits);
  const dirty = !running && !runLive && folder.folder === 'ready' && folder.uncommitted > 0;
  const blocked = !running && !runLive && folder.folder === 'ready' ? folder.blocked : null;
  // what stands in the way comes first: the commit seen may be another branch's
  const older = !running && !blocked && folder.folder === 'ready' && isOld(rows, folder);
  const blocking = blockingNote(props);
  const retry = (again: () => void) => (
    <TextLink focus onClick={again}>
      Try again
    </TextLink>
  );
  return (
    <>
      <Fold show={actions.startFailed}>
        <Note
          tone="bad"
          icon="warning"
          text="Couldn't start. Nothing ran."
          action={retry(() => actions.start.mutate())}
        />
      </Fold>
      <Fold show={actions.stopFailed}>
        <Note
          tone="bad"
          icon="warning"
          text="Couldn't stop. The checks go on."
          action={retry(() => actions.stop.mutate())}
        />
      </Fold>
      <Fold show={!!blocking}>{blocking}</Fold>
      {/* what a person writes there meanwhile cannot be told from what a command writes */}
      <Fold show={!offline && isWorking(rows)}>
        <Note tone="plain" icon="warning" text={EDITS_ARE_PUT_BACK} />
      </Fold>
      <Fold show={!offline && running && folder.handoverWaits}>
        <Note tone="plain" icon="clock" text={HANDOVER_WAITS} />
      </Fold>
      <Fold show={!offline && waits === 'run'}>
        <Note tone="plain" icon="clock" text={RUN_AT_WORK} />
      </Fold>
      <Fold show={!offline && waits === 'computer'}>
        <Note tone="plain" icon="clock" text={COMPUTER_BUSY} />
      </Fold>
      <Fold show={!offline && !!blocked}>
        <Note tone="warn" icon="warning" text={blocked ?? ''} />
      </Fold>
      <Fold show={!offline && dirty}>
        <Note tone="warn" icon="warning" text={uncommittedWords(folder.uncommitted)} />
      </Fold>
      <Fold show={older}>
        <Note tone="warn" icon="warning" text={`For an older version. The branch is now at ${folder.head}.`} />
      </Fold>
    </>
  );
}

/** "Run the checks" and "Stop" are one button, so the keyboard stays on it when one becomes the other. */
function ActionButton({
  running,
  why,
  actions,
}: Readonly<{ running: boolean; why: string | null; actions: ReturnType<typeof useCheckActions> }>) {
  const { start, stop, stopping } = actions;
  const off = stopping ? 'It is being stopped' : why;
  const starting = start.isPending;
  const press = () => {
    if (off || starting) return;
    if (running) stop.mutate();
    else start.mutate();
  };
  let icon = <LineIcon name="play" size={13} style={{ fill: 'currentColor' }} />;
  let face = 'run';
  if (starting) [icon, face] = [<span key="spin" className="ck-spin" />, 'starting'];
  if (running) [icon, face] = [<LineIcon key="stop" name="stop" size={13} />, stopping ? 'stopping' : 'running'];
  const changed = useChanged(face);
  return (
    <button
      type="button"
      className={running ? 'ck-btn' : 'ck-btn ck-btn-primary'}
      aria-disabled={off ? true : undefined}
      aria-busy={starting || undefined}
      title={off ?? undefined}
      onClick={press}
    >
      <span key={face} className={changed ? `ck-face ck-face-in ck-face-${face}` : 'ck-face'}>
        {icon}
        <span>{running ? 'Stop' : 'Run the checks'}</span>
      </span>
    </button>
  );
}

/** The three rows. They appear after a skeleton, and so does one that was not there when the section opened. */
function Rows({ views, linked, loaded }: Readonly<{ views: RowView[]; linked: number; loaded: boolean }>) {
  const [toggled, setToggled] = useState<Record<string, boolean>>({});
  const [opening] = useState(() => views.map((v) => v.key));
  return (
    <div className="ck-stack">
      {views.map((row, i) => {
        const open = toggled[row.key] ?? row.output?.openByItself ?? false;
        return (
          <Row
            key={row.key}
            row={row}
            open={open}
            onToggle={() => setToggled((t) => ({ ...t, [row.key]: !open }))}
            commandsLink={i === linked}
            fresh={loaded || !opening.includes(row.key)}
          />
        );
      })}
    </div>
  );
}

/**
 * The checks the board runs on the commit of the ticket's folder (design/detail/checks.md): three rows, one button and
 * the lines that say why something is not as a person expects. Nothing for a project without an AI team or a
 * repository.
 */
export function TicketChecks({ ticketId }: Readonly<{ ticketId: string }>) {
  const checks = useChecks(ticketId);
  const folderQuery = useCheckFolder(ticketId);
  const online = useOnline();
  const rows = Array.isArray(checks.data) ? checks.data : [];
  const actions = useCheckActions(ticketId, rows);
  const runLive = useFolderAfterRuns(ticketId);
  // whether a person asked again after the checks could not be loaded, and whether there was a skeleton to leave
  const [retrying, setRetrying] = useState(false);
  const [waited, setWaited] = useState(false);
  if (!waited && (checks.isPending || folderQuery.isPending)) setWaited(true);

  const folder = folderQuery.data;
  const loaded = !!checks.data && !!folder?.commands;
  const lost = checks.isError || folderQuery.isError;
  const offline = loaded && (!online || lost);
  const lastAnswer = Math.max(checks.dataUpdatedAt, folderQuery.dataUpdatedAt);
  const ticking = rows.some((r) => r.state === 'running') && !offline;
  const now = useNow(1000, ticking);

  if (!loaded && lost && !retrying) {
    const retry = async () => {
      setRetrying(true);
      await Promise.all([checks.refetch(), folderQuery.refetch()]);
      setRetrying(false);
    };
    const link = (
      <TextLink focus onClick={() => void retry()}>
        Try again
      </TextLink>
    );
    return (
      <Frame>
        <Note tone="bad" icon="warning" text="Couldn't load the checks." action={link} />
      </Frame>
    );
  }
  if (!loaded && (retrying || checks.isPending || folderQuery.isPending))
    return (
      <Frame>
        <Skeleton again={retrying} />
        {retrying && (
          <Leaving>
            <Note tone="bad" icon="warning" text="Couldn't load the checks." />
          </Leaving>
        )}
      </Frame>
    );
  if (!loaded || !folder.available) return null;

  const me = chosenActor() ?? 'user';
  const running = rows.some(isUnfinished);
  const commit = headingCommit(rows, folder);
  const by = startedByLine(rows, me);
  const views = rowViews({
    rows,
    folder,
    me,
    now: offline ? lastAnswer : Math.max(now, lastAnswer),
    stopping: actions.stopping,
    offline,
  });
  const noCommands = CHECK_KINDS.every((kind) => !folder.commands[kind]);
  // the commands are linked once: in the line under the heading, or else in the first row that needs it
  const linked = folder.canRun && !noCommands ? views.findIndex((v) => v.needsCommands) : -1;

  return (
    <Frame
      head={
        <>
          {commit && (
            <span className="ck-muted">
              On <span className="ck-mono">{commit}</span>
            </span>
          )}
          {by && <span className="ck-muted ck-by">{by}</span>}
          <span className="ck-grow" />
          <ActionButton running={running} why={offReason(folder, rows, offline)} actions={actions} />
        </>
      }
    >
      <Notes
        folder={folder}
        rows={rows}
        offline={offline}
        offlineSince={lastAnswer}
        runLive={runLive}
        actions={actions}
      />
      <Rows views={views} linked={linked} loaded={waited} />
      {waited && (
        <Leaving>
          <div className="ck-stack">{SKELETON}</div>
        </Leaving>
      )}
    </Frame>
  );
}
