# The first look (C5)

Built by #540 (C5). Board: `BoardAiFirst`.

How to read this page: open `firstlook.html` in a browser, no server or network needed; `firstlook.html?state=<id>` shows one state. `README.md` says how the pages, the lists and the names fit together, and what wins when two texts differ. The tables below are read from the page itself, so the page and its table cannot differ.

## Decided here

| What | Decided | The other choice, and why not |
|---|---|---|
| When | The first time somebody opens Board AI in a project where `chosen` is null. It takes the place of the desk and its tabs | A window over the desk: the desk has nothing to show yet |
| Which one is suggested | “Help me”: marked “Suggested”, with the filled button | None: the owner has nothing to go by |
| What each one says | What it does in at most five lines, and what it costs | A list of all the settings |
| “Not here” | A quiet card, as large as the others | A small link “No, thanks”: it is a fair choice |
| No way to close it | Another tab of the app or the board leaves it, and it is there again the next time. Until then Board AI looks and changes nothing | “Later”: a fourth choice that means the same |
| After a choice | The desk opens, before its first round, and the first round has a time | A message “Saved” |
| Somebody else chose in the meantime | The page says who and what, and leads to the desk | The second choice wins without a word |
| What “Help me” costs | “once a day, and when you press “Check the board now”. The same for each question to a team.” | “At most once a day”: a round by hand uses the plan too |
| When the first round is | “With the first two, the first round is tomorrow at 08:00.” | For all three: “Not here” has no round |

## Rules

