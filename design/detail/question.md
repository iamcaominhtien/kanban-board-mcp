# The question card (A3)

Built by #491 (A3). Boards: `CallTry` and `CallRules`. An AI from outside asks with the same card (#492, A4), and so does the board itself (#496, A8).

How to read this page: open `question.html` in a browser, no server or network needed; `question.html?state=<id>` shows one state. `README.md` says how the pages, the lists and the names fit together, and what wins when two texts differ. The tables below are read from the page itself, so the page and its table cannot differ.

## Decided here

| What | Decided | The other choice, and why not |
|---|---|---|
| After the ten seconds | The card says “Sent” and who goes on now; there is no Undo | The card goes away at once: the person would not know if the answer went out |
| How the seconds are shown | A ring that empties and the number; with reduced motion only the number | A bar over the whole card |
| The time to the default | “At 14:28 it goes on with the suggestion.” A question that cannot be undone says “It waits for your answer.” and never shows a time | A count down of ten minutes: it presses, and the time is a setting |
| “Later, remind me in 10 min” | A link in the last line of the card (words of `CallTry`) | A button beside the options: it would look like an answer |
| A question that can wait | Stays in the list with its suggestion taken; “You can change it until the ticket is done.” | Hidden until somebody looks: then nobody changes it |
| “Take all suggestions” (on `CallTry`) | Not here. It is left to story B, with the call | #491 does not name it |
| The character of the asker (on `CallTry`) | The avatar the app has today | Characters come with story B |
| More than three questions | The first three are open, the others are folded to one line each, in the order of the server | All open: ten cards are more than four windows high |
| A new question while somebody reads | It takes its place only when the pointer and the focus have left the list | At once: a click would hit another card |
| An answer written in the ticket chat | No ten seconds, the card says “You answered” | Ten seconds there too: #491 says the chat goes out at once |
| A card whose question was withdrawn | Says “No longer needed. The run was stopped.” for 3 s, then folds away in 180 ms | It is gone at once: a person who was about to click hits the next card |
| Field for an own answer | Always there, also with options; “Send” is off until something is typed | Only without options: then no one can say “neither” |
| The four places | One card, the same in each. Only the ticket chat makes it narrower (380 px); the run panel and the run page show it alike | A small form for the chat: two cards to keep the same |
| Muted text on the card | `--ask-muted`, darker than the app's #5b6f86 | The old one is under 4.5:1 on the ground of the card |

## Before and after

Exists today (`QuestionCard` in the run panel and the comments): the options as radio buttons and one button “Answer and resume”. `question.html?before=1` shows it. New: a click on an option answers, with ten seconds to undo it; the cost, “Suggested”, “Stops the work” and “Can wait”; the list Needs you; the states after an answer.

<!-- made by check.mjs --write: do not edit below -->

## Part: question.card

### States

