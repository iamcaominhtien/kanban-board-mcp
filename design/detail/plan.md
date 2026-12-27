# The plan and the Ready check (A7b)

Built by #496 (A7b). Boards: `AutoFlow`, `AutoTicket`; no board draws the plan page alone, so it has the two columns of `AutoGoal`.

How to read this page: open `plan.html` in a browser, no server or network needed; `plan.html?state=<id>` shows one state. `README.md` says how the pages, the lists and the names fit together, and what wins when two texts differ. The tables below are read from the page itself, so the page and its table cannot differ.

## Decided here

| What | Decided | The other choice, and why not |
|---|---|---|
| Look of the page | The team’s own colours and heading type (Bricolage Grotesque, added under `fonts/`), from the board; the body type is the app’s Plus Jakarta Sans, which the board uses too. Windows, settings and cards keep the app’s look | The whole page in the app’s colours: it would not be the approved board |
| Sizes of the board | Rounded to the steps of `tokens.css`, no half pixels | The board’s exact half pixels: a second scale |
| Characters on the board | The avatars the app has today | The drawn characters: they come with story B |
| “Accept anyway” and “Accept as it is” | “Accept anyway” everywhere | Two names for one action |
| Approve with a ticket that is not ready | Asks once, names the ticket, “Approve anyway” | Off until all are ready: then one sentence of a reader can hold a release |
| Approve before the reader has read | Asks once, “Approve anyway” | Off: a reader that fails would block the work |
| Both at once | One window that names both | Two windows one after the other |
| A question the BA answered | “Ready”, and the reader does not read a second time | Read again: it could ask for ever |
| A ticket written by hand | “Add a ticket” under the list; it is checked like the others | Only from the board: then the plan page cannot add one |
| “Accept anyway” on the list | Under a ticket that is not ready, next to what is missing. It accepts that one ticket and starts nothing | Only in the window of “Approve”: the person looks for it on the ticket. Approving from the row: one ticket’s button would start the whole team |

## Rules

- The board’s own check and the reader’s question are both shown; the check is the board’s, the question the reader’s.
- The sentences of the board’s check are those of `plan.ticket.reasons`.
- “Plan it again” keeps the tickets there are and makes nothing twice. “Stop” while it runs goes back to the plan as it is.
- “Stop” during the first planning goes back to the goal. Tickets already written stay in the plan, and the next run makes none of them twice.
- More than 12 tickets: a line says that this may be two releases.
- A list that somebody else changed says who, and when.

## What the page needs from the server beyond the ticket

- For each ticket of the plan: ready or not, what is missing as sentences, the reader’s question.

## Before and after

No screen of today changes: the plan page is new.

<!-- made by check.mjs --write: do not edit below -->

## Part: plan.list

### States

