# An AI from outside (A4)

Built by #492 (A4). Board: `CastMeet` ("AI from outside", "Your Claude Code"). Its question uses the card of A3: `question.card.from_outside` and `question.card.outside_gone`.

How to read this page: open `outside.html` in a browser, no server or network needed; `outside.html?state=<id>` shows one state. `README.md` says how the pages, the lists and the names fit together, and what wins when two texts differ. The tables below are read from the page itself, so the page and its table cannot differ.

## Decided here

| What | Decided | The other choice, and why not |
|---|---|---|
| Where the list stands | On the AI Team page, under the teams | A page of its own: it is one to three lines on most days. #492 does not name the place |
| Which ones it shows | Those with a last call in the last 24 hours; the page leaves the others out, the route gives all | All of them: after a month the list is long and says nothing |
| At work and quiet | “At work” in blue for ten minutes after the last call, then “Quiet” in grey (the ten minutes are of #492) | A dot without a word: colour alone |
| A very long name | Cut with “…”, but its number is never cut; the small window has the whole name | Cut at the end: “… 2” would be lost and two would look the same |
| Its avatar | The terminal glyph of the app in grey, with the AI mark | A letter like a person, or the star of a team: it would be taken for one of them |
| Old entries | Keep “AI agent” | “Outside AI”: the board does not know who it was |
| On the ticket itself | Its name stands at what it did: its comments, its line in the activity, its question. The list on the AI Team page names the ticket it is on | A chip on the card of the ticket: the board does not know who will go on with it |
| Work log | The same name as in the activity, in the same line: `outside.label.activity` | A state of its own: it would be the same picture |
| Its character (on `CastMeet`) | Not here, story B | - |
| A refusal (more than five open questions, a run that calls `ask_person`) | No screen: the AI reads it, a person never sees it | - |
| The small window of a name | Its whole name, “An AI from outside, over MCP” and “The board did not start it, so it has no run.” | The last call or the ticket: a comment does not carry them |
| No ticket yet | “It has only read so far, last call just now” | An empty line: it looks like a fault |
| It has asked | “Waits for your answer” and “Answer”, which goes to the card in Needs you | The card in the list: the same question twice on one page |

## What the page needs from the server beyond the ticket

The ticket does not name these. They add to it and change nothing it says; whoever builds the ticket builds them with it.

- In each row of the list: the title of the last ticket, and the last thing it did as one of the kinds of the activity (comment, picture, sub-task, …), so that the line can say “Wrote a comment, 1 min ago”.
- Whether it has an open question (the list can read this from the open questions too).

## Before and after

Exists today: every AI from outside is “AI agent”. `outside.html?before=1` shows two of them that cannot be told apart. New: the name, the small window, the list on the AI Team page.

<!-- made by check.mjs --write: do not edit below -->

## Part: outside.label

### States

| State | Enters by | Leaves by | Data | Keyboard |
|---|---|---|---|---|
| `comment` | an AI from outside writes a comment | a second connection with the same name writes → second; the pointer rests on the name, or Tab reaches it → tip | comment.author = agent, comment.client_label | Tab goes through the controls in reading order |
| `second` | a second connection with the same name was active in the same 30 minutes | another ticket opens, where only the first one wrote → comment | client_label = Claude Code 2 | Tab goes through the controls in reading order |
| `activity` | the activity of a ticket is open | the pointer rests on the name, or Tab reaches it → tip | activity.actor = agent, activity.client_label | Tab goes through the controls in reading order |
| `tip` | the pointer rests on the name for 0.4 s, or Tab reaches it | the pointer leaves, Tab goes on, or Esc → comment | the whole client_label; the rest is fixed words | the name has the focus; Esc closes |
| `unnamed` | a client without the two headers writes | it is started again with a name → comment | client_label = Outside AI | Tab goes through the controls in reading order |
| `long` | a client with a very long name writes | the pointer rests on the name, or Tab reaches it → tip_long | client_label, cut by the server at 100 characters | Tab goes through the controls in reading order |
| `tip_long` | the pointer rests on a name that was cut | the pointer leaves, Tab goes on, or Esc → long | the whole label | Tab goes through the controls in reading order |
| `vietnamese` | a client with a Vietnamese name writes | the pointer rests on the name, or Tab reaches it → tip | client_label | Tab goes through the controls in reading order |

### The seventeen kinds

| Kind | State, or why there is none |
|---|---|
| empty | `outside.label.unnamed` |
| loading | none: it comes with the comment or the activity line |
| normal | `outside.label.comment`, `outside.label.activity` |
| long text | `outside.label.long` |
| Vietnamese text | `outside.label.vietnamese` |
| many | `outside.label.second` |
| too many | none: one for each connection, counted up: “Claude Code 12” |
| pointer over | `outside.label.tip` |
| pressed | none: the name is no button |
| keyboard focus | `outside.label.tip` |
| disabled with its reason | none: it cannot be used, only read |
| at work | `outside.list.two` |
| done | none: a name has no end |
| failed | none: without a name it says “Outside AI” (unnamed) |
| not connected | `outside.list.offline` |
| changed by somebody else meanwhile | none: a label never changes once it was given |
| no right to change | none: nobody changes it |

### Values

| Element | Size | Padding | Gap | Radius | Colours | Type size, weight, line height | Layer | Cursor | Click area on touch | Tab | Screen reader says | Data field | Changes |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Window | width 100%; max-width --size-column | 0 | – | --radius-12 | text --ink; ground --surface; edge --edge solid --line | --text-13, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | none |
| Title of a ticket | – | 0 | – | – | text --ink | --text-18, --weight-700, --leading-tight | – | default | not clickable | not reached | its words | ticket.title | none |
| Window, inside | – | --space-16 --space-20 | --space-12 | – | text --ink | --text-13, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | 390 px: padding: --space-14 --space-12 |
| Avatar of a person | width --size-24; height --size-24 | 0 | – | --radius-round | text --person-ink; ground --person-bg | --text-10, --weight-700, --leading-text | – | default | not clickable | not reached | nothing | fixed words | none |
| Comment | – | 0 | --space-10 | – | text --ink | --text-13, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | none |
| Avatar of an AI, small | width --size-24; height --size-24 | 0 | – | --radius-6 | text --outside; ground --outside-bg | --text-13, --weight-400, --leading-text | – | default | not clickable | not reached | nothing | fixed words | none |
| Name of an AI | max-width 100% | 0 | – | – | text --ink | --text-13, --weight-600, --leading-text | – | default | at least 44 × 44 px, 44 px high | in reading order | its words | client_label | keyboard focus: outline: --edge-focus solid --focus. 820 px: type: --text-13, --weight-600, --size-touch. 390 px: type: --text-13, --weight-600, --size-touch |
| Badge AI | height --size-16 | 0 --space-6 | – | --radius-4 | text --badge-ink; ground --badge-bg | --text-10, --weight-700, --leading-text | – | default | not clickable | not reached | its words | fixed words | none |
| Comment, text | – | 0 | – | – | text --ink | --text-13, --weight-400, --leading-text | – | default | not clickable | not reached | its words | comment.text | none |
| Name, small window | width --size-pop | --space-14 | – | --radius-12 | text --body; ground --surface; edge --edge solid --line; shadow --shadow-pop | --text-12, --weight-400, --leading-text | --layer-menu | default | not clickable | not reached | its words (tooltip) | fixed words | none |

## Part: outside.list

### States

| State | Enters by | Leaves by | Data | Keyboard |
|---|---|---|---|---|
| `none` | the AI Team page opens and no AI from outside was seen in 24 hours | one makes its first call → one | GET …/outside-ais = [] | Tab goes through the controls in reading order |
| `loading` | the page opens on a slow connection | the list arrives → two; there are none → none; no answer → load_failed | no answer yet | Tab goes through the controls in reading order |
| `load_failed` | the list could not be read | click on Try again → loading | error | Try again has the focus |
| `one` | one AI from outside was seen | a second one makes its first call → two; 10 minutes without a call → quiet; it asks a question → asks | label, ticket_id, last_action, last_seen | Tab reaches the ticket; Enter opens it |
| `two` | two AIs from outside were seen | the pointer is over a row → hover; Tab reaches the ticket → focus; more make their first call → many; the connection is lost → offline; a ticket is deleted → ticket_gone | 2 rows, the newest call first | Tab goes through the controls in reading order |
| `many` | six AIs from outside were seen | 24 hours without a call of the others → two | 6 rows | Tab goes through the controls in reading order |
| `long` | the list holds a very long name and a long title | 24 hours without a call → two | label, ticket.title | Tab goes through the controls in reading order |
| `quiet` | 10 minutes without a call | it calls again → one | last_seen older than 10 minutes | Tab goes through the controls in reading order |
| `asks` | it asks a question (question.card.from_outside) | it is answered → one; click on Answer → from_outside | an open ai_question with asker.kind = outside and asker.label = this label | Tab goes through the controls in reading order |
| `no_ticket` | it has only read so far | it writes to a ticket → one | ticket_id = null, last_action = null, last_seen | Tab goes through the controls in reading order |
| `ticket_gone` | its ticket was deleted | it writes to another ticket → one | ticket_id of a deleted ticket | Tab goes through the controls in reading order |
| `hover` | the pointer is over a row | the pointer leaves → two; the button goes down on the ticket → pressed | none: only what the pointer or the keyboard does | Tab goes through the controls in reading order |
| `pressed` | the button is down on the ticket | the button comes up: the ticket opens over the page → two | none: only what the pointer or the keyboard does | Tab goes through the controls in reading order |
| `focus` | Tab reaches the ticket of a row | Tab goes on → two | none: only what the pointer or the keyboard does | Enter opens the ticket |
| `offline` | the connection is lost | the connection is back → two | the last answer, kept | Tab goes through the controls in reading order |

### The seventeen kinds

| Kind | State, or why there is none |
|---|---|
| empty | `outside.list.none` |
| loading | `outside.list.loading` |
| normal | `outside.list.one`, `outside.list.two` |
| long text | `outside.list.long` |
| Vietnamese text | `outside.label.vietnamese` |
| many | `outside.list.many` |
| too many | none: all are shown; the board forgets nobody, but only those seen in the last 24 hours are in the list |
| pointer over | `outside.list.hover` |
| pressed | `outside.list.pressed` |
| keyboard focus | `outside.list.focus` |
| disabled with its reason | `outside.list.no_ticket` |
| at work | `outside.list.one`, `outside.list.two` |
| done | `outside.list.quiet` |
| failed | `outside.list.load_failed` |
| not connected | `outside.list.offline` |
| changed by somebody else meanwhile | `outside.list.ticket_gone` |
| no right to change | none: it changes nothing; a person sees only tickets of projects they may read |

### Values

| Element | Size | Padding | Gap | Radius | Colours | Type size, weight, line height | Layer | Cursor | Click area on touch | Tab | Screen reader says | Data field | Changes |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Window | width 100%; max-width --size-panel | 0 | – | --radius-12 | text --ink; ground --surface; edge --edge solid --line | --text-13, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | none |
| Window, inside | – | --space-16 --space-20 | --space-12 | – | text --ink | --text-13, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | 390 px: padding: --space-14 --space-12 |
| Empty line | – | 0 | --space-8 | – | text --muted | --text-13, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | none |
| Link | – | 0 | --space-4 | – | text --accent; ground transparent; edge 0 solid --line | --text-12, --weight-600, --leading-text | – | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | fixed words | pointer over: colours: text --accent-hover; ground transparent; edge 0 solid --line. pressed: colours: text --accent-pressed; ground transparent; edge 0 solid --line. keyboard focus: outline: --edge-focus solid --focus. off: colours: text --muted; ground transparent; edge 0 solid --line, type: --text-12, --weight-400, --leading-text, cursor: default, underline: none. 820 px: size: min-height --size-touch. 390 px: size: min-height --size-touch |
| Loading bar | width 80%; height --size-11 | 0 | – | --radius-6 | text --ink; ground --line-soft | --text-13, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | none |
| Line, failed | – | --space-8 --space-10 | --space-8 | --radius-8 | text --bad-ink; ground --bad-bg; edge --edge solid --line; edge colour --bad-line | --text-12, --weight-400, --leading-text | – | default | not clickable | not reached | its words (alert) | fixed words | none |
| Link in a line, failed | – | 0 | --space-4 | – | text --bad-ink; ground transparent; edge 0 solid --line | --text-12, --weight-600, --leading-text | – | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | fixed words | keyboard focus: outline: --edge-focus solid --focus. off: type: --text-12, --weight-400, --leading-text, cursor: default, underline: none. 820 px: size: min-height --size-touch. 390 px: size: min-height --size-touch |
| Row of an AI | – | --space-10 --space-12 | --space-12 | --radius-6 | text --ink | --text-13, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | pointer over: colours: text --ink; ground --tint |
| Avatar of an AI | width --size-30; height --size-30 | 0 | – | --radius-8 | text --outside; ground --outside-bg | --text-13, --weight-400, --leading-text | – | default | not clickable | not reached | nothing | fixed words | none |
| Name of an AI | max-width 100% | 0 | – | – | text --ink | --text-13, --weight-600, --leading-text | – | default | at least 44 × 44 px, 44 px high | in reading order | its words | client_label | keyboard focus: outline: --edge-focus solid --focus. 820 px: type: --text-13, --weight-600, --size-touch. 390 px: type: --text-13, --weight-600, --size-touch |
| Ticket title | – | 0 | --space-4 | – | text --ink; ground transparent; edge 0 solid --line | --text-13, --weight-600, --leading-text | – | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | ticket_id | pointer over: underline: underline. pressed: colours: text --accent-pressed; ground transparent; edge 0 solid --line. keyboard focus: outline: --edge-focus solid --focus. off: colours: text --muted; ground transparent; edge 0 solid --line, type: --text-13, --weight-400, --leading-text, cursor: default. 820 px: size: min-height --size-touch. 390 px: size: min-height --size-touch |
| Row of an AI, last action | – | 0 | – | – | text --muted | --text-13, --weight-400, --leading-text | – | default | not clickable | not reached | its words | last_action, last_seen | none |
| Chip, at work | min-height --size-22 | --space-2 --space-8 | --space-4 | --radius-round | text --work-ink; ground --work-bg; edge --edge solid transparent | --text-11, --weight-700, --leading-tight | – | default | not clickable | not reached | its words | last_seen | none |
| Chip, nothing yet | min-height --size-22 | --space-2 --space-8 | --space-4 | --radius-round | text --grey-ink; ground --grey-bg; edge --edge solid transparent | --text-11, --weight-700, --leading-tight | – | default | not clickable | not reached | its words | last_seen | none |
| Chip, needs you | min-height --size-22 | --space-2 --space-8 | --space-4 | --radius-round | text --warn-ink; ground --warn-bg; edge --edge solid transparent | --text-11, --weight-700, --leading-tight | – | default | not clickable | not reached | its words | ai_question.state | none |
| Button, small | min-height --size-28 | --space-4 --space-10 | --space-6 | --radius-8 | text --ink; ground --surface; edge --edge solid --line | --text-12, --weight-600, --leading-tight | – | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | fixed words | pointer over: colours: text --ink; ground --tint; edge --edge solid --line. pressed: colours: text --ink; ground --tint-pressed; edge --edge solid --line. keyboard focus: outline: --edge-focus solid --focus. off: colours: text --off-ink; ground --off-bg; edge --edge solid --line; edge colour --line, cursor: default. 820 px: size: min-height --size-touch. 390 px: size: min-height --size-touch |
| Line, needs you | – | --space-8 --space-10 | --space-8 | --radius-8 | text --warn-ink; ground --warn-bg; edge --edge solid --line; edge colour --warn-line | --text-12, --weight-400, --leading-text | – | default | not clickable | not reached | its words (status) | fixed words | none |