| State | Enters by | Leaves by | Data | Keyboard |
|---|---|---|---|---|
| `open` | an AI asks and the work stops; it can be undone and has a suggestion | click on an option → sending; the pointer is over an option → hover; Tab reaches an option → focus; a letter is typed in the field → typing; click on Later → later; the time to answer is over → defaulted; another person answers → answered_by_other; the run is cancelled or the ticket deleted → withdrawn; the connection is lost → offline | ai_question: level = stops, reversible = true, default_at = asked_at + ops.question_wait_minutes | Tab: each option, the field, Send, Later |
| `open_waits` | an AI asks and the answer cannot be undone, or there is no suggestion, or the waiting time is 0 | click on an option → sending; click on Later → later | level = stops, default_at = null | Tab goes through the controls in reading order |
| `can_wait` | an AI asks and goes on with its suggestion at once | click on another option → sending; the ticket is done → closed | level = can_wait, state = open | Tab goes through the controls in reading order |
| `closed` | the ticket of a question that could wait is done | none: the ticket is done, so the answer cannot be changed here; the card leaves Needs you and stays in the thread | state = defaulted, level = can_wait | Tab goes through the controls in reading order |
| `no_options` | an AI asks without options | a letter is typed → typing_only | options = [] | the field has the focus |
| `typing_only` | an answer is typed and there are no options | click on Send, or Enter → sending; the field is emptied → no_options | answer.text | Enter sends |
| `no_suggestion` | an AI asks with options and suggests none | click on an option → sending | no option has suggested = true | Tab goes through the controls in reading order |
| `six_options` | an AI asks with six options, the most there can be | click on an option → sending | 6 options | Tab goes through the controls in reading order |
| `long` | an AI asks with long texts | click on an option → sending | text, label, cost | Tab goes through the controls in reading order |
| `vietnamese` | an AI asks in Vietnamese | click on an option → sending | text, label, cost in Vietnamese | Tab goes through the controls in reading order |
| `hover` | the pointer is over an option | the pointer leaves → open; the button goes down → pressed | none: only what the pointer or the keyboard does | Tab goes through the controls in reading order |
| `pressed` | the button is down on an option | the button comes up → sending | none: only what the pointer or the keyboard does | Tab goes through the controls in reading order |
| `focus` | Tab reaches an option | Enter or Space → sending; Tab goes on → open | none: only what the pointer or the keyboard does | Enter or Space answers; Tab goes to the next option |
| `typing` | an answer in own words is typed beside the options | click on Send, or Enter → sending; Esc, or the field is emptied → open | answer.text | Enter sends; Esc empties the field |
| `sending` | an answer is on its way to the board | the board has it → answering; no answer, or an error → send_failed; 409: another person was first → answered_by_other | POST /api/questions/{id}/answer | the chosen option keeps the focus |
| `answering` | the board has the answer | 10 s pass → sent; click on Undo → undoing; the board says another answer counts → answered_by_other | state = answering, undo_until | Undo has the focus; Enter undoes |
| `undoing` | click on Undo | the board took it back → undone; 409: the ten seconds are over → too_late | POST …/undo is on its way | Tab goes through the controls in reading order |
| `undone` | the answer was taken back in time | click on an option → sending; 10 seconds pass → open | state = open; default_at moves to now + the waiting time, never earlier | the option chosen before has the focus |
| `too_late` | Undo was pressed after the ten seconds | click on Change → changing; 10 seconds pass → answered | 409 “Already sent” | Tab goes through the controls in reading order |
| `sent` | the ten seconds are over | 3 seconds pass → answered; in Needs you: 3 seconds pass → two | state = answered, answered_at | Tab goes through the controls in reading order |
| `sent_waits` | the ten seconds are over and the same run has another open question | the other question is answered → answered | state = answered; another stops question of the run is open | Tab goes through the controls in reading order |
| `answered` | an answered question is looked at later, in the thread or the run | none: an answer that was delivered stays; a new wish goes into the ticket chat | state = answered, answer, answered_by, answered_at | Tab goes through the controls in reading order |
| `send_failed` | the answer did not reach the board | click on Try again → sending; 10 seconds pass → open | error detail | Try again has the focus |
| `offline` | the connection is lost | the connection is back → open | the last answer, kept | the options are reached and say why they are off |
| `no_right` | a person who may only read sees the question | a person with the right answers → answered_by_other | the write access of the member | the options are reached and say why they are off |
| `answered_by_other` | another person answered first | 10 seconds pass → answered | 409 “Answered by &lt;name>”, or the event ai.question | Tab goes through the controls in reading order |
| `defaulted` | nobody answered in the waiting time | click on Change → changing | state = defaulted, answer = the suggestion | Change can be reached |
| `changing` | click on Change | click on another option → change_sending; Esc, or click on Keep it → defaulted | the options again, the answer that counts is marked | the option that counts has the focus; Esc keeps it |
| `change_sending` | another option was chosen after the suggestion went on | 10 s pass → changed; click on Undo → defaulted | state = answering, undo_until | Undo has the focus |
| `changed` | the change was sent | none: the change was delivered; another wish goes into the ticket chat | state = answered after defaulted | Tab goes through the controls in reading order |
| `later` | click on Later | click on an option → sending; the time of the reminder has come → open | remind_at = now + 10 minutes; default_at never earlier than remind_at + the waiting time | Tab goes through the controls in reading order |
| `withdrawn` | the run was cancelled or the ticket deleted | 3 seconds pass → two | state = withdrawn | Tab goes through the controls in reading order |
| `from_board` | the board itself asks (asker kind board) | click on an option → sending | asker.kind = board, action.kind | Tab goes through the controls in reading order |
| `from_outside` | an AI from outside asks with ask_person | click on an option → sending; the AI is gone when the answer goes out → outside_gone | asker.kind = outside, asker.label; run_id = null | Tab goes through the controls in reading order |
| `outside_gone` | the AI from outside was gone when the answer went out | none: the question is answered; the comment carries it | state = answered; a comment on its ticket | Tab goes through the controls in reading order |