| State | Enters by | Leaves by | Data | Keyboard |
|---|---|---|---|---|
| `planning` | the page opens while this is so; or 10 s pass and the run goes on (from goal.page.planning) | the tickets are made → checking; the run fails → failed; the run ends without a ticket → none; click on “Stop” → clear | release tickets by position, ready results (missing[], reader[]), ai_run.state | Tab: each ticket from the top, then the buttons |
| `failed` | the page opens while this is so; or the run fails (from planning) | click on “Plan it again” → planning_again | release tickets by position, ready results (missing[], reader[]), ai_run.state | Tab: each ticket from the top, then the buttons |
| `none` | the run ends without a ticket (from planning) | click on “Plan it again” → planning; click on “Add a ticket” → add_first | release tickets by position, ready results (missing[], reader[]), ai_run.state | Tab: each ticket from the top, then the buttons |
| `add_first` | click on “Add a ticket” (from none) | Enter or click on “Add the ticket” → added_first; Esc or click on “Cancel” → none | release tickets by position, ready results (missing[], reader[]), ai_run.state | the focus goes into the field; Enter adds the ticket, Esc leaves the plan empty |
| `added_first` | Enter or click on “Add the ticket” (from add_first) | the reader answers: it is ready → one | release tickets by position, ready results (missing[], reader[]), ai_run.state | Tab: each ticket from the top, then the buttons |
| `checking` | the tickets are made (from planning) | the reader answers: one is not ready → some_not_ready; the reader answers: all are ready → all_ready; the reader run fails or the usage limit is reached → not_read | release tickets by position, ready results (missing[], reader[]), ai_run.state | Tab: each ticket from the top, then the buttons |
| `all_ready` | the page opens while this is so; or the reader answers: all are ready (from checking) | click on “Approve” → approving; click on “Add a ticket” → add; click on “Plan it again” → planning_again | release tickets by position, ready results (missing[], reader[]), ai_run.state | Tab: each ticket from the top, then the buttons |
| `some_not_ready` | the page opens while this is so; or the reader answers: one is not ready (from checking) | click on “Approve” → confirm_not_ready; click on “Accept anyway” → accepted; the ticket is fixed → all_ready | release tickets by position, ready results (missing[], reader[]), ai_run.state | Tab: each ticket from the top, then the buttons |
| `not_read` | the page opens while this is so; or the reader run fails or the usage limit is reached (from checking) | click on “Approve” → confirm_not_read; click on “Read again” → checking | release tickets by position, ready results (missing[], reader[]), ai_run.state | Tab: each ticket from the top, then the buttons |
| `confirm_not_ready` | click on “Approve” (from some_not_ready) | click on “Approve anyway” → approving; Esc or click on “Cancel” → some_not_ready | release tickets by position, ready results (missing[], reader[]), ai_run.state | the focus goes to “Cancel”; Tab stays in the window; Esc closes it |
| `confirm_not_read` | click on “Approve” (from not_read) | click on “Approve anyway” → approving; Esc or click on “Cancel” → not_read | release tickets by position, ready results (missing[], reader[]), ai_run.state | the focus goes to “Cancel”; Tab stays in the window; Esc closes it |
| `approving` | click on “Approve” (from all_ready) | the board approves it → running; approving fails → approve_failed; the project has no commands → no_checks; a folder per ticket is off → no_folder; the project is no git repository → no_repository; the branch exists already → branch_exists; another owner approved it first → approved_by_other | release tickets by position, ready results (missing[], reader[]), ai_run.state | the focus stays on “Approve” |
| `approve_failed` | approving fails (from approving) | click on “Try again” → approving | release tickets by position, ready results (missing[], reader[]), ai_run.state | the focus goes to “Try again” |
| `approved_by_other` | another owner approved it first (from approving) | 10 s pass → running | release tickets by position, ready results (missing[], reader[]), ai_run.state | Tab: each ticket from the top, then the buttons |
| `accepted` | the page opens while this is so; or click on “Accept anyway” (from some_not_ready) | click on “Approve” → approving | release tickets by position, ready results (missing[], reader[]), ai_run.state | Tab: each ticket from the top, then the buttons |
| `not_read_not_ready` | the page opens while this is so; or Esc or click on “Cancel” (from confirm_both) | click on “Approve” → confirm_both; click on “Read again” → checking | release tickets by position, ready results (missing[], reader[]), ai_run.state | Tab: each ticket from the top, then the buttons |
| `confirm_both` | click on “Approve” (from not_read_not_ready) | click on “Approve anyway” → approving; Esc or click on “Cancel” → not_read_not_ready | release tickets by position, ready results (missing[], reader[]), ai_run.state | the focus goes to “Cancel”; Tab stays in the window; Esc closes it |
| `planning_again` | the page opens while this is so; or click on “Plan it again” (from failed) | the tickets are ready to be checked → checking; the run fails → failed; click on “Stop” → all_ready | release tickets by position, ready results (missing[], reader[]), ai_run.state | Tab: each ticket from the top, then the buttons |
| `add` | click on “Add a ticket” (from all_ready) | Enter or click on “Add the ticket” → added; Esc or click on “Cancel” → all_ready | release tickets by position, ready results (missing[], reader[]), ai_run.state | the focus goes into the field; Enter adds the ticket, Esc leaves the plan as it was |
| `added` | Enter or click on “Add the ticket” (from add) | the reader answers: all are ready → all_ready; the reader answers: one is not ready → some_not_ready | release tickets by position, ready results (missing[], reader[]), ai_run.state | Tab: each ticket from the top, then the buttons |
| `recheck_not_ready` | the page opens while this is so; or the reader answers: one is not ready (from rechecking) | the ticket is changed → rechecking; click on “Approve” → confirm_not_ready | release tickets by position, ready results (missing[], reader[]), ai_run.state | Tab: each ticket from the top, then the buttons |
| `one` | the page opens while this is so; or the reader answers: it is ready (from added_first) | click on “Approve” → approving | release tickets by position, ready results (missing[], reader[]), ai_run.state | Tab: each ticket from the top, then the buttons |
| `eleven` | the page opens while this is so | click on “Approve” → approving | release tickets by position, ready results (missing[], reader[]), ai_run.state | Tab: each ticket from the top, then the buttons |
| `too_many` | the page opens while this is so | click on “Approve” → approving | release tickets by position, ready results (missing[], reader[]), ai_run.state | Tab: each ticket from the top, then the buttons |
| `rechecking` | the page opens while this is so; or click on “See the plan” (from goal.page.goal_changed) | the reader answers: all are ready → all_ready; the reader answers: one is not ready → recheck_not_ready | release tickets by position, ready results (missing[], reader[]), ai_run.state | Tab: each ticket from the top, then the buttons |
| `long` | the page opens while this is so | click on “Approve” → approving | release tickets by position, ready results (missing[], reader[]), ai_run.state | Tab: each ticket from the top, then the buttons |
| `vietnamese` | the page opens while this is so | click on “Approve” → approving | release tickets by position, ready results (missing[], reader[]), ai_run.state | Tab: each ticket from the top, then the buttons |
| `loading` | the page opens while this is so; or click on “Try again” (from load_failed) | the plan arrives → all_ready; the request fails → load_failed | release tickets by position, ready results (missing[], reader[]), ai_run.state | nothing to reach |
| `load_failed` | the request fails (from loading) | click on “Try again” → loading | release tickets by position, ready results (missing[], reader[]), ai_run.state | the focus goes to “Try again” |
| `offline` | the page opens while this is so | the connection is back → all_ready | release tickets by position, ready results (missing[], reader[]), ai_run.state | Tab: each ticket from the top, then the buttons |
| `changed` | the page opens while this is so | 10 s pass → all_ready | release tickets by position, ready results (missing[], reader[]), ai_run.state | Tab: each ticket from the top, then the buttons |
| `no_right` | the page opens while this is so | the right is given → all_ready | release tickets by position, ready results (missing[], reader[]), ai_run.state | Tab: the titles only |

