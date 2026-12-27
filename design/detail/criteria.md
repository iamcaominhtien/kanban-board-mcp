# Criteria: check, result and findings (A2)

Built by #490 (A2). Boards: `AutoWhy` (its first row) and `AutoTicket` ("Done when").

How to read this page: open `criteria.html` in a browser, no server or network needed; `criteria.html?state=<id>` shows one state. `README.md` says how the pages, the lists and the names fit together, and what wins when two texts differ. The tables below are read from the page itself, so the page and its table cannot differ.

## Decided here

| What | Decided | The other choice, and why not |
|---|---|---|
| Colour of “Passed on an older version” | Amber, with a clock | Grey, as an old check in A5: here the person has to have it checked again, so it takes the colour of “needs you” |
| “Ticked without a check” | A plain chip with an edge, no colour | Green: it would look like proof |
| A criterion without a check | No line, as #490 says; the criterion looks as it does today | A line “No check written”: every old criterion would get one |
| While the board still asks git whether a result is fresh | “Passed, reading the version”, grey, with a turning ring; “Passed, version not known” when it cannot say | Showing “Passed on 1a2b3c4” first and changing it: for a moment an old result would look fresh |
| Where the note opens | A small window under the chip, 320 px wide; Esc, a click beside it or the chip again closes it, so it has no close button. A text higher than 200 px scrolls inside it | A line under the criterion: the list would jump |
| A finding | “Must fix” is red, “Can wait” is plain; “Mark as fixed” and “Decline” stand in the row | A menu: two clicks for the only two things one can do |
| Decline of a must-fix finding by a run | No screen: a run gets 403 and has no page | - |
| Edge of an empty tick | `--line-strong`, 3.4:1 on white | The app's #c7d2cb has 1.6:1 and is hard to see |
| Edit and Delete | Shown while the pointer is over the row or the keyboard is in it; always shown on touch (up to 820 px). In the pages every row that can be changed has them | Always shown: more noise than text in a list of ten |
| What must be true, in the form | A field that grows with its text, one line to begin with; Enter saves, it makes no new line | A field of one line: a long criterion could not be read while it is changed |
| Two people change one criterion | The last one wins, as today; the row says “Changed just now” for 10 s to the other one, without a name | A question which one to keep: the server does not send who changed it |
| The name and the time of a finding | Who changed it last and when, so “Ha Nguyen, 26 Dec, 14:52” after a decline | Always the reviewer: then nobody sees who declined it |

## Which chip a criterion has

The tick and the result are two things: a person may tick a criterion that failed, and take the tick from one that passed. The chip follows the result, never the tick.

| Result | Tick | Chip |
|---|---|---|
| none | no | none |
| none | yes | Ticked without a check |
| pass, on the commit of the branch | either | Passed on 1a2b3c4 |
| pass, on an older commit | either | Passed on an older version |
| pass, without a commit (a person wrote it, or the ticket has no branch) | either | Passed |
| pass, the board is still asking git | either | Passed, reading the version |
| pass, git cannot say | either | Passed, version not known |
| fail, on any commit | either | Failed |

A failed result stays “Failed” when the branch moves on: it is not proof of anything new, and a failure must not turn amber. A click on a tick changes the tick only. Changing the words takes the result away; ticking does not.

## What the page needs from the server beyond the ticket

The ticket does not name these. They add to it and change nothing it says; whoever builds the ticket builds them with it.

- For a person in the browser: a route to mark a finding as fixed and one to decline it, with the same rules as the tool of the AI.
- `result.by` as a name, and `result.run_id` only when the run still exists (without it the small window has no “Open the run”).

## Before and after

Exists today (`AcceptanceCriteriaSection`): a tick and the text. `criteria.html?before=1` shows it. New: the line with the check, the chip with its note, the field “How to check it” in the form, the list of findings, the count “2 of 4 ticked”. The tick, the row and “Add criterion” stay as they are, and so does the help of the AI (draft, improve, split): it stands where it stands today and is not drawn here.

<!-- made by check.mjs --write: do not edit below -->

## Part: criteria.list

### States

| State | Enters by | Leaves by | Data | Keyboard |
|---|---|---|---|---|
| `normal` | the ticket opens | another person saves a criterion → changed; the last two criteria pass → all_done; the connection is lost → offline; the pointer is over a criterion → hover; click on a chip → open; click on Edit → edit | ticket.acceptance_criteria, criteria-state | Tab: tick, Edit, Delete, chip of each criterion, then Add criterion |
| `empty` | a ticket without criteria opens | click on Add criterion → new | acceptance_criteria = [] | Tab goes through the controls in reading order |
| `loading` | the ticket opens on a slow connection | the ticket arrives → normal; no answer after the limit of the app → load_failed | no answer yet | none: nothing to reach yet |
| `load_failed` | the ticket could not be read | click on Try again → loading | error of GET /api/tickets/{id} | Try again has the focus |
| `long` | the ticket opens and has long texts | the texts are made shorter → normal | text and check up to their limits (check 500 characters) | Tab goes through the controls in reading order |
| `vietnamese` | the ticket opens in a project written in Vietnamese | another ticket opens → normal | text, check, note in Vietnamese | Tab goes through the controls in reading order |
| `many` | the ticket opens and has 12 criteria | another ticket opens → normal | 12 criteria | Tab goes through the controls in reading order |
| `all_done` | every criterion has a fresh pass | a new commit on the branch → older_all | all done = true, all fresh | Tab goes through the controls in reading order |
| `older_all` | a commit came after the results | every criterion is recorded again → all_done | criteria-state = 'older' for all | Tab goes through the controls in reading order |
| `offline` | the connection is lost while the ticket is open | the connection is back → normal | the last answer, kept | the ticks say why they are off |
| `changed` | an event says somebody else, a person or a run, saved | 10 seconds pass → normal | event ticket, then the new list | Tab goes through the controls in reading order |
| `no_right` | a person who may only read opens the ticket | the person gets write access → normal | the write access of the member | chips can be reached and opened; ticks are reached and say why they are off |

### The seventeen kinds

| Kind | State, or why there is none |
|---|---|
| empty | `criteria.list.empty` |
| loading | `criteria.list.loading` |
| normal | `criteria.list.normal` |
| long text | `criteria.list.long` |
| Vietnamese text | `criteria.list.vietnamese` |
| many | `criteria.list.many` |
| too many | none: nothing is hidden: the list grows and the ticket window scrolls. A7b asks for at most 8 criteria |
| pointer over | `criteria.item.hover` |
| pressed | `criteria.item.pressed` |
| keyboard focus | `criteria.item.focus` |
| disabled with its reason | `criteria.list.no_right` |
| at work | none: the list itself does no work, a criterion does: item.saving |
| done | `criteria.list.all_done` |
| failed | `criteria.list.load_failed` |
| not connected | `criteria.list.offline` |
| changed by somebody else meanwhile | `criteria.list.changed` |
| no right to change | `criteria.list.no_right` |

### Values

