# Checks the board runs (A5)

Built by #493 (A5). Board: `AutoFlow` ("Done, before it joins the release").

How to read this page: open `checks.html` in a browser, no server or network needed; `checks.html?state=<id>` shows one state. `README.md` says how the pages, the lists and the names fit together, and what wins when two texts differ. The tables below are read from the page itself, so the page and its table cannot differ.

## Decided here

| What | Decided | The other choice, and why not |
|---|---|---|
| Words of the states | Queued, Running, Passed, Failed, Could not run, Skipped, Cancelled; before the first run “Not run yet” | - |
| An old result | Grey, with its commit: “Passed on 1a2b3c4”, and one line “For an older version. The branch is now at 5d6e7f8.” | A paler green: it still reads as passed |
| Where a fresh commit is named | Once, beside the heading: all three rows run on the same commit | In every row: the same seven letters three times |
| The output | Open when a check failed, closed when it passed; at most 200 px high, with its own scroll bar, at its end | Always closed: the reason for a red row is one click away |
| One button | “Run the checks” becomes “Stop” while they run | Both: one of them is always off |
| A command that changed files | Failed, with the names and “They were put back.” | A state of its own: #493 calls it failed |
| Exit code | Beside the time of a failed row | In the output only |
| Skipped | Grey, with a minus and the reason; never a tick | - |
| Buttons that are off | Keep readable words and can be reached with Tab; the reason stands in the line under the heading and in the title | Pale with opacity .45 as the app does today: the words have 2.3:1 |

## Before and after

New: no part of the app shows a check today. `checks.html?before=1` shows what stands there now, a sentence of the AI. The row takes the look of the row of a command in the project settings (`RepoCommands`).

<!-- made by check.mjs --write: do not edit below -->

## Part: checks.panel

### States

