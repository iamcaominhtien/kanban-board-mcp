# The board drives the release (A8)

Built by #497 (A8). Boards: `AutoFlow`, `AutoRules`.

How to read this page: open `drive.html` in a browser, no server or network needed; `drive.html?state=<id>` shows one state. `README.md` says how the pages, the lists and the names fit together, and what wins when two texts differ. The tables below are read from the page itself, so the page and its table cannot differ.

## Decided here

| What | Decided | The other choice, and why not |
|---|---|---|
| Waiting time for an answer | 10 minutes, a project setting | 30 minutes (`AutoRules`): #497 says 10 |
| Where the team stops | No new ticket starts above 100 − what is kept: “above 75%” | “At 75%” (`AutoRules`): #497 says above |
| Stop while it is paused | Not offered: the table of #494 has no such move. For the owner to confirm | Stop on a paused release: the run at work would be cut off without leaving the page |
| The run at work when the release is paused | It finishes; nothing new starts | It is cancelled: that is Stop |
| Settings for two accounts | The two limits once for each account, the other two once for the project | One pair for all: the limit belongs to an account |
| “Accept as it is” (#497) | “Accept anyway” | Two names for one action |
| Buttons of a running release | Pause, Stop, Add ticket, Close; paused: Go on, Add ticket, Close. The same on the release page | Pause and Stop alone: the head of #494 has four |
| The question of a set-aside ticket | One question with the same three answers in Needs you and on the release page; Needs you names the ticket and asks, the card, under its heading, gives the reason as `release.md` words it. It waits the set time, then “Leave it for later” | A second wording for each place |
| The question “the road is blocked” | It waits for the person; there is no time after which it answers itself | The suggestion “Pause” after 10 minutes: it already stands still |
| A card of the board | No field for an own answer: its options are all the board can do | A free field the board could not read |
| An answer by a person | Ten seconds with “Undo”, then it stands in the comments of the ticket | At once: every other answer has the ten seconds |
| “Change” after no answer | Only on a choice the board made itself. It stays until the release is ready | On every answer: a started run cannot be taken back |
| Settings | One “Save” for all four; a refused value names the account and the field, the bar keeps the last saved value, and typed text stays when somebody else saves. When both limits are passed, the later time counts | A save for each field: four buttons |

## Rules

- A question that stops the work is shown at once; the others wait their turn in Needs you.
- An answer that nobody gives in the waiting time takes the suggestion, and the card says so.
- A run that hit the usage limit keeps its place and does not count as a try.
- “Start anyway” names the first open blocker; a started run no longer says that it waits.
- With more than one open question the line says “answer 2 questions”, and “Answer” opens Needs you.
- The set-aside question and “the road is blocked” can be open together. When the default moves the set-aside ticket out, the other question is rewritten as `drive.ask.blocked_moved_out`; when the ticket is tried again or accepted, it is closed. “Answer” opens both (`drive.ask.both`). The release runs again as soon as an answer lets a ticket start: “Try once more” or “Accept anyway” on KAN-211, or “Start them without it”. “Leave it for later” alone rewrites the other question.
- A ticket in no release asks “Start anyway?” the same way; the line under it says only that the blocker is not Done.
- “Save” stays on when nothing was changed; the line “Saved” goes with the next typed value.
- “Stops the work” on the question of a set-aside ticket is the level of A3: the work of that ticket stands. The other tickets go on.

## What the page needs from the server beyond the ticket

- `release.pause_reason`, and for each account the used part and when it opens again.

## Before and after

`shots/before-drive.png`: Settings → AI today has no section for a team that works alone, and a release has no Pause or Stop.

<!-- made by check.mjs --write: do not edit below -->

## Part: drive.release

### States

| State | Enters by | Leaves by | Data | Keyboard |
|---|---|---|---|---|
| `running` | the page opens while this is so; or the board approves it (from plan.list.approving) | click on “Pause” → pausing; click on “Stop” → stop_ask; the usage goes above what you keep → usage; the usage of the week goes above what you keep → week; every ticket left waits for your answer → waiting; the usage reading is older than 5 h → no_reading; every ticket is in or moved out → all_in; the team is removed → team_gone; the team cannot work → team_unwell; the usage goes above what you keep while a ticket works → usage_finishing | release.state, release.pause_reason, release_ticket.state, ai.usage, ai_question.state | Tab: the buttons of the release, then the line under them |
| `pausing` | click on “Pause” (from running) | the board pauses it → paused; pausing fails → failed | release.state, release.pause_reason, release_ticket.state, ai.usage, ai_question.state | the focus stays on “Pause” |
| `paused` | the page opens while this is so; or the board pauses it (from pausing) | click on “Go on” → going_on | release.state, release.pause_reason, release_ticket.state, ai.usage, ai_question.state | Tab: the buttons of the release, then the line under them |
| `going_on` | click on “Go on” (from paused) | the board goes on → running; going on fails → go_on_failed | release.state, release.pause_reason, release_ticket.state, ai.usage, ai_question.state | the focus stays on “Go on” |
| `go_on_failed` | going on fails (from going_on) | click on “Try again” → going_on | release.state, release.pause_reason, release_ticket.state, ai.usage, ai_question.state | the focus goes to “Try again” |
| `stop_ask` | click on “Stop” (from running) | Esc or click on “Keep going” → running; click on “Stop the run” → stopping | release.state, release.pause_reason, release_ticket.state, ai.usage, ai_question.state | the focus goes to “Keep going”; Tab stays in the window; Esc closes it |
| `stopping` | click on “Stop the run” (from stop_ask) | the run is cancelled → stopped; stopping fails → stop_failed | release.state, release.pause_reason, release_ticket.state, ai.usage, ai_question.state | the focus stays on “Stop” |
| `stop_failed` | stopping fails (from stopping) | click on “Try again” → stopping | release.state, release.pause_reason, release_ticket.state, ai.usage, ai_question.state | the focus goes to “Try again” |
| `stopped` | the page opens while this is so; or the run is cancelled (from stopping) | click on “Go on” → running | release.state, release.pause_reason, release_ticket.state, ai.usage, ai_question.state | Tab: the buttons of the release, then the line under them |
| `waiting` | the page opens while this is so; or every ticket left waits for your answer (from running) | click on “Answer” → both; the question is answered → running | release.state, release.pause_reason, release_ticket.state, ai.usage, ai_question.state | Tab: the buttons of the release, then the line under them |
| `usage` | the page opens while this is so; or the usage goes above what you keep (from running) | the limit opens again → running; click on “Change what you keep” → normal | release.state, release.pause_reason, release_ticket.state, ai.usage, ai_question.state | Tab: the buttons of the release, then the line under them |
| `week` | the page opens while this is so; or the usage of the week goes above what you keep (from running) | the week’s limit opens again → running; click on “Change what you keep” → normal | release.state, release.pause_reason, release_ticket.state, ai.usage, ai_question.state | Tab: the buttons of the release, then the line under them |
| `usage_finishing` | the page opens while this is so; or the usage goes above what you keep while a ticket works (from running) | click on “Change what you keep” → normal; the run ends → usage; the limit opens again → running | release.state, release.pause_reason, release_ticket.state, ai.usage, ai_question.state | Tab: the buttons of the release, then the line under them |
| `limit_hit` | the page opens while this is so | the limit opens again → running | release.state, release.pause_reason, release_ticket.state, ai.usage, ai_question.state | Tab: the buttons of the release, then the line under them |
| `no_reading` | the page opens while this is so; or the usage reading is older than 5 h (from running) | a reading arrives → running | release.state, release.pause_reason, release_ticket.state, ai.usage, ai_question.state | Tab: the buttons of the release, then the line under them |
| `all_in` | the page opens while this is so; or every ticket is in or moved out (from running) | a ticket is added → running; click on “Before it goes out” → checks_ok | release.state, release.pause_reason, release_ticket.state, ai.usage, ai_question.state | Tab: the buttons of the release, then the line under them |
| `team_gone` | the page opens while this is so; or the team is removed (from running) | click on “Go on”, the tickets given to another team → running; click on “Go on” while the team is still gone → team_gone_failed | release.state, release.pause_reason, release_ticket.state, ai.usage, ai_question.state | Tab: the buttons of the release, then the line under them |
| `team_gone_failed` | the page opens while this is so; or click on “Go on” while the team is still gone (from team_gone) | click on “Go on” after the tickets have another team → running | release.state, release.pause_reason, release_ticket.state, ai.usage, ai_question.state | Tab: Open the teams, Go on |
| `team_unwell` | the page opens while this is so; or the team cannot work (from running) | click on “Go on” → going_on | release.state, release.pause_reason, release_ticket.state, ai.usage, ai_question.state | Tab: the buttons of the release, then the line under them |
| `failed` | pausing fails (from pausing) | click on “Try again” → pausing | release.state, release.pause_reason, release_ticket.state, ai.usage, ai_question.state | the focus goes to “Try again” |
| `offline` | the page opens while this is so | the connection is back → running | release.state, release.pause_reason, release_ticket.state, ai.usage, ai_question.state | Tab: the buttons of the release, then the line under them |
| `changed` | the page opens while this is so | 10 s pass → paused | release.state, release.pause_reason, release_ticket.state, ai.usage, ai_question.state | Tab: the buttons of the release, then the line under them |
| `no_right` | the page opens while this is so | the right is given → running | release.state, release.pause_reason, release_ticket.state, ai.usage, ai_question.state | Tab: nothing to press |

### The seventeen kinds

| Kind | State, or why there is none |
|---|---|
| empty | none: a release with no ticket cannot run: release.list.empty |
| loading | none: the page of the release loads it: release.list.loading |
| normal | `drive.release.running` |
| long text | none: see release.list.long |
| Vietnamese text | none: see release.list.vietnamese |
| many | none: see release.list.many |
| too many | none: a release has one head |
| pointer over | none: its buttons are the button of the app: checks.panel.button_hover |
| pressed | none: its buttons are the button of the app: checks.panel.button_pressed |
| keyboard focus | none: its buttons are the button of the app: checks.panel.button_focus |
| disabled with its reason | `drive.release.offline`, `drive.release.no_right` |
| at work | `drive.release.running`, `drive.release.pausing`, `drive.release.stopping`, `drive.release.going_on` |
| done | `drive.release.all_in` |
| failed | `drive.release.failed`, `drive.release.stop_failed`, `drive.release.go_on_failed` |
| not connected | `drive.release.offline` |
| changed by somebody else meanwhile | `drive.release.changed` |
| no right to change | `drive.release.no_right` |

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
| Release, what goes on | – | 0 | – | – | text --ink | --text-13, --weight-400, --leading-text | – | default | not clickable | not reached | its words | release_ticket.state, ticket.blocked_by, ai.usage.resets_at | none |
| Chip, needs you | min-height --size-22 | --space-2 --space-8 | --space-4 | --radius-round | text --warn-ink; ground --warn-bg; edge --edge solid transparent | --text-11, --weight-700, --leading-tight | – | default | not clickable | not reached | its words | release.state, ai_question.state | none |
| Button, main | min-height --size-34 | --space-6 --space-14 | --space-6 | --radius-8 | text --on-accent; ground --accent; edge --edge solid --line; edge colour --accent | --text-13, --weight-600, --leading-tight | – | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | fixed words | pointer over: colours: text --on-accent; ground --accent-hover; edge --edge solid --line; edge colour --accent-hover. pressed: colours: text --on-accent; ground --accent-pressed; edge --edge solid --line; edge colour --accent-pressed. keyboard focus: outline: --edge-focus solid --focus. off: colours: text --off-ink; ground --off-bg; edge --edge solid --line; edge colour --line, cursor: default. 820 px: size: min-height --size-touch. 390 px: size: min-height --size-touch |
| Line, needs you | – | --space-8 --space-10 | --space-8 | --radius-8 | text --warn-ink; ground --warn-bg; edge --edge solid --line; edge colour --warn-line | --text-12, --weight-400, --leading-text | – | default | not clickable | not reached | its words (status) | fixed words | none |
| Line, failed | – | --space-8 --space-10 | --space-8 | --radius-8 | text --bad-ink; ground --bad-bg; edge --edge solid --line; edge colour --bad-line | --text-12, --weight-400, --leading-text | – | default | not clickable | not reached | its words (alert) | fixed words | none |
| Link in a line, failed | – | 0 | --space-4 | – | text --bad-ink; ground transparent; edge 0 solid --line | --text-12, --weight-600, --leading-text | – | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | fixed words | keyboard focus: outline: --edge-focus solid --focus. 820 px: size: min-height --size-touch. 390 px: size: min-height --size-touch |
| Dialog | width --size-dialog; max-width 100% | --space-20 | --space-14 | --radius-12 | text --ink; ground --surface; edge --edge solid --line; shadow --shadow-pop | --text-13, --weight-400, --leading-text | – | default | not clickable | not reached | “Stop release 5.12?” (dialog) | fixed words | none |
| Button, small | min-height --size-28 | --space-4 --space-10 | --space-6 | --radius-8 | text --ink; ground --surface; edge --edge solid --line | --text-12, --weight-600, --leading-tight | – | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | fixed words | pointer over: colours: text --ink; ground --tint; edge --edge solid --line. pressed: colours: text --ink; ground --tint-pressed; edge --edge solid --line. keyboard focus: outline: --edge-focus solid --focus. off: colours: text --off-ink; ground --off-bg; edge --edge solid --line; edge colour --line, cursor: default. 820 px: size: min-height --size-touch. 390 px: size: min-height --size-touch |
| Link in a line, needs you | – | 0 | --space-4 | – | text --warn-ink; ground transparent; edge 0 solid --line | --text-12, --weight-600, --leading-text | – | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | fixed words | keyboard focus: outline: --edge-focus solid --focus. 820 px: size: min-height --size-touch. 390 px: size: min-height --size-touch |
| Line, plain | – | --space-8 --space-10 | --space-8 | --radius-8 | text --body; ground --surface-quiet; edge --edge solid --line | --text-12, --weight-400, --leading-text | – | default | not clickable | not reached | its words (status) | fixed words | none |
| Chip, done | min-height --size-22 | --space-2 --space-8 | --space-4 | --radius-round | text --ok-ink; ground --ok-bg; edge --edge solid transparent | --text-11, --weight-700, --leading-tight | – | default | not clickable | not reached | its words | release.state | none |
| Link | – | 0 | --space-4 | – | text --accent; ground transparent; edge 0 solid --line | --text-12, --weight-600, --leading-text | – | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | fixed words | pointer over: colours: text --accent-hover; ground transparent; edge 0 solid --line. pressed: colours: text --accent-pressed; ground transparent; edge 0 solid --line. keyboard focus: outline: --edge-focus solid --focus. 820 px: size: min-height --size-touch. 390 px: size: min-height --size-touch |

## Part: drive.start

### States

| State | Enters by | Leaves by | Data | Keyboard |
|---|---|---|---|---|
| `button` | the page opens while this is so; or Esc or click on “Cancel” (from asks) | click on “Run” → asks | ticket.blocked_by, release_ticket.state, ai_run.state | Tab: Run; Enter starts or asks |
| `asks` | click on “Run” (from button) | Esc or click on “Cancel” → button; click on “Start anyway” → starting | ticket.blocked_by, release_ticket.state, ai_run.state | the focus goes to “Cancel”; Tab stays in the window; Esc closes it |
| `starting` | click on “Start anyway” (from asks) | the run starts → started; starting fails → failed | ticket.blocked_by, release_ticket.state, ai_run.state | the focus stays on “Run” |
| `started` | the run starts (from starting) | the run ends → checking | ticket.blocked_by, release_ticket.state, ai_run.state | Tab: Run; Enter starts or asks |
| `failed` | starting fails (from starting) | click on “Try again” → starting | ticket.blocked_by, release_ticket.state, ai_run.state | the focus goes to “Try again” |
| `no_right` | the page opens while this is so | the right is given → button | ticket.blocked_by, release_ticket.state, ai_run.state | Tab: “Run”, which says why it is off |

### The seventeen kinds

| Kind | State, or why there is none |
|---|---|
| empty | none: the button belongs to a ticket |
| loading | none: it comes with the ticket window |
| normal | `drive.start.button` |
| long text | none: the question names two ticket keys, not titles |
| Vietnamese text | none: the words are the app’s; a title wraps: release.list.vietnamese |
| many | none: it asks once, and names the first open blocker |
| too many | none: it names one blocker |
| pointer over | none: its buttons are the button of the app: checks.panel.button_hover |
| pressed | none: its buttons are the button of the app: checks.panel.button_pressed |
| keyboard focus | none: its buttons are the button of the app: checks.panel.button_focus |
| disabled with its reason | `drive.start.no_right` |
| at work | `drive.start.starting`, `drive.start.started` |
| done | `drive.start.started` |
| failed | `drive.start.failed` |
| not connected | none: the button is off as every button: checks.panel.offline |
| changed by somebody else meanwhile | none: the ticket shows the new state: release.row.stopped |
| no right to change | `drive.start.no_right` |

### Values

| Element | Size | Padding | Gap | Radius | Colours | Type size, weight, line height | Layer | Cursor | Click area on touch | Tab | Screen reader says | Data field | Changes |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Window | width 100%; max-width --size-column | 0 | – | --radius-12 | text --ink; ground --surface; edge --edge solid --line | --text-13, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | none |
| Title of a ticket | – | 0 | – | – | text --ink | --text-18, --weight-700, --leading-tight | – | default | not clickable | not reached | its words | ticket.title | none |
| Window, inside | – | --space-16 --space-20 | --space-12 | – | text --ink | --text-13, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | 390 px: padding: --space-14 --space-12 |
| Chip, nothing yet | min-height --size-22 | --space-2 --space-8 | --space-4 | --radius-round | text --grey-ink; ground --grey-bg; edge --edge solid transparent | --text-11, --weight-700, --leading-tight | – | default | not clickable | not reached | its words | fixed words | none |
| Button, main | min-height --size-34 | --space-6 --space-14 | --space-6 | --radius-8 | text --on-accent; ground --accent; edge --edge solid --line; edge colour --accent | --text-13, --weight-600, --leading-tight | – | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | fixed words | pointer over: colours: text --on-accent; ground --accent-hover; edge --edge solid --line; edge colour --accent-hover. pressed: colours: text --on-accent; ground --accent-pressed; edge --edge solid --line; edge colour --accent-pressed. keyboard focus: outline: --edge-focus solid --focus. off: colours: text --off-ink; ground --off-bg; edge --edge solid --line; edge colour --line, cursor: default. 820 px: size: min-height --size-touch. 390 px: size: min-height --size-touch |
| Dialog | width --size-dialog; max-width 100% | --space-20 | --space-14 | --radius-12 | text --ink; ground --surface; edge --edge solid --line; shadow --shadow-pop | --text-13, --weight-400, --leading-text | – | default | not clickable | not reached | “KAN-207 waits for KAN-205. Start anyway?” (dialog) | fixed words | none |
| Button | min-height --size-34 | --space-6 --space-14 | --space-6 | --radius-8 | text --ink; ground --surface; edge --edge solid --line | --text-13, --weight-600, --leading-tight | – | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | fixed words | pointer over: colours: text --ink; ground --tint; edge --edge solid --line. pressed: colours: text --ink; ground --tint-pressed; edge --edge solid --line. keyboard focus: outline: --edge-focus solid --focus. off: colours: text --off-ink; ground --off-bg; edge --edge solid --line; edge colour --line, cursor: default. 820 px: size: min-height --size-touch. 390 px: size: min-height --size-touch |
| Chip, at work | min-height --size-22 | --space-2 --space-8 | --space-4 | --radius-round | text --work-ink; ground --work-bg; edge --edge solid transparent | --text-11, --weight-700, --leading-tight | – | default | not clickable | not reached | its words | fixed words | none |
| Line, failed | – | --space-8 --space-10 | --space-8 | --radius-8 | text --bad-ink; ground --bad-bg; edge --edge solid --line; edge colour --bad-line | --text-12, --weight-400, --leading-text | – | default | not clickable | not reached | its words (alert) | fixed words | none |
| Link in a line, failed | – | 0 | --space-4 | – | text --bad-ink; ground transparent; edge 0 solid --line | --text-12, --weight-600, --leading-text | – | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | fixed words | keyboard focus: outline: --edge-focus solid --focus. 820 px: size: min-height --size-touch. 390 px: size: min-height --size-touch |
| Line, plain | – | --space-8 --space-10 | --space-8 | --radius-8 | text --body; ground --surface-quiet; edge --edge solid --line | --text-12, --weight-400, --leading-text | – | default | not clickable | not reached | its words (status) | fixed words | none |

## Part: drive.ask

### States

| State | Enters by | Leaves by | Data | Keyboard |
|---|---|---|---|---|
| `set_aside` | the page opens while this is so; or click on “Undo” (from answering) | click on “Leave it for later” or “Try once more” → answering; click on “Accept anyway” → board_reason; nobody answers for the waiting time → defaulted | ai_question (asker board), release_ticket.reason, release_ticket.attempts | Tab: each answer, the field, Send |
| `both` | the page opens while this is so; or click on “Answer” (from drive.release.waiting) | click on “Leave it for later” or “Try once more” → answering; click on an answer of the second question → blocked_answering; click on “Accept anyway” → board_reason; nobody answers for the waiting time → blocked_moved_out | ai_question (asker board), release_ticket.reason, release_ticket.attempts | Tab: each answer, the field, Send |
| `blocked` | the page opens while this is so; or click on “Undo” (from blocked_answering) | click on an answer → blocked_answering | ai_question (asker board), release_ticket.reason, release_ticket.attempts | Tab: each answer, the field, Send |
| `answering` | click on “Leave it for later” or “Try once more” (from set_aside) | 10 s pass, “Leave it for later” was picked → answered; 10 s pass, “Try once more” was picked → answered_try; click on “Undo” → set_aside | ai_question (asker board), release_ticket.reason, release_ticket.attempts | the focus goes to “Undo” |
| `blocked_answering` | click on an answer of the second question (from both) | 10 s pass, “Pause” was picked → paused; 10 s pass, “Start them without it” was picked → answered_blocked; 10 s pass, “Move the waiting tickets out too” was picked → all_in; click on “Undo” → blocked | ai_question (asker board), release_ticket.reason, release_ticket.attempts | the focus goes to “Undo” |
| `answered` | 10 s pass, “Leave it for later” was picked (from answering) | none: the question is answered; it stays as a record | ai_question (asker board), release_ticket.reason, release_ticket.attempts | Tab: each answer, the field, Send |
| `changing` | click on “Change” (from defaulted) | click on “Try once more” → changed_try; click on “Accept anyway” → board_reason; Esc or click on “Keep it” → defaulted | ai_question (asker board), release_ticket.reason, release_ticket.attempts | the focus goes to the answer it went on with |
| `answered_try` | 10 s pass, “Try once more” was picked (from answering) | the run starts → running | ai_question (asker board), release_ticket.reason, release_ticket.attempts | Tab: each answer, the field, Send |
| `answered_accept` | the page opens while this is so | it has joined → running | ai_question (asker board), release_ticket.reason, release_ticket.attempts | Tab: each answer, the field, Send |
| `answered_blocked` | the page opens while this is so; or 10 s pass, “Start them without it” was picked (from blocked_answering) | the runs start → running | ai_question (asker board), release_ticket.reason, release_ticket.attempts | Tab: each answer, the field, Send |
| `defaulted` | the page opens while this is so; or nobody answers for the waiting time (from set_aside) | click on “Change” → changing | ai_question (asker board), release_ticket.reason, release_ticket.attempts | Tab: each answer, the field, Send |
| `changed_try` | the page opens while this is so; or click on “Try once more” (from changing) | the run starts → running | ai_question (asker board), release_ticket.reason, release_ticket.attempts | Tab: each answer, the field, Send |
| `no_note` | the page opens while this is so | click on “Leave it for later” or “Try once more” → answering; click on “Accept anyway” → board_reason | ai_question (asker board), release_ticket.reason, release_ticket.attempts | Tab: each answer, the field, Send |
| `blocked_moved_out` | the page opens while this is so; or nobody answers for the waiting time (from both) | click on an answer → blocked_answering | ai_question (asker board), release_ticket.reason, release_ticket.attempts | Tab: each answer, the field, Send |
| `blocked_question` | the page opens while this is so | click on an answer → blocked_answering | ai_question (asker board), release_ticket.reason, release_ticket.attempts | Tab: each answer, the field, Send |

### The seventeen kinds

| Kind | State, or why there is none |
|---|---|
| empty | none: the board asks only about a ticket |
| loading | none: the card loads with the list: question.list.loading |
| normal | `drive.ask.set_aside` |
| long text | none: see question.card.long |
| Vietnamese text | none: see question.card.vietnamese |
| many | `drive.ask.both` |
| too many | none: the card has at most three answers |
| pointer over | none: an answer under the pointer: question.card.hover |
| pressed | none: an answer pressed: question.card.pressed |
| keyboard focus | none: an answer with the keyboard: question.card.focus |
| disabled with its reason | none: see question.card.no_right |
| at work | `drive.ask.answering`, `drive.ask.blocked_answering` |
| done | `drive.ask.answered`, `drive.ask.answered_try`, `drive.ask.answered_accept`, `drive.ask.answered_blocked`, `drive.ask.defaulted`, `drive.ask.changed_try` |
| failed | none: see question.card.send_failed |
| not connected | none: see question.card.offline |
| changed by somebody else meanwhile | none: see question.card.answered_by_other |
| no right to change | none: see question.card.no_right |

### Values

| Element | Size | Padding | Gap | Radius | Colours | Type size, weight, line height | Layer | Cursor | Click area on touch | Tab | Screen reader says | Data field | Changes |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Window | width 100%; max-width --size-column | 0 | – | --radius-12 | text --ink; ground --surface; edge --edge solid --line | --text-13, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | none |
| Window, inside | – | --space-16 --space-20 | --space-12 | – | text --ink | --text-13, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | 390 px: padding: --space-14 --space-12 |
| Question card | – | --space-14 --space-16 | --space-12 | --radius-12 | text --ink; ground --ask-bg; edge --edge solid --ask-line | --text-13, --weight-400, --leading-text | – | default | not clickable | not reached | “The board asks” | fixed words | 390 px: padding: --space-12 |
| Avatar of an AI | width --size-30; height --size-30 | 0 | – | --radius-8 | text --board; ground --board-bg | --text-13, --weight-400, --leading-text | – | default | not clickable | not reached | nothing | fixed words | none |
| Question, who | – | 0 | – | – | text --ink | --text-14, --weight-700, --leading-tight | – | default | not clickable | not reached | its words | question.asker | none |
| Question, when | – | 0 | – | – | text --ask-muted | --text-12, --weight-400, --leading-text | – | default | not clickable | not reached | its words | question.ticket_id, question.asked_at | none |
| Chip, needs you | min-height --size-22 | --space-2 --space-8 | --space-4 | --radius-round | text --warn-ink; ground --warn-bg; edge --edge solid transparent | --text-11, --weight-700, --leading-tight | – | default | not clickable | not reached | its words | question.level | none |
| Question, text | – | 0 | – | – | text --ink | --text-14, --weight-400, --leading-text | – | default | not clickable | not reached | its words | question.text | none |
| Options | – | 0 | --space-8 | – | text --ink | --text-13, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | none |
| Option | width 100%; min-height --size-touch | --space-10 --space-12 | --space-12 | --radius-10 | text --ink; ground --surface; edge --edge solid --line | --text-13, --weight-400, --leading-text | – | pointer | at least 44 × 44 px, 59 px high | in reading order | its words | question.options[] | pointer over: colours: text --ink; ground --tint; edge --edge solid --line; edge colour --accent. pressed: colours: text --ink; ground --accent-soft; edge --edge solid --line; edge colour --accent. keyboard focus: outline: --edge-focus solid --focus. chosen: colours: text --ink; ground --accent-soft; edge --edge solid --line; edge colour --accent, cursor: default. off: colours: text --ink; ground --off-bg; edge --edge solid --line; edge colour --line, cursor: default |
| Option, name | – | 0 | – | – | text --ink | --text-14, --weight-700, --leading-text | – | pointer | not clickable | not reached | its words | question.options[].label | none |
| Chip, done | min-height --size-22 | --space-2 --space-8 | --space-4 | --radius-round | text --ok-ink; ground --ok-bg; edge --edge solid transparent | --text-11, --weight-700, --leading-tight | – | pointer | not clickable | not reached | its words | question.options[].suggested | none |
| Option, cost | – | 0 | – | – | text --muted | --text-12, --weight-400, --leading-text | – | pointer | not clickable | not reached | its words | question.options[].cost | none |
| Question, last line | – | 0 | --space-8 | – | text --ask-muted | --text-12, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | none |
| Link | – | 0 | --space-4 | – | text --accent; ground transparent; edge 0 solid --line | --text-12, --weight-600, --leading-text | – | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | fixed words | pointer over: colours: text --accent-hover; ground transparent; edge 0 solid --line. pressed: colours: text --accent-pressed; ground transparent; edge 0 solid --line. keyboard focus: outline: --edge-focus solid --focus. 820 px: size: min-height --size-touch. 390 px: size: min-height --size-touch |
| Ten seconds | – | 0 | --space-10 | – | text --ink | --text-14, --weight-600, --leading-text | – | default | not clickable | not reached | its words | fixed words | none |
| Ten seconds, line | – | 0 | – | – | text --ask-muted | --text-12, --weight-600, --leading-text | – | default | not clickable | not reached | its words (status) | question.undo_until | none |
| Button | min-height --size-34 | --space-6 --space-14 | --space-6 | --radius-8 | text --ink; ground --surface; edge --edge solid --line | --text-13, --weight-600, --leading-tight | – | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | fixed words | pointer over: colours: text --ink; ground --tint; edge --edge solid --line. pressed: colours: text --ink; ground --tint-pressed; edge --edge solid --line. keyboard focus: outline: --edge-focus solid --focus. off: colours: text --off-ink; ground --off-bg; edge --edge solid --line; edge colour --line, cursor: default. 820 px: size: min-height --size-touch. 390 px: size: min-height --size-touch |
| Title of a ticket | – | 0 | – | – | text --ink | --text-18, --weight-700, --leading-tight | – | default | not clickable | not reached | its words | ticket.title | none |
| Avatar of an AI, small | width --size-24; height --size-24 | 0 | – | --radius-6 | text --team-frontend; ground --team-frontend-bg | --text-13, --weight-400, --leading-text | – | default | not clickable | not reached | nothing | fixed words | none |
| Answer that counts | – | 0 | --space-10 | – | text --ink | --text-14, --weight-600, --leading-text | – | default | not clickable | not reached | its words | question.answer | none |

## Part: drive.settings

### States

| State | Enters by | Leaves by | Data | Keyboard |
|---|---|---|---|---|
| `normal` | the page opens while this is so; or click on “Change what you keep” (from drive.release.usage) | click on “What AI may do without you” → normal; a value is typed → edited; 0 is typed for the waiting time → wait_always; there is no usage reading → no_reading; the usage goes above what you keep → over | ai_account_state.keep_five_hour, ai_account_state.keep_week, ops.wait_minutes, ops.max_tickets, ai.usage | Tab: the four fields from the top, then Save |
| `edited` | a value is typed (from normal) | click on “Save” → saving; a value out of range is typed → wrong; Esc → normal | ai_account_state.keep_five_hour, ai_account_state.keep_week, ops.wait_minutes, ops.max_tickets, ai.usage | Tab: the four fields from the top, then Save |
| `wrong` | a value out of range is typed (from edited) | the value is corrected → edited | ai_account_state.keep_five_hour, ai_account_state.keep_week, ops.wait_minutes, ops.max_tickets, ai.usage | Tab: the four fields from the top, then Save |
| `saving` | click on “Save” (from edited) | the board saves it → saved; the board refuses a value (422) → wrong; saving fails → failed | ai_account_state.keep_five_hour, ai_account_state.keep_week, ops.wait_minutes, ops.max_tickets, ai.usage | the focus stays on “Save” |
| `saved` | the board saves it (from saving) | a value is typed → edited | ai_account_state.keep_five_hour, ai_account_state.keep_week, ops.wait_minutes, ops.max_tickets, ai.usage | Tab: the four fields from the top, then Save |
| `failed` | saving fails (from saving) | click on “Try again” → saving | ai_account_state.keep_five_hour, ai_account_state.keep_week, ops.wait_minutes, ops.max_tickets, ai.usage | the focus goes to “Try again” |
| `wait_always` | 0 is typed for the waiting time (from normal) | a number is typed → edited | ai_account_state.keep_five_hour, ai_account_state.keep_week, ops.wait_minutes, ops.max_tickets, ai.usage | Tab: the four fields from the top, then Save |
| `no_reading` | the page opens while this is so; or there is no usage reading (from normal) | a reading arrives → normal | ai_account_state.keep_five_hour, ai_account_state.keep_week, ops.wait_minutes, ops.max_tickets, ai.usage | Tab: the four fields from the top, then Save |
| `over` | the page opens while this is so; or the usage goes above what you keep (from normal) | the limit opens again → normal | ai_account_state.keep_five_hour, ai_account_state.keep_week, ops.wait_minutes, ops.max_tickets, ai.usage | Tab: the four fields from the top, then Save |
| `wrong_wait` | the page opens while this is so | the value is corrected → edited | ai_account_state.keep_five_hour, ai_account_state.keep_week, ops.wait_minutes, ops.max_tickets, ai.usage | Tab: the four fields from the top, then Save |
| `accounts` | the page opens while this is so | a value is typed → edited | ai_account_state.keep_five_hour, ai_account_state.keep_week, ops.wait_minutes, ops.max_tickets, ai.usage | Tab: the four fields from the top, then Save |
| `no_account` | the page opens while this is so | an account signs in → normal | ai_account_state.keep_five_hour, ai_account_state.keep_week, ops.wait_minutes, ops.max_tickets, ai.usage | Tab: the four fields from the top, then Save |
| `loading` | the page opens while this is so; or click on “Try again” (from load_failed) | the settings arrive → normal; the request fails → load_failed | ai_account_state.keep_five_hour, ai_account_state.keep_week, ops.wait_minutes, ops.max_tickets, ai.usage | nothing to reach |
| `load_failed` | the request fails (from loading) | click on “Try again” → loading | ai_account_state.keep_five_hour, ai_account_state.keep_week, ops.wait_minutes, ops.max_tickets, ai.usage | the focus goes to “Try again” |
| `offline` | the page opens while this is so | the connection is back → normal | ai_account_state.keep_five_hour, ai_account_state.keep_week, ops.wait_minutes, ops.max_tickets, ai.usage | Tab: the four fields from the top, then Save |
| `changed` | the page opens while this is so | 10 s pass → normal | ai_account_state.keep_five_hour, ai_account_state.keep_week, ops.wait_minutes, ops.max_tickets, ai.usage | Tab: the four fields from the top, then Save |
| `no_right` | the page opens while this is so | the right is given → normal | ai_account_state.keep_five_hour, ai_account_state.keep_week, ops.wait_minutes, ops.max_tickets, ai.usage | Tab: the fields, which cannot be typed in |

### The seventeen kinds

| Kind | State, or why there is none |
|---|---|
| empty | none: each of the four always has a value |
| loading | `drive.settings.loading` |
| normal | `drive.settings.normal` |
| long text | none: the labels are fixed |
| Vietnamese text | none: the labels are fixed; the app is in English |
| many | `drive.settings.accounts` |
| too many | none: there are four settings |
| pointer over | none: its buttons are the button of the app: checks.panel.button_hover |
| pressed | none: its buttons are the button of the app: checks.panel.button_pressed |
| keyboard focus | none: its buttons are the button of the app: checks.panel.button_focus |
| disabled with its reason | `drive.settings.no_right`, `drive.settings.offline` |
| at work | `drive.settings.saving` |
| done | `drive.settings.saved` |
| failed | `drive.settings.failed`, `drive.settings.wrong`, `drive.settings.wrong_wait` |
| not connected | `drive.settings.offline` |
| changed by somebody else meanwhile | `drive.settings.changed` |
| no right to change | `drive.settings.no_right` |

### Values

| Element | Size | Padding | Gap | Radius | Colours | Type size, weight, line height | Layer | Cursor | Click area on touch | Tab | Screen reader says | Data field | Changes |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Window | width 100%; max-width --size-panel | 0 | – | --radius-12 | text --ink; ground --surface; edge --edge solid --line | --text-13, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | none |
| Window, inside | – | --space-16 --space-20 | --space-12 | – | text --ink | --text-13, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | 390 px: padding: --space-14 --space-12 |
| Field, number | width --size-72; min-height --size-34 | --space-6 --space-10 | – | --radius-8 | text --ink; ground --surface; edge --edge solid --line-strong | --text-13, --weight-400, --leading-text | – | default | at least 44 × 44 px, 44 px high | in reading order | the words of its label | ai_account_state.keep_five_hour, ai_account_state.keep_week, ops.question_wait_minutes, ops.max_tickets | keyboard focus: outline: --edge-focus solid --focus. 820 px: size: width --size-72; min-height --size-touch. 390 px: size: width --size-72; min-height --size-touch |
| Usage bar | – | 0 | --space-6 | – | text --ink | --text-13, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | none |
| Usage bar, used | height 100% | 0 | – | – | text --ink; ground --work-dot | --text-13, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | none |
| Usage bar, kept for you | height 100% | 0 | – | – | text --ink; ground --warn-line | --text-13, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | none |
| Usage bar, words | – | 0 | – | – | text --muted | --text-13, --weight-400, --leading-text | – | default | not clickable | not reached | its words | ai.usage.used, ai_account_state.keep_five_hour | none |
| Button, main | min-height --size-34 | --space-6 --space-14 | --space-6 | --radius-8 | text --on-accent; ground --accent; edge --edge solid --line; edge colour --accent | --text-13, --weight-600, --leading-tight | – | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | fixed words | pointer over: colours: text --on-accent; ground --accent-hover; edge --edge solid --line; edge colour --accent-hover. pressed: colours: text --on-accent; ground --accent-pressed; edge --edge solid --line; edge colour --accent-pressed. keyboard focus: outline: --edge-focus solid --focus. off: colours: text --off-ink; ground --off-bg; edge --edge solid --line; edge colour --line, cursor: default. 820 px: size: min-height --size-touch. 390 px: size: min-height --size-touch |
| Link | – | 0 | --space-4 | – | text --accent; ground transparent; edge 0 solid --line | --text-12, --weight-600, --leading-text | – | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | fixed words | pointer over: colours: text --accent-hover; ground transparent; edge 0 solid --line. pressed: colours: text --accent-pressed; ground transparent; edge 0 solid --line. keyboard focus: outline: --edge-focus solid --focus. 820 px: size: min-height --size-touch. 390 px: size: min-height --size-touch |
| Line under a field, wrong | – | 0 | – | – | text --bad-ink | --text-12, --weight-700, --leading-text | – | default | not clickable | not reached | its words (alert) | fixed words | none |
| Line, plain | – | --space-8 --space-10 | --space-8 | --radius-8 | text --body; ground --surface-quiet; edge --edge solid --line | --text-12, --weight-400, --leading-text | – | default | not clickable | not reached | its words (status) | fixed words | none |
| Line, failed | – | --space-8 --space-10 | --space-8 | --radius-8 | text --bad-ink; ground --bad-bg; edge --edge solid --line; edge colour --bad-line | --text-12, --weight-400, --leading-text | – | default | not clickable | not reached | its words (alert) | fixed words | none |
| Link in a line, failed | – | 0 | --space-4 | – | text --bad-ink; ground transparent; edge 0 solid --line | --text-12, --weight-600, --leading-text | – | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | fixed words | keyboard focus: outline: --edge-focus solid --focus. 820 px: size: min-height --size-touch. 390 px: size: min-height --size-touch |
| Line, needs you | – | --space-8 --space-10 | --space-8 | --radius-8 | text --warn-ink; ground --warn-bg; edge --edge solid --line; edge colour --warn-line | --text-12, --weight-400, --leading-text | – | default | not clickable | not reached | its words (status) | fixed words | none |
| Loading bar | width 80%; height --size-11 | 0 | – | --radius-6 | text --ink; ground --line-soft | --text-13, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | none |