| Element | Size | Padding | Gap | Radius | Colours | Type size, weight, line height | Layer | Cursor | Click area on touch | Tab | Screen reader says | Data field | Changes |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Window | width 100%; max-width --size-column | 0 | – | --radius-12 | text --ink; ground --surface; edge --edge solid --line | --text-13, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | none |
| Title of a ticket | – | 0 | – | – | text --ink | --text-18, --weight-700, --leading-tight | – | default | not clickable | not reached | its words | ticket.title | none |
| Window, inside | – | --space-16 --space-20 | --space-12 | – | text --ink | --text-13, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | 390 px: padding: --space-14 --space-12 |
| Heading of a list | – | 0 | – | – | text --muted | --text-14, --weight-700, --leading-tight | – | default | not clickable | not reached | its words | fixed words | none |
| Count | – | 0 | – | – | text --muted | --text-13, --weight-400, --leading-text | – | default | not clickable | not reached | its words | done | none |
| Criterion | – | --space-8 | --space-8 | --radius-6 | text --ink | --text-13, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | pointer over: colours: text --ink; ground --tint. pressed: colours: text --ink; ground --tint-pressed. 390 px: padding: --space-4 0 |
| Tick | width --size-20; height --size-20 | 0 | – | --radius-4 | text --accent; ground transparent; edge 0 solid --line | --text-13, --weight-400, --leading-text | – | pointer | at least 44 × 44 px, 44 px high | in reading order | “An old link with one filter shows the same tickets as before” (checkbox) | done | keyboard focus: outline: --edge-focus solid --focus. off: cursor: default. 820 px: size: width --size-touch; height --size-touch. 390 px: size: width --size-touch; height --size-touch |
| Criterion, text, ticked | – | 0 | – | – | text --muted | --text-13, --weight-400, --leading-text | – | default | not clickable | not reached | its words | text | none |
| Criterion, check | – | 0 | – | – | text --muted | --text-12, --weight-400, --leading-text | – | default | not clickable | not reached | its words | check | none |
| Icon button | width --size-28; height --size-28 | 0 | – | --radius-6 | text --muted; ground transparent; edge 0 solid --line | --text-13, --weight-400, --leading-text | – | pointer | at least 44 × 44 px, 44 px high | in reading order | “Edit criterion” | fixed words | pointer over: colours: text --muted; ground --tint-pressed; edge 0 solid --line. keyboard focus: outline: --edge-focus solid --focus. 820 px: size: width --size-touch; height --size-touch. 390 px: size: width --size-touch; height --size-touch |
| Chip, done | min-height --size-22 | --space-2 --space-8 | --space-4 | --radius-round | text --ok-ink; ground --ok-bg; edge --edge solid transparent | --text-11, --weight-700, --leading-tight | – | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | result.status, result.commit | pointer over: colours: text --ok-ink; ground --ok-bg; edge --edge solid transparent; edge colour currentcolor. pressed: colours: text --ok-ink; ground --ok-bg; edge --edge solid transparent; edge colour currentcolor, underline: underline. keyboard focus: outline: --edge-focus solid --focus. 820 px: size: min-height --size-touch, radius: --radius-12 / --size-22, colours: text --ok-ink; ground --ok-bg; edge --edge solid transparent; edge colour transparent. 390 px: size: min-height --size-touch, radius: --radius-12 / --size-22, colours: text --ok-ink; ground --ok-bg; edge --edge solid transparent; edge colour transparent |
| Chip, needs you | min-height --size-22 | --space-2 --space-8 | --space-4 | --radius-round | text --warn-ink; ground --warn-bg; edge --edge solid transparent | --text-11, --weight-700, --leading-tight | – | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | criteria-state | pointer over: colours: text --warn-ink; ground --warn-bg; edge --edge solid transparent; edge colour currentcolor. pressed: colours: text --warn-ink; ground --warn-bg; edge --edge solid transparent; edge colour currentcolor, underline: underline. keyboard focus: outline: --edge-focus solid --focus. 820 px: size: min-height --size-touch, radius: --radius-12 / --size-22, colours: text --warn-ink; ground --warn-bg; edge --edge solid transparent; edge colour transparent. 390 px: size: min-height --size-touch, radius: --radius-12 / --size-22, colours: text --warn-ink; ground --warn-bg; edge --edge solid transparent; edge colour transparent |
| Criterion, text | – | 0 | – | – | text --body | --text-13, --weight-400, --leading-text | – | default | not clickable | not reached | its words | text | none |
| Chip, failed | min-height --size-22 | --space-2 --space-8 | --space-4 | --radius-round | text --bad-ink; ground --bad-bg; edge --edge solid transparent | --text-11, --weight-700, --leading-tight | – | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | result.status | pointer over: colours: text --bad-ink; ground --bad-bg; edge --edge solid transparent; edge colour currentcolor. pressed: colours: text --bad-ink; ground --bad-bg; edge --edge solid transparent; edge colour currentcolor, underline: underline. keyboard focus: outline: --edge-focus solid --focus. 820 px: size: min-height --size-touch, radius: --radius-12 / --size-22, colours: text --bad-ink; ground --bad-bg; edge --edge solid transparent; edge colour transparent. 390 px: size: min-height --size-touch, radius: --radius-12 / --size-22, colours: text --bad-ink; ground --bad-bg; edge --edge solid transparent; edge colour transparent |
| Button, small | min-height --size-28 | --space-4 --space-10 | --space-6 | --radius-8 | text --ink; ground --surface; edge --edge solid --line | --text-12, --weight-600, --leading-tight | – | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | fixed words | pointer over: colours: text --ink; ground --tint; edge --edge solid --line. pressed: colours: text --ink; ground --tint-pressed; edge --edge solid --line. keyboard focus: outline: --edge-focus solid --focus. off: colours: text --off-ink; ground --off-bg; edge --edge solid --line; edge colour --line, cursor: default. 820 px: size: min-height --size-touch. 390 px: size: min-height --size-touch |
| Empty line | – | 0 | --space-8 | – | text --muted | --text-13, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | none |
| Loading bar | width 80%; height --size-11 | 0 | – | --radius-6 | text --ink; ground --line-soft | --text-13, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | none |
| Line, failed | – | --space-8 --space-10 | --space-8 | --radius-8 | text --bad-ink; ground --bad-bg; edge --edge solid --line; edge colour --bad-line | --text-12, --weight-400, --leading-text | – | default | not clickable | not reached | its words (alert) | fixed words | none |
| Link in a line, failed | – | 0 | --space-4 | – | text --bad-ink; ground transparent; edge 0 solid --line | --text-12, --weight-600, --leading-text | – | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | fixed words | keyboard focus: outline: --edge-focus solid --focus. off: type: --text-12, --weight-400, --leading-text, cursor: default, underline: none. 820 px: size: min-height --size-touch. 390 px: size: min-height --size-touch |
| Chip, plain | min-height --size-22 | --space-2 --space-8 | --space-4 | --radius-round | text --body; ground --surface; edge --edge solid transparent; edge colour --line | --text-11, --weight-700, --leading-tight | – | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | done | pointer over: colours: text --body; ground --surface; edge --edge solid transparent; edge colour currentcolor. pressed: colours: text --body; ground --surface; edge --edge solid transparent; edge colour currentcolor, underline: underline. keyboard focus: outline: --edge-focus solid --focus. 820 px: size: min-height --size-touch, radius: --radius-12 / --size-22, colours: text --body; ground --surface; edge --edge solid transparent; edge colour transparent; shadow inset 0 0 0 --edge --line. 390 px: size: min-height --size-touch, radius: --radius-12 / --size-22, colours: text --body; ground --surface; edge --edge solid transparent; edge colour transparent; shadow inset 0 0 0 --edge --line |
| Line, needs you | – | --space-8 --space-10 | --space-8 | --radius-8 | text --warn-ink; ground --warn-bg; edge --edge solid --line; edge colour --warn-line | --text-12, --weight-400, --leading-text | – | default | not clickable | not reached | its words (status) | fixed words | none |
| Line, plain | – | --space-8 --space-10 | --space-8 | --radius-8 | text --body; ground --surface-quiet; edge --edge solid --line | --text-12, --weight-400, --leading-text | – | default | not clickable | not reached | its words (status) | fixed words | none |

