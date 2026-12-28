/**
 * What the Checks section of a ticket says (design/detail/checks.md): from the rows of the newest check and from the
 * folder of the ticket to the words, chips and lines of the screen. No React here.
 */
import { isUnfinished } from '../../../api/aiChecks';
import type { Check, CheckFolder, CheckKind, CheckReason } from '../../../types/aiChecks';

export const CHECK_KINDS: readonly CheckKind[] = ['test', 'lint', 'build'];
export const CHECK_NAME: Record<CheckKind, string> = { test: 'Tests', lint: 'Lint', build: 'Build' };

export const NO_RIGHT = 'You can read this project, not run its commands.';
export const EDITS_ARE_PUT_BACK = 'Do not edit this folder while the checks run: what changes in it is put back.';
export const RUN_AT_WORK = 'The team is at work in this folder. The checks start when its run has ended.';
export const HANDOVER_WAITS = 'The hand-over of this ticket waits until the checks have ended.';
export const WORDS_WAIT =
  'Words sent to this run wait until the checks in this folder have ended. There is no need to send them again.';
export const COMPUTER_BUSY = 'Two other checks run on this computer. This one waits its turn.';
export const NO_WORKTREE = 'There is no work on this ticket yet. Its folder comes with the first run.';
export const FOLDER_GONE = 'The folder of this ticket is gone, so nothing can be checked again.';
export const NO_FOLDER = 'Turn on a folder per ticket first';
export const NO_COMMANDS = 'Set the commands first. The board runs the ones of the project: tests, lint and build.';

const STATE_WORD = {
  passed: 'Passed',
  failed: 'Failed',
  could_not_run: 'Could not run',
  skipped: 'Skipped',
  cancelled: 'Cancelled',
} as const;

export type ChipTone = 'grey' | 'ok' | 'bad' | 'work';
export type ChipIcon = 'check' | 'close' | 'warning' | 'minus' | 'stop' | 'clock';

export interface ChipView {
  text: string;
  tone: ChipTone;
  icon?: ChipIcon;
  busy?: boolean;
}

export interface OutputView {
  /** `at` is the place of a line in the output, which never changes. */
  lines: { at: number; text: string; red: boolean }[];
  /** Only the end of the output was kept. */
  cut: boolean;
  /** Shown without a click: a command that ended with another number than 0, or ran out of time. */
  openByItself: boolean;
}

export interface RowView {
  kind: CheckKind;
  /** What a person's choice to open or close the output is kept under. */
  key: string;
  command: string;
  chip: ChipView;
  time: string | null;
  say: string | null;
  /** Whether this row is one that sends a person to the commands. */
  needsCommands: boolean;
  output: OutputView | null;
  bad: boolean;
  /** What the chip says in the large: it moves when this changes, not when its clock or its colour does. */
  mark: string;
}

export interface ChecksState {
  rows: Check[];
  folder: CheckFolder;
  /** The person acting now, as `askedBy` and `reason.by` name them. */
  me: string;
  now: number;
  /** A row that was told to stop and has not ended yet says so. */
  stopping: boolean;
  /** The connection is lost: nothing turns and the clock stands at the last answer. */
  offline: boolean;
}

const pad = (n: number) => String(n).padStart(2, '0');

/** "under 1 s", "18 s", "2 min 10 s", "1 h 4 min". */
export function durationWords(ms: number): string {
  const total = Math.floor(ms / 1000);
  if (total < 1) return 'under 1 s';
  if (total < 60) return `${total} s`;
  if (total < 3600) {
    const rest = total % 60;
    const minutes = `${Math.floor(total / 60)} min`;
    return rest ? `${minutes} ${rest} s` : minutes;
  }
  const minutes = Math.floor((total % 3600) / 60);
  const hours = `${Math.floor(total / 3600)} h`;
  return minutes ? `${hours} ${minutes} min` : hours;
}

/** The clock of a running row: "0:42", "1:00:05". */
export function clockWords(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  const hours = Math.floor(total / 3600);
  const seconds = pad(total % 60);
  if (!hours) return `${Math.floor(total / 60)}:${seconds}`;
  return `${hours}:${pad(Math.floor((total % 3600) / 60))}:${seconds}`;
}

const RED = /^\s*(✗|✖|×|fail|error)/i;
/**
 * How the lines begin that the board puts after the output and that the row says itself, each with whether this row's
 * reason has one: a command may print the same words.
 */
const NOTES: [string, (reason: CheckReason) => boolean][] = [
  ['The command changed files: ', (reason) => !!reason.files?.length],
  ['Stopped after ', (reason) => reason.minutes !== undefined],
  ['The team started work in this folder', (reason) => reason.code === 'team_started'],
  ['The branch got a new commit', (reason) => reason.code === 'new_commit'],
  ['The folder left its branch', (reason) => reason.code === 'switched_branch'],
  ['A ', (reason) => reason.code === 'unfinished'],
];

