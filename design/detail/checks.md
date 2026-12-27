# Checks the board runs (A5)

Built by #493 (A5). Board: `AutoFlow` ("Done, before it joins the release").

How to read this page: open `checks.html` in a browser, no server or network needed; `checks.html?state=<id>` shows one state. `README.md` says how the pages, the lists and the names fit together, and what wins when two texts differ. The tables below are read from the page itself, so the page and its table cannot differ.

## Decided here

| What | Decided | The other choice, and why not |
|---|---|---|
| Words of the states | Queued, Running, Passed, Failed, Could not run, Skipped, Cancelled; before the first run “Not run yet” | - |
| Where a fresh commit is named | Once, beside the heading: all three rows run on the same commit | In every row: the same seven letters three times |
| One button | “Run the checks” becomes “Stop” while they run | Both: one of them is always off |
| Skipped | Grey, with a minus and the reason; never a tick | - |
| Buttons that are off | Keep readable words and can be reached with Tab; the reason stands in the line under the heading and in the title | Pale with opacity .45 as the app does today: the words have 2.3:1 |
| Where it stands | In `AiActivity` of the ticket window, a section of its own after `PullStatus` and before the timeline, as wide as they are. Not there when the project has no repository or no AI | In the settings: a person looks at the ticket |
| An old result | Grey, with its commit: “Passed on 1a2b3c4”, the same for Failed, Could not run, Skipped and Cancelled; and one line “For an older version. The branch is now at 5d6e7f8.” | A paler green: it still reads as passed |
| A run of the team in the folder | The checks are queued and the line says “The team is at work in this folder. The checks start when its run has ended.” (#493: a check waits) | The button is off: then the person has to come back |
| Changes that are not in a commit | The line names how many files; the button stays on and the server refuses, because the page may be behind | The button is off: after a commit in the terminal it would stay off |
| The output | Open by itself only for an exit code that is not 0 and for the time limit; closed for all others, also when files were changed (the line has their names). At most 200 px high, scrolled to its end. What the person opened or closed is forgotten when the ticket is closed | Always closed: the reason for a red row is one click away |
| A red line in the output | A line that starts, after spaces, with ✗, ✖, ×, FAIL or error (any case) | Colours of the command: the server takes them out |
| A command that changed files | Failed, with at most five names, then “and 297 more”, and “They were put back.” (“It was put back.” for one) | A state of its own: #493 calls it failed |
| Exit code | Beside the time of a failed row, never when it is 0 | In the output only |
| Stop | Stops the command that runs and those that wait: one call to cancel for each row that is not finished. Everybody who may change tickets may stop, not only who started | Only the one that runs: the next would start |
| Who started | “Ha Nguyen started this, 14:33” while they run, only when it was not you; “The board” or the name of the AI when it was one of them | Also afterwards: the result is the same whoever asked |
| “Open the commands” | Opens Settings › AI › Repositories. Once in the panel, in the first row that needs it, and only for a person who may change it | In each row: three times the same link |

## Rules

- **Two lines at once:** first what stops the button or the person, then “For an older version”. The two of `checks.panel.older_uncommitted` are the most there can be.
- **The run left changes that are not in a commit** (`checks.panel.waits_run` → `checks.panel.uncommitted`): the three waiting rows are taken away as if nobody had asked. The panel shows what it had before, “Not run yet” or the older results, with the line above it. A page that is loaded again shows the same.
- **A new start** puts all three rows back to Queued. When the start fails, the rows of before are there again with the error above them.
- **A row that is cancelled** says why: “Stopped by you”, “Stopped by Ha Nguyen” or “The board was closed while this ran.” Only the row that ran says it.
- **The clock** of a running row counts on this computer from `started_at`; it says nothing to a screen reader.
- **Changes that are not in a commit** are looked for when the ticket opens, when a run of this ticket ends and at each click on “Run the checks”. The line goes as soon as one of these finds none.
- **A kind without a command**, or one that is off, says Skipped before the first run and while the others wait, not “Not run yet” or “Queued”.
- **The limit of 30 minutes** is named as text. A field for it in the settings is not part of this ticket.
- **“last 200 lines”** stands above the output only when the board cut it, by lines or by size.

## What the page needs from the server beyond the ticket

The ticket does not name these. They add to it and change nothing it says; whoever builds the ticket builds them with it.

- Why a check was cancelled and by whom: as the last line of `tail`, or as a field.
- `commit` is null in the answer 202 and in the rows while the checks wait for a run of the team; it is set when the run has ended.
- With the checks: the commit of the branch now, the number of files that are not in a commit, and whether they wait for the run or for another ticket's checks.
- `asked_by` as a name.

## Before and after

New: no part of the app shows a check today. `checks.html?before=1` shows what stands there now, a sentence of the AI. The row takes the look of the row of a command in the project settings (`RepoCommands`).

<!-- made by check.mjs --write: do not edit below -->

## Part: checks.panel

### States

| State | Enters by | Leaves by | Data | Keyboard |
|---|---|---|---|---|
| `never_run` | the AI panel of a ticket opens and no check ran yet | click on Run the checks → starting; the pointer is over the button → button_hover; Tab reaches the button → button_focus; another person starts the checks → started_by_other | GET …/checks = [] | Tab reaches Run the checks |
| `never_run_some` | the AI panel opens, no check ran yet, and a kind has no command or is switched off | click on Run the checks → starting | GET …/checks = []; ops.commands, ops.checks_off | Tab: Run the checks, Open the commands |
| `starting` | click on Run the checks | the board says yes (202) and names the commit → queued; the board says yes, and a run is at work in this folder → waits_run; 409: the folder has changes that are not committed → uncommitted; 409 of the same kind, over older results → older_uncommitted; another error, or no answer → start_failed | POST …/checks is on its way | the button keeps the focus and does nothing while it waits |
| `loading` | the panel opens on a slow connection | the results arrive → passed; there are none → never_run; no answer → load_failed | no answer yet | Tab goes through the controls in reading order |
| `load_failed` | the checks could not be read | click on Try again → loading | error | Try again has the focus |
| `button_hover` | the pointer is over Run the checks | the pointer leaves → never_run; the button goes down → button_pressed | none: only what the pointer or the keyboard does | Tab goes through the controls in reading order |
| `button_pressed` | the button is down | the button comes up → starting | none: only what the pointer or the keyboard does | Tab goes through the controls in reading order |
| `button_focus` | Tab reaches Run the checks | Enter or Space → starting; Tab goes on → never_run | none: only what the pointer or the keyboard does | Enter or Space starts |
| `start_failed` | the checks could not be started | click on Try again → starting | error detail | Try again has the focus |
| `queued` | the checks are asked for | the first command starts → running; two other checks run on this computer → waits_computer; click on Stop → cancelling | ticket_check.state = queued, commit | the focus moves from Run the checks to Stop |
| `waits_run` | the checks were asked for while a run is at work in the same folder | the run has ended → running; the run has ended and left changes that are not in a commit → uncommitted; click on Stop → cancelling | state = queued, an active run of the ticket; the commit is noted when the run has ended | Stop has the focus |
| `waits_computer` | two checks of other tickets run on this computer | one of the two ends and nobody waits before this one → running; click on Stop → cancelling | state = queued, two rows running elsewhere | Tab goes through the controls in reading order |
| `started_by_other` | another person started the checks | the first command starts → running; click on Stop: everybody who may write may stop them → cancelling | asked_by | Tab goes through the controls in reading order |
| `running` | the first command runs | the tests pass → running_second; the tests fail; lint starts all the same → failed_running; no command exists → could_not_run; the command runs longer than 30 minutes, the others pass → timed_out; click on Stop → cancelling; the board was closed; seen at the next start → cancelled_closed; the connection is lost → offline_running | state = running, started_at | Tab goes through the controls in reading order |
| `running_second` | the tests passed and lint runs | all three pass → passed; lint changed files → changed_files; click on Stop → cancelling | test = passed, lint = running | Tab goes through the controls in reading order |
| `failed_running` | one command has failed and the next one runs | the others have ended → failed; click on Stop → cancelling | test = failed, lint = running, build = queued | Tab goes through the controls in reading order |
| `cancelling` | click on Stop | the command and its children are gone → cancelled; the same, and the tests had passed before → cancelled_second; every command had ended by itself before → passed; no answer, or an error → stop_failed | POST /api/checks/{id}/cancel is on its way, one for each row that has not ended | Stop keeps the focus and says that it is being stopped |
| `stop_failed` | Stop did not reach the board | click on Try again → cancelling | error detail | Try again has the focus |
| `cancelled` | the check was stopped by a person before the first command ended | click on Run the checks → starting | state = cancelled, ended_at; tail holds who stopped it | Run the checks has the focus, because Stop is gone |
| `cancelled_second` | the check was stopped after a command had ended | click on Run the checks → starting | test = passed; lint, build = cancelled | Run the checks has the focus, because Stop is gone |
| `cancelled_closed` | the board was closed while the checks ran | click on Run the checks → starting | state = cancelled; tail holds the reason | Tab goes through the controls in reading order |
| `passed` | all three commands ended with 0 | click on Run the checks → starting; a new commit on the branch → older; click on Show output → output; the connection is lost → offline | state = passed, exit_code = 0, ended_at | Tab: Run the checks, then Show output of each row |
| `failed` | one command ended with another number than 0 | click on Run the checks → starting; a new commit on the branch → older; click on Hide output → closed | state = failed, exit_code = 1, tail | Tab reaches the output; the arrow keys scroll it |
| `could_not_run` | the command could not be started | click on Run the checks → starting | state = could_not_run, the message of the system | Tab goes through the controls in reading order |
| `changed_files` | a command ended and had changed files | click on Run the checks → starting | state = failed, the names of the files | Tab goes through the controls in reading order |
| `changed_many` | a command ended and had changed more than five files | click on Run the checks → starting | state = failed, the names of the files | Tab goes through the controls in reading order |
| `timed_out` | a command ran longer than the limit | click on Run the checks → starting | state = failed, ops.check_minutes | Tab goes through the controls in reading order |
| `skipped` | the checks ran and a kind has no command or is switched off | click on Run the checks → starting | state = skipped; ops.commands, ops.checks_off | Tab goes through the controls in reading order |
| `no_commands` | the project has no command at all | a command is saved in the settings → never_run | ops.commands = {} | Run the checks is reached and says why it is off |
| `older` | the branch has a newer commit than the results | click on Run the checks → starting | commit differs from the worktree's HEAD | Tab goes through the controls in reading order |
| `older_mixed` | the branch has a newer commit than results that were neither passed nor failed | click on Run the checks → starting | commit differs; states could_not_run, skipped, cancelled | Tab goes through the controls in reading order |
| `older_uncommitted` | click on Run the checks over older results, and the folder has changes that are not committed | click on Run the checks → starting | commit differs; 409 of POST …/checks | Run the checks has the focus |
| `uncommitted` | the folder has changes that are not committed | click on Run the checks → starting | 409 of POST …/checks | Run the checks has the focus and can be pressed again: that is how the board looks once more |
| `no_folder` | the project does not use a folder per ticket | the setting is turned on → never_run | worktrees off | Tab goes through the controls in reading order |
| `no_worktree` | folders are on, but no AI has worked on this ticket yet | the first run has made the folder → never_run | no worktree of this ticket | Run the checks is reached and says why it is off |
| `folder_gone` | the folder of the ticket was removed, for example after a merge | a new run makes the folder again → never_run | worktree removed; the rows stay | Run the checks is reached and says why it is off; the outputs can still be opened |
| `long` | a very long command with a long output ran | click on Run the checks → starting | command, tail (at most 64 KB) | the output has its own scroll bar and can be reached with Tab |
| `vietnamese` | the output has Vietnamese and broken letters | click on Run the checks → starting | tail, cleaned | Tab goes through the controls in reading order |
| `offline` | the connection is lost | the connection is back → passed | the last answer, kept | Tab goes through the controls in reading order |
| `offline_running` | the connection is lost while the checks run | the connection is back and they still run → running; the connection is back and they have ended → passed | the last answer, kept; the clock stands still and nothing turns | Stop is reached and says why it is off |
| `no_right_running` | a person who may only read opens the panel while the checks run | they have ended → no_right | the write access of the member | Tab goes through the controls in reading order |
| `no_right` | a person who may only read opens the panel | the person gets write access → passed | the write access of the member | Tab goes through the controls in reading order |

### The seventeen kinds

| Kind | State, or why there is none |
|---|---|
| empty | `checks.panel.never_run`, `checks.panel.never_run_some`, `checks.panel.no_commands` |
| loading | `checks.panel.loading` |
| normal | `checks.panel.passed` |
| long text | `checks.panel.long` |
| Vietnamese text | `checks.panel.vietnamese` |
| many | none: there are always three rows: Tests, Lint, Build |
| too many | none: there are always three rows |
| pointer over | `checks.panel.button_hover` |
| pressed | `checks.panel.button_pressed` |
| keyboard focus | `checks.panel.button_focus` |
| disabled with its reason | `checks.panel.no_commands`, `checks.panel.no_folder`, `checks.panel.no_worktree`, `checks.panel.folder_gone`, `checks.panel.no_right` |
| at work | `checks.panel.starting`, `checks.panel.queued`, `checks.panel.waits_run`, `checks.panel.waits_computer`, `checks.panel.running`, `checks.panel.running_second`, `checks.panel.failed_running`, `checks.panel.cancelling` |
| done | `checks.panel.passed` |
| failed | `checks.panel.failed`, `checks.panel.could_not_run`, `checks.panel.load_failed`, `checks.panel.start_failed`, `checks.panel.stop_failed`, `checks.panel.uncommitted` |
| not connected | `checks.panel.offline`, `checks.panel.offline_running` |
| changed by somebody else meanwhile | `checks.panel.started_by_other`, `checks.panel.older` |
| no right to change | `checks.panel.no_right`, `checks.panel.no_right_running` |

### Values

| Element | Size | Padding | Gap | Radius | Colours | Type size, weight, line height | Layer | Cursor | Click area on touch | Tab | Screen reader says | Data field | Changes |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Window | width 100%; max-width --size-column | 0 | – | --radius-12 | text --ink; ground --surface; edge --edge solid --line | --text-13, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | none |
| Title of a ticket | – | 0 | – | – | text --ink | --text-18, --weight-700, --leading-tight | – | default | not clickable | not reached | its words | ticket.title | none |
| Window, inside | – | --space-16 --space-20 | --space-12 | – | text --ink | --text-13, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | 390 px: padding: --space-14 --space-12 |
| Button, main | min-height --size-34 | --space-6 --space-14 | --space-6 | --radius-8 | text --on-accent; ground --accent; edge --edge solid --line; edge colour --accent | --text-13, --weight-600, --leading-tight | – | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | fixed words | pointer over: colours: text --on-accent; ground --accent-hover; edge --edge solid --line; edge colour --accent-hover. pressed: colours: text --on-accent; ground --accent-pressed; edge --edge solid --line; edge colour --accent-pressed. keyboard focus: outline: --edge-focus solid --focus. off: colours: text --off-ink; ground --off-bg; edge --edge solid --line; edge colour --line, cursor: default. 820 px: size: min-height --size-touch. 390 px: size: min-height --size-touch |
| Check | – | --space-10 --space-12 | --space-6 --space-14 | --radius-10 | text --ink; ground --surface; edge --edge solid --line | --text-13, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | none |
| Check, name | – | 0 | – | – | text --ink | --text-13, --weight-700, --leading-text | – | default | not clickable | not reached | its words | ticket_check.kind | none |
| Check, command | – | 0 | – | – | text --muted | --text-11, --weight-400, --leading-text | – | default | not clickable | not reached | its words | ticket_check.command | none |
| Chip, nothing yet | min-height --size-22 | --space-2 --space-8 | --space-4 | --radius-round | text --grey-ink; ground --grey-bg; edge --edge solid transparent | --text-11, --weight-700, --leading-tight | – | default | not clickable | not reached | its words | fixed words | none |
| Link | – | 0 | --space-4 | – | text --accent; ground transparent; edge 0 solid --line | --text-12, --weight-600, --leading-text | – | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | fixed words | pointer over: colours: text --accent-hover; ground transparent; edge 0 solid --line. pressed: colours: text --accent-pressed; ground transparent; edge 0 solid --line. keyboard focus: outline: --edge-focus solid --focus. off: colours: text --muted; ground transparent; edge 0 solid --line, type: --text-12, --weight-400, --leading-text, cursor: default, underline: none. 820 px: size: min-height --size-touch. 390 px: size: min-height --size-touch |
| Loading bar | width 80%; height --size-11 | 0 | – | --radius-6 | text --ink; ground --line-soft | --text-13, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | none |
| Line, failed | – | --space-8 --space-10 | --space-8 | --radius-8 | text --bad-ink; ground --bad-bg; edge --edge solid --line; edge colour --bad-line | --text-12, --weight-400, --leading-text | – | default | not clickable | not reached | its words (alert) | fixed words | none |
| Link in a line, failed | – | 0 | --space-4 | – | text --bad-ink; ground transparent; edge 0 solid --line | --text-12, --weight-600, --leading-text | – | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | fixed words | keyboard focus: outline: --edge-focus solid --focus. off: type: --text-12, --weight-400, --leading-text, cursor: default, underline: none. 820 px: size: min-height --size-touch. 390 px: size: min-height --size-touch |
| Commit | – | 0 | – | – | text --muted | --text-13, --weight-400, --leading-text | – | default | not clickable | not reached | its words | ticket_check.commit | none |
| Button | min-height --size-34 | --space-6 --space-14 | --space-6 | --radius-8 | text --ink; ground --surface; edge --edge solid --line | --text-13, --weight-600, --leading-tight | – | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | fixed words | pointer over: colours: text --ink; ground --tint; edge --edge solid --line. pressed: colours: text --ink; ground --tint-pressed; edge --edge solid --line. keyboard focus: outline: --edge-focus solid --focus. off: colours: text --off-ink; ground --off-bg; edge --edge solid --line; edge colour --line, cursor: default. 820 px: size: min-height --size-touch. 390 px: size: min-height --size-touch |
| Line, plain | – | --space-8 --space-10 | --space-8 | --radius-8 | text --body; ground --surface-quiet; edge --edge solid --line | --text-12, --weight-400, --leading-text | – | default | not clickable | not reached | its words (status) | fixed words | none |
| Chip, at work | min-height --size-22 | --space-2 --space-8 | --space-4 | --radius-round | text --work-ink; ground --work-bg; edge --edge solid transparent | --text-11, --weight-700, --leading-tight | – | default | not clickable | not reached | its words | fixed words | none |
| Check, time | – | 0 | – | – | text --muted | --text-13, --weight-400, --leading-text | – | default | not clickable | not reached | its words | started_at, ended_at | none |
| Chip, done | min-height --size-22 | --space-2 --space-8 | --space-4 | --radius-round | text --ok-ink; ground --ok-bg; edge --edge solid transparent | --text-11, --weight-700, --leading-tight | – | default | not clickable | not reached | its words | fixed words | none |
| Chip, failed | min-height --size-22 | --space-2 --space-8 | --space-4 | --radius-round | text --bad-ink; ground --bad-bg; edge --edge solid transparent | --text-11, --weight-700, --leading-tight | – | default | not clickable | not reached | its words | fixed words | none |
| Output | max-height --size-output | --space-8 --space-12 | – | --radius-8 | text --term-ink; ground --term-bg | --text-12, --weight-400, --leading-code | – | default | at least 44 × 44 px, grows with its text | in reading order | “End of the output” | check.tail | keyboard focus: outline: --edge-focus solid --focus |
| Check, reason | – | 0 | – | – | text --ink | --text-13, --weight-400, --leading-text | – | default | not clickable | not reached | its words | ticket_check.tail | none |
| Link in a line, plain | – | 0 | --space-4 | – | text --body; ground transparent; edge 0 solid --line | --text-12, --weight-600, --leading-text | – | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | fixed words | keyboard focus: outline: --edge-focus solid --focus. off: type: --text-12, --weight-400, --leading-text, cursor: default, underline: none. 820 px: size: min-height --size-touch. 390 px: size: min-height --size-touch |
| Line, needs you | – | --space-8 --space-10 | --space-8 | --radius-8 | text --warn-ink; ground --warn-bg; edge --edge solid --line; edge colour --warn-line | --text-12, --weight-400, --leading-text | – | default | not clickable | not reached | its words (status) | fixed words | none |

## Part: checks.row

### States

| State | Enters by | Leaves by | Data | Keyboard |
|---|---|---|---|---|
| `closed` | the output of a failed check was hidden | click on Show output → failed; the pointer is over Show output → hover; Tab reaches Show output → focus | nothing is sent | Tab goes through the controls in reading order |
| `output` | the output of a passed check was opened | click on Hide output → passed | tail | Tab goes through the controls in reading order |
| `hover` | the pointer is over Show output | the pointer leaves → closed; the button goes down → pressed | none: only what the pointer or the keyboard does | Tab goes through the controls in reading order |
| `pressed` | the button is down on Show output | the button comes up → failed | none: only what the pointer or the keyboard does | Tab goes through the controls in reading order |
| `focus` | Tab reaches Show output | Enter → failed; Tab goes on → closed | none: only what the pointer or the keyboard does | Enter opens the output; the focus stays |

### The seventeen kinds

| Kind | State, or why there is none |
|---|---|
| empty | `checks.panel.never_run`, `checks.panel.skipped` |
| loading | `checks.panel.loading` |
| normal | `checks.row.closed`, `checks.row.output` |
| long text | `checks.panel.long` |
| Vietnamese text | `checks.panel.vietnamese` |
| many | none: one command for each kind |
| too many | none: one command for each kind |
| pointer over | `checks.row.hover` |
| pressed | `checks.row.pressed` |
| keyboard focus | `checks.row.focus` |
| disabled with its reason | none: Output is there only when there is some |
| at work | `checks.panel.running` |
| done | `checks.panel.passed` |
| failed | `checks.panel.failed`, `checks.panel.could_not_run`, `checks.panel.changed_files`, `checks.panel.timed_out` |
| not connected | `checks.panel.offline` |
| changed by somebody else meanwhile | `checks.panel.older` |
| no right to change | none: reading the output is allowed to everybody who may read the project |

### Values

| Element | Size | Padding | Gap | Radius | Colours | Type size, weight, line height | Layer | Cursor | Click area on touch | Tab | Screen reader says | Data field | Changes |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Window | width 100%; max-width --size-column | 0 | – | --radius-12 | text --ink; ground --surface; edge --edge solid --line | --text-13, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | none |
| Title of a ticket | – | 0 | – | – | text --ink | --text-18, --weight-700, --leading-tight | – | default | not clickable | not reached | its words | ticket.title | none |
| Window, inside | – | --space-16 --space-20 | --space-12 | – | text --ink | --text-13, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | 390 px: padding: --space-14 --space-12 |
| Commit | – | 0 | – | – | text --muted | --text-13, --weight-400, --leading-text | – | default | not clickable | not reached | its words | ticket_check.commit | none |
| Button, main | min-height --size-34 | --space-6 --space-14 | --space-6 | --radius-8 | text --on-accent; ground --accent; edge --edge solid --line; edge colour --accent | --text-13, --weight-600, --leading-tight | – | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | fixed words | pointer over: colours: text --on-accent; ground --accent-hover; edge --edge solid --line; edge colour --accent-hover. pressed: colours: text --on-accent; ground --accent-pressed; edge --edge solid --line; edge colour --accent-pressed. keyboard focus: outline: --edge-focus solid --focus. off: colours: text --off-ink; ground --off-bg; edge --edge solid --line; edge colour --line, cursor: default. 820 px: size: min-height --size-touch. 390 px: size: min-height --size-touch |
| Check | – | --space-10 --space-12 | --space-6 --space-14 | --radius-10 | text --ink; ground --surface; edge --edge solid --line; edge colour --bad-line | --text-13, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | none |
| Check, name | – | 0 | – | – | text --ink | --text-13, --weight-700, --leading-text | – | default | not clickable | not reached | its words | ticket_check.kind | none |
| Check, command | – | 0 | – | – | text --muted | --text-11, --weight-400, --leading-text | – | default | not clickable | not reached | its words | ticket_check.command | none |
| Check, time | – | 0 | – | – | text --muted | --text-13, --weight-400, --leading-text | – | default | not clickable | not reached | its words | started_at, ended_at | none |
| Chip, failed | min-height --size-22 | --space-2 --space-8 | --space-4 | --radius-round | text --bad-ink; ground --bad-bg; edge --edge solid transparent | --text-11, --weight-700, --leading-tight | – | default | not clickable | not reached | its words | fixed words | none |
| Link | – | 0 | --space-4 | – | text --accent; ground transparent; edge 0 solid --line | --text-12, --weight-600, --leading-text | – | pointer | at least 44 × 44 px, 44 px high | in reading order | “Show output of Tests” | fixed words | pointer over: colours: text --accent-hover; ground transparent; edge 0 solid --line. pressed: colours: text --accent-pressed; ground transparent; edge 0 solid --line. keyboard focus: outline: --edge-focus solid --focus. off: colours: text --muted; ground transparent; edge 0 solid --line, type: --text-12, --weight-400, --leading-text, cursor: default, underline: none. 820 px: size: min-height --size-touch. 390 px: size: min-height --size-touch |
| Chip, done | min-height --size-22 | --space-2 --space-8 | --space-4 | --radius-round | text --ok-ink; ground --ok-bg; edge --edge solid transparent | --text-11, --weight-700, --leading-tight | – | default | not clickable | not reached | its words | fixed words | none |
| Output | max-height --size-output | --space-8 --space-12 | – | --radius-8 | text --term-ink; ground --term-bg | --text-12, --weight-400, --leading-code | – | default | at least 44 × 44 px, grows with its text | in reading order | “End of the output” | check.tail | keyboard focus: outline: --edge-focus solid --focus |