## Part: criteria.item

### States

| State | Enters by | Leaves by | Data | Keyboard |
|---|---|---|---|---|
| `open` | the ticket opens, or a criterion is added with a check | the pointer is over it → hover; Tab reaches the tick → focus; a run records pass → passed; a run records fail → failed; click on Edit → edit | done = false, check, result = null | Space ticks it |
| `no_check` | a criterion of 5.12 or one written without a check | click on Edit → edit | check = null | Tab goes through the controls in reading order |
| `hover` | the pointer is over the criterion | the pointer leaves → open; the button goes down on the tick → pressed; click on Delete → deleting | none: only what the pointer or the keyboard does | Tab goes through the controls in reading order |
| `pressed` | the button is down on the tick | the button comes up → saving | none: only what the pointer or the keyboard does | Tab goes through the controls in reading order |
| `focus` | Tab reaches the tick | Space → saving; Tab goes on → open | none: only what the pointer or the keyboard does | the tick has the focus; Space ticks |
| `saving` | a click or Space on the tick | the server says yes → ticked; the server says no, or does not answer → save_failed | PATCH …/toggle is on its way | Tab goes through the controls in reading order |
| `ticked` | a person or a run ticked it without a result | the tick is taken off → open; a run records pass → passed; click on the chip → none | done = true, result = null | Tab goes through the controls in reading order |
| `passed` | a run or a person records pass | a new commit on the branch → older; click on the chip → open; the pointer is over the chip → hover; Tab reaches the chip → focus; its text or check is changed → edited; the tick is taken off → unticked | result.status = 'pass', criteria-state = 'fresh', result.commit (7 characters) | Enter on the chip opens the note |
| `older` | a commit came after the result | recorded again → passed; recorded again, and it failed → failed; click on the chip → older | criteria-state = 'older' | Tab goes through the controls in reading order |
| `failed` | a run or a person records fail | recorded again, and it passed → passed; a person ticks it → ticked_failed; click on the chip → failed | result.status = 'fail', done = false | Tab goes through the controls in reading order |
| `edited` | the text or the check of a criterion with a result was saved | 10 seconds pass → open; a run records pass → passed | result = null, done = false | Tab goes through the controls in reading order |
| `edit` | click on Edit | click on Save after a change → edited; Esc, or click on Cancel → open; the check passes 500 characters → too_long | text, check (at most 500 characters) | the text has the focus; Enter saves, Esc cancels |
| `too_long` | the check has more than 500 characters | the check is short enough again → edit | length of check | Save is reached and says why it is off |
| `new` | click on Add criterion | click on Add → open; Esc, or click on Cancel → empty | none yet | the text has the focus; Enter adds and opens the next one, Esc ends |
| `deleting` | click on Delete | the server says yes → normal; the server says no → save_failed | DELETE …/criteria/{id} is on its way | Tab goes through the controls in reading order |
| `save_failed` | a tick, an edit or a delete did not reach the board | click on Try again → saving; 10 seconds pass → open | error detail of the server | Try again has the focus |
| `passed_no_commit` | somebody records pass without naming a commit | a new commit on the branch → older; click on the chip → by_person | result.status = 'pass', result.commit = null, criteria-state = 'fresh' | Enter on the chip opens the note |
| `unticked` | the tick of a passed criterion is taken off by a person | it is ticked again → passed; click on the chip → open | done = false, result.status = 'pass': the result stays until the words change | Tab goes through the controls in reading order |
| `ticked_failed` | a person ticks a criterion whose check failed | the tick is taken off → failed; recorded again, and it passed → passed; click on the chip → failed | done = true, result.status = 'fail': the result stays | Tab goes through the controls in reading order |

### The seventeen kinds

| Kind | State, or why there is none |
|---|---|
| empty | none: a criterion always has a text: the server refuses an empty one |
| loading | none: it comes with the list: list.loading |
| normal | `criteria.item.open`, `criteria.item.no_check` |
| long text | `criteria.list.long` |
| Vietnamese text | `criteria.list.vietnamese` |
| many | `criteria.list.many` |
| too many | none: see list |
| pointer over | `criteria.item.hover` |
| pressed | `criteria.item.pressed` |
| keyboard focus | `criteria.item.focus` |
| disabled with its reason | `criteria.list.no_right`, `criteria.list.offline` |
| at work | `criteria.item.saving` |
| done | `criteria.item.passed`, `criteria.item.ticked`, `criteria.item.unticked` |
| failed | `criteria.item.failed`, `criteria.item.ticked_failed`, `criteria.item.save_failed` |
| not connected | `criteria.list.offline` |
| changed by somebody else meanwhile | `criteria.list.changed` |
| no right to change | `criteria.list.no_right` |

### Values

