# The release page (A10b)

Built by #500 (A10b). Board: `AutoRelease`.

How to read this page: open `releasepage.html` in a browser, no server or network needed; `releasepage.html?state=<id>` shows one state. `README.md` says how the pages, the lists and the names fit together, and what wins when two texts differ. The tables below are read from the page itself, so the page and its table cannot differ.

## Decided here

| What | Decided | The other choice, and why not |
|---|---|---|
| The drawing of the road | Stones on a stepped band, with the flag of the app’s icons; it wraps with more than 20 tickets, and on a phone already with about ten | The smooth ribbon and the filled flag on a pole of `AutoRelease`: a drawing of its own, which the app may draw with the same places |
| Look of the page | The team’s own colours and heading type (Bricolage Grotesque, added under `fonts/`), from the board; the body type is the app’s Plus Jakarta Sans, which the board uses too. Windows, settings and cards keep the app’s look | The whole page in the app’s colours: it would not be the approved board |
| Sizes of the board | Rounded to the steps of `tokens.css`, no half pixels | The board’s exact half pixels: a second scale |
| Characters on the board | The avatars the app has today | The drawn characters: they come with story B |
| “Sent back twice.” | “Three tries did not do it.” | #497: the third failed try sets a ticket aside |
| “Leave it for 5.13” | “Leave it for later” | The next version is not known here |
| “Accept as it is” | “Accept anyway” | Two names for one action |
| Pause and Stop | In the head of the page, where the release is running | Only on the plain list (A6): the page is where one looks |
| A ticket at work on this page | Its step in words, with no turning ring | A ring on every row: the page is read, not watched |
| On a phone | The set-aside card comes first, then the road and the tickets, then the rest of the right column | The right column after the list: the one thing that needs the person is below every row |
| Forty tickets | A finished group is one line that opens | All rows: the page would be four screens long |
| A long goal | Three lines, then “Show all” (#500) | The whole text: it pushes the road off the screen |
| A release that rests or waits | The words of the driver (`drive.release.*`) stand above the list | Silence: the road stands still and nothing says why |
| Which page a release has | Draft: Goal, then Plan. Running and later: this page | All three at once |
| Answering on the set-aside card | It is the question of the set-aside ticket, so it waits ten seconds with “Undo”, as in Needs you. “Accept anyway” has its own window and needs no countdown | At once, as the row buttons of A6 do: one question would behave in two ways |
| The road | Sorted by state: in, at work, set aside, waiting, moved out, as the board draws it | The order of the list: the board’s road would not be it |
| The demo pictures before the last pass | The pictures the tickets have already: the first screenshot among a joined ticket’s test case proofs (`test_case.proof_file`), for the first three joined tickets that have one, in the order they joined. A ticket whose proofs hold no picture shows none, so fewer than three may show. “The last pass takes them again” (#499: one for each ticket), and looking at them counts after it | Only the first ticket’s picture: the board shows three. No picture until the pass: the early demo of #500 would have nothing to show |
| “Release notes are written” while tickets are at work | It can be ticked, as the board draws it: the writer drafts as tickets join | Only after the last pass |
| Links and focus | Links are the text colour with an underline; focus is the app’s ring | The board’s blue links and orange rings: less contrast on the cream ground, and a second focus style |
| What the board does not draw in the head | The chip of the release’s state, “Pause”, “Stop”, “Add ticket” and “Close” | The plain list alone: the page is where one looks |

## Rules

- The road has one stone for each ticket, sorted by state. A screen reader reads the count above it, not the stones.
- The state words of a ticket: “In”, “Waiting”, “Moved out” and, set aside, “Set aside, needs you”. At work, the first that applies: “Waits for your answer”; “The usage limit is reached”; else the role of the run at work with the ticked sub-tasks (“Security, 4 of 6”; the reviewer says “Review, round 2”); else “At work, try 1 of 3” or “At work, one more try”. “Checking” and “Joining, you accepted it” (in a paused release “You accepted it”) are as in `release.row.*`. All of these have the “at work” stone, and “checking” is counted on its own (#494).
- “In, you accepted it” stays. “In, shown to you Monday” is written from the day you opened the ticket’s picture: the weekday within the last six days, else the date as `README.md` writes it.
- A moved-out ticket counts in “of 11” and in its group’s total (“2 of 3, 1 moved out”). In a closed release the count says “7 of 11 in, 4 not in it”.
- More than 30 tickets: every finished group (each ticket in or moved out) is one line that opens; a group with anything left stays open.
- The chip in the head is the release’s state. While it rests or waits, the driver’s chip and line stand above the list (`drive.release.usage`, `.week`, `.waiting`). “Nothing else can start” shows only when every ticket left waits for you.
- The set-aside card: the reason is the first line and the list of `release.md`, “Why a ticket is set aside”. The line “At 14:28 it goes on…” shows only while that question has a time: not while the release is paused (the clock stands), not after Stop, without the team’s note or after a conflict. While paused, “Try once more” and “Accept anyway” are off (“The release is paused”) and “Leave it for later” works. The cards that say what happened stay until the page is loaded again.
- A waiting ticket is moved out, and a moved-out one tried once more, in the ticket’s window, which its title opens.
- “Asked you” are the questions a person answered, “chose for you” the ones that took the suggestion because nobody answered. An open question is in neither.
- Pause, Stop, Add ticket and Close do what `drive.md` and `release.md` draw: the same windows, over this page.
- The right column is, from the top: a set-aside ticket, the list before Go, how often you were asked, the choices, Go. The pictures stand under the tickets on the left.
- Every state of Go (`go.*`) is this page, with A10a’s parts in their places: the list in the right column, “Seen” under the pictures, the lines, the field of “Not yet” and the buttons where “Go” stands, windows over the page. `go.*` draws the parts before this page exists; a changed choice is drawn in `rules.mark.*`.
- The road is drawn as the board draws it: it winds, the stones lie on it and the flag stands at its end. With more than 20 tickets it wraps into rows, and on a phone already with about ten.

## What the page needs from the server beyond the ticket

All of it is server work, with Rust tests in the crates that own it.

- In `GET /api/releases/{key}`, for each ticket: the role of the run at work, its sub-tasks ticked and in all, its picture if it has one, and when you opened that picture.
- For the release: the two question counts with their questions and answers.
- A notification “First part is ready to look at”, sent once for a release, when its first ticket joins and has a picture.

## Before and after

No screen of today changes: the page is new. A click on a release opens it from “Running” on, at the address and in the place of the plain list of A6 (`release.html`). The list stays for a draft, for a release without a ticket and for one made without a goal (before A7a).

<!-- made by check.mjs --write: do not edit below -->

## Part: releasepage.page

### States

| State | Enters by | Leaves by | Data | Keyboard |
|---|---|---|---|---|
| `running` | the page opens while this is so; or click on the note (from rules.note.one) | the usage goes above what you keep → rests; every ticket left waits for your answer → waiting; every ticket is in or moved out → ready; click on “Pause” → paused; a ticket is checked or has to wait → conditions; click on “Stop” → stop_ask; click on “Add ticket” → add; click on “Close” → close; click on a picture → open | release, release tickets by story, before-go, ai_question (defaulted), test case pictures | Tab: the head, each group and its tickets, then the right column from the top |
| `conditions` | the page opens while this is so; or a ticket is checked or has to wait (from running) | the tickets go on → running | release, release tickets by story, before-go, ai_question (defaulted), test case pictures | Tab: the head, each group and its tickets, then the right column from the top |
| `ready` | the page opens while this is so; or every ticket is in or moved out (from running) | click on “Go, release 5.12” → confirm; a ticket is added → running; click on “Add ticket” → add; click on “Close” → close; “Go” was confirmed and the pull request is open → handed_over | release, release tickets by story, before-go, ai_question (defaulted), test case pictures | Tab: the head, each group and its tickets, then the right column from the top |
| `handed_over` | the page opens while this is so; or “Go” was confirmed and the pull request is open (from ready) | the pull request is merged → released | release, release tickets by story, before-go, ai_question (defaulted), test case pictures | Tab: the head, each group and its tickets, then the right column from the top |
| `released` | the page opens while this is so; or the pull request is merged (from handed_over) | none: released is the last state of a release (table of #494) | release, release tickets by story, before-go, ai_question (defaulted), test case pictures | Tab: the tickets and the pictures; nothing changes anything |
| `paused` | the page opens while this is so; or click on “Pause” (from running) | click on “Go on” → running | release, release tickets by story, before-go, ai_question (defaulted), test case pictures | Tab: the head, each group and its tickets, then the right column from the top |
| `closed` | the page opens while this is so | none: closed is a last state of a release (table of #494) | release, release tickets by story, before-go, ai_question (defaulted), test case pictures | Tab: the tickets; nothing changes anything |
| `one` | the page opens while this is so | the ticket joins → ready | release, release tickets by story, before-go, ai_question (defaulted), test case pictures | Tab: the head, each group and its tickets, then the right column from the top |
| `rests` | the page opens while this is so; or the usage goes above what you keep (from running) | the limit opens again → running; click on “Change what you keep” → normal | release, release tickets by story, before-go, ai_question (defaulted), test case pictures | Tab: the head, each group and its tickets, then the right column from the top |
| `waiting` | the page opens while this is so; or every ticket left waits for your answer (from running) | the question is answered → running; click on “Answer” → both | release, release tickets by story, before-go, ai_question (defaulted), test case pictures | Tab: the head, each group and its tickets, then the right column from the top |
| `many` | the page opens while this is so; or click on the group again (from many_open_stay) | click on the folded group “Moving the old filters” → many_open; click on the folded group “Stay after a reload” → many_open_stay | release, release tickets by story, before-go, ai_question (defaulted), test case pictures | Tab: the head, each group and its tickets, then the right column from the top |
| `many_open_stay` | click on the folded group “Stay after a reload” (from many) | click on the group again → many | release, release tickets by story, before-go, ai_question (defaulted), test case pictures | Tab: the head, each group and its tickets, then the right column from the top |
| `many_open` | click on the folded group “Moving the old filters” (from many) | click on the group again → many | release, release tickets by story, before-go, ai_question (defaulted), test case pictures | Tab: the head, each group and its tickets, then the right column from the top |
| `no_story` | the page opens while this is so | every ticket is in or moved out → ready | release, release tickets by story, before-go, ai_question (defaulted), test case pictures | Tab: the head, each group and its tickets, then the right column from the top |
| `no_aside` | the page opens while this is so; or it joins (from releasepage.aside.again) | a ticket is set aside → running | release, release tickets by story, before-go, ai_question (defaulted), test case pictures | Tab: the head, each group and its tickets, then the right column from the top |
| `long` | the page opens while this is so; or click on “Show less” (from long_open) | click on “Show all” → long_open | release, release tickets by story, before-go, ai_question (defaulted), test case pictures | Tab: the head, each group and its tickets, then the right column from the top |
| `long_open` | click on “Show all” (from long) | click on “Show less” → long | release, release tickets by story, before-go, ai_question (defaulted), test case pictures | Tab: the head, each group and its tickets, then the right column from the top |
| `vietnamese` | the page opens while this is so | every ticket is in or moved out → ready | release, release tickets by story, before-go, ai_question (defaulted), test case pictures | Tab: the head, each group and its tickets, then the right column from the top |
| `loading` | the page opens while this is so; or click on “Try again” (from load_failed) | the release arrives → running; the request fails → load_failed | release, release tickets by story, before-go, ai_question (defaulted), test case pictures | nothing to reach |
| `load_failed` | the request fails (from loading) | click on “Try again” → loading | release, release tickets by story, before-go, ai_question (defaulted), test case pictures | the focus goes to “Try again” |
| `offline` | the page opens while this is so | the connection is back → running | release, release tickets by story, before-go, ai_question (defaulted), test case pictures | Tab: the head, each group and its tickets, then the right column from the top |
| `changed` | the page opens while this is so | 10 s pass → running | release, release tickets by story, before-go, ai_question (defaulted), test case pictures | Tab: the head, each group and its tickets, then the right column from the top |
| `no_right` | the page opens while this is so | the right is given → running | release, release tickets by story, before-go, ai_question (defaulted), test case pictures | Tab: the tickets and the pictures |

### The seventeen kinds

| Kind | State, or why there is none |
|---|---|
| empty | none: a release without a ticket shows the plain list: release.list.empty |
| loading | `releasepage.page.loading` |
| normal | `releasepage.page.running` |
| long text | `releasepage.page.long` |
| Vietnamese text | `releasepage.page.vietnamese` |
| many | `releasepage.page.ready` |
| too many | `releasepage.page.many` |
| pointer over | none: a ticket row is the row of the list: release.row.hover |
| pressed | none: see release.row.pressed |
| keyboard focus | none: see release.row.focus |
| disabled with its reason | `releasepage.page.no_right`, `releasepage.page.offline` |
| at work | `releasepage.page.running` |
| done | `releasepage.page.released` |
| failed | `releasepage.page.load_failed` |
| not connected | `releasepage.page.offline` |
| changed by somebody else meanwhile | `releasepage.page.changed` |
| no right to change | `releasepage.page.no_right` |

### Values

| Element | Size | Padding | Gap | Radius | Colours | Type size, weight, line height | Layer | Cursor | Click area on touch | Tab | Screen reader says | Data field | Changes |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Page of the team | width 100%; max-width --size-board | 0 | – | --radius-34 | text --ink; ground --page; edge --edge solid --line | --text-15, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | 820 px: radius: --radius-22. 390 px: radius: --radius-22 |
| Head of the release page | – | --space-28 --space-40 | --space-24 | – | text --head-ink; ground --head-bg | --text-15, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | 390 px: padding: --space-20 --space-14 |
| Link | – | 0 | --space-4 | – | text --head-ink; ground transparent; edge 0 solid --line | --text-14, --weight-600, --leading-text | – | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | fixed words | keyboard focus: outline: --edge-focus solid --focus. off: colours: text --muted; ground transparent; edge 0 solid --line, type: --text-14, --weight-400, --leading-text, cursor: default, underline: none. 820 px: size: min-height --size-touch. 390 px: size: min-height --size-touch |
| Page of a release, open | min-height --size-34 | 0 | – | – | text --head-ink; edge colour --head-ink | --text-15, --weight-700, --leading-text | – | default | not clickable | not reached | its words | fixed words | 820 px: size: min-height --size-touch. 390 px: size: min-height --size-touch |
| Release, second line | – | 0 | – | – | text --head-sub | --text-16, --weight-400, --leading-text | – | default | not clickable | not reached | its words | release.version, release.branch | none |
| Chip, at work | min-height --size-24 | --space-2 --space-8 | --space-4 | --radius-round | text --work-ink; ground --work-bg; edge --edge solid transparent | --text-12, --weight-700, --leading-tight | – | default | not clickable | not reached | its words | release.state, ai_account_state.limited_until | none |
| Goal, sentence on the release page | max-width --size-column | 0 | – | – | text --head-ink | --text-17, --weight-400, --leading-text | – | default | not clickable | not reached | its words | release.goal | none |
| Button | min-height --size-34 | --space-6 --space-14 | --space-6 | --radius-8 | text --ink; ground --surface; edge --edge solid --line | --text-13, --weight-600, --leading-tight | – | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | fixed words | pointer over: colours: text --ink; ground --tint; edge --edge solid --line. pressed: colours: text --ink; ground --tint-pressed; edge --edge solid --line. keyboard focus: outline: --edge-focus solid --focus. off: colours: text --off-ink; ground --off-bg; edge --edge solid --line; edge colour --line, cursor: default. 820 px: size: min-height --size-touch. 390 px: size: min-height --size-touch |
| Road to the release | – | --space-16 --space-20 | --space-28 | --radius-22 | text --head-ink | --text-15, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | none |
| Release, count | – | 0 | – | – | text --head-ink | --text-15, --weight-700, --leading-text | – | default | not clickable | not reached | its words | release_ticket.state | none |
| Avatar of an AI, small | width --size-24; height --size-24 | 0 | – | --radius-6 | text --team-frontend; ground --team-frontend-bg | --text-15, --weight-400, --leading-text | – | default | not clickable | not reached | nothing | fixed words | none |
| Page, left column | – | --space-34 --space-40 | --space-24 | – | text --ink | --text-15, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | 820 px: padding: --space-24 --space-28. 390 px: padding: --space-20 --space-14, gap: --space-16 |
| Group of a story | – | 0 | – | – | text --ink | --text-15, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | none |
| Ticket on the release page | min-height --size-40 | --space-4 0 | --space-4 --space-10 | – | text --ink | --text-15, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | none |
| Ticket, key | – | 0 | – | – | text --muted | --text-11, --weight-400, --leading-text | – | default | not clickable | not reached | its words | ticket.id | none |
| Ticket title | – | 0 | --space-4 | – | text --ink; ground transparent; edge 0 solid --line | --text-13, --weight-700, --leading-text | – | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | ticket.title | pointer over: underline: underline. pressed: colours: text --accent-pressed; ground transparent; edge 0 solid --line. keyboard focus: outline: --edge-focus solid --focus. off: colours: text --muted; ground transparent; edge 0 solid --line, type: --text-13, --weight-400, --leading-text, cursor: default. 820 px: size: min-height --size-touch. 390 px: size: min-height --size-touch |
| State of a ticket in the list | – | 0 | – | – | text --muted | --text-13, --weight-400, --leading-text | – | default | not clickable | not reached | its words | release_ticket.state | none |
| Pictures for the demo | – | 0 | --space-10 | – | text --ink | --text-15, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | none |
| Picture | min-height --size-128 | --space-12 | --space-6 | --radius-16 | text --picture-ink; ground transparent; edge --edge-focus dashed --line-dashed | --text-13, --weight-400, --leading-text | – | pointer | at least 44 × 44 px, grows with its text | in reading order | its words | test_case.proof_file, ticket.title | pointer over: colours: text --picture-ink; ground --tint; edge --edge-focus dashed --line-dashed. pressed: colours: text --picture-ink; ground --tint-pressed; edge --edge-focus dashed --line-dashed. keyboard focus: outline: --edge-focus solid --focus |
| Page, right column | – | --space-32 --space-34 | --space-20 | – | text --ink; ground --surface-quiet | --text-15, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | 820 px: padding: --space-24 --space-28. 390 px: padding: --space-20 --space-14, gap: --space-16 |
| Card of a set aside ticket | – | --space-20 | --space-10 | --radius-24 | text --need-ink; ground --need-bg | --text-15, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | none |
| Avatar of an AI | width --size-30; height --size-30 | 0 | – | --radius-8 | text --team-frontend; ground --team-frontend-bg | --text-15, --weight-400, --leading-text | – | default | not clickable | not reached | nothing | fixed words | none |
| Button, main | min-height --size-34 | --space-6 --space-14 | --space-6 | --radius-8 | text --head-ink; ground --stone-ink; edge --edge solid --line; edge colour --head-ink | --text-13, --weight-600, --leading-tight | – | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | fixed words | keyboard focus: outline: --edge-focus solid --focus. off: colours: text --off-ink; ground --off-bg; edge --edge solid --line; edge colour --line, cursor: default, underline: none. 820 px: size: min-height --size-touch. 390 px: size: min-height --size-touch |
| Before it goes out | – | 0 | --space-10 | – | text --ink | --text-15, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | none |
| Before it goes out, head | – | 0 | – | – | text --ink | --text-22, --weight-800, --leading-tight | – | default | not clickable | not reached | its words | fixed words | none |
| Line of the list, done | – | --space-8 0 | --space-12 | – | text --ink | --text-15, --weight-400, --leading-text | – | default | not clickable | not reached | its words | before-go.lines[].ok | none |
| Line of the list, words | – | 0 | – | – | text --ink | --text-15, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | none |
| Line of the list, open | – | --space-8 0 | --space-12 | – | text --ink | --text-15, --weight-400, --leading-text | – | default | not clickable | not reached | its words | before-go.lines[].ok | none |
| Line of the list, what is missing | – | 0 | – | – | text --muted | --text-13, --weight-400, --leading-text | – | default | not clickable | not reached | its words | before-go.lines[].text | none |
| Questions, count | – | 0 | --space-4 | – | text --accent; ground transparent; edge 0 solid --line | --text-12, --weight-600, --leading-text | – | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | ai_question.answered_by | pointer over: colours: text --accent-hover; ground transparent; edge 0 solid --line. pressed: colours: text --accent-pressed; ground transparent; edge 0 solid --line. keyboard focus: outline: --edge-focus solid --focus. off: colours: text --muted; ground transparent; edge 0 solid --line, type: --text-12, --weight-400, --leading-text, cursor: default, underline: none. 820 px: size: min-height --size-touch. 390 px: size: min-height --size-touch |
| Chosen for you | – | 0 | --space-10 | – | text --ink | --text-15, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | none |
| A choice | – | --space-8 0 | --space-12 | – | text --ink | --text-15, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | none |
| A choice, words | – | 0 | – | – | text --ink | --text-15, --weight-700, --leading-text | – | default | not clickable | not reached | its words | ai_question.answer | none |
| A choice, tickets | – | 0 | – | – | text --muted | --text-13, --weight-400, --leading-text | – | default | not clickable | not reached | its words | ai_question.ticket_id, ticket.blocked_by | none |
| Go and Not yet | – | 0 | --space-8 | – | text --ink | --text-15, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | none |
| Button, big | min-height --size-56 | --space-10 --space-24 | --space-6 | --radius-16 | text --on-accent; ground --accent; edge --edge solid --line; edge colour --accent | --text-19, --weight-800, --leading-tight | – | pointer | at least 44 × 44 px, 56 px high | in reading order | its words | fixed words | pointer over: colours: text --on-accent; ground --accent-hover; edge --edge solid --line; edge colour --accent-hover. pressed: colours: text --on-accent; ground --accent-pressed; edge --edge solid --line; edge colour --accent-pressed. keyboard focus: outline: --edge-focus solid --focus. off: colours: text --off-ink; ground --off-bg; edge --edge solid --line; edge colour --line, cursor: default |
| Button, big second | min-height --size-56 | --space-10 --space-24 | --space-6 | --radius-16 | text --ink; ground --surface; edge --edge solid --line | --text-19, --weight-800, --leading-tight | – | pointer | at least 44 × 44 px, 56 px high | in reading order | its words | fixed words | pointer over: colours: text --ink; ground --tint; edge --edge solid --line. pressed: colours: text --ink; ground --tint-pressed; edge --edge solid --line. keyboard focus: outline: --edge-focus solid --focus. off: colours: text --off-ink; ground --off-bg; edge --edge solid --line; edge colour --line, cursor: default |
| Line under Go | – | 0 | – | – | text --muted | --text-13, --weight-400, --leading-text | – | default | not clickable | not reached | its words | release.handover, release.branch, project.base_branch | none |
| Chip, done | min-height --size-24 | --space-2 --space-8 | --space-4 | --radius-round | text --ok-ink; ground --ok-bg; edge --edge solid transparent | --text-12, --weight-700, --leading-tight | – | default | not clickable | not reached | its words | release.state | none |
| Chip, needs you | min-height --size-24 | --space-2 --space-8 | --space-4 | --radius-round | text --warn-ink; ground --warn-bg; edge --edge solid transparent | --text-12, --weight-700, --leading-tight | – | default | not clickable | not reached | its words | release.state, ai_question.state | none |
| Line, needs you | – | --space-8 --space-10 | --space-8 | --radius-8 | text --warn-ink; ground --warn-bg; edge --edge solid --line; edge colour --warn-line | --text-12, --weight-400, --leading-text | – | default | not clickable | not reached | its words (status) | fixed words | none |
| Chip, nothing yet | min-height --size-24 | --space-2 --space-8 | --space-4 | --radius-round | text --grey-ink; ground --grey-bg; edge --edge solid transparent | --text-12, --weight-700, --leading-tight | – | default | not clickable | not reached | its words | release.state | none |
| Line, plain | – | --space-8 --space-10 | --space-8 | --radius-8 | text --body; ground --surface-quiet; edge --edge solid --line | --text-12, --weight-400, --leading-text | – | default | not clickable | not reached | its words (status) | fixed words | none |
| Link in a line, needs you | – | 0 | --space-4 | – | text --warn-ink; ground transparent; edge 0 solid --line | --text-12, --weight-600, --leading-text | – | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | fixed words | keyboard focus: outline: --edge-focus solid --focus. off: colours: text --muted; ground transparent; edge 0 solid --line, type: --text-12, --weight-400, --leading-text, cursor: default, underline: none. 820 px: size: min-height --size-touch. 390 px: size: min-height --size-touch |
| Head of a folded group | width 100%; min-height --size-40 | --space-6 0 | --space-12 | – | text --ink; ground transparent; edge 0 solid transparent | --text-19, --weight-800, --leading-text | – | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | fixed words | keyboard focus: outline: --edge-focus solid --focus. 820 px: size: width 100%; min-height --size-touch. 390 px: size: width 100%; min-height --size-touch |
| Loading bar | width 80%; height --size-11 | 0 | – | --radius-6 | text --ink; ground --line-soft | --text-15, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | none |
| Line, failed | – | --space-8 --space-10 | --space-8 | --radius-8 | text --bad-ink; ground --bad-bg; edge --edge solid --line; edge colour --bad-line | --text-12, --weight-400, --leading-text | – | default | not clickable | not reached | its words (alert) | fixed words | none |
| Link in a line, failed | – | 0 | --space-4 | – | text --bad-ink; ground transparent; edge 0 solid --line | --text-12, --weight-600, --leading-text | – | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | fixed words | keyboard focus: outline: --edge-focus solid --focus. off: colours: text --muted; ground transparent; edge 0 solid --line, type: --text-12, --weight-400, --leading-text, cursor: default, underline: none. 820 px: size: min-height --size-touch. 390 px: size: min-height --size-touch |

## Part: releasepage.aside

### States

| State | Enters by | Leaves by | Data | Keyboard |
|---|---|---|---|---|
| `card` | the page opens while this is so; or click on “Undo” (from answering) | click on “Leave it for later” or “Try once more” → answering; click on “Accept anyway” → accept; another try cannot be started → failed_try; accepting fails → failed_accept | release_ticket.state, release_ticket.reason, release_ticket.attempts | Tab: Leave it for later, Try once more, Accept anyway |
| `answering` | click on “Leave it for later” or “Try once more” (from card) | 10 s pass, “Leave it for later” was picked → sending; 10 s pass, “Try once more” was picked → again; click on “Undo” → card; another try cannot be started → failed_try | release_ticket.state, release_ticket.reason, release_ticket.attempts | the focus is on “Undo” |
| `sending` | 10 s pass, “Leave it for later” was picked (from answering) | the board moves it out → left; moving fails → failed | release_ticket.state, release_ticket.reason, release_ticket.attempts | the focus stays on the button |
| `left` | the board moves it out (from sending) | click on “Try once more” → back | release_ticket.state, release_ticket.reason, release_ticket.attempts | the focus goes to “Try once more” |
| `back` | click on “Try once more” (from left) | its run starts → again | release_ticket.state, release_ticket.reason, release_ticket.attempts | the focus goes to the heading |
| `again` | 10 s pass, “Try once more” was picked (from answering) | it is set aside again → card_again; it joins → no_aside | release_ticket.state, release_ticket.reason, release_ticket.attempts | the focus goes to the heading |
| `card_again` | it is set aside again (from again) | click on “Leave it for later” or “Try once more” → answering | release_ticket.state, release_ticket.reason, release_ticket.attempts | Tab: Leave it for later, Try once more, Accept anyway |
| `failed_try` | another try cannot be started (from card) | click on “Try again” → again; click on “Leave it for later” or “Try once more” → answering; click on “Accept anyway” → accept | release_ticket.state, release_ticket.reason, release_ticket.attempts | the focus goes to “Try again” |
| `failed_accept` | accepting fails (from card) | click on “Try again” or “Accept anyway” → accept; click on “Leave it for later” or “Try once more” → answering | release_ticket.state, release_ticket.reason, release_ticket.attempts | the focus goes to “Try again” |
| `stopped` | the page opens while this is so | click on “Leave it for later” or “Try once more” → answering | release_ticket.state, release_ticket.reason, release_ticket.attempts | Tab: Leave it for later, Try once more, Accept anyway |
| `no_note` | the page opens while this is so | click on “Leave it for later” or “Try once more” → answering | release_ticket.state, release_ticket.reason, release_ticket.attempts | Tab: Leave it for later, Try once more, Accept anyway |
| `conflict` | the page opens while this is so | click on “Leave it for later” or “Try once more” → answering | release_ticket.state, release_ticket.reason, release_ticket.attempts | Tab: Leave it for later, Try once more |
| `failed` | moving fails (from sending) | click on “Try again” → sending; click on “Leave it for later” or “Try once more” → answering; click on “Accept anyway” → accept | release_ticket.state, release_ticket.reason, release_ticket.attempts | the focus goes to “Try again” |
| `two` | the page opens while this is so | click on “Leave it for later” → answering | release_ticket.state, release_ticket.reason, release_ticket.attempts | Tab: Leave it for later, Try once more, Accept anyway |

### The seventeen kinds

| Kind | State, or why there is none |
|---|---|
| empty | none: without a ticket set aside there is no card: releasepage.page.no_aside |
| loading | none: it comes with the page |
| normal | `releasepage.aside.card` |
| long text | none: a long note wraps |
| Vietnamese text | none: see releasepage.page.vietnamese |
| many | `releasepage.aside.two` |
| too many | none: one card for each ticket set aside |
| pointer over | none: its buttons are the button of the app: checks.panel.button_hover |
| pressed | none: its buttons are the button of the app: checks.panel.button_pressed |
| keyboard focus | none: its buttons are the button of the app: checks.panel.button_focus |
| disabled with its reason | none: without the right the card has no buttons: releasepage.page.no_right |
| at work | `releasepage.aside.answering`, `releasepage.aside.sending`, `releasepage.aside.again` |
| done | `releasepage.aside.left`, `releasepage.aside.back` |
| failed | `releasepage.aside.failed`, `releasepage.aside.failed_try`, `releasepage.aside.failed_accept` |
| not connected | none: the page says it: releasepage.page.offline |
| changed by somebody else meanwhile | none: the card goes and the list says it: releasepage.page.changed |
| no right to change | none: without the right the card has no buttons: releasepage.page.no_right |

### Values

| Element | Size | Padding | Gap | Radius | Colours | Type size, weight, line height | Layer | Cursor | Click area on touch | Tab | Screen reader says | Data field | Changes |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Page of the team | width 100%; max-width --size-column | 0 | – | --radius-34 | text --ink; ground --page; edge --edge solid --line | --text-15, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | 820 px: radius: --radius-22. 390 px: radius: --radius-22 |
| Page, left column | – | --space-34 --space-40 | --space-24 | – | text --ink | --text-15, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | 820 px: padding: --space-24 --space-28. 390 px: padding: --space-20 --space-14, gap: --space-16 |
| Card of a set aside ticket | – | --space-20 | --space-10 | --radius-24 | text --need-ink; ground --need-bg | --text-15, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | none |
| Avatar of an AI | width --size-30; height --size-30 | 0 | – | --radius-8 | text --team-frontend; ground --team-frontend-bg | --text-15, --weight-400, --leading-text | – | default | not clickable | not reached | nothing | fixed words | none |
| Button, main | min-height --size-34 | --space-6 --space-14 | --space-6 | --radius-8 | text --head-ink; ground --stone-ink; edge --edge solid --line; edge colour --head-ink | --text-13, --weight-600, --leading-tight | – | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | fixed words | keyboard focus: outline: --edge-focus solid --focus. off: colours: text --off-ink; ground --off-bg; edge --edge solid --line; edge colour --line, cursor: default, underline: none. 820 px: size: min-height --size-touch. 390 px: size: min-height --size-touch |
| Button | min-height --size-34 | --space-6 --space-14 | --space-6 | --radius-8 | text --stone-ink; ground --head-ink; edge --edge solid --line; edge colour --head-ink | --text-13, --weight-600, --leading-tight | – | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | fixed words | keyboard focus: outline: --edge-focus solid --focus. off: colours: text --off-ink; ground --off-bg; edge --edge solid --line; edge colour --line, cursor: default, underline: none. 820 px: size: min-height --size-touch. 390 px: size: min-height --size-touch |
| Ten seconds | – | 0 | --space-10 | – | text --need-ink | --text-14, --weight-600, --leading-text | – | default | not clickable | not reached | its words | fixed words | none |
| Ten seconds, line | – | 0 | – | – | text --need-ink | --text-12, --weight-600, --leading-text | – | default | not clickable | not reached | its words (status) | question.undo_until | none |
| Line, failed | – | --space-8 --space-10 | --space-8 | --radius-8 | text --bad-ink; ground --bad-bg; edge --edge solid --line; edge colour --bad-line | --text-12, --weight-400, --leading-text | – | default | not clickable | not reached | its words (alert) | fixed words | none |
| Link | – | 0 | --space-4 | – | text --need-ink; ground transparent; edge 0 solid --line | --text-12, --weight-600, --leading-text | – | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | fixed words | keyboard focus: outline: --edge-focus solid --focus. off: colours: text --muted; ground transparent; edge 0 solid --line, type: --text-12, --weight-400, --leading-text, cursor: default, underline: none. 820 px: size: min-height --size-touch. 390 px: size: min-height --size-touch |

## Part: releasepage.choices

### States

| State | Enters by | Leaves by | Data | Keyboard |
|---|---|---|---|---|
| `line` | the page opens while this is so; or Esc or click on the line (from open) | click on the line → open | ai_question (count by release: asked, defaulted), ai_question.answer | Tab: the line; Enter opens the list, Esc closes it |
| `open` | click on the line (from line) | Esc or click on the line → line | ai_question (count by release: asked, defaulted), ai_question.answer | the focus stays on the line; Esc closes the list |
| `never` | the page opens while this is so | a question takes its suggestion → line | ai_question (count by release: asked, defaulted), ai_question.answer | Tab: the line; Enter opens the list, Esc closes it |

### The seventeen kinds

| Kind | State, or why there is none |
|---|---|
| empty | `releasepage.choices.never` |
| loading | none: it comes with the page |
| normal | `releasepage.choices.line` |
| long text | none: a long question wraps |
| Vietnamese text | none: see releasepage.page.vietnamese |
| many | `releasepage.choices.open` |
| too many | none: the list grows with the page |
| pointer over | none: it is a link of the app: checks.panel.button_hover |
| pressed | none: see checks.panel.button_pressed |
| keyboard focus | none: see checks.panel.button_focus |
| disabled with its reason | none: it can always be opened |
| at work | none: nothing runs |
| done | `releasepage.choices.open` |
| failed | none: it comes with the page |
| not connected | none: the page says it: releasepage.page.offline |
| changed by somebody else meanwhile | none: the count is simply the new one: releasepage.page.changed |
| no right to change | none: it only shows |

### Values

| Element | Size | Padding | Gap | Radius | Colours | Type size, weight, line height | Layer | Cursor | Click area on touch | Tab | Screen reader says | Data field | Changes |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Page of the team | width 100%; max-width --size-column | 0 | – | --radius-34 | text --ink; ground --page; edge --edge solid --line | --text-15, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | 820 px: radius: --radius-22. 390 px: radius: --radius-22 |
| Page, left column | – | --space-34 --space-40 | --space-24 | – | text --ink | --text-15, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | 820 px: padding: --space-24 --space-28. 390 px: padding: --space-20 --space-14, gap: --space-16 |
| Questions, count | – | 0 | --space-4 | – | text --accent; ground transparent; edge 0 solid --line | --text-12, --weight-600, --leading-text | – | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | ai_question.answered_by | pointer over: colours: text --accent-hover; ground transparent; edge 0 solid --line. pressed: colours: text --accent-pressed; ground transparent; edge 0 solid --line. keyboard focus: outline: --edge-focus solid --focus. off: colours: text --muted; ground transparent; edge 0 solid --line, type: --text-12, --weight-400, --leading-text, cursor: default, underline: none. 820 px: size: min-height --size-touch. 390 px: size: min-height --size-touch |

## Part: releasepage.first

### States

| State | Enters by | Leaves by | Data | Keyboard |
|---|---|---|---|---|
| `notice` | the page opens while this is so | click on the notification → picture | notification, release.title, ticket.title, test_case.proof_file | Tab: the notification; Enter opens the page at its picture |
| `picture` | click on the notification (from notice) | click on the picture → open | notification, release.title, ticket.title, test_case.proof_file | the focus is on the picture of that ticket |
| `no_picture` | the page opens while this is so | click on “Open the ticket” → in | notification, release.title, ticket.title, test_case.proof_file | Tab: “Open the ticket” |

### The seventeen kinds

| Kind | State, or why there is none |
|---|---|
| empty | none: it is sent only when a ticket joined |
| loading | none: it is a notification of the bell |
| normal | `releasepage.first.notice` |
| long text | none: a long title wraps |
| Vietnamese text | none: the title is the ticket’s |
| many | none: it is sent once for a release |
| too many | none: it is sent once for a release |
| pointer over | none: it is a notification of the bell |
| pressed | none: see the bell |
| keyboard focus | none: see the bell |
| disabled with its reason | none: it only opens the page |
| at work | none: nothing runs |
| done | `releasepage.first.picture` |
| failed | none: it is stored, the bell shows it |
| not connected | none: the bell says it |
| changed by somebody else meanwhile | none: it is not changed after it is sent |
| no right to change | none: it changes nothing |

### Values

| Element | Size | Padding | Gap | Radius | Colours | Type size, weight, line height | Layer | Cursor | Click area on touch | Tab | Screen reader says | Data field | Changes |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Page of the team | width 100%; max-width --size-column | 0 | – | --radius-34 | text --ink; ground --page; edge --edge solid --line | --text-15, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | 820 px: radius: --radius-22. 390 px: radius: --radius-22 |
| Page, left column | – | --space-34 --space-40 | --space-24 | – | text --ink | --text-15, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | 820 px: padding: --space-24 --space-28. 390 px: padding: --space-20 --space-14, gap: --space-16 |
| Notification | width 100%; max-width --size-chat | --space-14 --space-16 | --space-12 | --radius-16 | text --ink; ground --surface; edge --edge solid --line; shadow --shadow-pop | --text-14, --weight-400, --leading-text | – | pointer | at least 44 × 44 px, grows with its text | in reading order | its words | notification.title, notification.body | keyboard focus: outline: --edge-focus solid --focus |
| Pictures for the demo | – | 0 | --space-10 | – | text --ink | --text-15, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | none |
| Picture | min-height --size-128 | --space-12 | --space-6 | --radius-16 | text --picture-ink; ground transparent; edge --edge-focus dashed --line-dashed | --text-13, --weight-400, --leading-text | – | pointer | at least 44 × 44 px, grows with its text | in reading order | its words | test_case.proof_file, ticket.title | pointer over: colours: text --picture-ink; ground --tint; edge --edge-focus dashed --line-dashed. pressed: colours: text --picture-ink; ground --tint-pressed; edge --edge-focus dashed --line-dashed. keyboard focus: outline: --edge-focus solid --focus |
| Button | min-height --size-34 | --space-6 --space-14 | --space-6 | --radius-8 | text --ink; ground --surface; edge --edge solid --line | --text-13, --weight-600, --leading-tight | – | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | fixed words | pointer over: colours: text --ink; ground --tint; edge --edge solid --line. pressed: colours: text --ink; ground --tint-pressed; edge --edge solid --line. keyboard focus: outline: --edge-focus solid --focus. off: colours: text --off-ink; ground --off-bg; edge --edge solid --line; edge colour --line, cursor: default. 820 px: size: min-height --size-touch. 390 px: size: min-height --size-touch |
