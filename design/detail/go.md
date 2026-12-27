# The last look, and Go (A10a)

Built by #499 (A10a). Board: `AutoRelease`, the lower part of its right column.

How to read this page: open `go.html` in a browser, no server or network needed; `go.html?state=<id>` shows one state. `README.md` says how the pages, the lists and the names fit together, and what wins when two texts differ. The tables below are read from the page itself, so the page and its table cannot differ.

## Decided here

| What | Decided | The other choice, and why not |
|---|---|---|
| Look of the page | The team’s own colours and heading type (Bricolage Grotesque, added under `fonts/`), from the board; the body type is the app’s Plus Jakarta Sans, which the board uses too. Windows, settings and cards keep the app’s look | The whole page in the app’s colours: it would not be the approved board |
| Sizes of the board | Rounded to the steps of `tokens.css`, no half pixels | The board’s exact half pixels: a second scale |
| Characters on the board | The avatars the app has today | The drawn characters: they come with story B |
| “You have seen the demo” | “You have seen the pictures” | #499 asks for pictures, and there is no demo to watch |
| The line under Go | What Go really does, by the hand-over setting: push and a pull request to main, or a local merge | “It joins the release branch into main, once” (`AutoRelease`): with a pull request main does not change at Go |
| Before Go does anything | One window that names the branches; the focus is on “Cancel” | At once: the step leaves this computer |
| Handed over | A state of its own, with the pull request; “Released” only when it is merged | “Released” at Go: it would not be true |
| A check the project does not have | The line is ticked and names what was not checked | Open for ever |
| “Not yet” | A field “What is missing?” that makes a ticket | Only closing: the reason would be lost |
| Two last runs found bugs | A card asks: build them, or leave them for the next release | A third run by itself: it could go on for ever |
| Where it lives | A section of the release’s page: what is open, the pictures, then the choices and Go. Until A10b is built, A10a puts them under the ticket list of A6 | A page of its own: two places to look before Go |
| The reason under a line | Each open or failed line says why, and names the ticket as a link. The board draws no reason | A tick box alone: the person cannot tell what to wait for |
| “Not yet” | Whenever the release is running or ready | Only with all six ticked: the person cannot say what is missing before |
| A picture | Cut to fill its tile, the ticket’s title under it; a click opens it large, with the next and the previous one, the arrow keys and Esc | Shrunk whole into the tile: unreadable |
| A missing picture | A tile that cannot be clicked, and counts as seen | It blocks Go for ever |
| “Go” turning on | It fades in over 180 ms as the last line is ticked; with reduced motion it is on at once | No motion: a button that changes under the eye is missed |

## Rules