| Element | Size | Padding | Gap | Radius | Colours | Type size, weight, line height | Layer | Cursor | Click area on touch | Tab | Screen reader says | Data field | Changes |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Window | width 100%; max-width --size-column | 0 | – | --radius-12 | text --ink; ground --surface; edge --edge solid --line | --text-13, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | none |
| Title of a ticket | – | 0 | – | – | text --ink | --text-18, --weight-700, --leading-tight | – | default | not clickable | not reached | its words | ticket.title | none |
| Window, inside | – | --space-16 --space-20 | --space-12 | – | text --ink | --text-13, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | 390 px: padding: --space-14 --space-12 |
| Heading of a list | – | 0 | – | – | text --muted | --text-14, --weight-700, --leading-tight | – | default | not clickable | not reached | its words | fixed words | none |
| Count | – | 0 | – | – | text --muted | --text-13, --weight-400, --leading-text | – | default | not clickable | not reached | its words | done | none |
| Criterion | – | --space-8 | --space-8 | --radius-6 | text --ink | --text-13, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | pointer over: colours: text --ink; ground --tint. pressed: colours: text --ink; ground --tint-pressed. 390 px: padding: --space-4 0 |
| Tick | width --size-20; height --size-20 | 0 | – | --radius-4 | text --accent; ground transparent; edge 0 solid --line | --text-13, --weight-400, --leading-text | – | pointer | at least 44 × 44 px, 44 px high | in reading order | “An old link with one filter shows the same tickets as before” (checkbox) | done | keyboard focus: outline: --edge-focus solid --focus. off: cursor: default. 820 px: size: width --size-touch; height --size-touch. 390 px: size: width --size-touch; height --size-touch |
| Criterion, text | – | 0 | – | – | text --body | --text-13, --weight-400, --leading-text | – | default | not clickable | not reached | its words | text | none |
| Criterion, check | – | 0 | – | – | text --muted | --text-12, --weight-400, --leading-text | – | default | not clickable | not reached | its words | check | none |
| Icon button | width --size-28; height --size-28 | 0 | – | --radius-6 | text --muted; ground transparent; edge 0 solid --line | --text-13, --weight-400, --leading-text | – | pointer | at least 44 × 44 px, 44 px high | in reading order | “Edit criterion” | fixed words | pointer over: colours: text --muted; ground --tint-pressed; edge 0 solid --line. keyboard focus: outline: --edge-focus solid --focus. 820 px: size: width --size-touch; height --size-touch. 390 px: size: width --size-touch; height --size-touch |
| Button, small | min-height --size-28 | --space-4 --space-10 | --space-6 | --radius-8 | text --ink; ground --surface; edge --edge solid --line | --text-12, --weight-600, --leading-tight | – | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | fixed words | pointer over: colours: text --ink; ground --tint; edge --edge solid --line. pressed: colours: text --ink; ground --tint-pressed; edge --edge solid --line. keyboard focus: outline: --edge-focus solid --focus. off: colours: text --off-ink; ground --off-bg; edge --edge solid --line; edge colour --line, cursor: default. 820 px: size: min-height --size-touch. 390 px: size: min-height --size-touch |
| Criterion, text, ticked | – | 0 | – | – | text --muted | --text-13, --weight-400, --leading-text | – | default | not clickable | not reached | its words | text | none |
| Chip, plain | min-height --size-22 | --space-2 --space-8 | --space-4 | --radius-round | text --body; ground --surface; edge --edge solid transparent; edge colour --line | --text-11, --weight-700, --leading-tight | – | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | done | pointer over: colours: text --body; ground --surface; edge --edge solid transparent; edge colour currentcolor. pressed: colours: text --body; ground --surface; edge --edge solid transparent; edge colour currentcolor, underline: underline. keyboard focus: outline: --edge-focus solid --focus. 820 px: size: min-height --size-touch, radius: --radius-12 / --size-22, colours: text --body; ground --surface; edge --edge solid transparent; edge colour transparent; shadow inset 0 0 0 --edge --line. 390 px: size: min-height --size-touch, radius: --radius-12 / --size-22, colours: text --body; ground --surface; edge --edge solid transparent; edge colour transparent; shadow inset 0 0 0 --edge --line |
| Chip, done | min-height --size-22 | --space-2 --space-8 | --space-4 | --radius-round | text --ok-ink; ground --ok-bg; edge --edge solid transparent | --text-11, --weight-700, --leading-tight | – | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | result.status, result.commit | pointer over: colours: text --ok-ink; ground --ok-bg; edge --edge solid transparent; edge colour currentcolor. pressed: colours: text --ok-ink; ground --ok-bg; edge --edge solid transparent; edge colour currentcolor, underline: underline. keyboard focus: outline: --edge-focus solid --focus. 820 px: size: min-height --size-touch, radius: --radius-12 / --size-22, colours: text --ok-ink; ground --ok-bg; edge --edge solid transparent; edge colour transparent. 390 px: size: min-height --size-touch, radius: --radius-12 / --size-22, colours: text --ok-ink; ground --ok-bg; edge --edge solid transparent; edge colour transparent |
| Chip, needs you | min-height --size-22 | --space-2 --space-8 | --space-4 | --radius-round | text --warn-ink; ground --warn-bg; edge --edge solid transparent | --text-11, --weight-700, --leading-tight | – | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | criteria-state | pointer over: colours: text --warn-ink; ground --warn-bg; edge --edge solid transparent; edge colour currentcolor. pressed: colours: text --warn-ink; ground --warn-bg; edge --edge solid transparent; edge colour currentcolor, underline: underline. keyboard focus: outline: --edge-focus solid --focus. 820 px: size: min-height --size-touch, radius: --radius-12 / --size-22, colours: text --warn-ink; ground --warn-bg; edge --edge solid transparent; edge colour transparent. 390 px: size: min-height --size-touch, radius: --radius-12 / --size-22, colours: text --warn-ink; ground --warn-bg; edge --edge solid transparent; edge colour transparent |
| Chip, failed | min-height --size-22 | --space-2 --space-8 | --space-4 | --radius-round | text --bad-ink; ground --bad-bg; edge --edge solid transparent | --text-11, --weight-700, --leading-tight | – | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | result.status | pointer over: colours: text --bad-ink; ground --bad-bg; edge --edge solid transparent; edge colour currentcolor. pressed: colours: text --bad-ink; ground --bad-bg; edge --edge solid transparent; edge colour currentcolor, underline: underline. keyboard focus: outline: --edge-focus solid --focus. 820 px: size: min-height --size-touch, radius: --radius-12 / --size-22, colours: text --bad-ink; ground --bad-bg; edge --edge solid transparent; edge colour transparent. 390 px: size: min-height --size-touch, radius: --radius-12 / --size-22, colours: text --bad-ink; ground --bad-bg; edge --edge solid transparent; edge colour transparent |
| Line, plain | – | --space-8 --space-10 | --space-8 | --radius-8 | text --body; ground --surface-quiet; edge --edge solid --line | --text-12, --weight-400, --leading-text | – | default | not clickable | not reached | its words (status) | fixed words | none |
| Label | – | 0 | – | – | text --ink | --text-12, --weight-600, --leading-text | – | default | not clickable | not reached | its words | fixed words | none |
| Field | width 100%; min-height --size-34 | --space-6 --space-10 | – | --radius-8 | text --ink; ground --surface; edge --edge solid --line-strong | --text-13, --weight-400, --leading-text | – | default | at least 44 × 44 px, 44 px high | in reading order | the words of its label | text | keyboard focus: outline: --edge-focus solid --focus. 820 px: size: width 100%; min-height --size-touch. 390 px: size: width 100%; min-height --size-touch |
| Field, long | width 100%; min-height --size-72 | --space-6 --space-10 | – | --radius-8 | text --ink; ground --surface; edge --edge solid --line-strong | --text-13, --weight-400, --leading-text | – | default | at least 44 × 44 px, grows with its text | in reading order | the words of its label | check | keyboard focus: outline: --edge-focus solid --focus |
| Button, main, small | min-height --size-28 | --space-4 --space-10 | --space-6 | --radius-8 | text --on-accent; ground --accent; edge --edge solid --line; edge colour --accent | --text-12, --weight-600, --leading-tight | – | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | fixed words | pointer over: colours: text --on-accent; ground --accent-hover; edge --edge solid --line; edge colour --accent-hover. pressed: colours: text --on-accent; ground --accent-pressed; edge --edge solid --line; edge colour --accent-pressed. keyboard focus: outline: --edge-focus solid --focus. off: colours: text --off-ink; ground --off-bg; edge --edge solid --line; edge colour --line, cursor: default. 820 px: size: min-height --size-touch. 390 px: size: min-height --size-touch |
| Line, failed | – | --space-8 --space-10 | --space-8 | --radius-8 | text --bad-ink; ground --bad-bg; edge --edge solid --line; edge colour --bad-line | --text-12, --weight-400, --leading-text | – | default | not clickable | not reached | its words (alert) | fixed words | none |
| Link in a line, failed | – | 0 | --space-4 | – | text --bad-ink; ground transparent; edge 0 solid --line | --text-12, --weight-600, --leading-text | – | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | fixed words | keyboard focus: outline: --edge-focus solid --focus. off: type: --text-12, --weight-400, --leading-text, cursor: default, underline: none. 820 px: size: min-height --size-touch. 390 px: size: min-height --size-touch |

