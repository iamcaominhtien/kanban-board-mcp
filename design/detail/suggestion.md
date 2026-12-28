# One suggestion (C2)

Built by #536 (C2), with the kinds `answer` and `restart` of #537 (C3) and the page around it of #540 (C5). Board: `BoardAiSuggestion`.

How to read this page: open `suggestion.html` in a browser, no server or network needed; `suggestion.html?state=<id>` shows one state. `README.md` says how the pages, the lists and the names fit together, and what wins when two texts differ. The tables below are read from the page itself, so the page and its table cannot differ.

## Decided here

| What | Decided | The other choice, and why not |
|---|---|---|
| Where it opens | In the left column of the desk, in the place of the list; the others wait on the right | A window: the reason, the change and the ticket cards need the room |
| The question | Names the ticket and what happens: “Give KAN-162 a higher priority?” | “Suggestion: priority”: the reader has to work it out |
| Why | One sentence, and what it counted as small ticket cards that open the ticket | Only the sentence: it could not be checked |
| What changes | One line: the field, the old value, an arrow, the new value, and “Nothing else” | Two versions of the ticket side by side |
| The button | “Yes, make it high”, “Yes, move it”, … in the open suggestion; “Yes” in the list | “Yes” in both: here is the room to say what the Yes does |
| What a Yes and a No do | Stand under the buttons in one sentence each | A tooltip |
| Where it comes from | “The board counted this one itself … without AI” (`priority` and `comment` from a rule) or “AI found it in the round … The board checked …” (all others) | Left out: it is why one kind can be done by itself and the other never |
| After the Yes | The card turns green and says what is true now, with “Open the next one”, “Undo” and “Back to Today” | Back to the list at once: the answer to “did it work?” would be somewhere else |
| `criteria` | The new ones as a list to read; one Yes takes all of them. Afterwards they are normal criteria and can be changed on the ticket | A Yes for each: the ticket has all or none of them |
| `duplicate` | Shows both tickets side by side. Yes sets the second to Won’t do and links it to the first, and Undo takes back both | A merge: it is never done |
| A blocked team | “Answer on the ticket” opens the question on the ticket, “No” takes the row away | A Yes: nothing would happen by it |
| KAN-162 in the example | Not in a release: a ticket of an approved or running release is never changed (#536) | |

## Rules

- The kinds, and what each can do, are those of #536; `restart` and `answer` come from #537.
- Always with a small window that asks once more: `start`, `assign` to a team, `restart`, and the Undo of a run.
- “Always do this” is there for the kinds that may be set to “Does it”: `tag`, `link`, `comment`, and `priority` when a rule made it. The others have the lock and “Always asks you”.
- 409, somebody was faster: the card says who and when, and has no button but the way back.
- `gone`: the card says what changed on the ticket. The suggestion is not offered again while that is so.
- The board refuses a Yes: its own words stand under the buttons, and both can be pressed again.
- Undo after somebody changed the same field: “Changed by Ha My since. Nothing was changed.”

## What the page needs from the server beyond the ticket

- `change` for each kind: `{field, old, new}` for `priority`, `due_date`, `status`, `assign`; `{tag}`; `{link: {ticket_id, type}}`; `{comment}`; `{criteria: [text]}`; `{duplicate_of}`. `field` is the stored name; the page writes the word.
- `evidence`: a list of `{ticket_id, title, line}`: the tickets the reason counts, at most 4. Without it the page has no small cards and shows the sentence only.
- `by`: `rule` or `ai`, and the time of the round.
- Kind `answer`, asks at most, from #537: `{checkin_id}`. It has no Yes: `…/no` closes it, and it is `gone` when the ticket has a newer answer or the run ends.

## Before and after

`suggestion.html?state=suggestion.open.priority&before=1`: in 5.12 a finding says what is wrong, and the change is made by hand on the ticket.

<!-- made by check.mjs --write: do not edit below -->

## Part: suggestion.open

### States

| State | Enters by | Leaves by | Data | Keyboard |
|---|---|---|---|---|
| `priority` | the page opens while this is so; or click on “Why?” (from desk.page.normal); or click on “Open” of KAN-162 (from due_date); or click on “Open” of KAN-162 (from criteria); or the pointer leaves (from hover); or Tab goes on (from focus); or the connection is back (from offline); or the right is given (from no_right); or 10 s pass (from changed); or the answer arrives (from loading) | click on the main button, or Enter → working; click on “Always do this” → always; click on “Open” of KAN-120 → due_date; click on “Open” of KAN-149 → criteria; the pointer is over the main button → hover; Tab to the main button → focus; somebody was faster → taken; the ticket no longer fits → gone; somebody changes the ticket → changed; the connection is lost → offline; click on “No” → refusing; click on “Close”, or Esc → normal | kind `priority` | the focus is on the main button; Tab goes on in reading order; Esc or “Close” goes back to the list |
| `due_date` | the page opens while this is so; or click on “Open” of KAN-120 (from priority); or click on “Open” of KAN-120 (from criteria); or click on “Open the next one”, or Enter (from done); or click on “Open the next one”, or Enter (from undone); or click on “Open the next one”, or Enter (from undo_failed); or click on “Open the next one”, or Enter (from changed_since); or click on “Open the next one”, or Enter (from refused); or click on “Open the next one”, or Enter (from always); or click on “Open the next one”, or Enter (from taken); or click on “Open the next one”, or Enter (from gone); or click on “Open the next one”, or Enter (from started) | click on the main button, or Enter → working; click on “Open” of KAN-162 → priority; click on “Open” of KAN-149 → criteria; click on “No” → refusing; click on “Close”, or Esc → normal | kind `due_date` | the focus is on the main button; Tab goes on in reading order; Esc or “Close” goes back to the list |
| `assign` | the page opens while this is so | click on the main button, or Enter → working; click on “No” → refusing; click on “Close”, or Esc → normal | kind `assign`, change.new is a person | the focus is on the main button; Tab goes on in reading order; Esc or “Close” goes back to the list |
| `assign_team` | the page opens while this is so | click on the main button, or Enter → start_asks; click on “No” → refusing; click on “Close”, or Esc → normal | kind `assign`, change.new is an AI team | the focus is on the main button; Tab goes on in reading order; Esc or “Close” goes back to the list |
| `status` | the page opens while this is so | click on the main button, or Enter → working; click on “No” → refusing; click on “Close”, or Esc → normal | kind `status`: To do, In progress or Backlog only | the focus is on the main button; Tab goes on in reading order; Esc or “Close” goes back to the list |
| `duplicate` | the page opens while this is so | click on the main button, or Enter → working; click on “No” → refusing; click on “Close”, or Esc → normal | kind `duplicate`: change.link and the status Won’t do | the focus is on the main button; Tab goes on in reading order; Esc or “Close” goes back to the list |
| `criteria` | the page opens while this is so; or click on “Read them” (from desk.page.normal); or click on “Open” of KAN-149 (from priority); or click on “Open” of KAN-149 (from due_date) | click on the main button, or Enter → working; click on “Open” of KAN-162 → priority; click on “Open” of KAN-120 → due_date; click on “No” → refusing; click on “Close”, or Esc → normal | kind `criteria`, change.new: the lines | the focus is on the main button; Tab goes on in reading order; Esc or “Close” goes back to the list |
| `start` | the page opens while this is so; or Esc or click on “Not now” (from start_asks) | click on the main button, or Enter → start_asks; click on “No” → refusing; click on “Close”, or Esc → normal | kind `start` | the focus is on the main button; Tab goes on in reading order; Esc or “Close” goes back to the list |
| `team_blocked` | the page opens while this is so | click on “Answer on the ticket”, or Enter → blocked; click on “No” → refusing; click on “Close”, or Esc → normal | kind `answer`, board_checkin.answer | the focus is on the main button; Tab goes on in reading order; Esc or “Close” goes back to the list |
| `restart` | the page opens while this is so | click on the main button, or Enter → working; click on “No” → refusing; click on “Close”, or Esc → normal | kind `restart`, board_checkin.state (`no_answer`) | the focus is on the main button; Tab goes on in reading order; Esc or “Close” goes back to the list |
| `tag` | the page opens while this is so | click on the main button, or Enter → working; click on “Always do this” → always; click on “No” → refusing; click on “Close”, or Esc → normal | kind `tag`, when it is on “Asks me” | the focus is on the main button; Tab goes on in reading order; Esc or “Close” goes back to the list |
| `link` | the page opens while this is so | click on the main button, or Enter → working; click on “Always do this” → always; click on “No” → refusing; click on “Close”, or Esc → normal | kind `link`, when it is on “Asks me” | the focus is on the main button; Tab goes on in reading order; Esc or “Close” goes back to the list |
| `comment` | the page opens while this is so | click on the main button, or Enter → working; click on “Always do this” → always; click on “No” → refusing; click on “Close”, or Esc → normal | kind `comment`, change.comment, when it is on “Asks me” | the focus is on the main button; Tab goes on in reading order; Esc or “Close” goes back to the list |
| `hover` | the pointer is over the main button (from priority) | the pointer leaves → priority; the pointer presses the main button → pressed | needs_yes.items[]: id, kind, ticket_id, reason, change; the tickets it names | the focus is on the main button; Tab goes on in reading order; Esc or “Close” goes back to the list |
| `pressed` | the pointer presses the main button (from hover) | the pointer is let go → working | needs_yes.items[]: id, kind, ticket_id, reason, change; the tickets it names | the focus is on the main button; Tab goes on in reading order; Esc or “Close” goes back to the list |
| `focus` | Tab to the main button (from priority) | Enter → working; Tab goes on → priority | needs_yes.items[]: id, kind, ticket_id, reason, change; the tickets it names | the main button has the focus; Enter says yes |
| `working` | click on the main button, or Enter (from priority); or click on the main button, or Enter (from due_date); or click on the main button, or Enter (from assign); or click on the main button, or Enter (from status); or click on the main button, or Enter (from duplicate); or click on the main button, or Enter (from criteria); or click on the main button, or Enter (from restart); or click on the main button, or Enter (from tag); or click on the main button, or Enter (from link); or click on the main button, or Enter (from comment); or the pointer is let go (from pressed); or Enter (from focus); or click on “Try again” (from failed); or click on the main button, or Enter (from last); or click on the main button, or Enter (from changed); or click on the main button, or Enter (from long); or click on the main button, or Enter (from vietnamese) | the board has changed the ticket → done; it was the last one → last_done; the request fails → failed; the board refuses the change (4xx with a reason) → refused_by_board; somebody was faster (409) → taken; the ticket no longer fits (state `gone`) → gone | POST …/actions/{id}/yes is on its way | the button keeps the focus |
| `done` | the board has changed the ticket (from working) | click on “Open the next one”, or Enter → due_date; click on “Undo” → undoing; click on “Back to Today” → done | state `done`, decided_by, decided_at | the focus goes to “Open the next one” |
| `undoing` | click on “Undo” (from done); or click on “Undo” (from undo_failed); or click on “Undo” (from always); or click on “Undo” (from last_done) | the old value is back → undone; the request fails → undo_failed; somebody changed the same field since → changed_since | needs_yes.items[]: id, kind, ticket_id, reason, change; the tickets it names | the button keeps the focus |
| `undone` | the old value is back (from undoing) | click on “Open the next one”, or Enter → due_date; click on “Back to Today” → undone_yes | state `undone` | the focus goes to “Open the next one” |
| `undo_failed` | the request fails (from undoing) | click on “Undo” → undoing; click on “Open the next one”, or Enter → due_date | needs_yes.items[]: id, kind, ticket_id, reason, change; the tickets it names | the focus goes to “Undo” |
| `changed_since` | the page opens while this is so; or somebody changed the same field since (from undoing) | click on “Open the next one”, or Enter → due_date; click on “Back to Today” → done | the member who changed the field | the focus goes to “Open the next one” |
| `refusing` | click on “No” (from priority); or click on “No” (from due_date); or click on “No” (from assign); or click on “No” (from assign_team); or click on “No” (from status); or click on “No” (from duplicate); or click on “No” (from criteria); or click on “No” (from start); or click on “No” (from team_blocked); or click on “No” (from restart); or click on “No” (from tag); or click on “No” (from link); or click on “No” (from comment); or click on “No” (from failed); or click on “No” (from refused_by_board); or click on “No” (from last); or click on “No” (from long); or click on “No” (from vietnamese) | the board has kept the answer → refused; the request fails → failed | POST …/actions/{id}/no is on its way | the button keeps the focus |
| `refused` | the board has kept the answer (from refusing) | click on “Open the next one”, or Enter → due_date; click on “Back to Today” → refused | state `refused` | the focus goes to “Open the next one” |
| `always` | click on “Always do this” (from priority); or click on “Always do this” (from tag); or click on “Always do this” (from link); or click on “Always do this” (from comment) | click on “Open the next one”, or Enter → due_date; click on “Undo” → undoing; click on “Change this in Settings” → priority_does | ops.board_ai.may.priority (`does`), state `done` | the focus goes to “Open the next one” |
| `failed` | the request fails (from working); or the request fails (from refusing) | click on “Try again” → working; click on “No” → refusing; click on “Close”, or Esc → normal | needs_yes.items[]: id, kind, ticket_id, reason, change; the tickets it names | the focus goes to “Try again” |
| `refused_by_board` | the board refuses the change (4xx with a reason) (from working) | click on “No” → refusing; click on “Close”, or Esc → normal | the `detail` of the refusal, in the words of the board | the focus is on the main button |
| `taken` | somebody was faster (from priority); or somebody was faster (409) (from working) | click on “Open the next one”, or Enter → due_date; click on “Back to Today” → done | 409, decided_by, decided_at | the focus goes to “Open the next one” |
| `gone` | the ticket no longer fits (from priority); or the ticket no longer fits (state `gone`) (from working) | click on “Open the next one”, or Enter → due_date; click on “Back to Today” → gone | state `gone` | the focus goes to “Open the next one” |
| `last` | the page opens while this is so | click on the main button, or Enter → working; click on “No” → refusing; click on “Close”, or Esc → normal | needs_yes.total (1) | the focus is on the main button; Tab goes on in reading order; Esc or “Close” goes back to the list |
| `last_done` | it was the last one (from working) | click on “Back to Today”, or Enter → all_done; click on “Undo” → undoing | needs_yes.total (0) | the focus goes to “Back to Today” |
| `start_asks` | click on the main button, or Enter (from assign_team); or click on the main button, or Enter (from start) | Enter or click on “Start the team” → started; Esc or click on “Not now” → start | needs_yes.items[]: id, kind, ticket_id, reason, change; the tickets it names | the focus goes to “Start the team”; Tab stays in the window, Esc closes it |
| `started` | Enter or click on “Start the team” (from start_asks) | click on “Open the next one”, or Enter → due_date; click on “Undo” → stop_asks | state `done`, the run | the focus goes to “Open the next one” |
| `offline` | the page opens while this is so; or the connection is lost (from priority) | the connection is back → priority; click on “Close”, or Esc → normal | needs_yes.items[]: id, kind, ticket_id, reason, change; the tickets it names | Tab goes through what can still be opened; what changes something cannot be pressed and says why |
| `no_right` | the page opens while this is so | the right is given → priority; click on “Close”, or Esc → normal | the rights of the member | Tab goes through what can be opened; what changes something cannot be pressed and says why |
| `changed` | somebody changes the ticket (from priority) | 10 s pass → priority; click on the main button, or Enter → working | the event `ticket`, change | the focus stays where it was |
| `loading` | the page opens while this is so; or click on “Try again” (from load_failed) | the answer arrives → priority; the request fails → load_failed | needs_yes.items[]: id, kind, ticket_id, reason, change; the tickets it names | nothing to reach |
| `load_failed` | the request fails (from loading) | click on “Try again” → loading | needs_yes.items[]: id, kind, ticket_id, reason, change; the tickets it names | the focus goes to “Try again” |
| `long` | the page opens while this is so | click on the main button, or Enter → working; click on “No” → refusing; click on “Close”, or Esc → normal | needs_yes.items[]: id, kind, ticket_id, reason, change; the tickets it names | the focus is on the main button; Tab goes on in reading order; Esc or “Close” goes back to the list |
| `vietnamese` | the page opens while this is so | click on the main button, or Enter → working; click on “No” → refusing; click on “Close”, or Esc → normal | needs_yes.items[]: id, kind, ticket_id, reason, change; the tickets it names | the focus is on the main button; Tab goes on in reading order; Esc or “Close” goes back to the list |

### The seventeen kinds

| Kind | State, or why there is none |
|---|---|
| empty | `suggestion.open.last_done` |
| loading | `suggestion.open.loading` |
| normal | `suggestion.open.priority`, `suggestion.open.due_date`, `suggestion.open.assign`, `suggestion.open.assign_team`, `suggestion.open.status`, `suggestion.open.duplicate`, `suggestion.open.criteria`, `suggestion.open.start`, `suggestion.open.team_blocked`, `suggestion.open.restart`, `suggestion.open.tag`, `suggestion.open.link`, `suggestion.open.comment`, `suggestion.open.last` |
| long text | `suggestion.open.long` |
| Vietnamese text | `suggestion.open.vietnamese` |
| many | none: one is open at a time; the others stand under “Also waiting” |
| too many | none: 20 are open at most, and “Also waiting” scrolls with the page |
| pointer over | `suggestion.open.hover` |
| pressed | `suggestion.open.pressed` |
| keyboard focus | `suggestion.open.focus`, `suggestion.open.start_asks` |
| disabled with its reason | `suggestion.open.offline`, `suggestion.open.no_right`, `suggestion.open.working` |
| at work | `suggestion.open.working`, `suggestion.open.refusing`, `suggestion.open.undoing` |
| done | `suggestion.open.done`, `suggestion.open.undone`, `suggestion.open.refused`, `suggestion.open.always`, `suggestion.open.started`, `suggestion.open.last_done` |
| failed | `suggestion.open.failed`, `suggestion.open.refused_by_board`, `suggestion.open.undo_failed`, `suggestion.open.load_failed` |
| not connected | `suggestion.open.offline` |
| changed by somebody else meanwhile | `suggestion.open.changed`, `suggestion.open.taken`, `suggestion.open.gone`, `suggestion.open.changed_since` |
| no right to change | `suggestion.open.no_right` |

### Values

| Element | Size | Padding | Gap | Radius | Colours | Type size, weight, line height | Layer | Cursor | Click area on touch | Tab | Screen reader says | Data field | Changes |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Page of Board AI | width 100%; max-width --width-1280 | 0 | – | --radius-34 | text --ink; ground --page; edge --edge solid --line | --text-15, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | 820 px: radius: --radius-22. 390 px: radius: --radius-22 |
| Head of the page | min-height --size-output | --space-28 --space-40 | --space-24 | – | text --head-ink; ground --head-bg | --text-15, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | 820 px: padding: --space-20 --space-28. 390 px: size: min-height 0, padding: --space-12 --space-14 --space-20, gap: --space-14 |
| Tab, open | min-height --size-34 | 0 | – | – | text --head-ink; edge colour --head-ink | --text-15, --weight-700, --leading-text | – | default | not clickable | not reached | its words | fixed words | 820 px: size: min-height --size-touch. 390 px: size: min-height --size-touch |
| Tab | min-height --size-34 | 0 | --space-4 | – | text --head-sub; ground transparent; edge 0 solid --line | --text-15, --weight-600, --leading-text | – | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | fixed words | pressed: colours: text --board-ink; ground --tint-pressed; edge 0 solid --line. keyboard focus: outline: --edge-focus solid --focus. off: colours: text --muted; ground transparent; edge 0 solid --line, type: --text-15, --weight-400, --leading-text, cursor: default. 820 px: size: min-height --size-touch. 390 px: size: min-height --size-touch |
| Head, title | – | 0 | – | – | text --head-ink | --text-42, --weight-800, --leading-tight | – | default | not clickable | not reached | its words | fixed words | 820 px: type: --text-27, --weight-800, --leading-tight. 390 px: type: --text-27, --weight-800, --leading-tight |
| Head, sentence | – | 0 | – | – | text --head-sub | --text-17, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | none |
| Character | width --size-figure-head; height --size-figure-head | 0 | – | – | text --head-ink | --text-15, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | 390 px: size: width --size-84; height --size-84 |
| Page, left column | – | --space-32 --space-32 --space-34 --space-40 | --space-28 | – | text --ink | --text-15, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | 820 px: padding: --space-24 --space-28. 390 px: padding: --space-20 --space-14, gap: --space-20 |
| Card, needs your yes | – | --space-24 | --space-14 | --radius-22 | text --board-ink; ground --ai-need | --text-15, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | 390 px: padding: --space-16 --space-14 |
| Suggestion, question, large | – | 0 | --space-4 | – | text --board-ink | --text-27, --weight-800, --leading-tight | – | default | not clickable | not reached | its words | kind, ticket_id | none |
| Button | min-height --size-36 | --space-6 --space-16 | --space-6 | --radius-10 | text --ink; ground --surface; edge --edge solid --line | --text-14, --weight-700, --leading-tight | – | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | fixed words | pointer over: colours: text --ink; ground --tint; edge --edge solid --line. pressed: colours: text --ink; ground --tint-pressed; edge --edge solid --line. keyboard focus: outline: --edge-focus solid --focus. off: colours: text --off-ink; ground --off-bg; edge --edge solid --line; edge colour --line, cursor: default. 820 px: size: min-height --size-touch. 390 px: size: min-height --size-touch |
| Ticket on paper | – | --space-12 --space-14 | --space-2 | --radius-12 | text --board-ink; ground --note-paper | --text-15, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | none |
| Ticket key | – | 0 | – | – | text --board-ink | --text-13, --weight-400, --leading-text | – | default | not clickable | not reached | its words | ticket.id | none |
| Paper, what changes | – | --space-14 --space-16 | --space-8 --space-16 | --radius-12 | text --board-ink; ground --note-paper | --text-15, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | none |
| Paper, old value | – | 0 | – | – | text --muted | --text-20, --weight-600, --leading-text | – | default | not clickable | not reached | its words | change.old | none |
| Paper, new value | – | 0 | – | – | text --board-ink | --text-27, --weight-800, --leading-tight | – | default | not clickable | not reached | its words | change.new | none |
| Button, main | min-height --size-36 | --space-6 --space-16 | --space-6 | --radius-10 | text --on-accent; ground --accent; edge --edge solid --line; edge colour --accent | --text-14, --weight-700, --leading-tight | – | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | fixed words | pointer over: colours: text --on-accent; ground --accent-hover; edge --edge solid --line; edge colour --accent-hover. pressed: colours: text --on-accent; ground --accent-pressed; edge --edge solid --line; edge colour --accent-pressed. keyboard focus: outline: --edge-focus solid --focus. off: colours: text --off-ink; ground --off-bg; edge --edge solid --line; edge colour --line, cursor: default. 820 px: size: min-height --size-touch. 390 px: size: min-height --size-touch |
| Page, right column | – | --space-32 | --space-28 | – | text --ink; ground --surface-quiet | --text-15, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | 820 px: padding: --space-24 --space-28. 390 px: padding: --space-20 --space-14, gap: --space-20 |
| Heading of a part | – | 0 | – | – | text --board-ink | --text-22, --weight-800, --leading-tight | – | default | not clickable | not reached | its words | fixed words | none |
| Number beside a heading | – | 0 | – | – | text --board-ink | --text-22, --weight-800, --leading-text | – | default | not clickable | not reached | its words | needs_yes.total | none |
| Also waiting, row | – | --space-14 0 | --space-12 | --radius-6 | text --board-ink; edge colour --ai-edge | --text-15, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | pointer over: colours: text --board-ink; ground --tint; edge colour --ai-edge |
| Uses your Claude plan | – | --space-2 --space-8 | – | --radius-round | text --ai-ink; ground --ai-plan | --text-12, --weight-700, --leading-text | – | default | not clickable | not reached | its words | fixed words | none |
| Face of an AI | width --size-40; height --size-40 | 0 | – | --radius-round | text --board-ink; ground --ai-docs | --text-15, --weight-400, --leading-text | – | default | not clickable | not reached | nothing | fixed words | none |
| Answer of a team, who | – | 0 | – | – | text --board-ink | --text-15, --weight-700, --leading-text | – | default | not clickable | not reached | its words | board_checkin.team | none |
| Bubble | – | --space-14 --space-20 | – | --radius-22 | text --board-ink; ground --ai-docs | --text-17, --weight-400, --leading-text | – | default | not clickable | not reached | its words | board_checkin.answer | none |
| Card, done | – | --space-24 | --space-14 | --radius-22 | text --board-ink; ground --ai-done | --text-15, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | 390 px: padding: --space-16 --space-14 |
| Mark, done | width --size-22; height --size-22 | 0 | – | --radius-round | text --tick-ink; ground --tick-bg | --text-15, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | none |
| Mark, off | width --size-22; height --size-22 | 0 | – | --radius-round | text --grey-ink; ground --grey-bg | --text-15, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | none |
| Card, plain | – | --space-24 | --space-14 | --radius-22 | text --ink; ground --surface; edge --edge solid --line | --text-15, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | 390 px: padding: --space-16 --space-14 |
| Line, what went wrong | – | 0 | – | – | text --board-ink | --text-14, --weight-700, --leading-text | – | default | not clickable | not reached | its words (alert) | fixed words | none |
| Dialog | width --size-dialog; max-width 100% | --space-20 | --space-14 | --radius-12 | text --ink; ground --surface; edge --edge solid --line; shadow --shadow-pop | --text-15, --weight-400, --leading-text | – | default | not clickable | not reached | “Start the Frontend team on KAN-174?” (dialog) | fixed words | none |
| Line, needs you | – | --space-8 --space-10 | --space-8 | --radius-8 | text --warn-ink; ground --warn-bg; edge --edge solid --line; edge colour --warn-line | --text-12, --weight-400, --leading-text | – | default | not clickable | not reached | its words (status) | fixed words | none |
| Line, plain | – | --space-8 --space-10 | --space-8 | --radius-8 | text --body; ground --surface-quiet; edge --edge solid --line | --text-12, --weight-400, --leading-text | – | default | not clickable | not reached | its words (status) | fixed words | none |
| Changed just now | – | 0 | – | – | text --ink | --text-14, --weight-700, --leading-text | – | default | not clickable | not reached | its words (status) | fixed words | none |
| Loading bar | width 80%; height --size-11 | 0 | – | --radius-6 | text --ink; ground --line-soft | --text-15, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | none |
| Line, failed | – | --space-8 --space-10 | --space-8 | --radius-8 | text --bad-ink; ground --bad-bg; edge --edge solid --line; edge colour --bad-line | --text-12, --weight-400, --leading-text | – | default | not clickable | not reached | its words (alert) | fixed words | none |
| Link in a line, failed | – | 0 | --space-4 | – | text --bad-ink; ground transparent; edge 0 solid --line | --text-14, --weight-700, --leading-text | – | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | fixed words | pressed: colours: text --board-ink; ground --tint-pressed; edge 0 solid --line. keyboard focus: outline: --edge-focus solid --focus. off: colours: text --muted; ground transparent; edge 0 solid --line, type: --text-14, --weight-400, --leading-text, cursor: default, underline: none. 820 px: size: min-height --size-touch. 390 px: size: min-height --size-touch |