### The seventeen kinds

| Kind | State, or why there is none |
|---|---|
| empty | `question.card.no_options` |
| loading | none: the card comes whole with its list: list.loading |
| normal | `question.card.open`, `question.card.open_waits`, `question.card.can_wait` |
| long text | `question.card.long` |
| Vietnamese text | `question.card.vietnamese` |
| many | `question.card.six_options` |
| too many | none: the server refuses more than 6 options with 422 |
| pointer over | `question.card.hover` |
| pressed | `question.card.pressed` |
| keyboard focus | `question.card.focus` |
| disabled with its reason | `question.card.no_right`, `question.card.offline` |
| at work | `question.card.sending`, `question.card.answering`, `question.card.undoing` |
| done | `question.card.sent`, `question.card.answered`, `question.card.defaulted`, `question.card.changed` |
| failed | `question.card.send_failed`, `question.card.too_late` |
| not connected | `question.card.offline` |
| changed by somebody else meanwhile | `question.card.answered_by_other`, `question.card.withdrawn` |
| no right to change | `question.card.no_right` |

### Values

| Element | Size | Padding | Gap | Radius | Colours | Type size, weight, line height | Layer | Cursor | Click area on touch | Tab | Screen reader says | Data field | Changes |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Window | width 100%; max-width --size-column | 0 | – | --radius-12 | text --ink; ground --surface; edge --edge solid --line | --text-13, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | none |
| Window, inside | – | --space-16 --space-20 | --space-12 | – | text --ink | --text-13, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | 390 px: padding: --space-14 --space-12 |
| Question card | – | --space-14 --space-16 | --space-12 | --radius-12 | text --ink; ground --ask-bg; edge --edge solid --ask-line | --text-13, --weight-400, --leading-text | – | default | not clickable | not reached | “PM, Frontend team asks” | fixed words | 390 px: padding: --space-12 |
| Avatar of an AI | width --size-30; height --size-30 | 0 | – | --radius-8 | text --team-frontend; ground --team-frontend-bg | --text-13, --weight-400, --leading-text | – | default | not clickable | not reached | nothing | fixed words | none |
| Question, who | – | 0 | – | – | text --ink | --text-14, --weight-700, --leading-tight | – | default | not clickable | not reached | its words | question.asker | none |
| Question, when | – | 0 | – | – | text --ask-muted | --text-12, --weight-400, --leading-text | – | default | not clickable | not reached | its words | question.ticket_id, question.asked_at | none |
| Chip, needs you | min-height --size-22 | --space-2 --space-8 | --space-4 | --radius-round | text --warn-ink; ground --warn-bg; edge --edge solid transparent | --text-11, --weight-700, --leading-tight | – | default | not clickable | not reached | its words | question.level | none |
| Question, text | – | 0 | – | – | text --ink | --text-14, --weight-400, --leading-text | – | default | not clickable | not reached | its words | question.text | none |
| Options | – | 0 | --space-8 | – | text --ink | --text-13, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | none |
| Option | width 100%; min-height --size-touch | --space-10 --space-12 | --space-12 | --radius-10 | text --ink; ground --surface; edge --edge solid --line | --text-13, --weight-400, --leading-text | – | pointer | at least 44 × 44 px, 59 px high | in reading order | its words | question.options[] | pointer over: colours: text --ink; ground --tint; edge --edge solid --line; edge colour --accent. pressed: colours: text --ink; ground --accent-soft; edge --edge solid --line; edge colour --accent. keyboard focus: outline: --edge-focus solid --focus. chosen: colours: text --ink; ground --accent-soft; edge --edge solid --line; edge colour --accent, cursor: default. off: colours: text --ink; ground --off-bg; edge --edge solid --line; edge colour --line, cursor: default |
| Option, name | – | 0 | – | – | text --ink | --text-14, --weight-700, --leading-text | – | default | not clickable | not reached | its words | question.options[].label | none |
| Chip, done | min-height --size-22 | --space-2 --space-8 | --space-4 | --radius-round | text --ok-ink; ground --ok-bg; edge --edge solid transparent | --text-11, --weight-700, --leading-tight | – | default | not clickable | not reached | its words | question.options[].suggested | none |
| Option, cost | – | 0 | – | – | text --muted | --text-12, --weight-400, --leading-text | – | default | not clickable | not reached | its words | question.options[].cost | none |
| Field | width 100%; min-height --size-34 | --space-6 --space-10 | – | --radius-8 | text --ink; ground --surface; edge --edge solid --line-strong | --text-13, --weight-600, --leading-text | – | default | at least 44 × 44 px, 44 px high | in reading order | the words of its label | answer.text | keyboard focus: outline: --edge-focus solid --focus. 820 px: size: width 100%; min-height --size-touch. 390 px: size: width 100%; min-height --size-touch |
| Button, main | min-height --size-34 | --space-6 --space-14 | --space-6 | --radius-8 | text --ink; ground --accent; edge --edge solid --line; edge colour --accent | --text-13, --weight-600, --leading-tight | – | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | fixed words | pointer over: colours: text --ink; ground --accent-hover; edge --edge solid --line; edge colour --accent-hover. pressed: colours: text --ink; ground --accent-pressed; edge --edge solid --line; edge colour --accent-pressed. keyboard focus: outline: --edge-focus solid --focus. off: colours: text --off-ink; ground --off-bg; edge --edge solid --line; edge colour --line, cursor: default. 820 px: size: min-height --size-touch. 390 px: size: min-height --size-touch |
| Question, last line | – | 0 | --space-8 | – | text --ask-muted | --text-12, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | none |
| Link | – | 0 | --space-4 | – | text --ask-muted; ground transparent; edge 0 solid --line | --text-12, --weight-600, --leading-text | – | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | fixed words | pointer over: colours: text --accent-hover; ground transparent; edge 0 solid --line. pressed: colours: text --accent-pressed; ground transparent; edge 0 solid --line. keyboard focus: outline: --edge-focus solid --focus. 820 px: size: min-height --size-touch. 390 px: size: min-height --size-touch |
| Chip, plain | min-height --size-22 | --space-2 --space-8 | --space-4 | --radius-round | text --body; ground --surface; edge --edge solid transparent; edge colour --line | --text-11, --weight-700, --leading-tight | – | default | not clickable | not reached | its words | question.level | none |
| Answer that counts | – | 0 | --space-10 | – | text --ink | --text-14, --weight-600, --leading-text | – | default | not clickable | not reached | its words | question.answer | none |
| Ten seconds | – | 0 | --space-10 | – | text --ink | --text-14, --weight-600, --leading-text | – | default | not clickable | not reached | its words | fixed words | none |
| Ten seconds, line | – | 0 | – | – | text --ask-muted | --text-12, --weight-600, --leading-text | – | default | not clickable | not reached | its words (status) | question.undo_until | none |
| Button | min-height --size-34 | --space-6 --space-14 | --space-6 | --radius-8 | text --ink; ground --surface; edge --edge solid --line | --text-13, --weight-600, --leading-tight | – | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | fixed words | pointer over: colours: text --ink; ground --tint; edge --edge solid --line. pressed: colours: text --ink; ground --tint-pressed; edge --edge solid --line. keyboard focus: outline: --edge-focus solid --focus. off: colours: text --off-ink; ground --off-bg; edge --edge solid --line; edge colour --line, cursor: default. 820 px: size: min-height --size-touch. 390 px: size: min-height --size-touch |
| Line, plain | – | --space-8 --space-10 | --space-8 | --radius-8 | text --body; ground --surface-quiet; edge --edge solid --line | --text-12, --weight-400, --leading-text | – | default | not clickable | not reached | its words (status) | fixed words | none |
| Line, needs you | – | --space-8 --space-10 | --space-8 | --radius-8 | text --warn-ink; ground --warn-bg; edge --edge solid --line; edge colour --warn-line | --text-12, --weight-400, --leading-text | – | default | not clickable | not reached | its words (status) | fixed words | none |
| Line, failed | – | --space-8 --space-10 | --space-8 | --radius-8 | text --bad-ink; ground --bad-bg; edge --edge solid --line; edge colour --bad-line | --text-12, --weight-400, --leading-text | – | default | not clickable | not reached | its words (alert) | fixed words | none |

