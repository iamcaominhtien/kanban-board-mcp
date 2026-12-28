# The goal of a release (A7a)

Built by #495 (A7a). Board: `AutoGoal`.

How to read this page: open `goal.html` in a browser, no server or network needed; `goal.html?state=<id>` shows one state. `README.md` says how the pages, the lists and the names fit together, and what wins when two texts differ. The tables below are read from the page itself, so the page and its table cannot differ.

## Decided here

| What | Decided | The other choice, and why not |
|---|---|---|
| The two answers of a point | Stacked, each with what it costs; the card has an orange edge, the colour of what needs you | Side by side and no edge, as `AutoGoal`: the cost wraps to many lines in half a column |
| Look of the page | The team’s own colours and heading type (Bricolage Grotesque, added under `fonts/`), from the board; the body type is the app’s Plus Jakarta Sans, which the board uses too. Windows, settings and cards keep the app’s look | The whole page in the app’s colours: it would not be the approved board |
| Sizes of the board | Rounded to the steps of `tokens.css`, no half pixels | The board’s exact half pixels: a second scale |
| Characters on the board | The avatars the app has today | The drawn characters: they come with story B |
| “Suggested. Projects have different tags.” | A chip “Suggested” and the reason under the answer, as the question card (A3) has it | The word inside the sentence: a second kind of answer button |
| After “Plan it” | A box with “Undo” for 10 seconds | A confirmation before: one more click on the common way |
| Which PM is asked | “Ask the PM of” with the team, before the first run | The board has no such field; with two teams the ticket needs one |
| A project with no team that has a PM | Says so, with “Open the teams”; the goal can be written by hand | An off button with no way out |
| Changing the goal of a ready or handed over release | Not possible; the page says so | Allowed: the table of #494 has no move for it from these states. For the owner to confirm |
| A released or closed release | The page is read only | - |
| Five points at once | All shown, with “Take all 5 suggestions” | Folded: each one blocks “Plan it” |
| Writing by hand | Every text of the goal opens an editor on a click (`goal.field.*`); it is read only while planning, ready, handed over, released, offline or without the right | Only the sentence by hand: #495 says the whole goal can be written by hand |
| Before anything is written | The six other fields stand there, each “Not written yet” | Hidden until the PM has run: then nobody can write them first |
| An answer in your own words | The same field at every point, on the page and in `goal.point.*` | Only on the card: the two would differ |
| After the goal changed | “See the plan”: the waiting tickets are checked again, then the plan is approved | “Approve” on the goal page: the check would be skipped |
| Goal, Plan and Release | Three links on top. A draft opens Goal, or Plan once it is planned; a running or later release opens Release | One long page |
| “Plan it” | The full width of the column, the line under it, as “Approve” on the plan page | A small button with the line beside it (`AutoGoal`): two shapes for the same step |
| Links and focus | Links are the text colour with an underline; focus is the app’s ring | The board’s blue links and orange rings: less contrast on the cream ground, and a second focus style |
| “Add a line” and “Ask again” | Both are there; the board has neither | As `AutoGoal` draws it: a line can then only be changed, and a failed or changed goal cannot be asked about again |
| A phone | The points that need you come before the goal | Under the goal: the person scrolls past all of it to find what is asked |

## Rules

- “Plan it” is off until every point is answered, and says which.
- A change of the goal while the release runs pauses it; it is approved again.
- “Ask again” reads the goal again and changes none of the person’s lines.
- A line that somebody else changed meanwhile is not overwritten: the person’s words are kept and they choose.
- “Undo” and “Stop” put the page back as it was before the click. The player draws one target for each, the page with no open point.
- After the last point is answered, an answer is changed by changing the goal’s own text: every text of it opens on a click.
- A click on a text of the goal opens its editor. “Save” and “Cancel” put the page back as it was before the click, with the open points still open (the page draws it from the state with two). Saving, failed and “changed by somebody else” are those of a line of “Done when” (`goal.field.*`), for a text too.
- “Not this time”, “What would make you say no” and “What must not break” are lists in the data: one line of the field is one entry.
- “Delete” in the editor of a line removes it at once; “Undo” puts it back while the line says “Line deleted”.

## What the page needs from the server beyond the ticket

- `release.points[]` with the text, the answers, which one is suggested and the answer given.

## Before and after

No screen of today changes: the goal page is new. A release ticket today opens the ticket window.

<!-- made by check.mjs --write: do not edit below -->

## Part: goal.page

### States

