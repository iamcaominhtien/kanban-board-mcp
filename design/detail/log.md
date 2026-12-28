# The log (C4a and C4b)

Built by #538 (C4a): `log.page`, `log.entry`. Built by #539 (C4b): `log.check`. Board: `BoardAiLog`.

How to read this page: open `log.html` in a browser, no server or network needed; `log.html?state=<id>` shows one state. `README.md` says how the pages, the lists and the names fit together, and what wins when two texts differ. The tables below are read from the page itself, so the page and its table cannot differ.

## Decided here

| What | Decided | The other choice, and why not |
|---|---|---|
| Where it is | The second tab of Board AI | A tab of the AI team’s page (#538): Board AI is where the owner is when a question about the log comes up. The AI team’s page keeps a link “Log” to it |
| One line | Time, face, who and what in one sentence, how it ended | Columns with the names of the actions: the owner reads sentences |
| The words | One sentence for each action in `logWords.ts`, in the past, with the ticket key: “Board AI linked KAN-163 to KAN-158” | The name of the action |
| “After your yes” | “Board AI raised the priority of KAN-162 after your yes” for you, “… after the yes of Ha My” for the others | “<person>, suggested by Board AI”: that is the sentence of the activity on the ticket |
| Days | Without a filter the last 2 days, then “Show older” | Everything at once |
| New entries while it is open | Wait behind “Show 2 new entries” | They push down what is read |
| An open entry | Opens in its place, one at a time, with why, what changed, for whom, the run and what was around it | A page of its own: the place in the list would be lost |
| Undo | In the open entry only | On each line: most entries cannot be undone |
| Text that looks like code or a link | Shown as text, and the entry says so | |
| “Empty after 90 days” | The button says what it does, and a window asks once more, because it cannot be undone | “Yes” to “Keep for 90 days?”: a yes to “keep” that empties something |
| The numbers of days | 30, 90, 180 or 365. Without an answer nothing is emptied | A free number: 7 days would empty what a round of the week needs |
| The check is broken | A red card that names the entry and the time, with “Show it”; the entry says what to do | “Repair”: it is reported, never repaired |
| The check of the log | “Check the log now” | “Check now”: the desk has a “Check the board now”, and they are not the same |

## Rules

- Newest first, 50 at a time. The days are the days of the person’s clock.
- The filters stand in the address, so that a link opens the same list.
- The counters are for the filter that is set, not for the page that is loaded.
- An entry shows a line only for what it has. An older entry without a reason has no line “Why”.
- An entry that was emptied: who, what, when and how it ended stay, and it says since when the text is gone.
- Only an admin can start the check and choose the days, as they are for all projects.
- The number in “entries in all projects” is what the check read, not what the filter shows.

## How a line is written

| Who | Sentence | Example |
|---|---|---|
| Board AI by itself | `<name> <what, in the past> <ticket>` | “Board AI added the tag “import” to KAN-145” |
| Board AI after a Yes | the same, and whose Yes | “Board AI raised the priority of KAN-162 after your yes” |
| A team | `<team> <what> <ticket>` | “Frontend team finished a run on KAN-140” |
| An AI from outside | its name in the project | “Your Claude Code changed the text of KAN-163” |
| Something refused | what it wanted, and “Refused by the board” at the end | “Backend team wanted to push to main” |
| Several fields in one call | the first two, then the number | “Your Claude Code changed the title, the text and 2 more of KAN-163” |
| An action without a sentence yet | its stored name | “Backend team: run_resumed, KAN-140” |

The end of a line is one of “Done”, “Refused by the board”, “Failed”, “Undone” and “At work”.

## What the page needs from the server beyond the ticket

- `counts`: `{total, done, refused, failed}` for the filter that is set.
- An entry of `board_ai_*`: `action_id` and `can_undo` with the reason when it cannot.
- `around`: up to 2 entries before and 2 after of the same run, in the answer of one entry.
- The state of the check: `{state: never|running|ok|broken|failed, at, entries, next_at, broken: {seq, at, project_id}}`, readable by every member; the days that were confirmed, by whom and when.

## Before and after

`log.html?state=log.page.normal&before=1`: today the log is only a table in the database.

<!-- made by check.mjs --write: do not edit below -->

## Part: log.page

### States

| State | Enters by | Leaves by | Data | Keyboard |
|---|---|---|---|---|
| `normal` | the page opens while this is so; or click on “See all in the log” (from desk.page.normal); or click on “See all 9 in the log” (from team.talk.many); or the pointer leaves (from hover); or Tab goes on (from focus); or the answer arrives (from loading); or the connection is back (from offline); or an AI does something (from empty); or Esc or a click beside it (from filter_open); or click on “Clear” (from filtered); or click on “Clear”, or the field is emptied (from by_ticket); or click on “Clear the filters” or “Clear” (from none_found); or the page is opened again (from older); or click on “Clear” (from older_end); or click on “Show 2 new entries” (from new_entries); or click on “Close”, or Esc (from log.entry.open); or click on “Close”, or Esc (from log.entry.after_yes); or click on “Close”, or Esc (from log.entry.undone); or click on “Close”, or Esc (from log.entry.undo_failed); or click on “Close”, or Esc (from log.entry.changed_since); or click on “Close”, or Esc (from log.entry.refused); or click on “Close”, or Esc (from log.entry.secrets); or click on “Close”, or Esc (from log.entry.markup); or click on “Close”, or Esc (from log.entry.emptied); or click on “Close”, or Esc (from log.entry.deleted); or click on “Close”, or Esc (from log.entry.no_right); or the member becomes an admin (from log.check.not_admin); or click on “90 days”, Esc or a click beside it (from log.check.days_open); or Esc or click on “Not now” (from log.check.confirm); or click on “the log” (from answer.chat.keys); or click on “Open them in the log” (from answer.chat.counted) | click on “Board AI linked KAN-163 to KAN-158” → open; click on the first entry → after_yes; click on “Backend team wanted to push to main” → refused; the pointer is over an entry → hover; Tab to an entry → focus; click on “Everybody” → filter_open; a ticket key is typed → by_ticket; click on “Show older” → older_loading; click on “Check the log now” → checking; click on “90 days” → days_open; click on “Empty after 90 days” → confirm; an AI does something → new_entries; the connection is lost → offline | log.items[]: at, member, action, ticket_id, text, reason, result; log.total, log.counts | Tab goes through the filters, then the entries, “Show older” and the right column; Enter opens an entry, Esc closes it |
| `hover` | the pointer is over an entry (from normal) | the pointer leaves → normal; the pointer presses the entry → pressed | log.items[]: at, member, action, ticket_id, text, reason, result; log.total, log.counts | Tab goes through the filters, then the entries, “Show older” and the right column; Enter opens an entry, Esc closes it |
| `pressed` | the pointer presses the entry (from hover) | the pointer is let go → after_yes | log.items[]: at, member, action, ticket_id, text, reason, result; log.total, log.counts | Tab goes through the filters, then the entries, “Show older” and the right column; Enter opens an entry, Esc closes it |
| `focus` | Tab to an entry (from normal) | Enter → after_yes; Tab goes on → normal | log.items[]: at, member, action, ticket_id, text, reason, result; log.total, log.counts | the first entry has the focus; Enter opens it |
| `loading` | the page opens while this is so; or click on “Try again” (from load_failed) | the answer arrives → normal; the request fails → load_failed | log.items[]: at, member, action, ticket_id, text, reason, result; log.total, log.counts | nothing to reach in the list |
| `load_failed` | the request fails (from loading) | click on “Try again” → loading | log.items[]: at, member, action, ticket_id, text, reason, result; log.total, log.counts | the focus goes to “Try again” |
| `offline` | the page opens while this is so; or the connection is lost (from normal) | the connection is back → normal | log.items[]: at, member, action, ticket_id, text, reason, result; log.total, log.counts | Tab goes through the entries that are there; the rest cannot be pressed and says why |
| `empty` | the page opens while this is so | an AI does something → normal | log.total (0) | Tab goes through the filters, then the entries, “Show older” and the right column; Enter opens an entry, Esc closes it |
| `filter_open` | click on “Everybody” (from normal); or click on “Frontend team” (from filtered) | click on “Frontend team”, or Enter → filtered; Esc or a click beside it → normal | log.items[]: at, member, action, ticket_id, text, reason, result; log.total, log.counts | the focus goes to the first line of the list; ↑ and ↓ move in it, Enter chooses, Esc closes it |
| `filtered` | click on “Frontend team”, or Enter (from filter_open) | click on “Clear” → normal; another filter leaves nothing → none_found; click on “Frontend team” → filter_open | the filters are in the address: member, action, result, days, ticket | the focus is on the filter that changed |
| `by_ticket` | a ticket key is typed (from normal) | click on “Clear”, or the field is emptied → normal; click on “Board AI linked KAN-163 to KAN-158” → open | log.items[]: at, member, action, ticket_id, text, reason, result; log.total, log.counts | the focus is in the field; the list follows after 280 ms without a letter |
| `none_found` | the page opens while this is so; or another filter leaves nothing (from filtered) | click on “Clear the filters” or “Clear” → normal | log.total (0) with a filter | the focus goes to “Clear the filters” |
| `older_loading` | click on “Show older” (from normal); or click on “Try again” (from older_failed) | they arrive → older; they are the last ones → older_end; the request fails → older_failed | the next 50, with `before` | the button keeps the focus |
| `older` | they arrive (from older_loading) | the page is opened again → normal | log.items[]: at, member, action, ticket_id, text, reason, result; log.total, log.counts | the focus goes to the first entry that came in |
| `older_failed` | the request fails (from older_loading) | click on “Try again” → older_loading | log.items[]: at, member, action, ticket_id, text, reason, result; log.total, log.counts | the focus goes to “Try again” |
| `older_end` | the page opens while this is so; or they are the last ones (from older_loading) | click on “Clear” → normal | no more entries before this one | Tab goes through the filters, then the entries, “Show older” and the right column; Enter opens an entry, Esc closes it |
| `new_entries` | an AI does something (from normal) | click on “Show 2 new entries” → normal | the event `log` | the focus stays where it was: nothing that is read moves |
| `long` | the page opens while this is so | click on “Board AI linked KAN-163 to KAN-158” → open | log.items[]: at, member, action, ticket_id, text, reason, result; log.total, log.counts | Tab goes through the filters, then the entries, “Show older” and the right column; Enter opens an entry, Esc closes it |
| `vietnamese` | the page opens while this is so | click on “Board AI linked KAN-163 to KAN-158” → open | log.items[]: at, member, action, ticket_id, text, reason, result; log.total, log.counts | Tab goes through the filters, then the entries, “Show older” and the right column; Enter opens an entry, Esc closes it |

### The seventeen kinds

| Kind | State, or why there is none |
|---|---|
| empty | `log.page.empty`, `log.page.none_found` |
| loading | `log.page.loading`, `log.page.older_loading` |
| normal | `log.page.normal` |
| long text | `log.page.long` |
| Vietnamese text | `log.page.vietnamese` |
| many | `log.page.older` |
| too many | `log.page.older_end`, `log.page.new_entries` |
| pointer over | `log.page.hover` |
| pressed | `log.page.pressed` |
| keyboard focus | `log.page.focus`, `log.page.filter_open` |
| disabled with its reason | `log.page.offline` |
| at work | `log.page.older_loading` |
| done | `log.page.filtered`, `log.page.by_ticket` |
| failed | `log.page.load_failed`, `log.page.older_failed` |
| not connected | `log.page.offline` |
| changed by somebody else meanwhile | `log.page.new_entries` |
| no right to change | none: everybody who can read the project can read its log; Undo and the check say it in their own parts |

### Values

| Element | Size | Padding | Gap | Radius | Colours | Type size, weight, line height | Layer | Cursor | Click area on touch | Tab | Screen reader says | Data field | Changes |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Page of Board AI | width 100%; max-width --width-1280 | 0 | – | --radius-34 | text --ink; ground --page; edge --edge solid --line | --text-15, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | 820 px: radius: --radius-22. 390 px: radius: --radius-22 |
| Head of the page | min-height --size-output | --space-28 --space-40 | --space-24 | – | text --head-ink; ground --head-bg | --text-15, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | 820 px: padding: --space-20 --space-28. 390 px: size: min-height 0, padding: --space-12 --space-14 --space-20, gap: --space-14 |
| Tab | min-height --size-34 | 0 | --space-4 | – | text --head-sub; ground transparent; edge 0 solid --line | --text-15, --weight-600, --leading-text | – | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | fixed words | pressed: colours: text --board-ink; ground --tint-pressed; edge 0 solid --line. keyboard focus: outline: --edge-focus solid --focus. off: colours: text --muted; ground transparent; edge 0 solid --line, type: --text-15, --weight-400, --leading-text, cursor: default. 820 px: size: min-height --size-touch. 390 px: size: min-height --size-touch |
| Tab, open | min-height --size-34 | 0 | – | – | text --head-ink; edge colour --head-ink | --text-15, --weight-700, --leading-text | – | default | not clickable | not reached | its words | fixed words | 820 px: size: min-height --size-touch. 390 px: size: min-height --size-touch |
| Head, title | – | 0 | – | – | text --head-ink | --text-42, --weight-800, --leading-tight | – | default | not clickable | not reached | its words | fixed words | 820 px: type: --text-27, --weight-800, --leading-tight. 390 px: type: --text-27, --weight-800, --leading-tight |
| Head, sentence | – | 0 | – | – | text --head-sub | --text-17, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | none |
| Character | width --size-figure-head; height --size-figure-head | 0 | – | – | text --head-ink | --text-15, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | 390 px: size: width --size-84; height --size-84 |
| List button | min-height --size-36 | --space-6 --space-16 | --space-6 | --radius-10 | text --ink; ground --surface; edge --edge solid --line; edge colour --line-strong | --text-14, --weight-700, --leading-tight | – | pointer | at least 44 × 44 px, 44 px high | in reading order | “Who: Everybody” | fixed words | pointer over: colours: text --ink; ground --tint; edge --edge solid --line; edge colour --line-strong. pressed: colours: text --ink; ground --tint-pressed; edge --edge solid --line; edge colour --line-strong. keyboard focus: outline: --edge-focus solid --focus. off: colours: text --off-ink; ground --off-bg; edge --edge solid --line; edge colour --line, cursor: default. 820 px: size: min-height --size-touch. 390 px: size: min-height --size-touch |
| Field | width --size-128; min-height --size-34 | --space-6 --space-10 | – | --radius-8 | text --ink; ground --surface; edge --edge solid --line-strong | --text-14, --weight-400, --leading-text | – | default | at least 44 × 44 px, 44 px high | in reading order | the words of its label | ticket | keyboard focus: outline: --edge-focus solid --focus. 820 px: size: width --size-128; min-height --size-touch. 390 px: size: width --size-128; min-height --size-touch |
| Number of entries | – | 0 | – | – | text --ink | --text-15, --weight-400, --leading-text | – | default | not clickable | not reached | its words | log.total, log.counts | none |
| Page, left column | – | --space-32 --space-32 --space-34 --space-40 | --space-28 | – | text --ink | --text-15, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | 820 px: padding: --space-24 --space-28. 390 px: padding: --space-20 --space-14, gap: --space-20 |
| Entry | width 100%; min-height --size-56 | --space-8 0 | --space-12 | – | text --ink; ground transparent; edge 0 solid transparent | --text-15, --weight-400, --leading-text | – | pointer | at least 44 × 44 px, grows with its text | in reading order | its words | fixed words | pointer over: colours: text --ink; ground --tint; edge 0 solid transparent. pressed: colours: text --ink; ground --tint-pressed; edge 0 solid transparent. keyboard focus: outline: --edge-focus solid --focus |
| Face of an AI | width --size-40; height --size-40 | 0 | – | --radius-round | text --ink; ground --ai-says | --text-15, --weight-400, --leading-text | – | pointer | not clickable | not reached | nothing | fixed words | none |
| Entry, words | – | 0 | – | – | text --ink | --text-15, --weight-400, --leading-text | – | pointer | not clickable | not reached | its words | log.items[].member, log.items[].text | none |
| Button | min-height --size-36 | --space-6 --space-16 | --space-6 | --radius-10 | text --ink; ground --surface; edge --edge solid --line | --text-14, --weight-700, --leading-tight | – | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | fixed words | pointer over: colours: text --ink; ground --tint; edge --edge solid --line. pressed: colours: text --ink; ground --tint-pressed; edge --edge solid --line. keyboard focus: outline: --edge-focus solid --focus. off: colours: text --off-ink; ground --off-bg; edge --edge solid --line; edge colour --line, cursor: default. 820 px: size: min-height --size-touch. 390 px: size: min-height --size-touch |
| Page, right column | – | --space-32 | --space-28 | – | text --ink; ground --surface-quiet | --text-15, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | 820 px: padding: --space-24 --space-28. 390 px: padding: --space-20 --space-14, gap: --space-20 |
| Mark, done | width --size-22; height --size-22 | 0 | – | --radius-round | text --tick-ink; ground --tick-bg | --text-15, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | none |
| Card, asks about the plan or the log | – | --space-24 | --space-14 | --radius-22 | text --board-ink; ground --ai-plan | --text-15, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | 390 px: padding: --space-16 --space-14 |
| Heading of a part | – | 0 | – | – | text --board-ink | --text-22, --weight-800, --leading-tight | – | default | not clickable | not reached | its words | fixed words | none |
| Button, main | min-height --size-36 | --space-6 --space-16 | --space-6 | --radius-10 | text --on-accent; ground --accent; edge --edge solid --line; edge colour --accent | --text-14, --weight-700, --leading-tight | – | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | fixed words | pointer over: colours: text --on-accent; ground --accent-hover; edge --edge solid --line; edge colour --accent-hover. pressed: colours: text --on-accent; ground --accent-pressed; edge --edge solid --line; edge colour --accent-pressed. keyboard focus: outline: --edge-focus solid --focus. off: colours: text --off-ink; ground --off-bg; edge --edge solid --line; edge colour --line, cursor: default. 820 px: size: min-height --size-touch. 390 px: size: min-height --size-touch |
| Loading bar | width 80%; height --size-11 | 0 | – | --radius-6 | text --ink; ground --line-soft | --text-15, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | none |
| Line, failed | – | --space-8 --space-10 | --space-8 | --radius-8 | text --bad-ink; ground --bad-bg; edge --edge solid --line; edge colour --bad-line | --text-12, --weight-400, --leading-text | – | default | not clickable | not reached | its words (alert) | fixed words | none |
| Link in a line, failed | – | 0 | --space-4 | – | text --bad-ink; ground transparent; edge 0 solid --line | --text-14, --weight-700, --leading-text | – | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | fixed words | pressed: colours: text --board-ink; ground --tint-pressed; edge 0 solid --line. keyboard focus: outline: --edge-focus solid --focus. off: colours: text --muted; ground transparent; edge 0 solid --line, type: --text-14, --weight-400, --leading-text, cursor: default, underline: none. 820 px: size: min-height --size-touch. 390 px: size: min-height --size-touch |
| Line, needs you | – | --space-8 --space-10 | --space-8 | --radius-8 | text --warn-ink; ground --warn-bg; edge --edge solid --line; edge colour --warn-line | --text-12, --weight-400, --leading-text | – | default | not clickable | not reached | its words (status) | fixed words | none |
| Mark, off | width --size-22; height --size-22 | 0 | – | --radius-round | text --grey-ink; ground --grey-bg | --text-15, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | none |
| List that opens | width --size-menu | --space-4 | – | --radius-12 | text --ink; ground --surface; edge --edge solid --line; shadow --shadow-pop | --text-12, --weight-400, --leading-text | --layer-menu | default | not clickable | not reached | its words (menu) | fixed words | none |

## Part: log.entry

### States

| State | Enters by | Leaves by | Data | Keyboard |
|---|---|---|---|---|
| `open` | the page opens while this is so; or click on “Board AI linked KAN-163 to KAN-158” (from log.page.normal); or click on “Board AI linked KAN-163 to KAN-158” (from log.page.by_ticket); or click on “Board AI linked KAN-163 to KAN-158” (from log.page.long); or click on “Board AI linked KAN-163 to KAN-158” (from log.page.vietnamese) | click on “Undo” → undoing; click on “Close”, or Esc → normal; click on “Settings” → normal | one of log.items[]: reason, change, decided_by, round_id, and the entries around it | the focus goes to “Undo”; Esc closes the entry |
| `after_yes` | the page opens while this is so; or click on the first entry (from log.page.normal); or the pointer is let go (from log.page.pressed); or Enter (from log.page.focus); or click on “Undo it in the log” (from answer.chat.why) | click on “Close”, or Esc → normal | decided_by, decided_at | the focus goes to “Undo”; Esc closes the entry |
| `undoing` | click on “Undo” (from open); or click on “Undo” (from undo_failed) | the old value is back → undone; somebody changed the same field since → changed_since; the request fails → undo_failed | POST …/actions/{id}/undo is on its way | the button keeps the focus |
| `undone` | the old value is back (from undoing) | click on “Close”, or Esc → normal | state `undone`; the Undo is an entry of its own | the focus goes to “Close” |
| `undo_failed` | the request fails (from undoing) | click on “Undo” → undoing; click on “Close”, or Esc → normal | one of log.items[]: reason, change, decided_by, round_id, and the entries around it | the focus is on “Undo” |
| `changed_since` | the page opens while this is so; or somebody changed the same field since (from undoing) | click on “Close”, or Esc → normal | the member who changed the field | the focus goes to “Close” |
| `refused` | the page opens while this is so; or click on “Backend team wanted to push to main” (from log.page.normal) | click on “Close”, or Esc → normal | result (`refused`), reason | the focus goes to “Close” |
| `secrets` | the page opens while this is so | click on “Close”, or Esc → normal | hidden (2): the text is stored without them | the focus goes to “Close” |
| `markup` | the page opens while this is so | click on “Close”, or Esc → normal | text, shown as text and never as HTML | the focus goes to “Close” |
| `emptied` | the page opens while this is so | click on “Close”, or Esc → normal | emptied_at | the focus goes to “Close” |
| `deleted` | the page opens while this is so | click on “Close”, or Esc → normal | member_name and ticket_id, kept in the entry | the focus goes to “Close” |
| `no_right` | the page opens while this is so | click on “Close”, or Esc → normal | the rights of the member | the focus is on “Close”; “Undo” cannot be pressed and says why |

### The seventeen kinds

| Kind | State, or why there is none |
|---|---|
| empty | `log.entry.emptied` |
| loading | none: the entry is there with the list |
| normal | `log.entry.open`, `log.entry.after_yes`, `log.entry.refused` |
| long text | none: the entry grows with its text; the line of the list is in log.page.long |
| Vietnamese text | none: the same text parts as in log.page.vietnamese |
| many | none: 5 entries around it at most |
| too many | none: 5 entries around it at most |
| pointer over | none: the same buttons as in desk.done.hover |
| pressed | none: the same buttons as in desk.done.pressed |
| keyboard focus | `log.entry.open`, `log.entry.after_yes` |
| disabled with its reason | `log.entry.no_right` |
| at work | `log.entry.undoing` |
| done | `log.entry.undone` |
| failed | `log.entry.undo_failed` |
| not connected | none: an open entry stays readable; log.page.offline has the line |
| changed by somebody else meanwhile | `log.entry.changed_since`, `log.entry.deleted` |
| no right to change | `log.entry.no_right` |

### Values

| Element | Size | Padding | Gap | Radius | Colours | Type size, weight, line height | Layer | Cursor | Click area on touch | Tab | Screen reader says | Data field | Changes |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Page of Board AI | width 100%; max-width --width-1280 | 0 | – | --radius-34 | text --ink; ground --page; edge --edge solid --line | --text-15, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | 820 px: radius: --radius-22. 390 px: radius: --radius-22 |
| Head of the page | min-height --size-output | --space-28 --space-40 | --space-24 | – | text --head-ink; ground --head-bg | --text-15, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | 820 px: padding: --space-20 --space-28. 390 px: size: min-height 0, padding: --space-12 --space-14 --space-20, gap: --space-14 |
| Tab | min-height --size-34 | 0 | --space-4 | – | text --head-sub; ground transparent; edge 0 solid --line | --text-15, --weight-600, --leading-text | – | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | fixed words | pressed: colours: text --board-ink; ground --tint-pressed; edge 0 solid --line. keyboard focus: outline: --edge-focus solid --focus. off: colours: text --muted; ground transparent; edge 0 solid --line, type: --text-15, --weight-400, --leading-text, cursor: default. 820 px: size: min-height --size-touch. 390 px: size: min-height --size-touch |
| Tab, open | min-height --size-34 | 0 | – | – | text --head-ink; edge colour --head-ink | --text-15, --weight-700, --leading-text | – | default | not clickable | not reached | its words | fixed words | 820 px: size: min-height --size-touch. 390 px: size: min-height --size-touch |
| Head, title | – | 0 | – | – | text --head-ink | --text-42, --weight-800, --leading-tight | – | default | not clickable | not reached | its words | fixed words | 820 px: type: --text-27, --weight-800, --leading-tight. 390 px: type: --text-27, --weight-800, --leading-tight |
| Head, sentence | – | 0 | – | – | text --head-sub | --text-17, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | none |
| Character | width --size-figure-head; height --size-figure-head | 0 | – | – | text --head-ink | --text-15, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | 390 px: size: width --size-84; height --size-84 |
| List button | min-height --size-36 | --space-6 --space-16 | --space-6 | --radius-10 | text --ink; ground --surface; edge --edge solid --line; edge colour --line-strong | --text-14, --weight-700, --leading-tight | – | pointer | at least 44 × 44 px, 44 px high | in reading order | “Who: Everybody” | fixed words | pointer over: colours: text --ink; ground --tint; edge --edge solid --line; edge colour --line-strong. pressed: colours: text --ink; ground --tint-pressed; edge --edge solid --line; edge colour --line-strong. keyboard focus: outline: --edge-focus solid --focus. off: colours: text --off-ink; ground --off-bg; edge --edge solid --line; edge colour --line, cursor: default. 820 px: size: min-height --size-touch. 390 px: size: min-height --size-touch |
| Field | width --size-128; min-height --size-34 | --space-6 --space-10 | – | --radius-8 | text --ink; ground --surface; edge --edge solid --line-strong | --text-14, --weight-400, --leading-text | – | default | at least 44 × 44 px, 44 px high | in reading order | the words of its label | ticket | keyboard focus: outline: --edge-focus solid --focus. 820 px: size: width --size-128; min-height --size-touch. 390 px: size: width --size-128; min-height --size-touch |
| Number of entries | – | 0 | – | – | text --ink | --text-15, --weight-400, --leading-text | – | default | not clickable | not reached | its words | log.total, log.counts | none |
| Page, left column | – | --space-32 --space-32 --space-34 --space-40 | --space-28 | – | text --ink | --text-15, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | 820 px: padding: --space-24 --space-28. 390 px: padding: --space-20 --space-14, gap: --space-20 |
| Entry | width 100%; min-height --size-56 | --space-8 0 | --space-12 | – | text --ink; ground transparent; edge 0 solid transparent | --text-15, --weight-400, --leading-text | – | pointer | at least 44 × 44 px, grows with its text | in reading order | its words | fixed words | pointer over: colours: text --ink; ground --tint; edge 0 solid transparent. pressed: colours: text --ink; ground --tint-pressed; edge 0 solid transparent. keyboard focus: outline: --edge-focus solid --focus |
| Face of an AI | width --size-40; height --size-40 | 0 | – | --radius-round | text --ink; ground --ai-says | --text-15, --weight-400, --leading-text | – | pointer | not clickable | not reached | nothing | fixed words | none |
| Entry, words | – | 0 | – | – | text --ink | --text-15, --weight-400, --leading-text | – | pointer | not clickable | not reached | its words | log.items[].member, log.items[].text | none |
| Card, plain | – | --space-24 | --space-14 | --radius-22 | text --ink; ground --surface; edge --edge solid --line | --text-15, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | 390 px: padding: --space-16 --space-14 |
| Entry, title | – | 0 | --space-4 | – | text --ink | --text-19, --weight-800, --leading-tight | – | default | not clickable | not reached | its words | fixed words | none |
| Button | min-height --size-36 | --space-6 --space-16 | --space-6 | --radius-10 | text --ink; ground --surface; edge --edge solid --line | --text-14, --weight-700, --leading-tight | – | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | fixed words | pointer over: colours: text --ink; ground --tint; edge --edge solid --line. pressed: colours: text --ink; ground --tint-pressed; edge --edge solid --line. keyboard focus: outline: --edge-focus solid --focus. off: colours: text --off-ink; ground --off-bg; edge --edge solid --line; edge colour --line, cursor: default. 820 px: size: min-height --size-touch. 390 px: size: min-height --size-touch |
| Fact, name | – | 0 | – | – | text --muted | --text-14, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | none |
| Fact, value | – | 0 | – | – | text --ink | --text-15, --weight-600, --leading-text | – | default | not clickable | not reached | its words | reason, decided_by, round_id, log.items[].text, log.items[].reason, log.items[].hidden, log.items[].emptied_at, log.items[].member_name, log.items[].ticket_id | none |
| Change | – | 0 | --space-8 | – | text --ink | --text-14, --weight-600, --leading-text | – | default | not clickable | not reached | its words | change.field, change.old, change.new | none |
| Change, old value | – | --space-2 --space-8 | – | --radius-6 | text --grey-ink; ground --grey-bg | --text-14, --weight-600, --leading-text | – | default | not clickable | not reached | its words | fixed words | none |
| Change, new value | – | --space-2 --space-8 | – | --radius-6 | text --ok-ink; ground --ok-bg | --text-14, --weight-800, --leading-text | – | default | not clickable | not reached | its words | fixed words | none |
| Link | – | 0 | --space-4 | – | text --ink; ground transparent; edge 0 solid --line | --text-14, --weight-700, --leading-text | – | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | fixed words | pressed: colours: text --board-ink; ground --tint-pressed; edge 0 solid --line. keyboard focus: outline: --edge-focus solid --focus. off: colours: text --muted; ground transparent; edge 0 solid --line, type: --text-14, --weight-400, --leading-text, cursor: default, underline: none. 820 px: size: min-height --size-touch. 390 px: size: min-height --size-touch |
| Page, right column | – | --space-32 | --space-28 | – | text --ink; ground --surface-quiet | --text-15, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | 820 px: padding: --space-24 --space-28. 390 px: padding: --space-20 --space-14, gap: --space-20 |
| Mark, done | width --size-22; height --size-22 | 0 | – | --radius-round | text --tick-ink; ground --tick-bg | --text-15, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | none |
| Card, asks about the plan or the log | – | --space-24 | --space-14 | --radius-22 | text --board-ink; ground --ai-plan | --text-15, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | 390 px: padding: --space-16 --space-14 |
| Heading of a part | – | 0 | – | – | text --board-ink | --text-22, --weight-800, --leading-tight | – | default | not clickable | not reached | its words | fixed words | none |
| Button, main | min-height --size-36 | --space-6 --space-16 | --space-6 | --radius-10 | text --on-accent; ground --accent; edge --edge solid --line; edge colour --accent | --text-14, --weight-700, --leading-tight | – | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | fixed words | pointer over: colours: text --on-accent; ground --accent-hover; edge --edge solid --line; edge colour --accent-hover. pressed: colours: text --on-accent; ground --accent-pressed; edge --edge solid --line; edge colour --accent-pressed. keyboard focus: outline: --edge-focus solid --focus. off: colours: text --off-ink; ground --off-bg; edge --edge solid --line; edge colour --line, cursor: default. 820 px: size: min-height --size-touch. 390 px: size: min-height --size-touch |
| Line, what happened | – | 0 | – | – | text --ink | --text-14, --weight-700, --leading-text | – | default | not clickable | not reached | its words (status) | fixed words | none |
| Line, what went wrong | – | 0 | – | – | text --ink | --text-14, --weight-700, --leading-text | – | default | not clickable | not reached | its words (alert) | fixed words | none |

## Part: log.check

### States

| State | Enters by | Leaves by | Data | Keyboard |
|---|---|---|---|---|
| `in_order` | the first round checks it (from never); or every entry is in order (from checking) | click on “Check the log now” → checking; click on “90 days” → days_open; click on “Empty after 90 days” → confirm | ai_log_check.state (`ok`) | the button keeps the focus |
| `never` | the page opens while this is so | click on “Check the log now” → checking; the first round checks it → in_order | no row of ai_log_check | Tab goes through the buttons in reading order |
| `checking` | click on “Check the log now” (from log.page.normal); or click on “Check the log now” (from in_order); or click on “Check the log now” (from never); or click on “Check the log now” (from failed); or click on “Check the log now” (from broken); or click on “Check the log now” (from broken_shown); or click on “Check the log now” (from kept); or click on “Check the log now” (from aisettings.page.normal) | every entry is in order → in_order; an entry was changed or is missing → broken; the check cannot be finished → failed | ai_log_check: at, entries, state, broken_at; ops.board_ai.log_days | the button keeps the focus; everything else can be used |
| `failed` | the check cannot be finished (from checking) | click on “Check the log now” → checking | ai_log_check: at, entries, state, broken_at; ops.board_ai.log_days | the button keeps the focus |
| `broken` | the page opens while this is so; or an entry was changed or is missing (from checking); or click on “Close”, or Esc (from broken_shown) | click on “Show it”, or Enter → broken_shown; click on “Check the log now” → checking | ai_log_check.state (`broken`), broken_at | the focus is on “Show it” |
| `broken_shown` | click on “Show it”, or Enter (from broken) | click on “Close”, or Esc → broken; click on “Check the log now” → checking | the entry broken_at with the two around it | the focus goes to “Close” |
| `not_admin` | the page opens while this is so | the member becomes an admin → normal | the member is not an admin of the board | Tab leads to both buttons; they cannot be pressed and say why |
| `days_open` | click on “90 days” (from log.page.normal); or click on “90 days” (from in_order) | click on “90 days”, Esc or a click beside it → normal | ai_log_check: at, entries, state, broken_at; ops.board_ai.log_days | the focus goes to the first line of the list; ↑ and ↓ move in it, Enter chooses, Esc closes it |
| `confirm` | click on “Empty after 90 days” (from log.page.normal); or click on “Empty after 90 days” (from in_order); or click on “Try again” (from save_failed); or click on “Empty after 90 days” (from aisettings.page.normal) | Enter or click on “Empty after 90 days” → saving; Esc or click on “Not now” → normal | ai_log_check: at, entries, state, broken_at; ops.board_ai.log_days | the focus goes to “Empty after 90 days”; Tab stays in the window, Esc closes it |
| `saving` | Enter or click on “Empty after 90 days” (from confirm) | the board has kept it → kept; the request fails → save_failed | ai_log_check: at, entries, state, broken_at; ops.board_ai.log_days | the button keeps the focus |
| `kept` | the board has kept it (from saving) | click on “Check the log now” → checking | ops.board_ai.log_days (90) | the focus goes to the list “90 days” |
| `save_failed` | the request fails (from saving) | click on “Try again” → confirm | ai_log_check: at, entries, state, broken_at; ops.board_ai.log_days | the focus goes to “Try again” |

### The seventeen kinds

| Kind | State, or why there is none |
|---|---|
| empty | `log.page.empty`, `log.check.never` |
| loading | none: it comes with the page |
| normal | `log.page.normal`, `log.check.in_order` |
| long text | none: its sentences are the board’s own |
| Vietnamese text | none: the words of the app are English |
| many | none: one check, one line |
| too many | none: only the first entry that is wrong is named |
| pointer over | none: the same buttons as in suggestion.open.hover |
| pressed | none: the same buttons as in suggestion.open.pressed |
| keyboard focus | `log.check.broken`, `log.check.confirm`, `log.check.days_open` |
| disabled with its reason | `log.check.not_admin`, `log.page.offline`, `log.page.empty` |
| at work | `log.check.checking`, `log.check.saving` |
| done | `log.check.in_order`, `log.check.kept` |
| failed | `log.check.broken`, `log.check.broken_shown`, `log.check.failed`, `log.check.save_failed` |
| not connected | `log.page.offline` |
| changed by somebody else meanwhile | none: the newest check is shown when it ends |
| no right to change | `log.check.not_admin` |

### Values

| Element | Size | Padding | Gap | Radius | Colours | Type size, weight, line height | Layer | Cursor | Click area on touch | Tab | Screen reader says | Data field | Changes |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Page of Board AI | width 100%; max-width --width-1280 | 0 | – | --radius-34 | text --ink; ground --page; edge --edge solid --line | --text-15, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | 820 px: radius: --radius-22. 390 px: radius: --radius-22 |
| Head of the page | min-height --size-output | --space-28 --space-40 | --space-24 | – | text --head-ink; ground --head-bg | --text-15, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | 820 px: padding: --space-20 --space-28. 390 px: size: min-height 0, padding: --space-12 --space-14 --space-20, gap: --space-14 |
| Tab | min-height --size-34 | 0 | --space-4 | – | text --head-sub; ground transparent; edge 0 solid --line | --text-15, --weight-600, --leading-text | – | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | fixed words | pressed: colours: text --board-ink; ground --tint-pressed; edge 0 solid --line. keyboard focus: outline: --edge-focus solid --focus. off: colours: text --muted; ground transparent; edge 0 solid --line, type: --text-15, --weight-400, --leading-text, cursor: default. 820 px: size: min-height --size-touch. 390 px: size: min-height --size-touch |
| Tab, open | min-height --size-34 | 0 | – | – | text --head-ink; edge colour --head-ink | --text-15, --weight-700, --leading-text | – | default | not clickable | not reached | its words | fixed words | 820 px: size: min-height --size-touch. 390 px: size: min-height --size-touch |
| Head, title | – | 0 | – | – | text --head-ink | --text-42, --weight-800, --leading-tight | – | default | not clickable | not reached | its words | fixed words | 820 px: type: --text-27, --weight-800, --leading-tight. 390 px: type: --text-27, --weight-800, --leading-tight |
| Head, sentence | – | 0 | – | – | text --head-sub | --text-17, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | none |
| Character | width --size-figure-head; height --size-figure-head | 0 | – | – | text --head-ink | --text-15, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | 390 px: size: width --size-84; height --size-84 |
| List button | min-height --size-36 | --space-6 --space-16 | --space-6 | --radius-10 | text --ink; ground --surface; edge --edge solid --line; edge colour --line-strong | --text-14, --weight-700, --leading-tight | – | pointer | at least 44 × 44 px, 44 px high | in reading order | “Who: Everybody” | fixed words | pointer over: colours: text --ink; ground --tint; edge --edge solid --line; edge colour --line-strong. pressed: colours: text --ink; ground --tint-pressed; edge --edge solid --line; edge colour --line-strong. keyboard focus: outline: --edge-focus solid --focus. off: colours: text --off-ink; ground --off-bg; edge --edge solid --line; edge colour --line, cursor: default. 820 px: size: min-height --size-touch. 390 px: size: min-height --size-touch |
| Field | width --size-128; min-height --size-34 | --space-6 --space-10 | – | --radius-8 | text --ink; ground --surface; edge --edge solid --line-strong | --text-14, --weight-400, --leading-text | – | default | at least 44 × 44 px, 44 px high | in reading order | the words of its label | ticket | keyboard focus: outline: --edge-focus solid --focus. 820 px: size: width --size-128; min-height --size-touch. 390 px: size: width --size-128; min-height --size-touch |
| Number of entries | – | 0 | – | – | text --ink | --text-15, --weight-400, --leading-text | – | default | not clickable | not reached | its words | log.total, log.counts | none |
| Page, left column | – | --space-32 --space-32 --space-34 --space-40 | --space-28 | – | text --ink | --text-15, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | 820 px: padding: --space-24 --space-28. 390 px: padding: --space-20 --space-14, gap: --space-20 |
| Entry | width 100%; min-height --size-56 | --space-8 0 | --space-12 | – | text --ink; ground transparent; edge 0 solid transparent | --text-15, --weight-400, --leading-text | – | pointer | at least 44 × 44 px, grows with its text | in reading order | its words | fixed words | pointer over: colours: text --ink; ground --tint; edge 0 solid transparent. pressed: colours: text --ink; ground --tint-pressed; edge 0 solid transparent. keyboard focus: outline: --edge-focus solid --focus |
| Face of an AI | width --size-40; height --size-40 | 0 | – | --radius-round | text --ink; ground --ai-says | --text-15, --weight-400, --leading-text | – | pointer | not clickable | not reached | nothing | fixed words | none |
| Entry, words | – | 0 | – | – | text --ink | --text-15, --weight-400, --leading-text | – | pointer | not clickable | not reached | its words | log.items[].member, log.items[].text | none |
| Button | min-height --size-36 | --space-6 --space-16 | --space-6 | --radius-10 | text --ink; ground --surface; edge --edge solid --line | --text-14, --weight-700, --leading-tight | – | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | fixed words | pointer over: colours: text --ink; ground --tint; edge --edge solid --line. pressed: colours: text --ink; ground --tint-pressed; edge --edge solid --line. keyboard focus: outline: --edge-focus solid --focus. off: colours: text --off-ink; ground --off-bg; edge --edge solid --line; edge colour --line, cursor: default. 820 px: size: min-height --size-touch. 390 px: size: min-height --size-touch |
| Page, right column | – | --space-32 | --space-28 | – | text --ink; ground --surface-quiet | --text-15, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | 820 px: padding: --space-24 --space-28. 390 px: padding: --space-20 --space-14, gap: --space-20 |
| Mark, done | width --size-22; height --size-22 | 0 | – | --radius-round | text --tick-ink; ground --tick-bg | --text-15, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | none |
| Card, asks about the plan or the log | – | --space-24 | --space-14 | --radius-22 | text --board-ink; ground --ai-plan | --text-15, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | 390 px: padding: --space-16 --space-14 |
| Heading of a part | – | 0 | – | – | text --board-ink | --text-22, --weight-800, --leading-tight | – | default | not clickable | not reached | its words | fixed words | none |
| Button, main | min-height --size-36 | --space-6 --space-16 | --space-6 | --radius-10 | text --on-accent; ground --accent; edge --edge solid --line; edge colour --accent | --text-14, --weight-700, --leading-tight | – | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | fixed words | pointer over: colours: text --on-accent; ground --accent-hover; edge --edge solid --line; edge colour --accent-hover. pressed: colours: text --on-accent; ground --accent-pressed; edge --edge solid --line; edge colour --accent-pressed. keyboard focus: outline: --edge-focus solid --focus. off: colours: text --off-ink; ground --off-bg; edge --edge solid --line; edge colour --line, cursor: default. 820 px: size: min-height --size-touch. 390 px: size: min-height --size-touch |
| Mark, off | width --size-22; height --size-22 | 0 | – | --radius-round | text --grey-ink; ground --grey-bg | --text-15, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | none |
| Line, what went wrong | – | 0 | – | – | text --ink | --text-14, --weight-700, --leading-text | – | default | not clickable | not reached | its words (alert) | fixed words | none |
| Card, broken | – | --space-24 | --space-14 | --radius-22 | text --bad-ink; ground --bad-bg; edge --edge solid --bad-line | --text-15, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | 390 px: padding: --space-16 --space-14 |
| Mark, failed | width --size-22; height --size-22 | 0 | – | --radius-round | text --bad-bg; ground --bad-ink | --text-15, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | none |
| Card, plain | – | --space-24 | --space-14 | --radius-22 | text --ink; ground --surface; edge --edge solid --line | --text-15, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | 390 px: padding: --space-16 --space-14 |
| Entry, title | – | 0 | --space-4 | – | text --ink | --text-19, --weight-800, --leading-tight | – | default | not clickable | not reached | its words | fixed words | none |
| Fact, name | – | 0 | – | – | text --muted | --text-14, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | none |
| Fact, value | – | 0 | – | – | text --ink | --text-15, --weight-600, --leading-text | – | default | not clickable | not reached | its words | log.items[].seq, ai_log_check.broken_at | none |
| List that opens | width --size-menu | --space-4 | – | --radius-12 | text --ink; ground --surface; edge --edge solid --line; shadow --shadow-pop | --text-12, --weight-400, --leading-text | --layer-menu | default | not clickable | not reached | its words (menu) | fixed words | none |
| Dialog | width --size-dialog; max-width 100% | --space-20 | --space-14 | --radius-12 | text --ink; ground --surface; edge --edge solid --line; shadow --shadow-pop | --text-15, --weight-400, --leading-text | – | default | not clickable | not reached | “Empty the text after 90 days?” (dialog) | fixed words | none |
| Line, what happened | – | 0 | – | – | text --ink | --text-14, --weight-700, --leading-text | – | default | not clickable | not reached | its words (status) | fixed words | none |