## Part: question.list

### States

| State | Enters by | Leaves by | Data | Keyboard |
|---|---|---|---|---|
| `empty` | Needs you opens and nothing is open | a question arrives → one | GET …/questions?state=open = [] | Tab goes through the controls in reading order |
| `loading` | Needs you opens on a slow connection | the questions arrive → three; there are none → empty; no answer → load_failed | no answer yet | Tab goes through the controls in reading order |
| `load_failed` | the questions could not be read | click on Try again → loading | error | Try again has the focus |
| `one` | one question is open | it is answered and sent → empty; another one arrives → two | 1 row | Tab goes through the controls in reading order |
| `two` | two questions are open | one is answered and sent → one; another one arrives → three | 2 rows | Tab goes through the controls in reading order |
| `three` | three questions are open | one is answered and sent → two; one arrives that holds up more tickets → arrives; the connection is lost → offline | the order of the server: blocks (most first), then asked_at | Tab goes card by card from the top |
| `arrives` | a question arrives that belongs above the others | one is answered and sent → three | event ai.question, then the new order | the focus stays where it was |
| `ten` | ten questions are open | click on a folded question → unfolded; seven are answered → three | 10 rows; the first three open, the others folded to one line | Enter on a folded line opens it |
| `unfolded` | click on a folded question | it is answered and sent → ten | the same 10 rows | Tab goes through the controls in reading order |
| `offline` | the connection is lost | the connection is back → three | the last answer, kept | Tab goes through the controls in reading order |

