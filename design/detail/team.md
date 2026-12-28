# Asking a team how it goes (C3)

Built by #537 (C3). Board: `BoardAiTeams`.

How to read this page: open `team.html` in a browser, no server or network needed; `team.html?state=<id>` shows one state. `README.md` says how the pages, the lists and the names fit together, and what wins when two texts differ. The tables below are read from the page itself, so the page and its table cannot differ.

## Decided here

| What | Decided | The other choice, and why not |
|---|---|---|
| `team.talk` | The page behind one check-in: 1. what the board knew, 2. the question and the answer, and how it ended | Only the answer: the owner could not see that the board looked first |
| Which team asks first | Never a team that is explained: a command that runs, an open question or a pause ends it as `not_needed`, with the reason | Ask all: each question is a turn on the owner’s plan |
| The words of the question on the page | “What is done, what is next, does anything stop you?” | The whole text with the call: it is for the AI |
| An answer that is blocked | “The Docs team cannot go on”, with “Answer on the ticket” and “No”. It also stands under “Needs your yes” | “Yes” and “No”: the team waits for words, not for a yes |
| No answer after 15 minutes | “Stop it and go on in the same conversation? Nothing it wrote is lost.” with Yes and No. No: I leave this run alone for 2 hours | “Restart”: sounds as if work was lost |
| A ticket of a running release | “No answer for 15 minutes” without a button | The offer to stop it: that sets the ticket aside (A6) |
| `team.ticket` | One line on the ticket, “How it goes”, with the last answer and the button “Ask the team” | Only in the activity: it would scroll away |
| “Ask the team” | Asks at once. It says “Uses your Claude plan” beside it | A window that asks once more: one turn is little, and the words are there |
| At most 3 teams in one look | The fourth is asked at the next look, and the page says so | Drop it: nobody would know |
| An AI in somebody’s own window | Only “Last sign of life 14:20”, no button | A button that can never work |
| Other than on the board | “Back to Today” stands beside “Open the ticket”: the page opens from the desk | As on the board: “Open the ticket” alone. The only way back would be the tab |

## Rules

