# The desk of Board AI (C5)

Built by #540 (C5), with parts of #535 (C1), #536 (C2), #537 (C3) and #541 (C6a). Board: `BoardAiDesk`.

How to read this page: open `desk.html` in a browser, no server or network needed; `desk.html?state=<id>` shows one state. `README.md` says how the pages, the lists and the names fit together, and what wins when two texts differ. The tables below are read from the page itself, so the page and its table cannot differ.

## Decided here

| What | Decided | The other choice, and why not |
|---|---|---|
| The name of the page | “Board AI”, with four tabs: Today, Log, Standing requests, Settings | The log on the AI team’s page (#538) and the settings only in Settings: three places for one helper. The entry in Settings › AI › Board AI stays and opens the last tab |
| “this morning” | “I tidied 4 things this morning.”: a full round runs at 08:00 | “last night” (the example of #540): not true at that time |
| Who greets | The page writes “Good morning.” (until 12:00), “Good afternoon.” (until 18:00) or “Good evening.” by the clock of the person; the rest of the lines is `day.text` | A greeting in `day.text`: it is written at 08:00 and read at 17:00 |
| What “I tidied N things” counts | Only what Board AI did by itself in the last full round. “Done for you” also has what you said Yes to since your last visit, so its number can be higher | One number for both: a Yes of yours is not its own work |
| A Yes | The suggestion leaves the list, and a row with Undo comes in at the top of “Done for you”. No window, except for what starts or stops a team | A message for ten seconds: the Undo would be gone before the coffee is |
| A No | The row leaves, and a line says “I do not ask this again for 30 days.” for 10 s. No Undo | An Undo for a No: the ticket can be changed by hand at any time |
| After a Yes or a No | The focus goes to the “Yes” of the next suggestion; after the last one to the “Undo” that came in | The top of the page: three suggestions would take twelve presses of Tab |
| ↑ and ↓ | Go from one “Yes” to the next. The row is not a control of its own | A focus on the row: one stop more that does nothing |
| “Read them” | Stands in the place of “Yes” for new criteria: it opens the suggestion, and the Yes is there | A Yes to text that nobody read |
| “Always do this” | Says Yes to this one too, and sets the kind to “Does it”. Only for the kinds that may be set to “Does it” (#536) | Only the setting: the suggestion would still stand there |
| How many | At most 5 suggestions, then “Show all 20”. 20 open ones is the most there can be (#536) | “Show all 40” (#534): the server never has 40 |
| New things while the page is open | A round that ends puts new rows below those that are there, with one line on top that says so | A page that sorts itself again under the pointer |
| Findings | Below the suggestions, each with Snooze and Dismiss. A finding that also has a suggestion says “I ask above.” | Only in one list: a finding that is dismissed would take the question with it |
| The keys | ↑ ↓ Y N under the suggestions and U under “Done for you”, at 1280 only. The keys work at every width | On a phone: there is no keyboard |
| “All quiet” | One sentence and the time of the next look; the sky and the character stay | An empty page |
| The panel until C5 | #535, #536 and #537 are built before this page. Their rows stand in the Board health panel of today, drawn as `desk.panel.*` with the same parts | A second look for a few weeks |
| The sample day | Wednesday 14 October, 08:12; the tickets are invented | |

## Rules

- “Needs your yes” is sorted by the score of its finding, “Done for you” by time, newest first, “What I found” by score.
- The number in the head of a part is the total, also when fewer rows are shown.
- A row of “Done for you” whose Undo is over keeps its place until the page is opened again, with one line that says what happened. The number beside “Done for you” counts what is still done.
- Undo of a Yes: the old value is back and the suggestion does not come back for 30 days.
- A “Yes” to `start`, and to `assign` when it is a team, asks once more in a window; so does the Undo of a run.
- The rights: somebody who can only read sees everything, and the buttons say why they are off. “Why?” and “See all in the log” always work.
- A change by somebody else says who, and moves no focus.
- Not connected: every button that writes is off; “Why?” and the tabs work with what is loaded.
- The chip on the board keeps its place and its address. Its number is `needs_yes.total`; at 0 there is no number.
- The morning note has a block for the team of the release and a block for Board AI. A block with nothing to say is left out; with neither there is no note.
- The toast comes only after a full round that somebody started by hand or that ended while the board is open.

## How the lines are written

| Line | None | One | More |
|---|---|---|---|
| 1, in the head | “Good morning. Nothing is stuck or late.” | “Good morning. 1 ticket is stuck, 1 is late.” | “Good morning. 2 tickets are stuck, 3 are late.” One of the two at none is left out: “2 tickets are stuck.” |
| 2 | “I tidied nothing this morning.” | “I tidied 1 thing this morning.” | “I tidied 4 things this morning.” |
| 3 | “Nothing needs your yes.” | “1 thing needs your yes.” | “3 things need your yes.” |
| The note and the toast | “Nothing is stuck or late.”, “I tidied nothing.”, “Nothing needs your yes.” | “1 late.”, “I tidied 1 thing.”, “1 needs your yes.” | “2 stuck, 1 late.”, “I tidied 4 things.”, “3 need your yes.” |

- Stuck are the findings `stuck` and `ended`, late those `at_risk` past their date. The other kinds stand only in the list.
- “this morning” is the last full round of today; is it from another day, the line says “yesterday” or “on Friday”.
- Lines 2 and 3 change at once with a Yes, a No and an Undo, line 1 with the next look. With AI on, the round may write line 1 in other words, with the same numbers and at most 90 characters. Lines 2 and 3 are always written from the numbers.
- All three at none: “All quiet. Next look at 10:00.” instead of the three lines.

## What the page needs from the server beyond the ticket

- `needs_yes.items[].by`: `rule` or `ai`. For `priority`, “Always do this” is shown only with `rule`.
- `done.items[]`: `state`, `decided_by` and, when Undo is not possible any more, the reason.
- `needs_yes.items` holds all open ones (at most 20), so that “Show all” asks nothing.
- The kind `answer` (a team that says it is blocked): see `suggestion.md`.
- `findings.items[].action_id` when a suggestion is about the same finding: “I ask above.”

## Before and after

`desk.html?state=desk.page.normal&before=1`: the Board health panel of 5.12 lists findings and offers “Check now”. It asks nothing, does nothing and says nothing about the teams.

<!-- made by check.mjs --write: do not edit below -->

## Part: desk.page

### States

| State | Enters by | Leaves by | Data | Keyboard |
|---|---|---|---|---|
| `normal` | the page opens while this is so; or the answer arrives (from loading); or the connection is back (from offline); or the right is given (from no_right); or a full round finds something (from quiet); or the next full round uses AI (from limit); or the first full round ends (from first_round); or a team is added (from no_team); or the project goes on (from paused); or 10 s pass (from round_ended); or the text is deleted (from typed); or the pointer leaves (from desk.ask.hover); or Tab or an arrow key goes on (from desk.ask.focus); or 10 s pass (from desk.ask.refused); or 10 s pass (from desk.ask.gone); or the page is opened again (from desk.ask.stopped); or the pointer leaves (from desk.done.hover); or Tab goes on (from desk.done.focus); or the page is opened again (from desk.done.undone); or the page is opened again (from desk.done.undone_yes); or the page is opened again (from desk.done.changed_since); or the page is opened again (from desk.done.answered); or the next look finds less (from desk.found.kinds); or Esc or a click beside it (from desk.found.snooze); or 10 s pass (from desk.found.snoozed); or 10 s pass (from desk.found.dismissed); or a look finds something (from desk.found.empty); or click on the note (from desk.note.normal); or the pointer is let go (from desk.note.pressed); or Enter (from desk.note.focus); or click on the note (from desk.note.alone); or click on the note (from desk.note.one); or click on the note (from desk.note.nothing_needed); or click on the note (from desk.note.request); or click on the chip (from desk.chip.normal); or the pointer is let go (from desk.chip.pressed); or Enter (from desk.chip.focus); or click on “Open” (from desk.chip.toast); or click on “Close”, or Esc (from suggestion.open.priority); or click on “Close”, or Esc (from suggestion.open.due_date); or click on “Close”, or Esc (from suggestion.open.assign); or click on “Close”, or Esc (from suggestion.open.assign_team); or click on “Close”, or Esc (from suggestion.open.status); or click on “Close”, or Esc (from suggestion.open.duplicate); or click on “Close”, or Esc (from suggestion.open.criteria); or click on “Close”, or Esc (from suggestion.open.start); or click on “Close”, or Esc (from suggestion.open.team_blocked); or click on “Close”, or Esc (from suggestion.open.restart); or click on “Close”, or Esc (from suggestion.open.tag); or click on “Close”, or Esc (from suggestion.open.link); or click on “Close”, or Esc (from suggestion.open.comment); or click on “Close”, or Esc (from suggestion.open.failed); or click on “Close”, or Esc (from suggestion.open.refused_by_board); or click on “Close”, or Esc (from suggestion.open.last); or click on “Close”, or Esc (from suggestion.open.offline); or click on “Close”, or Esc (from suggestion.open.no_right); or click on “Close”, or Esc (from suggestion.open.long); or click on “Close”, or Esc (from suggestion.open.vietnamese) | click on “Yes”, or Y → working; click on “No”, or N → refusing; click on “Always do this” → always; click on “Why?” → priority; click on “Read them” → criteria; the pointer is over “Yes” → hover; Tab or an arrow key leads to “Yes” → focus; click on “Undo”, or U → undoing; the pointer is over “Undo” → hover; Tab to “Undo” → focus; click on “Snooze” → snooze; click on “Dismiss” → dismissed; click on “Check the board now” → running; a question is typed → typed; click on “See all in the log” → normal; a full round ends while the page is open → round_ended; somebody else says yes → changed; the connection is lost → offline; a look finds more → kinds | day.text, day.at, day.next_look, day.next_full, needs_yes, done, teams, findings, ai, mode | the focus is on the first “Yes”; ↑ and ↓ move between the suggestions, Y says yes, N says no, U undoes the row that has the focus in “Done for you”; in the text field these letters only write |
| `loading` | the page opens while this is so; or click on “Try again” (from load_failed) | the answer arrives → normal; the request fails → load_failed | day.text, day.at, day.next_look, day.next_full, needs_yes, done, teams, findings, ai, mode | nothing to reach |
| `load_failed` | the request fails (from loading) | click on “Try again” → loading | day.text, day.at, day.next_look, day.next_full, needs_yes, done, teams, findings, ai, mode | the focus goes to “Try again” |
| `offline` | the page opens while this is so; or the connection is lost (from normal) | the connection is back → normal | day.text, day.at, day.next_look, day.next_full, needs_yes, done, teams, findings, ai, mode | Tab goes through the controls in reading order; in the list ↑ and ↓ move between the suggestions, Y says yes, N says no, U undoes the row that has the focus in “Done for you”; in the text field these letters only write |
| `changed` | the page opens while this is so; or somebody else says yes (from normal) | 10 s pass → done | needs_yes, done.items[].decided_by | Tab goes through the controls in reading order; in the list ↑ and ↓ move between the suggestions, Y says yes, N says no, U undoes the row that has the focus in “Done for you”; in the text field these letters only write |
| `no_right` | the page opens while this is so | the right is given → normal | the rights of the member | Tab goes through “Why?”, the links and the text field; what changes something cannot be pressed and says why |
| `quiet` | the page opens while this is so; or it ended, and nothing was found (from running); or click on the chip (from desk.chip.quiet) | click on “Check the board now” → running; a full round finds something → normal | day, needs_yes.total, done.total, findings.total (all 0) | Tab goes through the controls in reading order; in the list ↑ and ↓ move between the suggestions, Y says yes, N says no, U undoes the row that has the focus in “Done for you”; in the text field these letters only write |
| `many` | the page opens while this is so; or click on “Show 5” (from many_open) | click on “Show all 20” → many_open | needs_yes.total, needs_yes.items (all 20 come at once) | the focus is on “Show all 20” after a click on “Show 5”; else as `normal` |
| `many_open` | click on “Show all 20” (from many) | click on “Show 5” → many | day.text, day.at, day.next_look, day.next_full, needs_yes, done, teams, findings, ai, mode | the focus goes to the first “Yes” of the rows that came in |
| `no_ai` | the page opens while this is so | click on “Turn it on in Settings” → ai_off | ai (`off`), day.by_ai (false) | Tab goes through the controls in reading order; in the list ↑ and ↓ move between the suggestions, Y says yes, N says no, U undoes the row that has the focus in “Done for you”; in the text field these letters only write |
| `no_account` | the page opens while this is so | click on “Connect an account” → no_account | ai (`not_ready`), day.by_ai (false) | Tab goes through the controls in reading order; in the list ↑ and ↓ move between the suggestions, Y says yes, N says no, U undoes the row that has the focus in “Done for you”; in the text field these letters only write |
| `limit` | the page opens while this is so; or click on “Open Today” (from answer.chat.limit) | click on “See what you keep” → over; the next full round uses AI → normal | ai (`limit`), day.next_full | Tab goes through the controls in reading order; in the list ↑ and ↓ move between the suggestions, Y says yes, N says no, U undoes the row that has the focus in “Done for you”; in the text field these letters only write |
| `round_failed` | the page opens while this is so; or the AI part fails (from running); or click on the chip (from desk.chip.failed) | click on “Try again” → running | the last row of `rounds`: error | the focus goes to “Try again” |
| `first_round` | the page opens while this is so; or the board has kept it (from firstlook.page.saving_tell); or the board has kept it (from firstlook.page.saving_help); or click on “Open Board AI” (from firstlook.page.changed) | click on “Check the board now” → running; the first full round ends → normal | `rounds` is empty, day.next_full | Tab goes through the controls in reading order; in the list ↑ and ↓ move between the suggestions, Y says yes, N says no, U undoes the row that has the focus in “Done for you”; in the text field these letters only write |
| `no_team` | the page opens while this is so | a team is added → normal | the project has no AI team | Tab goes through the controls in reading order; in the list ↑ and ↓ move between the suggestions, Y says yes, N says no, U undoes the row that has the focus in “Done for you”; in the text field these letters only write |
| `paused` | the page opens while this is so | the project goes on → normal | the project is paused | Tab goes through the controls in reading order; in the list ↑ and ↓ move between the suggestions, Y says yes, N says no, U undoes the row that has the focus in “Done for you”; in the text field these letters only write |
| `running` | click on “Check the board now” (from normal); or click on “Check the board now” (from quiet); or click on “Try again” (from round_failed); or click on “Check the board now” (from first_round) | the event `board_ai.round` says it ended, with something new → round_ended; it ended, and nothing was found → quiet; the AI part fails → round_failed | a row of `rounds` without ended_at | the button keeps the focus; everything else can be used |
| `round_ended` | a full round ends while the page is open (from normal); or the event `board_ai.round` says it ended, with something new (from running) | 10 s pass → normal | rounds, needs_yes | the button “Check the board now” keeps the focus: what is new comes in below, nothing that is read moves |
| `long` | the page opens while this is so | click on “Yes”, or Y → working | day.text, day.at, day.next_look, day.next_full, needs_yes, done, teams, findings, ai, mode | Tab goes through the controls in reading order; in the list ↑ and ↓ move between the suggestions, Y says yes, N says no, U undoes the row that has the focus in “Done for you”; in the text field these letters only write |
| `vietnamese` | the page opens while this is so | click on “Yes”, or Y → working | day.text, day.at, day.next_look, day.next_full, needs_yes, done, teams, findings, ai, mode | Tab goes through the controls in reading order; in the list ↑ and ↓ move between the suggestions, Y says yes, N says no, U undoes the row that has the focus in “Done for you”; in the text field these letters only write |
| `typed` | a question is typed (from normal) | Enter or click on “Ask” → thinking; the text is deleted → normal | the text that is typed | the focus is in the text field; Enter asks; ↑, ↓, Y, N and U only write here |

### The seventeen kinds

| Kind | State, or why there is none |
|---|---|
| empty | `desk.page.quiet`, `desk.page.first_round` |
| loading | `desk.page.loading` |
| normal | `desk.page.normal` |
| long text | `desk.page.long` |
| Vietnamese text | `desk.page.vietnamese` |
| many | `desk.page.many` |
| too many | `desk.page.many_open` |
| pointer over | `desk.ask.hover`, `desk.done.hover` |
| pressed | `desk.ask.pressed`, `desk.done.pressed` |
| keyboard focus | `desk.ask.focus`, `desk.done.focus`, `desk.page.typed` |
| disabled with its reason | `desk.page.no_right`, `desk.page.offline`, `desk.page.no_ai` |
| at work | `desk.page.running` |
| done | `desk.page.round_ended` |
| failed | `desk.page.load_failed`, `desk.page.round_failed` |
| not connected | `desk.page.offline` |
| changed by somebody else meanwhile | `desk.page.changed` |
| no right to change | `desk.page.no_right` |

### Values

| Element | Size | Padding | Gap | Radius | Colours | Type size, weight, line height | Layer | Cursor | Click area on touch | Tab | Screen reader says | Data field | Changes |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Page of Board AI | width 100%; max-width --width-1280 | 0 | – | --radius-34 | text --ink; ground --page; edge --edge solid --line | --text-15, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | 820 px: radius: --radius-22. 390 px: radius: --radius-22 |
| Head of the page | min-height --size-pop | --space-28 --space-40 | --space-24 | – | text --head-ink; ground --head-bg | --text-15, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | 820 px: padding: --space-20 --space-28. 390 px: size: min-height 0, padding: --space-12 --space-14 --space-20, gap: --space-14 |
| Tab, open | min-height --size-34 | 0 | – | – | text --head-ink; edge colour --head-ink | --text-15, --weight-700, --leading-text | – | default | not clickable | not reached | its words | fixed words | 820 px: size: min-height --size-touch. 390 px: size: min-height --size-touch |
| Tab | min-height --size-34 | 0 | --space-4 | – | text --head-sub; ground transparent; edge 0 solid --line | --text-15, --weight-600, --leading-text | – | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | fixed words | pressed: colours: text --board-ink; ground --tint-pressed; edge 0 solid --line. keyboard focus: outline: --edge-focus solid --focus. off: colours: text --muted; ground transparent; edge 0 solid --line, type: --text-15, --weight-400, --leading-text, cursor: default. 820 px: size: min-height --size-touch. 390 px: size: min-height --size-touch |
| Button | min-height --size-36 | --space-6 --space-16 | --space-6 | --radius-10 | text --head-ink; ground --road-band; edge --edge solid --line; edge colour --road-band | --text-14, --weight-700, --leading-tight | – | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | fixed words | pointer over: colours: text --head-ink; ground --head-line; edge --edge solid --line; edge colour --road-band. pressed: colours: text --head-ink; ground --ai-ring-4; edge --edge solid --line; edge colour --road-band. keyboard focus: outline: --edge-focus solid --focus. off: colours: text --head-sub; ground --head-bg; edge --edge solid --line; edge colour --head-line, cursor: default. 820 px: size: min-height --size-touch. 390 px: size: min-height --size-touch |
| Head, date | – | 0 | – | – | text --head-sub | --text-15, --weight-400, --leading-text | – | default | not clickable | not reached | its words | project.name, day.at, day.next_look, day.next_full | none |
| Head, title | – | 0 | – | – | text --head-ink | --text-42, --weight-800, --leading-tight | – | default | not clickable | not reached | its words | day.text | 820 px: type: --text-27, --weight-800, --leading-tight. 390 px: type: --text-27, --weight-800, --leading-tight |
| Character | width --size-figure; height --size-figure | 0 | – | – | text --head-ink | --text-15, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | 820 px: size: width --size-figure-head; height --size-figure-head. 390 px: size: width --size-84; height --size-84 |
| Page, left column | – | --space-32 --space-32 --space-34 --space-40 | --space-28 | – | text --ink | --text-15, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | 820 px: padding: --space-24 --space-28. 390 px: padding: --space-20 --space-14, gap: --space-20 |
| Card, needs your yes | – | --space-24 | --space-14 | --radius-22 | text --board-ink; ground --ai-need | --text-15, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | 390 px: padding: --space-16 --space-14 |
| Heading of a part | – | 0 | – | – | text --board-ink | --text-22, --weight-800, --leading-tight | – | default | not clickable | not reached | its words | fixed words | none |
| Number beside a heading | – | 0 | – | – | text --board-ink | --text-22, --weight-800, --leading-text | – | default | not clickable | not reached | its words | needs_yes.total, findings.total, done.total | none |
| Suggestion | – | --space-14 0 | --space-12 | --radius-6 | text --board-ink; edge colour --ai-edge | --text-15, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | pointer over: colours: text --board-ink; ground --tint; edge colour --ai-edge |
| Suggestion, question | – | 0 | – | – | text --board-ink | --text-18, --weight-800, --leading-tight | – | default | not clickable | not reached | its words | needs_yes.items[].kind, needs_yes.items[].ticket_id | none |
| Suggestion, ticket | – | 0 | – | – | text --board-ink | --text-14, --weight-700, --leading-text | – | default | not clickable | not reached | its words | ticket.title | none |
| Suggestion, reason | – | 0 | – | – | text --board-ink | --text-15, --weight-400, --leading-text | – | default | not clickable | not reached | its words | needs_yes.items[].reason | none |
| Link | – | 0 | --space-4 | – | text --board-ink; ground transparent; edge 0 solid --line | --text-14, --weight-700, --leading-text | – | pointer | at least 44 × 44 px, 44 px high | in reading order | “Why: Give KAN-162 a higher priority?” | fixed words | pressed: colours: text --board-ink; ground --tint-pressed; edge 0 solid --line. keyboard focus: outline: --edge-focus solid --focus. off: type: --text-14, --weight-400, --leading-text, cursor: default, underline: none. 820 px: size: min-height --size-touch. 390 px: size: min-height --size-touch |
| Change | – | 0 | --space-8 | – | text --board-ink | --text-14, --weight-600, --leading-text | – | default | not clickable | not reached | its words | change.field, change.old, change.new | none |
| Change, old value | – | --space-2 --space-8 | – | --radius-6 | text --board-ink; ground --ai-old | --text-14, --weight-600, --leading-text | – | default | not clickable | not reached | its words | fixed words | none |
| Change, new value | – | --space-2 --space-8 | – | --radius-6 | text --board-ink; ground --note-paper | --text-14, --weight-800, --leading-text | – | default | not clickable | not reached | its words | fixed words | none |
| Button, main | min-height --size-36 | --space-6 --space-16 | --space-6 | --radius-10 | text --on-accent; ground --accent; edge --edge solid --line; edge colour --accent | --text-14, --weight-700, --leading-tight | – | pointer | at least 44 × 44 px, 44 px high | in reading order | “Yes: Give KAN-162 a higher priority?” | fixed words | pointer over: colours: text --on-accent; ground --accent-hover; edge --edge solid --line; edge colour --accent-hover. pressed: colours: text --on-accent; ground --accent-pressed; edge --edge solid --line; edge colour --accent-pressed. keyboard focus: outline: --edge-focus solid --focus. off: colours: text --off-ink; ground --off-bg; edge --edge solid --line; edge colour --line, cursor: default. 820 px: size: min-height --size-touch. 390 px: size: min-height --size-touch |
| Keys | – | 0 | --space-6 | – | text --board-ink | --text-13, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | none |
| Finding | – | --space-14 0 | --space-12 | --radius-6 | text --ink | --text-15, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | pointer over: colours: text --ink; ground --tint |
| Ticket key | – | 0 | – | – | text --ink | --text-13, --weight-400, --leading-text | – | default | not clickable | not reached | its words | findings.items[].ticket_id, done.items[].ticket_id, teams[].ticket_id | none |
| Finding, ticket | – | 0 | – | – | text --ink | --text-15, --weight-700, --leading-text | – | default | not clickable | not reached | its words | findings.items[].title | none |
| Finding, sentence | – | 0 | – | – | text --muted | --text-14, --weight-400, --leading-text | – | default | not clickable | not reached | its words | findings.items[].detail | none |
| Page, right column | – | --space-32 | --space-28 | – | text --ink; ground --surface-quiet | --text-15, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | 820 px: padding: --space-24 --space-28. 390 px: padding: --space-20 --space-14, gap: --space-20 |
| Card, done | – | --space-24 | --space-14 | --radius-22 | text --board-ink; ground --ai-done | --text-15, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | 390 px: padding: --space-16 --space-14 |
| Done row | – | --space-14 0 | --space-12 | --radius-6 | text --board-ink; edge colour --ai-edge | --text-15, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | pointer over: colours: text --board-ink; ground --tint; edge colour --ai-edge |
| Mark, done | width --size-22; height --size-22 | 0 | – | --radius-round | text --tick-ink; ground --tick-bg | --text-15, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | none |
| Done row, what | – | 0 | – | – | text --board-ink | --text-15, --weight-700, --leading-text | – | default | not clickable | not reached | its words | done.items[].kind, done.items[].change | none |
| Done row, ticket and reason | – | 0 | – | – | text --board-ink | --text-14, --weight-400, --leading-text | – | default | not clickable | not reached | its words | done.items[].ticket_id, done.items[].reason | none |
| Card, what an AI says | – | --space-24 | --space-14 | --radius-22 | text --board-ink; ground --ai-says | --text-15, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | 390 px: padding: --space-16 --space-14 |
| Face of an AI | width --size-40; height --size-40 | 0 | – | --radius-round | text --board-ink; ground --ai-frontend | --text-15, --weight-400, --leading-text | – | default | not clickable | not reached | nothing | fixed words | none |
| Answer of a team, who | – | 0 | – | – | text --board-ink | --text-15, --weight-700, --leading-text | – | default | not clickable | not reached | its words | teams[].team, teams[].at, teams[].ticket_id | none |
| Answer of a team, words | – | 0 | – | – | text --board-ink | --text-15, --weight-400, --leading-text | – | default | not clickable | not reached | its words | teams[].answer | none |
| Ask Board AI | – | --space-24 --space-40 | --space-10 | – | text --ink; ground --surface-quiet | --text-15, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | 390 px: padding: --space-20 --space-14 |
| Field | width 100%; min-height --size-touch | --space-6 --space-10 | – | --radius-12 | text --ink; ground transparent; edge --edge solid --line-strong; edge colour transparent | --text-16, --weight-400, --leading-text | – | default | at least 44 × 44 px, 44 px high | in reading order | the words of its label | text | keyboard focus: outline: --edge-focus solid --focus |
| Loading bar | width 80%; height --size-11 | 0 | – | --radius-6 | text --ink; ground --line-soft | --text-15, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | none |
| Line, failed | – | --space-8 --space-10 | --space-8 | --radius-8 | text --bad-ink; ground --bad-bg; edge --edge solid --line; edge colour --bad-line | --text-12, --weight-400, --leading-text | – | default | not clickable | not reached | its words (alert) | fixed words | none |
| Link in a line, failed | – | 0 | --space-4 | – | text --bad-ink; ground transparent; edge 0 solid --line | --text-14, --weight-700, --leading-text | – | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | fixed words | pressed: colours: text --board-ink; ground --tint-pressed; edge 0 solid --line. keyboard focus: outline: --edge-focus solid --focus. off: colours: text --muted; ground transparent; edge 0 solid --line, type: --text-14, --weight-400, --leading-text, cursor: default, underline: none. 820 px: size: min-height --size-touch. 390 px: size: min-height --size-touch |
| Line, needs you | – | --space-8 --space-10 | --space-8 | --radius-8 | text --warn-ink; ground --warn-bg; edge --edge solid --line; edge colour --warn-line | --text-12, --weight-400, --leading-text | – | default | not clickable | not reached | its words (status) | fixed words | none |
| Changed just now | – | 0 | – | – | text --ink | --text-14, --weight-700, --leading-text | – | default | not clickable | not reached | its words (status) | fixed words | none |
| Line, plain | – | --space-8 --space-10 | --space-8 | --radius-8 | text --body; ground --surface-quiet; edge --edge solid --line | --text-12, --weight-400, --leading-text | – | default | not clickable | not reached | its words (status) | fixed words | none |
| Head, sentence | – | 0 | – | – | text --head-sub | --text-17, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | none |
| Link in a line, plain | – | 0 | --space-4 | – | text --body; ground transparent; edge 0 solid --line | --text-14, --weight-700, --leading-text | – | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | fixed words | pressed: colours: text --board-ink; ground --tint-pressed; edge 0 solid --line. keyboard focus: outline: --edge-focus solid --focus. off: colours: text --muted; ground transparent; edge 0 solid --line, type: --text-14, --weight-400, --leading-text, cursor: default, underline: none. 820 px: size: min-height --size-touch. 390 px: size: min-height --size-touch |
| Link in a line, needs you | – | 0 | --space-4 | – | text --warn-ink; ground transparent; edge 0 solid --line | --text-14, --weight-700, --leading-text | – | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | fixed words | pressed: colours: text --board-ink; ground --tint-pressed; edge 0 solid --line. keyboard focus: outline: --edge-focus solid --focus. off: colours: text --muted; ground transparent; edge 0 solid --line, type: --text-14, --weight-400, --leading-text, cursor: default, underline: none. 820 px: size: min-height --size-touch. 390 px: size: min-height --size-touch |

## Part: desk.ask

### States

| State | Enters by | Leaves by | Data | Keyboard |
|---|---|---|---|---|
| `hover` | the pointer is over “Yes” (from desk.page.normal) | the pointer leaves → normal; the pointer presses “Yes” → pressed | needs_yes.items[]: id, kind, ticket_id, reason, change | Tab goes through the controls in reading order; in the list ↑ and ↓ move between the suggestions, Y says yes, N says no, U undoes the row that has the focus in “Done for you”; in the text field these letters only write |
| `pressed` | the pointer presses “Yes” (from hover) | the pointer is let go → working | needs_yes.items[]: id, kind, ticket_id, reason, change | Tab goes through the controls in reading order; in the list ↑ and ↓ move between the suggestions, Y says yes, N says no, U undoes the row that has the focus in “Done for you”; in the text field these letters only write |
| `focus` | Tab or an arrow key leads to “Yes” (from desk.page.normal) | Enter or Y → working; N → refusing; Tab or an arrow key goes on → normal | needs_yes.items[]: id, kind, ticket_id, reason, change | “Yes” of the first suggestion has the focus; Enter or Y says yes, N says no, ↓ goes to the next suggestion |
| `working` | click on “Yes”, or Y (from desk.page.normal); or click on “Yes”, or Y (from desk.page.long); or click on “Yes”, or Y (from desk.page.vietnamese); or the pointer is let go (from pressed); or Enter or Y (from focus); or click on “Yes”, or Y (from done); or click on “Try again” (from failed) | the board has changed the ticket → done; it was the last one → all_done; the request fails → failed; the board refuses the change (4xx with a reason) → refused_by_board; somebody was faster (409) → taken; the ticket no longer fits (state `gone`) → gone | POST …/actions/{id}/yes is on its way | the button keeps the focus |
| `done` | 10 s pass (from desk.page.changed); or the board has changed the ticket (from working); or 10 s pass (from taken); or the page is opened again (from always); or click on “Back to Today” (from suggestion.open.done); or click on “Back to Today” (from suggestion.open.changed_since); or click on “Back to Today” (from suggestion.open.taken) | click on “Undo”, or U → undoing_yes; click on “Yes”, or Y → working | state `done`, decided_by, decided_at | the focus goes to “Yes” of the next suggestion |
| `all_done` | the page opens while this is so; or it was the last one (from working); or click on “Back to Today”, or Enter (from suggestion.open.last_done) | click on “Undo”, or U → undoing_yes | needs_yes.total (0) | the focus goes to “Undo” of the row that came in |
| `refusing` | click on “No”, or N (from desk.page.normal); or N (from focus) | the board has kept the answer → refused; the request fails → failed | POST …/actions/{id}/no is on its way | the button keeps the focus |
| `refused` | the board has kept the answer (from refusing); or click on “Back to Today” (from suggestion.open.refused) | 10 s pass → normal | state `refused` | the focus goes to “Yes” of the next suggestion |
| `failed` | the request fails (from working); or the request fails (from refusing) | click on “Try again” → working | needs_yes.items[]: id, kind, ticket_id, reason, change | the focus goes to “Try again” |
| `refused_by_board` | the board refuses the change (4xx with a reason) (from working) | the next look sees that it no longer fits → gone | the `detail` of the refusal, in the words of the board | the focus goes to “Yes” |
| `taken` | somebody was faster (409) (from working) | 10 s pass → done | 409, decided_by, decided_at | the focus goes to “Yes” of the next suggestion |
| `gone` | the ticket no longer fits (state `gone`) (from working); or the next look sees that it no longer fits (from refused_by_board); or click on “Back to Today” (from suggestion.open.gone) | 10 s pass → normal | state `gone` | the focus goes to “Yes” of the next suggestion |
| `always` | click on “Always do this” (from desk.page.normal) | click on “Change this in Settings” → priority_does; the page is opened again → done | ops.board_ai.may.priority (`does`), state `done` | the focus goes to “Yes” of the next suggestion |
| `start` | the page opens while this is so; or Esc or click on “Not now” (from start_asks) | click on “Yes”, or Y → start_asks | kind `start` | the focus is on the first “Yes” |
| `start_asks` | click on “Yes”, or Y (from start) | Enter or click on “Start the team” → started; Esc or click on “Not now” → start | kind `start`, or `assign` to a team | the focus goes to “Start the team”; Tab stays in the window, Esc closes it |
| `started` | Enter or click on “Start the team” (from start_asks); or Esc or click on “Not now” (from stop_asks) | click on “Undo”, or U → stop_asks | state `done`, the run | the focus goes to “Yes” of the next suggestion |
| `stop_asks` | click on “Undo”, or U (from started); or click on “Undo” (from suggestion.open.started) | Enter or click on “Stop the team” → stopped; Esc or click on “Not now” → started | the run that the Yes started | the focus goes to “Stop the team”; Tab stays in the window, Esc closes it |
| `stopped` | Enter or click on “Stop the team” (from stop_asks) | the page is opened again → normal | state `undone` | the focus goes to “Yes” of the next suggestion |

### The seventeen kinds

| Kind | State, or why there is none |
|---|---|
| empty | `desk.ask.all_done` |
| loading | `desk.page.loading` |
| normal | `desk.page.normal`, `desk.ask.start` |
| long text | `desk.page.long` |
| Vietnamese text | `desk.page.vietnamese` |
| many | `desk.page.many` |
| too many | `desk.page.many_open` |
| pointer over | `desk.ask.hover` |
| pressed | `desk.ask.pressed` |
| keyboard focus | `desk.ask.focus` |
| disabled with its reason | `desk.page.no_right`, `desk.ask.working` |
| at work | `desk.ask.working`, `desk.ask.refusing` |
| done | `desk.ask.done`, `desk.ask.refused`, `desk.ask.started`, `desk.ask.stopped` |
| failed | `desk.ask.failed`, `desk.ask.refused_by_board` |
| not connected | `desk.page.offline` |
| changed by somebody else meanwhile | `desk.ask.taken`, `desk.ask.gone` |
| no right to change | `desk.page.no_right` |

### Values

| Element | Size | Padding | Gap | Radius | Colours | Type size, weight, line height | Layer | Cursor | Click area on touch | Tab | Screen reader says | Data field | Changes |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Page of Board AI | width 100%; max-width --width-1280 | 0 | – | --radius-34 | text --ink; ground --page; edge --edge solid --line | --text-15, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | 820 px: radius: --radius-22. 390 px: radius: --radius-22 |
| Head of the page | min-height --size-pop | --space-28 --space-40 | --space-24 | – | text --head-ink; ground --head-bg | --text-15, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | 820 px: padding: --space-20 --space-28. 390 px: size: min-height 0, padding: --space-12 --space-14 --space-20, gap: --space-14 |
| Tab, open | min-height --size-34 | 0 | – | – | text --head-ink; edge colour --head-ink | --text-15, --weight-700, --leading-text | – | default | not clickable | not reached | its words | fixed words | 820 px: size: min-height --size-touch. 390 px: size: min-height --size-touch |
| Tab | min-height --size-34 | 0 | --space-4 | – | text --head-sub; ground transparent; edge 0 solid --line | --text-15, --weight-600, --leading-text | – | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | fixed words | pressed: colours: text --board-ink; ground --tint-pressed; edge 0 solid --line. keyboard focus: outline: --edge-focus solid --focus. off: colours: text --muted; ground transparent; edge 0 solid --line, type: --text-15, --weight-400, --leading-text, cursor: default. 820 px: size: min-height --size-touch. 390 px: size: min-height --size-touch |
| Button | min-height --size-36 | --space-6 --space-16 | --space-6 | --radius-10 | text --head-ink; ground --road-band; edge --edge solid --line; edge colour --road-band | --text-14, --weight-700, --leading-tight | – | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | fixed words | pointer over: colours: text --head-ink; ground --head-line; edge --edge solid --line; edge colour --road-band. pressed: colours: text --head-ink; ground --ai-ring-4; edge --edge solid --line; edge colour --road-band. keyboard focus: outline: --edge-focus solid --focus. off: colours: text --head-sub; ground --head-bg; edge --edge solid --line; edge colour --head-line, cursor: default. 820 px: size: min-height --size-touch. 390 px: size: min-height --size-touch |
| Head, date | – | 0 | – | – | text --head-sub | --text-15, --weight-400, --leading-text | – | default | not clickable | not reached | its words | project.name, day.at, day.next_look, day.next_full | none |
| Head, title | – | 0 | – | – | text --head-ink | --text-42, --weight-800, --leading-tight | – | default | not clickable | not reached | its words | day.text | 820 px: type: --text-27, --weight-800, --leading-tight. 390 px: type: --text-27, --weight-800, --leading-tight |
| Character | width --size-figure; height --size-figure | 0 | – | – | text --head-ink | --text-15, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | 820 px: size: width --size-figure-head; height --size-figure-head. 390 px: size: width --size-84; height --size-84 |
| Page, left column | – | --space-32 --space-32 --space-34 --space-40 | --space-28 | – | text --ink | --text-15, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | 820 px: padding: --space-24 --space-28. 390 px: padding: --space-20 --space-14, gap: --space-20 |
| Card, needs your yes | – | --space-24 | --space-14 | --radius-22 | text --board-ink; ground --ai-need | --text-15, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | 390 px: padding: --space-16 --space-14 |
| Heading of a part | – | 0 | – | – | text --board-ink | --text-22, --weight-800, --leading-tight | – | default | not clickable | not reached | its words | fixed words | none |
| Number beside a heading | – | 0 | – | – | text --board-ink | --text-22, --weight-800, --leading-text | – | default | not clickable | not reached | its words | needs_yes.total, findings.total, done.total | none |
| Suggestion | – | --space-14 0 | --space-12 | --radius-6 | text --board-ink; edge colour --ai-edge | --text-15, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | pointer over: colours: text --board-ink; ground --tint; edge colour --ai-edge |
| Suggestion, question | – | 0 | – | – | text --board-ink | --text-18, --weight-800, --leading-tight | – | default | not clickable | not reached | its words | needs_yes.items[].kind, needs_yes.items[].ticket_id | none |
| Suggestion, ticket | – | 0 | – | – | text --board-ink | --text-14, --weight-700, --leading-text | – | default | not clickable | not reached | its words | ticket.title | none |
| Suggestion, reason | – | 0 | – | – | text --board-ink | --text-15, --weight-400, --leading-text | – | default | not clickable | not reached | its words | needs_yes.items[].reason | none |
| Link | – | 0 | --space-4 | – | text --board-ink; ground transparent; edge 0 solid --line | --text-14, --weight-700, --leading-text | – | pointer | at least 44 × 44 px, 44 px high | in reading order | “Why: Give KAN-162 a higher priority?” | fixed words | pressed: colours: text --board-ink; ground --tint-pressed; edge 0 solid --line. keyboard focus: outline: --edge-focus solid --focus. off: type: --text-14, --weight-400, --leading-text, cursor: default, underline: none. 820 px: size: min-height --size-touch. 390 px: size: min-height --size-touch |
| Change | – | 0 | --space-8 | – | text --board-ink | --text-14, --weight-600, --leading-text | – | default | not clickable | not reached | its words | change.field, change.old, change.new | none |
| Change, old value | – | --space-2 --space-8 | – | --radius-6 | text --board-ink; ground --ai-old | --text-14, --weight-600, --leading-text | – | default | not clickable | not reached | its words | fixed words | none |
| Change, new value | – | --space-2 --space-8 | – | --radius-6 | text --board-ink; ground --note-paper | --text-14, --weight-800, --leading-text | – | default | not clickable | not reached | its words | fixed words | none |
| Button, main | min-height --size-36 | --space-6 --space-16 | --space-6 | --radius-10 | text --on-accent; ground --accent; edge --edge solid --line; edge colour --accent | --text-14, --weight-700, --leading-tight | – | pointer | at least 44 × 44 px, 44 px high | in reading order | “Yes: Give KAN-162 a higher priority?” | fixed words | pointer over: colours: text --on-accent; ground --accent-hover; edge --edge solid --line; edge colour --accent-hover. pressed: colours: text --on-accent; ground --accent-pressed; edge --edge solid --line; edge colour --accent-pressed. keyboard focus: outline: --edge-focus solid --focus. off: colours: text --off-ink; ground --off-bg; edge --edge solid --line; edge colour --line, cursor: default. 820 px: size: min-height --size-touch. 390 px: size: min-height --size-touch |
| Keys | – | 0 | --space-6 | – | text --board-ink | --text-13, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | none |
| Finding | – | --space-14 0 | --space-12 | --radius-6 | text --ink | --text-15, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | pointer over: colours: text --ink; ground --tint |
| Ticket key | – | 0 | – | – | text --ink | --text-13, --weight-400, --leading-text | – | default | not clickable | not reached | its words | findings.items[].ticket_id, done.items[].ticket_id, teams[].ticket_id | none |
| Finding, ticket | – | 0 | – | – | text --ink | --text-15, --weight-700, --leading-text | – | default | not clickable | not reached | its words | findings.items[].title | none |
| Finding, sentence | – | 0 | – | – | text --muted | --text-14, --weight-400, --leading-text | – | default | not clickable | not reached | its words | findings.items[].detail | none |
| Page, right column | – | --space-32 | --space-28 | – | text --ink; ground --surface-quiet | --text-15, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | 820 px: padding: --space-24 --space-28. 390 px: padding: --space-20 --space-14, gap: --space-20 |
| Card, done | – | --space-24 | --space-14 | --radius-22 | text --board-ink; ground --ai-done | --text-15, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | 390 px: padding: --space-16 --space-14 |
| Done row | – | --space-14 0 | --space-12 | --radius-6 | text --board-ink; edge colour --ai-edge | --text-15, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | pointer over: colours: text --board-ink; ground --tint; edge colour --ai-edge |
| Mark, done | width --size-22; height --size-22 | 0 | – | --radius-round | text --tick-ink; ground --tick-bg | --text-15, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | none |
| Done row, what | – | 0 | – | – | text --board-ink | --text-15, --weight-700, --leading-text | – | default | not clickable | not reached | its words | done.items[].kind, done.items[].change | none |
| Done row, ticket and reason | – | 0 | – | – | text --board-ink | --text-14, --weight-400, --leading-text | – | default | not clickable | not reached | its words | done.items[].ticket_id, done.items[].reason | none |
| Card, what an AI says | – | --space-24 | --space-14 | --radius-22 | text --board-ink; ground --ai-says | --text-15, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | 390 px: padding: --space-16 --space-14 |
| Face of an AI | width --size-40; height --size-40 | 0 | – | --radius-round | text --board-ink; ground --ai-frontend | --text-15, --weight-400, --leading-text | – | default | not clickable | not reached | nothing | fixed words | none |
| Answer of a team, who | – | 0 | – | – | text --board-ink | --text-15, --weight-700, --leading-text | – | default | not clickable | not reached | its words | teams[].team, teams[].at, teams[].ticket_id | none |
| Answer of a team, words | – | 0 | – | – | text --board-ink | --text-15, --weight-400, --leading-text | – | default | not clickable | not reached | its words | teams[].answer | none |
| Ask Board AI | – | --space-24 --space-40 | --space-10 | – | text --ink; ground --surface-quiet | --text-15, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | 390 px: padding: --space-20 --space-14 |
| Field | width 100%; min-height --size-touch | --space-6 --space-10 | – | --radius-12 | text --ink; ground transparent; edge --edge solid --line-strong; edge colour transparent | --text-16, --weight-400, --leading-text | – | default | at least 44 × 44 px, 44 px high | in reading order | the words of its label | text | keyboard focus: outline: --edge-focus solid --focus |
| Changed just now | – | 0 | – | – | text --ink | --text-14, --weight-700, --leading-text | – | default | not clickable | not reached | its words (status) | fixed words | none |
| Suggestion, what went wrong | – | 0 | – | – | text --board-ink | --text-14, --weight-700, --leading-text | – | default | not clickable | not reached | its words (alert) | fixed words | none |
| Line, plain | – | --space-8 --space-10 | --space-8 | --radius-8 | text --body; ground --surface-quiet; edge --edge solid --line | --text-12, --weight-400, --leading-text | – | default | not clickable | not reached | its words (status) | fixed words | none |
| Link in a line, plain | – | 0 | --space-4 | – | text --body; ground transparent; edge 0 solid --line | --text-14, --weight-700, --leading-text | – | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | fixed words | pressed: colours: text --board-ink; ground --tint-pressed; edge 0 solid --line. keyboard focus: outline: --edge-focus solid --focus. off: colours: text --muted; ground transparent; edge 0 solid --line, type: --text-14, --weight-400, --leading-text, cursor: default, underline: none. 820 px: size: min-height --size-touch. 390 px: size: min-height --size-touch |
| Dialog | width --size-dialog; max-width 100% | --space-20 | --space-14 | --radius-12 | text --ink; ground --surface; edge --edge solid --line; shadow --shadow-pop | --text-15, --weight-400, --leading-text | – | default | not clickable | not reached | “Start the Frontend team on KAN-174?” (dialog) | fixed words | none |
| Uses your Claude plan | – | --space-2 --space-8 | – | --radius-round | text --ai-ink; ground --ai-plan | --text-12, --weight-700, --leading-text | – | default | not clickable | not reached | its words | fixed words | none |
| Mark, off | width --size-22; height --size-22 | 0 | – | --radius-round | text --grey-ink; ground --grey-bg | --text-15, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | none |
| Done row, what Undo did | – | 0 | – | – | text --board-ink | --text-14, --weight-700, --leading-text | – | default | not clickable | not reached | its words (status) | fixed words | none |

## Part: desk.done

### States

| State | Enters by | Leaves by | Data | Keyboard |
|---|---|---|---|---|
| `hover` | the pointer is over “Undo” (from desk.page.normal) | the pointer leaves → normal; the pointer presses “Undo” → pressed | done.items[]: id, kind, ticket_id, reason, change, state | Tab goes through the controls in reading order; in the list ↑ and ↓ move between the suggestions, Y says yes, N says no, U undoes the row that has the focus in “Done for you”; in the text field these letters only write |
| `pressed` | the pointer presses “Undo” (from hover) | the pointer is let go → undoing | done.items[]: id, kind, ticket_id, reason, change, state | Tab goes through the controls in reading order; in the list ↑ and ↓ move between the suggestions, Y says yes, N says no, U undoes the row that has the focus in “Done for you”; in the text field these letters only write |
| `focus` | Tab to “Undo” (from desk.page.normal) | Enter or U → undoing; Tab goes on → normal | done.items[]: id, kind, ticket_id, reason, change, state | “Undo” of the first row has the focus; Enter or U undoes it |
| `undoing` | click on “Undo”, or U (from desk.page.normal); or the pointer is let go (from pressed); or Enter or U (from focus); or click on “Try again” (from failed) | the old value is back → undone; it is the third Undo of this kind in 14 days → learned; somebody changed the same field since → changed_since; it is a comment that somebody answered → answered; the request fails → failed | POST …/actions/{id}/undo is on its way | the button keeps the focus |
| `undone` | the old value is back (from undoing) | the page is opened again → normal | state `undone`, undone_at | the focus goes to “Undo” of the next row |
| `undoing_yes` | click on “Undo”, or U (from desk.ask.done); or click on “Undo”, or U (from desk.ask.all_done) | the old value is back → undone_yes | done.items[]: id, kind, ticket_id, reason, change, state | the button keeps the focus |
| `undone_yes` | the old value is back (from undoing_yes); or click on “Back to Today” (from suggestion.open.undone) | the page is opened again → normal | state `undone`; the suggestion does not come back for 30 days | the focus goes to “Undo” of the next row |
| `failed` | the request fails (from undoing) | click on “Try again” → undoing | done.items[]: id, kind, ticket_id, reason, change, state | the focus goes to “Try again” |
| `changed_since` | the page opens while this is so; or somebody changed the same field since (from undoing) | the page is opened again → normal | the member who changed the field | the focus goes to “Undo” of the next row |
| `answered` | the page opens while this is so; or it is a comment that somebody answered (from undoing) | the page is opened again → normal | the comment has an answer | the focus goes to “Undo” of the next row |
| `learned` | it is the third Undo of this kind in 14 days (from undoing) | click on “Change this in Settings” → learned | ops.board_ai.may.tag (`asks`): said once | the focus goes to “Undo” of the next row |

### The seventeen kinds

| Kind | State, or why there is none |
|---|---|
| empty | `desk.page.quiet` |
| loading | `desk.page.loading` |
| normal | `desk.page.normal` |
| long text | `desk.page.long` |
| Vietnamese text | `desk.page.vietnamese` |
| many | none: one round does 10 things at most; the card grows with them |
| too many | none: more than a visit’s worth is in the log, one click away |
| pointer over | `desk.done.hover` |
| pressed | `desk.done.pressed` |
| keyboard focus | `desk.done.focus` |
| disabled with its reason | `desk.page.offline`, `desk.page.no_right` |
| at work | `desk.done.undoing`, `desk.done.undoing_yes` |
| done | `desk.done.undone`, `desk.done.undone_yes`, `desk.done.learned` |
| failed | `desk.done.failed` |
| not connected | `desk.page.offline` |
| changed by somebody else meanwhile | `desk.done.changed_since`, `desk.done.answered` |
| no right to change | `desk.page.no_right` |

### Values

| Element | Size | Padding | Gap | Radius | Colours | Type size, weight, line height | Layer | Cursor | Click area on touch | Tab | Screen reader says | Data field | Changes |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Page of Board AI | width 100%; max-width --width-1280 | 0 | – | --radius-34 | text --ink; ground --page; edge --edge solid --line | --text-15, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | 820 px: radius: --radius-22. 390 px: radius: --radius-22 |
| Head of the page | min-height --size-pop | --space-28 --space-40 | --space-24 | – | text --head-ink; ground --head-bg | --text-15, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | 820 px: padding: --space-20 --space-28. 390 px: size: min-height 0, padding: --space-12 --space-14 --space-20, gap: --space-14 |
| Tab, open | min-height --size-34 | 0 | – | – | text --head-ink; edge colour --head-ink | --text-15, --weight-700, --leading-text | – | default | not clickable | not reached | its words | fixed words | 820 px: size: min-height --size-touch. 390 px: size: min-height --size-touch |
| Tab | min-height --size-34 | 0 | --space-4 | – | text --head-sub; ground transparent; edge 0 solid --line | --text-15, --weight-600, --leading-text | – | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | fixed words | pressed: colours: text --board-ink; ground --tint-pressed; edge 0 solid --line. keyboard focus: outline: --edge-focus solid --focus. off: colours: text --muted; ground transparent; edge 0 solid --line, type: --text-15, --weight-400, --leading-text, cursor: default. 820 px: size: min-height --size-touch. 390 px: size: min-height --size-touch |
| Button | min-height --size-36 | --space-6 --space-16 | --space-6 | --radius-10 | text --head-ink; ground --road-band; edge --edge solid --line; edge colour --road-band | --text-14, --weight-700, --leading-tight | – | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | fixed words | pointer over: colours: text --head-ink; ground --head-line; edge --edge solid --line; edge colour --road-band. pressed: colours: text --head-ink; ground --ai-ring-4; edge --edge solid --line; edge colour --road-band. keyboard focus: outline: --edge-focus solid --focus. off: colours: text --head-sub; ground --head-bg; edge --edge solid --line; edge colour --head-line, cursor: default. 820 px: size: min-height --size-touch. 390 px: size: min-height --size-touch |
| Head, date | – | 0 | – | – | text --head-sub | --text-15, --weight-400, --leading-text | – | default | not clickable | not reached | its words | project.name, day.at, day.next_look, day.next_full | none |
| Head, title | – | 0 | – | – | text --head-ink | --text-42, --weight-800, --leading-tight | – | default | not clickable | not reached | its words | day.text | 820 px: type: --text-27, --weight-800, --leading-tight. 390 px: type: --text-27, --weight-800, --leading-tight |
| Character | width --size-figure; height --size-figure | 0 | – | – | text --head-ink | --text-15, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | 820 px: size: width --size-figure-head; height --size-figure-head. 390 px: size: width --size-84; height --size-84 |
| Page, left column | – | --space-32 --space-32 --space-34 --space-40 | --space-28 | – | text --ink | --text-15, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | 820 px: padding: --space-24 --space-28. 390 px: padding: --space-20 --space-14, gap: --space-20 |
| Card, needs your yes | – | --space-24 | --space-14 | --radius-22 | text --board-ink; ground --ai-need | --text-15, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | 390 px: padding: --space-16 --space-14 |
| Heading of a part | – | 0 | – | – | text --board-ink | --text-22, --weight-800, --leading-tight | – | default | not clickable | not reached | its words | fixed words | none |
| Number beside a heading | – | 0 | – | – | text --board-ink | --text-22, --weight-800, --leading-text | – | default | not clickable | not reached | its words | needs_yes.total, findings.total, done.total | none |
| Suggestion | – | --space-14 0 | --space-12 | --radius-6 | text --board-ink; edge colour --ai-edge | --text-15, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | pointer over: colours: text --board-ink; ground --tint; edge colour --ai-edge |
| Suggestion, question | – | 0 | – | – | text --board-ink | --text-18, --weight-800, --leading-tight | – | default | not clickable | not reached | its words | needs_yes.items[].kind, needs_yes.items[].ticket_id | none |
| Suggestion, ticket | – | 0 | – | – | text --board-ink | --text-14, --weight-700, --leading-text | – | default | not clickable | not reached | its words | ticket.title | none |
| Suggestion, reason | – | 0 | – | – | text --board-ink | --text-15, --weight-400, --leading-text | – | default | not clickable | not reached | its words | needs_yes.items[].reason | none |
| Link | – | 0 | --space-4 | – | text --board-ink; ground transparent; edge 0 solid --line | --text-14, --weight-700, --leading-text | – | pointer | at least 44 × 44 px, 44 px high | in reading order | “Why: Give KAN-162 a higher priority?” | fixed words | pressed: colours: text --board-ink; ground --tint-pressed; edge 0 solid --line. keyboard focus: outline: --edge-focus solid --focus. off: type: --text-14, --weight-400, --leading-text, cursor: default, underline: none. 820 px: size: min-height --size-touch. 390 px: size: min-height --size-touch |
| Change | – | 0 | --space-8 | – | text --board-ink | --text-14, --weight-600, --leading-text | – | default | not clickable | not reached | its words | change.field, change.old, change.new | none |
| Change, old value | – | --space-2 --space-8 | – | --radius-6 | text --board-ink; ground --ai-old | --text-14, --weight-600, --leading-text | – | default | not clickable | not reached | its words | fixed words | none |
| Change, new value | – | --space-2 --space-8 | – | --radius-6 | text --board-ink; ground --note-paper | --text-14, --weight-800, --leading-text | – | default | not clickable | not reached | its words | fixed words | none |
| Button, main | min-height --size-36 | --space-6 --space-16 | --space-6 | --radius-10 | text --on-accent; ground --accent; edge --edge solid --line; edge colour --accent | --text-14, --weight-700, --leading-tight | – | pointer | at least 44 × 44 px, 44 px high | in reading order | “Yes: Give KAN-162 a higher priority?” | fixed words | pointer over: colours: text --on-accent; ground --accent-hover; edge --edge solid --line; edge colour --accent-hover. pressed: colours: text --on-accent; ground --accent-pressed; edge --edge solid --line; edge colour --accent-pressed. keyboard focus: outline: --edge-focus solid --focus. off: colours: text --off-ink; ground --off-bg; edge --edge solid --line; edge colour --line, cursor: default. 820 px: size: min-height --size-touch. 390 px: size: min-height --size-touch |
| Keys | – | 0 | --space-6 | – | text --board-ink | --text-13, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | none |
| Finding | – | --space-14 0 | --space-12 | --radius-6 | text --ink | --text-15, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | pointer over: colours: text --ink; ground --tint |
| Ticket key | – | 0 | – | – | text --ink | --text-13, --weight-400, --leading-text | – | default | not clickable | not reached | its words | findings.items[].ticket_id, done.items[].ticket_id, teams[].ticket_id | none |
| Finding, ticket | – | 0 | – | – | text --ink | --text-15, --weight-700, --leading-text | – | default | not clickable | not reached | its words | findings.items[].title | none |
| Finding, sentence | – | 0 | – | – | text --muted | --text-14, --weight-400, --leading-text | – | default | not clickable | not reached | its words | findings.items[].detail | none |
| Page, right column | – | --space-32 | --space-28 | – | text --ink; ground --surface-quiet | --text-15, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | 820 px: padding: --space-24 --space-28. 390 px: padding: --space-20 --space-14, gap: --space-20 |
| Card, done | – | --space-24 | --space-14 | --radius-22 | text --board-ink; ground --ai-done | --text-15, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | 390 px: padding: --space-16 --space-14 |
| Done row | – | --space-14 0 | --space-12 | --radius-6 | text --board-ink; edge colour --ai-edge | --text-15, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | pointer over: colours: text --board-ink; ground --tint; edge colour --ai-edge |
| Mark, done | width --size-22; height --size-22 | 0 | – | --radius-round | text --tick-ink; ground --tick-bg | --text-15, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | none |
| Done row, what | – | 0 | – | – | text --board-ink | --text-15, --weight-700, --leading-text | – | default | not clickable | not reached | its words | done.items[].kind, done.items[].change | none |
| Done row, ticket and reason | – | 0 | – | – | text --board-ink | --text-14, --weight-400, --leading-text | – | default | not clickable | not reached | its words | done.items[].ticket_id, done.items[].reason | none |
| Card, what an AI says | – | --space-24 | --space-14 | --radius-22 | text --board-ink; ground --ai-says | --text-15, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | 390 px: padding: --space-16 --space-14 |
| Face of an AI | width --size-40; height --size-40 | 0 | – | --radius-round | text --board-ink; ground --ai-frontend | --text-15, --weight-400, --leading-text | – | default | not clickable | not reached | nothing | fixed words | none |
| Answer of a team, who | – | 0 | – | – | text --board-ink | --text-15, --weight-700, --leading-text | – | default | not clickable | not reached | its words | teams[].team, teams[].at, teams[].ticket_id | none |
| Answer of a team, words | – | 0 | – | – | text --board-ink | --text-15, --weight-400, --leading-text | – | default | not clickable | not reached | its words | teams[].answer | none |
| Ask Board AI | – | --space-24 --space-40 | --space-10 | – | text --ink; ground --surface-quiet | --text-15, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | 390 px: padding: --space-20 --space-14 |
| Field | width 100%; min-height --size-touch | --space-6 --space-10 | – | --radius-12 | text --ink; ground transparent; edge --edge solid --line-strong; edge colour transparent | --text-16, --weight-400, --leading-text | – | default | at least 44 × 44 px, 44 px high | in reading order | the words of its label | text | keyboard focus: outline: --edge-focus solid --focus |
| Mark, off | width --size-22; height --size-22 | 0 | – | --radius-round | text --grey-ink; ground --grey-bg | --text-15, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | none |
| Done row, what Undo did | – | 0 | – | – | text --board-ink | --text-14, --weight-700, --leading-text | – | default | not clickable | not reached | its words (status) | fixed words | none |
| Line, plain | – | --space-8 --space-10 | --space-8 | --radius-8 | text --body; ground --surface-quiet; edge --edge solid --line | --text-12, --weight-400, --leading-text | – | default | not clickable | not reached | its words (status) | fixed words | none |
| Link in a line, plain | – | 0 | --space-4 | – | text --body; ground transparent; edge 0 solid --line | --text-14, --weight-700, --leading-text | – | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | fixed words | pressed: colours: text --board-ink; ground --tint-pressed; edge 0 solid --line. keyboard focus: outline: --edge-focus solid --focus. off: colours: text --muted; ground transparent; edge 0 solid --line, type: --text-14, --weight-400, --leading-text, cursor: default, underline: none. 820 px: size: min-height --size-touch. 390 px: size: min-height --size-touch |

## Part: desk.found

### States

| State | Enters by | Leaves by | Data | Keyboard |
|---|---|---|---|---|
| `kinds` | the page opens while this is so; or a look finds more (from desk.page.normal) | the next look finds less → normal | findings.items[].kind: stuck, wip, chain, unassigned, at_risk, priority, ended, question, no_criteria, in this order here; on the page by score | Tab goes through the controls in reading order; in the list ↑ and ↓ move between the suggestions, Y says yes, N says no, U undoes the row that has the focus in “Done for you”; in the text field these letters only write |
| `snooze` | click on “Snooze” (from desk.page.normal) | click on “Until tomorrow”, or Enter → snoozed; Esc or a click beside it → normal | findings.items[]: kind, ticket_id, title, detail, score | the focus goes to the first line of the list; ↑ and ↓ move in it, Enter chooses, Esc closes it |
| `snoozed` | click on “Until tomorrow”, or Enter (from snooze) | 10 s pass → normal | findings.items[]: kind, ticket_id, title, detail, score | the focus goes to “Snooze” of the next row |
| `dismissed` | click on “Dismiss” (from desk.page.normal) | 10 s pass → normal | data.score: it comes back when the score is 10 higher | the focus goes to “Snooze” of the next row |
| `empty` | the page opens while this is so | a look finds something → normal | findings.total (0) | Tab goes through the controls in reading order; in the list ↑ and ↓ move between the suggestions, Y says yes, N says no, U undoes the row that has the focus in “Done for you”; in the text field these letters only write |

### The seventeen kinds

| Kind | State, or why there is none |
|---|---|
| empty | `desk.found.empty` |
| loading | `desk.page.loading` |
| normal | `desk.found.kinds` |
| long text | `desk.page.long` |
| Vietnamese text | `desk.page.vietnamese` |
| many | `desk.found.kinds` |
| too many | none: the list grows with the page, the most urgent stands first |
| pointer over | none: the same button as in desk.done.hover |
| pressed | none: the same button as in desk.done.pressed |
| keyboard focus | `desk.found.snooze`, `desk.found.snoozed` |
| disabled with its reason | `desk.page.offline`, `desk.page.no_right` |
| at work | `desk.page.running` |
| done | `desk.found.snoozed`, `desk.found.dismissed` |
| failed | `desk.page.load_failed` |
| not connected | `desk.page.offline` |
| changed by somebody else meanwhile | `desk.page.changed` |
| no right to change | `desk.page.no_right` |

### Values

| Element | Size | Padding | Gap | Radius | Colours | Type size, weight, line height | Layer | Cursor | Click area on touch | Tab | Screen reader says | Data field | Changes |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Page of Board AI | width 100%; max-width --width-1280 | 0 | – | --radius-34 | text --ink; ground --page; edge --edge solid --line | --text-15, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | 820 px: radius: --radius-22. 390 px: radius: --radius-22 |
| Head of the page | min-height --size-pop | --space-28 --space-40 | --space-24 | – | text --head-ink; ground --head-bg | --text-15, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | 820 px: padding: --space-20 --space-28. 390 px: size: min-height 0, padding: --space-12 --space-14 --space-20, gap: --space-14 |
| Tab, open | min-height --size-34 | 0 | – | – | text --head-ink; edge colour --head-ink | --text-15, --weight-700, --leading-text | – | default | not clickable | not reached | its words | fixed words | 820 px: size: min-height --size-touch. 390 px: size: min-height --size-touch |
| Tab | min-height --size-34 | 0 | --space-4 | – | text --head-sub; ground transparent; edge 0 solid --line | --text-15, --weight-600, --leading-text | – | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | fixed words | pressed: colours: text --board-ink; ground --tint-pressed; edge 0 solid --line. keyboard focus: outline: --edge-focus solid --focus. off: colours: text --muted; ground transparent; edge 0 solid --line, type: --text-15, --weight-400, --leading-text, cursor: default. 820 px: size: min-height --size-touch. 390 px: size: min-height --size-touch |
| Button | min-height --size-36 | --space-6 --space-16 | --space-6 | --radius-10 | text --head-ink; ground --road-band; edge --edge solid --line; edge colour --road-band | --text-14, --weight-700, --leading-tight | – | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | fixed words | pointer over: colours: text --head-ink; ground --head-line; edge --edge solid --line; edge colour --road-band. pressed: colours: text --head-ink; ground --ai-ring-4; edge --edge solid --line; edge colour --road-band. keyboard focus: outline: --edge-focus solid --focus. off: colours: text --head-sub; ground --head-bg; edge --edge solid --line; edge colour --head-line, cursor: default. 820 px: size: min-height --size-touch. 390 px: size: min-height --size-touch |
| Head, date | – | 0 | – | – | text --head-sub | --text-15, --weight-400, --leading-text | – | default | not clickable | not reached | its words | project.name, day.at, day.next_look, day.next_full | none |
| Head, title | – | 0 | – | – | text --head-ink | --text-42, --weight-800, --leading-tight | – | default | not clickable | not reached | its words | day.text | 820 px: type: --text-27, --weight-800, --leading-tight. 390 px: type: --text-27, --weight-800, --leading-tight |
| Character | width --size-figure; height --size-figure | 0 | – | – | text --head-ink | --text-15, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | 820 px: size: width --size-figure-head; height --size-figure-head. 390 px: size: width --size-84; height --size-84 |
| Page, left column | – | --space-32 --space-32 --space-34 --space-40 | --space-28 | – | text --ink | --text-15, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | 820 px: padding: --space-24 --space-28. 390 px: padding: --space-20 --space-14, gap: --space-20 |
| Card, needs your yes | – | --space-24 | --space-14 | --radius-22 | text --board-ink; ground --ai-need | --text-15, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | 390 px: padding: --space-16 --space-14 |
| Heading of a part | – | 0 | – | – | text --board-ink | --text-22, --weight-800, --leading-tight | – | default | not clickable | not reached | its words | fixed words | none |
| Number beside a heading | – | 0 | – | – | text --board-ink | --text-22, --weight-800, --leading-text | – | default | not clickable | not reached | its words | needs_yes.total, findings.total, done.total | none |
| Suggestion | – | --space-14 0 | --space-12 | --radius-6 | text --board-ink; edge colour --ai-edge | --text-15, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | pointer over: colours: text --board-ink; ground --tint; edge colour --ai-edge |
| Suggestion, question | – | 0 | – | – | text --board-ink | --text-18, --weight-800, --leading-tight | – | default | not clickable | not reached | its words | needs_yes.items[].kind, needs_yes.items[].ticket_id | none |
| Suggestion, ticket | – | 0 | – | – | text --board-ink | --text-14, --weight-700, --leading-text | – | default | not clickable | not reached | its words | ticket.title | none |
| Suggestion, reason | – | 0 | – | – | text --board-ink | --text-15, --weight-400, --leading-text | – | default | not clickable | not reached | its words | needs_yes.items[].reason | none |
| Link | – | 0 | --space-4 | – | text --board-ink; ground transparent; edge 0 solid --line | --text-14, --weight-700, --leading-text | – | pointer | at least 44 × 44 px, 44 px high | in reading order | “Why: Give KAN-162 a higher priority?” | fixed words | pressed: colours: text --board-ink; ground --tint-pressed; edge 0 solid --line. keyboard focus: outline: --edge-focus solid --focus. off: type: --text-14, --weight-400, --leading-text, cursor: default, underline: none. 820 px: size: min-height --size-touch. 390 px: size: min-height --size-touch |
| Change | – | 0 | --space-8 | – | text --board-ink | --text-14, --weight-600, --leading-text | – | default | not clickable | not reached | its words | change.field, change.old, change.new | none |
| Change, old value | – | --space-2 --space-8 | – | --radius-6 | text --board-ink; ground --ai-old | --text-14, --weight-600, --leading-text | – | default | not clickable | not reached | its words | fixed words | none |
| Change, new value | – | --space-2 --space-8 | – | --radius-6 | text --board-ink; ground --note-paper | --text-14, --weight-800, --leading-text | – | default | not clickable | not reached | its words | fixed words | none |
| Button, main | min-height --size-36 | --space-6 --space-16 | --space-6 | --radius-10 | text --on-accent; ground --accent; edge --edge solid --line; edge colour --accent | --text-14, --weight-700, --leading-tight | – | pointer | at least 44 × 44 px, 44 px high | in reading order | “Yes: Give KAN-162 a higher priority?” | fixed words | pointer over: colours: text --on-accent; ground --accent-hover; edge --edge solid --line; edge colour --accent-hover. pressed: colours: text --on-accent; ground --accent-pressed; edge --edge solid --line; edge colour --accent-pressed. keyboard focus: outline: --edge-focus solid --focus. off: colours: text --off-ink; ground --off-bg; edge --edge solid --line; edge colour --line, cursor: default. 820 px: size: min-height --size-touch. 390 px: size: min-height --size-touch |
| Keys | – | 0 | --space-6 | – | text --board-ink | --text-13, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | none |
| Finding | – | --space-14 0 | --space-12 | --radius-6 | text --ink | --text-15, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | pointer over: colours: text --ink; ground --tint |
| Ticket key | – | 0 | – | – | text --ink | --text-13, --weight-400, --leading-text | – | default | not clickable | not reached | its words | findings.items[].ticket_id, done.items[].ticket_id, teams[].ticket_id | none |
| Finding, ticket | – | 0 | – | – | text --ink | --text-15, --weight-700, --leading-text | – | default | not clickable | not reached | its words | findings.items[].title | none |
| Finding, sentence | – | 0 | – | – | text --muted | --text-14, --weight-400, --leading-text | – | default | not clickable | not reached | its words | findings.items[].detail | none |
| Page, right column | – | --space-32 | --space-28 | – | text --ink; ground --surface-quiet | --text-15, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | 820 px: padding: --space-24 --space-28. 390 px: padding: --space-20 --space-14, gap: --space-20 |
| Card, done | – | --space-24 | --space-14 | --radius-22 | text --board-ink; ground --ai-done | --text-15, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | 390 px: padding: --space-16 --space-14 |
| Done row | – | --space-14 0 | --space-12 | --radius-6 | text --board-ink; edge colour --ai-edge | --text-15, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | pointer over: colours: text --board-ink; ground --tint; edge colour --ai-edge |
| Mark, done | width --size-22; height --size-22 | 0 | – | --radius-round | text --tick-ink; ground --tick-bg | --text-15, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | none |
| Done row, what | – | 0 | – | – | text --board-ink | --text-15, --weight-700, --leading-text | – | default | not clickable | not reached | its words | done.items[].kind, done.items[].change | none |
| Done row, ticket and reason | – | 0 | – | – | text --board-ink | --text-14, --weight-400, --leading-text | – | default | not clickable | not reached | its words | done.items[].ticket_id, done.items[].reason | none |
| Card, what an AI says | – | --space-24 | --space-14 | --radius-22 | text --board-ink; ground --ai-says | --text-15, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | 390 px: padding: --space-16 --space-14 |
| Face of an AI | width --size-40; height --size-40 | 0 | – | --radius-round | text --board-ink; ground --ai-frontend | --text-15, --weight-400, --leading-text | – | default | not clickable | not reached | nothing | fixed words | none |
| Answer of a team, who | – | 0 | – | – | text --board-ink | --text-15, --weight-700, --leading-text | – | default | not clickable | not reached | its words | teams[].team, teams[].at, teams[].ticket_id | none |
| Answer of a team, words | – | 0 | – | – | text --board-ink | --text-15, --weight-400, --leading-text | – | default | not clickable | not reached | its words | teams[].answer | none |
| Ask Board AI | – | --space-24 --space-40 | --space-10 | – | text --ink; ground --surface-quiet | --text-15, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | 390 px: padding: --space-20 --space-14 |
| Field | width 100%; min-height --size-touch | --space-6 --space-10 | – | --radius-12 | text --ink; ground transparent; edge --edge solid --line-strong; edge colour transparent | --text-16, --weight-400, --leading-text | – | default | at least 44 × 44 px, 44 px high | in reading order | the words of its label | text | keyboard focus: outline: --edge-focus solid --focus |
| List button | min-height --size-36 | --space-6 --space-16 | --space-6 | --radius-10 | text --ink; ground --surface; edge --edge solid --line; edge colour --line-strong | --text-14, --weight-700, --leading-tight | – | pointer | at least 44 × 44 px, 44 px high | in reading order | “Snooze Keep the width of a column: Snooze” | fixed words | pointer over: colours: text --ink; ground --tint; edge --edge solid --line; edge colour --line-strong. pressed: colours: text --ink; ground --tint-pressed; edge --edge solid --line; edge colour --line-strong. keyboard focus: outline: --edge-focus solid --focus. off: colours: text --off-ink; ground --off-bg; edge --edge solid --line; edge colour --line, cursor: default. 820 px: size: min-height --size-touch. 390 px: size: min-height --size-touch |
| List that opens | width --size-menu | --space-4 | – | --radius-12 | text --ink; ground --surface; edge --edge solid --line; shadow --shadow-pop | --text-12, --weight-400, --leading-text | --layer-menu | default | not clickable | not reached | its words (menu) | fixed words | none |
| Changed just now | – | 0 | – | – | text --ink | --text-14, --weight-700, --leading-text | – | default | not clickable | not reached | its words (status) | fixed words | none |

## Part: desk.panel

### States

| State | Enters by | Leaves by | Data | Keyboard |
|---|---|---|---|---|
| `suggestion` | the page opens while this is so; or click on “Back” (from settings) | click on “Settings” of the panel → settings | as the desk; the settings are `ops.board_ai` | Tab goes through the controls in reading order |
| `settings` | the page opens while this is so; or click on “Settings” of the panel (from suggestion) | click on “Back” → suggestion | as the desk; the settings are `ops.board_ai` | Tab goes through the controls in reading order |

### The seventeen kinds

| Kind | State, or why there is none |
|---|---|
| empty | none: the panel of 5.12 until C5; it uses the parts of the desk and of aisettings with their 390 px values, whose states are drawn there |
| loading | none: the panel of 5.12 until C5; it uses the parts of the desk and of aisettings with their 390 px values, whose states are drawn there |
| normal | `desk.panel.suggestion`, `desk.panel.settings` |
| long text | none: the panel of 5.12 until C5; it uses the parts of the desk and of aisettings with their 390 px values, whose states are drawn there |
| Vietnamese text | none: the panel of 5.12 until C5; it uses the parts of the desk and of aisettings with their 390 px values, whose states are drawn there |
| many | none: the panel of 5.12 until C5; it uses the parts of the desk and of aisettings with their 390 px values, whose states are drawn there |
| too many | none: the panel of 5.12 until C5; it uses the parts of the desk and of aisettings with their 390 px values, whose states are drawn there |
| pointer over | none: the panel of 5.12 until C5; it uses the parts of the desk and of aisettings with their 390 px values, whose states are drawn there |
| pressed | none: the panel of 5.12 until C5; it uses the parts of the desk and of aisettings with their 390 px values, whose states are drawn there |
| keyboard focus | none: the panel of 5.12 until C5; it uses the parts of the desk and of aisettings with their 390 px values, whose states are drawn there |
| disabled with its reason | `desk.panel.settings` |
| at work | none: the panel of 5.12 until C5; it uses the parts of the desk and of aisettings with their 390 px values, whose states are drawn there |
| done | none: the panel of 5.12 until C5; it uses the parts of the desk and of aisettings with their 390 px values, whose states are drawn there |
| failed | none: the panel of 5.12 until C5; it uses the parts of the desk and of aisettings with their 390 px values, whose states are drawn there |
| not connected | none: the panel of 5.12 until C5; it uses the parts of the desk and of aisettings with their 390 px values, whose states are drawn there |
| changed by somebody else meanwhile | none: the panel of 5.12 until C5; it uses the parts of the desk and of aisettings with their 390 px values, whose states are drawn there |
| no right to change | none: the panel of 5.12 until C5; it uses the parts of the desk and of aisettings with their 390 px values, whose states are drawn there |

### Values

| Element | Size | Padding | Gap | Radius | Colours | Type size, weight, line height | Layer | Cursor | Click area on touch | Tab | Screen reader says | Data field | Changes |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Panel Board health | width 100%; max-width --width-390 | 0 | – | --radius-34 | text --ink; ground --page; edge --edge solid --line | --text-15, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | 820 px: radius: --radius-22. 390 px: radius: --radius-22 |
| Heading of a part | – | 0 | – | – | text --ink | --text-22, --weight-800, --leading-tight | – | default | not clickable | not reached | its words | fixed words | none |
| Card, needs your yes | – | --space-16 --space-14 | --space-14 | --radius-22 | text --board-ink; ground --ai-need | --text-15, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | none |
| Number beside a heading | – | 0 | – | – | text --board-ink | --text-22, --weight-800, --leading-text | – | default | not clickable | not reached | its words | fixed words | none |
| Suggestion | – | --space-14 0 | --space-12 | --radius-6 | text --board-ink; edge colour --ai-edge | --text-15, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | pointer over: colours: text --board-ink; ground --tint; edge colour --ai-edge |
| Suggestion, question | – | 0 | – | – | text --board-ink | --text-18, --weight-800, --leading-tight | – | default | not clickable | not reached | its words | needs_yes.items[].kind, needs_yes.items[].ticket_id | none |
| Suggestion, ticket | – | 0 | – | – | text --board-ink | --text-14, --weight-700, --leading-text | – | default | not clickable | not reached | its words | ticket.title | none |
| Suggestion, reason | – | 0 | – | – | text --board-ink | --text-15, --weight-400, --leading-text | – | default | not clickable | not reached | its words | needs_yes.items[].reason | none |
| Link | – | 0 | --space-4 | – | text --board-ink; ground transparent; edge 0 solid --line | --text-14, --weight-700, --leading-text | – | pointer | at least 44 × 44 px, 44 px high | in reading order | “Why: Give KAN-162 a higher priority?” | fixed words | pressed: colours: text --board-ink; ground --tint-pressed; edge 0 solid --line. keyboard focus: outline: --edge-focus solid --focus. off: type: --text-14, --weight-400, --leading-text, cursor: default, underline: none. 820 px: size: min-height --size-touch. 390 px: size: min-height --size-touch |
| Change | – | 0 | --space-8 | – | text --board-ink | --text-14, --weight-600, --leading-text | – | default | not clickable | not reached | its words | change.field, change.old, change.new | none |
| Change, old value | – | --space-2 --space-8 | – | --radius-6 | text --board-ink; ground --ai-old | --text-14, --weight-600, --leading-text | – | default | not clickable | not reached | its words | fixed words | none |
| Change, new value | – | --space-2 --space-8 | – | --radius-6 | text --board-ink; ground --note-paper | --text-14, --weight-800, --leading-text | – | default | not clickable | not reached | its words | fixed words | none |
| Button, main | min-height --size-36 | --space-6 --space-16 | --space-6 | --radius-10 | text --on-accent; ground --accent; edge --edge solid --line; edge colour --accent | --text-14, --weight-700, --leading-tight | – | pointer | at least 44 × 44 px, 44 px high | in reading order | “Yes: Give KAN-162 a higher priority?” | fixed words | pointer over: colours: text --on-accent; ground --accent-hover; edge --edge solid --line; edge colour --accent-hover. pressed: colours: text --on-accent; ground --accent-pressed; edge --edge solid --line; edge colour --accent-pressed. keyboard focus: outline: --edge-focus solid --focus. off: colours: text --off-ink; ground --off-bg; edge --edge solid --line; edge colour --line, cursor: default. 820 px: size: min-height --size-touch. 390 px: size: min-height --size-touch |
| Button | min-height --size-36 | --space-6 --space-16 | --space-6 | --radius-10 | text --ink; ground --surface; edge --edge solid --line | --text-14, --weight-700, --leading-tight | – | pointer | at least 44 × 44 px, 44 px high | in reading order | “No: Give KAN-162 a higher priority?” | fixed words | pointer over: colours: text --ink; ground --tint; edge --edge solid --line. pressed: colours: text --ink; ground --tint-pressed; edge --edge solid --line. keyboard focus: outline: --edge-focus solid --focus. off: colours: text --off-ink; ground --off-bg; edge --edge solid --line; edge colour --line, cursor: default. 820 px: size: min-height --size-touch. 390 px: size: min-height --size-touch |
| Card, done | – | --space-16 --space-14 | --space-14 | --radius-22 | text --board-ink; ground --ai-done | --text-15, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | none |
| Done row | – | --space-14 0 | --space-12 | --radius-6 | text --board-ink; edge colour --ai-edge | --text-15, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | pointer over: colours: text --board-ink; ground --tint; edge colour --ai-edge |
| Mark, done | width --size-22; height --size-22 | 0 | – | --radius-round | text --tick-ink; ground --tick-bg | --text-15, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | none |
| Done row, what | – | 0 | – | – | text --board-ink | --text-15, --weight-700, --leading-text | – | default | not clickable | not reached | its words | done.items[].kind, done.items[].change | none |
| Done row, ticket and reason | – | 0 | – | – | text --board-ink | --text-14, --weight-400, --leading-text | – | default | not clickable | not reached | its words | done.items[].ticket_id, done.items[].reason | none |
| Ticket key | – | 0 | – | – | text --board-ink | --text-13, --weight-400, --leading-text | – | default | not clickable | not reached | its words | done.items[].ticket_id | none |
| Setting | – | --space-14 0 | --space-12 | --radius-6 | text --ink | --text-15, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | pointer over: colours: text --ink; ground --tint |
| Setting, name | – | 0 | – | – | text --ink | --text-15, --weight-700, --leading-text | – | default | not clickable | not reached | its words | fixed words | none |
| Setting, what it does | – | 0 | – | – | text --muted | --text-14, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | none |
| Uses your Claude plan | – | --space-2 --space-8 | – | --radius-round | text --ai-ink; ground --ai-plan | --text-12, --weight-700, --leading-text | – | default | not clickable | not reached | its words | fixed words | none |
| Switch | min-height --size-28 | 0 | – | --radius-round | text --ink; ground transparent; edge 0 solid transparent | --text-15, --weight-400, --leading-text | – | pointer | at least 44 × 44 px, 44 px high | in reading order | “Let AI help with the round” (switch) | fixed words | keyboard focus: outline: --edge-focus solid --focus. off: cursor: default. 820 px: size: min-height --size-touch. 390 px: size: min-height --size-touch |
| Three choices | – | --space-3 | – | --radius-10 | text --ink; ground --ai-seg | --text-15, --weight-400, --leading-text | – | default | not clickable | not reached | “Add a tag” (radiogroup) | fixed words | none |
| A choice of three | min-height --size-30 | 0 | – | --radius-8 | text --ink; ground transparent; edge 0 solid transparent | --text-13, --weight-600, --leading-text | – | pointer | at least 44 × 44 px, 44 px high | in reading order | its words (radio) | fixed words | pointer over: colours: text --ink; ground --tint; edge 0 solid transparent. keyboard focus: outline: --edge-focus solid --focus. off: colours: text --muted; ground transparent; edge 0 solid transparent, type: --text-13, --weight-400, --leading-text, cursor: default. 820 px: size: min-height --size-touch. 390 px: size: min-height --size-touch |

## Part: desk.note

### States

| State | Enters by | Leaves by | Data | Keyboard |
|---|---|---|---|---|
| `normal` | the page opens while this is so; or the pointer leaves (from hover); or Tab goes on (from focus) | click on the note → normal; the pointer is over the note → hover; Tab to the note → focus | the notification `morning_note`: the block of A9 when a release changed, and the block of Board AI from day.text | Tab leads to the note; Enter opens the desk |
| `hover` | the pointer is over the note (from normal) | the pointer leaves → normal; the pointer presses the note → pressed | the notification `morning_note`: the block of A9 when a release changed, and the block of Board AI from day.text | Tab leads to the note; Enter opens the desk |
| `pressed` | the pointer presses the note (from hover) | the pointer is let go → normal | the notification `morning_note`: the block of A9 when a release changed, and the block of Board AI from day.text | Tab leads to the note; Enter opens the desk |
| `focus` | Tab to the note (from normal) | Enter → normal; Tab goes on → normal | the notification `morning_note`: the block of A9 when a release changed, and the block of Board AI from day.text | the note has the focus; Enter opens the desk |
| `alone` | the page opens while this is so | click on the note → normal | no release changed: only the block of Board AI | Tab leads to the note; Enter opens the desk |
| `one` | the page opens while this is so | click on the note → normal | day.text with one of each | Tab leads to the note; Enter opens the desk |
| `nothing_needed` | the page opens while this is so | click on the note → normal | needs_yes.total (0), done.total (2) | Tab leads to the note; Enter opens the desk |
| `request` | the page opens while this is so | click on the note → normal | board_request.last_result, after the three sentences | Tab leads to the note; Enter opens the desk |

### The seventeen kinds

| Kind | State, or why there is none |
|---|---|
| empty | none: with nothing new since the last round no note is sent; without a time in Settings none either |
| loading | none: a notification is there whole or not at all |
| normal | `desk.note.normal`, `desk.note.alone` |
| long text | none: the three sentences are the board’s own and short; a request’s result wraps as in desk.note.request |
| Vietnamese text | `desk.note.request` |
| many | none: one note a morning |
| too many | none: one note a morning |
| pointer over | `desk.note.hover` |
| pressed | `desk.note.pressed` |
| keyboard focus | `desk.note.focus` |
| disabled with its reason | none: it is one link, always on |
| at work | none: it is written after the round ended |
| done | `desk.note.nothing_needed` |
| failed | none: a round that failed is said on the desk and on the chip, not in a note |
| not connected | none: the bell’s own line, as today |
| changed by somebody else meanwhile | none: the note keeps what was true at its time; the desk shows what is true now |
| no right to change | none: it only opens the desk, which says it |

### Values

| Element | Size | Padding | Gap | Radius | Colours | Type size, weight, line height | Layer | Cursor | Click area on touch | Tab | Screen reader says | Data field | Changes |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Window | width 100%; max-width --size-column | 0 | – | --radius-12 | text --ink; ground --surface; edge --edge solid --line | --text-13, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | none |
| Window, inside | – | --space-16 --space-20 | --space-12 | – | text --ink | --text-13, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | 390 px: padding: --space-14 --space-12 |
| Morning note | width 100% | --space-16 --space-20 | --space-14 | --radius-16 | text --ink; ground --surface; edge --edge solid --line | --text-15, --weight-400, --leading-text | – | pointer | at least 44 × 44 px, grows with its text | in reading order | its words | fixed words | pointer over: colours: text --ink; ground --tint; edge --edge solid --line. pressed: colours: text --ink; ground --tint-pressed; edge --edge solid --line. keyboard focus: outline: --edge-focus solid --focus |
| Morning note, head | – | 0 | – | – | text --muted | --text-13, --weight-700, --leading-text | – | pointer | not clickable | not reached | its words | notification.created_at, team.name | none |
| Morning note, line | – | 0 | – | – | text --ink | --text-15, --weight-400, --leading-text | – | pointer | not clickable | not reached | its words | release_ticket.state, ai_question.answer | none |

## Part: desk.chip

### States

| State | Enters by | Leaves by | Data | Keyboard |
|---|---|---|---|---|
| `normal` | the page opens while this is so; or the pointer leaves (from hover); or Tab goes on (from focus); or 10 s pass (from toast) | click on the chip → normal; the pointer is over the chip → hover; Tab to the chip → focus; a full round starts → running | needs_yes.total (the number; no number at 0) | Tab leads to the chip; Enter opens the desk |
| `hover` | the pointer is over the chip (from normal) | the pointer leaves → normal; the pointer presses the chip → pressed | needs_yes.total, day.next_look, the last row of `rounds` | Tab leads to the chip; Enter opens the desk |
| `pressed` | the pointer presses the chip (from hover) | the pointer is let go → normal | needs_yes.total, day.next_look, the last row of `rounds` | Tab leads to the chip; Enter opens the desk |
| `focus` | Tab to the chip (from normal) | Enter → normal; Tab goes on → normal | needs_yes.total, day.next_look, the last row of `rounds` | the chip has the focus; Enter opens the desk |
| `quiet` | the page opens while this is so; or the round ends, nothing was found (from running) | click on the chip → quiet | needs_yes.total, day.next_look, the last row of `rounds` | Tab leads to the chip; Enter opens the desk |
| `running` | the page opens while this is so; or a full round starts (from normal) | the round ends with something new → toast; the round ends, nothing was found → quiet; the AI part fails → failed | needs_yes.total, day.next_look, the last row of `rounds` | Tab leads to the chip; Enter opens the desk |
| `failed` | the page opens while this is so; or the AI part fails (from running) | click on the chip → round_failed | the last row of `rounds`: error | Tab leads to the chip; Enter opens the desk |
| `off` | the page opens while this is so | click on the chip → not_here | mode (`off`): “Not here” was chosen | Tab leads to the chip; Enter opens the desk |
| `toast` | the round ends with something new (from running) | click on “Open” → normal; 10 s pass → normal | after a full round only; a look shows no toast | Tab leads to the chip; Enter opens the desk |

### The seventeen kinds

| Kind | State, or why there is none |
|---|---|
| empty | `desk.chip.quiet` |
| loading | none: the chip shows its name until the numbers are there |
| normal | `desk.chip.normal` |
| long text | none: its words are fixed |
| Vietnamese text | none: the words of the app are English |
| many | none: the number is at most 20 |
| too many | none: the number is at most 20 |
| pointer over | `desk.chip.hover` |
| pressed | `desk.chip.pressed` |
| keyboard focus | `desk.chip.focus` |
| disabled with its reason | `desk.chip.off` |
| at work | `desk.chip.running` |
| done | `desk.chip.toast` |
| failed | `desk.chip.failed` |
| not connected | none: the sidebar says it for the whole app, as today |
| changed by somebody else meanwhile | none: the number is simply the new one |
| no right to change | none: it only opens the desk, which says it |

### Values

| Element | Size | Padding | Gap | Radius | Colours | Type size, weight, line height | Layer | Cursor | Click area on touch | Tab | Screen reader says | Data field | Changes |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Window | width 100%; max-width --size-column | 0 | – | --radius-12 | text --ink; ground --surface; edge --edge solid --line | --text-13, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | none |
| Window, inside | – | --space-16 --space-20 | --space-12 | – | text --ink | --text-13, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | 390 px: padding: --space-14 --space-12 |
| Chip in the sidebar | min-height --size-36 | --space-4 --space-12 | --space-8 | --radius-10 | text --ink; ground --surface; edge --edge solid --line | --text-13, --weight-600, --leading-text | – | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | needs_yes.total, findings.total | pointer over: colours: text --ink; ground --tint; edge --edge solid --line. pressed: colours: text --ink; ground --tint-pressed; edge --edge solid --line. keyboard focus: outline: --edge-focus solid --focus. 820 px: size: min-height --size-touch. 390 px: size: min-height --size-touch |
| Toast | max-width --size-chat | --space-12 --space-14 | --space-12 | --radius-10 | text --ink; ground --surface; edge --edge solid --warn-line; shadow --shadow-pop | --text-13, --weight-400, --leading-text | --layer-menu | default | not clickable | not reached | its words (status) | fixed words | none |
| Link | – | 0 | --space-4 | – | text --accent; ground transparent; edge 0 solid --line | --text-12, --weight-600, --leading-text | – | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | fixed words | pointer over: colours: text --accent-hover; ground transparent; edge 0 solid --line. pressed: colours: text --accent-pressed; ground transparent; edge 0 solid --line. keyboard focus: outline: --edge-focus solid --focus. 820 px: size: min-height --size-touch. 390 px: size: min-height --size-touch |