### The seventeen kinds

| Kind | State, or why there is none |
|---|---|
| empty | `question.list.empty` |
| loading | `question.list.loading` |
| normal | `question.list.one`, `question.list.two`, `question.list.three` |
| long text | `question.card.long` |
| Vietnamese text | `question.card.vietnamese` |
| many | `question.list.ten` |
| too many | `question.list.ten` |
| pointer over | `question.card.hover` |
| pressed | `question.card.pressed` |
| keyboard focus | `question.card.focus` |
| disabled with its reason | `question.card.no_right` |
| at work | `question.card.sending` |
| done | `question.list.empty` |
| failed | `question.list.load_failed` |
| not connected | `question.list.offline` |
| changed by somebody else meanwhile | `question.list.arrives` |
| no right to change | `question.card.no_right` |

### Values

| Element | Size | Padding | Gap | Radius | Colours | Type size, weight, line height | Layer | Cursor | Click area on touch | Tab | Screen reader says | Data field | Changes |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Window | width 100%; max-width --size-column | 0 | – | --radius-12 | text --ink; ground --surface; edge --edge solid --line | --text-13, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | none |
| Window, inside | – | --space-16 --space-20 | --space-12 | – | text --ink | --text-13, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | 390 px: padding: --space-14 --space-12 |
| Heading of a section | – | 0 | – | – | text --ink | --text-14, --weight-700, --leading-tight | – | default | not clickable | not reached | its words | fixed words | none |
| Empty line | – | 0 | --space-8 | – | text --muted | --text-13, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | none |
| Loading bar | width 80%; height --size-11 | 0 | – | --radius-6 | text --ink; ground --line-soft | --text-13, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | none |
| Line, failed | – | --space-8 --space-10 | --space-8 | --radius-8 | text --bad-ink; ground --bad-bg; edge --edge solid --line; edge colour --bad-line | --text-12, --weight-400, --leading-text | – | default | not clickable | not reached | its words (alert) | fixed words | none |
| Link | – | 0 | --space-4 | – | text --bad-ink; ground transparent; edge 0 solid --line | --text-12, --weight-600, --leading-text | – | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | fixed words | keyboard focus: outline: --edge-focus solid --focus. 820 px: size: min-height --size-touch. 390 px: size: min-height --size-touch |
| Count | – | 0 | – | – | text --muted | --text-13, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | none |
| Question card | – | --space-14 --space-16 | --space-12 | --radius-12 | text --ink; ground --ask-bg; edge --edge solid --ask-line | --text-13, --weight-400, --leading-text | – | default | not clickable | not reached | “PM, Frontend team asks” | fixed words | 390 px: padding: --space-12 |
| Avatar of an AI | width --size-30; height --size-30 | 0 | – | --radius-8 | text --team-frontend; ground --team-frontend-bg | --text-13, --weight-400, --leading-text | – | default | not clickable | not reached | nothing | fixed words | none |
| Question, who | – | 0 | – | – | text --ink | --text-14, --weight-700, --leading-tight | – | default | not clickable | not reached | its words | question.asker | none |
| Question, when | – | 0 | – | – | text --ask-muted | --text-12, --weight-400, --leading-text | – | default | not clickable | not reached | its words | question.ticket_id, question.asked_at | none |
| Chip, needs you | min-height --size-22 | --space-2 --space-8 | --space-4 | --radius-round | text --warn-ink; ground --warn-bg; edge --edge solid transparent | --text-11, --weight-700, --leading-tight | – | default | not clickable | not reached | its words | question.level | none |
| Question, text | – | 0 | – | – | text --ink | --text-14, --weight-400, --leading-text | – | default | not clickable | not reached | its words | question.text | none |
| Options | – | 0 | --space-8 | – | text --ink | --text-13, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | none |
| Option | width 100%; min-height --size-touch | --space-10 --space-12 | --space-12 | --radius-10 | text --ink; ground --surface; edge --edge solid --line | --text-13, --weight-400, --leading-text | – | pointer | at least 44 × 44 px, 59 px high | in reading order | its words | question.options[] | pointer over: colours: text --ink; ground --tint; edge --edge solid --line; edge colour --accent. pressed: colours: text --ink; ground --accent-soft; edge --edge solid --line; edge colour --accent. keyboard focus: outline: --edge-focus solid --focus. chosen: colours: text --ink; ground --accent-soft; edge --edge solid --line; edge colour --accent, cursor: default. off: colours: text --ink; ground --off-bg; edge --edge solid --line; edge colour --line, cursor: default |
| Option, name | – | 0 | – | – | text --ink | --text-14, --weight-700, --leading-text | – | default | not clickable | not reached | its words | question.options[].label | none |
| Chip, done | min-height --size-22 | --space-2 --space-8 | --space-4 | --radius-round | text --ok-ink; ground --ok-bg; edge --edge solid transparent | --text-11, --weight-700, --leading-tight | – | default | not clickable | not reached | its words | question.options[].suggested | none |
| Option, cost | – | 0 | – | – | text --muted | --text-12, --weight-400, --leading-text | – | default | not clickable | not reached | its words | question.options[].cost | none |
| Field | width 100%; min-height --size-34 | --space-6 --space-10 | – | --radius-8 | text --ink; ground --surface; edge --edge solid --line-strong | --text-13, --weight-600, --leading-text | – | default | at least 44 × 44 px, 44 px high | in reading order | the words of its label | answer.text | keyboard focus: outline: --edge-focus solid --focus. 820 px: size: width 100%; min-height --size-touch. 390 px: size: width 100%; min-height --size-touch |
| Button, main | min-height --size-34 | --space-6 --space-14 | --space-6 | --radius-8 | text --ink; ground --accent; edge --edge solid --line; edge colour --accent | --text-13, --weight-600, --leading-tight | – | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | fixed words | pointer over: colours: text --ink; ground --accent-hover; edge --edge solid --line; edge colour --accent-hover. pressed: colours: text --ink; ground --accent-pressed; edge --edge solid --line; edge colour --accent-pressed. keyboard focus: outline: --edge-focus solid --focus. off: colours: text --off-ink; ground --off-bg; edge --edge solid --line; edge colour --line, cursor: default. 820 px: size: min-height --size-touch. 390 px: size: min-height --size-touch |
| Question, last line | – | 0 | --space-8 | – | text --ask-muted | --text-12, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | none |
| Chip, at work | min-height --size-22 | --space-2 --space-8 | --space-4 | --radius-round | text --work-ink; ground --work-bg; edge --edge solid transparent | --text-11, --weight-700, --leading-tight | – | default | not clickable | not reached | its words | fixed words | none |
| Question, folded | width 100%; min-height --size-touch | --space-10 --space-12 | --space-12 | --radius-10 | text --ink; ground --surface; edge --edge solid --line | --text-13, --weight-400, --leading-text | – | pointer | at least 44 × 44 px, 56 px high | in reading order | its words | fixed words | pointer over: colours: text --ink; ground --tint; edge --edge solid --line; edge colour --accent. pressed: colours: text --ink; ground --accent-soft; edge --edge solid --line; edge colour --accent. keyboard focus: outline: --edge-focus solid --focus. chosen: colours: text --ink; ground --accent-soft; edge --edge solid --line; edge colour --accent, cursor: default. off: colours: text --ink; ground --off-bg; edge --edge solid --line; edge colour --line, cursor: default |
| Line, needs you | – | --space-8 --space-10 | --space-8 | --radius-8 | text --warn-ink; ground --warn-bg; edge --edge solid --line; edge colour --warn-line | --text-12, --weight-400, --leading-text | – | default | not clickable | not reached | its words (status) | fixed words | none |