/** The output without those lines: cut where the last of each begins. */
function outputText(row: Check): string {
  const { reason } = row;
  if (!reason) return row.tail;
  const lines = row.tail.split('\n');
  const starts = NOTES.filter(([, has]) => has(reason))
    .map(([note]) => lines.map((line) => line.startsWith(note)).lastIndexOf(true))
    .filter((at) => at >= 0);
  return lines.slice(0, Math.min(lines.length, ...starts)).join('\n');
}

function outputOf(row: Check): OutputView | null {
  if (!['passed', 'failed', 'cancelled'].includes(row.state)) return null;
  const text = outputText(row);
  if (!text.trim()) return null;
  const openByItself =
    row.state === 'failed' &&
    (row.reason?.code === 'timeout' || (!row.reason?.files && row.exitCode !== null && row.exitCode !== 0));
  return {
    lines: text.split('\n').map((line, at) => ({ at, text: line, red: RED.test(line) })),
    cut: row.cut,
    openByItself,
  };
}

const closed = (output: OutputView | null): OutputView | null => output && { ...output, openByItself: false };

/** At most five names, then how many more. */
export function namesWords(files: string[], count = files.length): string {
  const shown = files.slice(0, 5).join(', ');
  return count > 5 ? `${shown} and ${count - 5} more` : shown;
}

function changedWords(files: string[], { restored, count, kept }: CheckReason): string {
  const back = files.length === 1 ? 'It was put back.' : 'They were put back.';
  const fate = restored === false ? 'Not all of them could be put back.' : back;
  // where to find them again: what a person wrote meanwhile is among them
  const copy = kept ? ` A copy is kept in ${kept}.` : '';
  return `The command changed files: ${namesWords(files, count)}. ${fate}${copy}`;
}

/** What a person or a command did to the folder while the row ran: the board has left it all as it is. */
function leftAloneWords({ code, branch, now, what }: CheckReason): string | null {
  const alone = 'Nothing was put back.';
  if (code === 'switched_branch')
    return `The folder left its branch ${branch} while this ran and is now on ${now}. ${alone}`;
  if (code === 'unfinished') return `A ${what} was opened in this folder while this ran. ${alone}`;
  if (code === 'team_started') return `The team started work in this folder while this ran. ${alone}`;
  return null;
}

function newCommitWords({ newHead }: CheckReason): string {
  const named = newHead ? `: ${newHead}` : '';
  return `The branch got a new commit while this ran${named}. Nothing was put back.`;
}

function lastLine(text: string): string | null {
  return text.trim().split('\n').pop() || null;
}

/** The sentence of a failed row, when its exit code does not say it all. */
function failedWords(row: Check): string | null {
  const reason = row.reason ?? {};
  const { code, files, minutes } = reason;
  const changed = files?.length ? changedWords(files, reason) : null;
  if (code === 'timeout') {
    const unit = minutes === 1 ? 'minute' : 'minutes';
    const limit = `Stopped after ${minutes} ${unit}. The limit is a setting of the project.`;
    return changed ? `${limit} ${changed}` : limit;
  }
  return changed;
}

/** Only the row that ran says why it was cancelled; when none of the cancelled ones had started, their first does. */
function cancelledWords(row: Check, me: string, speaks: boolean): string | null {
  const reason = row.reason ?? {};
  const { code, by, files, text } = reason;
  if (files?.length) return changedWords(files, reason);
  const alone = leftAloneWords(reason);
  if (alone) return alone;
  if (!speaks) return null;
  if (code === 'stopped') return `Stopped by ${by === me ? 'you' : personWords(by ?? '')}`;
  if (code === 'closed')
    return row.startedAt ? 'The board was closed while this ran.' : 'Not run: the board was closed.';
  if (code === 'new_commit') return newCommitWords(reason);
  if (code === 'moved') return 'Not run: the branch has a new commit.';
  if (code === 'uncommitted') return 'Not run: the folder has changes that are not in a commit.';
  if (code === 'blocked') return `Not run. ${text}`;
  return lastLine(row.tail);
}

/** How a name the server notes reads: the board's own user has none. */
export function personWords(name: string): string {
  if (name === 'user') return 'the owner';
  return name === 'agent' ? 'the board' : name;
}

function sayOf(row: Check, me: string, speaks: boolean): string | null {
  if (row.state === 'failed') return failedWords(row);
  if (row.state === 'could_not_run') return lastLine(row.tail);
  if (row.state === 'cancelled') return cancelledWords(row, me, speaks);
  if (row.state === 'skipped' && row.reason?.code === 'switched_off') return 'Known to fail already, so it is off.';
  return null;
}

function timeOf(row: Check): string | null {
  if (isUnfinished(row) || !row.startedAt || !row.endedAt) return null;
  // nothing ran to its end: there is no time to tell
  if (row.state === 'skipped' || row.state === 'could_not_run' || row.reason?.code === 'closed') return null;
  const took = durationWords(Date.parse(row.endedAt) - Date.parse(row.startedAt));
  const code = row.state === 'failed' && row.exitCode ? `, exit code ${row.exitCode}` : '';
  return `${took}${code}`;
}

const DONE_CHIP: Record<keyof typeof STATE_WORD, Omit<ChipView, 'text'>> = {
  passed: { tone: 'ok', icon: 'check' },
  failed: { tone: 'bad', icon: 'close' },
  could_not_run: { tone: 'bad', icon: 'warning' },
  skipped: { tone: 'grey', icon: 'minus' },
  cancelled: { tone: 'grey', icon: 'stop' },
};