### The seventeen kinds

| Kind | State, or why there is none |
|---|---|
| empty | `plan.list.none` |
| loading | `plan.list.loading` |
| normal | `plan.list.all_ready` |
| long text | `plan.list.long` |
| Vietnamese text | `plan.list.vietnamese` |
| many | `plan.list.eleven` |
| too many | `plan.list.too_many` |
| pointer over | none: a ticket row is drawn in plan.ticket.hover |
| pressed | none: a ticket row is drawn in plan.ticket.pressed |
| keyboard focus | none: a ticket row is drawn in plan.ticket.focus |
| disabled with its reason | `plan.list.no_right`, `plan.list.offline` |
| at work | `plan.list.planning`, `plan.list.planning_again`, `plan.list.checking`, `plan.list.approving` |
| done | `plan.list.all_ready`, `plan.list.accepted` |
| failed | `plan.list.failed`, `plan.list.approve_failed`, `plan.list.load_failed` |
| not connected | `plan.list.offline` |
| changed by somebody else meanwhile | `plan.list.changed` |
| no right to change | `plan.list.no_right` |

### Values

| Element | Size | Padding | Gap | Radius | Colours | Type size, weight, line height | Layer | Cursor | Click area on touch | Tab | Screen reader says | Data field | Changes |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Page of the team | width 100%; max-width --size-board | 0 | – | --radius-34 | text --ink; ground --page; edge --edge solid --line | --text-15, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | 820 px: radius: --radius-22. 390 px: radius: --radius-22 |
| Page, left column | – | --space-34 --space-40 | --space-24 | – | text --ink | --text-15, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | 820 px: padding: --space-24 --space-28. 390 px: padding: --space-20 --space-14, gap: --space-16 |
| Link | – | 0 | --space-4 | – | text --accent; ground transparent; edge 0 solid --line | --text-12, --weight-600, --leading-text | – | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | fixed words | pointer over: colours: text --accent-hover; ground transparent; edge 0 solid --line. pressed: colours: text --accent-pressed; ground transparent; edge 0 solid --line. keyboard focus: outline: --edge-focus solid --focus. off: colours: text --muted; ground transparent; edge 0 solid --line, type: --text-12, --weight-400, --leading-text, cursor: default, underline: none. 820 px: size: min-height --size-touch. 390 px: size: min-height --size-touch |
| Page of a release, open | min-height --size-34 | 0 | – | – | text --ink | --text-15, --weight-700, --leading-text | – | default | not clickable | not reached | its words | fixed words | 820 px: size: min-height --size-touch. 390 px: size: min-height --size-touch |
| Chip, at work | min-height --size-24 | --space-2 --space-8 | --space-4 | --radius-round | text --work-ink; ground --work-bg; edge --edge solid transparent | --text-12, --weight-700, --leading-tight | – | default | not clickable | not reached | its words | ready.ready, ai_run.state | none |
| Loading bar | width 80%; height --size-11 | 0 | – | --radius-6 | text --ink; ground --line-soft | --text-15, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | none |
| Page, right column | – | --space-32 --space-34 | --space-20 | – | text --ink; ground --surface-quiet | --text-15, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | 820 px: padding: --space-24 --space-28. 390 px: padding: --space-20 --space-14, gap: --space-16 |
| Label of a part of the page | – | 0 | – | – | text --muted | --text-15, --weight-700, --leading-tight | – | default | not clickable | not reached | its words | fixed words | none |
| Goal, sentence in the plan | – | 0 | – | – | text --ink | --text-19, --weight-400, --leading-text | – | default | not clickable | not reached | its words | release.goal | none |
| Button | min-height --size-34 | --space-6 --space-14 | --space-6 | --radius-8 | text --ink; ground --surface; edge --edge solid --line | --text-13, --weight-600, --leading-tight | – | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | fixed words | pointer over: colours: text --ink; ground --tint; edge --edge solid --line. pressed: colours: text --ink; ground --tint-pressed; edge --edge solid --line. keyboard focus: outline: --edge-focus solid --focus. off: colours: text --off-ink; ground --off-bg; edge --edge solid --line; edge colour --line, cursor: default. 820 px: size: min-height --size-touch. 390 px: size: min-height --size-touch |
| Chip, failed | min-height --size-24 | --space-2 --space-8 | --space-4 | --radius-round | text --bad-ink; ground --bad-bg; edge --edge solid transparent | --text-12, --weight-700, --leading-tight | – | default | not clickable | not reached | its words | ready.ready | none |
| Line, failed | – | --space-8 --space-10 | --space-8 | --radius-8 | text --bad-ink; ground --bad-bg; edge --edge solid --line; edge colour --bad-line | --text-12, --weight-400, --leading-text | – | default | not clickable | not reached | its words (alert) | fixed words | none |
| List of the plan | – | 0 | – | – | text --ink | --text-15, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | none |
| Ticket of the plan | – | --space-10 --space-6 | --space-6 --space-12 | – | text --ink | --text-15, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | none |
| Number of a ticket | width --size-24; height --size-24 | 0 | – | --radius-round | text --work-ink; ground --work-bg | --text-12, --weight-800, --leading-text | – | default | not clickable | not reached | its words | release_ticket.position | none |
| Ticket, key | – | 0 | – | – | text --muted | --text-11, --weight-400, --leading-text | – | default | not clickable | not reached | its words | ticket.id | none |
| Ticket title | – | 0 | --space-4 | – | text --ink; ground transparent; edge 0 solid --line | --text-13, --weight-600, --leading-text | – | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | ticket.title | pointer over: underline: underline. pressed: colours: text --accent-pressed; ground transparent; edge 0 solid --line. keyboard focus: outline: --edge-focus solid --focus. off: colours: text --muted; ground transparent; edge 0 solid --line, type: --text-13, --weight-400, --leading-text, cursor: default. 820 px: size: min-height --size-touch. 390 px: size: min-height --size-touch |
| Chip, nothing yet | min-height --size-24 | --space-2 --space-8 | --space-4 | --radius-round | text --grey-ink; ground --grey-bg; edge --edge solid transparent | --text-12, --weight-700, --leading-tight | – | default | not clickable | not reached | its words | ready.ready, ready.reader, ai_run.state | none |
| Button, big | min-height --size-56 | --space-10 --space-24 | --space-6 | --radius-16 | text --on-accent; ground --accent; edge --edge solid --line; edge colour --accent | --text-19, --weight-800, --leading-tight | – | pointer | at least 44 × 44 px, 56 px high | in reading order | its words | fixed words | pointer over: colours: text --on-accent; ground --accent-hover; edge --edge solid --line; edge colour --accent-hover. pressed: colours: text --on-accent; ground --accent-pressed; edge --edge solid --line; edge colour --accent-pressed. keyboard focus: outline: --edge-focus solid --focus. off: colours: text --off-ink; ground --off-bg; edge --edge solid --line; edge colour --line, cursor: default |
| Line, needs you | – | --space-8 --space-10 | --space-8 | --radius-8 | text --warn-ink; ground --warn-bg; edge --edge solid --line; edge colour --warn-line | --text-12, --weight-400, --leading-text | – | default | not clickable | not reached | its words (status) | fixed words | none |
| Field | width 100%; min-height --size-34 | --space-6 --space-10 | – | --radius-8 | text --ink; ground --surface; edge --edge solid --line-strong | --text-14, --weight-400, --leading-text | – | default | at least 44 × 44 px, 44 px high | in reading order | the words of its label | ticket.title | keyboard focus: outline: --edge-focus solid --focus. 820 px: size: width 100%; min-height --size-touch. 390 px: size: width 100%; min-height --size-touch |
| Button, main, small | min-height --size-28 | --space-4 --space-10 | --space-6 | --radius-8 | text --on-accent; ground --accent; edge --edge solid --line; edge colour --accent | --text-12, --weight-600, --leading-tight | – | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | fixed words | pointer over: colours: text --on-accent; ground --accent-hover; edge --edge solid --line; edge colour --accent-hover. pressed: colours: text --on-accent; ground --accent-pressed; edge --edge solid --line; edge colour --accent-pressed. keyboard focus: outline: --edge-focus solid --focus. off: colours: text --off-ink; ground --off-bg; edge --edge solid --line; edge colour --line, cursor: default. 820 px: size: min-height --size-touch. 390 px: size: min-height --size-touch |
| Button, small | min-height --size-28 | --space-4 --space-10 | --space-6 | --radius-8 | text --ink; ground --surface; edge --edge solid --line | --text-12, --weight-600, --leading-tight | – | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | fixed words | pointer over: colours: text --ink; ground --tint; edge --edge solid --line. pressed: colours: text --ink; ground --tint-pressed; edge --edge solid --line. keyboard focus: outline: --edge-focus solid --focus. off: colours: text --off-ink; ground --off-bg; edge --edge solid --line; edge colour --line, cursor: default. 820 px: size: min-height --size-touch. 390 px: size: min-height --size-touch |
| Line under Approve | – | 0 | – | – | text --muted | --text-15, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | none |
| Chip, done | min-height --size-24 | --space-2 --space-8 | --space-4 | --radius-round | text --ok-ink; ground --ok-bg; edge --edge solid transparent | --text-12, --weight-700, --leading-tight | – | default | not clickable | not reached | its words | ready.ready | none |
| Chip, needs you | min-height --size-24 | --space-2 --space-8 | --space-4 | --radius-round | text --need-ink; ground --need-bg; edge --edge solid transparent; edge colour --need-bg | --text-12, --weight-700, --leading-tight | – | default | not clickable | not reached | its words | ready.ready, release_ticket.reason | none |
| Missing list | – | 0 0 0 --space-16 | – | – | text --body | --text-13, --weight-400, --leading-text | – | default | not clickable | not reached | its words | ready.missing[] | none |
| The reader’s question | – | 0 | – | – | text --muted | --text-13, --weight-400, --leading-text | – | default | not clickable | not reached | its words | ready.reader[] | none |
| Link in a line, needs you | – | 0 | --space-4 | – | text --warn-ink; ground transparent; edge 0 solid --line | --text-12, --weight-600, --leading-text | – | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | fixed words | keyboard focus: outline: --edge-focus solid --focus. off: colours: text --muted; ground transparent; edge 0 solid --line, type: --text-12, --weight-400, --leading-text, cursor: default, underline: none. 820 px: size: min-height --size-touch. 390 px: size: min-height --size-touch |
| Dialog | width --size-dialog; max-width 100% | --space-20 | --space-14 | --radius-12 | text --ink; ground --surface; edge --edge solid --line; shadow --shadow-pop | --text-13, --weight-400, --leading-text | – | default | not clickable | not reached | “Approve with 1 ticket not ready?” (dialog) | fixed words | none |
| Button, main | min-height --size-34 | --space-6 --space-14 | --space-6 | --radius-8 | text --on-accent; ground --accent; edge --edge solid --line; edge colour --accent | --text-13, --weight-600, --leading-tight | – | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | fixed words | pointer over: colours: text --on-accent; ground --accent-hover; edge --edge solid --line; edge colour --accent-hover. pressed: colours: text --on-accent; ground --accent-pressed; edge --edge solid --line; edge colour --accent-pressed. keyboard focus: outline: --edge-focus solid --focus. off: colours: text --off-ink; ground --off-bg; edge --edge solid --line; edge colour --line, cursor: default. 820 px: size: min-height --size-touch. 390 px: size: min-height --size-touch |
| Link in a line, failed | – | 0 | --space-4 | – | text --bad-ink; ground transparent; edge 0 solid --line | --text-12, --weight-600, --leading-text | – | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | fixed words | keyboard focus: outline: --edge-focus solid --focus. off: colours: text --muted; ground transparent; edge 0 solid --line, type: --text-12, --weight-400, --leading-text, cursor: default, underline: none. 820 px: size: min-height --size-touch. 390 px: size: min-height --size-touch |
| Line, plain | – | --space-8 --space-10 | --space-8 | --radius-8 | text --body; ground --surface-quiet; edge --edge solid --line | --text-12, --weight-400, --leading-text | – | default | not clickable | not reached | its words (status) | fixed words | none |

