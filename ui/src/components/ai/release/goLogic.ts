/** The words around Go (design/detail/go.md): what it does, why it is off, and what did not work. */
import type { BeforeGo, GoFailure } from '../../../types/aiReleases';

export const GO_RIGHT = 'You can read this project, not change it.';
export const NOT_CONNECTED = 'Not connected';
const NOT_CONNECTED_LINE = 'Not connected. Try again when the board answers.';
export const NOT_TICKED = 'The list is not ticked yet';
const BRANCH_ONLY = 'This project hands over a branch only. Choose a pull request or a local merge to use Go.';

/** A pull request of an earlier Go that is still open: Go only pushes to it. */
const openPr = (data: BeforeGo) => (data.state === 'ready' && !data.closedPr ? data.pr : null);

function does(data: BeforeGo): string {
  const { branch, baseBranch: base } = data;
  if (data.handover === 'local')
    return `It merges ${branch} into ${base} on this computer, once. Until then ${base} does not change.`;
  return `It pushes ${branch} and opens a pull request to ${base}. Until that is merged, ${base} does not change.`;
}

/** Whether Go can be pressed (`why` is null), and the line under it. */
export function goWords(data: BeforeGo, offline: boolean): { why: string | null; line: string } {
  if (offline) return { why: NOT_CONNECTED, line: NOT_CONNECTED_LINE };
  if (!data.canChange) return { why: GO_RIGHT, line: GO_RIGHT };
  if (data.handover === 'branch') return { why: BRANCH_ONLY, line: BRANCH_ONLY };
  if (!data.ok) return { why: NOT_TICKED, line: `Go opens when the list above is ticked. ${does(data)}` };
  const pr = openPr(data);
  if (pr && data.handover === 'pr') {
    const line = `It pushes ${data.branch} to pull request #${pr.number}. ${data.baseBranch} changes only when that is merged.`;
    return { why: null, line };
  }
  return { why: null, line: does(data) };
}

/** What the window before Go says. */
export function confirmWords(data: BeforeGo): string {
  const { branch, baseBranch: base } = data;
  if (data.handover === 'local') return `${branch} is merged into ${base} on this computer. Nothing is pushed.`;
  const pr = openPr(data);
  if (pr) return `Pull request #${pr.number} is still open. ${branch} is pushed to it, and nothing else is opened.`;
  return `${branch} is pushed, and a pull request to ${base} is opened. ${base} changes only when that pull request is merged.`;
}

/** The line under Go while it is on its way. */
export const sendingWords = (data: BeforeGo) =>
  data.handover === 'local' ? `Merging ${data.branch} into ${data.baseBranch}` : `Pushing ${data.branch}`;

/** What did not work at the last Go. */
export function failureWords(failed: GoFailure, data: BeforeGo): string {
  switch (failed.kind) {
    case 'push_failed':
      return "Couldn't push. The release is still ready.";
    case 'pr_failed':
      return `${data.branch} is pushed, but the pull request could not be opened.`;
    case 'dirty':
      return `Couldn't merge: ${data.baseBranch} has changes that are not committed. Nothing was changed.`;
    default:
      return "Couldn't merge. Nothing was changed.";
  }
}

/** By how the board's words begin: what to do about a pull request that `gh` could not open. */
const GH_NEXT: [string, string][] = [
  [
    'origin is not on GitHub',
    'In Settings › AI › Repositories, set “Hand over finished code by” to “Merge on this machine”, then press Go again.',
  ],
  ['gh is not signed in', 'Run “gh auth login” in a terminal on this computer, then press Go again.'],
  [
    "gh, GitHub's command line tool, is not installed",
    'Install gh from cli.github.com, run “gh auth login”, then press Go again.',
  ],
];

/** What to do about a Go that did not work. */
export function failureNext(failed: GoFailure): string {
  if (failed.kind === 'pr_failed') {
    const known = GH_NEXT.find(([begins]) => failed.detail.startsWith(begins));
    if (known) return known[1];
  }
  switch (failed.kind) {
    case 'push_failed':
      return 'Check that this computer can push there, then press Go again.';
    case 'pr_failed':
      return 'Open the pull request yourself where the repository is hosted, or put this right and press Go again.';
    case 'dirty':
      return 'Commit or put away those changes, then press Go again.';
    default:
      return 'Put this right, then press Go again.';
  }
}

/** "Before it goes out, 4 of 6". */
export const countLine = (data: BeforeGo) => `Before it goes out, ${data.lines.filter((l) => l.ok).length} of 6`;

/** What the six lines are about, in the order the board gives them. */
export const LINE_WORDS: Record<BeforeGo['lines'][number]['key'], string> = {
  checks: 'Tests, lint and build pass on the release branch',
  tickets: 'Every ticket is in, or moved out by you',
  last_pass: 'One pass over the whole app, by QA and a User tester',
  notes: 'Release notes are written',
  findings: 'No open “must fix” from a Reviewer',
  pictures: 'You have seen the pictures',
};

export const STATE_WORDS = { done: 'done', failed: 'failed', work: 'at work', open: 'open' } as const;