| State | Enters by | Leaves by | Data | Keyboard |
|---|---|---|---|---|
| `empty` | a new release, no goal yet | the goal sentence is typed → sentence | release.goal, release.points, release.state, ai_run.state | Tab: the fields of the goal from the top, then the questions, then the buttons |
| `sentence` | the page opens while this is so; or the goal sentence is typed (from empty) | click on “Ask the PM” → asking; click on “Plan it” → planning; the goal is deleted → empty | release.goal, release.points, release.state, ai_run.state | Tab: the fields of the goal from the top, then the questions, then the buttons |
| `asking` | click on “Ask the PM” (from sentence) | the PM writes the page and 2 points → two_open; the PM’s run fails → failed; click on “Stop” → sentence | release.goal, release.points, release.state, ai_run.state | Tab: the fields of the goal from the top, then the questions, then the buttons |
| `two_open` | the page opens while this is so; or the PM writes the page and 2 points (from asking) | click on a text of the goal → text_editing; click on an answer of the first point → one_open; click on an answer of the second point → second_answered; click on “Take both suggestions” → clear; click on “Ask again” → asking | release.goal, release.points, release.state, ai_run.state | Tab: the fields of the goal from the top, then the questions, then the buttons |
| `one_open` | click on an answer of the first point (from two_open) | click on “Ask again” → asking_again; click on an answer of the second point → clear; click on “Change” at the first point → two_open | release.goal, release.points, release.state, ai_run.state | Tab: the fields of the goal from the top, then the questions, then the buttons |
| `second_answered` | click on an answer of the second point (from two_open) | click on “Ask again” → asking_again; click on an answer of the first point → clear; click on “Change” at the second point → two_open | release.goal, release.points, release.state, ai_run.state | Tab: the fields of the goal from the top, then the questions, then the buttons |
| `clear` | the page opens while this is so; or click on “Take both suggestions” (from two_open) | click on a text of the goal → text_editing; click on “Ask again” → asking_again; click on “Plan it” → planning; the PM finds a new point → two_open | release.goal, release.points, release.state, ai_run.state | Tab: the fields of the goal from the top, then the questions, then the buttons |
| `asking_again` | the page opens while this is so; or click on “Ask again” (from one_open) | the PM’s run fails → failed_again; the PM writes the page with a point → one_open; the PM writes the page and no point, or click on “Stop” → clear | release.goal, release.points, release.state, ai_run.state | Tab: the fields of the goal from the top, then the questions, then the buttons |
| `many_open` | the page opens while this is so | click on “Take all 5 suggestions” → clear | release.goal, release.points, release.state, ai_run.state | Tab: the fields of the goal from the top, then the questions, then the buttons |
| `no_team` | the page opens while this is so | a team with a PM is made → sentence | release.goal, release.points, release.state, ai_run.state | Tab: the fields of the goal from the top, then the questions, then the buttons |
| `locked` | the page opens while this is so | the release is running again → approved; the release is released → final | release.goal, release.points, release.state, ai_run.state | Tab: nothing changes anything, the page is read |
| `final` | the page opens while this is so; or the release is released (from locked) | none: released and closed are last states of a release (table of #494) | release.goal, release.points, release.state, ai_run.state | Tab: nothing changes anything |
| `planning` | click on “Plan it” (from sentence) | click on “Undo” → clear; 10 s pass and the run goes on → planning | release.goal, release.points, release.state, ai_run.state | the focus goes to “Undo”; Enter takes it back |
| `failed_again` | the page opens while this is so; or the PM’s run fails (from asking_again) | click on “Ask again” → asking_again | release.goal, release.points, release.state, ai_run.state | Tab: the fields of the goal from the top, then the questions, then the buttons |
| `failed` | the page opens while this is so; or the PM’s run fails (from asking) | click on “Ask again” → asking | release.goal, release.points, release.state, ai_run.state | Tab: the fields of the goal from the top, then the questions, then the buttons |
| `by_hand` | the page opens while this is so | click on “Plan it” → planning; click on “Ask the PM” → asking | release.goal, release.points, release.state, ai_run.state | Tab: the fields of the goal from the top, then the questions, then the buttons |
| `approved` | the page opens while this is so; or the release is running again (from locked) | a change of the goal is saved → goal_changed | release.goal, release.points, release.state, ai_run.state | Tab: the fields of the goal from the top, then the questions, then the buttons |
| `goal_changed` | a change of the goal is saved (from approved) | click on “See the plan” → rechecking | release.goal, release.points, release.state, ai_run.state | Tab: the fields of the goal from the top, then the questions, then the buttons |
| `long` | the page opens while this is so | click on “Plan it” → planning | release.goal, release.points, release.state, ai_run.state | Tab: the fields of the goal from the top, then the questions, then the buttons |
| `vietnamese` | the page opens while this is so | click on “Plan it” → planning | release.goal, release.points, release.state, ai_run.state | Tab: the fields of the goal from the top, then the questions, then the buttons |
| `loading` | the page opens while this is so; or click on “Try again” (from load_failed) | the goal arrives → two_open; the request fails → load_failed | release.goal, release.points, release.state, ai_run.state | nothing to reach |
| `load_failed` | the request fails (from loading) | click on “Try again” → loading | release.goal, release.points, release.state, ai_run.state | the focus goes to “Try again” |
| `offline` | the page opens while this is so | the connection is back → two_open | release.goal, release.points, release.state, ai_run.state | Tab: the fields of the goal from the top, then the questions, then the buttons |
| `changed` | the page opens while this is so | 10 s pass → one_open | release.goal, release.points, release.state, ai_run.state | Tab: the fields of the goal from the top, then the questions, then the buttons |
| `no_right` | the page opens while this is so | the right is given → two_open | release.goal, release.points, release.state, ai_run.state | Tab: nothing changes anything, the page is read |

### The seventeen kinds

| Kind | State, or why there is none |
|---|---|
| empty | `goal.page.empty` |
| loading | `goal.page.loading` |
| normal | `goal.page.clear` |
| long text | `goal.page.long` |
| Vietnamese text | `goal.page.vietnamese` |
| many | `goal.page.many_open` |
| too many | none: the points scroll with the page |
| pointer over | none: its buttons are the button of the app: checks.panel.button_hover |
| pressed | none: its buttons are the button of the app: checks.panel.button_pressed |
| keyboard focus | none: its buttons are the button of the app: checks.panel.button_focus |
| disabled with its reason | `goal.page.empty`, `goal.page.two_open`, `goal.page.no_right` |
| at work | `goal.page.asking`, `goal.page.asking_again`, `goal.page.planning` |
| done | `goal.page.clear`, `goal.page.approved` |
| failed | `goal.page.failed`, `goal.page.load_failed` |
| not connected | `goal.page.offline` |
| changed by somebody else meanwhile | `goal.page.changed` |
| no right to change | `goal.page.no_right` |

### Values

| Element | Size | Padding | Gap | Radius | Colours | Type size, weight, line height | Layer | Cursor | Click area on touch | Tab | Screen reader says | Data field | Changes |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Page of the team | width 100%; max-width --size-board | 0 | – | --radius-34 | text --ink; ground --page; edge --edge solid --line | --text-15, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | 820 px: radius: --radius-22. 390 px: radius: --radius-22 |
| Page, left column | – | --space-34 --space-40 | --space-24 | – | text --ink | --text-15, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | 820 px: padding: --space-24 --space-28. 390 px: padding: --space-20 --space-14, gap: --space-16 |
| Page of a release, open | min-height --size-34 | 0 | – | – | text --ink | --text-15, --weight-700, --leading-text | – | default | not clickable | not reached | its words | fixed words | 820 px: size: min-height --size-touch. 390 px: size: min-height --size-touch |
| Link | – | 0 | --space-4 | – | text --accent; ground transparent; edge 0 solid --line | --text-12, --weight-600, --leading-text | – | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | fixed words | pointer over: colours: text --accent-hover; ground transparent; edge 0 solid --line. pressed: colours: text --accent-pressed; ground transparent; edge 0 solid --line. keyboard focus: outline: --edge-focus solid --focus. off: colours: text --muted; ground transparent; edge 0 solid --line, type: --text-12, --weight-400, --leading-text, cursor: default, underline: none. 820 px: size: min-height --size-touch. 390 px: size: min-height --size-touch |
| Why a page is not open yet | – | 0 | – | – | text --muted | --text-13, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | 820 px: size: min-height --size-touch. 390 px: size: min-height --size-touch |
| Chip, nothing yet | min-height --size-24 | --space-2 --space-8 | --space-4 | --radius-round | text --grey-ink; ground --grey-bg; edge --edge solid transparent | --text-12, --weight-700, --leading-tight | – | default | not clickable | not reached | its words | release.points[].answer | none |
| Field, long | width 100%; min-height --size-72 | --space-6 --space-10 | – | --radius-8 | text --ink; ground --surface; edge --edge solid --line-strong | --text-14, --weight-400, --leading-text | – | default | at least 44 × 44 px, grows with its text | in reading order | the words of its label | release.goal | keyboard focus: outline: --edge-focus solid --focus |
| Label of a part of the page | – | 0 | – | – | text --muted | --text-15, --weight-700, --leading-tight | – | default | not clickable | not reached | its words | fixed words | none |
| Goal, text to change | width calc(100% + --space-6 + --space-6); min-height --size-30 | --space-4 --space-6 | – | --radius-8 | text --muted; ground transparent; edge 0 solid transparent | --text-15, --weight-400, --leading-text | – | text | at least 44 × 44 px, 44 px high | in reading order | “For whom: Not written yet” | release.for_whom, release.example, release.not_this_time[], release.reject_if[], release.must_not_break[] | keyboard focus: outline: --edge-focus solid --focus. 820 px: size: width calc(100% + --space-6 + --space-6); min-height --size-touch. 390 px: size: width calc(100% + --space-6 + --space-6); min-height --size-touch |
| Page, right column | – | --space-32 --space-34 | --space-20 | – | text --ink; ground --surface-quiet | --text-15, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | 820 px: padding: --space-24 --space-28. 390 px: padding: --space-20 --space-14, gap: --space-16 |
| The PM’s words | – | --space-16 --space-20 | --space-6 | --radius-22 | text --ink; ground --surface | --text-17, --weight-400, --leading-text | – | default | not clickable | not reached | its words | release.points, ai_run.state | none |
| Avatar of an AI, small | width --size-24; height --size-24 | 0 | – | --radius-6 | text --team-frontend; ground --team-frontend-bg | --text-14, --weight-400, --leading-text | – | default | not clickable | not reached | nothing | fixed words | none |
| Button, main | min-height --size-34 | --space-6 --space-14 | --space-6 | --radius-8 | text --on-accent; ground --accent; edge --edge solid --line; edge colour --accent | --text-13, --weight-600, --leading-tight | – | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | fixed words | pointer over: colours: text --on-accent; ground --accent-hover; edge --edge solid --line; edge colour --accent-hover. pressed: colours: text --on-accent; ground --accent-pressed; edge --edge solid --line; edge colour --accent-pressed. keyboard focus: outline: --edge-focus solid --focus. off: colours: text --off-ink; ground --off-bg; edge --edge solid --line; edge colour --line, cursor: default. 820 px: size: min-height --size-touch. 390 px: size: min-height --size-touch |
| Button, big | min-height --size-56 | --space-10 --space-24 | --space-6 | --radius-16 | text --on-accent; ground --accent; edge --edge solid --line; edge colour --accent | --text-19, --weight-800, --leading-tight | – | pointer | at least 44 × 44 px, 56 px high | in reading order | its words | fixed words | pointer over: colours: text --on-accent; ground --accent-hover; edge --edge solid --line; edge colour --accent-hover. pressed: colours: text --on-accent; ground --accent-pressed; edge --edge solid --line; edge colour --accent-pressed. keyboard focus: outline: --edge-focus solid --focus. off: colours: text --off-ink; ground --off-bg; edge --edge solid --line; edge colour --line, cursor: default |
| Line under Plan it | – | 0 | – | – | text --muted | --text-15, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | none |
| Goal, sentence to change | width calc(100% + --space-6 + --space-6); min-height --size-30 | --space-4 --space-6 | – | --radius-8 | text --ink; ground transparent; edge 0 solid transparent | --text-42, --weight-800, --leading-head | – | text | at least 44 × 44 px, 44 px high | in reading order | “The goal: People keep their filters when they reload, share ” | release.goal | keyboard focus: outline: --edge-focus solid --focus. 820 px: size: width calc(100% + --space-6 + --space-6); min-height --size-touch. 390 px: size: width calc(100% + --space-6 + --space-6); min-height --size-touch, type: --text-27, --weight-800, --leading-head |
| Field | width 100%; min-height --size-34 | --space-6 --space-10 | – | --radius-8 | text --ink; ground --surface; edge --edge solid --line-strong | --text-14, --weight-400, --leading-text | – | default | not clickable | not reached | its words | release.pm_team, answer.text | 820 px: size: width 100%; min-height --size-touch. 390 px: size: width 100%; min-height --size-touch |
| Chip, at work | min-height --size-24 | --space-2 --space-8 | --space-4 | --radius-round | text --work-ink; ground --work-bg; edge --edge solid transparent | --text-12, --weight-700, --leading-tight | – | default | not clickable | not reached | its words | release.points[].answer, release.state | none |
| Button | min-height --size-34 | --space-6 --space-14 | --space-6 | --radius-8 | text --ink; ground --surface; edge --edge solid --line | --text-13, --weight-600, --leading-tight | – | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | fixed words | pointer over: colours: text --ink; ground --tint; edge --edge solid --line. pressed: colours: text --ink; ground --tint-pressed; edge --edge solid --line. keyboard focus: outline: --edge-focus solid --focus. off: colours: text --off-ink; ground --off-bg; edge --edge solid --line; edge colour --line, cursor: default. 820 px: size: min-height --size-touch. 390 px: size: min-height --size-touch |
| Chip, needs you | min-height --size-24 | --space-2 --space-8 | --space-4 | --radius-round | text --need-ink; ground --need-bg; edge --edge solid transparent; edge colour --need-bg | --text-12, --weight-700, --leading-tight | – | default | not clickable | not reached | its words | release.points[].answer, release.state | none |
| A line of the goal | width 100%; min-height --size-30 | --space-4 --space-6 | --space-10 | --radius-8 | text --ink; ground transparent; edge 0 solid transparent | --text-16, --weight-400, --leading-text | – | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | release.done_when[] | pointer over: colours: text --ink; ground --tint; edge 0 solid transparent. pressed: colours: text --ink; ground --tint-pressed; edge 0 solid transparent. keyboard focus: outline: --edge-focus solid --focus. 820 px: size: width 100%; min-height --size-touch. 390 px: size: width 100%; min-height --size-touch |
| Point card | – | --space-16 --space-20 | --space-12 | --radius-22 | text --ink; ground --surface; edge --edge-mark solid --warn-line | --text-15, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | none |
| Point, question | – | 0 | --space-10 | – | text --ink | --text-17, --weight-700, --leading-text | – | default | not clickable | not reached | its words | release.points[].text | none |
| Options | – | 0 | --space-8 | – | text --ink | --text-15, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | none |
| Option | width 100%; min-height --size-touch | --space-10 --space-12 | --space-12 | --radius-10 | text --ink; ground --surface; edge --edge solid --line | --text-15, --weight-400, --leading-text | – | pointer | at least 44 × 44 px, grows with its text | in reading order | its words | question.options[] | pointer over: colours: text --ink; ground --tint; edge --edge solid --line; edge colour --accent. pressed: colours: text --ink; ground --accent-soft; edge --edge solid --line; edge colour --accent. keyboard focus: outline: --edge-focus solid --focus. chosen: colours: text --ink; ground --accent-soft; edge --edge solid --line; edge colour --accent, cursor: default. off: colours: text --ink; ground --off-bg; edge --edge solid --line; edge colour --line, cursor: default |
| Option, name | – | 0 | – | – | text --ink | --text-14, --weight-700, --leading-text | – | pointer | not clickable | not reached | its words | question.options[].label | none |
| Chip, done | min-height --size-24 | --space-2 --space-8 | --space-4 | --radius-round | text --ok-ink; ground --ok-bg; edge --edge solid transparent | --text-12, --weight-700, --leading-tight | – | pointer | not clickable | not reached | its words | question.options[].suggested, release.points[].answer, release.state | none |
| Option, cost | – | 0 | – | – | text --muted | --text-12, --weight-400, --leading-text | – | pointer | not clickable | not reached | its words | question.options[].cost | none |
| Line, needs you | – | --space-8 --space-10 | --space-8 | --radius-8 | text --warn-ink; ground --warn-bg; edge --edge solid --line; edge colour --warn-line | --text-12, --weight-400, --leading-text | – | default | not clickable | not reached | its words (status) | fixed words | none |
| Link in a line, needs you | – | 0 | --space-4 | – | text --warn-ink; ground transparent; edge 0 solid --line | --text-12, --weight-600, --leading-text | – | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | fixed words | keyboard focus: outline: --edge-focus solid --focus. off: colours: text --muted; ground transparent; edge 0 solid --line, type: --text-12, --weight-400, --leading-text, cursor: default, underline: none. 820 px: size: min-height --size-touch. 390 px: size: min-height --size-touch |
| Goal, sentence | – | 0 | – | – | text --ink | --text-42, --weight-800, --leading-head | – | default | not clickable | not reached | its words | release.goal | 390 px: type: --text-27, --weight-800, --leading-head |
| Goal, text of a field | – | 0 | – | – | text --ink | --text-15, --weight-400, --leading-text | – | default | not clickable | not reached | its words | release.for_whom, release.example, release.not_this_time[], release.reject_if[], release.must_not_break[] | none |
| A line of the goal, read | width 100%; min-height --size-30 | --space-4 --space-6 | --space-10 | --radius-8 | text --ink; ground transparent; edge 0 solid transparent | --text-16, --weight-400, --leading-text | – | default | not clickable | not reached | its words | release.done_when[] | 820 px: size: width 100%; min-height --size-touch. 390 px: size: width 100%; min-height --size-touch |
| Box after Plan it | – | --space-14 --space-16 | --space-12 | --radius-16 | text --ok-ink; ground --ok-bg | --text-15, --weight-700, --leading-text | – | default | not clickable | not reached | its words | fixed words | none |
| Line, failed | – | --space-8 --space-10 | --space-8 | --radius-8 | text --bad-ink; ground --bad-bg; edge --edge solid --line; edge colour --bad-line | --text-12, --weight-400, --leading-text | – | default | not clickable | not reached | its words (alert) | fixed words | none |
| Link in a line, failed | – | 0 | --space-4 | – | text --bad-ink; ground transparent; edge 0 solid --line | --text-12, --weight-600, --leading-text | – | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | fixed words | keyboard focus: outline: --edge-focus solid --focus. off: colours: text --muted; ground transparent; edge 0 solid --line, type: --text-12, --weight-400, --leading-text, cursor: default, underline: none. 820 px: size: min-height --size-touch. 390 px: size: min-height --size-touch |
| Loading bar | width 80%; height --size-11 | 0 | – | --radius-6 | text --ink; ground --line-soft | --text-15, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | none |
| Line, plain | – | --space-8 --space-10 | --space-8 | --radius-8 | text --body; ground --surface-quiet; edge --edge solid --line | --text-12, --weight-400, --leading-text | – | default | not clickable | not reached | its words (status) | fixed words | none |

## Part: goal.point

### States

| State | Enters by | Leaves by | Data | Keyboard |
|---|---|---|---|---|
| `normal` | the page opens while this is so; or the pointer leaves (from hover) | the pointer is over an answer → hover; Tab to an answer → focus; the pointer presses an answer → pressed; click on an answer → saving; an own answer is typed → own | release.points[].text, release.points[].options[], release.points[].answer | Tab: each answer, the field, Send; Enter or Space picks |
| `hover` | the pointer is over an answer (from normal) | the pointer leaves → normal; click on an answer → saving | release.points[].text, release.points[].options[], release.points[].answer | Tab: each answer, the field, Send; Enter or Space picks |
| `pressed` | the pointer presses an answer (from normal) | the pointer is let go → saving; the pointer leaves → normal | release.points[].text, release.points[].options[], release.points[].answer | Tab: each answer, the field, Send; Enter or Space picks |
| `focus` | Tab to an answer (from normal) | Enter on the answer → saving; Tab goes on → normal | release.points[].text, release.points[].options[], release.points[].answer | the focus is on the first answer |
| `own` | an own answer is typed (from normal) | click on “Send” → saving; the field is emptied → normal | release.points[].text, release.points[].options[], release.points[].answer | Tab: each answer, the field, Send; Enter or Space picks |
| `saving` | click on an answer (from normal) | the board saves it → chosen; saving fails → failed | release.points[].text, release.points[].options[], release.points[].answer | Tab: each answer, the field, Send; Enter or Space picks |
| `chosen` | the board saves it (from saving) | click on “Change” → normal | release.points[].text, release.points[].options[], release.points[].answer | the focus goes to “Change” |
| `failed` | saving fails (from saving) | click on “Try again” → saving | release.points[].text, release.points[].options[], release.points[].answer | the focus goes to “Try again” |
| `long` | the page opens while this is so | click on an answer → saving | release.points[].text, release.points[].options[], release.points[].answer | Tab: each answer, the field, Send; Enter or Space picks |
| `vietnamese` | the page opens while this is so | click on an answer → saving | release.points[].text, release.points[].options[], release.points[].answer | Tab: each answer, the field, Send; Enter or Space picks |

### The seventeen kinds

| Kind | State, or why there is none |
|---|---|
| empty | none: a point always has a question |
| loading | none: it comes with the page: goal.page.loading |
| normal | `goal.point.normal` |
| long text | `goal.point.long` |
| Vietnamese text | `goal.point.vietnamese` |
| many | none: the page shows each point once: goal.page.two_open |
| too many | none: nothing limits how many there are |
| pointer over | `goal.point.hover` |
| pressed | `goal.point.pressed` |
| keyboard focus | `goal.point.focus` |
| disabled with its reason | none: an answer can always be chosen or changed while the release is a draft |
| at work | `goal.point.saving` |
| done | `goal.point.chosen` |
| failed | `goal.point.failed` |
| not connected | none: the page says it for all: goal.page.offline |
| changed by somebody else meanwhile | none: the page says it: goal.page.changed |
| no right to change | none: the page says it: goal.page.no_right |

### Values

| Element | Size | Padding | Gap | Radius | Colours | Type size, weight, line height | Layer | Cursor | Click area on touch | Tab | Screen reader says | Data field | Changes |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Page of the team | width 100%; max-width --size-column | 0 | – | --radius-34 | text --ink; ground --page; edge --edge solid --line | --text-15, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | 820 px: radius: --radius-22. 390 px: radius: --radius-22 |
| Page, left column | – | --space-34 --space-40 | --space-24 | – | text --ink | --text-15, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | 820 px: padding: --space-24 --space-28. 390 px: padding: --space-20 --space-14, gap: --space-16 |
| Point card | – | --space-16 --space-20 | --space-12 | --radius-22 | text --ink; ground --surface; edge --edge-mark solid --warn-line | --text-15, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | none |
| Point, question | – | 0 | --space-10 | – | text --ink | --text-17, --weight-700, --leading-text | – | default | not clickable | not reached | its words | release.points[].text | none |
| Options | – | 0 | --space-8 | – | text --ink | --text-15, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | none |
| Option | width 100%; min-height --size-touch | --space-10 --space-12 | --space-12 | --radius-10 | text --ink; ground --surface; edge --edge solid --line | --text-15, --weight-400, --leading-text | – | pointer | at least 44 × 44 px, grows with its text | in reading order | its words | question.options[] | pointer over: colours: text --ink; ground --tint; edge --edge solid --line; edge colour --accent. pressed: colours: text --ink; ground --accent-soft; edge --edge solid --line; edge colour --accent. keyboard focus: outline: --edge-focus solid --focus. chosen: colours: text --ink; ground --accent-soft; edge --edge solid --line; edge colour --accent, cursor: default. off: colours: text --ink; ground --off-bg; edge --edge solid --line; edge colour --line, cursor: default |
| Option, name | – | 0 | – | – | text --ink | --text-14, --weight-700, --leading-text | – | pointer | not clickable | not reached | its words | question.options[].label | none |
| Chip, done | min-height --size-24 | --space-2 --space-8 | --space-4 | --radius-round | text --ok-ink; ground --ok-bg; edge --edge solid transparent | --text-12, --weight-700, --leading-tight | – | pointer | not clickable | not reached | its words | question.options[].suggested | none |
| Option, cost | – | 0 | – | – | text --muted | --text-12, --weight-400, --leading-text | – | pointer | not clickable | not reached | its words | question.options[].cost | none |
| Field | width 100%; min-height --size-34 | --space-6 --space-10 | – | --radius-8 | text --ink; ground --surface; edge --edge solid --line-strong | --text-14, --weight-400, --leading-text | – | default | at least 44 × 44 px, 44 px high | in reading order | the words of its label | release.points[].answer | keyboard focus: outline: --edge-focus solid --focus. 820 px: size: width 100%; min-height --size-touch. 390 px: size: width 100%; min-height --size-touch |
| Button, main | min-height --size-34 | --space-6 --space-14 | --space-6 | --radius-8 | text --on-accent; ground --accent; edge --edge solid --line; edge colour --accent | --text-13, --weight-600, --leading-tight | – | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | fixed words | pointer over: colours: text --on-accent; ground --accent-hover; edge --edge solid --line; edge colour --accent-hover. pressed: colours: text --on-accent; ground --accent-pressed; edge --edge solid --line; edge colour --accent-pressed. keyboard focus: outline: --edge-focus solid --focus. off: colours: text --off-ink; ground --off-bg; edge --edge solid --line; edge colour --line, cursor: default. 820 px: size: min-height --size-touch. 390 px: size: min-height --size-touch |
| Link | – | 0 | --space-4 | – | text --accent; ground transparent; edge 0 solid --line | --text-12, --weight-600, --leading-text | – | pointer | at least 44 × 44 px, 44 px high | in reading order | “Change” | fixed words | pointer over: colours: text --accent-hover; ground transparent; edge 0 solid --line. pressed: colours: text --accent-pressed; ground transparent; edge 0 solid --line. keyboard focus: outline: --edge-focus solid --focus. off: colours: text --muted; ground transparent; edge 0 solid --line, type: --text-12, --weight-400, --leading-text, cursor: default, underline: none. 820 px: size: min-height --size-touch. 390 px: size: min-height --size-touch |
| Line, failed | – | --space-8 --space-10 | --space-8 | --radius-8 | text --bad-ink; ground --bad-bg; edge --edge solid --line; edge colour --bad-line | --text-12, --weight-400, --leading-text | – | default | not clickable | not reached | its words (alert) | fixed words | none |
| Link in a line, failed | – | 0 | --space-4 | – | text --bad-ink; ground transparent; edge 0 solid --line | --text-12, --weight-600, --leading-text | – | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | fixed words | keyboard focus: outline: --edge-focus solid --focus. off: colours: text --muted; ground transparent; edge 0 solid --line, type: --text-12, --weight-400, --leading-text, cursor: default, underline: none. 820 px: size: min-height --size-touch. 390 px: size: min-height --size-touch |

## Part: goal.field

### States

| State | Enters by | Leaves by | Data | Keyboard |
|---|---|---|---|---|
| `view` | the page opens while this is so; or the pointer leaves (from hover) | the pointer is over a line → hover; Tab to a line → focus; the pointer presses a line → pressed; click on a line → editing | release.done_when[] | Tab: each line, then “Add a line”; Enter opens a line, Esc closes it |
| `hover` | the pointer is over a line (from view) | the pointer leaves → view; click on the line → editing | release.done_when[] | Tab: each line, then “Add a line”; Enter opens a line, Esc closes it |
| `pressed` | the pointer presses a line (from view) | the pointer is let go → editing | release.done_when[] | Tab: each line, then “Add a line”; Enter opens a line, Esc closes it |
| `focus` | Tab to a line (from view) | Enter on the line → editing; Tab goes on → view | release.done_when[] | the focus is on the first line |
| `editing` | click on a line (from view) | Enter or click on “Save” → saving; Esc or click on “Cancel” → view; click on “Delete” → deleted | release.done_when[] | the focus goes into the field; Enter saves, Esc leaves it as it was |
| `deleted` | click on “Delete” (from editing) | click on “Undo”, or 10 s pass → view | release.done_when[] | the focus goes to “Undo” |
| `text_editing` | click on a text of the goal (from goal.page.two_open) | Esc or click on “Save” or “Cancel” → two_open | release.for_whom | the focus goes into the field; Esc leaves the text as it was |
| `saving` | Enter or click on “Save” (from editing) | the board saves it → view; somebody saved it first → refused; saving fails → failed | release.done_when[] | Tab: each line, then “Add a line”; Enter opens a line, Esc closes it |
| `refused` | somebody saved it first (from saving) | click on “Use theirs” → view; click on “Save mine” → saving | release.done_when[] | the focus goes to the field with your words |
| `failed` | saving fails (from saving) | click on “Try again” → saving | release.done_when[] | the focus goes to “Try again” |
| `empty` | the page opens while this is so | click on “Add a line” → editing | release.done_when[] | Tab: each line, then “Add a line”; Enter opens a line, Esc closes it |
| `many` | the page opens while this is so | click on a line → editing | release.done_when[] | Tab: each line, then “Add a line”; Enter opens a line, Esc closes it |

### The seventeen kinds

| Kind | State, or why there is none |
|---|---|
| empty | `goal.field.empty` |
| loading | none: it comes with the page: goal.page.loading |
| normal | `goal.field.view` |
| long text | none: the text of a line wraps: goal.page.long |
| Vietnamese text | none: a line is text like any other: goal.page.vietnamese |
| many | `goal.field.many` |
| too many | none: nothing limits how many there are |
| pointer over | `goal.field.hover` |
| pressed | `goal.field.pressed` |
| keyboard focus | `goal.field.focus` |
| disabled with its reason | none: a line can always be changed by somebody with the right |
| at work | `goal.field.saving` |
| done | `goal.field.view` |
| failed | `goal.field.failed` |
| not connected | none: the page says it for all: goal.page.offline |
| changed by somebody else meanwhile | `goal.field.refused` |
| no right to change | none: the page says it: goal.page.no_right |

### Values

| Element | Size | Padding | Gap | Radius | Colours | Type size, weight, line height | Layer | Cursor | Click area on touch | Tab | Screen reader says | Data field | Changes |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Page of the team | width 100%; max-width --size-column | 0 | – | --radius-34 | text --ink; ground --page; edge --edge solid --line | --text-15, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | 820 px: radius: --radius-22. 390 px: radius: --radius-22 |
| Page, left column | – | --space-34 --space-40 | --space-24 | – | text --ink | --text-15, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | 820 px: padding: --space-24 --space-28. 390 px: padding: --space-20 --space-14, gap: --space-16 |
| Label of a part of the page | – | 0 | – | – | text --muted | --text-15, --weight-700, --leading-tight | – | default | not clickable | not reached | its words | fixed words | none |
| A line of the goal | width 100%; min-height --size-30 | --space-4 --space-6 | --space-10 | --radius-8 | text --ink; ground transparent; edge 0 solid transparent | --text-16, --weight-400, --leading-text | – | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | release.done_when[] | pointer over: colours: text --ink; ground --tint; edge 0 solid transparent. pressed: colours: text --ink; ground --tint-pressed; edge 0 solid transparent. keyboard focus: outline: --edge-focus solid --focus. 820 px: size: width 100%; min-height --size-touch. 390 px: size: width 100%; min-height --size-touch |
| Link | – | 0 | --space-4 | – | text --accent; ground transparent; edge 0 solid --line | --text-12, --weight-600, --leading-text | – | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | fixed words | pointer over: colours: text --accent-hover; ground transparent; edge 0 solid --line. pressed: colours: text --accent-pressed; ground transparent; edge 0 solid --line. keyboard focus: outline: --edge-focus solid --focus. off: colours: text --muted; ground transparent; edge 0 solid --line, type: --text-12, --weight-400, --leading-text, cursor: default, underline: none. 820 px: size: min-height --size-touch. 390 px: size: min-height --size-touch |
| Field | width 100%; min-height --size-34 | --space-6 --space-10 | – | --radius-8 | text --ink; ground --surface; edge --edge solid --line-strong | --text-14, --weight-400, --leading-text | – | default | at least 44 × 44 px, 44 px high | in reading order | “Line of “Done when”” | release.done_when[] | keyboard focus: outline: --edge-focus solid --focus. 820 px: size: width 100%; min-height --size-touch. 390 px: size: width 100%; min-height --size-touch |
| Button, main, small | min-height --size-28 | --space-4 --space-10 | --space-6 | --radius-8 | text --on-accent; ground --accent; edge --edge solid --line; edge colour --accent | --text-12, --weight-600, --leading-tight | – | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | fixed words | pointer over: colours: text --on-accent; ground --accent-hover; edge --edge solid --line; edge colour --accent-hover. pressed: colours: text --on-accent; ground --accent-pressed; edge --edge solid --line; edge colour --accent-pressed. keyboard focus: outline: --edge-focus solid --focus. off: colours: text --off-ink; ground --off-bg; edge --edge solid --line; edge colour --line, cursor: default. 820 px: size: min-height --size-touch. 390 px: size: min-height --size-touch |
| Button, small | min-height --size-28 | --space-4 --space-10 | --space-6 | --radius-8 | text --ink; ground --surface; edge --edge solid --line | --text-12, --weight-600, --leading-tight | – | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | fixed words | pointer over: colours: text --ink; ground --tint; edge --edge solid --line. pressed: colours: text --ink; ground --tint-pressed; edge --edge solid --line. keyboard focus: outline: --edge-focus solid --focus. off: colours: text --off-ink; ground --off-bg; edge --edge solid --line; edge colour --line, cursor: default. 820 px: size: min-height --size-touch. 390 px: size: min-height --size-touch |
| Line, plain | – | --space-8 --space-10 | --space-8 | --radius-8 | text --body; ground --surface-quiet; edge --edge solid --line | --text-12, --weight-400, --leading-text | – | default | not clickable | not reached | its words (status) | fixed words | none |
| Link in a line, plain | – | 0 | --space-4 | – | text --body; ground transparent; edge 0 solid --line | --text-12, --weight-600, --leading-text | – | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | fixed words | keyboard focus: outline: --edge-focus solid --focus. off: colours: text --muted; ground transparent; edge 0 solid --line, type: --text-12, --weight-400, --leading-text, cursor: default, underline: none. 820 px: size: min-height --size-touch. 390 px: size: min-height --size-touch |
| Field, long | width 100%; min-height --size-72 | --space-6 --space-10 | – | --radius-8 | text --ink; ground --surface; edge --edge solid --line-strong | --text-14, --weight-400, --leading-text | – | default | at least 44 × 44 px, grows with its text | in reading order | “For whom” | release.for_whom | keyboard focus: outline: --edge-focus solid --focus |
| Line, needs you | – | --space-8 --space-10 | --space-8 | --radius-8 | text --warn-ink; ground --warn-bg; edge --edge solid --line; edge colour --warn-line | --text-12, --weight-400, --leading-text | – | default | not clickable | not reached | its words (status) | fixed words | none |
| Button | min-height --size-34 | --space-6 --space-14 | --space-6 | --radius-8 | text --ink; ground --surface; edge --edge solid --line | --text-13, --weight-600, --leading-tight | – | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | fixed words | pointer over: colours: text --ink; ground --tint; edge --edge solid --line. pressed: colours: text --ink; ground --tint-pressed; edge --edge solid --line. keyboard focus: outline: --edge-focus solid --focus. off: colours: text --off-ink; ground --off-bg; edge --edge solid --line; edge colour --line, cursor: default. 820 px: size: min-height --size-touch. 390 px: size: min-height --size-touch |
| Button, main | min-height --size-34 | --space-6 --space-14 | --space-6 | --radius-8 | text --on-accent; ground --accent; edge --edge solid --line; edge colour --accent | --text-13, --weight-600, --leading-tight | – | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | fixed words | pointer over: colours: text --on-accent; ground --accent-hover; edge --edge solid --line; edge colour --accent-hover. pressed: colours: text --on-accent; ground --accent-pressed; edge --edge solid --line; edge colour --accent-pressed. keyboard focus: outline: --edge-focus solid --focus. off: colours: text --off-ink; ground --off-bg; edge --edge solid --line; edge colour --line, cursor: default. 820 px: size: min-height --size-touch. 390 px: size: min-height --size-touch |
| Line, failed | – | --space-8 --space-10 | --space-8 | --radius-8 | text --bad-ink; ground --bad-bg; edge --edge solid --line; edge colour --bad-line | --text-12, --weight-400, --leading-text | – | default | not clickable | not reached | its words (alert) | fixed words | none |
| Link in a line, failed | – | 0 | --space-4 | – | text --bad-ink; ground transparent; edge 0 solid --line | --text-12, --weight-600, --leading-text | – | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | fixed words | keyboard focus: outline: --edge-focus solid --focus. off: colours: text --muted; ground transparent; edge 0 solid --line, type: --text-12, --weight-400, --leading-text, cursor: default, underline: none. 820 px: size: min-height --size-touch. 390 px: size: min-height --size-touch |
