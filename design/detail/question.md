# The question card (A3)

Built by #491 (A3). Boards: `CallTry` and `CallRules`. An AI from outside asks with the same card (#492, A4), and so does the board itself (#497, A8).

How to read this page: open `question.html` in a browser, no server or network needed; `question.html?state=<id>` shows one state. `README.md` says how the pages, the lists and the names fit together, and what wins when two texts differ. The tables below are read from the page itself, so the page and its table cannot differ.

## Decided here

| What | Decided | The other choice, and why not |
|---|---|---|
| How the seconds are shown | A ring that empties and the number; with reduced motion only the number | A bar over the whole card |
| The time to the default | “At 14:28 it goes on with the suggestion.” A question that cannot be undone says “It waits for your answer.” and never shows a time | A count down of ten minutes: it presses, and the time is a setting |
| “Take all suggestions” (on `CallTry`) | Not here. It is left to story B, with the call | #491 does not name it |
| The character of the asker (on `CallTry`) | The avatar the app has today | Characters come with story B |
| An answer written in the ticket chat | No ten seconds, the card says “You answered” | Ten seconds there too: #491 says the chat goes out at once |
| Muted text on the card | `--ask-muted`, darker than the app's #5b6f86 | The old one is under 4.5:1 on the ground of the card |
| After the ten seconds | The card says “Sent” and what happens next (the table below); there is no Undo | The card goes away at once: the person would not know if the answer went out |
| “Later, remind me in 10 min” | A link in the last line of every open card that stops the work, also of one without a suggestion | A button beside the options: it would look like an answer |
| A question that can wait | Stays in the list, in the order of the server like the others, with its suggestion taken; “You can change it until the ticket is done.” | Hidden until somebody looks: then nobody changes it |
| More than three questions | The first three are open; the others are one line each, under “7 more, in the order of what they hold up”; a click on a line opens that one | All open: ten cards are more than four windows high |
| A new question while somebody reads | Held back while the pointer or the focus is in the list, with a line “1 new question · Show it” on top; the number beside “Needs you” counts it at once. Show it, or leaving the list, puts it in its place, with “New” for 10 s from then on | At once: a click would hit another card |
| A card whose question was withdrawn | Says “No longer needed. The run was stopped.” for 3 s, then folds away in 180 ms | It is gone at once: a person who was about to click hits the next card |
| Field for an own answer | On every card of an AI, also with options; “Send” is off until something is typed. Not on a card of the board: its options are the only things it can do | Only without options: then no one can say “neither” |
| An option is clicked while a text is typed | The option goes out. The text stays in the field if the person takes the answer back | Ask which one: a window for a thing that Undo solves |
| The four places | One card, the same in each. Only the ticket chat makes it narrower (380 px); the run panel and the run page show it alike | A small form for the chat: two cards to keep the same |
| Words of `CallTry` that are gone | The line of context under the question. “Suggested” is a chip on the option, “Can wait” has no colour | Everything of the board on the card: #491 has no field for the context |
| “Take it back” for a change | Undo of a changed answer opens the question again (`question.card.undone`), as #491 says for every undo | Back to the suggestion: the server has no such step |

## Where a question is, and when

| Its state | Needs you | The run | Comments of the ticket |
|---|---|---|---|
| open | yes | yes | yes |
| answering (ten seconds) | the card that was clicked stays there; the number still counts it | yes | yes |
| answered | no: 3 s after “Sent” the card goes and the number goes down | yes | yes |
| defaulted (stops the work) | no: it goes away as after an answer | yes, with “Change” | yes, with “Change” |
| can wait, not touched | yes, until the ticket is done | yes | yes |
| withdrawn | no, after 3 s | the line stays | the line stays |

A page that is loaded again during the ten seconds does not find the card in Needs you, because the list has only open questions; the comments of the ticket have it, with the seconds that are left and Undo. When the ten seconds are over on the server and the page is late, Undo gives “Already sent.” and the card offers no Change: an answer that a person gave is changed in the ticket chat, only the board's own choice has Change.

**What “Sent” says**

| Asker and level | Line under it |
|---|---|
| a team, stops, the last open question of its run | The team goes on. |
| a team, stops, another one is open | The team goes on when its other question has an answer too. |
| a team, can wait or a change | The team gets it as a message. |
| the board, “Accept anyway” | The board tries to put it into release 5.12. |
| the board, any other option | no line: the row in the release shows it. The picture of `question.card.sent` has the line of a team |
| an AI from outside | no line, or “Claude Code 2 is gone. Your answer is a comment on KAN-158.” |

**Rules of the list**