## Part: question.place

### States

| State | Enters by | Leaves by | Data | Keyboard |
|---|---|---|---|---|
| `run` | the run page or run panel of a run that asks is open | click on an option → sending | ai_run.state = needs_input, ai_question.run_id | Tab goes through the controls in reading order |
| `thread` | the comments of a ticket whose AI asks are open | click on an option → sending | ai_question.ticket_id | Tab goes through the controls in reading order |
| `chat` | the ticket chat is open (380 px wide) | click on an option → sending; the answer is written in the chat → answered | ai_question.ticket_id | the card comes before the field of the chat |
| `needs` | the AI Team page is open | click on an option → sending | GET /api/projects/{id}/questions?state=open | Tab goes through the controls in reading order |

### The seventeen kinds

| Kind | State, or why there is none |
|---|---|
| empty | none: without a question the card is not there |
| loading | none: the run, the thread and the chat have their own loading of today |
| normal | `question.place.run`, `question.place.thread`, `question.place.chat`, `question.place.needs` |
| long text | `question.card.long` |
| Vietnamese text | `question.card.vietnamese` |
| many | `question.list.three` |
| too many | `question.list.ten` |
| pointer over | `question.card.hover` |
| pressed | `question.card.pressed` |
| keyboard focus | `question.card.focus` |
| disabled with its reason | `question.card.no_right` |
| at work | `question.card.sending` |
| done | `question.card.sent` |
| failed | `question.card.send_failed` |
| not connected | `question.card.offline` |
| changed by somebody else meanwhile | `question.card.answered_by_other` |
| no right to change | `question.card.no_right` |