- Who may choose: who may change the settings of the project. The others see the three cards with a reason.
- An update never writes a choice: `chosen` stays null, and every kind asks at most (#536).
- Without a Claude account or without a team “Help me” can still be chosen, and the card says what does not work until then.
- The same choices stand on top of the settings (`aisettings.page`).
- The focus is on the heading when the page opens; Tab goes to the first card.
- “Not here” opens the desk as `desk.page.off`.
- “Uses your Claude plan” stands only on “Help me”: it is the only one that costs something.

## What the page needs from the server beyond the ticket

- Saving a choice while another one is there: 409 with who and when.

## Before and after

`firstlook.html?state=firstlook.page.normal&before=1`: the panel opens at once, and nobody asks how much an AI may do.

<!-- made by check.mjs --write: do not edit below -->

## Part: firstlook.page

### States

| State | Enters by | Leaves by | Data | Keyboard |
|---|---|---|---|---|
| `normal` | the page opens while this is so; or the pointer leaves (from hover); or Tab goes on (from focus); or the right is given (from no_right); or the connection is back (from offline); or the answer arrives (from loading) | click on “Help me” → saving_help; click on “Only tell me” → saving_tell; click on “Not here” → saving_off; the pointer is over “Help me” → hover; Tab to “Help me” → focus; somebody else chooses → changed; the connection is lost → offline | chosen (null): once for each project; the choice is written to ops.board_ai | the focus is on the heading; Tab goes from card to card, Enter chooses the one that has the focus; Esc does nothing: there is nothing to close |
| `hover` | the pointer is over “Help me” (from normal) | the pointer leaves → normal; the pointer presses “Help me” → pressed | chosen (null): once for each project; the choice is written to ops.board_ai | the focus is on the heading; Tab goes from card to card, Enter chooses the one that has the focus; Esc does nothing: there is nothing to close |
| `pressed` | the pointer presses “Help me” (from hover) | the pointer is let go → saving_help | chosen (null): once for each project; the choice is written to ops.board_ai | the focus is on the heading; Tab goes from card to card, Enter chooses the one that has the focus; Esc does nothing: there is nothing to close |
| `focus` | Tab to “Help me” (from normal) | Enter → saving_help; Tab goes on → normal | chosen (null): once for each project; the choice is written to ops.board_ai | “Help me” has the focus; Enter chooses it |
| `saving_tell` | click on “Only tell me” (from normal); or click on “Only tell me” (from failed); or click on “Only tell me” (from no_account); or click on “Only tell me” (from no_team) | the board has kept it → first_round; the request fails → failed | mode (`tell`) | the button keeps the focus |
| `saving_help` | click on “Help me” (from normal); or the pointer is let go (from pressed); or Enter (from focus); or click on “Try again” (from failed); or click on “Help me” (from no_account); or click on “Help me” (from no_team) | the board has kept it → first_round; the request fails → failed | mode (`help`) | the button keeps the focus |
| `saving_off` | click on “Not here” (from normal); or click on “Not here” (from failed); or click on “Not here” (from no_account); or click on “Not here” (from no_team) | the board has kept it → off_first; the request fails → failed | mode (`off`) | the button keeps the focus |
| `failed` | the request fails (from saving_tell); or the request fails (from saving_help); or the request fails (from saving_off) | click on “Try again” → saving_help; click on “Only tell me” → saving_tell; click on “Not here” → saving_off | chosen (null): once for each project; the choice is written to ops.board_ai | the focus goes to “Try again”, which sends the same choice again |
| `changed` | somebody else chooses (from normal) | click on “Open Board AI” → first_round | the event `settings`: chosen by another member | the focus goes to “Open Board AI” only when the person uses the page; else it stays |
| `no_account` | the page opens while this is so | click on “Help me” → saving_help; click on “Only tell me” → saving_tell; click on “Not here” → saving_off | no Claude account is connected | the focus is on the heading; Tab goes from card to card, Enter chooses the one that has the focus; Esc does nothing: there is nothing to close |
| `no_team` | the page opens while this is so | click on “Help me” → saving_help; click on “Only tell me” → saving_tell; click on “Not here” → saving_off | the project has no AI team | the focus is on the heading; Tab goes from card to card, Enter chooses the one that has the focus; Esc does nothing: there is nothing to close |
| `no_right` | the page opens while this is so | the right is given → normal | the rights of the member | Tab leads to the three buttons; they cannot be pressed and say why |
| `offline` | the page opens while this is so; or the connection is lost (from normal) | the connection is back → normal | chosen (null): once for each project; the choice is written to ops.board_ai | Tab leads to the three buttons; they cannot be pressed and say why |
| `loading` | the page opens while this is so; or click on “Try again” (from load_failed) | the answer arrives → normal; the request fails → load_failed | chosen (null): once for each project; the choice is written to ops.board_ai | nothing to reach |
| `load_failed` | the request fails (from loading) | click on “Try again” → loading | chosen (null): once for each project; the choice is written to ops.board_ai | the focus goes to “Try again” |

### The seventeen kinds

| Kind | State, or why there is none |
|---|---|
| empty | none: the three choices are always there |
| loading | `firstlook.page.loading` |
| normal | `firstlook.page.normal` |
| long text | none: its sentences are the board’s own |
| Vietnamese text | none: the words of the app are English |
| many | none: three choices, always the same |
| too many | none: three choices, always the same |
| pointer over | `firstlook.page.hover` |
| pressed | `firstlook.page.pressed` |
| keyboard focus | `firstlook.page.focus` |
| disabled with its reason | `firstlook.page.no_right`, `firstlook.page.offline`, `firstlook.page.changed` |
| at work | `firstlook.page.saving_tell`, `firstlook.page.saving_help`, `firstlook.page.saving_off` |
| done | none: the choice leads to desk.page.first_round or desk.page.off_first |
| failed | `firstlook.page.failed`, `firstlook.page.load_failed` |
| not connected | `firstlook.page.offline` |
| changed by somebody else meanwhile | `firstlook.page.changed` |
| no right to change | `firstlook.page.no_right` |

### Values

| Element | Size | Padding | Gap | Radius | Colours | Type size, weight, line height | Layer | Cursor | Click area on touch | Tab | Screen reader says | Data field | Changes |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Page of Board AI | width 100%; max-width --width-1280 | 0 | – | --radius-34 | text --night-ink; ground --night-bg; edge --edge solid --line | --text-15, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | 820 px: radius: --radius-22. 390 px: radius: --radius-22 |
| Head of the page | min-height --size-pop | --space-28 --space-40 | --space-24 | – | text --head-ink; ground --night-bg | --text-15, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | 820 px: padding: --space-20 --space-28. 390 px: size: min-height 0, padding: --space-12 --space-14 --space-20, gap: --space-14 |
| Head, date | – | 0 | – | – | text --head-sub | --text-15, --weight-400, --leading-text | – | default | not clickable | not reached | its words | project.name, day.at, day.next_look, day.next_full | none |
| Head, title | max-width --size-column | 0 | – | – | text --head-ink | --text-56, --weight-800, --leading-tight | – | default | not clickable | not reached | its words | fixed words | 820 px: type: --text-42, --weight-800, --leading-tight. 390 px: type: --text-27, --weight-800, --leading-tight |
| Head, sentence | – | 0 | – | – | text --head-sub | --text-17, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | none |
| Character | width --size-figure; height --size-figure | 0 | – | – | text --head-ink | --text-15, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | 820 px: size: width --size-figure-head; height --size-figure-head. 390 px: size: width --size-84; height --size-84 |
| Card, what an AI says | – | --space-24 | --space-14 | --radius-22 | text --board-ink; ground --ai-says | --text-15, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | 390 px: padding: --space-16 --space-14 |
| Button | width 100%; min-height --size-touch | --space-6 --space-16 | --space-6 | --radius-10 | text --ink; ground --surface; edge --edge solid --line; edge colour --muted | --text-14, --weight-700, --leading-tight | – | pointer | at least 44 × 44 px, 44 px high | in reading order | “Choose: Only tell me” | fixed words | pointer over: colours: text --ink; ground --tint; edge --edge solid --line; edge colour --muted. pressed: colours: text --ink; ground --tint-pressed; edge --edge solid --line; edge colour --muted. keyboard focus: outline: --edge-focus solid --focus. off: colours: text --off-ink; ground --off-bg; edge --edge solid --line; edge colour --muted, cursor: default |
| Card, done | – | --space-24 | --space-14 | --radius-22 | text --board-ink; ground --ai-done | --text-15, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | 390 px: padding: --space-16 --space-14 |
| Suggested | – | --space-2 --space-10 | – | --radius-round | text --note-paper; ground --ai-ink | --text-12, --weight-700, --leading-text | – | default | not clickable | not reached | its words | fixed words | none |
| Uses your Claude plan | – | --space-2 --space-8 | – | --radius-round | text --ai-ink; ground --ai-plan | --text-12, --weight-700, --leading-text | – | default | not clickable | not reached | its words | fixed words | none |
| Button, main | width 100%; min-height --size-touch | --space-6 --space-16 | --space-6 | --radius-10 | text --on-accent; ground --accent; edge --edge solid --line; edge colour --accent | --text-14, --weight-700, --leading-tight | – | pointer | at least 44 × 44 px, 44 px high | in reading order | “Choose: Help me” | fixed words | pointer over: colours: text --on-accent; ground --ai-hover; edge --edge solid --line; edge colour --ai-hover. pressed: colours: text --on-accent; ground --ai-pressed; edge --edge solid --line; edge colour --ai-pressed. keyboard focus: outline: --edge-focus solid --focus. off: colours: text --off-ink; ground --off-bg; edge --edge solid --line; edge colour --line, cursor: default |
| Card, plain | – | --space-24 | --space-14 | --radius-22 | text --ink; ground --surface-quiet; edge --edge solid --line | --text-15, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | 390 px: padding: --space-16 --space-14 |
| Page, left column | – | --space-32 --space-32 --space-34 --space-40 | --space-28 | – | text --night-ink | --text-15, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | 820 px: padding: --space-24 --space-28. 390 px: padding: --space-20 --space-14, gap: --space-20 |
| Line, failed | – | --space-8 --space-10 | --space-8 | --radius-8 | text --bad-ink; ground --bad-bg; edge --edge solid --line; edge colour --bad-line | --text-12, --weight-400, --leading-text | – | default | not clickable | not reached | its words (alert) | fixed words | none |
| Link in a line, failed | – | 0 | --space-4 | – | text --bad-ink; ground transparent; edge 0 solid --line | --text-14, --weight-700, --leading-text | – | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | fixed words | pressed: colours: text --board-ink; ground --tint-pressed; edge 0 solid --line. keyboard focus: outline: --edge-focus solid --focus. off: colours: text --muted; ground transparent; edge 0 solid --line, type: --text-14, --weight-400, --leading-text, cursor: default, underline: none. 820 px: size: min-height --size-touch. 390 px: size: min-height --size-touch |
| Line, plain | – | --space-8 --space-10 | --space-8 | --radius-8 | text --body; ground --surface-quiet; edge --edge solid --line | --text-12, --weight-400, --leading-text | – | default | not clickable | not reached | its words (status) | fixed words | none |
| Link in a line, plain | – | 0 | --space-4 | – | text --body; ground transparent; edge 0 solid --line | --text-14, --weight-700, --leading-text | – | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | fixed words | pressed: colours: text --board-ink; ground --tint-pressed; edge 0 solid --line. keyboard focus: outline: --edge-focus solid --focus. off: colours: text --muted; ground transparent; edge 0 solid --line, type: --text-14, --weight-400, --leading-text, cursor: default, underline: none. 820 px: size: min-height --size-touch. 390 px: size: min-height --size-touch |
| Line, needs you | – | --space-8 --space-10 | --space-8 | --radius-8 | text --warn-ink; ground --warn-bg; edge --edge solid --line; edge colour --warn-line | --text-12, --weight-400, --leading-text | – | default | not clickable | not reached | its words (status) | fixed words | none |
| Loading bar | width 80%; height --size-11 | 0 | – | --radius-6 | text --night-ink; ground --line-soft | --text-15, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | none |
