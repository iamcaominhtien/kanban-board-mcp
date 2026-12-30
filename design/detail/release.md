# A release and its tickets (A6)

Built by #494 (A6). Boards: `AutoRelease` for the words, `AutoFlow`. The big page of `AutoRelease` comes with A10b; here is the plain list.

How to read this page: open `release.html` in a browser, no server or network needed; `release.html?state=<id>` shows one state. `README.md` says how the pages, the lists and the names fit together, and what wins when two texts differ. The tables below are read from the page itself, so the page and its table cannot differ.

## Decided here

| What | Decided | The other choice, and why not |
|---|---|---|
| “Accept anyway” | One name everywhere: on the row, in the window, on the question of the board (`question.card.from_board`) and on the set-aside card of the release page | “Accept as it is”, as `AutoRelease` draws it: two names for one action |
| Buttons of a ticket | Set aside and moved out: in the row. Waiting, at work and checking: behind More | All in the row: eleven rows with two buttons nobody needs |
| Move out while it is at work | In the menu, off, with “Stop the run first” | Not in the menu: then nobody learns how |
| Accept anyway | Asks for a reason first, and names what is missing | At once: the reason is kept and shown (#494, step 9) |
| The line of a ticket that was tried three times | “Three tries did not do it. This is still missing:” | “Sent back twice…” (on `AutoRelease`): the third try failed too, so two is not what the person sees |
| A ticket that was sent back | Shows the list until its run ends | Only the number: the person cannot see why |
| Forty tickets | All in one list, the page scrolls | Pages: the count above already says how it stands |
| The type “Release” | A flag, new; the other icons are those of the app | - |
| “Leave it” | For a ticket that is set aside; it is the same as Move out, and the line under it says so. It works while the release is paused; Try once more and Accept anyway are off then, with “The release is paused” | “Leave it for 5.13” (on `AutoRelease`): the next version is not known here |
| Words of a ticket | Waiting; At work, try 1 of 3; Checking; In; Set aside, needs you; Moved out; “In, you accepted it”; in a closed release “Not in it” for all that had not joined | The step of the team (“QA, 4 of 6”, on `AutoRelease`): only A10b has it |
| Joining after Accept anyway | “Joining, you accepted it”: the checks may run for minutes. It is still `set_aside` or `checking` on the server; in a paused release “You accepted it. It joins when the release goes on.” | “In” at once: #494 calls “In” for a ticket whose code is not there misleading |
| Button Go on | On every paused release, built with this list (A6): the table of #494 has “Go on, by a person”, and a release also pauses by itself. #497 (A8) finds it there. After a change of the goal it is Approve instead; with nothing left it is off, “Add a ticket first” | With #497: until then a release that paused itself would be stuck |
| Buttons Pause, Stop and Go | Not here: Pause and Stop come with #497 (A8), Go with #499 (A10a). What they lead to is drawn here | Drawn here: #494 names only the routes |
| Close | Asks first; the focus is on “Keep it”. Runs that are at work go on to their end and nothing is lost: their branches stay, they join nothing | Stop the runs too: work that was paid for would be cut off |
| One more try after the third | “At work, one more try”; before that “try 2 of 3” | “try 4 of 3” |
| The order of the tickets | That of `position`; a new one goes to the end; the list never sorts itself | By state: rows would jump at every change |
| Moved out | The row stays, grey, with Try once more. In a draft too | It goes away: then nobody finds it again |
| Where a release is made | In New Ticket as it is today, with a sixth type, Release, and one more field, Version | A window of its own |
| Where the list stands | In the frame of `StoryPage`: goal, criteria, then the tickets, `release.list.page`. The other pictures leave the frame out | A page of its own: that is A10b |
| Set to Done by hand | A message “Use Go”; the release stays where it was | The column takes it and gives it back: it looks like a fault |

## Rules

- **The numbers in the head:** in, at work, waiting, checking, set aside, moved out, in this order; what is zero is not said, except “0 of 11 in”. “of 11” counts all rows, also those that moved out.
- **Approve is off** for one reason at a time, the first that is true: no ticket, or all of them moved out (“Add a ticket first”); no git repository; no folder per ticket. The server says the others (a branch with this name) after the click.
- **A conflict** names at most five files, then “and 3 more”. One file: “Both branches change this file: …”.
- **The menu** of a row opens downwards, and upwards when there is no room below it.
- **“Stop the run first”:** the run is stopped on the ticket itself; a click on its title opens it.
- **Accept anyway while it is checking:** it stops waiting for the checks. If the two branches change the same lines, it goes back to its team as after a check (`release.row.conflict`), and set aside at the third time. If the release is paused meanwhile, it waits as `release.row.joining_paused`.
- **Nothing left:** a moved-out ticket can be tried once more, also while the release is paused: that is a way out like Add ticket, and Go on can be used then.
- **Add ticket** in a release that is ready opens the same window; it is Running again when a ticket was chosen, not before.
- **Add ticket:** the list has the open tickets of the project that are no story and no release and not done, the newest first; it scrolls inside the window. One that is in another open release is there but off, with its version. Up and Down go through the list while the focus stays in the field, Enter adds the marked one, Esc closes. When none is left: “Every open ticket is in a release already.”
- **New Ticket:** the title is needed, the version too. The version takes letters, digits, “.”, “-” and “_”; the name of the branch is shown while it is typed.
- **Team gone or signed out:** the reason names the team and what to do; “The Frontend team is signed out. Sign in, then go on.” has the same look, with “Sign in”.
- **Why a ticket is set aside**, the first line:

  | What happened | Line |
  |---|---|
  | the third try left something missing | “Three tries did not do it. This is still missing:” and the list |
  | the third run failed or was blocked | “Three tries did not do it.” and the reason of the run |
  | the third try could not be brought together | “Three tries did not do it. Both branches change these files: …” |
  | the try after that | the same three, with “One more try did not do it.” |
  | a person cancelled the run | “Stopped by you”; Try once more then says “At work, one more try” as after three tries |

- **A run that failed or was blocked** has the same line, “The run failed. A new one is at it.” The reason is in the run.
- **The ring** turns while a run or a check works, and is a pause sign while it waits: for an answer, for the usage limit, for the release to go on.
- **Close:** in a draft that was never approved there is no branch, so the window says “All tickets stay.” and the line afterwards only “Closed by you.” After hand-over the window has one more line: “Pull request #812 stays open. Close it on GitHub if you do not want it.”
- **A window whose action fails** stays open, with the error above its buttons. The error in a row goes when Try again works or when anything else is done with that ticket.
- **Version and branch** cannot be changed later. Title, goal and description are changed as on the page of a story today.
- **Names:** “Paused by you” to the person who did it, “Paused by Ha Nguyen” to the others; the same for Stopped, Closed and “you accepted it”.
- **Usage limit:** “shortly after 16:00”, because the server tries again within a few minutes after the limit ends; “shortly after 28 Dec, 09:00” when it is not today.

- **Nobody at work:** a run is started by a person. A running release whose open tickets all wait says it once, above the list: “No team is at work. Open a ticket and start a run on it: when the run has ended well, the ticket joins by itself.”
- **A ticket that leaves with code of the release:** the folder of a later ticket begins with what had joined before. When it is moved out, or the release is closed, that code would go along with it, so the board does not push it, opens no pull request and does not merge it. Its work log and the answer to Merge say so, and that its branch has to be made new. The same holds for a ticket that never was in a release, when somebody merged the branch of a release that is not released into its branch. In another release it may come along; its work log says that too.
- **A branch changed in git:** when the branch of a running release is deleted, or set back so that it does not hold what joined, the board pauses the release and says what is missing and the git command that brings it back. Go on is refused with the same sentence until it is there. The card of a ticket that is handed over to nobody says why in the place of its route. When git cannot read the repository, the release is paused with that sentence, and the other releases go on.
- **The word of a person** ("Accept anyway") is for the code as it is at that moment: it is refused while a run is at work on the ticket, and in a paused release. A run that starts before the ticket is in takes it back, and so does any commit or file that comes later: the person is asked again. When the first try cannot start (a merge is open in the folder, the board is closed), the word is not kept.
- **A closed release that is deleted** stays written down for the board alone: a branch that holds its code is still handed over to nobody. The sentence names no git command: a rebase that leaves some of that code gives it new ids, and then the board cannot tell whose it is.
- **Close and Move out** work without the repository too. Only a ticket that may have been in the middle of a join stays until the repository is back.
- **Files a run leaves for a person** (pictures, logs, reports) are no code: before a ticket joins they go to the Workspace, or, when that is off, into the folder `<ticket>-outputs` beside its folder. The work log says where.

## What the page needs from the server beyond the ticket

The ticket does not name these. They add to it and change nothing it says; whoever builds the ticket builds them with it.

- An event on `/events` when a release or one of its tickets changes, with the key of the release.
- A second open release with the same version is refused with the key of the first; a version with other letters is refused too.
- In the answer of `GET /api/releases/{key}`: for each ticket its title, `attempts`, `reason`, what is missing, and whether it waits for an answer, for the usage limit or joins now; for the release who paused, stopped or closed it.
- On the ticket itself the release it is in, for “This ticket joins release 5.12”.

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
| `draft` | a ticket of the type Release was made | click on Approve → approving; the board has approved it, by way of release.list.approving → running; click on Approve when no check has a command → no_checks; its tickets are deleted → empty; click on Close, confirmed in the window of release.ask.close → closed | release.state = draft, version, branch | Tab: Approve, Add ticket, Close, then the tickets |
| `running` | it was approved, or goes on | Pause (its button comes with #497, A8) → paused; the goal was changed → goal; a team is gone or not healthy → team; a command of the checks does not exist → could_not_run; Stop (its button comes with #497, A8): the runs of its tickets are cancelled → stopped; the last ticket is moved out → nothing_left; the last open ticket is in or moved out → ready; click on Close → close; click on Add ticket → add; the connection is lost → offline; somebody else moves a ticket out → changed; the release is dragged or set to Done → use_go; the page of the release is seen whole → page; click on Close, confirmed in the window of release.ask.close → closed | release.state = running, approved_by, approved_at | Tab goes through the controls in reading order |
| `paused` | a person paused it | click on Go on → running; click on Close, confirmed in the window of release.ask.close → closed | release.state = paused, release.pause_reason | Try once more and Accept anyway are reached and say why they are off; Leave it can be used |
| `ready` | every ticket is in or moved out, and at least one is in | a ticket is added, or a moved-out one is tried once more → running; Go, with a pull request (its button comes with #499, A10a) → handed_over; Go, a merge on this computer (its button comes with #499, A10a) → released; click on Close, confirmed in the window of release.ask.close → closed | release.state = ready | Tab goes through the controls in reading order |
| `handed_over` | Go opened the pull request | click on Add ticket → add_handed; the pull request is merged → released; the pull request is closed without a merge → ready; a moved-out ticket is tried once more → running; click on Close, confirmed in the window of release.ask.close → closed | release.state = handed_over, pr_number, pr_url | Tab goes through the controls in reading order |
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
| disabled with its reason | `release.blocked.no_folder`, `release.list.empty`, `release.list.no_right` |
| at work | `release.head.running`, `release.list.approving` |
| done | `release.head.released`, `release.head.closed` |
| failed | `release.blocked.branch_exists`, `release.blocked.failed` |
| not connected | `release.list.offline` |
| changed by somebody else meanwhile | `release.list.changed` |
| no right to change | `release.list.no_right` |

### Values

| Element | Size | Padding | Gap | Radius | Colours | Type size, weight, line height | Layer | Cursor | Click area on touch | Tab | Screen reader says | Data field | Changes |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Window | width 100%; max-width --size-panel | 0 | – | --radius-12 | text --ink; ground --surface; edge --edge solid --line | --text-13, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | none |
| Flag of a release | width --size-27; height --size-27 | 0 | – | --radius-6 | text --type-release; ground --type-release-bg | --text-13, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | none |
| Title of a release | – | 0 | – | – | text --ink | --text-18, --weight-700, --leading-tight | – | default | not clickable | not reached | its words | ticket.title | none |
| Release, second line | – | 0 | – | – | text --muted | --text-13, --weight-400, --leading-text | – | default | not clickable | not reached | its words | ticket.id, release.version, release.branch | none |
| Chip, plain | min-height --size-22 | --space-2 --space-8 | --space-4 | --radius-round | text --body; ground --surface; edge --edge solid transparent; edge colour --line | --text-11, --weight-700, --leading-tight | – | default | not clickable | not reached | its words | release.state | none |
| Release, count | – | 0 | – | – | text --muted | --text-13, --weight-400, --leading-text | – | default | not clickable | not reached | its words | release_ticket.state | none |
| Button, main | min-height --size-34 | --space-6 --space-14 | --space-6 | --radius-8 | text --on-accent; ground --accent; edge --edge solid --line; edge colour --accent | --text-13, --weight-600, --leading-tight | – | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | fixed words | pointer over: colours: text --on-accent; ground --accent-hover; edge --edge solid --line; edge colour --accent-hover. pressed: colours: text --on-accent; ground --accent-pressed; edge --edge solid --line; edge colour --accent-pressed. keyboard focus: outline: --edge-focus solid --focus. off: colours: text --off-ink; ground --off-bg; edge --edge solid --line; edge colour --line, cursor: default. 820 px: size: min-height --size-touch. 390 px: size: min-height --size-touch |
| Button | min-height --size-34 | --space-6 --space-14 | --space-6 | --radius-8 | text --ink; ground --surface; edge --edge solid --line | --text-13, --weight-600, --leading-tight | – | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | fixed words | pointer over: colours: text --ink; ground --tint; edge --edge solid --line. pressed: colours: text --ink; ground --tint-pressed; edge --edge solid --line. keyboard focus: outline: --edge-focus solid --focus. off: colours: text --off-ink; ground --off-bg; edge --edge solid --line; edge colour --line, cursor: default. 820 px: size: min-height --size-touch. 390 px: size: min-height --size-touch |
| Window, inside | – | --space-16 --space-20 | --space-12 | – | text --ink | --text-13, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | 390 px: padding: --space-14 --space-12 |
| List of the tickets | – | 0 | – | --radius-10 | text --ink; edge --edge solid --line | --text-13, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | none |
| Ticket in a release | – | --space-10 --space-12 | --space-4 --space-12 | – | text --ink | --text-13, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | pointer over: colours: text --ink; ground --tint. pressed: colours: text --ink; ground --tint-pressed |
| Ticket, key | – | 0 | – | – | text --muted | --text-11, --weight-400, --leading-text | – | default | not clickable | not reached | its words | ticket.id | none |
| Ticket title | – | 0 | --space-4 | – | text --ink; ground transparent; edge 0 solid --line | --text-13, --weight-600, --leading-text | – | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | ticket.title | pointer over: underline: underline. pressed: colours: text --accent-pressed; ground transparent; edge 0 solid --line. keyboard focus: outline: --edge-focus solid --focus. 820 px: size: min-height --size-touch. 390 px: size: min-height --size-touch |
| Chip, nothing yet | min-height --size-22 | --space-2 --space-8 | --space-4 | --radius-round | text --grey-ink; ground --grey-bg; edge --edge solid transparent | --text-11, --weight-700, --leading-tight | – | default | not clickable | not reached | its words | release.state | none |
| Icon button | width --size-28; height --size-28 | 0 | – | --radius-6 | text --muted; ground transparent; edge 0 solid --line | --text-13, --weight-400, --leading-text | – | pointer | at least 44 × 44 px, 44 px high | in reading order | “More for KAN-201” | fixed words | pointer over: colours: text --muted; ground --tint-pressed; edge 0 solid --line. keyboard focus: outline: --edge-focus solid --focus. 820 px: size: width --size-touch; height --size-touch. 390 px: size: width --size-touch; height --size-touch |
| Chip, at work | min-height --size-22 | --space-2 --space-8 | --space-4 | --radius-round | text --work-ink; ground --work-bg; edge --edge solid transparent | --text-11, --weight-700, --leading-tight | – | default | not clickable | not reached | its words | release.state | none |
| Chip, done | min-height --size-22 | --space-2 --space-8 | --space-4 | --radius-round | text --ok-ink; ground --ok-bg; edge --edge solid transparent | --text-11, --weight-700, --leading-tight | – | default | not clickable | not reached | its words | release.state | none |
| Missing list | – | 0 0 0 --space-16 | – | – | text --body | --text-12, --weight-400, --leading-text | – | default | not clickable | not reached | its words | release_ticket.reason | none |
| Chip, needs you | min-height --size-22 | --space-2 --space-8 | --space-4 | --radius-round | text --warn-ink; ground --warn-bg; edge --edge solid transparent | --text-11, --weight-700, --leading-tight | – | default | not clickable | not reached | its words | release.state | none |
| Button, small | min-height --size-28 | --space-4 --space-10 | --space-6 | --radius-8 | text --ink; ground --surface; edge --edge solid --line | --text-12, --weight-600, --leading-tight | – | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | fixed words | pointer over: colours: text --ink; ground --tint; edge --edge solid --line. pressed: colours: text --ink; ground --tint-pressed; edge --edge solid --line. keyboard focus: outline: --edge-focus solid --focus. off: colours: text --off-ink; ground --off-bg; edge --edge solid --line; edge colour --line, cursor: default. 820 px: size: min-height --size-touch. 390 px: size: min-height --size-touch |
| Line, needs you | – | --space-8 --space-10 | --space-8 | --radius-8 | text --warn-ink; ground --warn-bg; edge --edge solid --line; edge colour --warn-line | --text-12, --weight-400, --leading-text | – | default | not clickable | not reached | its words (status) | release.pause_reason | none |
| Link | – | 0 | --space-4 | – | text --accent; ground transparent; edge 0 solid --line | --text-12, --weight-600, --leading-text | – | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | release.pr_number, release.pr_url | pointer over: colours: text --accent-hover; ground transparent; edge 0 solid --line. pressed: colours: text --accent-pressed; ground transparent; edge 0 solid --line. keyboard focus: outline: --edge-focus solid --focus. 820 px: size: min-height --size-touch. 390 px: size: min-height --size-touch |
| Line, plain | – | --space-8 --space-10 | --space-8 | --radius-8 | text --body; ground --surface-quiet; edge --edge solid --line | --text-12, --weight-400, --leading-text | – | default | not clickable | not reached | its words (status) | fixed words | none |

## Part: release.paused

### States

| State | Enters by | Leaves by | Data | Keyboard |
|---|---|---|---|---|
| `goal` | the goal was changed while it was running | click on Approve → running; click on Close, confirmed in the window of release.ask.close → closed | release.state = paused, release.pause_reason | Tab goes through the controls in reading order |
| `team` | a team is gone or not healthy | click on Go on → running; click on Close, confirmed in the window of release.ask.close → closed | release.state = paused, release.pause_reason | Tab goes through the controls in reading order |
| `could_not_run` | a command of the checks does not exist | click on Go on → running; click on Close, confirmed in the window of release.ask.close → closed | release.state = paused, release.pause_reason | Tab goes through the controls in reading order |
| `stopped` | a person stopped it; the runs of its tickets were cancelled | click on Go on → running; click on Close, confirmed in the window of release.ask.close → closed | release.state = paused, release.pause_reason | Tab goes through the controls in reading order |
| `nothing_left` | the last ticket was moved out | a ticket is added, then click on Go on → running; click on Close, confirmed in the window of release.ask.close → closed | release.state = paused, release.pause_reason | Tab goes through the controls in reading order |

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
| Flag of a release | width --size-27; height --size-27 | 0 | – | --radius-6 | text --type-release; ground --type-release-bg | --text-13, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | none |
| Title of a release | – | 0 | – | – | text --ink | --text-18, --weight-700, --leading-tight | – | default | not clickable | not reached | its words | ticket.title | none |
| Release, second line | – | 0 | – | – | text --muted | --text-13, --weight-400, --leading-text | – | default | not clickable | not reached | its words | ticket.id, release.version, release.branch | none |
| Chip, needs you | min-height --size-22 | --space-2 --space-8 | --space-4 | --radius-round | text --warn-ink; ground --warn-bg; edge --edge solid transparent | --text-11, --weight-700, --leading-tight | – | default | not clickable | not reached | its words | release.state | none |
| Release, count | – | 0 | – | – | text --muted | --text-13, --weight-400, --leading-text | – | default | not clickable | not reached | its words | release_ticket.state | none |
| Button, main | min-height --size-34 | --space-6 --space-14 | --space-6 | --radius-8 | text --on-accent; ground --accent; edge --edge solid --line; edge colour --accent | --text-13, --weight-600, --leading-tight | – | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | fixed words | pointer over: colours: text --on-accent; ground --accent-hover; edge --edge solid --line; edge colour --accent-hover. pressed: colours: text --on-accent; ground --accent-pressed; edge --edge solid --line; edge colour --accent-pressed. keyboard focus: outline: --edge-focus solid --focus. off: colours: text --off-ink; ground --off-bg; edge --edge solid --line; edge colour --line, cursor: default. 820 px: size: min-height --size-touch. 390 px: size: min-height --size-touch |
| Button | min-height --size-34 | --space-6 --space-14 | --space-6 | --radius-8 | text --ink; ground --surface; edge --edge solid --line | --text-13, --weight-600, --leading-tight | – | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | fixed words | pointer over: colours: text --ink; ground --tint; edge --edge solid --line. pressed: colours: text --ink; ground --tint-pressed; edge --edge solid --line. keyboard focus: outline: --edge-focus solid --focus. off: colours: text --off-ink; ground --off-bg; edge --edge solid --line; edge colour --line, cursor: default. 820 px: size: min-height --size-touch. 390 px: size: min-height --size-touch |
| Window, inside | – | --space-16 --space-20 | --space-12 | – | text --ink | --text-13, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | 390 px: padding: --space-14 --space-12 |
| Line, needs you | – | --space-8 --space-10 | --space-8 | --radius-8 | text --warn-ink; ground --warn-bg; edge --edge solid --line; edge colour --warn-line | --text-12, --weight-400, --leading-text | – | default | not clickable | not reached | its words (status) | release.pause_reason | none |
| List of the tickets | – | 0 | – | --radius-10 | text --ink; edge --edge solid --line | --text-13, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | none |
| Ticket in a release | – | --space-10 --space-12 | --space-4 --space-12 | – | text --ink | --text-13, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | pointer over: colours: text --ink; ground --tint. pressed: colours: text --ink; ground --tint-pressed |
| Ticket, key | – | 0 | – | – | text --muted | --text-11, --weight-400, --leading-text | – | default | not clickable | not reached | its words | ticket.id | none |
| Ticket title | – | 0 | --space-4 | – | text --ink; ground transparent; edge 0 solid --line | --text-13, --weight-600, --leading-text | – | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | ticket.title | pointer over: underline: underline. pressed: colours: text --accent-pressed; ground transparent; edge 0 solid --line. keyboard focus: outline: --edge-focus solid --focus. 820 px: size: min-height --size-touch. 390 px: size: min-height --size-touch |
| Chip, done | min-height --size-22 | --space-2 --space-8 | --space-4 | --radius-round | text --ok-ink; ground --ok-bg; edge --edge solid transparent | --text-11, --weight-700, --leading-tight | – | default | not clickable | not reached | its words | fixed words | none |
| Chip, at work | min-height --size-22 | --space-2 --space-8 | --space-4 | --radius-round | text --work-ink; ground --work-bg; edge --edge solid transparent | --text-11, --weight-700, --leading-tight | – | default | not clickable | not reached | its words | fixed words | none |
| Icon button | width --size-28; height --size-28 | 0 | – | --radius-6 | text --muted; ground transparent; edge 0 solid --line | --text-13, --weight-400, --leading-text | – | pointer | at least 44 × 44 px, 44 px high | in reading order | “More for KAN-207” | fixed words | pointer over: colours: text --muted; ground --tint-pressed; edge 0 solid --line. keyboard focus: outline: --edge-focus solid --focus. 820 px: size: width --size-touch; height --size-touch. 390 px: size: width --size-touch; height --size-touch |
| Missing list | – | 0 0 0 --space-16 | – | – | text --body | --text-12, --weight-400, --leading-text | – | default | not clickable | not reached | its words | release_ticket.reason | none |
| Button, small | min-height --size-28 | --space-4 --space-10 | --space-6 | --radius-8 | text --ink; ground --surface; edge --edge solid --line | --text-12, --weight-600, --leading-tight | – | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | fixed words | pointer over: colours: text --ink; ground --tint; edge --edge solid --line. pressed: colours: text --ink; ground --tint-pressed; edge --edge solid --line. keyboard focus: outline: --edge-focus solid --focus. off: colours: text --off-ink; ground --off-bg; edge --edge solid --line; edge colour --line, cursor: default. 820 px: size: min-height --size-touch. 390 px: size: min-height --size-touch |
| Link in a line, needs you | – | 0 | --space-4 | – | text --warn-ink; ground transparent; edge 0 solid --line | --text-12, --weight-600, --leading-text | – | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | fixed words | keyboard focus: outline: --edge-focus solid --focus. 820 px: size: min-height --size-touch. 390 px: size: min-height --size-touch |
| Chip, nothing yet | min-height --size-22 | --space-2 --space-8 | --space-4 | --radius-round | text --grey-ink; ground --grey-bg; edge --edge solid transparent | --text-11, --weight-700, --leading-tight | – | default | not clickable | not reached | its words | fixed words | none |

## Part: release.blocked

### States

| State | Enters by | Leaves by | Data | Keyboard |
|---|---|---|---|---|
| `no_folder` | the project does not use a folder per ticket | the setting is turned on → draft | worktrees off | Approve is reached and says why it is off |
| `no_repository` | the folder of the project is no git repository | the folder is a git repository → draft | no repository | Approve is reached and says why it is off |
| `branch_exists` | click on Approve, and there is a branch of that name | click on Approve → approving | 409 of POST …/approve | Tab goes through the controls in reading order |
| `failed` | click on Approve, and the server could not do it | click on Try again → approving | error detail | Try again has the focus |

### The seventeen kinds

| Kind | State, or why there is none |
|---|---|
| empty | `release.list.empty` |
| loading | `release.list.approving` |
| normal | `release.head.draft` |
| long text | `release.blocked.branch_exists` |
| Vietnamese text | none: the board writes these lines, in the language of the app |
| many | none: one reason at a time, the first that stops it |
| too many | none: one reason at a time |
| pointer over | none: a line of text |
| pressed | none: a line of text |
| keyboard focus | `release.blocked.failed` |
| disabled with its reason | `release.blocked.no_folder`, `release.blocked.no_repository`, `release.list.empty` |
| at work | `release.list.approving` |
| done | `release.head.running` |
| failed | `release.blocked.failed`, `release.blocked.branch_exists` |
| not connected | `release.list.offline` |
| changed by somebody else meanwhile | `release.list.changed` |
| no right to change | `release.list.no_right` |

### Values

| Element | Size | Padding | Gap | Radius | Colours | Type size, weight, line height | Layer | Cursor | Click area on touch | Tab | Screen reader says | Data field | Changes |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Window | width 100%; max-width --size-panel | 0 | – | --radius-12 | text --ink; ground --surface; edge --edge solid --line | --text-13, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | none |
| Flag of a release | width --size-27; height --size-27 | 0 | – | --radius-6 | text --type-release; ground --type-release-bg | --text-13, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | none |
| Title of a release | – | 0 | – | – | text --ink | --text-18, --weight-700, --leading-tight | – | default | not clickable | not reached | its words | ticket.title | none |
| Release, second line | – | 0 | – | – | text --muted | --text-13, --weight-400, --leading-text | – | default | not clickable | not reached | its words | ticket.id, release.version, release.branch | none |
| Chip, plain | min-height --size-22 | --space-2 --space-8 | --space-4 | --radius-round | text --body; ground --surface; edge --edge solid transparent; edge colour --line | --text-11, --weight-700, --leading-tight | – | default | not clickable | not reached | its words | release.state | none |
| Release, count | – | 0 | – | – | text --muted | --text-13, --weight-400, --leading-text | – | default | not clickable | not reached | its words | release_ticket.state | none |
| Button, main | min-height --size-34 | --space-6 --space-14 | --space-6 | --radius-8 | text --on-accent; ground --accent; edge --edge solid --line; edge colour --accent | --text-13, --weight-600, --leading-tight | – | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | fixed words | pointer over: colours: text --on-accent; ground --accent-hover; edge --edge solid --line; edge colour --accent-hover. pressed: colours: text --on-accent; ground --accent-pressed; edge --edge solid --line; edge colour --accent-pressed. keyboard focus: outline: --edge-focus solid --focus. off: colours: text --off-ink; ground --off-bg; edge --edge solid --line; edge colour --line, cursor: default. 820 px: size: min-height --size-touch. 390 px: size: min-height --size-touch |
| Button | min-height --size-34 | --space-6 --space-14 | --space-6 | --radius-8 | text --ink; ground --surface; edge --edge solid --line | --text-13, --weight-600, --leading-tight | – | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | fixed words | pointer over: colours: text --ink; ground --tint; edge --edge solid --line. pressed: colours: text --ink; ground --tint-pressed; edge --edge solid --line. keyboard focus: outline: --edge-focus solid --focus. off: colours: text --off-ink; ground --off-bg; edge --edge solid --line; edge colour --line, cursor: default. 820 px: size: min-height --size-touch. 390 px: size: min-height --size-touch |
| Window, inside | – | --space-16 --space-20 | --space-12 | – | text --ink | --text-13, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | 390 px: padding: --space-14 --space-12 |
| Line, plain | – | --space-8 --space-10 | --space-8 | --radius-8 | text --body; ground --surface-quiet; edge --edge solid --line | --text-12, --weight-400, --leading-text | – | default | not clickable | not reached | its words (status) | fixed words | none |
| Link in a line, plain | – | 0 | --space-4 | – | text --body; ground transparent; edge 0 solid --line | --text-12, --weight-600, --leading-text | – | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | fixed words | keyboard focus: outline: --edge-focus solid --focus. 820 px: size: min-height --size-touch. 390 px: size: min-height --size-touch |
| List of the tickets | – | 0 | – | --radius-10 | text --ink; edge --edge solid --line | --text-13, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | none |
| Ticket in a release | – | --space-10 --space-12 | --space-4 --space-12 | – | text --ink | --text-13, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | pointer over: colours: text --ink; ground --tint. pressed: colours: text --ink; ground --tint-pressed |
| Ticket, key | – | 0 | – | – | text --muted | --text-11, --weight-400, --leading-text | – | default | not clickable | not reached | its words | ticket.id | none |
| Ticket title | – | 0 | --space-4 | – | text --ink; ground transparent; edge 0 solid --line | --text-13, --weight-600, --leading-text | – | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | ticket.title | pointer over: underline: underline. pressed: colours: text --accent-pressed; ground transparent; edge 0 solid --line. keyboard focus: outline: --edge-focus solid --focus. 820 px: size: min-height --size-touch. 390 px: size: min-height --size-touch |
| Chip, nothing yet | min-height --size-22 | --space-2 --space-8 | --space-4 | --radius-round | text --grey-ink; ground --grey-bg; edge --edge solid transparent | --text-11, --weight-700, --leading-tight | – | default | not clickable | not reached | its words | fixed words | none |
| Icon button | width --size-28; height --size-28 | 0 | – | --radius-6 | text --muted; ground transparent; edge 0 solid --line | --text-13, --weight-400, --leading-text | – | pointer | at least 44 × 44 px, 44 px high | in reading order | “More for KAN-201” | fixed words | pointer over: colours: text --muted; ground --tint-pressed; edge 0 solid --line. keyboard focus: outline: --edge-focus solid --focus. 820 px: size: width --size-touch; height --size-touch. 390 px: size: width --size-touch; height --size-touch |
| Line, failed | – | --space-8 --space-10 | --space-8 | --radius-8 | text --bad-ink; ground --bad-bg; edge --edge solid --line; edge colour --bad-line | --text-12, --weight-400, --leading-text | – | default | not clickable | not reached | its words (alert) | fixed words | none |
| Link in a line, failed | – | 0 | --space-4 | – | text --bad-ink; ground transparent; edge 0 solid --line | --text-12, --weight-600, --leading-text | – | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | fixed words | keyboard focus: outline: --edge-focus solid --focus. 820 px: size: min-height --size-touch. 390 px: size: min-height --size-touch |

## Part: release.ticket

### States

| State | Enters by | Leaves by | Data | Keyboard |
|---|---|---|---|---|
| `waiting` | it was added, or stopped, or tried once more after it was out | a run of this ticket starts → at_work; click on More → menu; the pointer is over the row → hover; Tab reaches the title → focus; click on Move out → moved_out | release_ticket.state = waiting; board status To do | Tab: the title, then More |
| `at_work` | a run of this ticket started | the run ends well → checking; the run asks a question → asks; the run hits the usage limit → limit; the run fails or is blocked, first or second time → again; the run fails or is blocked for the third time → set_aside; the board is closed, or the release is stopped → waiting; a person cancels this one run → stopped; click on More: Move out is off → refused | release_ticket.state = at_work, attempts; board status In progress | Tab goes through the controls in reading order |
| `checking` | its run ended well | it joins the release branch → in; something is missing, first or second time → missing; the two branches do not fit together → conflict; something is missing for the third time → set_aside; the release is paused → waits; click on More → menu_checking; click on Move out → moved_out | release_ticket.state = checking; board status Review | Tab goes through the controls in reading order |
| `in` | it joined the release branch | none: a joined ticket never goes back; a fault found later is a new ticket | release_ticket.state = in, joined_commit, joined_at; board status Done | Tab goes through the controls in reading order |
| `set_aside` | the third try did not do it | click on Try once more → once_more; click on Leave it → moved_out; click on Accept anyway → accept | release_ticket.state = set_aside, reason, attempts = 3 | Tab: the title, Try once more, Leave it, Accept anyway |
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
| Flag of a release | width --size-27; height --size-27 | 0 | – | --radius-6 | text --type-release; ground --type-release-bg | --text-13, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | none |
| Title of a release | – | 0 | – | – | text --ink | --text-18, --weight-700, --leading-tight | – | default | not clickable | not reached | its words | ticket.title | none |
| Release, second line | – | 0 | – | – | text --muted | --text-13, --weight-400, --leading-text | – | default | not clickable | not reached | its words | ticket.id, release.version, release.branch | none |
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
| Icon button | width --size-28; height --size-28 | 0 | – | --radius-6 | text --muted; ground transparent; edge 0 solid --line | --text-13, --weight-400, --leading-text | – | pointer | at least 44 × 44 px, 44 px high | in reading order | “More for KAN-207” | fixed words | pointer over: colours: text --muted; ground --tint-pressed; edge 0 solid --line. keyboard focus: outline: --edge-focus solid --focus. 820 px: size: width --size-touch; height --size-touch. 390 px: size: width --size-touch; height --size-touch |
| Chip, needs you | min-height --size-22 | --space-2 --space-8 | --space-4 | --radius-round | text --warn-ink; ground --warn-bg; edge --edge solid transparent | --text-11, --weight-700, --leading-tight | – | default | not clickable | not reached | its words | fixed words | none |
| Missing list | – | 0 0 0 --space-16 | – | – | text --body | --text-12, --weight-400, --leading-text | – | default | not clickable | not reached | its words | release_ticket.reason | none |
| Button, small | min-height --size-28 | --space-4 --space-10 | --space-6 | --radius-8 | text --ink; ground --surface; edge --edge solid --line | --text-12, --weight-600, --leading-tight | – | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | fixed words | pointer over: colours: text --ink; ground --tint; edge --edge solid --line. pressed: colours: text --ink; ground --tint-pressed; edge --edge solid --line. keyboard focus: outline: --edge-focus solid --focus. off: colours: text --off-ink; ground --off-bg; edge --edge solid --line; edge colour --line, cursor: default. 820 px: size: min-height --size-touch. 390 px: size: min-height --size-touch |

## Part: release.row

### States

| State | Enters by | Leaves by | Data | Keyboard |
|---|---|---|---|---|
| `hover` | the pointer is over a row | the pointer leaves → waiting; the button goes down on the title → pressed | none: only what the pointer or the keyboard does | Tab goes through the controls in reading order |
| `pressed` | the button is down on the title | the button comes up: the ticket opens over the list → waiting | none: only what the pointer or the keyboard does | Tab goes through the controls in reading order |
| `focus` | Tab reaches the title of a ticket | Tab goes on → waiting | none: only what the pointer or the keyboard does | Enter opens the ticket |
| `menu` | click on More of a waiting ticket | Esc, or a click beside it → waiting; click on Move out → moved_out; click on Move out, and the server says no → action_failed | none: only what the pointer or the keyboard does | Move out has the focus; the arrow keys go through the menu; Esc closes it and the focus goes back to More |
| `menu_checking` | click on More of a ticket that is checked | Esc, or a click beside it → checking; click on Move out → moved_out; click on Accept anyway → accept_checking | none: only what the pointer or the keyboard does | Accept anyway has the focus; the arrow keys go through the menu; Esc closes it and the focus goes back to More |
| `refused` | click on More of a ticket at work | Esc, or a click beside it → at_work | 409 of POST …/move-out | Move out is reached and says why it is off |
| `action_failed` | the server could not move it out | click on Try again → moved_out; anything else is done with this ticket → waiting | error detail | Try again has the focus |
| `asks` | its run asked a question | it is answered → at_work; click on Answer → open | an open ai_question of the ticket; not counted as a try | Tab goes through the controls in reading order |
| `limit` | its run hit the usage limit | the limit is over → at_work | ai_run.state = limited; not counted as a try | Tab goes through the controls in reading order |
| `again` | its run failed or was blocked | the run ends well → checking; the run fails or is blocked for the third time → set_aside | attempts = 2, reason | Tab goes through the controls in reading order |
| `missing` | something was missing when it wanted to join | the run ends well → checking; the run fails or is blocked for the third time → set_aside | attempts = 2, reason = the list missing[] | Tab goes through the controls in reading order |
| `conflict` | the release branch and its branch change the same lines | the run ends well → checking | attempts = 2, reason = the names of the files | Tab goes through the controls in reading order |
| `waits` | it is checked while the release is paused | the release goes on → checking | release.state = paused | Tab goes through the controls in reading order |
| `stopped` | a person cancelled its run | click on Try once more → once_more; click on Leave it → moved_out; click on Accept anyway → accept | state = set_aside, reason = Stopped by you | Tab goes through the controls in reading order |
| `once_more` | click on Try once more | the run ends well → checking; the run fails or is blocked again → set_aside | attempts = 4: one more, given by a person | Tab goes through the controls in reading order |
| `joining` | it was accepted with a reason; the board puts the two branches together and runs the checks once more | it has joined → accepted; the two branches change the same lines → accept_conflict; the release is paused before it has joined → joining_paused | join is at work; the result of the checks does not hold it, a conflict does | the focus goes to the title of the ticket |
| `joining_paused` | it was accepted, and the release was paused before it had joined | the release goes on → joining | release.state = paused | Tab goes through the controls in reading order |
| `accept_conflict` | it was accepted, and the two branches change the same lines | click on Try once more: the team brings the two together → once_more; click on Leave it → moved_out | the names of the files; the release branch is as it was | Tab: the title, Try once more, Leave it |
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
| at work | `release.row.once_more`, `release.row.asks`, `release.row.limit`, `release.row.again`, `release.row.missing`, `release.row.joining` |
| done | `release.row.accepted`, `release.row.deleted` |
| failed | `release.row.conflict`, `release.row.accept_conflict`, `release.row.stopped`, `release.row.action_failed` |
| not connected | `release.list.offline` |
| changed by somebody else meanwhile | `release.list.changed` |
| no right to change | `release.list.no_right` |

### Values

| Element | Size | Padding | Gap | Radius | Colours | Type size, weight, line height | Layer | Cursor | Click area on touch | Tab | Screen reader says | Data field | Changes |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Window | width 100%; max-width --size-panel | 0 | – | --radius-12 | text --ink; ground --surface; edge --edge solid --line | --text-13, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | none |
| Flag of a release | width --size-27; height --size-27 | 0 | – | --radius-6 | text --type-release; ground --type-release-bg | --text-13, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | none |
| Title of a release | – | 0 | – | – | text --ink | --text-18, --weight-700, --leading-tight | – | default | not clickable | not reached | its words | ticket.title | none |
| Release, second line | – | 0 | – | – | text --muted | --text-13, --weight-400, --leading-text | – | default | not clickable | not reached | its words | ticket.id, release.version, release.branch | none |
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
| Icon button | width --size-28; height --size-28 | 0 | – | --radius-6 | text --muted; ground transparent; edge 0 solid --line | --text-13, --weight-400, --leading-text | – | pointer | at least 44 × 44 px, 44 px high | in reading order | “More for KAN-207” | fixed words | pointer over: colours: text --muted; ground --tint-pressed; edge 0 solid --line. keyboard focus: outline: --edge-focus solid --focus. 820 px: size: width --size-touch; height --size-touch. 390 px: size: width --size-touch; height --size-touch |
| Menu | width --size-menu | --space-4 | – | --radius-12 | text --body; ground --surface; edge --edge solid --line; shadow --shadow-pop | --text-12, --weight-400, --leading-text | --layer-menu | default | not clickable | not reached | its words (menu) | fixed words | none |
| Menu, row | width 100%; min-height --size-34 | --space-6 --space-10 | – | --radius-6 | text --ink; ground transparent; edge 0 solid --line | --text-13, --weight-400, --leading-text | – | pointer | at least 44 × 44 px, 54 px high | in reading order | its words (menuitem) | fixed words | pointer over: colours: text --ink; ground --tint; edge 0 solid --line. keyboard focus: outline: --edge-focus solid --focus. off: colours: text --off-ink; ground transparent; edge 0 solid --line, cursor: default. 820 px: size: width 100%; min-height --size-touch. 390 px: size: width 100%; min-height --size-touch |
| Menu, second line | – | 0 | – | – | text --muted | --text-11, --weight-400, --leading-text | – | pointer | not clickable | not reached | its words | fixed words | none |
| Line, failed | – | --space-8 --space-10 | --space-8 | --radius-8 | text --bad-ink; ground --bad-bg; edge --edge solid --line; edge colour --bad-line | --text-12, --weight-400, --leading-text | – | default | not clickable | not reached | its words (alert) | fixed words | none |
| Link in a line, failed | – | 0 | --space-4 | – | text --bad-ink; ground transparent; edge 0 solid --line | --text-12, --weight-600, --leading-text | – | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | fixed words | keyboard focus: outline: --edge-focus solid --focus. 820 px: size: min-height --size-touch. 390 px: size: min-height --size-touch |
| Chip, needs you | min-height --size-22 | --space-2 --space-8 | --space-4 | --radius-round | text --warn-ink; ground --warn-bg; edge --edge solid transparent | --text-11, --weight-700, --leading-tight | – | default | not clickable | not reached | its words | ai_question.state, release.state | none |
| Button, small | min-height --size-28 | --space-4 --space-10 | --space-6 | --radius-8 | text --ink; ground --surface; edge --edge solid --line | --text-12, --weight-600, --leading-tight | – | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | fixed words | pointer over: colours: text --ink; ground --tint; edge --edge solid --line. pressed: colours: text --ink; ground --tint-pressed; edge --edge solid --line. keyboard focus: outline: --edge-focus solid --focus. off: colours: text --off-ink; ground --off-bg; edge --edge solid --line; edge colour --line, cursor: default. 820 px: size: min-height --size-touch. 390 px: size: min-height --size-touch |
| Missing list | – | 0 0 0 --space-16 | – | – | text --body | --text-12, --weight-400, --leading-text | – | default | not clickable | not reached | its words | release_ticket.reason | none |
| Button, main | min-height --size-34 | --space-6 --space-14 | --space-6 | --radius-8 | text --on-accent; ground --accent; edge --edge solid --line; edge colour --accent | --text-13, --weight-600, --leading-tight | – | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | fixed words | pointer over: colours: text --on-accent; ground --accent-hover; edge --edge solid --line; edge colour --accent-hover. pressed: colours: text --on-accent; ground --accent-pressed; edge --edge solid --line; edge colour --accent-pressed. keyboard focus: outline: --edge-focus solid --focus. off: colours: text --off-ink; ground --off-bg; edge --edge solid --line; edge colour --line, cursor: default. 820 px: size: min-height --size-touch. 390 px: size: min-height --size-touch |

## Part: release.list

### States

| State | Enters by | Leaves by | Data | Keyboard |
|---|---|---|---|---|
| `empty` | the release has no ticket yet | click on Add ticket → add; a ticket is added → draft | release_ticket: 0 rows | Approve is reached and says why it is off: “Add a ticket first” |
| `approving` | click on Approve; the board makes the branch and its folder | the board says yes → running; the branch exists already → branch_exists; the server says no, or no answer → failed | POST …/approve is on its way | Approve keeps the focus and does nothing while it waits; the other two say why they are off |
| `loading` | the release opens on a slow connection | the release arrives → running; no answer → load_failed | no answer yet | Tab goes through the controls in reading order |
| `load_failed` | the release could not be read | click on Try again → loading | error | Try again has the focus |
| `long` | a release with very long names is open | the names are made shorter → running | release.version, ticket.title | Tab goes through the controls in reading order |
| `vietnamese` | a release with Vietnamese titles is open | the names are changed → running | ticket.title | Tab goes through the controls in reading order |
| `many` | a release with 40 tickets is open | 29 are moved out and deleted → running | 40 rows, in the order of release_ticket.position | Tab goes through the controls in reading order |
| `offline` | the connection is lost | the connection is back → running | the last answer, kept | the buttons are reached and say why they are off |
| `changed` | somebody else moved a ticket out while the list is open | it is added again and set aside again → running | an event of the board, then the new list; the line goes after 10 seconds | the focus stays where it was; when its row lost that button, it goes to the title of the ticket |
| `added` | a ticket was added, by you or by somebody else | KAN-212 is deleted → running | release_ticket: one more row at the end; the line goes after 10 seconds | after your own click the focus goes to the title of the new ticket; else it stays where it was |
| `page` | the release ticket is opened | only its head and its list are looked at → running | the page a story has today, with this head and this list where a story has its plan | Tab: the head, the goal, the criteria, the tickets, then the side |
| `elsewhere` | a ticket that belongs to an open release is opened | click on Release 5.12 → running | release_ticket of this ticket; release.version | Tab reaches Release 5.12; Enter opens the release |
| `use_go` | the release ticket is dragged to Done, set to Done or merged by hand | 6 seconds pass, or click on Close → running | the server refuses it | the focus stays on the ticket; the line is read out and goes after 6 seconds |
| `no_right` | a person who may only read opens the release | the person gets write access → running | the write access of the member | Tab goes through the controls in reading order |

### The seventeen kinds

| Kind | State, or why there is none |
|---|---|
| empty | `release.list.empty` |
| loading | `release.list.loading` |
| normal | `release.head.running`, `release.list.page`, `release.list.elsewhere` |
| long text | `release.list.long` |
| Vietnamese text | `release.list.vietnamese` |
| many | `release.head.running` |
| too many | `release.list.many` |
| pointer over | `release.row.hover` |
| pressed | `release.row.pressed` |
| keyboard focus | `release.row.focus` |
| disabled with its reason | `release.list.no_right` |
| at work | `release.head.running`, `release.list.approving` |
| done | `release.head.ready`, `release.list.added` |
| failed | `release.list.load_failed`, `release.list.use_go` |
| not connected | `release.list.offline` |
| changed by somebody else meanwhile | `release.list.changed` |
| no right to change | `release.list.no_right` |

### Values

| Element | Size | Padding | Gap | Radius | Colours | Type size, weight, line height | Layer | Cursor | Click area on touch | Tab | Screen reader says | Data field | Changes |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Window | width 100%; max-width --size-panel | 0 | – | --radius-12 | text --ink; ground --surface; edge --edge solid --line | --text-13, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | none |
| Flag of a release | width --size-27; height --size-27 | 0 | – | --radius-6 | text --type-release; ground --type-release-bg | --text-13, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | none |
| Title of a release | – | 0 | – | – | text --ink | --text-18, --weight-700, --leading-tight | – | default | not clickable | not reached | its words | ticket.title | none |
| Release, second line | – | 0 | – | – | text --muted | --text-13, --weight-400, --leading-text | – | default | not clickable | not reached | its words | ticket.id, release.version, release.branch | none |
| Chip, plain | min-height --size-22 | --space-2 --space-8 | --space-4 | --radius-round | text --body; ground --surface; edge --edge solid transparent; edge colour --line | --text-11, --weight-700, --leading-tight | – | default | not clickable | not reached | its words | release.state | none |
| Release, count | – | 0 | – | – | text --muted | --text-13, --weight-400, --leading-text | – | default | not clickable | not reached | its words | release_ticket.state | none |
| Button, main | min-height --size-34 | --space-6 --space-14 | --space-6 | --radius-8 | text --on-accent; ground --accent; edge --edge solid --line; edge colour --accent | --text-13, --weight-600, --leading-tight | – | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | fixed words | pointer over: colours: text --on-accent; ground --accent-hover; edge --edge solid --line; edge colour --accent-hover. pressed: colours: text --on-accent; ground --accent-pressed; edge --edge solid --line; edge colour --accent-pressed. keyboard focus: outline: --edge-focus solid --focus. off: colours: text --off-ink; ground --off-bg; edge --edge solid --line; edge colour --line, cursor: default. 820 px: size: min-height --size-touch. 390 px: size: min-height --size-touch |
| Button | min-height --size-34 | --space-6 --space-14 | --space-6 | --radius-8 | text --ink; ground --surface; edge --edge solid --line | --text-13, --weight-600, --leading-tight | – | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | fixed words | pointer over: colours: text --ink; ground --tint; edge --edge solid --line. pressed: colours: text --ink; ground --tint-pressed; edge --edge solid --line. keyboard focus: outline: --edge-focus solid --focus. off: colours: text --off-ink; ground --off-bg; edge --edge solid --line; edge colour --line, cursor: default. 820 px: size: min-height --size-touch. 390 px: size: min-height --size-touch |
| Window, inside | – | --space-16 --space-20 | --space-12 | – | text --ink | --text-13, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | 390 px: padding: --space-14 --space-12 |
| Empty line | – | 0 | --space-8 | – | text --muted | --text-13, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | none |
| List of the tickets | – | 0 | – | --radius-10 | text --ink; edge --edge solid --line | --text-13, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | none |
| Ticket in a release | – | --space-10 --space-12 | --space-4 --space-12 | – | text --ink | --text-13, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | pointer over: colours: text --ink; ground --tint. pressed: colours: text --ink; ground --tint-pressed |
| Ticket, key | – | 0 | – | – | text --muted | --text-11, --weight-400, --leading-text | – | default | not clickable | not reached | its words | ticket.id | none |
| Ticket title | – | 0 | --space-4 | – | text --ink; ground transparent; edge 0 solid --line | --text-13, --weight-600, --leading-text | – | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | ticket.title | pointer over: underline: underline. pressed: colours: text --accent-pressed; ground transparent; edge 0 solid --line. keyboard focus: outline: --edge-focus solid --focus. 820 px: size: min-height --size-touch. 390 px: size: min-height --size-touch |
| Chip, nothing yet | min-height --size-22 | --space-2 --space-8 | --space-4 | --radius-round | text --grey-ink; ground --grey-bg; edge --edge solid transparent | --text-11, --weight-700, --leading-tight | – | default | not clickable | not reached | its words | fixed words | none |
| Icon button | width --size-28; height --size-28 | 0 | – | --radius-6 | text --muted; ground transparent; edge 0 solid --line | --text-13, --weight-400, --leading-text | – | pointer | at least 44 × 44 px, 44 px high | in reading order | “More for KAN-201” | fixed words | pointer over: colours: text --muted; ground --tint-pressed; edge 0 solid --line. keyboard focus: outline: --edge-focus solid --focus. 820 px: size: width --size-touch; height --size-touch. 390 px: size: width --size-touch; height --size-touch |
| Loading bar | width 80%; height --size-11 | 0 | – | --radius-6 | text --ink; ground --line-soft | --text-13, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | none |
| Line, failed | – | --space-8 --space-10 | --space-8 | --radius-8 | text --bad-ink; ground --bad-bg; edge --edge solid --line; edge colour --bad-line | --text-12, --weight-400, --leading-text | – | default | not clickable | not reached | its words (alert) | fixed words | none |
| Link in a line, failed | – | 0 | --space-4 | – | text --bad-ink; ground transparent; edge 0 solid --line | --text-12, --weight-600, --leading-text | – | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | fixed words | keyboard focus: outline: --edge-focus solid --focus. 820 px: size: min-height --size-touch. 390 px: size: min-height --size-touch |
| Chip, at work | min-height --size-22 | --space-2 --space-8 | --space-4 | --radius-round | text --work-ink; ground --work-bg; edge --edge solid transparent | --text-11, --weight-700, --leading-tight | – | default | not clickable | not reached | its words | release.state | none |
| Chip, done | min-height --size-22 | --space-2 --space-8 | --space-4 | --radius-round | text --ok-ink; ground --ok-bg; edge --edge solid transparent | --text-11, --weight-700, --leading-tight | – | default | not clickable | not reached | its words | fixed words | none |
| Chip, needs you | min-height --size-22 | --space-2 --space-8 | --space-4 | --radius-round | text --warn-ink; ground --warn-bg; edge --edge solid transparent | --text-11, --weight-700, --leading-tight | – | default | not clickable | not reached | its words | fixed words | none |
| Button, small | min-height --size-28 | --space-4 --space-10 | --space-6 | --radius-8 | text --ink; ground --surface; edge --edge solid --line | --text-12, --weight-600, --leading-tight | – | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | fixed words | pointer over: colours: text --ink; ground --tint; edge --edge solid --line. pressed: colours: text --ink; ground --tint-pressed; edge --edge solid --line. keyboard focus: outline: --edge-focus solid --focus. off: colours: text --off-ink; ground --off-bg; edge --edge solid --line; edge colour --line, cursor: default. 820 px: size: min-height --size-touch. 390 px: size: min-height --size-touch |
| Missing list | – | 0 0 0 --space-16 | – | – | text --body | --text-12, --weight-400, --leading-text | – | default | not clickable | not reached | its words | release_ticket.reason | none |
| Line, needs you | – | --space-8 --space-10 | --space-8 | --radius-8 | text --warn-ink; ground --warn-bg; edge --edge solid --line; edge colour --warn-line | --text-12, --weight-400, --leading-text | – | default | not clickable | not reached | its words (status) | fixed words | none |
| Title of a ticket | – | 0 | – | – | text --ink | --text-18, --weight-700, --leading-tight | – | default | not clickable | not reached | its words | ticket.title | none |
| Link | – | 0 | --space-4 | – | text --accent; ground transparent; edge 0 solid --line | --text-12, --weight-600, --leading-text | – | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | release_ticket.release_id | pointer over: colours: text --accent-hover; ground transparent; edge 0 solid --line. pressed: colours: text --accent-pressed; ground transparent; edge 0 solid --line. keyboard focus: outline: --edge-focus solid --focus. 820 px: size: min-height --size-touch. 390 px: size: min-height --size-touch |
| Line, plain | – | --space-8 --space-10 | --space-8 | --radius-8 | text --body; ground --surface-quiet; edge --edge solid --line | --text-12, --weight-400, --leading-text | – | default | not clickable | not reached | its words (status) | fixed words | none |
| Line that goes away | max-width --size-chat | --space-12 --space-14 | --space-12 | --radius-10 | text --ink; ground --surface; edge --edge solid --warn-line; shadow --shadow-pop | --text-13, --weight-400, --leading-text | --layer-menu | default | not clickable | not reached | its words (status) | fixed words | none |

## Part: release.ask

### States

| State | Enters by | Leaves by | Data | Keyboard |
|---|---|---|---|---|
| `no_checks` | click on Approve when every check is skipped | click on Approve anyway → approving; click on Cancel, or Esc → draft | ops.commands = {} or all in ops.checks_off | Cancel has the focus; Esc closes |
| `close` | click on Close | click on Close the release → closed; click on Keep it, or Esc → running | POST …/close | Keep it has the focus; Esc closes the window |
| `add` | click on Add ticket | click on a ticket → added; the arrow key down → add_marked; no ticket has these letters → add_none; click on Cancel, or Esc → running | POST …/tickets; tickets of the project without an open release | the field has the focus; the arrow keys mark a row, Enter does nothing until one is marked |
| `add_marked` | an arrow key marks a ticket in the list | Enter → added; a letter is typed → add; click on Cancel, or Esc → running | none: only what the pointer or the keyboard does | the focus stays in the field; the arrow keys go to the next row that can be added; Enter adds the marked one |
| `add_handed` | click on Add ticket while the pull request is open | click on a ticket → running; click on Cancel, or Esc → handed_over | POST …/tickets; release.pr_number | the field has the focus |
| `add_none` | no ticket has the letters in the field | the field is cleared → add; click on Cancel, or Esc → running | 0 rows | the focus stays in the field |
| `accept` | click on Accept anyway | a reason is written → accept_ready; click on Cancel, or Esc → set_aside | POST …/tickets/{key}/join with accept and a reason | the field has the focus; Esc closes |
| `accept_ready` | a reason is written | click on Accept anyway: the window closes → joining; click on Cancel, or Esc → set_aside | reason | Enter in the field does not send; Tab, then Enter on Accept anyway |
| `accept_checking` | click on Accept anyway of a ticket that is still checked | a reason is written and Accept anyway clicked; until it has joined the row looks like row.joining → accepted; a reason is written and Accept anyway clicked, and the two branches change the same lines → conflict; click on Cancel, or Esc → checking | POST …/tickets/{key}/join with accept and a reason; nothing is known to be missing yet | the field has the focus; Esc closes |

### The seventeen kinds

| Kind | State, or why there is none |
|---|---|
| empty | `release.ask.add_none`, `release.ask.accept` |
| loading | none: the tickets of the project are already on the page |
| normal | `release.ask.close`, `release.ask.add`, `release.ask.add_handed`, `release.ask.accept_ready`, `release.ask.accept_checking`, `release.ask.no_checks` |
| long text | `release.ask.add` |
| Vietnamese text | `release.list.vietnamese` |
| many | `release.ask.add` |
| too many | none: the list in the window scrolls after eight rows |
| pointer over | none: its rows are the option of the app: question.card.hover |
| pressed | none: its rows are the option of the app: question.card.pressed |
| keyboard focus | `release.ask.accept`, `release.ask.add_marked` |
| disabled with its reason | `release.ask.accept`, `release.ask.add` |
| at work | `release.row.joining` |
| done | `release.head.closed`, `release.row.accepted` |
| failed | `release.row.accept_conflict`, `release.blocked.failed` |
| not connected | `release.list.offline` |
| changed by somebody else meanwhile | none: the answer of the server decides; a ticket another person took first is off with its reason: add |
| no right to change | none: the window does not open: list.no_right |

### Values

| Element | Size | Padding | Gap | Radius | Colours | Type size, weight, line height | Layer | Cursor | Click area on touch | Tab | Screen reader says | Data field | Changes |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Window | width 100%; max-width --size-panel | 0 | – | --radius-12 | text --ink; ground --surface; edge --edge solid --line | --text-13, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | none |
| Flag of a release | width --size-27; height --size-27 | 0 | – | --radius-6 | text --type-release; ground --type-release-bg | --text-13, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | none |
| Title of a release | – | 0 | – | – | text --ink | --text-18, --weight-700, --leading-tight | – | default | not clickable | not reached | its words | ticket.title | none |
| Release, second line | – | 0 | – | – | text --muted | --text-13, --weight-400, --leading-text | – | default | not clickable | not reached | its words | ticket.id, release.version, release.branch | none |
| Chip, plain | min-height --size-22 | --space-2 --space-8 | --space-4 | --radius-round | text --body; ground --surface; edge --edge solid transparent; edge colour --line | --text-11, --weight-700, --leading-tight | – | default | not clickable | not reached | its words | release.state | none |
| Release, count | – | 0 | – | – | text --muted | --text-13, --weight-400, --leading-text | – | default | not clickable | not reached | its words | release_ticket.state | none |
| Button, main | min-height --size-34 | --space-6 --space-14 | --space-6 | --radius-8 | text --on-accent; ground --accent; edge --edge solid --line; edge colour --accent | --text-13, --weight-600, --leading-tight | – | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | fixed words | pointer over: colours: text --on-accent; ground --accent-hover; edge --edge solid --line; edge colour --accent-hover. pressed: colours: text --on-accent; ground --accent-pressed; edge --edge solid --line; edge colour --accent-pressed. keyboard focus: outline: --edge-focus solid --focus. off: colours: text --off-ink; ground --off-bg; edge --edge solid --line; edge colour --line, cursor: default. 820 px: size: min-height --size-touch. 390 px: size: min-height --size-touch |
| Button | min-height --size-34 | --space-6 --space-14 | --space-6 | --radius-8 | text --ink; ground --surface; edge --edge solid --line | --text-13, --weight-600, --leading-tight | – | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | fixed words | pointer over: colours: text --ink; ground --tint; edge --edge solid --line. pressed: colours: text --ink; ground --tint-pressed; edge --edge solid --line. keyboard focus: outline: --edge-focus solid --focus. off: colours: text --off-ink; ground --off-bg; edge --edge solid --line; edge colour --line, cursor: default. 820 px: size: min-height --size-touch. 390 px: size: min-height --size-touch |
| Window, inside | – | --space-16 --space-20 | --space-12 | – | text --ink | --text-13, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | 390 px: padding: --space-14 --space-12 |
| List of the tickets | – | 0 | – | --radius-10 | text --ink; edge --edge solid --line | --text-13, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | none |
| Ticket in a release | – | --space-10 --space-12 | --space-4 --space-12 | – | text --ink | --text-13, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | pointer over: colours: text --ink; ground --tint. pressed: colours: text --ink; ground --tint-pressed |
| Ticket, key | – | 0 | – | – | text --muted | --text-11, --weight-400, --leading-text | – | default | not clickable | not reached | its words | ticket.id | none |
| Ticket title | – | 0 | --space-4 | – | text --ink; ground transparent; edge 0 solid --line | --text-13, --weight-600, --leading-text | – | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | ticket.title | pointer over: underline: underline. pressed: colours: text --accent-pressed; ground transparent; edge 0 solid --line. keyboard focus: outline: --edge-focus solid --focus. 820 px: size: min-height --size-touch. 390 px: size: min-height --size-touch |
| Chip, nothing yet | min-height --size-22 | --space-2 --space-8 | --space-4 | --radius-round | text --grey-ink; ground --grey-bg; edge --edge solid transparent | --text-11, --weight-700, --leading-tight | – | default | not clickable | not reached | its words | fixed words | none |
| Icon button | width --size-28; height --size-28 | 0 | – | --radius-6 | text --muted; ground transparent; edge 0 solid --line | --text-13, --weight-400, --leading-text | – | pointer | at least 44 × 44 px, 44 px high | in reading order | “More for KAN-201” | fixed words | pointer over: colours: text --muted; ground --tint-pressed; edge 0 solid --line. keyboard focus: outline: --edge-focus solid --focus. 820 px: size: width --size-touch; height --size-touch. 390 px: size: width --size-touch; height --size-touch |
| Dialog | width --size-dialog; max-width 100% | --space-20 | --space-14 | --radius-12 | text --ink; ground --surface; edge --edge solid --line; shadow --shadow-pop | --text-13, --weight-400, --leading-text | – | default | not clickable | not reached | “Approve without checks?” (dialog) | fixed words | none |
| Link | – | 0 | --space-4 | – | text --accent; ground transparent; edge 0 solid --line | --text-12, --weight-600, --leading-text | – | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | release.pr_number, release.pr_url | pointer over: colours: text --accent-hover; ground transparent; edge 0 solid --line. pressed: colours: text --accent-pressed; ground transparent; edge 0 solid --line. keyboard focus: outline: --edge-focus solid --focus. 820 px: size: min-height --size-touch. 390 px: size: min-height --size-touch |
| Chip, at work | min-height --size-22 | --space-2 --space-8 | --space-4 | --radius-round | text --work-ink; ground --work-bg; edge --edge solid transparent | --text-11, --weight-700, --leading-tight | – | default | not clickable | not reached | its words | release.state | none |
| Chip, done | min-height --size-22 | --space-2 --space-8 | --space-4 | --radius-round | text --ok-ink; ground --ok-bg; edge --edge solid transparent | --text-11, --weight-700, --leading-tight | – | default | not clickable | not reached | its words | fixed words | none |
| Missing list | – | 0 0 0 --space-16 | – | – | text --body | --text-12, --weight-400, --leading-text | – | default | not clickable | not reached | its words | release_ticket.reason | none |
| Chip, needs you | min-height --size-22 | --space-2 --space-8 | --space-4 | --radius-round | text --warn-ink; ground --warn-bg; edge --edge solid transparent | --text-11, --weight-700, --leading-tight | – | default | not clickable | not reached | its words | fixed words | none |
| Button, small | min-height --size-28 | --space-4 --space-10 | --space-6 | --radius-8 | text --ink; ground --surface; edge --edge solid --line | --text-12, --weight-600, --leading-tight | – | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | fixed words | pointer over: colours: text --ink; ground --tint; edge --edge solid --line. pressed: colours: text --ink; ground --tint-pressed; edge --edge solid --line. keyboard focus: outline: --edge-focus solid --focus. off: colours: text --off-ink; ground --off-bg; edge --edge solid --line; edge colour --line, cursor: default. 820 px: size: min-height --size-touch. 390 px: size: min-height --size-touch |
| Field | width 100%; min-height --size-34 | --space-6 --space-10 | – | --radius-8 | text --ink; ground --surface; edge --edge solid --line-strong | --text-13, --weight-400, --leading-text | – | default | at least 44 × 44 px, 44 px high | in reading order | the words of its label | fixed words | keyboard focus: outline: --edge-focus solid --focus. 820 px: size: width 100%; min-height --size-touch. 390 px: size: width 100%; min-height --size-touch |
| Option | width 100%; min-height --size-touch | --space-10 --space-12 | --space-12 | --radius-10 | text --ink; ground --surface; edge --edge solid --line | --text-13, --weight-400, --leading-text | – | pointer | at least 44 × 44 px, 54 px high | in reading order | its words | ticket.id, ticket.title | pointer over: colours: text --ink; ground --tint; edge --edge solid --line; edge colour --accent. pressed: colours: text --ink; ground --accent-soft; edge --edge solid --line; edge colour --accent. keyboard focus: outline: --edge-focus solid --focus. chosen: colours: text --ink; ground --accent-soft; edge --edge solid --line; edge colour --accent, cursor: default. off: colours: text --ink; ground --off-bg; edge --edge solid --line; edge colour --line, cursor: default |
| Missing list, in a window | – | 0 0 0 --space-16 | – | – | text --body | --text-13, --weight-400, --leading-text | – | default | not clickable | not reached | its words | release_ticket.reason | none |
| Field, long | width 100%; min-height --size-72 | --space-6 --space-10 | – | --radius-8 | text --ink; ground --surface; edge --edge solid --line-strong | --text-13, --weight-400, --leading-text | – | default | at least 44 × 44 px, grows with its text | in reading order | the words of its label | release_ticket.reason | keyboard focus: outline: --edge-focus solid --focus |

## Part: release.new

### States

| State | Enters by | Leaves by | Data | Keyboard |
|---|---|---|---|---|
| `form` | the type Release is picked in New Ticket | a title and a version are written → filled; click on Create Ticket without a title → wrong | ticket.type = release | the field Version has the focus |
| `filled` | a title and a version are written | click on Create Ticket → empty; another open release has this version → taken; click on Create Ticket with letters a branch cannot have → wrong_name; the version is cleared → form | ticket.title, release.version, release.branch | Tab goes through the controls in reading order |
| `wrong` | click on Create Ticket without a title or without a version | a title and a version are written → filled | nothing was sent | the focus goes to the field that is empty |
| `wrong_name` | click on Create Ticket with letters a branch name cannot have | another version is written → filled | release.version | the focus goes back to the field Version |
| `taken` | click on Create Ticket, and another open release has this version | another version is written → filled | the server refuses it | the focus goes back to the field Version |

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
| disabled with its reason | none: Create is always on, as today; what is wrong is said after the click: wrong |
| at work | none: the answer takes less than a second; the window stays until it is there |
| done | `release.list.empty` |
| failed | `release.new.wrong`, `release.new.wrong_name`, `release.new.taken` |
| not connected | none: New ticket behaves as today |
| changed by somebody else meanwhile | `release.new.taken` |
| no right to change | none: New ticket is not there for a person who may only read, as today |

### Values

| Element | Size | Padding | Gap | Radius | Colours | Type size, weight, line height | Layer | Cursor | Click area on touch | Tab | Screen reader says | Data field | Changes |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Window | width 100%; max-width --size-column | 0 | – | --radius-12 | text --ink; ground --surface; edge --edge solid --line | --text-13, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | none |
| Window, inside | – | --space-16 --space-20 | --space-12 | – | text --ink | --text-13, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | 390 px: padding: --space-14 --space-12 |
| New Ticket, label | – | 0 | – | – | text --muted | --text-11, --weight-700, --leading-text | – | default | not clickable | not reached | its words | fixed words | none |
| New Ticket, title | width 100%; min-height --size-34 | --space-6 --space-10 | – | --radius-8 | text --ink; ground --surface; edge --edge solid --line-strong | --text-14, --weight-600, --leading-text | – | default | at least 44 × 44 px, 44 px high | in reading order | the words of its label | ticket.title | keyboard focus: outline: --edge-focus solid --focus. 820 px: size: width 100%; min-height --size-touch. 390 px: size: width 100%; min-height --size-touch |
| New Ticket, type | min-height --size-34 | --space-6 --space-12 | --space-6 | --radius-8 | text --muted; ground --surface; edge --edge solid --line | --text-12, --weight-600, --leading-text | – | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | ticket.type | keyboard focus: outline: --edge-focus solid --focus. 820 px: size: min-height --size-touch. 390 px: size: min-height --size-touch |
| New Ticket, type that is picked | min-height --size-34 | --space-6 --space-12 | --space-6 | --radius-8 | text --ink; ground --accent-soft; edge --edge solid --line; edge colour --accent | --text-12, --weight-600, --leading-text | – | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | ticket.type | keyboard focus: outline: --edge-focus solid --focus. 820 px: size: min-height --size-touch. 390 px: size: min-height --size-touch |
| Field | width 100%; min-height --size-34 | --space-6 --space-10 | – | --radius-8 | text --ink; ground --surface; edge --edge solid --line-strong | --text-13, --weight-400, --leading-text | – | default | at least 44 × 44 px, 44 px high | in reading order | the words of its label | release.version | keyboard focus: outline: --edge-focus solid --focus. 820 px: size: width 100%; min-height --size-touch. 390 px: size: width 100%; min-height --size-touch |
| Button | min-height --size-34 | --space-6 --space-14 | --space-6 | --radius-8 | text --ink; ground --surface; edge --edge solid --line | --text-13, --weight-600, --leading-tight | – | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | fixed words | pointer over: colours: text --ink; ground --tint; edge --edge solid --line. pressed: colours: text --ink; ground --tint-pressed; edge --edge solid --line. keyboard focus: outline: --edge-focus solid --focus. off: colours: text --off-ink; ground --off-bg; edge --edge solid --line; edge colour --line, cursor: default. 820 px: size: min-height --size-touch. 390 px: size: min-height --size-touch |
| Button, main | min-height --size-34 | --space-6 --space-14 | --space-6 | --radius-8 | text --on-accent; ground --accent; edge --edge solid --line; edge colour --accent | --text-13, --weight-600, --leading-tight | – | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | fixed words | pointer over: colours: text --on-accent; ground --accent-hover; edge --edge solid --line; edge colour --accent-hover. pressed: colours: text --on-accent; ground --accent-pressed; edge --edge solid --line; edge colour --accent-pressed. keyboard focus: outline: --edge-focus solid --focus. off: colours: text --off-ink; ground --off-bg; edge --edge solid --line; edge colour --line, cursor: default. 820 px: size: min-height --size-touch. 390 px: size: min-height --size-touch |
| Line, failed | – | --space-8 --space-10 | --space-8 | --radius-8 | text --bad-ink; ground --bad-bg; edge --edge solid --line; edge colour --bad-line | --text-12, --weight-400, --leading-text | – | default | not clickable | not reached | its words (alert) | fixed words | none |
