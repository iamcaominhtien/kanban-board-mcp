# The rules of the team, and the morning note (A9)

Built by #498 (A9). Board: `AutoRules`.

How to read this page: open `rules.html` in a browser, no server or network needed; `rules.html?state=<id>` shows one state. `README.md` says how the pages, the lists and the names fit together, and what wins when two texts differ. The tables below are read from the page itself, so the page and its table cannot differ.

## Decided here

| What | Decided | The other choice, and why not |
|---|---|---|
| Look of the page | The team’s own colours and heading type (Bricolage Grotesque, added under `fonts/`), from the board; the body type is the app’s Plus Jakarta Sans, which the board uses too. Windows, settings and cards keep the app’s look | The whole page in the app’s colours: it would not be the approved board |
| Sizes of the board | Rounded to the steps of `tokens.css`, no half pixels | The board’s exact half pixels: a second scale |
| Characters on the board | The avatars the app has today | The drawn characters: they come with story B |
| Waiting time | “waits 10 minutes” | “waits 30 minutes” (`AutoRules`): #497 says 10 |
| “fails the Done check twice” | “Three tries, then aside” | #497 sets a ticket aside at the third failed try |
| “A broken release branch … is taken out again” | Left out | No ticket of story A builds it; the page must not promise it |
| “Your Claude limit” | Not on this page: the two limits and their bars are in Settings → AI (`drive.settings`) | Twice on two pages |
| “Start small” | Not drawn: it says how it will be built, nothing to see or press | Text that goes stale |
| The lines on lessons | One part, “Lessons stay few”, with one sentence | All the board’s lines: they describe the building, not the page |
| “Changing the goal or a criterion” | “… after approval” | Before approval it is the normal way of work |
| The morning note | Written by the board from its tables, three lines | “The lead only writes the sentence” (`AutoRules`): #498 says no AI call |
| The last column | Fixed, and says that it guards against mistakes only | Editable: the board enforces exactly these |
| What the board enforces | Each line of the last column is marked “the board stops this” (the push to main; a change of the goal or a criterion after approval) or “asked of the AI”, and a sentence under it says the same | The heading “Enforced by the board” alone (#498, `AutoRules`): it promises more than the code does. For the owner to confirm |
| The first default sentence | Written from the setting “Wait for my answer”, with “Change the time”; at 0 the line “Then it goes on” is dropped | A number typed into a sentence: two places for one value |
| Links and focus | Links are the text colour with an underline; focus is the app’s ring | The board’s blue links and orange rings: less contrast on the cream ground, and a second focus style |
| “Add a sentence”, “Change the time”, the time of the note, “Back to Settings” | On the page; `AutoRules` draws none of them | A page that only reads: the sentences and the time could then not be changed here |

## Rules

- The first two columns are lists of sentences that the person can add to, change and delete. A list cannot stay empty without a question.
- “Chosen for you” marks a ticket that was built on a default; a click shows the choice and what builds on it.
- Changing a choice of a ticket that has joined makes a new ticket; nothing goes back.
- No change since the last note: no note.

## What the page needs from the server beyond the ticket

- For each mark: the question, the answer chosen and the tickets that build on it.

## Before and after

No screen of today changes: the page and the note are new.

<!-- made by check.mjs --write: do not edit below -->

## Part: rules.page

### States

| State | Enters by | Leaves by | Data | Keyboard |
|---|---|---|---|---|
| `normal` | the page opens while this is so; or click on “What AI may do without you” (from drive.settings.normal) | click on “Add a sentence” → adding; click on a sentence → editing; the pointer is over a sentence → hover; Tab to a sentence → focus; the pointer presses a sentence → pressed; the time of the note is emptied → note_off; a time is typed → note_time; the waiting time is set to 0 → wait_always | ops.may_decide, ops.wait_minutes, ops.morning_note | Tab: each sentence of the two lists, “Add a sentence”, the time of the morning note |
| `hover` | the pointer is over a sentence (from normal) | the pointer leaves → normal; click on the sentence → editing | ops.may_decide, ops.wait_minutes, ops.morning_note | Tab: each sentence of the two lists, “Add a sentence”, the time of the morning note |
| `pressed` | the pointer presses a sentence (from normal) | the pointer is let go → editing | ops.may_decide, ops.wait_minutes, ops.morning_note | Tab: each sentence of the two lists, “Add a sentence”, the time of the morning note |
| `focus` | Tab to a sentence (from normal) | Enter on the sentence → editing; Tab goes on → normal | ops.may_decide, ops.wait_minutes, ops.morning_note | the focus is on the first sentence |
| `adding` | click on “Add a sentence” (from normal) | Enter or click on “Add” → saving; Esc or click on “Cancel” → normal | ops.may_decide, ops.wait_minutes, ops.morning_note | the focus goes into the field; Enter adds, Esc closes it |
| `editing` | click on a sentence (from normal) | Enter or click on “Save” → saving; Esc or click on “Cancel” → normal; click on “Delete” → deleting; the list has one sentence left → editing_last | ops.may_decide, ops.wait_minutes, ops.morning_note | the focus goes into the field; Enter saves, Esc leaves it as it was |
| `editing_last` | the page opens while this is so; or the list has one sentence left (from editing) | click on “Delete” → empty_ask; Esc or click on “Cancel” → normal | ops.may_decide, ops.wait_minutes, ops.morning_note | the focus goes into the field |
| `deleting` | click on “Delete” (from editing) | the board saves it → normal; saving fails → failed | ops.may_decide, ops.wait_minutes, ops.morning_note | Tab: each sentence of the two lists, “Add a sentence”, the time of the morning note |
| `saving` | Enter or click on “Add” (from adding) | the board saves it → edited; saving fails → failed | ops.may_decide, ops.wait_minutes, ops.morning_note | Tab: each sentence of the two lists, “Add a sentence”, the time of the morning note |
| `edited` | the page opens while this is so; or the board saves it (from saving) | click on a sentence → editing | ops.may_decide, ops.wait_minutes, ops.morning_note | Tab: each sentence of the two lists, “Add a sentence”, the time of the morning note |
| `failed` | saving fails (from deleting) | click on “Try again” → saving | ops.may_decide, ops.wait_minutes, ops.morning_note | the focus goes to “Try again” |
| `empty_ask` | click on “Delete” (from editing_last) | click on “Bring them back” → normal; Esc or click on “Keep my sentence” → edited | ops.may_decide, ops.wait_minutes, ops.morning_note | the focus goes to “Bring them back”; Tab stays in the window |
| `note_off` | the time of the note is emptied (from normal) | a time is typed → normal | ops.may_decide, ops.wait_minutes, ops.morning_note | Tab: each sentence of the two lists, “Add a sentence”, the time of the morning note |
| `note_time` | a time is typed (from normal) | Enter or click on “Save” → saving; Esc → normal | ops.may_decide, ops.wait_minutes, ops.morning_note | the focus is in the time; Enter saves, Esc puts the old time back |
| `wait_always` | the page opens while this is so; or the waiting time is set to 0 (from normal) | a waiting time is set → normal | ops.may_decide, ops.wait_minutes, ops.morning_note | Tab: each sentence of the two lists, “Add a sentence”, the time of the morning note |
| `long` | the page opens while this is so | click on a sentence → editing | ops.may_decide, ops.wait_minutes, ops.morning_note | Tab: each sentence of the two lists, “Add a sentence”, the time of the morning note |
| `vietnamese` | the page opens while this is so | click on a sentence → editing | ops.may_decide, ops.wait_minutes, ops.morning_note | Tab: each sentence of the two lists, “Add a sentence”, the time of the morning note |
| `many` | the page opens while this is so | click on a sentence → editing | ops.may_decide, ops.wait_minutes, ops.morning_note | Tab: each sentence of the two lists, “Add a sentence”, the time of the morning note |
| `loading` | the page opens while this is so; or click on “Try again” (from load_failed) | the settings arrive → normal; the request fails → load_failed | ops.may_decide, ops.wait_minutes, ops.morning_note | nothing to reach |
| `load_failed` | the request fails (from loading) | click on “Try again” → loading | ops.may_decide, ops.wait_minutes, ops.morning_note | the focus goes to “Try again” |
| `offline` | the page opens while this is so | the connection is back → normal | ops.may_decide, ops.wait_minutes, ops.morning_note | Tab: each sentence of the two lists, “Add a sentence”, the time of the morning note |
| `changed` | the page opens while this is so | 10 s pass → normal | ops.may_decide, ops.wait_minutes, ops.morning_note | Tab: each sentence of the two lists, “Add a sentence”, the time of the morning note |
| `no_right` | the page opens while this is so | the right is given → normal | ops.may_decide, ops.wait_minutes, ops.morning_note | Tab: nothing changes anything, the page is read |

### The seventeen kinds

| Kind | State, or why there is none |
|---|---|
| empty | `rules.page.empty_ask` |
| loading | `rules.page.loading` |
| normal | `rules.page.normal` |
| long text | `rules.page.long` |
| Vietnamese text | `rules.page.vietnamese` |
| many | `rules.page.many` |
| too many | none: a long list grows the card; the third list is fixed |
| pointer over | `rules.page.hover` |
| pressed | `rules.page.pressed` |
| keyboard focus | `rules.page.focus` |
| disabled with its reason | `rules.page.note_off`, `rules.page.no_right` |
| at work | `rules.page.saving`, `rules.page.deleting` |
| done | `rules.page.edited` |
| failed | `rules.page.failed`, `rules.page.load_failed` |
| not connected | `rules.page.offline` |
| changed by somebody else meanwhile | `rules.page.changed` |
| no right to change | `rules.page.no_right` |

### Values

| Element | Size | Padding | Gap | Radius | Colours | Type size, weight, line height | Layer | Cursor | Click area on touch | Tab | Screen reader says | Data field | Changes |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Page of the team | width 100%; max-width --size-board | 0 | – | --radius-34 | text --ink; ground --page; edge --edge solid --line | --text-15, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | 820 px: radius: --radius-22. 390 px: radius: --radius-22 |
| Page, left column | – | --space-34 --space-40 | --space-24 | – | text --ink | --text-15, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | 820 px: padding: --space-24 --space-28. 390 px: padding: --space-20 --space-14, gap: --space-16 |
| Link | – | 0 | --space-4 | – | text --accent; ground transparent; edge 0 solid --line | --text-12, --weight-600, --leading-text | – | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | fixed words | pointer over: colours: text --accent-hover; ground transparent; edge 0 solid --line. pressed: colours: text --accent-pressed; ground transparent; edge 0 solid --line. keyboard focus: outline: --edge-focus solid --focus. off: colours: text --muted; ground transparent; edge 0 solid --line, type: --text-12, --weight-400, --leading-text, cursor: default, underline: none. 820 px: size: min-height --size-touch. 390 px: size: min-height --size-touch |
| Column of the rules | – | --space-20 --space-24 | --space-10 | --radius-24 | text --board-ink; ground --rule-blue | --text-15, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | none |
| Avatar of an AI | width --size-30; height --size-30 | 0 | – | --radius-8 | text --team-frontend; ground --team-frontend-bg | --text-15, --weight-400, --leading-text | – | default | not clickable | not reached | nothing | fixed words | none |
| A sentence of the rules | width 100%; min-height --size-34 | --space-8 0 | – | – | text --board-ink; ground transparent; edge 0 solid transparent | --text-15, --weight-400, --leading-text | – | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | ops.may_decide | pointer over: underline: underline. pressed: colours: text --board-ink; ground --tint-pressed; edge 0 solid transparent. keyboard focus: outline: --edge-focus solid --focus. 820 px: size: width 100%; min-height --size-touch. 390 px: size: width 100%; min-height --size-touch |
| A sentence made from a setting | width 100%; min-height --size-34 | --space-8 0 | – | – | text --board-ink; ground transparent; edge 0 solid transparent | --text-15, --weight-400, --leading-text | – | default | not clickable | not reached | its words | ops.question_wait_minutes | 820 px: size: width 100%; min-height --size-touch. 390 px: size: width 100%; min-height --size-touch |
| A sentence the board keeps | width 100%; min-height --size-34 | --space-8 0 | – | – | text --board-ink; ground transparent; edge 0 solid transparent | --text-15, --weight-400, --leading-text | – | default | not clickable | not reached | its words | ops.may_decide | 820 px: size: width 100%; min-height --size-touch. 390 px: size: width 100%; min-height --size-touch |
| Who keeps a sentence | – | 0 | – | – | text --board-ink | --text-13, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | none |
| Morning note, sample | – | 0 | --space-10 | – | text --board-ink | --text-15, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | none |
| Field, time | width --size-72; min-height --size-34 | --space-6 --space-10 | – | --radius-8 | text --ink; ground --surface; edge --edge solid --line-strong | --text-14, --weight-400, --leading-text | – | default | at least 44 × 44 px, 44 px high | in reading order | the words of its label | ops.morning_note | keyboard focus: outline: --edge-focus solid --focus. 820 px: size: width --size-72; min-height --size-touch. 390 px: size: width --size-72; min-height --size-touch |
| Field | width 100%; min-height --size-34 | --space-6 --space-10 | – | --radius-8 | text --ink; ground --surface; edge --edge solid --line-strong | --text-14, --weight-400, --leading-text | – | default | at least 44 × 44 px, 44 px high | in reading order | “A sentence of the rules” | ops.may_decide | keyboard focus: outline: --edge-focus solid --focus. 820 px: size: width 100%; min-height --size-touch. 390 px: size: width 100%; min-height --size-touch |
| Button, main, small | min-height --size-28 | --space-4 --space-10 | --space-6 | --radius-8 | text --on-accent; ground --accent; edge --edge solid --line; edge colour --accent | --text-12, --weight-600, --leading-tight | – | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | fixed words | pointer over: colours: text --on-accent; ground --accent-hover; edge --edge solid --line; edge colour --accent-hover. pressed: colours: text --on-accent; ground --accent-pressed; edge --edge solid --line; edge colour --accent-pressed. keyboard focus: outline: --edge-focus solid --focus. off: colours: text --off-ink; ground --off-bg; edge --edge solid --line; edge colour --line, cursor: default. 820 px: size: min-height --size-touch. 390 px: size: min-height --size-touch |
| Button, small | min-height --size-28 | --space-4 --space-10 | --space-6 | --radius-8 | text --ink; ground --surface; edge --edge solid --line | --text-12, --weight-600, --leading-tight | – | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | fixed words | pointer over: colours: text --ink; ground --tint; edge --edge solid --line. pressed: colours: text --ink; ground --tint-pressed; edge --edge solid --line. keyboard focus: outline: --edge-focus solid --focus. off: colours: text --off-ink; ground --off-bg; edge --edge solid --line; edge colour --line, cursor: default. 820 px: size: min-height --size-touch. 390 px: size: min-height --size-touch |
| Line, failed | – | --space-8 --space-10 | --space-8 | --radius-8 | text --bad-ink; ground --bad-bg; edge --edge solid --line; edge colour --bad-line | --text-12, --weight-400, --leading-text | – | default | not clickable | not reached | its words (alert) | fixed words | none |
| Link in a line, failed | – | 0 | --space-4 | – | text --bad-ink; ground transparent; edge 0 solid --line | --text-12, --weight-600, --leading-text | – | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | fixed words | keyboard focus: outline: --edge-focus solid --focus. off: type: --text-12, --weight-400, --leading-text, cursor: default, underline: none. 820 px: size: min-height --size-touch. 390 px: size: min-height --size-touch |
| Dialog | width --size-dialog; max-width 100% | --space-20 | --space-14 | --radius-12 | text --ink; ground --surface; edge --edge solid --line; shadow --shadow-pop | --text-13, --weight-400, --leading-text | – | default | not clickable | not reached | “Bring back the default sentences?” (dialog) | fixed words | none |
| Button | min-height --size-34 | --space-6 --space-14 | --space-6 | --radius-8 | text --ink; ground --surface; edge --edge solid --line | --text-13, --weight-600, --leading-tight | – | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | fixed words | pointer over: colours: text --ink; ground --tint; edge --edge solid --line. pressed: colours: text --ink; ground --tint-pressed; edge --edge solid --line. keyboard focus: outline: --edge-focus solid --focus. off: colours: text --off-ink; ground --off-bg; edge --edge solid --line; edge colour --line, cursor: default. 820 px: size: min-height --size-touch. 390 px: size: min-height --size-touch |
| Button, main | min-height --size-34 | --space-6 --space-14 | --space-6 | --radius-8 | text --on-accent; ground --accent; edge --edge solid --line; edge colour --accent | --text-13, --weight-600, --leading-tight | – | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | fixed words | pointer over: colours: text --on-accent; ground --accent-hover; edge --edge solid --line; edge colour --accent-hover. pressed: colours: text --on-accent; ground --accent-pressed; edge --edge solid --line; edge colour --accent-pressed. keyboard focus: outline: --edge-focus solid --focus. off: colours: text --off-ink; ground --off-bg; edge --edge solid --line; edge colour --line, cursor: default. 820 px: size: min-height --size-touch. 390 px: size: min-height --size-touch |
| Loading bar | width 80%; height --size-11 | 0 | – | --radius-6 | text --ink; ground --line-soft | --text-15, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | none |
| Line, needs you | – | --space-8 --space-10 | --space-8 | --radius-8 | text --warn-ink; ground --warn-bg; edge --edge solid --line; edge colour --warn-line | --text-12, --weight-400, --leading-text | – | default | not clickable | not reached | its words (status) | fixed words | none |
| A sentence that cannot be changed now | width 100%; min-height --size-34 | --space-8 0 | – | – | text --board-ink; ground transparent; edge 0 solid transparent | --text-15, --weight-400, --leading-text | – | default | not clickable | not reached | its words | ops.may_decide | 820 px: size: width 100%; min-height --size-touch. 390 px: size: width 100%; min-height --size-touch |
| Line, plain | – | --space-8 --space-10 | --space-8 | --radius-8 | text --body; ground --surface-quiet; edge --edge solid --line | --text-12, --weight-400, --leading-text | – | default | not clickable | not reached | its words (status) | fixed words | none |

## Part: rules.mark

### States

| State | Enters by | Leaves by | Data | Keyboard |
|---|---|---|---|---|
| `ticket` | the page opens while this is so; or the pointer leaves (from hover) | click on “Chosen for you” → open; the pointer is over the mark → hover; Tab to the mark → focus; the pointer presses the mark → pressed | ai_question.state (defaulted), ai_question.answer, ticket.blocked_by, release_ticket.state | Tab: the mark, then “Change” at each choice; Esc closes the list |
| `hover` | the pointer is over the mark (from ticket) | the pointer leaves → ticket; click on the mark → open | ai_question.state (defaulted), ai_question.answer, ticket.blocked_by, release_ticket.state | Tab: the mark, then “Change” at each choice; Esc closes the list |
| `pressed` | the pointer presses the mark (from ticket) | the pointer is let go → open | ai_question.state (defaulted), ai_question.answer, ticket.blocked_by, release_ticket.state | Tab: the mark, then “Change” at each choice; Esc closes the list |
| `focus` | Tab to the mark (from ticket) | Enter on the mark → open; Tab goes on → ticket | ai_question.state (defaulted), ai_question.answer, ticket.blocked_by, release_ticket.state | the focus is on the mark |
| `open` | click on “Chosen for you” (from ticket) | click on “Change” → reopened; Esc or click outside → ticket | ai_question.state (defaulted), ai_question.answer, ticket.blocked_by, release_ticket.state | the focus goes to the first “Change”; Esc closes the list |
| `reopened` | click on “Change” (from open) | another answer is picked for a ticket that has not joined → changed; another answer is picked for a ticket that has joined → new_ticket; Esc → open | ai_question.state (defaulted), ai_question.answer, ticket.blocked_by, release_ticket.state | the focus goes to the first answer; Esc keeps the old choice |
| `changed` | another answer is picked for a ticket that has not joined (from reopened) | 10 s pass → ticket | ai_question.state (defaulted), ai_question.answer, ticket.blocked_by, release_ticket.state | Tab: the mark, then “Change” at each choice; Esc closes the list |
| `new_ticket` | another answer is picked for a ticket that has joined (from reopened) | click on the new ticket → waiting | ai_question.state (defaulted), ai_question.answer, ticket.blocked_by, release_ticket.state | Tab: the mark, then “Change” at each choice; Esc closes the list |
| `new_ticket_handed` | the page opens while this is so; or a choice is changed (from go.send.handed_over) | click on “Change the choice” → new_ticket; Esc or click on “Keep it” → open | ai_question.state (defaulted), ai_question.answer, ticket.blocked_by, release_ticket.state | the focus goes to “Keep it” |
| `final` | the page opens while this is so | click on “Chosen for you” → ticket | ai_question.state (defaulted), ai_question.answer, ticket.blocked_by, release_ticket.state | Tab: the mark, then “Change” at each choice; Esc closes the list |
| `none` | the page opens while this is so | a question takes its suggestion → ticket | ai_question.state (defaulted), ai_question.answer, ticket.blocked_by, release_ticket.state | nothing to reach |

### The seventeen kinds

| Kind | State, or why there is none |
|---|---|
| empty | `rules.mark.none` |
| loading | none: it comes with the ticket |
| normal | `rules.mark.open` |
| long text | none: a long choice wraps: rules.page.long |
| Vietnamese text | none: see rules.note.vietnamese |
| many | `rules.mark.open` |
| too many | none: the list scrolls with the page |
| pointer over | `rules.mark.hover` |
| pressed | `rules.mark.pressed` |
| keyboard focus | `rules.mark.focus` |
| disabled with its reason | none: a choice can always be changed by somebody with the right |
| at work | `rules.mark.reopened` |
| done | `rules.mark.changed`, `rules.mark.new_ticket` |
| failed | none: a failed change shows as a failed answer: question.card.send_failed |
| not connected | none: the page says it: releasepage.page.offline |
| changed by somebody else meanwhile | none: the list shows the new choice: rules.mark.changed |
| no right to change | none: without the right there is no “Change”: releasepage.page.no_right |

### Values

| Element | Size | Padding | Gap | Radius | Colours | Type size, weight, line height | Layer | Cursor | Click area on touch | Tab | Screen reader says | Data field | Changes |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Window | width 100%; max-width --size-column | 0 | – | --radius-12 | text --ink; ground --surface; edge --edge solid --line | --text-13, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | none |
| Title of a ticket | – | 0 | – | – | text --ink | --text-18, --weight-700, --leading-tight | – | default | not clickable | not reached | its words | ticket.title | none |
| Window, inside | – | --space-16 --space-20 | --space-12 | – | text --ink | --text-13, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | 390 px: padding: --space-14 --space-12 |
| Chip, nothing yet | min-height --size-22 | --space-2 --space-8 | --space-4 | --radius-round | text --grey-ink; ground --grey-bg; edge --edge solid transparent | --text-11, --weight-700, --leading-tight | – | default | not clickable | not reached | its words | fixed words | none |
| Mark “Chosen for you” | – | 0 | --space-4 | – | text --accent; ground transparent; edge 0 solid --line | --text-12, --weight-600, --leading-text | – | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | ai_question.answered_by | pointer over: colours: text --accent-hover; ground transparent; edge 0 solid --line. pressed: colours: text --accent-pressed; ground transparent; edge 0 solid --line. keyboard focus: outline: --edge-focus solid --focus. off: colours: text --muted; ground transparent; edge 0 solid --line, type: --text-12, --weight-400, --leading-text, cursor: default, underline: none. 820 px: size: min-height --size-touch. 390 px: size: min-height --size-touch |
| Chosen for you | – | 0 | --space-10 | – | text --ink | --text-13, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | none |
| A choice | – | --space-8 0 | --space-12 | – | text --ink | --text-13, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | none |
| A choice, words | – | 0 | – | – | text --ink | --text-13, --weight-700, --leading-text | – | default | not clickable | not reached | its words | ai_question.answer | none |
| A choice, tickets | – | 0 | – | – | text --muted | --text-13, --weight-400, --leading-text | – | default | not clickable | not reached | its words | ai_question.ticket_id, ticket.blocked_by | none |
| Link | – | 0 | --space-4 | – | text --accent; ground transparent; edge 0 solid --line | --text-12, --weight-600, --leading-text | – | pointer | at least 44 × 44 px, 44 px high | in reading order | “Change: The address uses short words, not codes” | fixed words | pointer over: colours: text --accent-hover; ground transparent; edge 0 solid --line. pressed: colours: text --accent-pressed; ground transparent; edge 0 solid --line. keyboard focus: outline: --edge-focus solid --focus. off: colours: text --muted; ground transparent; edge 0 solid --line, type: --text-12, --weight-400, --leading-text, cursor: default, underline: none. 820 px: size: min-height --size-touch. 390 px: size: min-height --size-touch |
| Point card | – | --space-16 --space-20 | --space-12 | --radius-22 | text --ink; ground --surface | --text-13, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | none |
| Point, question | – | 0 | – | – | text --ink | --text-17, --weight-700, --leading-text | – | default | not clickable | not reached | its words | ai_question.text | none |
| Options | – | 0 | --space-8 | – | text --ink | --text-13, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | none |
| Option | width 100%; min-height --size-touch | --space-10 --space-12 | --space-12 | --radius-10 | text --ink; ground --surface; edge --edge solid --line | --text-13, --weight-400, --leading-text | – | pointer | at least 44 × 44 px, 55 px high | in reading order | its words | question.options[] | pointer over: colours: text --ink; ground --tint; edge --edge solid --line; edge colour --accent. pressed: colours: text --ink; ground --accent-soft; edge --edge solid --line; edge colour --accent. keyboard focus: outline: --edge-focus solid --focus. chosen: colours: text --ink; ground --accent-soft; edge --edge solid --line; edge colour --accent, cursor: default. off: colours: text --ink; ground --off-bg; edge --edge solid --line; edge colour --line, cursor: default |
| Option, name | – | 0 | – | – | text --ink | --text-14, --weight-700, --leading-text | – | pointer | not clickable | not reached | its words | question.options[].label | none |
| Option, cost | – | 0 | – | – | text --muted | --text-12, --weight-400, --leading-text | – | pointer | not clickable | not reached | its words | question.options[].cost | none |
| Line, plain | – | --space-8 --space-10 | --space-8 | --radius-8 | text --body; ground --surface-quiet; edge --edge solid --line | --text-12, --weight-400, --leading-text | – | default | not clickable | not reached | its words (status) | fixed words | none |
| Line, needs you | – | --space-8 --space-10 | --space-8 | --radius-8 | text --warn-ink; ground --warn-bg; edge --edge solid --line; edge colour --warn-line | --text-12, --weight-400, --leading-text | – | default | not clickable | not reached | its words (status) | fixed words | none |
| Chip, done | min-height --size-22 | --space-2 --space-8 | --space-4 | --radius-round | text --ok-ink; ground --ok-bg; edge --edge solid transparent | --text-11, --weight-700, --leading-tight | – | default | not clickable | not reached | its words | fixed words | none |
| Button | min-height --size-34 | --space-6 --space-14 | --space-6 | --radius-8 | text --ink; ground --surface; edge --edge solid --line | --text-13, --weight-600, --leading-tight | – | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | fixed words | pointer over: colours: text --ink; ground --tint; edge --edge solid --line. pressed: colours: text --ink; ground --tint-pressed; edge --edge solid --line. keyboard focus: outline: --edge-focus solid --focus. off: colours: text --off-ink; ground --off-bg; edge --edge solid --line; edge colour --line, cursor: default. 820 px: size: min-height --size-touch. 390 px: size: min-height --size-touch |
| Button, main | min-height --size-34 | --space-6 --space-14 | --space-6 | --radius-8 | text --on-accent; ground --accent; edge --edge solid --line; edge colour --accent | --text-13, --weight-600, --leading-tight | – | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | fixed words | pointer over: colours: text --on-accent; ground --accent-hover; edge --edge solid --line; edge colour --accent-hover. pressed: colours: text --on-accent; ground --accent-pressed; edge --edge solid --line; edge colour --accent-pressed. keyboard focus: outline: --edge-focus solid --focus. off: colours: text --off-ink; ground --off-bg; edge --edge solid --line; edge colour --line, cursor: default. 820 px: size: min-height --size-touch. 390 px: size: min-height --size-touch |

## Part: rules.note

### States

| State | Enters by | Leaves by | Data | Keyboard |
|---|---|---|---|---|
| `one` | the page opens while this is so; or the pointer leaves (from hover) | click on the note → running; the pointer is over the note → hover; Tab to the note → focus; the pointer presses the note → pressed | notification (kind morning_note), release_ticket.state, ai_question | Tab: the note; Enter opens the release |
| `hover` | the pointer is over the note (from one) | the pointer leaves → one; click on the note → running | notification (kind morning_note), release_ticket.state, ai_question | Tab: the note; Enter opens the release |
| `pressed` | the pointer presses the note (from one) | the pointer is let go → running | notification (kind morning_note), release_ticket.state, ai_question | Tab: the note; Enter opens the release |
| `focus` | Tab to the note (from one) | Enter → running; Tab goes on → one | notification (kind morning_note), release_ticket.state, ai_question | the focus is on the note |
| `two` | the page opens while this is so | click on the note → running | notification (kind morning_note), release_ticket.state, ai_question | Tab: the note; Enter opens the release |
| `late` | the page opens while this is so | click on the note → running | notification (kind morning_note), release_ticket.state, ai_question | Tab: the note; Enter opens the release |
| `vietnamese` | the page opens while this is so | click on the note → running | notification (kind morning_note), release_ticket.state, ai_question | Tab: the note; Enter opens the release |
| `comment` | the page opens while this is so | click on the comment → running | notification (kind morning_note), release_ticket.state, ai_question | Tab: the note; Enter opens the release |
| `none_joined` | the page opens while this is so | click on the note → running | notification (kind morning_note), release_ticket.state, ai_question | Tab: the note; Enter opens the release |

### The seventeen kinds

| Kind | State, or why there is none |
|---|---|
| empty | none: no release changed, so no note is sent |
| loading | none: it is a notification of the bell, which loads as every one |
| normal | `rules.note.one` |
| long text | none: the lines wrap |
| Vietnamese text | `rules.note.vietnamese` |
| many | `rules.note.two` |
| too many | none: one note has one block for each release |
| pointer over | `rules.note.hover` |
| pressed | `rules.note.pressed` |
| keyboard focus | `rules.note.focus` |
| disabled with its reason | none: it only opens the release |
| at work | none: it is written without an AI call |
| done | `rules.note.one` |
| failed | none: a note is written once or not at all |
| not connected | none: it is stored, the bell shows it as every notification |
| changed by somebody else meanwhile | none: a note is not changed after it is written |
| no right to change | none: it changes nothing |

### Values

| Element | Size | Padding | Gap | Radius | Colours | Type size, weight, line height | Layer | Cursor | Click area on touch | Tab | Screen reader says | Data field | Changes |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Window | width 100%; max-width --size-column | 0 | – | --radius-12 | text --ink; ground --surface; edge --edge solid --line | --text-13, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | none |
| Window, inside | – | --space-16 --space-20 | --space-12 | – | text --ink | --text-13, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | 390 px: padding: --space-14 --space-12 |
| Morning note | width 100% | --space-16 --space-20 | --space-14 | --radius-16 | text --ink; ground --surface; edge --edge solid --line | --text-15, --weight-400, --leading-text | – | pointer | at least 44 × 44 px, grows with its text | in reading order | its words | fixed words | pointer over: colours: text --ink; ground --tint; edge --edge solid --line. pressed: colours: text --ink; ground --tint-pressed; edge --edge solid --line. keyboard focus: outline: --edge-focus solid --focus |
| Morning note, head | – | 0 | – | – | text --muted | --text-13, --weight-700, --leading-text | – | pointer | not clickable | not reached | its words | notification.created_at, team.name | none |
| Morning note, line | – | 0 | – | – | text --ink | --text-15, --weight-400, --leading-text | – | pointer | not clickable | not reached | its words | release_ticket.state, ai_question.answer | none |