function chipOf(row: Check, state: ChecksState, old: boolean): ChipView {
  if (row.state === 'queued') return { text: 'Queued', tone: 'grey' };
  if (row.state === 'running') {
    if (state.stopping) return { text: 'Stopping', tone: 'work', busy: true };
    const since = state.now - Date.parse(row.startedAt ?? '');
    const text = `Running, ${clockWords(Number.isNaN(since) ? 0 : since)}`;
    return { text, tone: 'work', busy: !state.offline };
  }
  const word = STATE_WORD[row.state];
  if (old) return { text: `${word} on ${row.commit}`, tone: 'grey', icon: 'clock' };
  return { text: word, ...DONE_CHIP[row.state] };
}

/** The folder is not at the commit of the results any more, or is not there at all. */
export function isOld(rows: Check[], folder: CheckFolder): boolean {
  const commit = rows.find((r) => r.commit)?.commit;
  if (!commit || rows.some(isUnfinished)) return false;
  return folder.folder !== 'ready' || (!!folder.head && folder.head !== commit);
}

/** The row of a kind before the first check: what the next one would do with it. */
function neverRun(kind: CheckKind, folder: CheckFolder): RowView {
  const command = folder.commands[kind];
  const off = !!command && folder.off.includes(kind);
  const skipped = !command || off;
  return {
    kind,
    key: kind,
    mark: skipped ? 'skipped' : 'never',
    command: command || 'No command set',
    chip: skipped ? { text: 'Skipped', tone: 'grey', icon: 'minus' } : { text: 'Not run yet', tone: 'grey' },
    time: null,
    say: off ? 'Known to fail already, so it is off.' : null,
    needsCommands: !command,
    output: null,
    bad: false,
  };
}

/** The three rows of the section, from the newest check or from what the first one would do. */
export function rowViews(state: ChecksState): RowView[] {
  const { rows, folder, me } = state;
  if (!rows.length) return CHECK_KINDS.map((kind) => neverRun(kind, folder));
  const old = isOld(rows, folder);
  const cancelled = rows.filter((r) => r.state === 'cancelled');
  const speaker = cancelled.find((r) => r.startedAt) ?? cancelled[0];
  return rows.map((row) => ({
    kind: row.kind,
    key: row.id,
    mark: row.state,
    command: row.command || 'No command set',
    chip: chipOf(row, state, old && row.state !== 'queued' && row.state !== 'running'),
    time: timeOf(row),
    say: sayOf(row, me, row === speaker),
    needsCommands: !old && (row.state === 'could_not_run' || row.reason?.code === 'no_command'),
    // an older result is opened by a person, never by itself
    output: old ? closed(outputOf(row)) : outputOf(row),
    bad: !old && (row.state === 'failed' || row.state === 'could_not_run'),
  }));
}

/** The commit named beside the heading: only while it is the folder's commit. */
export function headingCommit(rows: Check[], folder: CheckFolder): string | null {
  const commit = rows.find((r) => r.commit)?.commit;
  return commit && !isOld(rows, folder) ? commit : null;
}

/** "Ha Nguyen started this, 14:33" while the checks run, only when it was not the person looking. */
export function startedByLine(rows: Check[], me: string): string | null {
  if (!rows.some(isUnfinished)) return null;
  const { askedBy, askedAt } = rows[0];
  if (!askedBy || askedBy === me) return null;
  const when = rows.find((r) => r.startedAt)?.startedAt ?? askedAt;
  const name = personWords(askedBy);
  return `${name.charAt(0).toUpperCase()}${name.slice(1)} started this, ${hourWords(Date.parse(when))}`;
}

/** "14:33", in the time of this computer. */
export function hourWords(ms: number): string {
  const at = new Date(ms);
  return Number.isNaN(at.getTime()) ? '' : `${pad(at.getHours())}:${pad(at.getMinutes())}`;
}

/** Why the button does nothing, or null when it works. `short` is for the button's title. */
export function offReason(folder: CheckFolder, rows: Check[], offline: boolean): string | null {
  const running = rows.some(isUnfinished);
  if (offline) return 'Not connected';
  if (!folder.canRun) return NO_RIGHT;
  if (running) return null;
  if (folder.folder === 'off') return NO_FOLDER;
  if (folder.folder === 'none') return 'There is no work on this ticket yet';
  if (folder.folder === 'gone') return 'The folder of this ticket is gone';
  if (CHECK_KINDS.every((kind) => !folder.commands[kind])) return 'Set the commands first';
  return null;
}

/** A command works in the folder, or the next one of the same check is about to. */
export function isWorking(rows: Check[]): boolean {
  return rows.some(isUnfinished) && rows.some((r) => r.startedAt);
}

/** The line about changes that are not in a commit, as the server words it too. */
export function uncommittedWords(count: number): string {
  const files = count === 1 ? '1 file' : `${count} files`;
  return `The folder has changes that are not in a commit: ${files}. Commit them first.`;
}