| State | Enters by | Leaves by | Data | Keyboard |
|---|---|---|---|---|
| `never_run` | the AI panel of a ticket opens and no check ran yet | click on Run the checks → queued; click on Run the checks, and the folder has changes that are not committed → uncommitted; the pointer is over the button → button_hover; Tab reaches the button → button_focus; a run starts on this ticket → run_active; another person starts the checks → started_by_other | GET …/checks = [] | Tab reaches Run the checks |
| `loading` | the panel opens on a slow connection | the results arrive → passed; there are none → never_run; no answer → load_failed | no answer yet | Tab goes through the controls in reading order |
| `load_failed` | the checks could not be read | click on Try again → loading | error | Try again has the focus |
| `button_hover` | the pointer is over Run the checks | the pointer leaves → never_run; the button goes down → button_pressed | none: only what the pointer or the keyboard does | Tab goes through the controls in reading order |
| `button_pressed` | the button is down | the button comes up → queued | none: only what the pointer or the keyboard does | Tab goes through the controls in reading order |
| `button_focus` | Tab reaches Run the checks | Enter or Space → queued; Tab goes on → never_run | none: only what the pointer or the keyboard does | Enter or Space starts |
| `start_failed` | the checks could not be started | click on Try again → queued | error detail | Tab goes through the controls in reading order |
| `queued` | the checks are asked for | the first command starts → running; two other checks run on this computer → waits_computer; click on Stop → cancelled; the server says no → start_failed | ticket_check.state = queued, commit | the focus moves from Run the checks to Stop |
| `waits_computer` | two checks of other tickets run on this computer | one of the two ends → running; click on Stop → cancelled | state = queued, two rows running elsewhere | Tab goes through the controls in reading order |
| `started_by_other` | another person started the checks | the first command starts → running | asked_by | Tab goes through the controls in reading order |
| `running` | the first command runs | the tests pass → running_second; the tests fail, the others run to their end → failed; the command does not exist → could_not_run; the command runs longer than 30 minutes → timed_out; click on Stop → cancelling; the board was closed; seen at the next start → cancelled | state = running, started_at | Tab goes through the controls in reading order |
| `running_second` | the tests passed and lint runs | all three pass → passed; lint changed files → changed_files; click on Stop → cancelling | test = passed, lint = running | Tab goes through the controls in reading order |
| `cancelling` | click on Stop | the command and its children are gone → cancelled | POST /api/checks/{id}/cancel is on its way | Tab goes through the controls in reading order |
| `cancelled` | the check was stopped, by a person or because the board closed | click on Run the checks → queued | state = cancelled | Tab goes through the controls in reading order |
| `passed` | all three commands ended with 0 | click on Run the checks → queued; a new commit on the branch → older; click on Output → output; the connection is lost → offline | state = passed, exit_code = 0, ended_at | Tab: Run the checks, then Output of each row |
| `failed` | one command ended with another number than 0 | click on Run the checks → queued; a new commit on the branch → older; click on Hide output → closed | state = failed, exit_code = 1, tail | Tab reaches the output; the arrow keys scroll it |
| `could_not_run` | the command could not be started | click on Run the checks → queued | state = could_not_run, the message of the system | Tab goes through the controls in reading order |
| `changed_files` | a command ended and had changed files | click on Run the checks → queued | state = failed, the names of the files | Tab goes through the controls in reading order |
| `timed_out` | a command ran longer than the limit | click on Run the checks → queued | state = failed, ops.check_minutes | Tab goes through the controls in reading order |
| `skipped` | the checks ran and a kind has no command or is switched off | click on Run the checks → queued | state = skipped; ops.commands, ops.checks_off | Tab goes through the controls in reading order |
| `no_commands` | the project has no command at all | a command is saved in the settings → never_run | ops.commands = {} | Run the checks is reached and says why it is off |
| `older` | the branch has a newer commit than the results | click on Run the checks → queued | commit differs from the worktree's HEAD | Tab goes through the controls in reading order |
| `run_active` | a run is at work in the same folder | the run has ended → never_run | an active run of the ticket | Run the checks is reached and says why it is off |
| `uncommitted` | the folder has changes that are not committed | they are committed → never_run | 409 of POST …/checks | Tab goes through the controls in reading order |
| `no_folder` | the project does not use a folder per ticket | the setting is turned on → never_run | worktrees off | Tab goes through the controls in reading order |
| `long` | a very long command with a long output ran | click on Run the checks → queued | command, tail (at most 64 KB) | the output has its own scroll bar and can be reached with Tab |
| `vietnamese` | the output has Vietnamese and broken letters | click on Run the checks → queued | tail, cleaned | Tab goes through the controls in reading order |
| `offline` | the connection is lost | the connection is back → passed | the last answer, kept | Tab goes through the controls in reading order |
| `no_right` | a person who may only read opens the panel | the person gets write access → passed | the write access of the member | Tab goes through the controls in reading order |

### The seventeen kinds

| Kind | State, or why there is none |
|---|---|
| empty | `checks.panel.never_run`, `checks.panel.no_commands` |
| loading | `checks.panel.loading` |
| normal | `checks.panel.passed` |
| long text | `checks.panel.long` |
| Vietnamese text | `checks.panel.vietnamese` |
| many | none: there are always three rows: Tests, Lint, Build |
| too many | none: there are always three rows |
| pointer over | `checks.panel.button_hover` |
| pressed | `checks.panel.button_pressed` |
| keyboard focus | `checks.panel.button_focus` |
| disabled with its reason | `checks.panel.run_active`, `checks.panel.uncommitted`, `checks.panel.no_folder`, `checks.panel.no_right` |
| at work | `checks.panel.queued`, `checks.panel.running`, `checks.panel.running_second`, `checks.panel.cancelling` |
| done | `checks.panel.passed` |
| failed | `checks.panel.failed`, `checks.panel.could_not_run`, `checks.panel.load_failed`, `checks.panel.start_failed` |
| not connected | `checks.panel.offline` |
| changed by somebody else meanwhile | `checks.panel.started_by_other`, `checks.panel.older` |
| no right to change | `checks.panel.no_right` |

### Values