### Values

| Element | Size | Padding | Gap | Radius | Colours | Type size, weight, line height | Layer | Cursor | Click area on touch | Tab | Screen reader says | Data field | Changes |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Window | width 100%; max-width --size-panel | 0 | – | --radius-12 | text --ink; ground --surface; edge --edge solid --line | --text-13, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | none |
| Window, inside | – | --space-16 --space-20 | --space-12 | – | text --ink | --text-13, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | 390 px: padding: --space-14 --space-12 |
| Chip, needs you | min-height --size-22 | --space-2 --space-8 | --space-4 | --radius-round | text --warn-ink; ground --warn-bg; edge --edge solid transparent | --text-11, --weight-700, --leading-tight | – | default | not clickable | not reached | its words | ai_run.state, question.level | none |
| Question card | – | --space-14 --space-16 | --space-12 | --radius-12 | text --ink; ground --ask-bg; edge --edge solid --ask-line | --text-13, --weight-400, --leading-text | – | default | not clickable | not reached | “PM, Frontend team asks” | fixed words | 390 px: padding: --space-12 |
| Avatar of an AI | width --size-30; height --size-30 | 0 | – | --radius-8 | text --team-frontend; ground --team-frontend-bg | --text-13, --weight-400, --leading-text | – | default | not clickable | not reached | nothing | fixed words | none |
| Question, who | – | 0 | – | – | text --ink | --text-14, --weight-700, --leading-tight | – | default | not clickable | not reached | its words | question.asker | none |
| Question, when | – | 0 | – | – | text --ask-muted | --text-12, --weight-400, --leading-text | – | default | not clickable | not reached | its words | question.ticket_id, question.asked_at | none |
| Question, text | – | 0 | – | – | text --ink | --text-14, --weight-400, --leading-text | – | default | not clickable | not reached | its words | question.text | none |
| Options | – | 0 | --space-8 | – | text --ink | --text-13, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | none |
| Option | width 100%; min-height --size-touch | --space-10 --space-12 | --space-12 | --radius-10 | text --ink; ground --surface; edge --edge solid --line | --text-13, --weight-400, --leading-text | – | pointer | at least 44 × 44 px, 59 px high | in reading order | its words | question.options[] | pointer over: colours: text --ink; ground --tint; edge --edge solid --line; edge colour --accent. pressed: colours: text --ink; ground --accent-soft; edge --edge solid --line; edge colour --accent. keyboard focus: outline: --edge-focus solid --focus. chosen: colours: text --ink; ground --accent-soft; edge --edge solid --line; edge colour --accent, cursor: default. off: colours: text --ink; ground --off-bg; edge --edge solid --line; edge colour --line, cursor: default |
| Option, name | – | 0 | – | – | text --ink | --text-14, --weight-700, --leading-text | – | default | not clickable | not reached | its words | question.options[].label | none |
| Chip, done | min-height --size-22 | --space-2 --space-8 | --space-4 | --radius-round | text --ok-ink; ground --ok-bg; edge --edge solid transparent | --text-11, --weight-700, --leading-tight | – | default | not clickable | not reached | its words | question.options[].suggested | none |
| Option, cost | – | 0 | – | – | text --muted | --text-12, --weight-400, --leading-text | – | default | not clickable | not reached | its words | question.options[].cost | none |
| Field | width 100%; min-height --size-34 | --space-6 --space-10 | – | --radius-8 | text --ink; ground --surface; edge --edge solid --line-strong | --text-13, --weight-600, --leading-text | – | default | at least 44 × 44 px, 44 px high | in reading order | the words of its label | answer.text | keyboard focus: outline: --edge-focus solid --focus. 820 px: size: width 100%; min-height --size-touch. 390 px: size: width 100%; min-height --size-touch |
| Button, main | min-height --size-34 | --space-6 --space-14 | --space-6 | --radius-8 | text --ink; ground --accent; edge --edge solid --line; edge colour --accent | --text-13, --weight-600, --leading-tight | – | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | fixed words | pointer over: colours: text --ink; ground --accent-hover; edge --edge solid --line; edge colour --accent-hover. pressed: colours: text --ink; ground --accent-pressed; edge --edge solid --line; edge colour --accent-pressed. keyboard focus: outline: --edge-focus solid --focus. off: colours: text --off-ink; ground --off-bg; edge --edge solid --line; edge colour --line, cursor: default. 820 px: size: min-height --size-touch. 390 px: size: min-height --size-touch |
| Question, last line | – | 0 | --space-8 | – | text --ask-muted | --text-12, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | none |
| Title of a ticket | – | 0 | – | – | text --ink | --text-18, --weight-700, --leading-tight | – | default | not clickable | not reached | its words | ticket.title | none |
| Heading of a section | – | 0 | – | – | text --ink | --text-14, --weight-700, --leading-tight | – | default | not clickable | not reached | its words | fixed words | none |
| Count | – | 0 | – | – | text --muted | --text-13, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | none |
| Link | – | 0 | --space-4 | – | text --ask-muted; ground transparent; edge 0 solid --line | --text-12, --weight-600, --leading-text | – | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | fixed words | pointer over: colours: text --accent-hover; ground transparent; edge 0 solid --line. pressed: colours: text --accent-pressed; ground transparent; edge 0 solid --line. keyboard focus: outline: --edge-focus solid --focus. 820 px: size: min-height --size-touch. 390 px: size: min-height --size-touch |