- Go is on only when all six lines are ticked, and the server checks that again.
- A line that is not ticked says why, under the line.
- “Seen” ticks itself when every picture was opened.
- Nothing is published: a release ends in main or in a pull request.
- A release with open tickets says how many are at work and how many are set aside.
- The list says who repairs. A red check offers “Make a ticket for it”: nothing is made or run until the owner presses it. A conflict with main makes a ticket by itself (#499) and names the file.
- While a picture loads, its tile shows the title of its ticket.
- Before the last pass the pictures are the first screenshot in the test case proofs of the first three joined tickets that have one (`releasepage.md`). The pass gives each ticket one; “Seen” is there after it.
- The release notes are read in the release ticket; the list only says that they are written.

## What the page needs from the server beyond the ticket

- `before-go`: six lines with `ok` and a text; the hand-over setting, so the line under Go can say it.

## Before and after

No screen of today changes: the list and Go are new.

<!-- made by check.mjs --write: do not edit below -->

## Part: go.list

### States

| State | Enters by | Leaves by | Data | Keyboard |
|---|---|---|---|---|
| `zero` | the page opens while this is so | the checks pass on the first ticket that joined → checks_ok | before-go.ok, before-go.lines[].ok, before-go.lines[].text, release.state | Tab: the links of the open lines, then Go and Not yet |
| `checks_ok` | the page opens while this is so; or click on “Before it goes out” (from drive.release.all_in) | the Reviewer has no open “must fix” → findings_ok; a finding is open → finding_open | before-go.ok, before-go.lines[].ok, before-go.lines[].text, release.state | Tab: the links of the open lines, then Go and Not yet |
| `findings_ok` | the Reviewer has no open “must fix” (from checks_ok) | the release notes are written → notes_ok | before-go.ok, before-go.lines[].ok, before-go.lines[].text, release.state | Tab: the links of the open lines, then Go and Not yet |
| `notes_ok` | the page opens while this is so; or the release notes are written (from findings_ok) | every ticket is in or moved out → tickets_ok | before-go.ok, before-go.lines[].ok, before-go.lines[].text, release.state | Tab: the links of the open lines, then Go and Not yet |
| `tickets_ok` | the page opens while this is so; or every ticket is in or moved out (from notes_ok) | the last pass ends with no failed case → pass_ok; the last pass finds a bug → bug; a check fails → check_failed; the last pass does not finish → pass_failed; the usage limit is reached → pass_limit | before-go.ok, before-go.lines[].ok, before-go.lines[].text, release.state | Tab: the links of the open lines, then Go and Not yet |
| `pass_ok` | the page opens while this is so; or the last pass ends with no failed case (from tickets_ok) | each picture is opened, or “Seen” is pressed → ready | before-go.ok, before-go.lines[].ok, before-go.lines[].text, release.state | Tab: the links of the open lines, then Go and Not yet |
| `ready` | the page opens while this is so; or each picture is opened, or “Seen” is pressed (from pass_ok) | a ticket is added → notes_ok; main gets new commits → stale | before-go.ok, before-go.lines[].ok, before-go.lines[].text, release.state | Tab: the links of the open lines, then Go and Not yet |
| `pass_failed` | the page opens while this is so; or the last pass does not finish (from tickets_ok) | click on “Try again” → tickets_ok | before-go.ok, before-go.lines[].ok, before-go.lines[].text, release.state | Tab: the links of the open lines, then Go and Not yet |
| `pass_limit` | the page opens while this is so; or the usage limit is reached (from tickets_ok) | the limit opens again → tickets_ok | before-go.ok, before-go.lines[].ok, before-go.lines[].text, release.state | Tab: the links of the open lines, then Go and Not yet |
| `stale_failed` | the page opens while this is so; or a check fails after the merge (from stale) | click on “Make a ticket for it” → ticket_made | before-go.ok, before-go.lines[].ok, before-go.lines[].text, release.state | Tab: the links of the open lines, then Go and Not yet |
| `check_failed` | a check fails (from tickets_ok) | the checks pass again → tickets_ok; click on “Make a ticket for it” → ticket_made | before-go.ok, before-go.lines[].ok, before-go.lines[].text, release.state | Tab: the links of the open lines, then Go and Not yet |
| `ticket_made` | the page opens while this is so; or click on “Make a ticket for it” (from stale_failed) | the new ticket is in → tickets_ok | before-go.ok, before-go.lines[].ok, before-go.lines[].text, release.state | Tab: the links of the open lines, then Go and Not yet |
| `skipped` | the page opens while this is so | a ticket is added → notes_ok | before-go.ok, before-go.lines[].ok, before-go.lines[].text, release.state | Tab: the links of the open lines, then Go and Not yet |
| `bug` | the last pass finds a bug (from tickets_ok) | the bug’s ticket is in → tickets_ok; two last runs have found bugs → bugs_ask | before-go.ok, before-go.lines[].ok, before-go.lines[].text, release.state | Tab: the links of the open lines, then Go and Not yet |
| `bugs_ask` | two last runs have found bugs (from bug) | click on “Build them” → notes_ok; click on “Leave them for the next release” → left | before-go.ok, before-go.lines[].ok, before-go.lines[].text, release.state | the focus goes to “Build them” |
| `left` | click on “Leave them for the next release” (from bugs_ask) | each picture is opened → ready | before-go.ok, before-go.lines[].ok, before-go.lines[].text, release.state | Tab: the links of the open lines, then Go and Not yet |
| `finding_open` | a finding is open (from checks_ok) | the finding is fixed → findings_ok; click on “Make a ticket for it” → finding_made | before-go.ok, before-go.lines[].ok, before-go.lines[].text, release.state | Tab: the links of the open lines, then Go and Not yet |
| `finding_made` | the page opens while this is so; or click on “Make a ticket for it” (from finding_open) | the new ticket is in → findings_ok | before-go.ok, before-go.lines[].ok, before-go.lines[].text, release.state | Tab: the links of the open lines, then Go and Not yet |
| `stale` | the page opens while this is so; or main gets new commits (from ready) | the checks pass again → ready; the merge has a conflict → conflict; a check fails after the merge → stale_failed | before-go.ok, before-go.lines[].ok, before-go.lines[].text, release.state | Tab: the links of the open lines, then Go and Not yet |
| `conflict` | the page opens while this is so; or the merge has a conflict (from stale) | the new ticket is in → tickets_ok | before-go.ok, before-go.lines[].ok, before-go.lines[].text, release.state | Tab: the links of the open lines, then Go and Not yet |
| `loading` | the page opens while this is so; or click on “Try again” (from load_failed) | the list arrives → ready; the request fails → load_failed | before-go.ok, before-go.lines[].ok, before-go.lines[].text, release.state | nothing to reach |
| `load_failed` | the request fails (from loading) | click on “Try again” → loading | before-go.ok, before-go.lines[].ok, before-go.lines[].text, release.state | the focus goes to “Try again” |
| `offline` | the page opens while this is so | the connection is back → ready | before-go.ok, before-go.lines[].ok, before-go.lines[].text, release.state | Tab: the links of the open lines, then Go and Not yet |
| `changed` | the page opens while this is so | 10 s pass → pass_ok | before-go.ok, before-go.lines[].ok, before-go.lines[].text, release.state | Tab: the links of the open lines, then Go and Not yet |
| `vietnamese` | the page opens while this is so | the checks pass again → tickets_ok; click on “Make a ticket for it” → ticket_made | before-go.ok, before-go.lines[].ok, before-go.lines[].text, release.state | Tab: the links of the open lines, then Go and Not yet |
| `long` | the page opens while this is so | the checks pass again → tickets_ok; click on “Make a ticket for it” → ticket_made | before-go.ok, before-go.lines[].ok, before-go.lines[].text, release.state | Tab: the links of the open lines, then Go and Not yet |

### The seventeen kinds

| Kind | State, or why there is none |
|---|---|
| empty | `go.list.zero` |
| loading | `go.list.loading` |
| normal | `go.list.pass_ok` |
| long text | `go.list.long` |
| Vietnamese text | `go.list.vietnamese` |
| many | none: there are always six lines |
| too many | none: there are always six lines |
| pointer over | none: a line cannot be pressed |
| pressed | none: a line cannot be pressed |
| keyboard focus | none: a line cannot be pressed |
| disabled with its reason | `go.list.zero`, `go.list.offline` |
| at work | `go.list.tickets_ok`, `go.list.stale` |
| done | `go.list.ready` |
| failed | `go.list.check_failed`, `go.list.pass_failed`, `go.list.load_failed` |
| not connected | `go.list.offline` |
| changed by somebody else meanwhile | `go.list.changed` |
| no right to change | none: the list is read; Go says it: go.send.no_right |

### Values

| Element | Size | Padding | Gap | Radius | Colours | Type size, weight, line height | Layer | Cursor | Click area on touch | Tab | Screen reader says | Data field | Changes |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Page of the team | width 100%; max-width --size-board | 0 | – | --radius-34 | text --ink; ground --page; edge --edge solid --line | --text-15, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | 820 px: radius: --radius-22. 390 px: radius: --radius-22 |
| Page, left column | – | --space-34 --space-40 | --space-24 | – | text --ink | --text-15, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | 820 px: padding: --space-24 --space-28. 390 px: padding: --space-20 --space-14, gap: --space-16 |
| Chip, at work | min-height --size-24 | --space-2 --space-8 | --space-4 | --radius-round | text --work-ink; ground --work-bg; edge --edge solid transparent | --text-12, --weight-700, --leading-tight | – | default | not clickable | not reached | its words | release.state | none |
| Before it goes out | – | 0 | --space-10 | – | text --ink | --text-15, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | none |
| Before it goes out, head | – | 0 | – | – | text --ink | --text-22, --weight-800, --leading-tight | – | default | not clickable | not reached | its words | fixed words | none |
| Line of the list, open | – | --space-8 0 | --space-12 | – | text --ink | --text-15, --weight-400, --leading-text | – | default | not clickable | not reached | its words | before-go.lines[].ok | none |
| Line of the list, words | – | 0 | – | – | text --ink | --text-15, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | none |
| Line of the list, what is missing | – | 0 | – | – | text --muted | --text-13, --weight-400, --leading-text | – | default | not clickable | not reached | its words | before-go.lines[].text | none |
| Pictures for the demo | – | 0 | --space-10 | – | text --ink | --text-15, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | none |
| Page, right column | – | --space-32 --space-34 | --space-20 | – | text --ink; ground --surface-quiet | --text-15, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | 820 px: padding: --space-24 --space-28. 390 px: padding: --space-20 --space-14, gap: --space-16 |
| Chosen for you | – | 0 | --space-10 | – | text --ink | --text-15, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | none |
| A choice | – | --space-8 0 | --space-12 | – | text --ink | --text-15, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | none |
| A choice, words | – | 0 | – | – | text --ink | --text-15, --weight-700, --leading-text | – | default | not clickable | not reached | its words | ai_question.answer | none |
| A choice, tickets | – | 0 | – | – | text --muted | --text-13, --weight-400, --leading-text | – | default | not clickable | not reached | its words | ai_question.ticket_id, ticket.blocked_by | none |
| Link | – | 0 | --space-4 | – | text --accent; ground transparent; edge 0 solid --line | --text-12, --weight-600, --leading-text | – | pointer | at least 44 × 44 px, 44 px high | in reading order | “Change: The address uses short words, not codes” | fixed words | pointer over: colours: text --accent-hover; ground transparent; edge 0 solid --line. pressed: colours: text --accent-pressed; ground transparent; edge 0 solid --line. keyboard focus: outline: --edge-focus solid --focus. off: colours: text --muted; ground transparent; edge 0 solid --line, type: --text-12, --weight-400, --leading-text, cursor: default, underline: none. 820 px: size: min-height --size-touch. 390 px: size: min-height --size-touch |
| Go and Not yet | – | 0 | --space-8 | – | text --ink | --text-15, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | none |
| Button, big | min-height --size-56 | --space-10 --space-24 | --space-6 | --radius-16 | text --on-accent; ground --accent; edge --edge solid --line; edge colour --accent | --text-19, --weight-800, --leading-tight | – | pointer | at least 44 × 44 px, 56 px high | in reading order | its words | fixed words | pointer over: colours: text --on-accent; ground --accent-hover; edge --edge solid --line; edge colour --accent-hover. pressed: colours: text --on-accent; ground --accent-pressed; edge --edge solid --line; edge colour --accent-pressed. keyboard focus: outline: --edge-focus solid --focus. off: colours: text --off-ink; ground --off-bg; edge --edge solid --line; edge colour --line, cursor: default |
| Button, big second | min-height --size-56 | --space-10 --space-24 | --space-6 | --radius-16 | text --ink; ground --surface; edge --edge solid --line | --text-19, --weight-800, --leading-tight | – | pointer | at least 44 × 44 px, 56 px high | in reading order | its words | fixed words | pointer over: colours: text --ink; ground --tint; edge --edge solid --line. pressed: colours: text --ink; ground --tint-pressed; edge --edge solid --line. keyboard focus: outline: --edge-focus solid --focus. off: colours: text --off-ink; ground --off-bg; edge --edge solid --line; edge colour --line, cursor: default |
| Line under Go | – | 0 | – | – | text --muted | --text-13, --weight-400, --leading-text | – | default | not clickable | not reached | its words | release.handover, release.branch, project.base_branch | none |
| Line of the list, done | – | --space-8 0 | --space-12 | – | text --ink | --text-15, --weight-400, --leading-text | – | default | not clickable | not reached | its words | before-go.lines[].ok | none |
| Picture | min-height --size-128 | --space-12 | --space-6 | --radius-16 | text --picture-ink; ground transparent; edge --edge-focus dashed --line-dashed | --text-13, --weight-400, --leading-text | – | pointer | at least 44 × 44 px, grows with its text | in reading order | its words | test_case.proof_file, ticket.title | pointer over: colours: text --picture-ink; ground --tint; edge --edge-focus dashed --line-dashed. pressed: colours: text --picture-ink; ground --tint-pressed; edge --edge-focus dashed --line-dashed. keyboard focus: outline: --edge-focus solid --focus |
| Chip, done | min-height --size-24 | --space-2 --space-8 | --space-4 | --radius-round | text --ok-ink; ground --ok-bg; edge --edge solid transparent | --text-12, --weight-700, --leading-tight | – | default | not clickable | not reached | its words | release.state | none |
| Line of the list, at work | – | --space-8 0 | --space-12 | – | text --ink | --text-15, --weight-400, --leading-text | – | default | not clickable | not reached | its words | before-go.lines[].ok | none |
| Button | min-height --size-34 | --space-6 --space-14 | --space-6 | --radius-8 | text --ink; ground --surface; edge --edge solid --line | --text-13, --weight-600, --leading-tight | – | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | fixed words | pointer over: colours: text --ink; ground --tint; edge --edge solid --line. pressed: colours: text --ink; ground --tint-pressed; edge --edge solid --line. keyboard focus: outline: --edge-focus solid --focus. off: colours: text --off-ink; ground --off-bg; edge --edge solid --line; edge colour --line, cursor: default. 820 px: size: min-height --size-touch. 390 px: size: min-height --size-touch |
| Line of the list, failed | – | --space-8 0 | --space-12 | – | text --ink | --text-15, --weight-400, --leading-text | – | default | not clickable | not reached | its words | before-go.lines[].ok | none |
| Point card | – | --space-16 --space-20 | --space-12 | --radius-22 | text --ink; ground --surface; edge --edge-mark solid --warn-line | --text-15, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | none |
| Button, main | min-height --size-34 | --space-6 --space-14 | --space-6 | --radius-8 | text --on-accent; ground --accent; edge --edge solid --line; edge colour --accent | --text-13, --weight-600, --leading-tight | – | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | fixed words | pointer over: colours: text --on-accent; ground --accent-hover; edge --edge solid --line; edge colour --accent-hover. pressed: colours: text --on-accent; ground --accent-pressed; edge --edge solid --line; edge colour --accent-pressed. keyboard focus: outline: --edge-focus solid --focus. off: colours: text --off-ink; ground --off-bg; edge --edge solid --line; edge colour --line, cursor: default. 820 px: size: min-height --size-touch. 390 px: size: min-height --size-touch |
| Loading bar | width 80%; height --size-11 | 0 | – | --radius-6 | text --ink; ground --line-soft | --text-15, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | none |
| Line, failed | – | --space-8 --space-10 | --space-8 | --radius-8 | text --bad-ink; ground --bad-bg; edge --edge solid --line; edge colour --bad-line | --text-12, --weight-400, --leading-text | – | default | not clickable | not reached | its words (alert) | fixed words | none |
| Link in a line, failed | – | 0 | --space-4 | – | text --bad-ink; ground transparent; edge 0 solid --line | --text-12, --weight-600, --leading-text | – | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | fixed words | keyboard focus: outline: --edge-focus solid --focus. off: colours: text --muted; ground transparent; edge 0 solid --line, type: --text-12, --weight-400, --leading-text, cursor: default, underline: none. 820 px: size: min-height --size-touch. 390 px: size: min-height --size-touch |
| Line, needs you | – | --space-8 --space-10 | --space-8 | --radius-8 | text --warn-ink; ground --warn-bg; edge --edge solid --line; edge colour --warn-line | --text-12, --weight-400, --leading-text | – | default | not clickable | not reached | its words (status) | fixed words | none |
| Line, plain | – | --space-8 --space-10 | --space-8 | --radius-8 | text --body; ground --surface-quiet; edge --edge solid --line | --text-12, --weight-400, --leading-text | – | default | not clickable | not reached | its words (status) | fixed words | none |

## Part: go.send

### States

| State | Enters by | Leaves by | Data | Keyboard |
|---|---|---|---|---|
| `ready` | the page opens while this is so; or Esc or click on “Cancel” (from confirm) | click on “Go, release 5.12” → confirm; click on “Not yet” → field; somebody else presses Go → second; a pull request of an earlier Go is still open → confirm_again | release.state, release.branch, project.handover, project.base_branch, release.pr_number, release.pr_url | Tab: Go, then Not yet |
| `confirm` | click on “Go, release 5.12” (from ready) | click on “Go” → pushing; click on “Go”, and main got new commits meanwhile → refused; Esc or click on “Cancel” → ready | release.state, release.branch, project.handover, project.base_branch, release.pr_number, release.pr_url | the focus goes to “Cancel”; Tab stays in the window; Esc closes it |
| `confirm_again` | a pull request of an earlier Go is still open (from ready) | click on “Go” → pushing; Esc or click on “Cancel” → ready | release.state, release.branch, project.handover, project.base_branch, release.pr_number, release.pr_url | the focus goes to “Cancel”; Tab stays in the window |
| `refused` | click on “Go”, and main got new commits meanwhile (from confirm) | the list is all ok again → ready | release.state, release.branch, project.handover, project.base_branch, release.pr_number, release.pr_url | Tab: Go, then Not yet |
| `local` | the page opens while this is so; or Esc or click on “Cancel” (from confirm_local) | click on “Go, release 5.12” → confirm_local | release.state, release.branch, project.handover, project.base_branch, release.pr_number, release.pr_url | Tab: Go, then Not yet |
| `confirm_local` | click on “Go, release 5.12” (from local) | click on “Go” → merging; Esc or click on “Cancel” → local | release.state, release.branch, project.handover, project.base_branch, release.pr_number, release.pr_url | the focus goes to “Cancel”; Tab stays in the window; Esc closes it |
| `pushing` | click on “Go” (from confirm) | the pull request is opened → handed_over; the push fails → push_failed; the pull request cannot be opened → pr_failed | release.state, release.branch, project.handover, project.base_branch, release.pr_number, release.pr_url | the focus stays on “Go” |
| `merging` | click on “Go” (from confirm_local) | the merge is made → released; the folder of main has changes → dirty; the merge fails → merge_failed | release.state, release.branch, project.handover, project.base_branch, release.pr_number, release.pr_url | the focus stays on “Go” |
| `push_failed` | the page opens while this is so; or the push fails (from pushing) | click on “Go, release 5.12” → confirm | release.state, release.branch, project.handover, project.base_branch, release.pr_number, release.pr_url | Tab: Go, then Not yet |
| `pr_failed` | the page opens while this is so; or the pull request cannot be opened (from pushing) | click on “Go, release 5.12” → confirm | release.state, release.branch, project.handover, project.base_branch, release.pr_number, release.pr_url | Tab: Go, then Not yet |
| `merge_failed` | the page opens while this is so; or the merge fails (from merging) | click on “Go, release 5.12” → confirm_local | release.state, release.branch, project.handover, project.base_branch, release.pr_number, release.pr_url | Tab: Go, then Not yet |
| `dirty` | the page opens while this is so; or the folder of main has changes (from merging) | the changes are committed and Go is pressed → confirm_local | release.state, release.branch, project.handover, project.base_branch, release.pr_number, release.pr_url | Tab: Go, then Not yet |
| `handed_over` | the page opens while this is so; or the pull request is opened (from pushing) | the pull request is merged → released; its CI fails → red_ci; a choice is changed → new_ticket_handed; it is closed without merging → closed_pr; a ticket is added → notes_ok | release.state, release.branch, project.handover, project.base_branch, release.pr_number, release.pr_url | Tab: Go, then Not yet |
| `red_ci` | the page opens while this is so; or its CI fails (from handed_over) | the pull request is merged → released; it is closed without merging → closed_pr; its CI passes → handed_over; a ticket is added → notes_ok | release.state, release.branch, project.handover, project.base_branch, release.pr_number, release.pr_url | Tab: Go, then Not yet |
| `closed_pr` | the page opens while this is so; or it is closed without merging (from handed_over) | click on “Go, release 5.12” → confirm | release.state, release.branch, project.handover, project.base_branch, release.pr_number, release.pr_url | Tab: Go, then Not yet |
| `released` | the page opens while this is so; or the merge is made (from merging) | none: released is the last state of a release (table of #494) | release.state, release.branch, project.handover, project.base_branch, release.pr_number, release.pr_url | the focus goes to the heading |
| `second` | somebody else presses Go (from ready) | 10 s pass → handed_over | release.state, release.branch, project.handover, project.base_branch, release.pr_number, release.pr_url | Tab: Go, then Not yet |
| `no_right` | the page opens while this is so | the right is given → ready | release.state, release.branch, project.handover, project.base_branch, release.pr_number, release.pr_url | Tab: Go and Not yet, which say why they are off |

### The seventeen kinds

| Kind | State, or why there is none |
|---|---|
| empty | none: Go is there only for a release |
| loading | none: it comes with the list: go.list.loading |
| normal | `go.send.ready` |
| long text | none: a long message of git wraps |
| Vietnamese text | none: see go.list.vietnamese |
| many | none: there is one Go |
| too many | none: there is one Go |
| pointer over | none: Go is the button of the app, larger: checks.panel.button_hover |
| pressed | none: see checks.panel.button_pressed |
| keyboard focus | none: see checks.panel.button_focus |
| disabled with its reason | `go.send.no_right` |
| at work | `go.send.pushing`, `go.send.merging` |
| done | `go.send.released`, `go.send.handed_over` |
| failed | `go.send.push_failed`, `go.send.pr_failed`, `go.send.dirty`, `go.send.merge_failed`, `go.send.refused` |
| not connected | none: the list says it: go.list.offline |
| changed by somebody else meanwhile | `go.send.second` |
| no right to change | `go.send.no_right` |

### Values

| Element | Size | Padding | Gap | Radius | Colours | Type size, weight, line height | Layer | Cursor | Click area on touch | Tab | Screen reader says | Data field | Changes |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Page of the team | width 100%; max-width --size-board | 0 | – | --radius-34 | text --ink; ground --page; edge --edge solid --line | --text-15, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | 820 px: radius: --radius-22. 390 px: radius: --radius-22 |
| Page, left column | – | --space-34 --space-40 | --space-24 | – | text --ink | --text-15, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | 820 px: padding: --space-24 --space-28. 390 px: padding: --space-20 --space-14, gap: --space-16 |
| Chip, done | min-height --size-24 | --space-2 --space-8 | --space-4 | --radius-round | text --ok-ink; ground --ok-bg; edge --edge solid transparent | --text-12, --weight-700, --leading-tight | – | default | not clickable | not reached | its words | release.state | none |
| Before it goes out | – | 0 | --space-10 | – | text --ink | --text-15, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | none |
| Before it goes out, head | – | 0 | – | – | text --ink | --text-22, --weight-800, --leading-tight | – | default | not clickable | not reached | its words | fixed words | none |
| Line of the list, done | – | --space-8 0 | --space-12 | – | text --ink | --text-15, --weight-400, --leading-text | – | default | not clickable | not reached | its words | before-go.lines[].ok | none |
| Line of the list, words | – | 0 | – | – | text --ink | --text-15, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | none |
| Pictures for the demo | – | 0 | --space-10 | – | text --ink | --text-15, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | none |
| Picture | min-height --size-128 | --space-12 | --space-6 | --radius-16 | text --picture-ink; ground transparent; edge --edge-focus dashed --line-dashed | --text-13, --weight-400, --leading-text | – | pointer | at least 44 × 44 px, grows with its text | in reading order | its words | test_case.proof_file, ticket.title | pointer over: colours: text --picture-ink; ground --tint; edge --edge-focus dashed --line-dashed. pressed: colours: text --picture-ink; ground --tint-pressed; edge --edge-focus dashed --line-dashed. keyboard focus: outline: --edge-focus solid --focus |
| Page, right column | – | --space-32 --space-34 | --space-20 | – | text --ink; ground --surface-quiet | --text-15, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | 820 px: padding: --space-24 --space-28. 390 px: padding: --space-20 --space-14, gap: --space-16 |
| Chosen for you | – | 0 | --space-10 | – | text --ink | --text-15, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | none |
| A choice | – | --space-8 0 | --space-12 | – | text --ink | --text-15, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | none |
| A choice, words | – | 0 | – | – | text --ink | --text-15, --weight-700, --leading-text | – | default | not clickable | not reached | its words | ai_question.answer | none |
| A choice, tickets | – | 0 | – | – | text --muted | --text-13, --weight-400, --leading-text | – | default | not clickable | not reached | its words | ai_question.ticket_id, ticket.blocked_by | none |
| Link | – | 0 | --space-4 | – | text --accent; ground transparent; edge 0 solid --line | --text-12, --weight-600, --leading-text | – | pointer | at least 44 × 44 px, 44 px high | in reading order | “Change: The address uses short words, not codes” | fixed words | pointer over: colours: text --accent-hover; ground transparent; edge 0 solid --line. pressed: colours: text --accent-pressed; ground transparent; edge 0 solid --line. keyboard focus: outline: --edge-focus solid --focus. off: colours: text --muted; ground transparent; edge 0 solid --line, type: --text-12, --weight-400, --leading-text, cursor: default, underline: none. 820 px: size: min-height --size-touch. 390 px: size: min-height --size-touch |
| Go and Not yet | – | 0 | --space-8 | – | text --ink | --text-15, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | none |
| Button, big | min-height --size-56 | --space-10 --space-24 | --space-6 | --radius-16 | text --on-accent; ground --accent; edge --edge solid --line; edge colour --accent | --text-19, --weight-800, --leading-tight | – | pointer | at least 44 × 44 px, 56 px high | in reading order | its words | fixed words | pointer over: colours: text --on-accent; ground --accent-hover; edge --edge solid --line; edge colour --accent-hover. pressed: colours: text --on-accent; ground --accent-pressed; edge --edge solid --line; edge colour --accent-pressed. keyboard focus: outline: --edge-focus solid --focus. off: colours: text --off-ink; ground --off-bg; edge --edge solid --line; edge colour --line, cursor: default |
| Button, big second | min-height --size-56 | --space-10 --space-24 | --space-6 | --radius-16 | text --ink; ground --surface; edge --edge solid --line | --text-19, --weight-800, --leading-tight | – | pointer | at least 44 × 44 px, 56 px high | in reading order | its words | fixed words | pointer over: colours: text --ink; ground --tint; edge --edge solid --line. pressed: colours: text --ink; ground --tint-pressed; edge --edge solid --line. keyboard focus: outline: --edge-focus solid --focus. off: colours: text --off-ink; ground --off-bg; edge --edge solid --line; edge colour --line, cursor: default |
| Line under Go | – | 0 | – | – | text --muted | --text-13, --weight-400, --leading-text | – | default | not clickable | not reached | its words | release.handover, release.branch, project.base_branch | none |
| Dialog | width --size-dialog; max-width 100% | --space-20 | --space-14 | --radius-12 | text --ink; ground --surface; edge --edge solid --line; shadow --shadow-pop | --text-13, --weight-400, --leading-text | – | default | not clickable | not reached | “Go, release 5.12?” (dialog) | fixed words | none |
| Button | min-height --size-34 | --space-6 --space-14 | --space-6 | --radius-8 | text --ink; ground --surface; edge --edge solid --line | --text-13, --weight-600, --leading-tight | – | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | fixed words | pointer over: colours: text --ink; ground --tint; edge --edge solid --line. pressed: colours: text --ink; ground --tint-pressed; edge --edge solid --line. keyboard focus: outline: --edge-focus solid --focus. off: colours: text --off-ink; ground --off-bg; edge --edge solid --line; edge colour --line, cursor: default. 820 px: size: min-height --size-touch. 390 px: size: min-height --size-touch |
| Button, main | min-height --size-34 | --space-6 --space-14 | --space-6 | --radius-8 | text --on-accent; ground --accent; edge --edge solid --line; edge colour --accent | --text-13, --weight-600, --leading-tight | – | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | fixed words | pointer over: colours: text --on-accent; ground --accent-hover; edge --edge solid --line; edge colour --accent-hover. pressed: colours: text --on-accent; ground --accent-pressed; edge --edge solid --line; edge colour --accent-pressed. keyboard focus: outline: --edge-focus solid --focus. off: colours: text --off-ink; ground --off-bg; edge --edge solid --line; edge colour --line, cursor: default. 820 px: size: min-height --size-touch. 390 px: size: min-height --size-touch |
| Line, needs you | – | --space-8 --space-10 | --space-8 | --radius-8 | text --warn-ink; ground --warn-bg; edge --edge solid --line; edge colour --warn-line | --text-12, --weight-400, --leading-text | – | default | not clickable | not reached | its words (status) | fixed words | none |
| Line of the list, at work | – | --space-8 0 | --space-12 | – | text --ink | --text-15, --weight-400, --leading-text | – | default | not clickable | not reached | its words | before-go.lines[].ok | none |
| Line of the list, what is missing | – | 0 | – | – | text --muted | --text-13, --weight-400, --leading-text | – | default | not clickable | not reached | its words | before-go.lines[].text | none |
| Line, failed | – | --space-8 --space-10 | --space-8 | --radius-8 | text --bad-ink; ground --bad-bg; edge --edge solid --line; edge colour --bad-line | --text-12, --weight-400, --leading-text | – | default | not clickable | not reached | its words (alert) | fixed words | none |
| Chip, at work | min-height --size-24 | --space-2 --space-8 | --space-4 | --radius-round | text --work-ink; ground --work-bg; edge --edge solid transparent | --text-12, --weight-700, --leading-tight | – | default | not clickable | not reached | its words | release.state | none |
| Link in a line, failed | – | 0 | --space-4 | – | text --bad-ink; ground transparent; edge 0 solid --line | --text-12, --weight-600, --leading-text | – | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | fixed words | keyboard focus: outline: --edge-focus solid --focus. off: colours: text --muted; ground transparent; edge 0 solid --line, type: --text-12, --weight-400, --leading-text, cursor: default, underline: none. 820 px: size: min-height --size-touch. 390 px: size: min-height --size-touch |
| Line, plain | – | --space-8 --space-10 | --space-8 | --radius-8 | text --body; ground --surface-quiet; edge --edge solid --line | --text-12, --weight-400, --leading-text | – | default | not clickable | not reached | its words (status) | fixed words | none |

## Part: go.notyet

### States

| State | Enters by | Leaves by | Data | Keyboard |
|---|---|---|---|---|
| `field` | the page opens while this is so; or click on “Not yet” (from go.send.ready) | something is typed → typed; Esc or click on “Cancel” → ready | ticket.title, ticket.description, release_ticket.release_id | the focus goes into the field |
| `typed` | something is typed (from field) | click on “Make a ticket” → sending; the field is emptied → field | ticket.title, ticket.description, release_ticket.release_id | Tab: the field, Make a ticket, Cancel |
| `sending` | click on “Make a ticket” (from typed) | the ticket is made → made; making it fails → failed | ticket.title, ticket.description, release_ticket.release_id | the focus stays on the button |
| `made` | the ticket is made (from sending) | click on the ticket → waiting | ticket.title, ticket.description, release_ticket.release_id | the focus goes to the new ticket |
| `failed` | making it fails (from sending) | click on “Try again” → sending | ticket.title, ticket.description, release_ticket.release_id | the focus goes to “Try again” |

### The seventeen kinds

| Kind | State, or why there is none |
|---|---|
| empty | `go.notyet.field` |
| loading | none: nothing is loaded to show a field |
| normal | `go.notyet.typed` |
| long text | none: a long text scrolls in the field |
| Vietnamese text | none: any language can be typed |
| many | none: one answer at a time |
| too many | none: one answer at a time |
| pointer over | none: its buttons are the button of the app: checks.panel.button_hover |
| pressed | none: its buttons are the button of the app: checks.panel.button_pressed |
| keyboard focus | none: its buttons are the button of the app: checks.panel.button_focus |
| disabled with its reason | `go.notyet.field` |
| at work | `go.notyet.sending` |
| done | `go.notyet.made` |
| failed | `go.notyet.failed` |
| not connected | none: the button is off as every button: go.list.offline |
| changed by somebody else meanwhile | none: the release shows the new ticket: go.send.second |
| no right to change | none: without the right “Not yet” is off: go.send.no_right |

### Values

| Element | Size | Padding | Gap | Radius | Colours | Type size, weight, line height | Layer | Cursor | Click area on touch | Tab | Screen reader says | Data field | Changes |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Page of the team | width 100%; max-width --size-board | 0 | – | --radius-34 | text --ink; ground --page; edge --edge solid --line | --text-15, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | 820 px: radius: --radius-22. 390 px: radius: --radius-22 |
| Page, left column | – | --space-34 --space-40 | --space-24 | – | text --ink | --text-15, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | 820 px: padding: --space-24 --space-28. 390 px: padding: --space-20 --space-14, gap: --space-16 |
| Chip, done | min-height --size-24 | --space-2 --space-8 | --space-4 | --radius-round | text --ok-ink; ground --ok-bg; edge --edge solid transparent | --text-12, --weight-700, --leading-tight | – | default | not clickable | not reached | its words | release.state | none |
| Before it goes out | – | 0 | --space-10 | – | text --ink | --text-15, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | none |
| Before it goes out, head | – | 0 | – | – | text --ink | --text-22, --weight-800, --leading-tight | – | default | not clickable | not reached | its words | fixed words | none |
| Line of the list, done | – | --space-8 0 | --space-12 | – | text --ink | --text-15, --weight-400, --leading-text | – | default | not clickable | not reached | its words | before-go.lines[].ok | none |
| Line of the list, words | – | 0 | – | – | text --ink | --text-15, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | none |
| Pictures for the demo | – | 0 | --space-10 | – | text --ink | --text-15, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | none |
| Picture | min-height --size-128 | --space-12 | --space-6 | --radius-16 | text --picture-ink; ground transparent; edge --edge-focus dashed --line-dashed | --text-13, --weight-400, --leading-text | – | pointer | at least 44 × 44 px, grows with its text | in reading order | its words | test_case.proof_file, ticket.title | pointer over: colours: text --picture-ink; ground --tint; edge --edge-focus dashed --line-dashed. pressed: colours: text --picture-ink; ground --tint-pressed; edge --edge-focus dashed --line-dashed. keyboard focus: outline: --edge-focus solid --focus |
| Page, right column | – | --space-32 --space-34 | --space-20 | – | text --ink; ground --surface-quiet | --text-15, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | 820 px: padding: --space-24 --space-28. 390 px: padding: --space-20 --space-14, gap: --space-16 |
| Chosen for you | – | 0 | --space-10 | – | text --ink | --text-15, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | none |
| A choice | – | --space-8 0 | --space-12 | – | text --ink | --text-15, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | none |
| A choice, words | – | 0 | – | – | text --ink | --text-15, --weight-700, --leading-text | – | default | not clickable | not reached | its words | ai_question.answer | none |
| A choice, tickets | – | 0 | – | – | text --muted | --text-13, --weight-400, --leading-text | – | default | not clickable | not reached | its words | ai_question.ticket_id, ticket.blocked_by | none |
| Link | – | 0 | --space-4 | – | text --accent; ground transparent; edge 0 solid --line | --text-12, --weight-600, --leading-text | – | pointer | at least 44 × 44 px, 44 px high | in reading order | “Change: The address uses short words, not codes” | fixed words | pointer over: colours: text --accent-hover; ground transparent; edge 0 solid --line. pressed: colours: text --accent-pressed; ground transparent; edge 0 solid --line. keyboard focus: outline: --edge-focus solid --focus. off: colours: text --muted; ground transparent; edge 0 solid --line, type: --text-12, --weight-400, --leading-text, cursor: default, underline: none. 820 px: size: min-height --size-touch. 390 px: size: min-height --size-touch |
| Field, long | width 100%; min-height --size-72 | --space-6 --space-10 | – | --radius-8 | text --ink; ground --surface; edge --edge solid --line-strong | --text-14, --weight-400, --leading-text | – | default | at least 44 × 44 px, grows with its text | in reading order | the words of its label | ticket.description | keyboard focus: outline: --edge-focus solid --focus |
| Button, main | min-height --size-34 | --space-6 --space-14 | --space-6 | --radius-8 | text --on-accent; ground --accent; edge --edge solid --line; edge colour --accent | --text-13, --weight-600, --leading-tight | – | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | fixed words | pointer over: colours: text --on-accent; ground --accent-hover; edge --edge solid --line; edge colour --accent-hover. pressed: colours: text --on-accent; ground --accent-pressed; edge --edge solid --line; edge colour --accent-pressed. keyboard focus: outline: --edge-focus solid --focus. off: colours: text --off-ink; ground --off-bg; edge --edge solid --line; edge colour --line, cursor: default. 820 px: size: min-height --size-touch. 390 px: size: min-height --size-touch |
| Button | min-height --size-34 | --space-6 --space-14 | --space-6 | --radius-8 | text --ink; ground --surface; edge --edge solid --line | --text-13, --weight-600, --leading-tight | – | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | fixed words | pointer over: colours: text --ink; ground --tint; edge --edge solid --line. pressed: colours: text --ink; ground --tint-pressed; edge --edge solid --line. keyboard focus: outline: --edge-focus solid --focus. off: colours: text --off-ink; ground --off-bg; edge --edge solid --line; edge colour --line, cursor: default. 820 px: size: min-height --size-touch. 390 px: size: min-height --size-touch |
| Chip, at work | min-height --size-24 | --space-2 --space-8 | --space-4 | --radius-round | text --work-ink; ground --work-bg; edge --edge solid transparent | --text-12, --weight-700, --leading-tight | – | default | not clickable | not reached | its words | release.state | none |
| Line of the list, open | – | --space-8 0 | --space-12 | – | text --ink | --text-15, --weight-400, --leading-text | – | default | not clickable | not reached | its words | before-go.lines[].ok | none |
| Line of the list, what is missing | – | 0 | – | – | text --muted | --text-13, --weight-400, --leading-text | – | default | not clickable | not reached | its words | before-go.lines[].text | none |
| Line, plain | – | --space-8 --space-10 | --space-8 | --radius-8 | text --body; ground --surface-quiet; edge --edge solid --line | --text-12, --weight-400, --leading-text | – | default | not clickable | not reached | its words (status) | fixed words | none |
| Go and Not yet | – | 0 | --space-8 | – | text --ink | --text-15, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | none |
| Button, big | min-height --size-56 | --space-10 --space-24 | --space-6 | --radius-16 | text --on-accent; ground --accent; edge --edge solid --line; edge colour --accent | --text-19, --weight-800, --leading-tight | – | pointer | at least 44 × 44 px, 56 px high | in reading order | its words | fixed words | pointer over: colours: text --on-accent; ground --accent-hover; edge --edge solid --line; edge colour --accent-hover. pressed: colours: text --on-accent; ground --accent-pressed; edge --edge solid --line; edge colour --accent-pressed. keyboard focus: outline: --edge-focus solid --focus. off: colours: text --off-ink; ground --off-bg; edge --edge solid --line; edge colour --line, cursor: default |
| Button, big second | min-height --size-56 | --space-10 --space-24 | --space-6 | --radius-16 | text --ink; ground --surface; edge --edge solid --line | --text-19, --weight-800, --leading-tight | – | pointer | at least 44 × 44 px, 56 px high | in reading order | its words | fixed words | pointer over: colours: text --ink; ground --tint; edge --edge solid --line. pressed: colours: text --ink; ground --tint-pressed; edge --edge solid --line. keyboard focus: outline: --edge-focus solid --focus. off: colours: text --off-ink; ground --off-bg; edge --edge solid --line; edge colour --line, cursor: default |
| Line under Go | – | 0 | – | – | text --muted | --text-13, --weight-400, --leading-text | – | default | not clickable | not reached | its words | release.handover, release.branch, project.base_branch | none |
| Line, failed | – | --space-8 --space-10 | --space-8 | --radius-8 | text --bad-ink; ground --bad-bg; edge --edge solid --line; edge colour --bad-line | --text-12, --weight-400, --leading-text | – | default | not clickable | not reached | its words (alert) | fixed words | none |
| Link in a line, failed | – | 0 | --space-4 | – | text --bad-ink; ground transparent; edge 0 solid --line | --text-12, --weight-600, --leading-text | – | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | fixed words | keyboard focus: outline: --edge-focus solid --focus. off: colours: text --muted; ground transparent; edge 0 solid --line, type: --text-12, --weight-400, --leading-text, cursor: default, underline: none. 820 px: size: min-height --size-touch. 390 px: size: min-height --size-touch |

## Part: go.seen

### States

| State | Enters by | Leaves by | Data | Keyboard |
|---|---|---|---|---|
| `unseen` | the page opens while this is so; or the pointer leaves (from hover) | click on a picture → open; click on “Seen” → seen; the pointer is over a picture → hover; Tab to a picture → focus; the pointer presses a picture → pressed | test_case.proof_file (pictures), ticket.title, release.pictures_seen | Tab: each picture, then Seen |
| `hover` | the pointer is over a picture (from unseen) | the pointer leaves → unseen; click on the picture → open | test_case.proof_file (pictures), ticket.title, release.pictures_seen | Tab: each picture, then Seen |
| `pressed` | the pointer presses a picture (from unseen) | the pointer is let go → open | test_case.proof_file (pictures), ticket.title, release.pictures_seen | Tab: each picture, then Seen |
| `focus` | Tab to a picture (from unseen) | Enter on the picture → open; Tab goes on → unseen | test_case.proof_file (pictures), ticket.title, release.pictures_seen | the focus is on the first picture |
| `open` | click on a picture (from unseen) | click on “Next picture” or the right arrow → last; Esc or click on “Close” → some | test_case.proof_file (pictures), ticket.title, release.pictures_seen | the focus goes to “Next picture”; Tab stays in the window; Esc closes it |
| `last` | click on “Next picture” or the right arrow (from open) | Esc or click on “Close” → seen | test_case.proof_file (pictures), ticket.title, release.pictures_seen | the focus goes to “Close”; Tab stays in the window; Esc closes it |
| `some` | Esc or click on “Close” (from open) | the other two are opened, or click on “Seen” → seen | test_case.proof_file (pictures), ticket.title, release.pictures_seen | Tab: each picture, then Seen |
| `seen` | click on “Seen” (from unseen) | a new ticket joins with its picture → some | test_case.proof_file (pictures), ticket.title, release.pictures_seen | Tab: each picture, then Seen |
| `missing` | the page opens while this is so | click on “Seen” → seen | test_case.proof_file (pictures), ticket.title, release.pictures_seen | Tab: each picture, then Seen |
| `many` | the page opens while this is so | click on a picture → open | test_case.proof_file (pictures), ticket.title, release.pictures_seen | Tab: each picture, then Seen |

### The seventeen kinds

| Kind | State, or why there is none |
|---|---|
| empty | `go.seen.missing` |
| loading | none: it comes with the list: go.list.loading |
| normal | `go.seen.unseen` |
| long text | none: a long name wraps inside the box |
| Vietnamese text | none: the name is the ticket’s title |
| many | `go.seen.many` |
| too many | none: the boxes go on to the next row |
| pointer over | `go.seen.hover` |
| pressed | `go.seen.pressed` |
| keyboard focus | `go.seen.focus` |
| disabled with its reason | none: a picture can always be opened |
| at work | none: nothing runs |
| done | `go.seen.seen` |
| failed | none: a picture that does not load is shown as none: go.seen.missing |
| not connected | none: the list says it: go.list.offline |
| changed by somebody else meanwhile | `go.seen.seen` |
| no right to change | none: opening is reading; “Seen” is off: go.send.no_right |

### Values

| Element | Size | Padding | Gap | Radius | Colours | Type size, weight, line height | Layer | Cursor | Click area on touch | Tab | Screen reader says | Data field | Changes |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Page of the team | width 100%; max-width --size-board | 0 | – | --radius-34 | text --ink; ground --page; edge --edge solid --line | --text-15, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | 820 px: radius: --radius-22. 390 px: radius: --radius-22 |
| Page, left column | – | --space-34 --space-40 | --space-24 | – | text --ink | --text-15, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | 820 px: padding: --space-24 --space-28. 390 px: padding: --space-20 --space-14, gap: --space-16 |
| Chip, done | min-height --size-24 | --space-2 --space-8 | --space-4 | --radius-round | text --ok-ink; ground --ok-bg; edge --edge solid transparent | --text-12, --weight-700, --leading-tight | – | default | not clickable | not reached | its words | release.state | none |
| Before it goes out | – | 0 | --space-10 | – | text --ink | --text-15, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | none |
| Before it goes out, head | – | 0 | – | – | text --ink | --text-22, --weight-800, --leading-tight | – | default | not clickable | not reached | its words | fixed words | none |
| Line of the list, done | – | --space-8 0 | --space-12 | – | text --ink | --text-15, --weight-400, --leading-text | – | default | not clickable | not reached | its words | before-go.lines[].ok | none |
| Line of the list, words | – | 0 | – | – | text --ink | --text-15, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | none |
| Line of the list, open | – | --space-8 0 | --space-12 | – | text --ink | --text-15, --weight-400, --leading-text | – | default | not clickable | not reached | its words | before-go.lines[].ok | none |
| Line of the list, what is missing | – | 0 | – | – | text --muted | --text-13, --weight-400, --leading-text | – | default | not clickable | not reached | its words | before-go.lines[].text | none |
| Pictures for the demo | – | 0 | --space-10 | – | text --ink | --text-15, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | none |
| Picture | min-height --size-128 | --space-12 | --space-6 | --radius-16 | text --picture-ink; ground transparent; edge --edge-focus dashed --line-dashed | --text-13, --weight-400, --leading-text | – | pointer | at least 44 × 44 px, grows with its text | in reading order | its words | test_case.proof_file, ticket.title | pointer over: colours: text --picture-ink; ground --tint; edge --edge-focus dashed --line-dashed. pressed: colours: text --picture-ink; ground --tint-pressed; edge --edge-focus dashed --line-dashed. keyboard focus: outline: --edge-focus solid --focus |
| Button | min-height --size-34 | --space-6 --space-14 | --space-6 | --radius-8 | text --ink; ground --surface; edge --edge solid --line | --text-13, --weight-600, --leading-tight | – | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | fixed words | pointer over: colours: text --ink; ground --tint; edge --edge solid --line. pressed: colours: text --ink; ground --tint-pressed; edge --edge solid --line. keyboard focus: outline: --edge-focus solid --focus. off: colours: text --off-ink; ground --off-bg; edge --edge solid --line; edge colour --line, cursor: default. 820 px: size: min-height --size-touch. 390 px: size: min-height --size-touch |
| Page, right column | – | --space-32 --space-34 | --space-20 | – | text --ink; ground --surface-quiet | --text-15, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | 820 px: padding: --space-24 --space-28. 390 px: padding: --space-20 --space-14, gap: --space-16 |
| Chosen for you | – | 0 | --space-10 | – | text --ink | --text-15, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | none |
| A choice | – | --space-8 0 | --space-12 | – | text --ink | --text-15, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | none |
| A choice, words | – | 0 | – | – | text --ink | --text-15, --weight-700, --leading-text | – | default | not clickable | not reached | its words | ai_question.answer | none |
| A choice, tickets | – | 0 | – | – | text --muted | --text-13, --weight-400, --leading-text | – | default | not clickable | not reached | its words | ai_question.ticket_id, ticket.blocked_by | none |
| Link | – | 0 | --space-4 | – | text --accent; ground transparent; edge 0 solid --line | --text-12, --weight-600, --leading-text | – | pointer | at least 44 × 44 px, 44 px high | in reading order | “Change: The address uses short words, not codes” | fixed words | pointer over: colours: text --accent-hover; ground transparent; edge 0 solid --line. pressed: colours: text --accent-pressed; ground transparent; edge 0 solid --line. keyboard focus: outline: --edge-focus solid --focus. off: colours: text --muted; ground transparent; edge 0 solid --line, type: --text-12, --weight-400, --leading-text, cursor: default, underline: none. 820 px: size: min-height --size-touch. 390 px: size: min-height --size-touch |
| Go and Not yet | – | 0 | --space-8 | – | text --ink | --text-15, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | none |
| Button, big | min-height --size-56 | --space-10 --space-24 | --space-6 | --radius-16 | text --on-accent; ground --accent; edge --edge solid --line; edge colour --accent | --text-19, --weight-800, --leading-tight | – | pointer | at least 44 × 44 px, 56 px high | in reading order | its words | fixed words | pointer over: colours: text --on-accent; ground --accent-hover; edge --edge solid --line; edge colour --accent-hover. pressed: colours: text --on-accent; ground --accent-pressed; edge --edge solid --line; edge colour --accent-pressed. keyboard focus: outline: --edge-focus solid --focus. off: colours: text --off-ink; ground --off-bg; edge --edge solid --line; edge colour --line, cursor: default |
| Button, big second | min-height --size-56 | --space-10 --space-24 | --space-6 | --radius-16 | text --ink; ground --surface; edge --edge solid --line | --text-19, --weight-800, --leading-tight | – | pointer | at least 44 × 44 px, 56 px high | in reading order | its words | fixed words | pointer over: colours: text --ink; ground --tint; edge --edge solid --line. pressed: colours: text --ink; ground --tint-pressed; edge --edge solid --line. keyboard focus: outline: --edge-focus solid --focus. off: colours: text --off-ink; ground --off-bg; edge --edge solid --line; edge colour --line, cursor: default |
| Line under Go | – | 0 | – | – | text --muted | --text-13, --weight-400, --leading-text | – | default | not clickable | not reached | its words | release.handover, release.branch, project.base_branch | none |
| Dialog | width --size-dialog; max-width 100% | --space-20 | --space-14 | --radius-12 | text --ink; ground --surface; edge --edge solid --line; shadow --shadow-pop | --text-13, --weight-400, --leading-text | – | default | not clickable | not reached | “KAN-201 Remember the last filter” (dialog) | fixed words | none |
| Picture, opened | min-height --size-output | --space-20 | – | --radius-12 | text --picture-ink; ground --surface-quiet; edge --edge solid --line | --text-13, --weight-400, --leading-text | – | default | not clickable | not reached | its words | test_case.proof_file | none |
| Button, main | min-height --size-34 | --space-6 --space-14 | --space-6 | --radius-8 | text --on-accent; ground --accent; edge --edge solid --line; edge colour --accent | --text-13, --weight-600, --leading-tight | – | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | fixed words | pointer over: colours: text --on-accent; ground --accent-hover; edge --edge solid --line; edge colour --accent-hover. pressed: colours: text --on-accent; ground --accent-pressed; edge --edge solid --line; edge colour --accent-pressed. keyboard focus: outline: --edge-focus solid --focus. off: colours: text --off-ink; ground --off-bg; edge --edge solid --line; edge colour --line, cursor: default. 820 px: size: min-height --size-touch. 390 px: size: min-height --size-touch |
| Picture, none | min-height --size-128 | --space-12 | --space-6 | --radius-16 | text --picture-ink; ground transparent; edge --edge-focus dashed --line-dashed | --text-13, --weight-400, --leading-text | – | pointer | not clickable | not reached | its words | ticket.title | none |