- The order is that of the server (#491, step 7). “holds up 4 tickets” is there only when `blocks` is above 0.
- What Needs you shows today (a ticket ready for review, a team that is signed out) stays as it is, below the questions. The number counts both, and “Nothing waits for you.” is there only when both are empty.
- Later sets a reminder (`remind_at`), it does not close the question. At that time the notification comes again and the card is as it was; the time of the default is the one the server sends back.
- After a sleep of the computer the server moves `default_at`; the card shows the new time, nothing else.
- With `ops.question_wait_minutes` = 0 no card has a time: every one says “It waits for your answer.”

- What is typed in a card stays in it when the card folds. When one of the three open cards goes, the next folded one opens in its place (`question.list.nine`). A click on a folded line opens it, a second click folds it again; several can be open.
- “New” is on a card that arrives among the open ones, for 10 s. One that arrives further down has none.

**Other people, other windows.** An answer shows everywhere at once. Another person sees “Answered by Ha Nguyen” from the click on; when she takes it back within the ten seconds, the card is open again for everybody. A second window of the same person shows the seconds and Undo too.

**A question that can wait** has three states of its own after a click, with its other words (`question.card.can_wait_answering`, `can_wait_sent`, `can_wait_undone`): there is no time at which it goes on, it did already. While the answer is on its way, or when it fails, it looks like `question.card.sending` and `send_failed`. Own words go the same way.

**Undo after a change** of what the board had chosen opens the question again, as #491 says; the work that went on with the suggestion is not stopped by it.

**An answer in own words** behaves like one by a click in all that is not drawn again: withdrawn, answered by somebody else, Undo too late.

**The question of the board.** Its words are those of `drive.ask.set_aside` (#497): “Leave it for later” (suggested), “Try once more”, “Accept anyway”. It takes the suggestion after the waiting time.

**The question of the board, “Accept anyway”.** The button has one name, here and on the row of the release (#494), and both windows look the same and ask the same. #491 (A3) builds only this: an option that needs a reason opens a window first, and nothing is sent before the reason is there. After the window the answer goes like every other: “Sent in 10 s” with Undo, then the ticket joins (`question.card.board_reason` to `question.card.board_sent`). #497 (A8), which asks the question, says which options need a reason and does what the answer says. Cancel and Undo leave the question open; the reason that was typed stands in the field when the window is opened again. When the question is answered while the window is open (by the clock or another person), the window closes, nothing is sent, and the card shows that answer.

**Two or more questions of one run or ticket** stand one below the other in the order they were asked, with the gap of the list and without folding; in the comments each is an entry of its own. A run that does not wait (only questions that can wait) has no “Waits for your answer”.

**Focus when a page opens.** No card takes it. It goes to a card only when the person came with “Answer” or a notification for that question.

**Later or a change that fails** says “Couldn't set the reminder. Nothing was changed.” or “Couldn't send. Nothing went out.”, in the place and look of `question.card.send_failed`.

**Gone from today's card:** the chip “To <person>” (everybody who may write can answer), “waiting 13 min” and “run #41 paused” (the time and “Stops the work” say it), “Answer sent” (now “Sent”).

**Texts.** The question, an option, its cost and an own answer are plain text: Markdown is not drawn, a line break stays, a link is not clickable. The text wraps and is never cut.

## What the page needs from the server beyond the ticket

The ticket does not name these. They add to it and change nothing it says; whoever builds the ticket builds them with it.

- The questions of one ticket in every state, for its comments and for a run: `GET /api/projects/{id}/questions?ticket=<key>`. The route of #491 names only the open ones.
- In the answer to a click and in each row: `undo_until`, and `answered_by` as a name, so that the card can say “Answered by Ha Nguyen, 14:26”.
- For an option that needs a reason (only “Accept anyway” of the board): `needs_reason` on the option, and `POST …/answer` with `key` and `text` together. After the ten seconds the handler of `action.kind` does the `join` with the reason. #491 says that an answer has a `key` or a `text`; that stays so for every option without `needs_reason`, so no answer it describes changes. The words of the window: its title is the option's name with the ticket; the version, the line above the list and what is missing come from `action` (`release`, `missing[]`), which #497 fills. Without them the window has only the title and the field, and so #491 can build and test it with the test handler of its step 5. The flag is there only once #497 asks its question, and #497 connects the two.
- In each row whether its run waits for another question (for the second line of “Sent”).

## Before and after

Exists today (`QuestionCard` in the run panel and the comments): the options as radio buttons and one button “Answer and resume”. `question.html?before=1` shows it. New: a click on an option answers, with ten seconds to undo it; the cost, “Suggested”, “Stops the work” and “Can wait”; the list Needs you; the states after an answer.

<!-- made by check.mjs --write: do not edit below -->

## Part: question.card

### States

| State | Enters by | Leaves by | Data | Keyboard |
|---|---|---|---|---|
| `open` | an AI asks and the work stops; it can be undone and has a suggestion | click on an option → sending; the pointer is over an option → hover; Tab reaches an option → focus; a letter is typed in the field → typing; click on Later → later; the time to answer is over → defaulted; another person answers → answered_by_other; the run is cancelled or the ticket deleted → withdrawn; the connection is lost → offline | ai_question: level = stops, reversible = true, default_at = asked_at + ops.question_wait_minutes | Tab: each option, the field, Send, Later |
| `open_waits` | an AI asks and the answer cannot be undone, or there is no suggestion, or the waiting time is 0 | click on an option → sending; click on Later → later | level = stops, default_at = null | Tab goes through the controls in reading order |
| `can_wait` | an AI asks and goes on with its suggestion at once | click on another option, and the board has the answer; until then the card looks as in sending → can_wait_answering; the run is cancelled or the ticket deleted → withdrawn; the ticket is done → closed | level = can_wait, state = open | Tab: each option, the field, Send; the option that was taken says why it is off |
| `can_wait_answering` | the board has another answer than the suggestion it went on with | 10 s pass → can_wait_sent; click on Undo, and the board took it back; until it answers the card looks as in undoing → can_wait_undone | level = can_wait, state = answering, undo_until | Undo has the focus; Enter undoes |
| `can_wait_sent` | the ten seconds of the other answer are over | 3 seconds pass in Needs you: the card goes and the count goes down; in the comments it stays, as answered → others_only | level = can_wait, state = answered | Tab goes through the controls in reading order |
| `can_wait_undone` | the other answer was taken back in time | click on another option, and the board has the answer; until then the card looks as in sending → can_wait_answering; 10 seconds pass → can_wait | level = can_wait, state = open, default_at = null | the option chosen before has the focus |
| `closed` | the ticket of a question that could wait is done | none: the ticket is done, so the answer cannot be changed here; the card leaves Needs you and stays in the thread | state = defaulted, level = can_wait | Tab goes through the controls in reading order |
| `no_options` | an AI asks without options | a letter is typed → typing_only | options = [] | the field has the focus |
| `typing_only` | an answer is typed and there are no options | click on Send, or Enter → typed_sending; the field is emptied → no_options | answer.text | Enter sends |
| `no_suggestion` | an AI asks with options and suggests none | click on an option → sending | no option has suggested = true | Tab goes through the controls in reading order |
| `six_options` | an AI asks with six options, the most there can be | click on an option → sending | 6 options | Tab goes through the controls in reading order |
| `long` | an AI asks with long texts | click on an option → sending | text, label, cost | Tab goes through the controls in reading order |
| `vietnamese` | an AI asks in Vietnamese | click on an option → sending | text, label, cost in Vietnamese | Tab goes through the controls in reading order |
| `hover` | the pointer is over an option | the pointer leaves → open; the button goes down → pressed | none: only what the pointer or the keyboard does | Tab goes through the controls in reading order |
| `pressed` | the button is down on an option | the button comes up → sending | none: only what the pointer or the keyboard does | Tab goes through the controls in reading order |
| `focus` | Tab reaches an option | Enter or Space → sending; Tab goes on → open | none: only what the pointer or the keyboard does | Enter or Space answers; Tab goes to the next option |
| `typing` | an answer in own words is typed beside the options | click on Send, or Enter → typed_sending; Esc, or the field is emptied → open | answer.text | Enter sends; Esc empties the field |
| `typed_sending` | an answer in own words is on its way to the board | the board has it → typed_answering; no answer, or an error → typed_failed; 409: another person was first → answered_by_other | POST /api/questions/{id}/answer with text | the field keeps the focus and can only be read |
| `typed_answering` | the board has the answer in own words | 10 s pass → typed_sent; click on Undo, and the board took it back; until it answers the card looks like undoing, and 409 or no answer look like too_late and undo_failed → typed_undone | state = answering, undo_until, answer.text | Undo has the focus; Enter undoes |
| `typed_sent` | the ten seconds of an answer in own words are over | 3 seconds pass; the own words stand where the option stands → answered | state = answered, answer.text | Tab goes through the controls in reading order |
| `typed_undone` | an answer in own words was taken back in time | click on Send, or Enter → typed_sending; 10 seconds pass → typing | state = open; the text is back in the field | the field has the focus, the cursor stands after the text |
| `typed_failed` | an answer in own words did not reach the board | click on Try again → typed_sending; the text is changed → typing | error detail; the text stays in the field | Try again has the focus |
| `sending` | an answer is on its way to the board | the board has it → answering; no answer, or an error → send_failed; 409: another person was first → answered_by_other | POST /api/questions/{id}/answer | the chosen option keeps the focus |
| `answering` | the board has the answer | 10 s pass → sent; click on Undo → undoing; the board says another answer counts → answered_by_other; the run is cancelled or the ticket deleted within the ten seconds → withdrawn | state = answering, undo_until | Undo has the focus; Enter undoes |
| `undoing` | click on Undo | the board took it back → undone; 409: the ten seconds are over → too_late; no answer → undo_failed | POST …/undo is on its way | Tab goes through the controls in reading order |
| `undo_failed` | Undo did not reach the board | click on Try again → undoing; the ten seconds are over → sent | state = answering, undo_until; the board goes on counting | Try again has the focus |
| `undone` | the answer was taken back in time | click on an option → sending; 10 seconds pass → open | state = open; default_at moves to now + the waiting time, never earlier | the option chosen before has the focus |
| `too_late` | Undo was pressed after the ten seconds | 10 seconds pass → answered | 409 “Already sent” | Tab goes through the controls in reading order |
| `sent` | the ten seconds are over | 3 seconds pass → answered; in Needs you: 3 seconds pass, and the count goes down → two | state = answered, answered_at | Tab goes through the controls in reading order |
| `sent_waits` | the ten seconds are over and the same run has another open question | in Needs you: 3 seconds pass, and the count goes down → two; the other question is answered → answered | state = answered; another stops question of the run is open | Tab goes through the controls in reading order |
| `answered` | an answered question is looked at later, in the thread or the run | none: an answer that was delivered stays; a new wish goes into the ticket chat | state = answered, answer, answered_by, answered_at | Tab goes through the controls in reading order |
| `send_failed` | the answer did not reach the board | click on Try again → sending; 10 seconds pass → open | error detail | Try again has the focus |
| `offline` | the connection is lost | the connection is back → open | the last answer, kept | the options are reached and say why they are off |
| `no_right` | a person who may only read sees the question | a person with the right answers → answered_by_other | the write access of the member | the options are reached and say why they are off |
| `answered_by_other` | another person answered first | in Needs you: 10 seconds pass → two; Ha Nguyen takes it back within ten seconds → open | 409 “Answered by &lt;name>”, or the event ai.question with state answering or answered | Tab goes through the controls in reading order |
| `defaulted` | nobody answered in the waiting time | click on Change → changing | state = defaulted, answer = the suggestion | Change can be reached |
| `changing` | click on Change | click on another option, or on Send with own words → change_sending; Esc, or click on Keep it → defaulted | the options again, the answer that counts is marked | the option that counts has the focus; Esc keeps it |
| `change_sending` | another option was chosen after the suggestion went on | 10 s pass → changed; click on Undo: the board opens the question again → undone; no answer, or an error → send_failed; 409: another person was first → answered_by_other | state = answering, undo_until | Undo has the focus |
| `changed` | the change was sent | none: the change was delivered; another wish goes into the ticket chat | state = answered after defaulted | Tab goes through the controls in reading order |
| `later` | click on Later | click on an option → sending; the run is cancelled or the ticket deleted → withdrawn; the time of the reminder has come → open | remind_at = now + 10 minutes; default_at never earlier than remind_at + the waiting time | the focus goes to the first option |
| `withdrawn` | the run was cancelled or the ticket deleted (then the line says “The ticket was deleted.”) | in Needs you: 3 seconds pass; in the thread the line stays → two | state = withdrawn | Tab goes through the controls in reading order |
| `from_board` | the board itself asks (asker kind board) | click on an option → sending; click on Accept anyway: the reason comes first → board_reason | asker.kind = board, action.kind | Tab: each option, Later; there is no field, the board can only do what the options say |
| `board_reason` | click on an option that needs a reason | a reason is typed → board_reason_ready; click on Cancel, or Esc → from_board | question.options[].needs_reason = true | the field has the focus; Esc closes |
| `board_reason_ready` | a reason is typed | click on Accept anyway, and the board has the answer; until then the window is closed and the card looks as in sending → board_answering; click on Cancel, or Esc → from_board | answer.text | the field has the focus; Enter in it makes a new line; Tab, then Enter on Accept anyway; Esc closes |
| `board_answering` | the board has the answer and its reason | 10 s pass → board_sent; click on Undo, and the board took it back; until it answers the card looks as in undoing → board_undone | state = answering, undo_until, answer.key, answer.text | Undo has the focus; Enter undoes |
| `board_undone` | the answer of the board's question was taken back in time | click on an option without a reason → sending; click on Accept anyway: the window has the reason that was typed → board_reason_ready; 10 seconds pass → from_board | state = open; default_at as #491 says, never earlier than now + the waiting time; the reason stays in the window | the option chosen before has the focus |
| `board_sent` | the ten seconds are over, and the board does it | 3 seconds pass in Needs you: the card goes and the count goes down; in the comments it stays, as answered → others_only | state = answered | Tab goes through the controls in reading order |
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
| at work | `question.card.sending`, `question.card.answering`, `question.card.undoing`, `question.card.typed_sending`, `question.card.typed_answering`, `question.card.can_wait_answering`, `question.card.board_answering` |
| done | `question.card.sent`, `question.card.typed_sent`, `question.card.can_wait_sent`, `question.card.board_sent`, `question.card.answered`, `question.card.defaulted`, `question.card.changed` |
| failed | `question.card.send_failed`, `question.card.typed_failed`, `question.card.undo_failed`, `question.card.too_late` |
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
| Option, name | – | 0 | – | – | text --ink | --text-14, --weight-700, --leading-text | – | pointer | not clickable | not reached | its words | question.options[].label | none |
| Chip, done | min-height --size-22 | --space-2 --space-8 | --space-4 | --radius-round | text --ok-ink; ground --ok-bg; edge --edge solid transparent | --text-11, --weight-700, --leading-tight | – | pointer | not clickable | not reached | its words | question.options[].suggested | none |
| Option, cost | – | 0 | – | – | text --muted | --text-12, --weight-400, --leading-text | – | pointer | not clickable | not reached | its words | question.options[].cost | none |
| Field | width 100%; min-height --size-34 | --space-6 --space-10 | – | --radius-8 | text --ink; ground --surface; edge --edge solid --line-strong | --text-13, --weight-400, --leading-text | – | default | at least 44 × 44 px, 44 px high | in reading order | the words of its label | answer.text | keyboard focus: outline: --edge-focus solid --focus. 820 px: size: width 100%; min-height --size-touch. 390 px: size: width 100%; min-height --size-touch |
| Button, main | min-height --size-34 | --space-6 --space-14 | --space-6 | --radius-8 | text --on-accent; ground --accent; edge --edge solid --line; edge colour --accent | --text-13, --weight-600, --leading-tight | – | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | fixed words | pointer over: colours: text --on-accent; ground --accent-hover; edge --edge solid --line; edge colour --accent-hover. pressed: colours: text --on-accent; ground --accent-pressed; edge --edge solid --line; edge colour --accent-pressed. keyboard focus: outline: --edge-focus solid --focus. off: colours: text --off-ink; ground --off-bg; edge --edge solid --line; edge colour --line, cursor: default. 820 px: size: min-height --size-touch. 390 px: size: min-height --size-touch |
| Question, last line | – | 0 | --space-8 | – | text --ask-muted | --text-12, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | none |
| Link | – | 0 | --space-4 | – | text --accent; ground transparent; edge 0 solid --line | --text-12, --weight-600, --leading-text | – | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | fixed words | pointer over: colours: text --accent-hover; ground transparent; edge 0 solid --line. pressed: colours: text --accent-pressed; ground transparent; edge 0 solid --line. keyboard focus: outline: --edge-focus solid --focus. off: colours: text --muted; ground transparent; edge 0 solid --line, type: --text-12, --weight-400, --leading-text, cursor: default, underline: none. 820 px: size: min-height --size-touch. 390 px: size: min-height --size-touch |
| Chip, plain | min-height --size-22 | --space-2 --space-8 | --space-4 | --radius-round | text --body; ground --surface; edge --edge solid transparent; edge colour --line | --text-11, --weight-700, --leading-tight | – | default | not clickable | not reached | its words | question.level | none |
| Ten seconds | – | 0 | --space-10 | – | text --ink | --text-14, --weight-600, --leading-text | – | default | not clickable | not reached | its words | fixed words | none |
| Ten seconds, line | – | 0 | – | – | text --ask-muted | --text-12, --weight-600, --leading-text | – | default | not clickable | not reached | its words (status) | question.undo_until | none |
| Button | min-height --size-34 | --space-6 --space-14 | --space-6 | --radius-8 | text --ink; ground --surface; edge --edge solid --line | --text-13, --weight-600, --leading-tight | – | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | fixed words | pointer over: colours: text --ink; ground --tint; edge --edge solid --line. pressed: colours: text --ink; ground --tint-pressed; edge --edge solid --line. keyboard focus: outline: --edge-focus solid --focus. off: colours: text --off-ink; ground --off-bg; edge --edge solid --line; edge colour --line, cursor: default. 820 px: size: min-height --size-touch. 390 px: size: min-height --size-touch |
| Line, plain | – | --space-8 --space-10 | --space-8 | --radius-8 | text --body; ground --surface-quiet; edge --edge solid --line | --text-12, --weight-400, --leading-text | – | default | not clickable | not reached | its words (status) | fixed words | none |
| Title of a ticket | – | 0 | – | – | text --ink | --text-18, --weight-700, --leading-tight | – | default | not clickable | not reached | its words | ticket.title | none |
| Avatar of an AI, small | width --size-24; height --size-24 | 0 | – | --radius-6 | text --team-frontend; ground --team-frontend-bg | --text-13, --weight-400, --leading-text | – | default | not clickable | not reached | nothing | fixed words | none |
| Answer that counts | – | 0 | --space-10 | – | text --ink | --text-14, --weight-600, --leading-text | – | default | not clickable | not reached | its words | question.answer | none |
| Line, failed | – | --space-8 --space-10 | --space-8 | --radius-8 | text --bad-ink; ground --bad-bg; edge --edge solid --line; edge colour --bad-line | --text-12, --weight-400, --leading-text | – | default | not clickable | not reached | its words (alert) | fixed words | none |
| Link in a line, failed | – | 0 | --space-4 | – | text --bad-ink; ground transparent; edge 0 solid --line | --text-12, --weight-600, --leading-text | – | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | fixed words | keyboard focus: outline: --edge-focus solid --focus. off: type: --text-12, --weight-400, --leading-text, cursor: default, underline: none. 820 px: size: min-height --size-touch. 390 px: size: min-height --size-touch |
| Line, needs you | – | --space-8 --space-10 | --space-8 | --radius-8 | text --warn-ink; ground --warn-bg; edge --edge solid --line; edge colour --warn-line | --text-12, --weight-400, --leading-text | – | default | not clickable | not reached | its words (status) | fixed words | none |
| Dialog | width --size-dialog; max-width 100% | --space-20 | --space-14 | --radius-12 | text --ink; ground --surface; edge --edge solid --line; shadow --shadow-pop | --text-13, --weight-400, --leading-text | – | default | not clickable | not reached | “Accept KAN-211 anyway?” (dialog) | fixed words | none |
| Missing list, in a window | – | 0 0 0 --space-16 | – | – | text --body | --text-13, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | none |
| Field, long | width 100%; min-height --size-72 | --space-6 --space-10 | – | --radius-8 | text --ink; ground --surface; edge --edge solid --line-strong | --text-13, --weight-400, --leading-text | – | default | at least 44 × 44 px, grows with its text | in reading order | the words of its label | release_ticket.reason | keyboard focus: outline: --edge-focus solid --focus |

## Part: question.list

### States

| State | Enters by | Leaves by | Data | Keyboard |
|---|---|---|---|---|
| `with_others` | Needs you opens; a question is open and the AI team has other items that need a person | the other items are done → one; the question is answered and sent → others_only | the open questions, then the items Needs you has today; the count is of both | Tab goes through the questions first, then the other items |
| `others_only` | no question is open, other items are | a question arrives → with_others; the other items are done → empty | questions = []; 2 items of today | Tab goes through the controls in reading order |
| `empty` | Needs you opens and nothing is open | a question arrives → one | GET …/questions?state=open = [] | Tab goes through the controls in reading order |
| `loading` | Needs you opens on a slow connection | the questions arrive → three; there are none → empty; no answer → load_failed | no answer yet | Tab goes through the controls in reading order |
| `load_failed` | the questions could not be read | click on Try again → loading | error | Try again has the focus |
| `one` | one question is open | it is answered and sent → empty; another one arrives → two | 1 row | Tab goes through the controls in reading order |
| `two` | two questions are open | one is answered and sent → one; another one arrives → three | 2 rows | Tab goes through the controls in reading order |
| `three` | three questions are open | one is answered and sent → two; one arrives while the pointer or the focus is in the list → held; one arrives that holds up more tickets, and nobody is in the list → arrives; the connection is lost → offline | the order of the server: blocks (most first), then asked_at | Tab goes card by card from the top |
| `held` | a question arrives while the pointer or the focus is in the list | click on Show it, or the pointer and the focus have left the list → arrives | event ai.question; the count goes up at once, the cards keep their places | the focus stays where it was; Tab reaches Show it before the cards |
| `arrives` | a question arrives that belongs above the others | one is answered and sent → three; another one arrives while the pointer or the focus is in the list → held | event ai.question, then the new order; the first three are open, the fourth is folded; “New” goes after 10 seconds | the focus goes to the new card only after a click on Show it |
| `ten` | ten questions are open | click on a folded question → unfolded; one of the open ones is answered and sent → nine | 10 rows; the first three open, the others folded to one line | Enter on a folded line opens it |
| `nine` | one of ten was answered: when its card has folded away, the next folded question opens by itself, so that three are open | six more are answered → three; another one arrives while the pointer or the focus is in the list → held | 9 rows | the focus goes to the first option of the card that took the place |
| `unfolded` | click on a folded question | it is answered and sent → nine; click on it again, where its text stands → ten | the same 10 rows | Tab goes through the controls in reading order |
| `offline` | the connection is lost | the connection is back → three | the last answer, kept | Tab goes through the controls in reading order |

### The seventeen kinds

| Kind | State, or why there is none |
|---|---|
| empty | `question.list.empty` |
| loading | `question.list.loading` |
| normal | `question.list.one`, `question.list.two`, `question.list.three`, `question.list.with_others` |
| long text | `question.card.long` |
| Vietnamese text | `question.card.vietnamese` |
| many | `question.list.ten`, `question.list.nine` |
| too many | `question.list.ten` |
| pointer over | `question.card.hover` |
| pressed | `question.card.pressed` |
| keyboard focus | `question.card.focus` |
| disabled with its reason | `question.card.no_right` |
| at work | `question.card.sending` |
| done | `question.list.empty` |
| failed | `question.list.load_failed` |
| not connected | `question.list.offline` |
| changed by somebody else meanwhile | `question.list.held`, `question.list.arrives` |
| no right to change | `question.card.no_right` |

### Values

| Element | Size | Padding | Gap | Radius | Colours | Type size, weight, line height | Layer | Cursor | Click area on touch | Tab | Screen reader says | Data field | Changes |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Window | width 100%; max-width --size-column | 0 | – | --radius-12 | text --ink; ground --surface; edge --edge solid --line | --text-13, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | none |
| Window, inside | – | --space-16 --space-20 | --space-12 | – | text --ink | --text-13, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | 390 px: padding: --space-14 --space-12 |
| Heading of a section | – | 0 | – | – | text --ink | --text-14, --weight-700, --leading-tight | – | default | not clickable | not reached | its words | fixed words | none |
| Count | – | 0 | – | – | text --muted | --text-13, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | none |
| Question card | – | --space-14 --space-16 | --space-12 | --radius-12 | text --ink; ground --ask-bg; edge --edge solid --ask-line | --text-13, --weight-400, --leading-text | – | default | not clickable | not reached | “PM, Frontend team asks” | fixed words | 390 px: padding: --space-12 |
| Avatar of an AI | width --size-30; height --size-30 | 0 | – | --radius-8 | text --team-frontend; ground --team-frontend-bg | --text-13, --weight-400, --leading-text | – | default | not clickable | not reached | nothing | fixed words | none |
| Question, who | – | 0 | – | – | text --ink | --text-14, --weight-700, --leading-tight | – | default | not clickable | not reached | its words | question.asker | none |
| Question, when | – | 0 | – | – | text --ask-muted | --text-12, --weight-400, --leading-text | – | default | not clickable | not reached | its words | question.ticket_id, question.asked_at | none |
| Chip, needs you | min-height --size-22 | --space-2 --space-8 | --space-4 | --radius-round | text --warn-ink; ground --warn-bg; edge --edge solid transparent | --text-11, --weight-700, --leading-tight | – | default | not clickable | not reached | its words | question.level | none |
| Question, text | – | 0 | – | – | text --ink | --text-14, --weight-400, --leading-text | – | default | not clickable | not reached | its words | question.text | none |
| Options | – | 0 | --space-8 | – | text --ink | --text-13, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | none |
| Option | width 100%; min-height --size-touch | --space-10 --space-12 | --space-12 | --radius-10 | text --ink; ground --surface; edge --edge solid --line | --text-13, --weight-400, --leading-text | – | pointer | at least 44 × 44 px, 59 px high | in reading order | its words | question.options[] | pointer over: colours: text --ink; ground --tint; edge --edge solid --line; edge colour --accent. pressed: colours: text --ink; ground --accent-soft; edge --edge solid --line; edge colour --accent. keyboard focus: outline: --edge-focus solid --focus. chosen: colours: text --ink; ground --accent-soft; edge --edge solid --line; edge colour --accent, cursor: default. off: colours: text --ink; ground --off-bg; edge --edge solid --line; edge colour --line, cursor: default |
| Option, name | – | 0 | – | – | text --ink | --text-14, --weight-700, --leading-text | – | pointer | not clickable | not reached | its words | question.options[].label | none |
| Chip, done | min-height --size-22 | --space-2 --space-8 | --space-4 | --radius-round | text --ok-ink; ground --ok-bg; edge --edge solid transparent | --text-11, --weight-700, --leading-tight | – | pointer | not clickable | not reached | its words | question.options[].suggested | none |
| Option, cost | – | 0 | – | – | text --muted | --text-12, --weight-400, --leading-text | – | pointer | not clickable | not reached | its words | question.options[].cost | none |
| Field | width 100%; min-height --size-34 | --space-6 --space-10 | – | --radius-8 | text --ink; ground --surface; edge --edge solid --line-strong | --text-13, --weight-400, --leading-text | – | default | at least 44 × 44 px, 44 px high | in reading order | the words of its label | answer.text | keyboard focus: outline: --edge-focus solid --focus. 820 px: size: width 100%; min-height --size-touch. 390 px: size: width 100%; min-height --size-touch |
| Button, main | min-height --size-34 | --space-6 --space-14 | --space-6 | --radius-8 | text --on-accent; ground --accent; edge --edge solid --line; edge colour --accent | --text-13, --weight-600, --leading-tight | – | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | fixed words | pointer over: colours: text --on-accent; ground --accent-hover; edge --edge solid --line; edge colour --accent-hover. pressed: colours: text --on-accent; ground --accent-pressed; edge --edge solid --line; edge colour --accent-pressed. keyboard focus: outline: --edge-focus solid --focus. off: colours: text --off-ink; ground --off-bg; edge --edge solid --line; edge colour --line, cursor: default. 820 px: size: min-height --size-touch. 390 px: size: min-height --size-touch |
| Question, last line | – | 0 | --space-8 | – | text --ask-muted | --text-12, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | none |
| Link | – | 0 | --space-4 | – | text --accent; ground transparent; edge 0 solid --line | --text-12, --weight-600, --leading-text | – | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | fixed words | pointer over: colours: text --accent-hover; ground transparent; edge 0 solid --line. pressed: colours: text --accent-pressed; ground transparent; edge 0 solid --line. keyboard focus: outline: --edge-focus solid --focus. off: colours: text --muted; ground transparent; edge 0 solid --line, type: --text-12, --weight-400, --leading-text, cursor: default, underline: none. 820 px: size: min-height --size-touch. 390 px: size: min-height --size-touch |
| Other item of Needs you | – | --space-12 --space-14 | --space-8 | --radius-12 | text --ink; ground --need-bg; edge --edge solid --need-line | --text-13, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | none |
| Other item, title | – | 0 | --space-8 | – | text --ink | --text-13, --weight-700, --leading-text | – | default | not clickable | not reached | its words | fixed words | none |
| Other item, icon | width --size-26; height --size-26 | 0 | – | --radius-round | text --need-ink; ground --surface; edge --edge solid --need-ink | --text-13, --weight-700, --leading-text | – | default | not clickable | not reached | its words | fixed words | none |
| Other item, text | – | 0 | – | – | text --ink | --text-12, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | none |
| Button, small | min-height --size-28 | --space-4 --space-10 | --space-6 | --radius-8 | text --ink; ground --surface; edge --edge solid --line | --text-12, --weight-600, --leading-tight | – | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | fixed words | pointer over: colours: text --ink; ground --tint; edge --edge solid --line. pressed: colours: text --ink; ground --tint-pressed; edge --edge solid --line. keyboard focus: outline: --edge-focus solid --focus. off: colours: text --off-ink; ground --off-bg; edge --edge solid --line; edge colour --line, cursor: default. 820 px: size: min-height --size-touch. 390 px: size: min-height --size-touch |
| Empty line | – | 0 | --space-8 | – | text --muted | --text-13, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | none |
| Loading bar | width 80%; height --size-11 | 0 | – | --radius-6 | text --ink; ground --line-soft | --text-13, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | none |
| Line, failed | – | --space-8 --space-10 | --space-8 | --radius-8 | text --bad-ink; ground --bad-bg; edge --edge solid --line; edge colour --bad-line | --text-12, --weight-400, --leading-text | – | default | not clickable | not reached | its words (alert) | fixed words | none |
| Link in a line, failed | – | 0 | --space-4 | – | text --bad-ink; ground transparent; edge 0 solid --line | --text-12, --weight-600, --leading-text | – | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | fixed words | keyboard focus: outline: --edge-focus solid --focus. off: type: --text-12, --weight-400, --leading-text, cursor: default, underline: none. 820 px: size: min-height --size-touch. 390 px: size: min-height --size-touch |
| Line, plain | – | --space-8 --space-10 | --space-8 | --radius-8 | text --body; ground --surface-quiet; edge --edge solid --line | --text-12, --weight-400, --leading-text | – | default | not clickable | not reached | its words (status) | fixed words | none |
| Link in a line, plain | – | 0 | --space-4 | – | text --body; ground transparent; edge 0 solid --line | --text-12, --weight-600, --leading-text | – | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | fixed words | keyboard focus: outline: --edge-focus solid --focus. off: type: --text-12, --weight-400, --leading-text, cursor: default, underline: none. 820 px: size: min-height --size-touch. 390 px: size: min-height --size-touch |
| Chip, at work | min-height --size-22 | --space-2 --space-8 | --space-4 | --radius-round | text --work-ink; ground --work-bg; edge --edge solid transparent | --text-11, --weight-700, --leading-tight | – | default | not clickable | not reached | its words | fixed words | none |
| Question, folded | width 100%; min-height --size-touch | --space-10 --space-12 | --space-12 | --radius-10 | text --ink; ground --surface; edge --edge solid --line | --text-13, --weight-400, --leading-text | – | pointer | at least 44 × 44 px, 56 px high | in reading order | its words | fixed words | pointer over: colours: text --ink; ground --tint; edge --edge solid --line; edge colour --accent. pressed: colours: text --ink; ground --accent-soft; edge --edge solid --line; edge colour --accent. keyboard focus: outline: --edge-focus solid --focus. chosen: colours: text --ink; ground --accent-soft; edge --edge solid --line; edge colour --accent, cursor: default. off: colours: text --ink; ground --off-bg; edge --edge solid --line; edge colour --line, cursor: default |
| Avatar of an AI, small | width --size-24; height --size-24 | 0 | – | --radius-6 | text --team-frontend; ground --team-frontend-bg | --text-13, --weight-400, --leading-text | – | pointer | not clickable | not reached | nothing | fixed words | none |
| Line, needs you | – | --space-8 --space-10 | --space-8 | --radius-8 | text --warn-ink; ground --warn-bg; edge --edge solid --line; edge colour --warn-line | --text-12, --weight-400, --leading-text | – | default | not clickable | not reached | its words (status) | fixed words | none |

## Part: question.place

### States

| State | Enters by | Leaves by | Data | Keyboard |
|---|---|---|---|---|
| `run` | the run page or run panel of a run that asks is open | click on an option → sending | ai_run.state = needs_input, ai_question.run_id | Tab goes through the controls in reading order |
| `two` | a run has two open questions | the first is answered and sent → sent_waits; click on an option → sending | two rows of ai_question with the same run_id, in the order they were asked | Tab goes card by card |
| `thread` | the comments of a ticket whose AI asks are open | click on an option → sending | ai_question.ticket_id | Tab goes through the controls in reading order |
| `chat` | the ticket chat is open (380 px wide) | click on an option → sending; the answer is written in the chat → answered | ai_question.ticket_id | the card comes before the field of the chat |
| `needs` | the AI Team page is open | click on an option → sending | GET /api/projects/{id}/questions?state=open | Tab goes through the controls in reading order |

### The seventeen kinds

| Kind | State, or why there is none |
|---|---|
| empty | none: without a question the card is not there |
| loading | none: the run, the thread and the chat have their own loading of today |
| normal | `question.place.run`, `question.place.two`, `question.place.thread`, `question.place.chat`, `question.place.needs` |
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
| Option, name | – | 0 | – | – | text --ink | --text-14, --weight-700, --leading-text | – | pointer | not clickable | not reached | its words | question.options[].label | none |
| Chip, done | min-height --size-22 | --space-2 --space-8 | --space-4 | --radius-round | text --ok-ink; ground --ok-bg; edge --edge solid transparent | --text-11, --weight-700, --leading-tight | – | pointer | not clickable | not reached | its words | question.options[].suggested | none |
| Option, cost | – | 0 | – | – | text --muted | --text-12, --weight-400, --leading-text | – | pointer | not clickable | not reached | its words | question.options[].cost | none |
| Field | width 100%; min-height --size-34 | --space-6 --space-10 | – | --radius-8 | text --ink; ground --surface; edge --edge solid --line-strong | --text-13, --weight-400, --leading-text | – | default | at least 44 × 44 px, 44 px high | in reading order | the words of its label | answer.text | keyboard focus: outline: --edge-focus solid --focus. 820 px: size: width 100%; min-height --size-touch. 390 px: size: width 100%; min-height --size-touch |
| Button, main | min-height --size-34 | --space-6 --space-14 | --space-6 | --radius-8 | text --on-accent; ground --accent; edge --edge solid --line; edge colour --accent | --text-13, --weight-600, --leading-tight | – | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | fixed words | pointer over: colours: text --on-accent; ground --accent-hover; edge --edge solid --line; edge colour --accent-hover. pressed: colours: text --on-accent; ground --accent-pressed; edge --edge solid --line; edge colour --accent-pressed. keyboard focus: outline: --edge-focus solid --focus. off: colours: text --off-ink; ground --off-bg; edge --edge solid --line; edge colour --line, cursor: default. 820 px: size: min-height --size-touch. 390 px: size: min-height --size-touch |
| Question, last line | – | 0 | --space-8 | – | text --ask-muted | --text-12, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | none |
| Link | – | 0 | --space-4 | – | text --accent; ground transparent; edge 0 solid --line | --text-12, --weight-600, --leading-text | – | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | fixed words | pointer over: colours: text --accent-hover; ground transparent; edge 0 solid --line. pressed: colours: text --accent-pressed; ground transparent; edge 0 solid --line. keyboard focus: outline: --edge-focus solid --focus. off: colours: text --muted; ground transparent; edge 0 solid --line, type: --text-12, --weight-400, --leading-text, cursor: default, underline: none. 820 px: size: min-height --size-touch. 390 px: size: min-height --size-touch |
| Title of a ticket | – | 0 | – | – | text --ink | --text-18, --weight-700, --leading-tight | – | default | not clickable | not reached | its words | ticket.title | none |
| Avatar of an AI, small | width --size-24; height --size-24 | 0 | – | --radius-6 | text --team-frontend; ground --team-frontend-bg | --text-13, --weight-400, --leading-text | – | default | not clickable | not reached | nothing | fixed words | none |
| Heading of a section | – | 0 | – | – | text --ink | --text-14, --weight-700, --leading-tight | – | default | not clickable | not reached | its words | fixed words | none |
| Count | – | 0 | – | – | text --muted | --text-13, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | none |