## Part: plan.ticket

### States

| State | Enters by | Leaves by | Data | Keyboard |
|---|---|---|---|---|
| `not_ready` | the page opens while this is so; or the pointer leaves (from hover) | the BA answers in the ticket → fixing; click on “Accept anyway” → accepted; the pointer is over the ticket → hover; Tab to the title → focus; the pointer presses the title → pressed | ticket.id, ticket.title, ready.missing[], ready.reader[], release_ticket.reason | Tab: the title, then the buttons under it |
| `hover` | the pointer is over the ticket (from not_ready) | the pointer leaves → not_ready | ticket.id, ticket.title, ready.missing[], ready.reader[], release_ticket.reason | Tab: the title, then the buttons under it |
| `pressed` | the pointer presses the title (from not_ready) | the pointer is let go → waiting | ticket.id, ticket.title, ready.missing[], ready.reader[], release_ticket.reason | Tab: the title, then the buttons under it |
| `focus` | Tab to the title (from not_ready) | Tab goes on → not_ready; Enter on the title → waiting | ticket.id, ticket.title, ready.missing[], ready.reader[], release_ticket.reason | the focus is on the title |
| `fixing` | the BA answers in the ticket (from not_ready) | the BA has written → checking; the BA cannot know the answer → asks_you | ticket.id, ticket.title, ready.missing[], ready.reader[], release_ticket.reason | Tab: the title, then the buttons under it |
| `checking` | the BA has written (from fixing) | nothing is missing and the reader could build it → ready; something is still missing → not_ready; the BA answered the reader’s question → answered | ticket.id, ticket.title, ready.missing[], ready.reader[], release_ticket.reason | Tab: the title, then the buttons under it |
| `answered` | the BA answered the reader’s question (from checking) | the ticket is changed → checking | ticket.id, ticket.title, ready.missing[], ready.reader[], release_ticket.reason | Tab: the title, then the buttons under it |
| `ready` | nothing is missing and the reader could build it (from checking) | the ticket is changed → checking | ticket.id, ticket.title, ready.missing[], ready.reader[], release_ticket.reason | Tab: the title, then the buttons under it |
| `asks_you` | the BA cannot know the answer (from fixing) | the question is answered → checking; click on “Answer” → open | ticket.id, ticket.title, ready.missing[], ready.reader[], release_ticket.reason | Tab: the title, then the buttons under it |
| `accepted` | click on “Accept anyway” (from not_ready) | the ticket is changed → checking | ticket.id, ticket.title, ready.missing[], ready.reader[], release_ticket.reason | Tab: the title, then the buttons under it |
| `reasons` | the page opens while this is so | the ticket is changed → checking | ticket.id, ticket.title, ready.missing[], ready.reader[], release_ticket.reason | Tab: the title, then the buttons under it |
| `not_ready_yours` | the page opens while this is so | click on “Open the ticket” → waiting | ticket.id, ticket.title, ready.missing[], ready.reader[], release_ticket.reason | Tab: the title, then the buttons under it |
| `not_read` | the page opens while this is so | click on “Read again” → checking | ticket.id, ticket.title, ready.missing[], ready.reader[], release_ticket.reason | Tab: the title, then the buttons under it |