## Part: criteria.chip

### States

| State | Enters by | Leaves by | Data | Keyboard |
|---|---|---|---|---|
| `reading` | the ticket is there, criteria-state is not yet | the answer is 'fresh' → passed; the answer is 'older' → older; no answer → unknown | result.status = pass, criteria-state pending | Tab goes through the controls in reading order |
| `unknown` | the version could not be read (no git, folder gone, not connected) | the ticket is opened again → reading | criteria-state failed | Tab goes through the controls in reading order |
| `hover` | the pointer is over the chip | the pointer leaves → passed; the button goes down → pressed | none: only what the pointer or the keyboard does | Tab goes through the controls in reading order |
| `pressed` | the button is down on the chip | the button comes up → open | none: only what the pointer or the keyboard does | Tab goes through the controls in reading order |
| `focus` | Tab reaches the chip | Enter → open; Tab goes on → passed | none: only what the pointer or the keyboard does | Enter or Space opens the note |

### The seventeen kinds

| Kind | State, or why there is none |
|---|---|
| empty | none: no result and no tick: there is no chip (item.open) |
| loading | `criteria.chip.reading` |
| normal | `criteria.item.passed`, `criteria.item.passed_no_commit`, `criteria.item.older`, `criteria.item.failed`, `criteria.item.ticked` |
| long text | none: its words are fixed; the commit is always 7 characters |
| Vietnamese text | none: the app speaks English; the note may be Vietnamese (note.vietnamese) |
| many | `criteria.list.many` |
| too many | none: one for each criterion |
| pointer over | `criteria.chip.hover` |
| pressed | `criteria.chip.pressed` |
| keyboard focus | `criteria.chip.focus` |
| disabled with its reason | none: it can always be opened, reading is allowed to everybody |
| at work | `criteria.chip.reading` |
| done | `criteria.item.passed` |
| failed | `criteria.item.failed`, `criteria.chip.unknown` |
| not connected | `criteria.chip.unknown` |
| changed by somebody else meanwhile | none: it only shows what the server says: item.older |
| no right to change | none: it changes nothing |

### Values

| Element | Size | Padding | Gap | Radius | Colours | Type size, weight, line height | Layer | Cursor | Click area on touch | Tab | Screen reader says | Data field | Changes |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Window | width 100%; max-width --size-column | 0 | – | --radius-12 | text --ink; ground --surface; edge --edge solid --line | --text-13, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | none |
| Title of a ticket | – | 0 | – | – | text --ink | --text-18, --weight-700, --leading-tight | – | default | not clickable | not reached | its words | ticket.title | none |
| Window, inside | – | --space-16 --space-20 | --space-12 | – | text --ink | --text-13, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | 390 px: padding: --space-14 --space-12 |
| Heading of a list | – | 0 | – | – | text --muted | --text-14, --weight-700, --leading-tight | – | default | not clickable | not reached | its words | fixed words | none |
| Count | – | 0 | – | – | text --muted | --text-13, --weight-400, --leading-text | – | default | not clickable | not reached | its words | done | none |
| Criterion | – | --space-8 | --space-8 | --radius-6 | text --ink | --text-13, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | pointer over: colours: text --ink; ground --tint. pressed: colours: text --ink; ground --tint-pressed. 390 px: padding: --space-4 0 |
| Tick | width --size-20; height --size-20 | 0 | – | --radius-4 | text --accent; ground transparent; edge 0 solid --line | --text-13, --weight-400, --leading-text | – | pointer | at least 44 × 44 px, 44 px high | in reading order | “An old link with one filter shows the same tickets as before” (checkbox) | done | keyboard focus: outline: --edge-focus solid --focus. off: cursor: default. 820 px: size: width --size-touch; height --size-touch. 390 px: size: width --size-touch; height --size-touch |
| Criterion, text, ticked | – | 0 | – | – | text --muted | --text-13, --weight-400, --leading-text | – | default | not clickable | not reached | its words | text | none |
| Criterion, check | – | 0 | – | – | text --muted | --text-12, --weight-400, --leading-text | – | default | not clickable | not reached | its words | check | none |
| Icon button | width --size-28; height --size-28 | 0 | – | --radius-6 | text --muted; ground transparent; edge 0 solid --line | --text-13, --weight-400, --leading-text | – | pointer | at least 44 × 44 px, 44 px high | in reading order | “Edit criterion” | fixed words | pointer over: colours: text --muted; ground --tint-pressed; edge 0 solid --line. keyboard focus: outline: --edge-focus solid --focus. 820 px: size: width --size-touch; height --size-touch. 390 px: size: width --size-touch; height --size-touch |
| Chip, nothing yet | min-height --size-22 | --space-2 --space-8 | --space-4 | --radius-round | text --grey-ink; ground --grey-bg; edge --edge solid transparent | --text-11, --weight-700, --leading-tight | – | default | not clickable | not reached | its words | criteria-state | none |
| Criterion, text | – | 0 | – | – | text --body | --text-13, --weight-400, --leading-text | – | default | not clickable | not reached | its words | text | none |
| Button, small | min-height --size-28 | --space-4 --space-10 | --space-6 | --radius-8 | text --ink; ground --surface; edge --edge solid --line | --text-12, --weight-600, --leading-tight | – | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | fixed words | pointer over: colours: text --ink; ground --tint; edge --edge solid --line. pressed: colours: text --ink; ground --tint-pressed; edge --edge solid --line. keyboard focus: outline: --edge-focus solid --focus. off: colours: text --off-ink; ground --off-bg; edge --edge solid --line; edge colour --line, cursor: default. 820 px: size: min-height --size-touch. 390 px: size: min-height --size-touch |
| Chip, done | min-height --size-22 | --space-2 --space-8 | --space-4 | --radius-round | text --ok-ink; ground --ok-bg; edge --edge solid transparent | --text-11, --weight-700, --leading-tight | – | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | result.status, result.commit | pointer over: colours: text --ok-ink; ground --ok-bg; edge --edge solid transparent; edge colour currentcolor. pressed: colours: text --ok-ink; ground --ok-bg; edge --edge solid transparent; edge colour currentcolor, underline: underline. keyboard focus: outline: --edge-focus solid --focus. 820 px: size: min-height --size-touch, radius: --radius-12 / --size-22, colours: text --ok-ink; ground --ok-bg; edge --edge solid transparent; edge colour transparent. 390 px: size: min-height --size-touch, radius: --radius-12 / --size-22, colours: text --ok-ink; ground --ok-bg; edge --edge solid transparent; edge colour transparent |

## Part: criteria.note

### States