| Element | Size | Padding | Gap | Radius | Colours | Type size, weight, line height | Layer | Cursor | Click area on touch | Tab | Screen reader says | Data field | Changes |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Window | width 100%; max-width --size-column | 0 | – | --radius-12 | text --ink; ground --surface; edge --edge solid --line | --text-13, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | none |
| Title of a ticket | – | 0 | – | – | text --ink | --text-18, --weight-700, --leading-tight | – | default | not clickable | not reached | its words | ticket.title | none |
| Window, inside | – | --space-16 --space-20 | --space-12 | – | text --ink | --text-13, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | 390 px: padding: --space-14 --space-12 |
| Button, main | min-height --size-34 | --space-6 --space-14 | --space-6 | --radius-8 | text --ink; ground --accent; edge --edge solid --line; edge colour --accent | --text-13, --weight-600, --leading-tight | – | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | fixed words | pointer over: colours: text --ink; ground --accent-hover; edge --edge solid --line; edge colour --accent-hover. pressed: colours: text --ink; ground --accent-pressed; edge --edge solid --line; edge colour --accent-pressed. keyboard focus: outline: --edge-focus solid --focus. off: colours: text --off-ink; ground --off-bg; edge --edge solid --line; edge colour --line, cursor: default. 820 px: size: min-height --size-touch. 390 px: size: min-height --size-touch |
| Check | – | --space-10 --space-12 | --space-6 --space-14 | --radius-10 | text --ink; ground --surface; edge --edge solid --line | --text-13, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | none |
| Check, name | – | 0 | – | – | text --ink | --text-13, --weight-400, --leading-text | – | default | not clickable | not reached | its words | ticket_check.kind | none |
| Check, command | – | 0 | – | – | text --muted | --text-11, --weight-400, --leading-text | – | default | not clickable | not reached | its words | ticket_check.command | none |
| Chip, nothing yet | min-height --size-22 | --space-2 --space-8 | --space-4 | --radius-round | text --grey-ink; ground --grey-bg; edge --edge solid transparent | --text-11, --weight-700, --leading-tight | – | default | not clickable | not reached | its words | fixed words | none |
| Loading bar | width 80%; height --size-11 | 0 | – | --radius-6 | text --ink; ground --line-soft | --text-13, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | none |
| Line, failed | – | --space-8 --space-10 | --space-8 | --radius-8 | text --bad-ink; ground --bad-bg; edge --edge solid --line; edge colour --bad-line | --text-12, --weight-400, --leading-text | – | default | not clickable | not reached | its words (alert) | fixed words | none |
| Link | – | 0 | --space-4 | – | text --bad-ink; ground transparent; edge 0 solid --line | --text-12, --weight-600, --leading-text | – | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | fixed words | keyboard focus: outline: --edge-focus solid --focus. 820 px: size: min-height --size-touch. 390 px: size: min-height --size-touch |
| Commit | – | 0 | – | – | text --muted | --text-13, --weight-400, --leading-text | – | default | not clickable | not reached | its words | ticket_check.commit | none |
| Button | min-height --size-34 | --space-6 --space-14 | --space-6 | --radius-8 | text --ink; ground --surface; edge --edge solid --line | --text-13, --weight-600, --leading-tight | – | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | fixed words | pointer over: colours: text --ink; ground --tint; edge --edge solid --line. pressed: colours: text --ink; ground --tint-pressed; edge --edge solid --line. keyboard focus: outline: --edge-focus solid --focus. off: colours: text --off-ink; ground --off-bg; edge --edge solid --line; edge colour --line, cursor: default. 820 px: size: min-height --size-touch. 390 px: size: min-height --size-touch |
| Line, plain | – | --space-8 --space-10 | --space-8 | --radius-8 | text --body; ground --surface-quiet; edge --edge solid --line | --text-12, --weight-400, --leading-text | – | default | not clickable | not reached | its words (status) | fixed words | none |
| Chip, at work | min-height --size-22 | --space-2 --space-8 | --space-4 | --radius-round | text --work-ink; ground --work-bg; edge --edge solid transparent | --text-11, --weight-700, --leading-tight | – | default | not clickable | not reached | its words | fixed words | none |
| Check, time | – | 0 | – | – | text --muted | --text-13, --weight-400, --leading-text | – | default | not clickable | not reached | its words | started_at, ended_at | none |
| Chip, done | min-height --size-22 | --space-2 --space-8 | --space-4 | --radius-round | text --ok-ink; ground --ok-bg; edge --edge solid transparent | --text-11, --weight-700, --leading-tight | – | default | not clickable | not reached | its words | fixed words | none |
| Chip, failed | min-height --size-22 | --space-2 --space-8 | --space-4 | --radius-round | text --bad-ink; ground --bad-bg; edge --edge solid transparent | --text-11, --weight-700, --leading-tight | – | default | not clickable | not reached | its words | fixed words | none |
| Output | max-height --size-output | --space-8 --space-12 | – | --radius-8 | text --term-ink; ground --term-bg | --text-12, --weight-400, --leading-code | – | default | at least 44 × 44 px, grows with its text | in reading order | “End of the output” | check.tail | keyboard focus: outline: --edge-focus solid --focus |
| Check, reason | – | 0 | – | – | text --ink | --text-13, --weight-400, --leading-text | – | default | not clickable | not reached | its words | ticket_check.tail | none |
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
| Button, main | min-height --size-34 | --space-6 --space-14 | --space-6 | --radius-8 | text --ink; ground --accent; edge --edge solid --line; edge colour --accent | --text-13, --weight-600, --leading-tight | – | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | fixed words | pointer over: colours: text --ink; ground --accent-hover; edge --edge solid --line; edge colour --accent-hover. pressed: colours: text --ink; ground --accent-pressed; edge --edge solid --line; edge colour --accent-pressed. keyboard focus: outline: --edge-focus solid --focus. off: colours: text --off-ink; ground --off-bg; edge --edge solid --line; edge colour --line, cursor: default. 820 px: size: min-height --size-touch. 390 px: size: min-height --size-touch |
| Check | – | --space-10 --space-12 | --space-6 --space-14 | --radius-10 | text --ink; ground --surface; edge --edge solid --line; edge colour --bad-line | --text-13, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | none |
| Check, name | – | 0 | – | – | text --ink | --text-13, --weight-400, --leading-text | – | default | not clickable | not reached | its words | ticket_check.kind | none |
| Check, command | – | 0 | – | – | text --muted | --text-11, --weight-400, --leading-text | – | default | not clickable | not reached | its words | ticket_check.command | none |
| Check, time | – | 0 | – | – | text --muted | --text-13, --weight-400, --leading-text | – | default | not clickable | not reached | its words | started_at, ended_at | none |
| Chip, failed | min-height --size-22 | --space-2 --space-8 | --space-4 | --radius-round | text --bad-ink; ground --bad-bg; edge --edge solid transparent | --text-11, --weight-700, --leading-tight | – | default | not clickable | not reached | its words | fixed words | none |
| Link | – | 0 | --space-4 | – | text --ink; ground transparent; edge 0 solid --line | --text-12, --weight-600, --leading-text | – | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | fixed words | pointer over: colours: text --accent-hover; ground transparent; edge 0 solid --line. pressed: colours: text --accent-pressed; ground transparent; edge 0 solid --line. keyboard focus: outline: --edge-focus solid --focus. 820 px: size: min-height --size-touch. 390 px: size: min-height --size-touch |
| Chip, done | min-height --size-22 | --space-2 --space-8 | --space-4 | --radius-round | text --ok-ink; ground --ok-bg; edge --edge solid transparent | --text-11, --weight-700, --leading-tight | – | default | not clickable | not reached | its words | fixed words | none |
| Output | max-height --size-output | --space-8 --space-12 | – | --radius-8 | text --term-ink; ground --term-bg | --text-12, --weight-400, --leading-code | – | default | at least 44 × 44 px, grows with its text | in reading order | “End of the output” | check.tail | keyboard focus: outline: --edge-focus solid --focus |