### The seventeen kinds

| Kind | State, or why there is none |
|---|---|
| empty | none: a ticket of the plan always has a title |
| loading | none: it comes with the list: plan.list.loading |
| normal | `plan.ticket.not_ready` |
| long text | none: a long title wraps: plan.list.long |
| Vietnamese text | none: see plan.list.vietnamese |
| many | none: it is one ticket |
| too many | none: it is one ticket |
| pointer over | `plan.ticket.hover` |
| pressed | `plan.ticket.pressed` |
| keyboard focus | `plan.ticket.focus` |
| disabled with its reason | none: its buttons are off only with the list: plan.list.no_right |
| at work | `plan.ticket.fixing`, `plan.ticket.checking` |
| done | `plan.ticket.ready`, `plan.ticket.answered`, `plan.ticket.accepted` |
| failed | `plan.ticket.not_read` |
| not connected | none: the list says it: plan.list.offline |
| changed by somebody else meanwhile | none: the list says it: plan.list.changed |
| no right to change | none: the list says it: plan.list.no_right |

### Values

| Element | Size | Padding | Gap | Radius | Colours | Type size, weight, line height | Layer | Cursor | Click area on touch | Tab | Screen reader says | Data field | Changes |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Page of the team | width 100%; max-width --size-column | 0 | – | --radius-34 | text --ink; ground --page; edge --edge solid --line | --text-15, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | 820 px: radius: --radius-22. 390 px: radius: --radius-22 |
| Page, left column | – | --space-34 --space-40 | --space-24 | – | text --ink | --text-15, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | 820 px: padding: --space-24 --space-28. 390 px: padding: --space-20 --space-14, gap: --space-16 |
| List of the plan | – | 0 | – | – | text --ink | --text-15, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | none |
| Ticket of the plan | – | --space-10 --space-6 | --space-6 --space-12 | – | text --ink | --text-15, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | none |
| Number of a ticket | width --size-24; height --size-24 | 0 | – | --radius-round | text --work-ink; ground --work-bg | --text-12, --weight-800, --leading-text | – | default | not clickable | not reached | its words | release_ticket.position | none |
| Ticket, key | – | 0 | – | – | text --muted | --text-11, --weight-400, --leading-text | – | default | not clickable | not reached | its words | ticket.id | none |
| Ticket title | – | 0 | --space-4 | – | text --ink; ground transparent; edge 0 solid --line | --text-13, --weight-600, --leading-text | – | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | ticket.title | pointer over: underline: underline. pressed: colours: text --accent-pressed; ground transparent; edge 0 solid --line. keyboard focus: outline: --edge-focus solid --focus. off: colours: text --muted; ground transparent; edge 0 solid --line, type: --text-13, --weight-400, --leading-text, cursor: default. 820 px: size: min-height --size-touch. 390 px: size: min-height --size-touch |
| Chip, needs you | min-height --size-24 | --space-2 --space-8 | --space-4 | --radius-round | text --warn-ink; ground --warn-bg; edge --edge solid transparent | --text-12, --weight-700, --leading-tight | – | default | not clickable | not reached | its words | ready.ready, ai_question.state, release_ticket.reason | none |
| Missing list | – | 0 0 0 --space-16 | – | – | text --body | --text-13, --weight-400, --leading-text | – | default | not clickable | not reached | its words | ready.missing[] | none |
| The reader’s question | – | 0 | – | – | text --muted | --text-13, --weight-400, --leading-text | – | default | not clickable | not reached | its words | ready.reader[] | none |
| Button, small | min-height --size-28 | --space-4 --space-10 | --space-6 | --radius-8 | text --ink; ground --surface; edge --edge solid --line | --text-12, --weight-600, --leading-tight | – | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | fixed words | pointer over: colours: text --ink; ground --tint; edge --edge solid --line. pressed: colours: text --ink; ground --tint-pressed; edge --edge solid --line. keyboard focus: outline: --edge-focus solid --focus. off: colours: text --off-ink; ground --off-bg; edge --edge solid --line; edge colour --line, cursor: default. 820 px: size: min-height --size-touch. 390 px: size: min-height --size-touch |
| Chip, at work | min-height --size-24 | --space-2 --space-8 | --space-4 | --radius-round | text --work-ink; ground --work-bg; edge --edge solid transparent | --text-12, --weight-700, --leading-tight | – | default | not clickable | not reached | its words | ai_run.state | none |
| Chip, done | min-height --size-24 | --space-2 --space-8 | --space-4 | --radius-round | text --ok-ink; ground --ok-bg; edge --edge solid transparent | --text-12, --weight-700, --leading-tight | – | default | not clickable | not reached | its words | ready.ready | none |
| Chip, nothing yet | min-height --size-24 | --space-2 --space-8 | --space-4 | --radius-round | text --grey-ink; ground --grey-bg; edge --edge solid transparent | --text-12, --weight-700, --leading-tight | – | default | not clickable | not reached | its words | ready.reader | none |
| Link | – | 0 | --space-4 | – | text --accent; ground transparent; edge 0 solid --line | --text-12, --weight-600, --leading-text | – | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | fixed words | pointer over: colours: text --accent-hover; ground transparent; edge 0 solid --line. pressed: colours: text --accent-pressed; ground transparent; edge 0 solid --line. keyboard focus: outline: --edge-focus solid --focus. off: colours: text --muted; ground transparent; edge 0 solid --line, type: --text-12, --weight-400, --leading-text, cursor: default, underline: none. 820 px: size: min-height --size-touch. 390 px: size: min-height --size-touch |