- What the board knew is what it knew when it asked. It does not change afterwards.
- The page shows the answer as it was given, cut after 400 characters with “…”.
- Who may press “Ask the team”: who may start a run on that ticket.
- “Ask the team” is at work until there is an answer; after that it can be pressed again. The 2 hours count only for what Board AI asks by itself (#537, step 8).
- The question does not reach the run within 8 seconds: nobody was asked, nothing waits, and the page says when Board AI looks again (`team.talk.not_live`).
- The limit is reached: no question, also not by hand, and the page says until when.
- The team was deleted after it was asked: its name stays as text and its face is grey, nothing else changes (as an entry of the log keeps the name of a member who left).
- The examples are four tickets: KAN-145 answers, KAN-172 cannot go on, KAN-174 does not answer, KAN-214 is in a running release. A move between them shows how the page changes; the ticket stays the same in the app.
- “Last sign of life” is the time of the newest thing the board got from that AI: a step, a call or a comment.
- What the owner writes on the ticket goes to the team as every comment to a team does today. There is no second way to answer.
- `team.talk` opens from the desk (“How I asked”) and from the ticket. “Back to Today” goes to the desk.
- “You asked …” stands in the activity when a person pressed the button, “Board AI asked …” when it asked by itself.
- A Yes to “Stop it and go on in the same conversation” stops the run and starts it again with its conversation. The page then says “The Frontend team goes on”, and the activity of the ticket says who said yes.
- A question that is open, a pause, a run that ended or a command that runs is said in the one line of the result, in the place of the answer.

## What the page needs from the server beyond the ticket

- `GET /api/projects/{id}/board-ai/checkins/{id}` for the page behind one check-in, and `?since=` for “Asked earlier today”.
- `known`: `last_step` (text and time), `quiet_seconds`, `command` (name and start, or null), `tasks` (`"2 of 6"`), `run` (its state and whether a question is open).
- `not_needed` has `reason`: `command`, `question`, `paused`, `ended`, `not_live`. The page writes the line from it.
- `asked_by`: null for Board AI, else the member who pressed “Ask the team”.
- `POST /api/tickets/{id}/ask-team` answers with the row of the check-in, also when it is `not_needed`.

## Before and after

`team.html?state=team.ticket.normal&before=1`: today a run that is quiet looks the same as one that works.

<!-- made by check.mjs --write: do not edit below -->

## Part: team.talk

### States

| State | Enters by | Leaves by | Data | Keyboard |
|---|---|---|---|---|
| `answered` | the page opens while this is so; or the team answers (from asked); or 10 s pass (from changed); or the connection is back (from offline); or the answer arrives (from loading); or click on “How I asked” (from team.ticket.normal) | click on “Open the ticket” → normal; click on “Back to Today”, or Esc → normal; the run ends → changed; the connection is lost → offline | board_checkin.state (`answered`) | Tab goes through the buttons in reading order |
| `morning` | the page opens while this is so; or click on “How I asked” (from desk.page.normal) | click on “Open the ticket” → normal; click on “Back to Today”, or Esc → normal | the board_checkin of 07:02, KAN-140 | Tab goes through the buttons in reading order |
| `looking` | the page opens while this is so | 25 minutes are over and nothing explains it → asked; the board knows the answer → not_needed; a question of the run is open → question; the team is paused → paused; the run has ended → ended; it is the AI in your own window → outside; the 5-hour limit is reached → limit; 3 teams were asked in this look → three; the question cannot be sent → failed | a look runs; nothing is asked yet | Tab goes through the buttons in reading order |
| `asked` | 25 minutes are over and nothing explains it (from looking); or click on “Try again” (from failed) | the team answers → answered; the team says that it cannot go on (the example is KAN-172) → blocked; the run does not take the question within 8 seconds → not_live; 15 minutes pass (the example is KAN-174) → no_answer; 15 minutes pass, and the run belongs to a release (the example is KAN-214) → no_answer_release; click on “Open the ticket” → normal; click on “Back to Today”, or Esc → normal | board_checkin.state (`asked`) | Tab goes through the buttons in reading order |
| `not_live` | the run does not take the question within 8 seconds (from asked) | click on “Open the ticket” → normal; click on “Back to Today”, or Esc → normal | board_checkin.state (`not_needed`): `tell_if_live` said `not_live`, or nothing within 8 seconds | Tab goes through the buttons in reading order |
| `blocked` | the team says that it cannot go on (the example is KAN-172) (from asked) | click on “Answer on the ticket”, or Enter → blocked; click on “No” → left; click on “Open the ticket” → normal; click on “Back to Today”, or Esc → normal | the answer says that something stops it: a suggestion of the kind `answer` | the focus is on “Answer on the ticket” |
| `left` | click on “No” (from blocked) | click on “Open the ticket” → normal; click on “Back to Today”, or Esc → normal | board_checkin: asked_at, answered_at, answer, state, known; the run | the focus goes to the heading |
| `no_answer` | 15 minutes pass (the example is KAN-174) (from asked); or the right is given (from no_right) | click on “Yes”, or Enter → restarted; click on “No” → alone; click on “Open the ticket” → normal; click on “Back to Today”, or Esc → normal | board_checkin.state (`no_answer`): a suggestion of the kind `restart` | the focus is on “Yes” |
| `restarted` | click on “Yes”, or Enter (from no_answer) | click on “Open the ticket” → normal; click on “Back to Today”, or Esc → normal | the run goes on in the same conversation | the focus goes to the heading |
| `alone` | click on “No” (from no_answer) | click on “Open the ticket” → normal; click on “Back to Today”, or Esc → normal | board_checkin: asked_at, answered_at, answer, state, known; the run | the focus goes to the heading |
| `no_answer_release` | 15 minutes pass, and the run belongs to a release (the example is KAN-214) (from asked) | click on “Open the ticket” → normal; click on “Back to Today”, or Esc → normal | board_checkin.state (`no_answer`), the run has a release that is running | Tab goes through the buttons in reading order |
| `not_needed` | the board knows the answer (from looking) | click on “Open the ticket” → normal; click on “Back to Today”, or Esc → normal | board_checkin.state (`not_needed`), known.command | Tab goes through the buttons in reading order |
| `question` | the page opens while this is so; or a question of the run is open (from looking) | click on “Answer on the ticket”, or Enter → blocked; click on “Back to Today”, or Esc → normal | board_checkin.state (`not_needed`), known.question | the focus is on “Answer on the ticket” |
| `paused` | the page opens while this is so; or the team is paused (from looking) | click on “Open the ticket” → normal; click on “Back to Today”, or Esc → normal | board_checkin.state (`not_needed`), known.run (`paused`) | Tab goes through the buttons in reading order |
| `ended` | the page opens while this is so; or the run has ended (from looking) | click on “Open the ticket” → normal; click on “Back to Today”, or Esc → normal | board_checkin.state (`not_needed`), known.run (`ended`) | Tab goes through the buttons in reading order |
| `outside` | it is the AI in your own window (from looking) | click on “Open the ticket” → outside; click on “Back to Today”, or Esc → normal | the last call of the member over MCP | Tab goes through the buttons in reading order |
| `limit` | the 5-hour limit is reached (from looking) | click on “See what you keep” → over; click on “Open the ticket” → normal; click on “Back to Today”, or Esc → normal | the 5-hour window of the account | Tab goes through the buttons in reading order |
| `three` | 3 teams were asked in this look (from looking) | click on “Open the ticket” → normal; click on “Back to Today”, or Esc → normal | 3 questions in this look | Tab goes through the buttons in reading order |
| `cut` | the page opens while this is so | click on “Open the ticket” → normal; click on “Back to Today”, or Esc → normal | board_checkin.answer: the first 400 characters and “…”; the comment holds all of it | Tab goes through the buttons in reading order |
| `vietnamese` | the page opens while this is so | click on “Open the ticket” → normal; click on “Back to Today”, or Esc → normal | board_checkin: asked_at, answered_at, answer, state, known; the run | Tab goes through the buttons in reading order |
| `many` | the page opens while this is so | click on “See all 9 in the log” → normal; click on “Open the ticket” → normal; click on “Back to Today”, or Esc → normal | board_checkin of today, newest first, 4 at most | Tab goes through the buttons in reading order |
| `first` | the page opens while this is so | click on “Open the ticket” → normal; click on “Back to Today”, or Esc → normal | no board_checkin today before this one | Tab goes through the buttons in reading order |
| `failed` | the question cannot be sent (from looking) | click on “Try again” → asked | board_checkin: asked_at, answered_at, answer, state, known; the run | the focus goes to “Try again” |
| `changed` | the run ends (from answered) | 10 s pass → answered; click on “Open the ticket” → normal; click on “Back to Today”, or Esc → normal | the event of the run | the focus stays where it was |
| `offline` | the page opens while this is so; or the connection is lost (from answered) | the connection is back → answered | board_checkin: asked_at, answered_at, answer, state, known; the run | Tab goes through the buttons in reading order |
| `no_right` | the page opens while this is so | the right is given → no_answer; click on “Open the ticket” → normal; click on “Back to Today”, or Esc → normal | the rights of the member | Tab goes through what can be opened; what changes something cannot be pressed and says why |
| `loading` | the page opens while this is so; or click on “Try again” (from load_failed) | the answer arrives → answered; the request fails → load_failed | board_checkin: asked_at, answered_at, answer, state, known; the run | nothing to reach |
| `load_failed` | the request fails (from loading) | click on “Try again” → loading | board_checkin: asked_at, answered_at, answer, state, known; the run | the focus goes to “Try again” |

### The seventeen kinds

| Kind | State, or why there is none |
|---|---|
| empty | `team.talk.first` |
| loading | `team.talk.loading` |
| normal | `team.talk.answered`, `team.talk.morning` |
| long text | `team.talk.cut` |
| Vietnamese text | `team.talk.vietnamese` |
| many | `team.talk.many` |
| too many | `team.talk.three` |
| pointer over | none: the same buttons as in suggestion.open.hover |
| pressed | none: the same buttons as in suggestion.open.pressed |
| keyboard focus | `team.talk.blocked`, `team.talk.left`, `team.talk.failed` |
| disabled with its reason | `team.talk.no_right` |
| at work | `team.talk.looking`, `team.talk.asked` |
| done | `team.talk.restarted`, `team.talk.alone`, `team.talk.left`, `team.talk.not_needed`, `team.talk.question`, `team.talk.paused`, `team.talk.ended`, `team.talk.not_live` |
| failed | `team.talk.failed`, `team.talk.no_answer`, `team.talk.load_failed` |
| not connected | `team.talk.offline` |
| changed by somebody else meanwhile | `team.talk.changed` |
| no right to change | `team.talk.no_right` |

### Values

| Element | Size | Padding | Gap | Radius | Colours | Type size, weight, line height | Layer | Cursor | Click area on touch | Tab | Screen reader says | Data field | Changes |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Page of Board AI | width 100%; max-width --width-1280 | 0 | – | --radius-34 | text --ink; ground --page; edge --edge solid --line | --text-15, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | 820 px: radius: --radius-22. 390 px: radius: --radius-22 |
| Head of the page | min-height --size-output | --space-28 --space-40 | --space-24 | – | text --head-ink; ground --head-bg | --text-15, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | 820 px: padding: --space-20 --space-28. 390 px: size: min-height 0, padding: --space-12 --space-14 --space-20, gap: --space-14 |
| Tab, open | min-height --size-34 | 0 | – | – | text --head-ink; edge colour --head-ink | --text-15, --weight-700, --leading-text | – | default | not clickable | not reached | its words | fixed words | 820 px: size: min-height --size-touch. 390 px: size: min-height --size-touch |
| Tab | min-height --size-34 | 0 | --space-4 | – | text --head-sub; ground transparent; edge 0 solid --line | --text-15, --weight-600, --leading-text | – | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | fixed words | pressed: colours: text --board-ink; ground --tint-pressed; edge 0 solid --line. keyboard focus: outline: --edge-focus solid --focus. off: colours: text --muted; ground transparent; edge 0 solid --line, type: --text-15, --weight-400, --leading-text, cursor: default. 820 px: size: min-height --size-touch. 390 px: size: min-height --size-touch |
| Head, title | – | 0 | – | – | text --head-ink | --text-42, --weight-800, --leading-tight | – | default | not clickable | not reached | its words | fixed words | 820 px: type: --text-27, --weight-800, --leading-tight. 390 px: type: --text-27, --weight-800, --leading-tight |
| Head, sentence | – | 0 | – | – | text --head-sub | --text-17, --weight-400, --leading-text | – | default | not clickable | not reached | its words | day.at, board_checkin.asked_at | none |
| Character | width --size-figure-head; height --size-figure-head | 0 | – | – | text --head-ink | --text-15, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | 390 px: size: width --size-84; height --size-84 |
| Page, left column | – | --space-32 --space-32 --space-34 --space-40 | --space-28 | – | text --ink | --text-15, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | 820 px: padding: --space-24 --space-28. 390 px: padding: --space-20 --space-14, gap: --space-20 |
| Ticket key | – | 0 | – | – | text --ink | --text-13, --weight-400, --leading-text | – | default | not clickable | not reached | its words | ticket.id, teams[].ticket_id | none |
| Title of the ticket | – | 0 | – | – | text --ink | --text-22, --weight-800, --leading-tight | – | default | not clickable | not reached | its words | ticket.title | none |
| Button | min-height --size-36 | --space-6 --space-16 | --space-6 | --radius-10 | text --ink; ground --surface; edge --edge solid --line | --text-14, --weight-700, --leading-tight | – | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | fixed words | pointer over: colours: text --ink; ground --tint; edge --edge solid --line. pressed: colours: text --ink; ground --tint-pressed; edge --edge solid --line. keyboard focus: outline: --edge-focus solid --focus. off: colours: text --off-ink; ground --off-bg; edge --edge solid --line; edge colour --line, cursor: default. 820 px: size: min-height --size-touch. 390 px: size: min-height --size-touch |
| Fact, name | – | 0 | – | – | text --muted | --text-14, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | none |
| Fact, value | – | 0 | – | – | text --ink | --text-15, --weight-600, --leading-text | – | default | not clickable | not reached | its words | known.last_step, known.last_step.at, known.command, known.tasks, known.run, known.member | none |
| Face of an AI | width --size-40; height --size-40 | 0 | – | --radius-round | text --ink; ground --ai-says | --text-15, --weight-400, --leading-text | – | default | not clickable | not reached | nothing | fixed words | none |
| Answer of a team, who | – | 0 | – | – | text --ink | --text-15, --weight-700, --leading-text | – | default | not clickable | not reached | its words | board_checkin.team, teams[].team, teams[].at, teams[].ticket_id | none |
| Bubble | – | --space-14 --space-20 | – | --radius-22 | text --board-ink; ground --ai-says | --text-17, --weight-400, --leading-text | – | default | not clickable | not reached | its words | board_checkin.answer | none |
| Card, done | – | --space-24 | --space-14 | --radius-22 | text --board-ink; ground --ai-done | --text-15, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | 390 px: padding: --space-16 --space-14 |
| Mark, done | width --size-22; height --size-22 | 0 | – | --radius-round | text --tick-ink; ground --tick-bg | --text-15, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | none |
| Heading of a card | – | 0 | – | – | text --board-ink | --text-19, --weight-800, --leading-tight | – | default | not clickable | not reached | its words | fixed words | none |
| Page, right column | – | --space-32 | --space-28 | – | text --ink; ground --surface-quiet | --text-15, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | 820 px: padding: --space-24 --space-28. 390 px: padding: --space-20 --space-14, gap: --space-20 |
| Card, what an AI says | – | --space-24 | --space-14 | --radius-22 | text --board-ink; ground --ai-says | --text-15, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | 390 px: padding: --space-16 --space-14 |
| Heading of a part | – | 0 | – | – | text --board-ink | --text-22, --weight-800, --leading-tight | – | default | not clickable | not reached | its words | fixed words | none |
| Answer of a team, words | – | 0 | – | – | text --board-ink | --text-15, --weight-400, --leading-text | – | default | not clickable | not reached | its words | teams[].answer | none |
| Uses your Claude plan | – | --space-2 --space-8 | – | --radius-round | text --ai-ink; ground --ai-plan | --text-12, --weight-700, --leading-text | – | default | not clickable | not reached | its words | fixed words | none |
| Loading bar | width 80%; height --size-11 | 0 | – | --radius-6 | text --ink; ground --line-soft | --text-15, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | none |
| Card, plain | – | --space-24 | --space-14 | --radius-22 | text --ink; ground --surface; edge --edge solid --line | --text-15, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | 390 px: padding: --space-16 --space-14 |
| Card, needs your yes | – | --space-24 | --space-14 | --radius-22 | text --board-ink; ground --ai-need | --text-15, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | 390 px: padding: --space-16 --space-14 |
| Button, main | min-height --size-36 | --space-6 --space-16 | --space-6 | --radius-10 | text --on-accent; ground --accent; edge --edge solid --line; edge colour --accent | --text-14, --weight-700, --leading-tight | – | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | fixed words | pointer over: colours: text --on-accent; ground --ai-hover; edge --edge solid --line; edge colour --ai-hover. pressed: colours: text --on-accent; ground --ai-pressed; edge --edge solid --line; edge colour --ai-pressed. keyboard focus: outline: --edge-focus solid --focus. off: colours: text --off-ink; ground --off-bg; edge --edge solid --line; edge colour --line, cursor: default. 820 px: size: min-height --size-touch. 390 px: size: min-height --size-touch |
| Link | – | 0 | --space-4 | – | text --ink; ground transparent; edge 0 solid --line | --text-14, --weight-700, --leading-text | – | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | fixed words | pressed: colours: text --board-ink; ground --tint-pressed; edge 0 solid --line. keyboard focus: outline: --edge-focus solid --focus. off: colours: text --muted; ground transparent; edge 0 solid --line, type: --text-14, --weight-400, --leading-text, cursor: default, underline: none. 820 px: size: min-height --size-touch. 390 px: size: min-height --size-touch |
| Line, failed | – | --space-8 --space-10 | --space-8 | --radius-8 | text --bad-ink; ground --bad-bg; edge --edge solid --line; edge colour --bad-line | --text-12, --weight-400, --leading-text | – | default | not clickable | not reached | its words (alert) | fixed words | none |
| Link in a line, failed | – | 0 | --space-4 | – | text --bad-ink; ground transparent; edge 0 solid --line | --text-14, --weight-700, --leading-text | – | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | fixed words | pressed: colours: text --board-ink; ground --tint-pressed; edge 0 solid --line. keyboard focus: outline: --edge-focus solid --focus. off: colours: text --muted; ground transparent; edge 0 solid --line, type: --text-14, --weight-400, --leading-text, cursor: default, underline: none. 820 px: size: min-height --size-touch. 390 px: size: min-height --size-touch |
| Changed just now | – | 0 | – | – | text --ink | --text-14, --weight-700, --leading-text | – | default | not clickable | not reached | its words (status) | decided_by, decided_at | none |
| Line, needs you | – | --space-8 --space-10 | --space-8 | --radius-8 | text --warn-ink; ground --warn-bg; edge --edge solid --line; edge colour --warn-line | --text-12, --weight-400, --leading-text | – | default | not clickable | not reached | its words (status) | fixed words | none |
| Line, plain | – | --space-8 --space-10 | --space-8 | --radius-8 | text --body; ground --surface-quiet; edge --edge solid --line | --text-12, --weight-400, --leading-text | – | default | not clickable | not reached | its words (status) | fixed words | none |

## Part: team.ticket

### States

| State | Enters by | Leaves by | Data | Keyboard |
|---|---|---|---|---|
| `normal` | the page opens while this is so; or click on “Open the ticket” (from team.talk.answered); or click on “Open the ticket” (from team.talk.morning); or click on “Open the ticket” (from team.talk.asked); or click on “Open the ticket” (from team.talk.not_live); or click on “Open the ticket” (from team.talk.blocked); or click on “Open the ticket” (from team.talk.left); or click on “Open the ticket” (from team.talk.no_answer); or click on “Open the ticket” (from team.talk.restarted); or click on “Open the ticket” (from team.talk.alone); or click on “Open the ticket” (from team.talk.no_answer_release); or click on “Open the ticket” (from team.talk.not_needed); or click on “Open the ticket” (from team.talk.paused); or click on “Open the ticket” (from team.talk.ended); or click on “Open the ticket” (from team.talk.limit); or click on “Open the ticket” (from team.talk.three); or click on “Open the ticket” (from team.talk.cut); or click on “Open the ticket” (from team.talk.vietnamese); or click on “Open the ticket” (from team.talk.many); or click on “Open the ticket” (from team.talk.first); or click on “Open the ticket” (from team.talk.changed); or click on “Open the ticket” (from team.talk.no_right); or the pointer leaves (from hover); or Tab goes on (from focus); or somebody answers in a comment (from blocked); or a team starts on the ticket (from no_run); or the limit allows it again (from limit); or the connection is back (from offline); or the right is given (from no_right); or click on “Open the run”: the page of the ticket with this run open; the example there is KAN-145 (from log.entry.run); or click on “Open the run” or KAN-145 (from log.entry.refused); or click on KAN-145 (from answer.chat.going) | click on “Ask the team” → asking; the pointer is over “Ask the team” → hover; Tab to “Ask the team” → focus; click on “How I asked” → answered; the run ends → no_run; the connection is lost → offline | the newest board_checkin of the ticket (answer, answered_at), else known.last_step | Tab leads to “Ask the team”; Enter asks |
| `hover` | the pointer is over “Ask the team” (from normal) | the pointer leaves → normal; the pointer presses “Ask the team” → pressed | the newest board_checkin of the ticket (answer, answered_at), else known.last_step | Tab leads to “Ask the team”; Enter asks |
| `pressed` | the pointer presses “Ask the team” (from hover) | the pointer is let go → asking | the newest board_checkin of the ticket (answer, answered_at), else known.last_step | Tab leads to “Ask the team”; Enter asks |
| `focus` | Tab to “Ask the team” (from normal) | Enter → asking; Tab goes on → normal | the newest board_checkin of the ticket (answer, answered_at), else known.last_step | “Ask the team” has the focus; Enter asks |
| `asking` | click on “Ask the team” (from normal); or the pointer is let go (from pressed); or Enter (from focus); or click on “Ask the team” (from answered); or click on “Ask the team” (from not_needed); or click on “Ask the team” (from not_live); or click on “Ask the team” (from no_answer); or click on “Ask the team” (from never_asked); or click on “Try again” (from failed); or click on “Ask the team” (from long); or click on “Ask the team” (from vietnamese); or click on KAN-145 (from answer.chat.asked) | the team answers → answered; the board knows the answer → not_needed; the question does not reach the team within 8 seconds → not_live; 15 minutes pass → no_answer; the team says that it cannot go on → blocked; the request fails → failed | POST …/ask-team; board_checkin.state (`asked`) | the button keeps the focus |
| `answered` | the team answers (from asking) | click on “Ask the team” → asking | board_checkin.state (`answered`) | the button keeps the focus |
| `not_needed` | the board knows the answer (from asking) | click on “Ask the team” → asking | board_checkin.state (`not_needed`), known.command | Tab leads to “Ask the team”; Enter asks |
| `not_live` | the question does not reach the team within 8 seconds (from asking) | click on “Ask the team” → asking | board_checkin.state (`not_needed`): `tell_if_live` said `not_live`, or nothing within 8 seconds | the button keeps the focus |
| `no_answer` | 15 minutes pass (from asking) | click on “Ask the team” → asking | board_checkin.state (`no_answer`) | Tab leads to “Ask the team”; Enter asks |
| `blocked` | the page opens while this is so; or click on “Answer on the ticket” (from desk.ask.kinds); or click on “Answer on the ticket” (from desk.panel.team_rows); or click on “Answer on the ticket”, or Enter (from suggestion.open.team_blocked); or click on “Answer on the ticket”, or Enter (from team.talk.blocked); or click on “Answer on the ticket”, or Enter (from team.talk.question); or the team says that it cannot go on (from asking) | somebody answers in a comment → normal | board_checkin.answer; the question is a comment of the team | Tab leads to “Ask the team”; Enter asks |
| `never_asked` | the page opens while this is so | click on “Ask the team” → asking | no board_checkin: known.last_step | Tab leads to “Ask the team”; Enter asks |
| `outside` | the page opens while this is so; or click on “Open the ticket” (from team.talk.outside) | nothing is heard for 30 minutes → no_run | the last call of the member over MCP | Tab leads to “Ask the team”; Enter asks |
| `no_run` | the page opens while this is so; or the run ends (from normal); or nothing is heard for 30 minutes (from outside) | a team starts on the ticket → normal | the last run of the ticket | Tab leads to “Ask the team”; Enter asks |
| `limit` | the page opens while this is so | the limit allows it again → normal | the 5-hour window of the account | Tab leads to “Ask the team”; Enter asks |
| `failed` | the request fails (from asking) | click on “Try again” → asking | the newest board_checkin of the ticket (answer, answered_at), else known.last_step | the focus goes to “Try again” |
| `offline` | the page opens while this is so; or the connection is lost (from normal) | the connection is back → normal | the newest board_checkin of the ticket (answer, answered_at), else known.last_step | Tab leads to “Ask the team”; Enter asks |
| `no_right` | the page opens while this is so | the right is given → normal | the rights of the member | Tab leads to “Ask the team”; Enter asks |
| `long` | the page opens while this is so | click on “Ask the team” → asking | the newest board_checkin of the ticket (answer, answered_at), else known.last_step | Tab leads to “Ask the team”; Enter asks |
| `vietnamese` | the page opens while this is so | click on “Ask the team” → asking | the newest board_checkin of the ticket (answer, answered_at), else known.last_step | Tab leads to “Ask the team”; Enter asks |

### The seventeen kinds

| Kind | State, or why there is none |
|---|---|
| empty | `team.ticket.never_asked`, `team.ticket.no_run` |
| loading | none: the ticket loads as today, and the line comes with it |
| normal | `team.ticket.normal` |
| long text | `team.ticket.long` |
| Vietnamese text | `team.ticket.vietnamese` |
| many | none: the line shows the newest answer; older ones are comments |
| too many | none: the line shows the newest answer; older ones are comments |
| pointer over | `team.ticket.hover` |
| pressed | `team.ticket.pressed` |
| keyboard focus | `team.ticket.focus` |
| disabled with its reason | `team.ticket.blocked`, `team.ticket.outside`, `team.ticket.no_run`, `team.ticket.limit`, `team.ticket.offline`, `team.ticket.no_right` |
| at work | `team.ticket.asking` |
| done | `team.ticket.answered`, `team.ticket.not_needed` |
| failed | `team.ticket.failed`, `team.ticket.no_answer`, `team.ticket.not_live` |
| not connected | `team.ticket.offline` |
| changed by somebody else meanwhile | `team.ticket.answered` |
| no right to change | `team.ticket.no_right` |

### Values

| Element | Size | Padding | Gap | Radius | Colours | Type size, weight, line height | Layer | Cursor | Click area on touch | Tab | Screen reader says | Data field | Changes |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Window | width 100%; max-width --size-column | 0 | – | --radius-12 | text --ink; ground --surface; edge --edge solid --line | --text-13, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | none |
| Title of a ticket | – | 0 | – | – | text --ink | --text-18, --weight-700, --leading-tight | – | default | not clickable | not reached | its words | ticket.title | none |
| Window, inside | – | --space-16 --space-20 | --space-12 | – | text --ink | --text-13, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | 390 px: padding: --space-14 --space-12 |
| Face of an AI | width --size-40; height --size-40 | 0 | – | --radius-round | text --ink; ground --ai-backend | --text-13, --weight-400, --leading-text | – | default | not clickable | not reached | nothing | fixed words | none |
| Line on the ticket, who | – | 0 | – | – | text --ink | --text-13, --weight-700, --leading-text | – | default | not clickable | not reached | its words | board_checkin.team, board_checkin.answered_at | none |
| Line on the ticket, words | – | 0 | – | – | text --ink | --text-13, --weight-400, --leading-text | – | default | not clickable | not reached | its words | board_checkin.answer, known.last_step | none |
| Link | – | 0 | --space-4 | – | text --accent; ground transparent; edge 0 solid --line | --text-12, --weight-600, --leading-text | – | pointer | at least 44 × 44 px, 44 px high | in reading order | “How Board AI asked the Backend team” | fixed words | pointer over: colours: text --accent-hover; ground transparent; edge 0 solid --line. pressed: colours: text --accent-pressed; ground transparent; edge 0 solid --line. keyboard focus: outline: --edge-focus solid --focus. 820 px: size: min-height --size-touch. 390 px: size: min-height --size-touch |
| Button | min-height --size-34 | --space-6 --space-14 | --space-6 | --radius-8 | text --ink; ground --surface; edge --edge solid --line | --text-13, --weight-600, --leading-tight | – | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | fixed words | pointer over: colours: text --ink; ground --tint; edge --edge solid --line. pressed: colours: text --ink; ground --tint-pressed; edge --edge solid --line. keyboard focus: outline: --edge-focus solid --focus. off: colours: text --off-ink; ground --off-bg; edge --edge solid --line; edge colour --line, cursor: default. 820 px: size: min-height --size-touch. 390 px: size: min-height --size-touch |
| Uses your Claude plan | – | --space-2 --space-8 | – | --radius-round | text --ai-ink; ground --ai-plan | --text-12, --weight-700, --leading-text | – | default | not clickable | not reached | its words | fixed words | none |
| Line of the activity | – | 0 | – | – | text --ink | --text-14, --weight-400, --leading-text | – | default | not clickable | not reached | its words | activity.text | none |
| Line, what happened | – | 0 | – | – | text --ink | --text-14, --weight-700, --leading-text | – | default | not clickable | not reached | its words (status) | fixed words | none |
| Line, failed | – | --space-8 --space-10 | --space-8 | --radius-8 | text --bad-ink; ground --bad-bg; edge --edge solid --line; edge colour --bad-line | --text-12, --weight-400, --leading-text | – | default | not clickable | not reached | its words (alert) | fixed words | none |
| Link in a line, failed | – | 0 | --space-4 | – | text --bad-ink; ground transparent; edge 0 solid --line | --text-12, --weight-600, --leading-text | – | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | fixed words | keyboard focus: outline: --edge-focus solid --focus. 820 px: size: min-height --size-touch. 390 px: size: min-height --size-touch |
| Line, needs you | – | --space-8 --space-10 | --space-8 | --radius-8 | text --warn-ink; ground --warn-bg; edge --edge solid --line; edge colour --warn-line | --text-12, --weight-400, --leading-text | – | default | not clickable | not reached | its words (status) | fixed words | none |