| State | Enters by | Leaves by | Data | Keyboard |
|---|---|---|---|---|
| `open` | click on “Passed on 1a2b3c4” | Esc, a click outside, or the chip again → passed | result.note, by, at, commit, run_id | the note has the focus; Tab goes to Open the run; Esc closes and the focus goes back to the chip |
| `older` | click on “Passed on an older version” | Esc, a click outside, or the chip again → older | the same, criteria-state = 'older' | the note has the focus; Tab goes to Open the run; Esc closes and the focus goes back to the chip |
| `failed` | click on “Failed” | Esc, a click outside, or the chip again → failed | result.status = 'fail' | the note has the focus; Tab goes to Open the run; Esc closes and the focus goes back to the chip |
| `none` | click on “Ticked without a check” | Esc, a click outside, or the chip again → ticked | result = null | the note has the focus; there is nothing to go to in it; Esc closes and the focus goes back to the chip |
| `no_words` | click on a chip whose result has no note | Esc, a click outside, or the chip again → passed | result.note = null | the note has the focus; Tab goes to Open the run; Esc closes and the focus goes back to the chip |
| `by_person` | click on a chip whose result was recorded by a person, without a commit | Esc, a click outside, or the chip again → passed_no_commit | result.by = a person; commit and run_id = null | the note has the focus; there is nothing to go to in it; Esc closes and the focus goes back to the chip |
| `long` | click on the chip of a result with a long note | Esc, a click outside, or the chip again → passed | result.note, cut by the server at 2,000 characters with “…” | the note has the focus; Tab goes to Open the run; Esc closes and the focus goes back to the chip |
| `vietnamese` | click on the chip of a result written in Vietnamese | Esc, a click outside, or the chip again → passed | result.note | the note has the focus; Tab goes to Open the run; Esc closes and the focus goes back to the chip |

### The seventeen kinds

| Kind | State, or why there is none |
|---|---|
| empty | `criteria.note.none`, `criteria.note.no_words` |
| loading | none: the note comes with the criterion |
| normal | `criteria.note.open`, `criteria.note.by_person` |
| long text | `criteria.note.long` |
| Vietnamese text | `criteria.note.vietnamese` |
| many | none: one note at a time: opening one closes the other |
| too many | none: one at a time |
| pointer over | none: it is text; its link is the shared Link |
| pressed | none: the same |
| keyboard focus | `criteria.note.open` |
| disabled with its reason | none: nothing in it can be off |
| at work | none: it does no work |
| done | `criteria.note.open` |
| failed | `criteria.note.failed` |
| not connected | none: it is already on the screen and stays |
| changed by somebody else meanwhile | `criteria.note.older` |
| no right to change | none: it changes nothing |

### Values

| Element | Size | Padding | Gap | Radius | Colours | Type size, weight, line height | Layer | Cursor | Click area on touch | Tab | Screen reader says | Data field | Changes |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Window | width 100%; max-width --size-column | 0 | – | --radius-12 | text --ink; ground --surface; edge --edge solid --line | --text-13, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | none |
| Title of a ticket | – | 0 | – | – | text --ink | --text-18, --weight-700, --leading-tight | – | default | not clickable | not reached | its words | ticket.title | none |
| Window, inside | – | --space-16 --space-20 | --space-12 | – | text --ink | --text-13, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | 390 px: padding: --space-14 --space-12 |
| Heading of a list | – | 0 | – | – | text --muted | --text-14, --weight-700, --leading-tight | – | default | not clickable | not reached | its words | fixed words | none |
| Count | – | 0 | – | – | text --muted | --text-13, --weight-400, --leading-text | – | default | not clickable | not reached | its words | done | none |
| Criterion | – | --space-8 | --space-8 | --radius-6 | text --ink | --text-13, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | pointer over: colours: text --ink; ground --tint. pressed: colours: text --ink; ground --tint-pressed. 390 px: padding: --space-4 0 |
| Tick | width --size-20; height --size-20 | 0 | – | --radius-4 | text --accent; ground transparent; edge 0 solid --line | --text-13, --weight-400, --leading-text | – | pointer | at least 44 × 44 px, 44 px high | in reading order | “An old link with one filter shows the same tickets as before” (checkbox) | done | keyboard focus: outline: --edge-focus solid --focus. off: cursor: default. 820 px: size: width --size-touch; height --size-touch. 390 px: size: width --size-touch; height --size-touch |
| Criterion, text, ticked | – | 0 | – | – | text --muted | --text-13, --weight-400, --leading-text | – | default | not clickable | not reached | its words | text | none |
| Criterion, check | – | 0 | – | – | text --muted | --text-12, --weight-400, --leading-text | – | default | not clickable | not reached | its words | check | none |
| Icon button | width --size-28; height --size-28 | 0 | – | --radius-6 | text --muted; ground transparent; edge 0 solid --line | --text-13, --weight-400, --leading-text | – | pointer | at least 44 × 44 px, 44 px high | in reading order | “Edit criterion” | fixed words | pointer over: colours: text --muted; ground --tint-pressed; edge 0 solid --line. keyboard focus: outline: --edge-focus solid --focus. 820 px: size: width --size-touch; height --size-touch. 390 px: size: width --size-touch; height --size-touch |
| Chip, done | min-height --size-22 | --space-2 --space-8 | --space-4 | --radius-round | text --ok-ink; ground --ok-bg; edge --edge solid transparent | --text-11, --weight-700, --leading-tight | – | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | result.status, result.commit | pointer over: colours: text --ok-ink; ground --ok-bg; edge --edge solid transparent; edge colour currentcolor. pressed: colours: text --ok-ink; ground --ok-bg; edge --edge solid transparent; edge colour currentcolor, underline: underline. keyboard focus: outline: --edge-focus solid --focus. 820 px: size: min-height --size-touch, radius: --radius-12 / --size-22, colours: text --ok-ink; ground --ok-bg; edge --edge solid transparent; edge colour transparent. 390 px: size: min-height --size-touch, radius: --radius-12 / --size-22, colours: text --ok-ink; ground --ok-bg; edge --edge solid transparent; edge colour transparent |
| Note | width --size-pop | --space-14 | – | --radius-12 | text --body; ground --surface; edge --edge solid --line; shadow --shadow-pop | --text-12, --weight-400, --leading-text | --layer-menu | default | not clickable | not reached | “Result of the check” (dialog) | fixed words | none |
| Note, text | – | 0 | – | – | text --body | --text-12, --weight-700, --leading-text | – | default | not clickable | not reached | its words | result.note | none |
| Note, who and when | – | 0 | – | – | text --muted | --text-12, --weight-400, --leading-text | – | default | not clickable | not reached | its words | result.by, result.at | none |
| Link | – | 0 | --space-4 | – | text --accent; ground transparent; edge 0 solid --line | --text-12, --weight-600, --leading-text | – | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | result.run_id | pointer over: colours: text --accent-hover; ground transparent; edge 0 solid --line. pressed: colours: text --accent-pressed; ground transparent; edge 0 solid --line. keyboard focus: outline: --edge-focus solid --focus. off: colours: text --muted; ground transparent; edge 0 solid --line, type: --text-12, --weight-400, --leading-text, cursor: default, underline: none. 820 px: size: min-height --size-touch. 390 px: size: min-height --size-touch |
| Criterion, text | – | 0 | – | – | text --body | --text-13, --weight-400, --leading-text | – | default | not clickable | not reached | its words | text | none |
| Button, small | min-height --size-28 | --space-4 --space-10 | --space-6 | --radius-8 | text --ink; ground --surface; edge --edge solid --line | --text-12, --weight-600, --leading-tight | – | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | fixed words | pointer over: colours: text --ink; ground --tint; edge --edge solid --line. pressed: colours: text --ink; ground --tint-pressed; edge --edge solid --line. keyboard focus: outline: --edge-focus solid --focus. off: colours: text --off-ink; ground --off-bg; edge --edge solid --line; edge colour --line, cursor: default. 820 px: size: min-height --size-touch. 390 px: size: min-height --size-touch |
| Chip, needs you | min-height --size-22 | --space-2 --space-8 | --space-4 | --radius-round | text --warn-ink; ground --warn-bg; edge --edge solid transparent | --text-11, --weight-700, --leading-tight | – | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | criteria-state | pointer over: colours: text --warn-ink; ground --warn-bg; edge --edge solid transparent; edge colour currentcolor. pressed: colours: text --warn-ink; ground --warn-bg; edge --edge solid transparent; edge colour currentcolor, underline: underline. keyboard focus: outline: --edge-focus solid --focus. 820 px: size: min-height --size-touch, radius: --radius-12 / --size-22, colours: text --warn-ink; ground --warn-bg; edge --edge solid transparent; edge colour transparent. 390 px: size: min-height --size-touch, radius: --radius-12 / --size-22, colours: text --warn-ink; ground --warn-bg; edge --edge solid transparent; edge colour transparent |
| Chip, failed | min-height --size-22 | --space-2 --space-8 | --space-4 | --radius-round | text --bad-ink; ground --bad-bg; edge --edge solid transparent | --text-11, --weight-700, --leading-tight | – | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | result.status | pointer over: colours: text --bad-ink; ground --bad-bg; edge --edge solid transparent; edge colour currentcolor. pressed: colours: text --bad-ink; ground --bad-bg; edge --edge solid transparent; edge colour currentcolor, underline: underline. keyboard focus: outline: --edge-focus solid --focus. 820 px: size: min-height --size-touch, radius: --radius-12 / --size-22, colours: text --bad-ink; ground --bad-bg; edge --edge solid transparent; edge colour transparent. 390 px: size: min-height --size-touch, radius: --radius-12 / --size-22, colours: text --bad-ink; ground --bad-bg; edge --edge solid transparent; edge colour transparent |
| Chip, plain | min-height --size-22 | --space-2 --space-8 | --space-4 | --radius-round | text --body; ground --surface; edge --edge solid transparent; edge colour --line | --text-11, --weight-700, --leading-tight | – | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | done | pointer over: colours: text --body; ground --surface; edge --edge solid transparent; edge colour currentcolor. pressed: colours: text --body; ground --surface; edge --edge solid transparent; edge colour currentcolor, underline: underline. keyboard focus: outline: --edge-focus solid --focus. 820 px: size: min-height --size-touch, radius: --radius-12 / --size-22, colours: text --body; ground --surface; edge --edge solid transparent; edge colour transparent; shadow inset 0 0 0 --edge --line. 390 px: size: min-height --size-touch, radius: --radius-12 / --size-22, colours: text --body; ground --surface; edge --edge solid transparent; edge colour transparent; shadow inset 0 0 0 --edge --line |
| Note, text, long | max-height --size-output | 0 | – | – | text --body | --text-12, --weight-400, --leading-text | – | default | at least 44 × 44 px, grows with its text | in reading order | its words | result.note | keyboard focus: outline: --edge-focus solid --focus |

