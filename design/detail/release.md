# A release and its tickets (A6)

Built by #494 (A6). Boards: `AutoRelease` for the words, `AutoFlow`. The big page of `AutoRelease` comes with A10b; here is the plain list.

How to read this page: open `release.html` in a browser, no server or network needed; `release.html?state=<id>` shows one state. `README.md` says how the pages, the lists and the names fit together, and what wins when two texts differ. The tables below are read from the page itself, so the page and its table cannot differ.

## Decided here

| What | Decided | The other choice, and why not |
|---|---|---|
| “Accept anyway” | Everywhere, as #494 and `AutoFlow` say | “Accept as it is” (on `AutoRelease`): two names for one thing |
| “Leave it” | For a ticket that is set aside; it is the same as Move out, and the line under it says so | “Leave it for 5.13” (on `AutoRelease`): the next version is not known here |
| Words of a ticket | Waiting; At work, try 1 of 3; Checking; In; Set aside, needs you; Moved out; and “In, you accepted it” | The step of the team (“QA, 4 of 6”, on `AutoRelease`): only A10b has it |
| Buttons of a ticket | Set aside and moved out: in the row. Waiting, at work and checking: behind More | All in the row: eleven rows with two buttons nobody needs |
| Move out while it is at work | In the menu, off, with “Stop the run first” | Not in the menu: then nobody learns how |
| Buttons Pause, Stop and Go on | Their states are drawn here; the buttons come with #496 (A8). “Go” comes with #498 (A10a) | Drawn here: #494 names only the routes |
| Close | Asks first; the focus is on “Keep it” | At once: a closed release cannot be opened again |
| Accept anyway | Asks for a reason first, and names what is missing | At once: the reason is kept and shown (#494, step 9) |
| One more try after the third | “At work, one more try” | “try 4 of 3” |
| A ticket that was sent back | Shows the list until its run ends | Only the number: the person cannot see why |
| The order of the tickets | That of `position`; a new one goes to the end | By state: rows would jump at every change |
| Forty tickets | All in one list, the page scrolls | Pages: the count above already says how it stands |
| The type “Release” | A flag, new; the other icons are those of the app | - |
| Where a release is made | In New ticket, with the type Release and one more field, Version | A window of its own |

## Before and after

The list of the children of a story exists today (`StoryPage`). `release.html?before=1` shows it with the same tickets. New: the head with the state, the branch and its buttons, the state of each ticket in the release, the reasons, the windows.

## How the pages stand for the two tables of #494

`release.head.*` are exactly the seven states of a release and `release.ticket.*` exactly the six of a ticket. The other parts show one of these states with something more: a reason, a menu, a window. Such a row has the field `state_of` with the state it stands for, and a move that is a row of a table has the field `event` with that row. `check.mjs` fails when a row of a table has no move, or when a move changes a state without a row.

A state that the server does not allow is not drawn: a joined ticket never goes back, a released or closed release never changes, and a ticket is in at most one open release (`release.ask.add` shows it as off).

The picture of one ticket (`release.ticket.*`, `release.row.*`) shows it with three neighbours and names them in place of the count; the app shows the whole list and the count of `release.head.running`.

<!-- made by check.mjs --write: do not edit below -->

## Part: release.head

### States

| State | Enters by | Leaves by | Data | Keyboard |
|---|---|---|---|---|
| `draft` | a ticket of the type Release was made | click on Approve → running; click on Approve when no check has a command → no_checks; click on Approve, and the branch exists already → branch_exists; click on Approve, and the server says no → failed; the last ticket is taken out → empty; click on Close, confirmed in the window of release.ask.close → closed | release.state = draft, version, branch | Tab: Approve, Add ticket, Close, then the tickets |
| `running` | it was approved, or goes on | Pause (its button comes with #496, A8) → paused; the goal was changed → goal; a team is gone or not healthy → team; a command of the checks does not exist → could_not_run; Stop (its button comes with #496, A8): the runs of its tickets are cancelled → stopped; the last ticket is moved out → nothing_left; the last open ticket is in or moved out → ready; click on Close → close; click on Add ticket → add; the connection is lost → offline; another person adds a ticket → changed; click on Close, confirmed in the window of release.ask.close → closed | release.state = running, approved_by, approved_at | Tab goes through the controls in reading order |
| `paused` | a person paused it | Go on (its button comes with #496, A8) → running; click on Close, confirmed in the window of release.ask.close → closed | release.state = paused, release.pause_reason | Tab goes through the controls in reading order |
| `ready` | every ticket is in or moved out, and at least one is in | a ticket is added, or a moved-out one is tried once more → running; Go, with a pull request (its button comes with #498, A10a) → handed_over; Go, a merge on this computer (its button comes with #498, A10a) → released; click on Close, confirmed in the window of release.ask.close → closed | release.state = ready | Tab goes through the controls in reading order |
| `handed_over` | Go opened the pull request | the pull request is merged → released; the pull request is closed without a merge → ready; a ticket is added, or a moved-out one is tried once more → running; click on Close, confirmed in the window of release.ask.close → closed | release.state = handed_over, pr_number, pr_url | Tab goes through the controls in reading order |
| `released` | the release branch is in main | none: a released release never changes; what comes later is a new release | release.state = released | Tab goes to the tickets; there is no button |
| `closed` | a person closed it | none: a closed release is not opened again; its tickets can go into a new one | release.state = closed | Tab goes to the tickets; there is no button |

### The seventeen kinds

| Kind | State, or why there is none |
|---|---|
| empty | `release.list.empty` |
| loading | `release.list.loading` |
| normal | `release.head.running` |
| long text | `release.list.long` |
| Vietnamese text | `release.list.vietnamese` |
| many | none: a release ticket is one release |
| too many | none: a release ticket is one release |
| pointer over | none: its buttons are the button of the app: checks.panel.button_hover |
| pressed | none: its buttons are the button of the app: checks.panel.button_pressed |
| keyboard focus | none: its buttons are the button of the app: checks.panel.button_focus |
| disabled with its reason | `release.blocked.no_folder`, `release.blocked.no_tickets`, `release.list.no_right` |
| at work | `release.head.running` |
| done | `release.head.released`, `release.head.closed` |
| failed | `release.blocked.branch_exists`, `release.blocked.failed` |
| not connected | `release.list.offline` |
| changed by somebody else meanwhile | `release.list.changed` |
| no right to change | `release.list.no_right` |

### Values

| Element | Size | Padding | Gap | Radius | Colours | Type size, weight, line height | Layer | Cursor | Click area on touch | Tab | Screen reader says | Data field | Changes |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Window | width 100%; max-width --size-panel | 0 | – | --radius-12 | text --ink; ground --surface; edge --edge solid --line | --text-13, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | none |
| Flag of a release | width --size-27; height --size-27 | 0 | – | --radius-6 | text --accent; ground --accent-soft | --text-13, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | none |
| Title of a release | – | 0 | – | – | text --ink | --text-18, --weight-700, --leading-tight | – | default | not clickable | not reached | its words | ticket.title | none |
| Release, second line | – | 0 | – | – | text --muted | --text-13, --weight-400, --leading-text | – | default | not clickable | not reached | its words | release.version, release.branch | none |
| Chip, plain | min-height --size-22 | --space-2 --space-8 | --space-4 | --radius-round | text --body; ground --surface; edge --edge solid transparent; edge colour --line | --text-11, --weight-700, --leading-tight | – | default | not clickable | not reached | its words | release.state | none |
| Release, count | – | 0 | – | – | text --muted | --text-13, --weight-400, --leading-text | – | default | not clickable | not reached | its words | release_ticket.state | none |
| Button, main | min-height --size-34 | --space-6 --space-14 | --space-6 | --radius-8 | text --ink; ground --accent; edge --edge solid --line; edge colour --accent | --text-13, --weight-600, --leading-tight | – | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | fixed words | pointer over: colours: text --ink; ground --accent-hover; edge --edge solid --line; edge colour --accent-hover. pressed: colours: text --ink; ground --accent-pressed; edge --edge solid --line; edge colour --accent-pressed. keyboard focus: outline: --edge-focus solid --focus. off: colours: text --off-ink; ground --off-bg; edge --edge solid --line; edge colour --line, cursor: default. 820 px: size: min-height --size-touch. 390 px: size: min-height --size-touch |
| Button | min-height --size-34 | --space-6 --space-14 | --space-6 | --radius-8 | text --ink; ground --surface; edge --edge solid --line | --text-13, --weight-600, --leading-tight | – | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | fixed words | pointer over: colours: text --ink; ground --tint; edge --edge solid --line. pressed: colours: text --ink; ground --tint-pressed; edge --edge solid --line. keyboard focus: outline: --edge-focus solid --focus. off: colours: text --off-ink; ground --off-bg; edge --edge solid --line; edge colour --line, cursor: default. 820 px: size: min-height --size-touch. 390 px: size: min-height --size-touch |
| Window, inside | – | --space-16 --space-20 | --space-12 | – | text --ink | --text-13, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | 390 px: padding: --space-14 --space-12 |
| List of the tickets | – | 0 | – | --radius-10 | text --ink; edge --edge solid --line | --text-13, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | none |
| Ticket in a release | – | --space-10 --space-12 | --space-4 --space-12 | – | text --ink | --text-13, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | pointer over: colours: text --ink; ground --tint. pressed: colours: text --ink; ground --tint-pressed |
| Ticket, key | – | 0 | – | – | text --muted | --text-11, --weight-400, --leading-text | – | default | not clickable | not reached | its words | ticket.id | none |
| Ticket title | – | 0 | --space-4 | – | text --ink; ground transparent; edge 0 solid --line | --text-13, --weight-600, --leading-text | – | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | ticket.title | pointer over: underline: underline. pressed: colours: text --accent-pressed; ground transparent; edge 0 solid --line. keyboard focus: outline: --edge-focus solid --focus. 820 px: size: min-height --size-touch. 390 px: size: min-height --size-touch |
| Chip, nothing yet | min-height --size-22 | --space-2 --space-8 | --space-4 | --radius-round | text --grey-ink; ground --grey-bg; edge --edge solid transparent | --text-11, --weight-700, --leading-tight | – | default | not clickable | not reached | its words | release.state | none |
| Icon button | width --size-28; height --size-28 | 0 | – | --radius-6 | text --ink; ground transparent; edge 0 solid --line | --text-13, --weight-400, --leading-text | – | pointer | at least 44 × 44 px, 44 px high | in reading order | “More for KAN-201” | fixed words | pointer over: colours: text --ink; ground --tint-pressed; edge 0 solid --line. keyboard focus: outline: --edge-focus solid --focus. 820 px: size: width --size-touch; height --size-touch. 390 px: size: width --size-touch; height --size-touch |
| Chip, at work | min-height --size-22 | --space-2 --space-8 | --space-4 | --radius-round | text --work-ink; ground --work-bg; edge --edge solid transparent | --text-11, --weight-700, --leading-tight | – | default | not clickable | not reached | its words | release.state | none |
| Chip, done | min-height --size-22 | --space-2 --space-8 | --space-4 | --radius-round | text --ok-ink; ground --ok-bg; edge --edge solid transparent | --text-11, --weight-700, --leading-tight | – | default | not clickable | not reached | its words | release.state | none |
| Chip, needs you | min-height --size-22 | --space-2 --space-8 | --space-4 | --radius-round | text --warn-ink; ground --warn-bg; edge --edge solid transparent | --text-11, --weight-700, --leading-tight | – | default | not clickable | not reached | its words | release.state | none |
| Button, small | min-height --size-28 | --space-4 --space-10 | --space-6 | --radius-8 | text --muted; ground --surface; edge --edge solid --line | --text-12, --weight-600, --leading-tight | – | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | fixed words | pointer over: colours: text --muted; ground --tint; edge --edge solid --line. pressed: colours: text --muted; ground --tint-pressed; edge --edge solid --line. keyboard focus: outline: --edge-focus solid --focus. off: colours: text --off-ink; ground --off-bg; edge --edge solid --line; edge colour --line, cursor: default. 820 px: size: min-height --size-touch. 390 px: size: min-height --size-touch |
| Line, needs you | – | --space-8 --space-10 | --space-8 | --radius-8 | text --warn-ink; ground --warn-bg; edge --edge solid --line; edge colour --warn-line | --text-12, --weight-400, --leading-text | – | default | not clickable | not reached | its words (status) | release.pause_reason | none |
| Link | – | 0 | --space-4 | – | text --ink; ground transparent; edge 0 solid --line | --text-12, --weight-600, --leading-text | – | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | release.pr_number, release.pr_url | pointer over: colours: text --accent-hover; ground transparent; edge 0 solid --line. pressed: colours: text --accent-pressed; ground transparent; edge 0 solid --line. keyboard focus: outline: --edge-focus solid --focus. 820 px: size: min-height --size-touch. 390 px: size: min-height --size-touch |
| Line, plain | – | --space-8 --space-10 | --space-8 | --radius-8 | text --body; ground --surface-quiet; edge --edge solid --line | --text-12, --weight-400, --leading-text | – | default | not clickable | not reached | its words (status) | fixed words | none |

## Part: release.paused

### States

| State | Enters by | Leaves by | Data | Keyboard |
|---|---|---|---|---|
| `goal` | the goal was changed while it was running | click on Approve → running; click on Close, confirmed in the window of release.ask.close → closed | release.state = paused, release.pause_reason | Tab goes through the controls in reading order |
| `team` | a team is gone or not healthy | Go on (its button comes with #496, A8) → running; click on Close, confirmed in the window of release.ask.close → closed | release.state = paused, release.pause_reason | Tab goes through the controls in reading order |
| `could_not_run` | a command of the checks does not exist | Go on (its button comes with #496, A8) → running; click on Close, confirmed in the window of release.ask.close → closed | release.state = paused, release.pause_reason | Tab goes through the controls in reading order |
| `stopped` | a person stopped it; the runs of its tickets were cancelled | Go on (its button comes with #496, A8) → running; click on Close, confirmed in the window of release.ask.close → closed | release.state = paused, release.pause_reason | Tab goes through the controls in reading order |
| `nothing_left` | the last ticket was moved out | Go on (its button comes with #496, A8) → running; click on Close, confirmed in the window of release.ask.close → closed | release.state = paused, release.pause_reason | Tab goes through the controls in reading order |

### The seventeen kinds

| Kind | State, or why there is none |
|---|---|
| empty | none: a paused release always has a reason |
| loading | `release.list.loading` |
| normal | `release.head.paused` |
| long text | `release.paused.could_not_run` |
| Vietnamese text | none: the board writes these lines, in the language of the app |
| many | none: one reason, the last one |
| too many | none: one reason, the last one |
| pointer over | none: a line of text |
| pressed | none: a line of text |
| keyboard focus | none: a line of text |
| disabled with its reason | none: a line of text |
| at work | none: paused is the opposite |
| done | `release.paused.nothing_left` |
| failed | `release.paused.could_not_run`, `release.paused.team` |
| not connected | `release.list.offline` |
| changed by somebody else meanwhile | `release.paused.goal` |
| no right to change | `release.list.no_right` |

### Values

| Element | Size | Padding | Gap | Radius | Colours | Type size, weight, line height | Layer | Cursor | Click area on touch | Tab | Screen reader says | Data field | Changes |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Window | width 100%; max-width --size-panel | 0 | – | --radius-12 | text --ink; ground --surface; edge --edge solid --line | --text-13, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | none |
| Flag of a release | width --size-27; height --size-27 | 0 | – | --radius-6 | text --accent; ground --accent-soft | --text-13, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | none |
| Title of a release | – | 0 | – | – | text --ink | --text-18, --weight-700, --leading-tight | – | default | not clickable | not reached | its words | ticket.title | none |
| Release, second line | – | 0 | – | – | text --muted | --text-13, --weight-400, --leading-text | – | default | not clickable | not reached | its words | release.version, release.branch | none |
| Chip, needs you | min-height --size-22 | --space-2 --space-8 | --space-4 | --radius-round | text --warn-ink; ground --warn-bg; edge --edge solid transparent | --text-11, --weight-700, --leading-tight | – | default | not clickable | not reached | its words | release.state | none |
| Release, count | – | 0 | – | – | text --muted | --text-13, --weight-400, --leading-text | – | default | not clickable | not reached | its words | release_ticket.state | none |
| Button, main | min-height --size-34 | --space-6 --space-14 | --space-6 | --radius-8 | text --ink; ground --accent; edge --edge solid --line; edge colour --accent | --text-13, --weight-600, --leading-tight | – | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | fixed words | pointer over: colours: text --ink; ground --accent-hover; edge --edge solid --line; edge colour --accent-hover. pressed: colours: text --ink; ground --accent-pressed; edge --edge solid --line; edge colour --accent-pressed. keyboard focus: outline: --edge-focus solid --focus. off: colours: text --off-ink; ground --off-bg; edge --edge solid --line; edge colour --line, cursor: default. 820 px: size: min-height --size-touch. 390 px: size: min-height --size-touch |
| Button | min-height --size-34 | --space-6 --space-14 | --space-6 | --radius-8 | text --ink; ground --surface; edge --edge solid --line | --text-13, --weight-600, --leading-tight | – | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | fixed words | pointer over: colours: text --ink; ground --tint; edge --edge solid --line. pressed: colours: text --ink; ground --tint-pressed; edge --edge solid --line. keyboard focus: outline: --edge-focus solid --focus. off: colours: text --off-ink; ground --off-bg; edge --edge solid --line; edge colour --line, cursor: default. 820 px: size: min-height --size-touch. 390 px: size: min-height --size-touch |
| Window, inside | – | --space-16 --space-20 | --space-12 | – | text --ink | --text-13, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | 390 px: padding: --space-14 --space-12 |
| Line, needs you | – | --space-8 --space-10 | --space-8 | --radius-8 | text --warn-ink; ground --warn-bg; edge --edge solid --line; edge colour --warn-line | --text-12, --weight-400, --leading-text | – | default | not clickable | not reached | its words (status) | release.pause_reason | none |
| List of the tickets | – | 0 | – | --radius-10 | text --ink; edge --edge solid --line | --text-13, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | none |
| Ticket in a release | – | --space-10 --space-12 | --space-4 --space-12 | – | text --ink | --text-13, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | pointer over: colours: text --ink; ground --tint. pressed: colours: text --ink; ground --tint-pressed |
| Ticket, key | – | 0 | – | – | text --muted | --text-11, --weight-400, --leading-text | – | default | not clickable | not reached | its words | ticket.id | none |
| Ticket title | – | 0 | --space-4 | – | text --ink; ground transparent; edge 0 solid --line | --text-13, --weight-600, --leading-text | – | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | ticket.title | pointer over: underline: underline. pressed: colours: text --accent-pressed; ground transparent; edge 0 solid --line. keyboard focus: outline: --edge-focus solid --focus. 820 px: size: min-height --size-touch. 390 px: size: min-height --size-touch |
| Chip, done | min-height --size-22 | --space-2 --space-8 | --space-4 | --radius-round | text --ok-ink; ground --ok-bg; edge --edge solid transparent | --text-11, --weight-700, --leading-tight | – | default | not clickable | not reached | its words | fixed words | none |
| Chip, at work | min-height --size-22 | --space-2 --space-8 | --space-4 | --radius-round | text --work-ink; ground --work-bg; edge --edge solid transparent | --text-11, --weight-700, --leading-tight | – | default | not clickable | not reached | its words | fixed words | none |
| Icon button | width --size-28; height --size-28 | 0 | – | --radius-6 | text --ink; ground transparent; edge 0 solid --line | --text-13, --weight-400, --leading-text | – | pointer | at least 44 × 44 px, 44 px high | in reading order | “More for KAN-207” | fixed words | pointer over: colours: text --ink; ground --tint-pressed; edge 0 solid --line. keyboard focus: outline: --edge-focus solid --focus. 820 px: size: width --size-touch; height --size-touch. 390 px: size: width --size-touch; height --size-touch |
| Button, small | min-height --size-28 | --space-4 --space-10 | --space-6 | --radius-8 | text --muted; ground --surface; edge --edge solid --line | --text-12, --weight-600, --leading-tight | – | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | fixed words | pointer over: colours: text --muted; ground --tint; edge --edge solid --line. pressed: colours: text --muted; ground --tint-pressed; edge --edge solid --line. keyboard focus: outline: --edge-focus solid --focus. off: colours: text --off-ink; ground --off-bg; edge --edge solid --line; edge colour --line, cursor: default. 820 px: size: min-height --size-touch. 390 px: size: min-height --size-touch |
| Link | – | 0 | --space-4 | – | text --warn-ink; ground transparent; edge 0 solid --line | --text-12, --weight-600, --leading-text | – | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | fixed words | keyboard focus: outline: --edge-focus solid --focus. 820 px: size: min-height --size-touch. 390 px: size: min-height --size-touch |
| Chip, nothing yet | min-height --size-22 | --space-2 --space-8 | --space-4 | --radius-round | text --grey-ink; ground --grey-bg; edge --edge solid transparent | --text-11, --weight-700, --leading-tight | – | default | not clickable | not reached | its words | fixed words | none |

## Part: release.blocked

### States

| State | Enters by | Leaves by | Data | Keyboard |
|---|---|---|---|---|
| `no_tickets` | a release without a ticket is open | a ticket is added → draft | release_ticket: 0 rows | Approve is reached and says why it is off |
| `no_folder` | the project does not use a folder per ticket | the setting is turned on → draft | worktrees off | Approve is reached and says why it is off |
| `no_repository` | the folder of the project is no git repository | the folder is a git repository → draft | no repository | Approve is reached and says why it is off |
| `branch_exists` | click on Approve, and there is a branch of that name | click on Approve, and the branch is free now → running | 409 of POST …/approve | Tab goes through the controls in reading order |
| `failed` | click on Approve, and the server could not do it | click on Try again → running | error detail | Try again has the focus |

### The seventeen kinds

| Kind | State, or why there is none |
|---|---|
| empty | `release.blocked.no_tickets` |
| loading | none: the answer takes less than a second; the button keeps its place |
| normal | `release.head.draft` |
| long text | `release.blocked.branch_exists` |
| Vietnamese text | none: the board writes these lines, in the language of the app |
| many | none: one reason at a time, the first that stops it |
| too many | none: one reason at a time |
| pointer over | none: a line of text |
| pressed | none: a line of text |
| keyboard focus | `release.blocked.failed` |
| disabled with its reason | `release.blocked.no_folder`, `release.blocked.no_repository`, `release.blocked.no_tickets` |
| at work | none: nothing runs in a draft |
| done | `release.head.running` |
| failed | `release.blocked.failed`, `release.blocked.branch_exists` |
| not connected | `release.list.offline` |
| changed by somebody else meanwhile | `release.list.changed` |
| no right to change | `release.list.no_right` |

### Values

| Element | Size | Padding | Gap | Radius | Colours | Type size, weight, line height | Layer | Cursor | Click area on touch | Tab | Screen reader says | Data field | Changes |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Window | width 100%; max-width --size-panel | 0 | – | --radius-12 | text --ink; ground --surface; edge --edge solid --line | --text-13, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | none |
| Flag of a release | width --size-27; height --size-27 | 0 | – | --radius-6 | text --accent; ground --accent-soft | --text-13, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | none |
| Title of a release | – | 0 | – | – | text --ink | --text-18, --weight-700, --leading-tight | – | default | not clickable | not reached | its words | ticket.title | none |
| Release, second line | – | 0 | – | – | text --muted | --text-13, --weight-400, --leading-text | – | default | not clickable | not reached | its words | release.version, release.branch | none |
| Chip, plain | min-height --size-22 | --space-2 --space-8 | --space-4 | --radius-round | text --body; ground --surface; edge --edge solid transparent; edge colour --line | --text-11, --weight-700, --leading-tight | – | default | not clickable | not reached | its words | release.state | none |
| Release, count | – | 0 | – | – | text --muted | --text-13, --weight-400, --leading-text | – | default | not clickable | not reached | its words | release_ticket.state | none |
| Button, main | min-height --size-34 | --space-6 --space-14 | --space-6 | --radius-8 | text --ink; ground --accent; edge --edge solid --line; edge colour --accent | --text-13, --weight-600, --leading-tight | – | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | fixed words | pointer over: colours: text --ink; ground --accent-hover; edge --edge solid --line; edge colour --accent-hover. pressed: colours: text --ink; ground --accent-pressed; edge --edge solid --line; edge colour --accent-pressed. keyboard focus: outline: --edge-focus solid --focus. off: colours: text --off-ink; ground --off-bg; edge --edge solid --line; edge colour --line, cursor: default. 820 px: size: min-height --size-touch. 390 px: size: min-height --size-touch |
| Button | min-height --size-34 | --space-6 --space-14 | --space-6 | --radius-8 | text --ink; ground --surface; edge --edge solid --line | --text-13, --weight-600, --leading-tight | – | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | fixed words | pointer over: colours: text --ink; ground --tint; edge --edge solid --line. pressed: colours: text --ink; ground --tint-pressed; edge --edge solid --line. keyboard focus: outline: --edge-focus solid --focus. off: colours: text --off-ink; ground --off-bg; edge --edge solid --line; edge colour --line, cursor: default. 820 px: size: min-height --size-touch. 390 px: size: min-height --size-touch |
| Window, inside | – | --space-16 --space-20 | --space-12 | – | text --ink | --text-13, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | 390 px: padding: --space-14 --space-12 |
| Line, plain | – | --space-8 --space-10 | --space-8 | --radius-8 | text --body; ground --surface-quiet; edge --edge solid --line | --text-12, --weight-400, --leading-text | – | default | not clickable | not reached | its words (status) | fixed words | none |
| Empty line | – | 0 | --space-8 | – | text --muted | --text-13, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | none |
| Link | – | 0 | --space-4 | – | text --body; ground transparent; edge 0 solid --line | --text-12, --weight-600, --leading-text | – | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | fixed words | keyboard focus: outline: --edge-focus solid --focus. 820 px: size: min-height --size-touch. 390 px: size: min-height --size-touch |
| List of the tickets | – | 0 | – | --radius-10 | text --ink; edge --edge solid --line | --text-13, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | none |
| Ticket in a release | – | --space-10 --space-12 | --space-4 --space-12 | – | text --ink | --text-13, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | pointer over: colours: text --ink; ground --tint. pressed: colours: text --ink; ground --tint-pressed |
| Ticket, key | – | 0 | – | – | text --muted | --text-11, --weight-400, --leading-text | – | default | not clickable | not reached | its words | ticket.id | none |
| Ticket title | – | 0 | --space-4 | – | text --ink; ground transparent; edge 0 solid --line | --text-13, --weight-600, --leading-text | – | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | ticket.title | pointer over: underline: underline. pressed: colours: text --accent-pressed; ground transparent; edge 0 solid --line. keyboard focus: outline: --edge-focus solid --focus. 820 px: size: min-height --size-touch. 390 px: size: min-height --size-touch |
| Chip, nothing yet | min-height --size-22 | --space-2 --space-8 | --space-4 | --radius-round | text --grey-ink; ground --grey-bg; edge --edge solid transparent | --text-11, --weight-700, --leading-tight | – | default | not clickable | not reached | its words | fixed words | none |
| Icon button | width --size-28; height --size-28 | 0 | – | --radius-6 | text --ink; ground transparent; edge 0 solid --line | --text-13, --weight-400, --leading-text | – | pointer | at least 44 × 44 px, 44 px high | in reading order | “More for KAN-201” | fixed words | pointer over: colours: text --ink; ground --tint-pressed; edge 0 solid --line. keyboard focus: outline: --edge-focus solid --focus. 820 px: size: width --size-touch; height --size-touch. 390 px: size: width --size-touch; height --size-touch |
| Line, failed | – | --space-8 --space-10 | --space-8 | --radius-8 | text --bad-ink; ground --bad-bg; edge --edge solid --line; edge colour --bad-line | --text-12, --weight-400, --leading-text | – | default | not clickable | not reached | its words (alert) | fixed words | none |

## Part: release.ticket

### States

| State | Enters by | Leaves by | Data | Keyboard |
|---|---|---|---|---|
| `waiting` | it was added, or stopped, or tried once more after it was out | a run of this ticket starts → at_work; click on More → menu; the pointer is over the row → hover; Tab reaches the title → focus; click on Move out → moved_out | release_ticket.state = waiting; board status To do | Tab: the title, then More |
| `at_work` | a run of this ticket started | the run ends well → checking; the run asks a question → asks; the run hits the usage limit → limit; the run fails or is blocked, first or second time → again; the run fails or is blocked for the third time → set_aside; the board is closed, or the release is stopped → waiting; a person cancels this one run → stopped; click on More: Move out is off → refused | release_ticket.state = at_work, attempts; board status In progress | Tab goes through the controls in reading order |
| `checking` | its run ended well | it joins the release branch → in; something is missing, first or second time → missing; the two branches do not fit together → conflict; something is missing for the third time → set_aside; the release is paused → waits; click on More → menu_checking; click on Move out → moved_out | release_ticket.state = checking; board status Review | Tab goes through the controls in reading order |
| `in` | it joined the release branch | none: a joined ticket never goes back; a fault found later is a new ticket | release_ticket.state = in, joined_commit, joined_at; board status Done | Tab goes through the controls in reading order |
| `set_aside` | the third try did not do it | click on Try once more → once_more; click on Leave it → moved_out; click on Accept anyway → accept; Accept anyway, with a reason → accepted | release_ticket.state = set_aside, reason, attempts = 3 | Tab: the title, Try once more, Leave it, Accept anyway |
| `moved_out` | a person moved it out | click on Try once more, or it is added again → waiting | release_ticket.state = moved_out; the board status stays | Tab: the title, then Try once more |

### The seventeen kinds

| Kind | State, or why there is none |
|---|---|
| empty | `release.list.empty` |
| loading | `release.list.loading` |
| normal | `release.ticket.waiting`, `release.ticket.at_work`, `release.ticket.checking`, `release.ticket.in`, `release.ticket.set_aside`, `release.ticket.moved_out` |
| long text | `release.list.long` |
| Vietnamese text | `release.list.vietnamese` |
| many | `release.head.running` |
| too many | `release.list.many` |
| pointer over | `release.row.hover` |
| pressed | `release.row.pressed` |
| keyboard focus | `release.row.focus` |
| disabled with its reason | `release.row.refused` |
| at work | `release.ticket.at_work` |
| done | `release.ticket.in` |
| failed | `release.ticket.set_aside` |
| not connected | `release.list.offline` |
| changed by somebody else meanwhile | `release.list.changed` |
| no right to change | `release.list.no_right` |

### Values

| Element | Size | Padding | Gap | Radius | Colours | Type size, weight, line height | Layer | Cursor | Click area on touch | Tab | Screen reader says | Data field | Changes |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Window | width 100%; max-width --size-panel | 0 | – | --radius-12 | text --ink; ground --surface; edge --edge solid --line | --text-13, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | none |
| Flag of a release | width --size-27; height --size-27 | 0 | – | --radius-6 | text --accent; ground --accent-soft | --text-13, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | none |
| Title of a release | – | 0 | – | – | text --ink | --text-18, --weight-700, --leading-tight | – | default | not clickable | not reached | its words | ticket.title | none |
| Release, second line | – | 0 | – | – | text --muted | --text-13, --weight-400, --leading-text | – | default | not clickable | not reached | its words | release.version, release.branch | none |
| Chip, at work | min-height --size-22 | --space-2 --space-8 | --space-4 | --radius-round | text --work-ink; ground --work-bg; edge --edge solid transparent | --text-11, --weight-700, --leading-tight | – | default | not clickable | not reached | its words | release.state | none |
| Release, count | – | 0 | – | – | text --muted | --text-13, --weight-400, --leading-text | – | default | not clickable | not reached | its words | release_ticket.state | none |
| Button | min-height --size-34 | --space-6 --space-14 | --space-6 | --radius-8 | text --ink; ground --surface; edge --edge solid --line | --text-13, --weight-600, --leading-tight | – | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | fixed words | pointer over: colours: text --ink; ground --tint; edge --edge solid --line. pressed: colours: text --ink; ground --tint-pressed; edge --edge solid --line. keyboard focus: outline: --edge-focus solid --focus. off: colours: text --off-ink; ground --off-bg; edge --edge solid --line; edge colour --line, cursor: default. 820 px: size: min-height --size-touch. 390 px: size: min-height --size-touch |
| Window, inside | – | --space-16 --space-20 | --space-12 | – | text --ink | --text-13, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | 390 px: padding: --space-14 --space-12 |
| List of the tickets | – | 0 | – | --radius-10 | text --ink; edge --edge solid --line | --text-13, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | none |
| Ticket in a release | – | --space-10 --space-12 | --space-4 --space-12 | – | text --ink | --text-13, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | pointer over: colours: text --ink; ground --tint. pressed: colours: text --ink; ground --tint-pressed |
| Ticket, key | – | 0 | – | – | text --muted | --text-11, --weight-400, --leading-text | – | default | not clickable | not reached | its words | ticket.id | none |
| Ticket title | – | 0 | --space-4 | – | text --ink; ground transparent; edge 0 solid --line | --text-13, --weight-600, --leading-text | – | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | ticket.title | pointer over: underline: underline. pressed: colours: text --accent-pressed; ground transparent; edge 0 solid --line. keyboard focus: outline: --edge-focus solid --focus. 820 px: size: min-height --size-touch. 390 px: size: min-height --size-touch |
| Chip, done | min-height --size-22 | --space-2 --space-8 | --space-4 | --radius-round | text --ok-ink; ground --ok-bg; edge --edge solid transparent | --text-11, --weight-700, --leading-tight | – | default | not clickable | not reached | its words | fixed words | none |
| Chip, nothing yet | min-height --size-22 | --space-2 --space-8 | --space-4 | --radius-round | text --grey-ink; ground --grey-bg; edge --edge solid transparent | --text-11, --weight-700, --leading-tight | – | default | not clickable | not reached | its words | fixed words | none |
| Icon button | width --size-28; height --size-28 | 0 | – | --radius-6 | text --ink; ground transparent; edge 0 solid --line | --text-13, --weight-400, --leading-text | – | pointer | at least 44 × 44 px, 44 px high | in reading order | “More for KAN-207” | fixed words | pointer over: colours: text --ink; ground --tint-pressed; edge 0 solid --line. keyboard focus: outline: --edge-focus solid --focus. 820 px: size: width --size-touch; height --size-touch. 390 px: size: width --size-touch; height --size-touch |
| Chip, needs you | min-height --size-22 | --space-2 --space-8 | --space-4 | --radius-round | text --warn-ink; ground --warn-bg; edge --edge solid transparent | --text-11, --weight-700, --leading-tight | – | default | not clickable | not reached | its words | fixed words | none |
| Missing list | – | 0 | – | – | text --body | --text-12, --weight-400, --leading-text | – | default | not clickable | not reached | its words | release_ticket.reason | none |
| Button, small | min-height --size-28 | --space-4 --space-10 | --space-6 | --radius-8 | text --muted; ground --surface; edge --edge solid --line | --text-12, --weight-600, --leading-tight | – | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | fixed words | pointer over: colours: text --muted; ground --tint; edge --edge solid --line. pressed: colours: text --muted; ground --tint-pressed; edge --edge solid --line. keyboard focus: outline: --edge-focus solid --focus. off: colours: text --off-ink; ground --off-bg; edge --edge solid --line; edge colour --line, cursor: default. 820 px: size: min-height --size-touch. 390 px: size: min-height --size-touch |

## Part: release.row

### States

| State | Enters by | Leaves by | Data | Keyboard |
|---|---|---|---|---|
| `hover` | the pointer is over a row | the pointer leaves → waiting; the button goes down on the title → pressed | none: only what the pointer or the keyboard does | Tab goes through the controls in reading order |
| `pressed` | the button is down on the title | the button comes up: the ticket opens over the list → waiting | none: only what the pointer or the keyboard does | Tab goes through the controls in reading order |
| `focus` | Tab reaches the title of a ticket | Tab goes on → waiting | none: only what the pointer or the keyboard does | Enter opens the ticket |
| `menu` | click on More of a waiting ticket | Esc, or a click beside it → waiting; click on Move out → moved_out; click on Move out, and the server says no → action_failed | none: only what the pointer or the keyboard does | Move out has the focus; the arrow keys go through the menu; Esc closes it and the focus goes back to More |
| `menu_checking` | click on More of a ticket that is checked | Esc, or a click beside it → checking; click on Move out → moved_out; Accept anyway, with a reason in the window of release.ask.accept → accepted | none: only what the pointer or the keyboard does | Accept anyway has the focus; the arrow keys go through the menu; Esc closes it and the focus goes back to More |
| `refused` | click on More of a ticket at work | Esc, or a click beside it → at_work | 409 of POST …/move-out | Move out is reached and says why it is off |
| `action_failed` | the server could not move it out | click on Try again → moved_out | error detail | Try again has the focus |
| `asks` | its run asked a question | it is answered → at_work; click on Answer → open | an open ai_question of the ticket; not counted as a try | Tab goes through the controls in reading order |
| `limit` | its run hit the usage limit | the limit is over → at_work | ai_run.state = limited; not counted as a try | Tab goes through the controls in reading order |
| `again` | its run failed or was blocked | the run ends well → checking; the run fails or is blocked for the third time → set_aside | attempts = 2, reason | Tab goes through the controls in reading order |
| `missing` | something was missing when it wanted to join | the run ends well → checking; the run fails or is blocked for the third time → set_aside | attempts = 2, reason = the list missing[] | Tab goes through the controls in reading order |
| `conflict` | the release branch and its branch change the same lines | the run ends well → checking | attempts = 2, reason = the names of the files | Tab goes through the controls in reading order |
| `waits` | it is checked while the release is paused | the release goes on → checking | release.state = paused | Tab goes through the controls in reading order |
| `stopped` | a person cancelled its run | click on Try once more → once_more; click on Leave it → moved_out; click on Accept anyway → accept | state = set_aside, reason = Stopped by you | Tab goes through the controls in reading order |
| `once_more` | click on Try once more | the run ends well → checking; the run fails or is blocked again → set_aside | attempts = 4: one more, given by a person | Tab goes through the controls in reading order |
| `accepted` | a person accepted it without the checks | none: a joined ticket never goes back; a fault found later is a new ticket | state = in, reason of the person | Tab goes through the controls in reading order |
| `deleted` | a ticket that had joined is deleted | none: a joined ticket never goes back; a fault found later is a new ticket | release_ticket.ticket_id of a deleted ticket | Tab goes through the controls in reading order |

### The seventeen kinds

| Kind | State, or why there is none |
|---|---|
| empty | none: a row is a ticket |
| loading | `release.list.loading` |
| normal | `release.ticket.waiting` |
| long text | `release.row.missing`, `release.row.conflict` |
| Vietnamese text | `release.list.vietnamese` |
| many | `release.head.running` |
| too many | `release.list.many` |
| pointer over | `release.row.hover` |
| pressed | `release.row.pressed` |
| keyboard focus | `release.row.focus` |
| disabled with its reason | `release.row.refused` |
| at work | `release.row.once_more`, `release.row.asks`, `release.row.limit`, `release.row.again`, `release.row.missing` |
| done | `release.row.accepted`, `release.row.deleted` |
| failed | `release.row.conflict`, `release.row.stopped`, `release.row.action_failed` |
| not connected | `release.list.offline` |
| changed by somebody else meanwhile | `release.list.changed` |
| no right to change | `release.list.no_right` |

### Values

| Element | Size | Padding | Gap | Radius | Colours | Type size, weight, line height | Layer | Cursor | Click area on touch | Tab | Screen reader says | Data field | Changes |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Window | width 100%; max-width --size-panel | 0 | – | --radius-12 | text --ink; ground --surface; edge --edge solid --line | --text-13, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | none |
| Flag of a release | width --size-27; height --size-27 | 0 | – | --radius-6 | text --accent; ground --accent-soft | --text-13, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | none |
| Title of a release | – | 0 | – | – | text --ink | --text-18, --weight-700, --leading-tight | – | default | not clickable | not reached | its words | ticket.title | none |
| Release, second line | – | 0 | – | – | text --muted | --text-13, --weight-400, --leading-text | – | default | not clickable | not reached | its words | release.version, release.branch | none |
| Chip, at work | min-height --size-22 | --space-2 --space-8 | --space-4 | --radius-round | text --work-ink; ground --work-bg; edge --edge solid transparent | --text-11, --weight-700, --leading-tight | – | default | not clickable | not reached | its words | release.state | none |
| Release, count | – | 0 | – | – | text --muted | --text-13, --weight-400, --leading-text | – | default | not clickable | not reached | its words | release_ticket.state | none |
| Button | min-height --size-34 | --space-6 --space-14 | --space-6 | --radius-8 | text --ink; ground --surface; edge --edge solid --line | --text-13, --weight-600, --leading-tight | – | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | fixed words | pointer over: colours: text --ink; ground --tint; edge --edge solid --line. pressed: colours: text --ink; ground --tint-pressed; edge --edge solid --line. keyboard focus: outline: --edge-focus solid --focus. off: colours: text --off-ink; ground --off-bg; edge --edge solid --line; edge colour --line, cursor: default. 820 px: size: min-height --size-touch. 390 px: size: min-height --size-touch |
| Window, inside | – | --space-16 --space-20 | --space-12 | – | text --ink | --text-13, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | 390 px: padding: --space-14 --space-12 |
| List of the tickets | – | 0 | – | --radius-10 | text --ink; edge --edge solid --line | --text-13, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | none |
| Ticket in a release | – | --space-10 --space-12 | --space-4 --space-12 | – | text --ink | --text-13, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | pointer over: colours: text --ink; ground --tint. pressed: colours: text --ink; ground --tint-pressed |
| Ticket, key | – | 0 | – | – | text --muted | --text-11, --weight-400, --leading-text | – | default | not clickable | not reached | its words | ticket.id | none |
| Ticket title | – | 0 | --space-4 | – | text --ink; ground transparent; edge 0 solid --line | --text-13, --weight-600, --leading-text | – | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | ticket.title | pointer over: underline: underline. pressed: colours: text --accent-pressed; ground transparent; edge 0 solid --line. keyboard focus: outline: --edge-focus solid --focus. 820 px: size: min-height --size-touch. 390 px: size: min-height --size-touch |
| Chip, done | min-height --size-22 | --space-2 --space-8 | --space-4 | --radius-round | text --ok-ink; ground --ok-bg; edge --edge solid transparent | --text-11, --weight-700, --leading-tight | – | default | not clickable | not reached | its words | fixed words | none |
| Chip, nothing yet | min-height --size-22 | --space-2 --space-8 | --space-4 | --radius-round | text --grey-ink; ground --grey-bg; edge --edge solid transparent | --text-11, --weight-700, --leading-tight | – | default | not clickable | not reached | its words | fixed words | none |
| Icon button | width --size-28; height --size-28 | 0 | – | --radius-6 | text --ink; ground transparent; edge 0 solid --line | --text-13, --weight-400, --leading-text | – | pointer | at least 44 × 44 px, 44 px high | in reading order | “More for KAN-207” | fixed words | pointer over: colours: text --ink; ground --tint-pressed; edge 0 solid --line. keyboard focus: outline: --edge-focus solid --focus. 820 px: size: width --size-touch; height --size-touch. 390 px: size: width --size-touch; height --size-touch |
| Menu | width --size-menu | --space-4 | – | --radius-12 | text --body; ground --surface; edge --edge solid --line; shadow --shadow-pop | --text-12, --weight-400, --leading-text | --layer-menu | default | not clickable | not reached | its words (menu) | fixed words | none |
| Menu, row | width 100%; min-height --size-34 | --space-6 --space-10 | – | --radius-6 | text --ink; ground transparent; edge 0 solid --line | --text-13, --weight-400, --leading-text | – | pointer | at least 44 × 44 px, 54 px high | in reading order | its words (menuitem) | fixed words | pointer over: colours: text --ink; ground --tint; edge 0 solid --line. keyboard focus: outline: --edge-focus solid --focus. off: colours: text --off-ink; ground transparent; edge 0 solid --line, cursor: default. 820 px: size: width 100%; min-height --size-touch. 390 px: size: width 100%; min-height --size-touch |
| Menu, second line | – | 0 | – | – | text --muted | --text-11, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | none |
| Line, failed | – | --space-8 --space-10 | --space-8 | --radius-8 | text --bad-ink; ground --bad-bg; edge --edge solid --line; edge colour --bad-line | --text-12, --weight-400, --leading-text | – | default | not clickable | not reached | its words (alert) | fixed words | none |
| Link | – | 0 | --space-4 | – | text --bad-ink; ground transparent; edge 0 solid --line | --text-12, --weight-600, --leading-text | – | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | fixed words | keyboard focus: outline: --edge-focus solid --focus. 820 px: size: min-height --size-touch. 390 px: size: min-height --size-touch |
| Chip, needs you | min-height --size-22 | --space-2 --space-8 | --space-4 | --radius-round | text --warn-ink; ground --warn-bg; edge --edge solid transparent | --text-11, --weight-700, --leading-tight | – | default | not clickable | not reached | its words | ai_question.state, release.state | none |
| Button, small | min-height --size-28 | --space-4 --space-10 | --space-6 | --radius-8 | text --muted; ground --surface; edge --edge solid --line | --text-12, --weight-600, --leading-tight | – | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | fixed words | pointer over: colours: text --muted; ground --tint; edge --edge solid --line. pressed: colours: text --muted; ground --tint-pressed; edge --edge solid --line. keyboard focus: outline: --edge-focus solid --focus. off: colours: text --off-ink; ground --off-bg; edge --edge solid --line; edge colour --line, cursor: default. 820 px: size: min-height --size-touch. 390 px: size: min-height --size-touch |
| Missing list | – | 0 | – | – | text --body | --text-12, --weight-400, --leading-text | – | default | not clickable | not reached | its words | release_ticket.reason | none |

## Part: release.list

### States

| State | Enters by | Leaves by | Data | Keyboard |
|---|---|---|---|---|
| `empty` | the release has no ticket yet | click on Add ticket → add; a ticket is added → draft | release_ticket: 0 rows | Tab goes through the controls in reading order |
| `loading` | the release opens on a slow connection | the release arrives → running; no answer → load_failed | no answer yet | Tab goes through the controls in reading order |
| `load_failed` | the release could not be read | click on Try again → loading | error | Try again has the focus |
| `long` | a release with very long names is open | the names are made shorter → running | release.version, ticket.title | Tab goes through the controls in reading order |
| `vietnamese` | a release with Vietnamese titles is open | the names are changed → running | ticket.title | Tab goes through the controls in reading order |
| `many` | a release with 40 tickets is open | 29 are moved out and deleted → running | 40 rows, in the order of release_ticket.position | Tab goes through the controls in reading order |
| `offline` | the connection is lost | the connection is back → running | the last answer, kept | the buttons are reached and say why they are off |
| `changed` | another person added a ticket while the list is open | KAN-212 is moved out and deleted → running | event release.changed | the focus stays where it was |
| `no_right` | a person who may only read opens the release | the person gets write access → running | the write access of the member | Tab goes through the controls in reading order |

### The seventeen kinds

| Kind | State, or why there is none |
|---|---|
| empty | `release.list.empty` |
| loading | `release.list.loading` |
| normal | `release.head.running` |
| long text | `release.list.long` |
| Vietnamese text | `release.list.vietnamese` |
| many | `release.head.running` |
| too many | `release.list.many` |
| pointer over | `release.row.hover` |
| pressed | `release.row.pressed` |
| keyboard focus | `release.row.focus` |
| disabled with its reason | `release.list.no_right` |
| at work | `release.head.running` |
| done | `release.head.ready` |
| failed | `release.list.load_failed` |
| not connected | `release.list.offline` |
| changed by somebody else meanwhile | `release.list.changed` |
| no right to change | `release.list.no_right` |

### Values

| Element | Size | Padding | Gap | Radius | Colours | Type size, weight, line height | Layer | Cursor | Click area on touch | Tab | Screen reader says | Data field | Changes |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Window | width 100%; max-width --size-panel | 0 | – | --radius-12 | text --ink; ground --surface; edge --edge solid --line | --text-13, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | none |
| Flag of a release | width --size-27; height --size-27 | 0 | – | --radius-6 | text --accent; ground --accent-soft | --text-13, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | none |
| Title of a release | – | 0 | – | – | text --ink | --text-18, --weight-700, --leading-tight | – | default | not clickable | not reached | its words | ticket.title | none |
| Release, second line | – | 0 | – | – | text --muted | --text-13, --weight-400, --leading-text | – | default | not clickable | not reached | its words | release.version, release.branch | none |
| Chip, plain | min-height --size-22 | --space-2 --space-8 | --space-4 | --radius-round | text --body; ground --surface; edge --edge solid transparent; edge colour --line | --text-11, --weight-700, --leading-tight | – | default | not clickable | not reached | its words | release.state | none |
| Release, count | – | 0 | – | – | text --muted | --text-13, --weight-400, --leading-text | – | default | not clickable | not reached | its words | release_ticket.state | none |
| Button, main | min-height --size-34 | --space-6 --space-14 | --space-6 | --radius-8 | text --ink; ground --accent; edge --edge solid --line; edge colour --accent | --text-13, --weight-600, --leading-tight | – | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | fixed words | pointer over: colours: text --ink; ground --accent-hover; edge --edge solid --line; edge colour --accent-hover. pressed: colours: text --ink; ground --accent-pressed; edge --edge solid --line; edge colour --accent-pressed. keyboard focus: outline: --edge-focus solid --focus. off: colours: text --off-ink; ground --off-bg; edge --edge solid --line; edge colour --line, cursor: default. 820 px: size: min-height --size-touch. 390 px: size: min-height --size-touch |
| Button | min-height --size-34 | --space-6 --space-14 | --space-6 | --radius-8 | text --ink; ground --surface; edge --edge solid --line | --text-13, --weight-600, --leading-tight | – | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | fixed words | pointer over: colours: text --ink; ground --tint; edge --edge solid --line. pressed: colours: text --ink; ground --tint-pressed; edge --edge solid --line. keyboard focus: outline: --edge-focus solid --focus. off: colours: text --off-ink; ground --off-bg; edge --edge solid --line; edge colour --line, cursor: default. 820 px: size: min-height --size-touch. 390 px: size: min-height --size-touch |
| Window, inside | – | --space-16 --space-20 | --space-12 | – | text --ink | --text-13, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | 390 px: padding: --space-14 --space-12 |
| Empty line | – | 0 | --space-8 | – | text --muted | --text-13, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | none |
| Loading bar | width 80%; height --size-11 | 0 | – | --radius-6 | text --ink; ground --line-soft | --text-13, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | none |
| Line, failed | – | --space-8 --space-10 | --space-8 | --radius-8 | text --bad-ink; ground --bad-bg; edge --edge solid --line; edge colour --bad-line | --text-12, --weight-400, --leading-text | – | default | not clickable | not reached | its words (alert) | fixed words | none |
| Link | – | 0 | --space-4 | – | text --bad-ink; ground transparent; edge 0 solid --line | --text-12, --weight-600, --leading-text | – | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | fixed words | keyboard focus: outline: --edge-focus solid --focus. 820 px: size: min-height --size-touch. 390 px: size: min-height --size-touch |
| Chip, at work | min-height --size-22 | --space-2 --space-8 | --space-4 | --radius-round | text --work-ink; ground --work-bg; edge --edge solid transparent | --text-11, --weight-700, --leading-tight | – | default | not clickable | not reached | its words | release.state | none |
| List of the tickets | – | 0 | – | --radius-10 | text --ink; edge --edge solid --line | --text-13, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | none |
| Ticket in a release | – | --space-10 --space-12 | --space-4 --space-12 | – | text --ink | --text-13, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | pointer over: colours: text --ink; ground --tint. pressed: colours: text --ink; ground --tint-pressed |
| Ticket, key | – | 0 | – | – | text --muted | --text-11, --weight-400, --leading-text | – | default | not clickable | not reached | its words | ticket.id | none |
| Ticket title | – | 0 | --space-4 | – | text --ink; ground transparent; edge 0 solid --line | --text-13, --weight-600, --leading-text | – | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | ticket.title | pointer over: underline: underline. pressed: colours: text --accent-pressed; ground transparent; edge 0 solid --line. keyboard focus: outline: --edge-focus solid --focus. 820 px: size: min-height --size-touch. 390 px: size: min-height --size-touch |
| Chip, done | min-height --size-22 | --space-2 --space-8 | --space-4 | --radius-round | text --ok-ink; ground --ok-bg; edge --edge solid transparent | --text-11, --weight-700, --leading-tight | – | default | not clickable | not reached | its words | fixed words | none |
| Chip, needs you | min-height --size-22 | --space-2 --space-8 | --space-4 | --radius-round | text --warn-ink; ground --warn-bg; edge --edge solid transparent | --text-11, --weight-700, --leading-tight | – | default | not clickable | not reached | its words | fixed words | none |
| Button, small | min-height --size-28 | --space-4 --space-10 | --space-6 | --radius-8 | text --muted; ground --surface; edge --edge solid --line | --text-12, --weight-600, --leading-tight | – | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | fixed words | pointer over: colours: text --muted; ground --tint; edge --edge solid --line. pressed: colours: text --muted; ground --tint-pressed; edge --edge solid --line. keyboard focus: outline: --edge-focus solid --focus. off: colours: text --off-ink; ground --off-bg; edge --edge solid --line; edge colour --line, cursor: default. 820 px: size: min-height --size-touch. 390 px: size: min-height --size-touch |
| Icon button | width --size-28; height --size-28 | 0 | – | --radius-6 | text --ink; ground transparent; edge 0 solid --line | --text-13, --weight-400, --leading-text | – | pointer | at least 44 × 44 px, 44 px high | in reading order | “More for KAN-208” | fixed words | pointer over: colours: text --ink; ground --tint-pressed; edge 0 solid --line. keyboard focus: outline: --edge-focus solid --focus. 820 px: size: width --size-touch; height --size-touch. 390 px: size: width --size-touch; height --size-touch |
| Chip, nothing yet | min-height --size-22 | --space-2 --space-8 | --space-4 | --radius-round | text --grey-ink; ground --grey-bg; edge --edge solid transparent | --text-11, --weight-700, --leading-tight | – | default | not clickable | not reached | its words | fixed words | none |
| Line, needs you | – | --space-8 --space-10 | --space-8 | --radius-8 | text --warn-ink; ground --warn-bg; edge --edge solid --line; edge colour --warn-line | --text-12, --weight-400, --leading-text | – | default | not clickable | not reached | its words (status) | fixed words | none |
| Line, plain | – | --space-8 --space-10 | --space-8 | --radius-8 | text --body; ground --surface-quiet; edge --edge solid --line | --text-12, --weight-400, --leading-text | – | default | not clickable | not reached | its words (status) | fixed words | none |

## Part: release.ask

### States

| State | Enters by | Leaves by | Data | Keyboard |
|---|---|---|---|---|
| `no_checks` | click on Approve when every check is skipped | click on Approve anyway → running; click on Cancel, or Esc → draft | ops.commands = {} or all in ops.checks_off | Cancel has the focus; Esc closes |
| `close` | click on Close | click on Close the release → closed; click on Keep it, or Esc → running | POST …/close | Keep it has the focus; Esc closes the window |
| `add` | click on Add ticket | click on a ticket → changed; no ticket has these letters → add_none; click on Cancel, or Esc → running | POST …/tickets; tickets of the project without an open release | the field has the focus; the arrow keys go through the list, Enter adds |
| `add_none` | no ticket has the letters in the field | the field is cleared → add; click on Cancel, or Esc → running | 0 rows | the focus stays in the field |
| `accept` | click on Accept anyway | a reason is written → accept_ready; click on Cancel, or Esc → set_aside | POST …/tickets/{key}/join with accept and a reason | the field has the focus; Esc closes |
| `accept_ready` | a reason is written | click on Accept anyway → accepted; the two branches do not fit together → accept_conflict; click on Cancel, or Esc → set_aside | reason | Enter in the field does not send; Tab, then Enter on Accept anyway |
| `accept_conflict` | it was accepted, and the two branches change the same lines | click on Cancel, or Esc → set_aside | 409, the names of the files | the line is read out; the focus goes to Cancel |

### The seventeen kinds

| Kind | State, or why there is none |
|---|---|
| empty | `release.ask.add_none`, `release.ask.accept` |
| loading | none: the tickets of the project are already on the page |
| normal | `release.ask.close`, `release.ask.add`, `release.ask.accept_ready`, `release.ask.no_checks` |
| long text | `release.ask.add` |
| Vietnamese text | `release.list.vietnamese` |
| many | `release.ask.add` |
| too many | none: the list in the window scrolls after eight rows |
| pointer over | none: its rows are the option of the app: question.card.hover |
| pressed | none: its rows are the option of the app: question.card.pressed |
| keyboard focus | `release.ask.accept` |
| disabled with its reason | `release.ask.accept`, `release.ask.add` |
| at work | none: the answer takes less than a second; the window stays until it is there |
| done | `release.head.closed`, `release.row.accepted` |
| failed | `release.ask.accept_conflict` |
| not connected | `release.list.offline` |
| changed by somebody else meanwhile | `release.ask.accept_conflict` |
| no right to change | none: the window does not open: list.no_right |

### Values

| Element | Size | Padding | Gap | Radius | Colours | Type size, weight, line height | Layer | Cursor | Click area on touch | Tab | Screen reader says | Data field | Changes |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Window | width 100%; max-width --size-panel | 0 | – | --radius-12 | text --ink; ground --surface; edge --edge solid --line | --text-13, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | none |
| Flag of a release | width --size-27; height --size-27 | 0 | – | --radius-6 | text --accent; ground --accent-soft | --text-13, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | none |
| Title of a release | – | 0 | – | – | text --ink | --text-18, --weight-700, --leading-tight | – | default | not clickable | not reached | its words | ticket.title | none |
| Release, second line | – | 0 | – | – | text --muted | --text-13, --weight-400, --leading-text | – | default | not clickable | not reached | its words | release.version, release.branch | none |
| Chip, plain | min-height --size-22 | --space-2 --space-8 | --space-4 | --radius-round | text --body; ground --surface; edge --edge solid transparent; edge colour --line | --text-11, --weight-700, --leading-tight | – | default | not clickable | not reached | its words | release.state | none |
| Release, count | – | 0 | – | – | text --muted | --text-13, --weight-400, --leading-text | – | default | not clickable | not reached | its words | release_ticket.state | none |
| Button, main | min-height --size-34 | --space-6 --space-14 | --space-6 | --radius-8 | text --ink; ground --accent; edge --edge solid --line; edge colour --accent | --text-13, --weight-600, --leading-tight | – | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | fixed words | pointer over: colours: text --ink; ground --accent-hover; edge --edge solid --line; edge colour --accent-hover. pressed: colours: text --ink; ground --accent-pressed; edge --edge solid --line; edge colour --accent-pressed. keyboard focus: outline: --edge-focus solid --focus. off: colours: text --off-ink; ground --off-bg; edge --edge solid --line; edge colour --line, cursor: default. 820 px: size: min-height --size-touch. 390 px: size: min-height --size-touch |
| Button | min-height --size-34 | --space-6 --space-14 | --space-6 | --radius-8 | text --ink; ground --surface; edge --edge solid --line | --text-13, --weight-600, --leading-tight | – | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | fixed words | pointer over: colours: text --ink; ground --tint; edge --edge solid --line. pressed: colours: text --ink; ground --tint-pressed; edge --edge solid --line. keyboard focus: outline: --edge-focus solid --focus. off: colours: text --off-ink; ground --off-bg; edge --edge solid --line; edge colour --line, cursor: default. 820 px: size: min-height --size-touch. 390 px: size: min-height --size-touch |
| Window, inside | – | --space-16 --space-20 | --space-12 | – | text --ink | --text-13, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | 390 px: padding: --space-14 --space-12 |
| List of the tickets | – | 0 | – | --radius-10 | text --ink; edge --edge solid --line | --text-13, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | none |
| Ticket in a release | – | --space-10 --space-12 | --space-4 --space-12 | – | text --ink | --text-13, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | pointer over: colours: text --ink; ground --tint. pressed: colours: text --ink; ground --tint-pressed |
| Ticket, key | – | 0 | – | – | text --muted | --text-11, --weight-400, --leading-text | – | default | not clickable | not reached | its words | ticket.id | none |
| Ticket title | – | 0 | --space-4 | – | text --ink; ground transparent; edge 0 solid --line | --text-13, --weight-600, --leading-text | – | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | ticket.title | pointer over: underline: underline. pressed: colours: text --accent-pressed; ground transparent; edge 0 solid --line. keyboard focus: outline: --edge-focus solid --focus. 820 px: size: min-height --size-touch. 390 px: size: min-height --size-touch |
| Chip, nothing yet | min-height --size-22 | --space-2 --space-8 | --space-4 | --radius-round | text --grey-ink; ground --grey-bg; edge --edge solid transparent | --text-11, --weight-700, --leading-tight | – | default | not clickable | not reached | its words | fixed words | none |
| Icon button | width --size-28; height --size-28 | 0 | – | --radius-6 | text --ink; ground transparent; edge 0 solid --line | --text-13, --weight-400, --leading-text | – | pointer | at least 44 × 44 px, 44 px high | in reading order | “More for KAN-201” | fixed words | pointer over: colours: text --ink; ground --tint-pressed; edge 0 solid --line. keyboard focus: outline: --edge-focus solid --focus. 820 px: size: width --size-touch; height --size-touch. 390 px: size: width --size-touch; height --size-touch |
| Dialog | width --size-dialog; max-width 100% | --space-20 | --space-14 | --radius-12 | text --ink; ground --surface; edge --edge solid --line; shadow --shadow-pop | --text-13, --weight-400, --leading-text | – | default | not clickable | not reached | “Approve without checks?” (dialog) | fixed words | none |
| Link | – | 0 | --space-4 | – | text --ink; ground transparent; edge 0 solid --line | --text-12, --weight-600, --leading-text | – | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | fixed words | pointer over: colours: text --accent-hover; ground transparent; edge 0 solid --line. pressed: colours: text --accent-pressed; ground transparent; edge 0 solid --line. keyboard focus: outline: --edge-focus solid --focus. 820 px: size: min-height --size-touch. 390 px: size: min-height --size-touch |
| Chip, at work | min-height --size-22 | --space-2 --space-8 | --space-4 | --radius-round | text --work-ink; ground --work-bg; edge --edge solid transparent | --text-11, --weight-700, --leading-tight | – | default | not clickable | not reached | its words | release.state | none |
| Chip, done | min-height --size-22 | --space-2 --space-8 | --space-4 | --radius-round | text --ok-ink; ground --ok-bg; edge --edge solid transparent | --text-11, --weight-700, --leading-tight | – | default | not clickable | not reached | its words | fixed words | none |
| Chip, needs you | min-height --size-22 | --space-2 --space-8 | --space-4 | --radius-round | text --warn-ink; ground --warn-bg; edge --edge solid transparent | --text-11, --weight-700, --leading-tight | – | default | not clickable | not reached | its words | fixed words | none |
| Button, small | min-height --size-28 | --space-4 --space-10 | --space-6 | --radius-8 | text --muted; ground --surface; edge --edge solid --line | --text-12, --weight-600, --leading-tight | – | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | fixed words | pointer over: colours: text --muted; ground --tint; edge --edge solid --line. pressed: colours: text --muted; ground --tint-pressed; edge --edge solid --line. keyboard focus: outline: --edge-focus solid --focus. off: colours: text --off-ink; ground --off-bg; edge --edge solid --line; edge colour --line, cursor: default. 820 px: size: min-height --size-touch. 390 px: size: min-height --size-touch |
| Field | width 100%; min-height --size-34 | --space-6 --space-10 | – | --radius-8 | text --ink; ground --surface; edge --edge solid --line-strong | --text-13, --weight-600, --leading-text | – | default | at least 44 × 44 px, 44 px high | in reading order | the words of its label | fixed words | keyboard focus: outline: --edge-focus solid --focus. 820 px: size: width 100%; min-height --size-touch. 390 px: size: width 100%; min-height --size-touch |
| Option | width 100%; min-height --size-touch | --space-10 --space-12 | --space-12 | --radius-10 | text --ink; ground --surface; edge --edge solid --line | --text-13, --weight-400, --leading-text | – | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | ticket.id, ticket.title | pointer over: colours: text --ink; ground --tint; edge --edge solid --line; edge colour --accent. pressed: colours: text --ink; ground --accent-soft; edge --edge solid --line; edge colour --accent. keyboard focus: outline: --edge-focus solid --focus. chosen: colours: text --ink; ground --accent-soft; edge --edge solid --line; edge colour --accent, cursor: default. off: colours: text --ink; ground --off-bg; edge --edge solid --line; edge colour --line, cursor: default |
| Missing list | – | 0 | – | – | text --body | --text-12, --weight-400, --leading-text | – | default | not clickable | not reached | its words | release_ticket.reason | none |
| Field, long | width 100%; min-height --size-72 | --space-6 --space-10 | – | --radius-8 | text --ink; ground --surface; edge --edge solid --line-strong | --text-13, --weight-600, --leading-text | – | default | at least 44 × 44 px, 52 px high | in reading order | the words of its label | release_ticket.reason | keyboard focus: outline: --edge-focus solid --focus. 820 px: size: width 100%; min-height --size-touch. 390 px: size: width 100%; min-height --size-touch |
| Line, failed | – | --space-8 --space-10 | --space-8 | --radius-8 | text --bad-ink; ground --bad-bg; edge --edge solid --line; edge colour --bad-line | --text-12, --weight-400, --leading-text | – | default | not clickable | not reached | its words (alert) | fixed words | none |

## Part: release.new

### States

| State | Enters by | Leaves by | Data | Keyboard |
|---|---|---|---|---|
| `form` | the type Release is picked in New ticket | a version is written → filled | ticket.type = release | the field Version has the focus |
| `filled` | a version is written | click on Create → empty; another open release has this version → taken; the version is cleared → form | release.version, release.branch | Tab goes through the controls in reading order |
| `taken` | click on Create, and another open release has this version | another version is written → filled | 409 of POST /api/releases | the focus goes back to the field Version |

### The seventeen kinds

| Kind | State, or why there is none |
|---|---|
| empty | `release.new.form` |
| loading | none: the window needs nothing from the server |
| normal | `release.new.filled` |
| long text | `release.list.long` |
| Vietnamese text | `release.list.vietnamese` |
| many | none: one release at a time |
| too many | none: one release at a time |
| pointer over | none: the button of the app: checks.panel.button_hover |
| pressed | none: the button of the app: checks.panel.button_pressed |
| keyboard focus | `release.new.form` |
| disabled with its reason | `release.new.form` |
| at work | none: the answer takes less than a second; the window stays until it is there |
| done | `release.list.empty` |
| failed | `release.new.taken` |
| not connected | none: New ticket behaves as today |
| changed by somebody else meanwhile | `release.new.taken` |
| no right to change | none: New ticket is not there for a person who may only read, as today |

### Values

| Element | Size | Padding | Gap | Radius | Colours | Type size, weight, line height | Layer | Cursor | Click area on touch | Tab | Screen reader says | Data field | Changes |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Window | width 100%; max-width --size-column | 0 | – | --radius-12 | text --ink; ground --surface; edge --edge solid --line | --text-13, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | none |
| Window, inside | – | --space-16 --space-20 | --space-12 | – | text --ink | --text-13, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | 390 px: padding: --space-14 --space-12 |
| Field | width 100%; min-height --size-34 | --space-6 --space-10 | – | --radius-8 | text --ink; ground --surface; edge --edge solid --line-strong | --text-13, --weight-600, --leading-text | – | default | at least 44 × 44 px, 44 px high | in reading order | the words of its label | ticket.title, release.version | keyboard focus: outline: --edge-focus solid --focus. 820 px: size: width 100%; min-height --size-touch. 390 px: size: width 100%; min-height --size-touch |
| Button | min-height --size-34 | --space-6 --space-14 | --space-6 | --radius-8 | text --ink; ground --surface; edge --edge solid --line | --text-13, --weight-600, --leading-tight | – | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | fixed words | pointer over: colours: text --ink; ground --tint; edge --edge solid --line. pressed: colours: text --ink; ground --tint-pressed; edge --edge solid --line. keyboard focus: outline: --edge-focus solid --focus. off: colours: text --off-ink; ground --off-bg; edge --edge solid --line; edge colour --line, cursor: default. 820 px: size: min-height --size-touch. 390 px: size: min-height --size-touch |
| Button, main | min-height --size-34 | --space-6 --space-14 | --space-6 | --radius-8 | text --ink; ground --accent; edge --edge solid --line; edge colour --accent | --text-13, --weight-600, --leading-tight | – | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | fixed words | pointer over: colours: text --ink; ground --accent-hover; edge --edge solid --line; edge colour --accent-hover. pressed: colours: text --ink; ground --accent-pressed; edge --edge solid --line; edge colour --accent-pressed. keyboard focus: outline: --edge-focus solid --focus. off: colours: text --off-ink; ground --off-bg; edge --edge solid --line; edge colour --line, cursor: default. 820 px: size: min-height --size-touch. 390 px: size: min-height --size-touch |
| Line, failed | – | --space-8 --space-10 | --space-8 | --radius-8 | text --bad-ink; ground --bad-bg; edge --edge solid --line; edge colour --bad-line | --text-12, --weight-400, --leading-text | – | default | not clickable | not reached | its words (alert) | fixed words | none |