## Part: criteria.finding

### States

| State | Enters by | Leaves by | Data | Keyboard |
|---|---|---|---|---|
| `open_must` | a Reviewer records a finding that must be fixed | the pointer is over it → hover; Tab reaches Mark as fixed → focus; click on Mark as fixed or Decline → saving; a run records it as fixed → fixed; another person declines it → changed; the connection is lost → offline | review_finding.state = 'open', must_fix = true | Tab: Mark as fixed, Decline |
| `open_other` | a Reviewer records a finding that can wait | click on Mark as fixed or Decline → saving | must_fix = false | Tab goes through the controls in reading order |
| `loading` | the ticket is there, its findings are not yet | the findings arrive → open_must; no answer → load_failed; there are none → normal | no answer yet | Tab goes through the controls in reading order |
| `load_failed` | the findings could not be read | click on Try again → loading | error | Tab goes through the controls in reading order |
| `hover` | the pointer is over a finding | the pointer leaves → open_must; the button goes down on Mark as fixed → pressed | none: only what the pointer or the keyboard does | Tab goes through the controls in reading order |
| `pressed` | the button is down on Mark as fixed | the button comes up → saving | none: only what the pointer or the keyboard does | Tab goes through the controls in reading order |
| `focus` | Tab reaches Mark as fixed | Enter → saving; Tab goes on → open_must | none: only what the pointer or the keyboard does | Enter marks it; Tab goes to Decline |
| `saving` | click on Mark as fixed or Decline | the server says yes to fixed → fixed; the server says yes to declined → declined; the server says no → save_failed | the change is on its way | Tab goes through the controls in reading order |
| `save_failed` | the change did not reach the board | click on Try again → saving | error detail | Tab goes through the controls in reading order |
| `fixed` | marked as fixed | click on Open again → open_must | state = 'fixed', by, at | Tab goes through the controls in reading order |
| `declined` | a person declined it (a run gets 403) | click on Open again → open_must | state = 'declined', by, at | Tab goes through the controls in reading order |
| `long` | a finding with a long text | a run records it as fixed → fixed | text | Tab goes through the controls in reading order |
| `vietnamese` | a finding written in Vietnamese | a run records it as fixed → fixed | text | Tab goes through the controls in reading order |
| `many` | a review with seven findings | the others are closed → open_must | 7 rows, open ones first | Tab goes through the controls in reading order |
| `offline` | the connection is lost | the connection is back → open_must | the last answer, kept | Tab goes through the controls in reading order |
| `changed` | another person declined it while you looked | 10 seconds pass → declined | state = 'declined', by | Tab goes through the controls in reading order |
| `no_right` | a person who may only read opens the ticket | the person gets write access → open_must | the write access of the member | Tab goes through the controls in reading order |

### The seventeen kinds

| Kind | State, or why there is none |
|---|---|
| empty | `criteria.list.normal` |
| loading | `criteria.finding.loading` |
| normal | `criteria.finding.open_must`, `criteria.finding.open_other` |
| long text | `criteria.finding.long` |
| Vietnamese text | `criteria.finding.vietnamese` |
| many | `criteria.finding.many` |
| too many | none: all are shown, open ones first; the window scrolls |
| pointer over | `criteria.finding.hover` |
| pressed | `criteria.finding.pressed` |
| keyboard focus | `criteria.finding.focus` |
| disabled with its reason | `criteria.finding.no_right` |
| at work | `criteria.finding.saving` |
| done | `criteria.finding.fixed`, `criteria.finding.declined` |
| failed | `criteria.finding.save_failed`, `criteria.finding.load_failed` |
| not connected | `criteria.finding.offline` |
| changed by somebody else meanwhile | `criteria.finding.changed` |
| no right to change | `criteria.finding.no_right` |

### Values

| Element | Size | Padding | Gap | Radius | Colours | Type size, weight, line height | Layer | Cursor | Click area on touch | Tab | Screen reader says | Data field | Changes |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Window | width 100%; max-width --size-column | 0 | – | --radius-12 | text --ink; ground --surface; edge --edge solid --line | --text-13, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | none |
| Title of a ticket | – | 0 | – | – | text --ink | --text-18, --weight-700, --leading-tight | – | default | not clickable | not reached | its words | ticket.title | none |
| Window, inside | – | --space-16 --space-20 | --space-12 | – | text --ink | --text-13, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | 390 px: padding: --space-14 --space-12 |
| Heading of a list | – | 0 | – | – | text --muted | --text-14, --weight-700, --leading-tight | – | default | not clickable | not reached | its words | fixed words | none |
| Count | – | 0 | – | – | text --muted | --text-13, --weight-400, --leading-text | – | default | not clickable | not reached | its words | done | none |
| Criterion | – | --space-8 | --space-8 | --radius-6 | text --ink | --text-13, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | pointer over: colours: text --ink; ground --tint. pressed: colours: text --ink; ground --tint-pressed. 390 px: padding: --space-4 0 |
| Tick | width --size-20; height --size-20 | 0 | – | --radius-4 | text --accent; ground transparent; edge 0 solid --line | --text-13, --weight-400, --leading-text | – | pointer | at least 44 × 44 px, 44 px high | in reading order | “An old link with one filter shows the same tickets as before” (checkbox) | done | keyboard focus: outline: --edge-focus solid --focus. off: cursor: default. 820 px: size: width --size-touch; height --size-touch. 390 px: size: width --size-touch; height --size-touch |
| Criterion, text, ticked | – | 0 | – | – | text --muted | --text-13, --weight-400, --leading-text | – | default | not clickable | not reached | its words | text | none |
| Criterion, check | – | 0 | – | – | text --muted | --text-12, --weight-400, --leading-text | – | default | not clickable | not reached | its words | check | none |
| Icon button | width --size-28; height --size-28 | 0 | – | --radius-6 | text --muted; ground transparent; edge 0 solid --line | --text-13, --weight-400, --leading-text | – | pointer | at least 44 × 44 px, 44 px high | in reading order | “Edit criterion” | fixed words | pointer over: colours: text --muted; ground --tint-pressed; edge 0 solid --line. keyboard focus: outline: --edge-focus solid --focus. 820 px: size: width --size-touch; height --size-touch. 390 px: size: width --size-touch; height --size-touch |
| Chip, done | min-height --size-22 | --space-2 --space-8 | --space-4 | --radius-round | text --ok-ink; ground --ok-bg; edge --edge solid transparent | --text-11, --weight-700, --leading-tight | – | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | result.status, result.commit, state | pointer over: colours: text --ok-ink; ground --ok-bg; edge --edge solid transparent; edge colour currentcolor. pressed: colours: text --ok-ink; ground --ok-bg; edge --edge solid transparent; edge colour currentcolor, underline: underline. keyboard focus: outline: --edge-focus solid --focus. 820 px: size: min-height --size-touch, radius: --radius-12 / --size-22, colours: text --ok-ink; ground --ok-bg; edge --edge solid transparent; edge colour transparent. 390 px: size: min-height --size-touch, radius: --radius-12 / --size-22, colours: text --ok-ink; ground --ok-bg; edge --edge solid transparent; edge colour transparent |
| Criterion, text | – | 0 | – | – | text --body | --text-13, --weight-400, --leading-text | – | default | not clickable | not reached | its words | text | none |
| Chip, failed | min-height --size-22 | --space-2 --space-8 | --space-4 | --radius-round | text --bad-ink; ground --bad-bg; edge --edge solid transparent | --text-11, --weight-700, --leading-tight | – | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | result.status, must_fix | pointer over: colours: text --bad-ink; ground --bad-bg; edge --edge solid transparent; edge colour currentcolor. pressed: colours: text --bad-ink; ground --bad-bg; edge --edge solid transparent; edge colour currentcolor, underline: underline. keyboard focus: outline: --edge-focus solid --focus. 820 px: size: min-height --size-touch, radius: --radius-12 / --size-22, colours: text --bad-ink; ground --bad-bg; edge --edge solid transparent; edge colour transparent. 390 px: size: min-height --size-touch, radius: --radius-12 / --size-22, colours: text --bad-ink; ground --bad-bg; edge --edge solid transparent; edge colour transparent |
| Button, small | min-height --size-28 | --space-4 --space-10 | --space-6 | --radius-8 | text --ink; ground --surface; edge --edge solid --line | --text-12, --weight-600, --leading-tight | – | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | fixed words | pointer over: colours: text --ink; ground --tint; edge --edge solid --line. pressed: colours: text --ink; ground --tint-pressed; edge --edge solid --line. keyboard focus: outline: --edge-focus solid --focus. off: colours: text --off-ink; ground --off-bg; edge --edge solid --line; edge colour --line, cursor: default. 820 px: size: min-height --size-touch. 390 px: size: min-height --size-touch |
| Finding | – | --space-8 | --space-8 | --radius-6 | text --ink | --text-13, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | pointer over: colours: text --ink; ground --tint |
| Finding, text | – | 0 | – | – | text --ink | --text-13, --weight-400, --leading-text | – | default | not clickable | not reached | its words | review_finding.text | none |
| Chip, plain | min-height --size-22 | --space-2 --space-8 | --space-4 | --radius-round | text --body; ground --surface; edge --edge solid transparent; edge colour --line | --text-11, --weight-700, --leading-tight | – | default | not clickable | not reached | its words | must_fix | none |
| Loading bar | width 80%; height --size-11 | 0 | – | --radius-6 | text --ink; ground --line-soft | --text-13, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | none |
| Line, failed | – | --space-8 --space-10 | --space-8 | --radius-8 | text --bad-ink; ground --bad-bg; edge --edge solid --line; edge colour --bad-line | --text-12, --weight-400, --leading-text | – | default | not clickable | not reached | its words (alert) | fixed words | none |
| Link in a line, failed | – | 0 | --space-4 | – | text --bad-ink; ground transparent; edge 0 solid --line | --text-12, --weight-600, --leading-text | – | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | fixed words | keyboard focus: outline: --edge-focus solid --focus. off: type: --text-12, --weight-400, --leading-text, cursor: default, underline: none. 820 px: size: min-height --size-touch. 390 px: size: min-height --size-touch |
| Chip, nothing yet | min-height --size-22 | --space-2 --space-8 | --space-4 | --radius-round | text --grey-ink; ground --grey-bg; edge --edge solid transparent | --text-11, --weight-700, --leading-tight | – | default | not clickable | not reached | its words | state | none |
| Line, needs you | – | --space-8 --space-10 | --space-8 | --radius-8 | text --warn-ink; ground --warn-bg; edge --edge solid --line; edge colour --warn-line | --text-12, --weight-400, --leading-text | – | default | not clickable | not reached | its words (status) | fixed words | none |
| Line, plain | – | --space-8 --space-10 | --space-8 | --radius-8 | text --body; ground --surface-quiet; edge --edge solid --line | --text-12, --weight-400, --leading-text | – | default | not clickable | not reached | its words (status) | fixed words | none |
