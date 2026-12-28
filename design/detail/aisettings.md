# Settings › AI › Board AI (C1, C2, C3, C4b, C5)

`aisettings.page`: #535 (C1) for “How often” and “What it looks for”, #537 (C3) for “Teams”, #539 (C4b) for “The log”, #540 (C5) for the page and the three choices. `aisettings.may`: #536 (C2). Board: `BoardAiSettings`.

How to read this page: open `aisettings.html` in a browser, no server or network needed; `aisettings.html?state=<id>` shows one state. `README.md` says how the pages, the lists and the names fit together, and what wins when two texts differ. The tables below are read from the page itself, so the page and its table cannot differ.

## Decided here

| What | Decided | The other choice, and why not |
|---|---|---|
| One page | It is the last tab of Board AI, and Settings › AI › Board AI opens it | Two pages with the same switches |
| The three choices | “Only tell me”, “Help me”, “Not here” stand on top, because they set everything below | Only in the first look: nobody could find how to stop it |
| After one of them, a single change | The choice stays marked, and the list shows the change. Pressing the choice again sets everything below as it says | A fourth choice “Own”: nobody would choose it |
| Saving | Each control saves at once and says “Saved” for a moment | A button Save: the page is long and it would be out of sight |
| “Does it” that cannot be chosen | A lock in its place; above the list stands what it means | The word in grey: it looks like something that could be turned on somewhere |
| Never chosen (`chosen` is null) | None of the three is marked. Every kind stands on “Asks me”, and “Does it” is off with “Choose ‘Help me’ above first” | “Help me” marked: nobody chose it |
| The model | Four by size and effort, not by name. “Small, low effort” unless changed | The names of the models: they change |
| “Look at the board” | Off, every 15 or 30 minutes, every hour, every 2 or 4 hours | Any number from 15 to 240: nobody needs 37 minutes. The server still takes them |
| “Full round” | A button that opens the days and the time under it | Seven boxes that are always there |
| “Not here” | Looks and rounds stop. “Check the board now” still counts, once, and asks and changes nothing | It is off altogether: #540 keeps the button |
| “Stop a team that does not answer, and let it go on” | The eleventh kind, asks at most (#537) | “Restart”: sounds as if work was lost |
| More than on the board | “What it looks for” has the rows for the findings, “Dismissed” and the number on the sidebar; every row says its reason when it is off | Leave them out: the panel has them today, and they would have no place |

## Rules

- Every window and every answer about the days uses the words for older texts when `would_empty` is above 0: “430 entries are older than 90 days. Their text is emptied tonight and cannot come back.” before, “430 entries are older. Their text is emptied tonight at 03:00. Until then “Keep everything” keeps it.” after. This holds for every number of days, on both pages, also after “Try again”; a day that is not played has its own number.
- What the three choices write: #540, step 6. A change of one kind afterwards does not touch the others.
- “Never, not even with your yes” is a sentence, no setting.
- “Uses your Claude plan” stands beside each switch that costs tokens. On the other pages it stands beside each button that starts a turn or a team.
- Turning a day off names the standing requests that would stop, before it is saved.
- The next look and the next full round stand under “How often” and change with the setting.
- No account: the switches for AI are off, say why and lead to “Connect an account”.
- “Not here” keeps the kinds and the days as they are, off and grey, for the day it is turned on again.
- “Only tell me” turns AI help off. It names the standing requests that wait because of it.
- Values when nobody changed them: at most 8 findings, a dismissed one comes back only if it gets worse, the number on the sidebar on.
- “The log” (#539): the days of this project, and the check of all projects. Only an admin of the project can change the two; the others see them with one line that says so. The window that asks once more is that of the log page.

## What the page needs from the server beyond the ticket

- `next_look` and `next_full` in the answer of `PATCH …/ai/assist`, so that the line is right at once.
- `mode` (`tell`, `help`, `off` or null) as it was chosen last.
- 422 names the field, so that the line stands beside it.

## Before and after

`aisettings.html?state=aisettings.page.normal&before=1`: the settings of the Board health panel in 5.12 offer a time, days and two numbers, and nothing reads them.

<!-- made by check.mjs --write: do not edit below -->

## Part: aisettings.page

### States

| State | Enters by | Leaves by | Data | Keyboard |
|---|---|---|---|---|
| `normal` | the page opens while this is so; or click on “Settings” (from desk.page.normal); or click on “Settings” (from log.page.normal); or click on “Settings” (from log.entry.open); or click on “Settings” (from requests.list.normal); or click on “Change the days in Settings” (from requests.list.no_day); or click on “Change the days in Settings” (from requests.card.no_round); or the pointer leaves (from hover); or Tab goes on (from focus); or click on the switch (from saved); or Esc, a click beside it or on “Every hour” (from every_open); or Esc, a click beside it or on “Small, low effort” (from model_open); or click on “Cancel”, or Esc (from round_open); or click on “Cancel”, or Esc (from day_off); or click on “Cancel”, or Esc (from wrong_time); or click on “Help me” (from only_tell); or click on “Help me” (from not_here); or click on “Help me” (from unchosen); or the page is opened again (from ai_on); or the next full round uses AI (from limit); or the next full round uses AI (from nothing_new); or the next full round uses AI (from error); or the project goes on (from paused); or a team is added and the switch is turned on (from no_team); or click on “Every 2 hours”, then “Every hour” (from changed); or the connection is back (from offline); or the right is given (from no_right); or the answer arrives (from loading); or click on “Does it” of “Add a tag” (from aisettings.may.learned) | click on “Only tell me” → only_tell; click on “Not here” → not_here; click on “Every hour” → every_open; click on “Weekdays at 08:00” → round_open; click on “Small, low effort” → model_open; click on “On weekends too” → saving; the pointer is over a switch → hover; Tab to a switch → focus; the pointer is over a choice → hover; click on “Does it” of “Change a priority” → priority_does; click on “Empty after 90 days” → confirm; click on “Check the log now” → checking; click on “Today” → normal; click on “Log” → normal; click on “Standing requests” → normal; somebody else changes a setting → changed; the connection is lost → offline | ops.board_ai: every_minutes, time, days, weekend, ai, model, effort, stuck_days, wip_limit, max_insights, return_if_worse, badge_toast, may, ask_teams, chosen; mode | Tab goes through the three choices (← and → move in them), then every control in reading order; a change is saved at once |
| `hover` | the pointer is over a switch (from normal) | the pointer leaves → normal; the pointer is let go → saving | ops.board_ai: every_minutes, time, days, weekend, ai, model, effort, stuck_days, wip_limit, max_insights, return_if_worse, badge_toast, may, ask_teams, chosen; mode | Tab goes through the three choices (← and → move in them), then every control in reading order; a change is saved at once |
| `focus` | Tab to a switch (from normal) | Enter or Space → saving; Tab goes on → normal | ops.board_ai: every_minutes, time, days, weekend, ai, model, effort, stuck_days, wip_limit, max_insights, return_if_worse, badge_toast, may, ask_teams, chosen; mode | the switch has the focus; Space or Enter turns it |
| `saving` | click on “On weekends too” (from normal); or the pointer is let go (from hover); or Enter or Space (from focus); or click on the switch (from failed); or click on “Every 2 hours”, or Enter (from every_open); or click on “Medium, low effort”, or Enter (from model_open); or click on “Save”, or Enter (from round_open); or click on “Save” (from day_off) | the board has kept it → saved; the request fails → failed | PATCH …/ai/assist is on its way; the switch shows the new value at once | the switch keeps the focus |
| `saved` | the board has kept it (from saving) | click on the switch → normal | ops.board_ai: every_minutes, time, days, weekend, ai, model, effort, stuck_days, wip_limit, max_insights, return_if_worse, badge_toast, may, ask_teams, chosen; mode | the switch keeps the focus |
| `failed` | the request fails (from saving) | click on the switch → saving | the switch goes back to the old value | the switch keeps the focus |
| `every_open` | click on “Every hour” (from normal) | click on “Every 2 hours”, or Enter → saving; Esc, a click beside it or on “Every hour” → normal | ops.board_ai: every_minutes, time, days, weekend, ai, model, effort, stuck_days, wip_limit, max_insights, return_if_worse, badge_toast, may, ask_teams, chosen; mode | the focus goes to the first line of the list; ↑ and ↓ move in it, Enter chooses, Esc closes it |
| `model_open` | click on “Small, low effort” (from normal) | click on “Medium, low effort”, or Enter → saving; Esc, a click beside it or on “Small, low effort” → normal | the models of the connected account, smallest first | the focus goes to the first line of the list; ↑ and ↓ move in it, Enter chooses, Esc closes it |
| `round_open` | click on “Weekdays at 08:00” (from normal); or click on “Fri” (from day_off); or the time is right (from wrong_time) | click on “Fri” → day_off; something that is no time is typed → wrong_time; click on “Save”, or Enter → saving; click on “Cancel”, or Esc → normal | ops.board_ai: every_minutes, time, days, weekend, ai, model, effort, stuck_days, wip_limit, max_insights, return_if_worse, badge_toast, may, ask_teams, chosen; mode | the focus goes to “Save”; Esc cancels |
| `day_off` | click on “Fri” (from round_open) | click on “Fri” → round_open; click on “Save” → saving; click on “Cancel”, or Esc → normal | board_request.days with only this day | “Fri” keeps the focus |
| `wrong_time` | something that is no time is typed (from round_open) | the time is right → round_open; click on “Cancel”, or Esc → normal | 422 from the server says the same | the focus stays in the field |
| `only_tell` | click on “Only tell me” (from normal); or click on “Only tell me” (from not_here); or click on “Only tell me” (from unchosen) | click on “Help me” → normal; click on “Not here” → not_here | mode (`tell`): every kind “Asks me”, `comment` “Leaves it”, ai and ask_teams off; standing requests that are on wait and keep their switch | “Only tell me” has the focus |
| `not_here` | the page opens while this is so; or click on “Settings” (from desk.page.off); or click on “Settings” (from desk.page.off_first); or click on “Settings” (from desk.page.off_theirs); or click on “Not here” (from normal); or click on “Not here” (from only_tell); or click on “Not here” (from unchosen) | click on “Help me” → normal; click on “Only tell me” → only_tell | mode (`off`): no looks, no rounds, no note; `may` stays as it was | “Not here” has the focus |
| `unchosen` | the page opens while this is so | click on “Help me” → normal; click on “Only tell me” → only_tell; click on “Not here” → not_here | chosen (null): every kind at most “Asks me” | the focus is on “Help me” |
| `ai_off` | the page opens while this is so; or click on “Turn it on in Settings” (from desk.page.no_ai); or click on “Turn it on in Settings” (from requests.list.ai_off) | click on the switch → ai_on | ai (off), rounds[0].ai (`off`) | the focus goes to the switch “Let AI help with the round” |
| `ai_on` | click on the switch (from ai_off) | the page is opened again → normal | ai (on) | the switch keeps the focus |
| `no_account` | the page opens while this is so; or click on “Connect an account” (from desk.page.no_account); or click on “Connect an account” (from requests.list.no_account); or click on “Connect an account” (from answer.chat.no_account) | click on “Connect an account” → no_account | rounds[0].ai (`not_ready`) | the focus goes to “Connect an account” |
| `limit` | the page opens while this is so | the next full round uses AI → normal | rounds[0].ai (`limit`) | Tab goes through the three choices (← and → move in them), then every control in reading order; a change is saved at once |
| `nothing_new` | the page opens while this is so | the next full round uses AI → normal | rounds[0].ai (`nothing_new`) | Tab goes through the three choices (← and → move in them), then every control in reading order; a change is saved at once |
| `error` | the page opens while this is so | the next full round uses AI → normal | rounds[0].error | Tab goes through the three choices (← and → move in them), then every control in reading order; a change is saved at once |
| `paused` | the page opens while this is so | the project goes on → normal | the project is paused | Tab goes through the three choices (← and → move in them), then every control in reading order; a change is saved at once |
| `no_team` | the page opens while this is so | a team is added and the switch is turned on → normal | the project has no AI team | Tab goes through the three choices (← and → move in them), then every control in reading order; a change is saved at once |
| `changed` | somebody else changes a setting (from normal) | click on “Every 2 hours”, then “Every hour” → normal | the event `settings` | the focus stays where it was |
| `offline` | the page opens while this is so; or the connection is lost (from normal) | the connection is back → normal | ops.board_ai: every_minutes, time, days, weekend, ai, model, effort, stuck_days, wip_limit, max_insights, return_if_worse, badge_toast, may, ask_teams, chosen; mode | Tab goes through every control; none can be pressed, and each says why |
| `no_right` | the page opens while this is so | the right is given → normal | the rights of the member | Tab goes through every control; none can be pressed, and each says why |
| `loading` | the page opens while this is so; or click on “Try again” (from load_failed) | the answer arrives → normal; the request fails → load_failed | ops.board_ai: every_minutes, time, days, weekend, ai, model, effort, stuck_days, wip_limit, max_insights, return_if_worse, badge_toast, may, ask_teams, chosen; mode | nothing to reach |
| `load_failed` | the request fails (from loading) | click on “Try again” → loading | ops.board_ai: every_minutes, time, days, weekend, ai, model, effort, stuck_days, wip_limit, max_insights, return_if_worse, badge_toast, may, ask_teams, chosen; mode | the focus goes to “Try again” |

### The seventeen kinds

| Kind | State, or why there is none |
|---|---|
| empty | `aisettings.page.unchosen` |
| loading | `aisettings.page.loading` |
| normal | `aisettings.page.normal`, `aisettings.page.only_tell`, `aisettings.page.not_here` |
| long text | none: its sentences are the board’s own |
| Vietnamese text | `aisettings.page.day_off` |
| many | none: the list of settings is fixed |
| too many | none: the list of settings is fixed |
| pointer over | `aisettings.page.hover` |
| pressed | none: a switch turns when the pointer is let go; the buttons are those of suggestion.open.pressed |
| keyboard focus | `aisettings.page.focus`, `aisettings.page.every_open`, `aisettings.page.model_open`, `aisettings.page.round_open` |
| disabled with its reason | `aisettings.page.not_here`, `aisettings.page.no_team`, `aisettings.page.offline`, `aisettings.page.no_right`, `aisettings.page.wrong_time` |
| at work | `aisettings.page.saving` |
| done | `aisettings.page.saved`, `aisettings.page.ai_on` |
| failed | `aisettings.page.failed`, `aisettings.page.error`, `aisettings.page.load_failed` |
| not connected | `aisettings.page.offline` |
| changed by somebody else meanwhile | `aisettings.page.changed` |
| no right to change | `aisettings.page.no_right` |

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
| Three choices | – | --space-3 | – | --radius-10 | text --ink; ground --ai-seg | --text-15, --weight-400, --leading-text | – | default | not clickable | not reached | “On this board” (radiogroup) | fixed words | none |
| A choice of three | min-height --size-30 | 0 | – | --radius-8 | text --ink; ground transparent; edge 0 solid transparent | --text-13, --weight-600, --leading-text | – | pointer | at least 44 × 44 px, 44 px high | in reading order | its words (radio) | fixed words | pointer over: colours: text --ink; ground --tint; edge 0 solid transparent. keyboard focus: outline: --edge-focus solid --focus. off: colours: text --muted; ground transparent; edge 0 solid transparent, type: --text-13, --weight-400, --leading-text, cursor: default. 820 px: size: min-height --size-touch. 390 px: size: min-height --size-touch |
| Page, left column | – | --space-32 --space-32 --space-34 --space-40 | --space-28 | – | text --ink | --text-15, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | 820 px: padding: --space-24 --space-28. 390 px: padding: --space-20 --space-14, gap: --space-20 |
| Setting | – | --space-14 0 | --space-12 | 0 | text --ink | --text-15, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | pointer over: colours: text --ink; ground --tint |
| Setting, name | – | 0 | – | – | text --ink | --text-15, --weight-700, --leading-text | – | default | not clickable | not reached | its words | fixed words | none |
| Setting, what it does | – | 0 | – | – | text --muted | --text-14, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | none |
| List button | min-height --size-36 | --space-6 --space-16 | --space-6 | --radius-10 | text --ink; ground --surface; edge --edge solid --line; edge colour --line-strong | --text-14, --weight-700, --leading-tight | – | pointer | at least 44 × 44 px, 44 px high | in reading order | “Look at the board: Every hour” | ops.board_ai.every_minutes, ops.board_ai.time, ops.board_ai.days, ops.board_ai.model, ops.board_ai.effort, ops.board_ai.stuck_days, ops.board_ai.wip_limit, ops.board_ai.max_insights, audit_retention_days | pointer over: colours: text --ink; ground --tint; edge --edge solid --line; edge colour --line-strong. pressed: colours: text --ink; ground --tint-pressed; edge --edge solid --line; edge colour --line-strong. keyboard focus: outline: --edge-focus solid --focus. off: colours: text --off-ink; ground --off-bg; edge --edge solid --line; edge colour --line, cursor: default. 820 px: size: min-height --size-touch. 390 px: size: min-height --size-touch |
| Switch | min-height --size-28 | 0 | – | --radius-round | text --ink; ground transparent; edge 0 solid transparent | --text-15, --weight-400, --leading-text | – | pointer | at least 44 × 44 px, 44 px high | in reading order | “On weekends too” (switch) | ops.board_ai.weekend, ops.board_ai.ai, ops.board_ai.return_if_worse, ops.board_ai.badge_toast, ops.board_ai.ask_teams | keyboard focus: outline: --edge-focus solid --focus. off: cursor: default. 820 px: size: min-height --size-touch. 390 px: size: min-height --size-touch |
| Uses your Claude plan | – | --space-2 --space-8 | – | --radius-round | text --ai-ink; ground --ai-plan | --text-12, --weight-700, --leading-text | – | default | not clickable | not reached | its words | fixed words | none |
| Button, main | min-height --size-36 | --space-6 --space-16 | --space-6 | --radius-10 | text --on-accent; ground --accent; edge --edge solid --line; edge colour --accent | --text-14, --weight-700, --leading-tight | – | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | fixed words | pointer over: colours: text --on-accent; ground --ai-hover; edge --edge solid --line; edge colour --ai-hover. pressed: colours: text --on-accent; ground --ai-pressed; edge --edge solid --line; edge colour --ai-pressed. keyboard focus: outline: --edge-focus solid --focus. off: colours: text --off-ink; ground --off-bg; edge --edge solid --line; edge colour --line, cursor: default. 820 px: size: min-height --size-touch. 390 px: size: min-height --size-touch |
| Button | min-height --size-36 | --space-6 --space-16 | --space-6 | --radius-10 | text --ink; ground --surface; edge --edge solid --line | --text-14, --weight-700, --leading-tight | – | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | fixed words | pointer over: colours: text --ink; ground --tint; edge --edge solid --line. pressed: colours: text --ink; ground --tint-pressed; edge --edge solid --line. keyboard focus: outline: --edge-focus solid --focus. off: colours: text --off-ink; ground --off-bg; edge --edge solid --line; edge colour --line, cursor: default. 820 px: size: min-height --size-touch. 390 px: size: min-height --size-touch |
| Page, right column | – | --space-32 | --space-28 | – | text --ink; ground --surface-quiet | --text-15, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | 820 px: padding: --space-24 --space-28. 390 px: padding: --space-20 --space-14, gap: --space-20 |
| Card, never | – | --space-24 | --space-14 | --radius-22 | text --night-ink; ground --night-panel | --text-15, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | 390 px: padding: --space-16 --space-14 |
| Heading of a part | – | 0 | – | – | text --night-ink | --text-22, --weight-800, --leading-tight | – | default | not clickable | not reached | its words | fixed words | none |
| Line, what happened | – | 0 | – | – | text --ink | --text-14, --weight-700, --leading-text | – | default | not clickable | not reached | its words (status) | fixed words | none |
| Line, what went wrong | – | 0 | – | – | text --ink | --text-14, --weight-700, --leading-text | – | default | not clickable | not reached | its words (alert) | fixed words | none |
| List that opens | width --size-menu | --space-4 | – | --radius-12 | text --ink; ground --surface; edge --edge solid --line; shadow --shadow-pop | --text-12, --weight-400, --leading-text | --layer-menu | default | not clickable | not reached | its words (menu) | fixed words | none |
| Day | min-height --size-36 | --space-6 --space-10 | --space-6 | --radius-10 | text --on-accent; ground --accent; edge --edge solid --line | --text-14, --weight-700, --leading-tight | – | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | fixed words | keyboard focus: outline: --edge-focus solid --focus. off: colours: text --on-accent; ground --accent; edge --edge solid --line; edge colour --line, cursor: default. 820 px: size: min-height --size-touch. 390 px: size: min-height --size-touch |
| Field, a time | width --size-84; min-height --size-34 | --space-6 --space-10 | – | --radius-8 | text --ink; ground --surface; edge --edge solid --line-strong | --text-14, --weight-400, --leading-text | – | default | at least 44 × 44 px, 44 px high | in reading order | the words of its label | ops.board_ai.time | keyboard focus: outline: --edge-focus solid --focus. 820 px: size: width --size-84; min-height --size-touch. 390 px: size: width --size-84; min-height --size-touch |
| Line, needs you | – | --space-8 --space-10 | --space-8 | --radius-8 | text --warn-ink; ground --warn-bg; edge --edge solid --line; edge colour --warn-line | --text-12, --weight-400, --leading-text | – | default | not clickable | not reached | its words (status) | fixed words | none |
| Link in a line, needs you | – | 0 | --space-4 | – | text --warn-ink; ground transparent; edge 0 solid --line | --text-14, --weight-700, --leading-text | – | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | fixed words | pressed: colours: text --board-ink; ground --tint-pressed; edge 0 solid --line. keyboard focus: outline: --edge-focus solid --focus. off: colours: text --muted; ground transparent; edge 0 solid --line, type: --text-14, --weight-400, --leading-text, cursor: default, underline: none. 820 px: size: min-height --size-touch. 390 px: size: min-height --size-touch |
| Changed just now | – | 0 | – | – | text --ink | --text-14, --weight-700, --leading-text | – | default | not clickable | not reached | its words (status) | fixed words | none |
| Line, plain | – | --space-8 --space-10 | --space-8 | --radius-8 | text --body; ground --surface-quiet; edge --edge solid --line | --text-12, --weight-400, --leading-text | – | default | not clickable | not reached | its words (status) | fixed words | none |
| Loading bar | width 80%; height --size-11 | 0 | – | --radius-6 | text --ink; ground --line-soft | --text-15, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | none |
| Line, failed | – | --space-8 --space-10 | --space-8 | --radius-8 | text --bad-ink; ground --bad-bg; edge --edge solid --line; edge colour --bad-line | --text-12, --weight-400, --leading-text | – | default | not clickable | not reached | its words (alert) | fixed words | none |
| Link in a line, failed | – | 0 | --space-4 | – | text --bad-ink; ground transparent; edge 0 solid --line | --text-14, --weight-700, --leading-text | – | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | fixed words | pressed: colours: text --board-ink; ground --tint-pressed; edge 0 solid --line. keyboard focus: outline: --edge-focus solid --focus. off: colours: text --muted; ground transparent; edge 0 solid --line, type: --text-14, --weight-400, --leading-text, cursor: default, underline: none. 820 px: size: min-height --size-touch. 390 px: size: min-height --size-touch |

## Part: aisettings.may

### States

| State | Enters by | Leaves by | Data | Keyboard |
|---|---|---|---|---|
| `normal` | the pointer leaves (from hover); or the arrow key goes on (from focus); or click on “Asks me” of “Change a priority” (from priority_does); or click on “Asks me” of “Change a priority” (from priority_leaves) | click on “Does it” of “Change a priority” → priority_does; click on “Leaves it” of “Change a priority” → priority_leaves; the request to save fails → failed | ops.board_ai.may: tag, link, comment, priority, due_date, assign, status, criteria, duplicate, start, restart | ← and → move between the three choices of a kind, Tab goes to the next kind; a lock cannot be chosen and says why |
| `hover` | the pointer is over a choice (from aisettings.page.normal) | the pointer leaves → normal; the pointer is let go → priority_does | ops.board_ai.may: tag, link, comment, priority, due_date, assign, status, criteria, duplicate, start, restart | ← and → move between the three choices of a kind, Tab goes to the next kind; a lock cannot be chosen and says why |
| `focus` | the page opens while this is so | Enter or Space → priority_does; the arrow key goes on → normal | ops.board_ai.may: tag, link, comment, priority, due_date, assign, status, criteria, duplicate, start, restart | “Does it” of “Change a priority” has the focus; Space or Enter chooses it |
| `priority_does` | the page opens while this is so; or click on “Change this in Settings” (from desk.ask.always); or click on “Change this in Settings” (from suggestion.open.always); or click on “Does it” of “Change a priority” (from aisettings.page.normal); or click on “Does it” of “Change a priority” (from normal); or the pointer is let go (from hover); or Enter or Space (from focus); or click on “Does it” of “Change a priority” (from priority_leaves); or click on “Does it” of “Change a priority” (from failed) | click on “Asks me” of “Change a priority” → normal; click on “Leaves it” of “Change a priority” → priority_leaves | may.priority (`does`): only for what the board counted itself | the choice has the focus |
| `priority_leaves` | click on “Leaves it” of “Change a priority” (from normal); or click on “Leaves it” of “Change a priority” (from priority_does) | click on “Asks me” of “Change a priority” → normal; click on “Does it” of “Change a priority” → priority_does | may.priority (`leaves`) | the choice has the focus |
| `learned` | the page opens while this is so; or click on “Change this in Settings” (from desk.done.learned) | click on “Does it” of “Add a tag” → normal | may.tag (`asks`), changed by the board after three Undo | “Asks me” of “Add a tag” has the focus |
| `failed` | the request to save fails (from normal) | click on “Does it” of “Change a priority” → priority_does | ops.board_ai.may: tag, link, comment, priority, due_date, assign, status, criteria, duplicate, start, restart | the choice that was there has the focus |

### The seventeen kinds

| Kind | State, or why there is none |
|---|---|
| empty | none: all eleven kinds are always there |
| loading | `aisettings.page.loading` |
| normal | `aisettings.may.normal`, `aisettings.page.normal`, `aisettings.page.only_tell` |
| long text | none: its sentences are the board’s own |
| Vietnamese text | none: the words of the app are English |
| many | none: eleven kinds, always the same |
| too many | none: eleven kinds, always the same |
| pointer over | `aisettings.may.hover` |
| pressed | none: a choice counts when the pointer is let go |
| keyboard focus | `aisettings.may.focus` |
| disabled with its reason | `aisettings.may.normal`, `aisettings.page.unchosen`, `aisettings.page.not_here`, `aisettings.page.no_right` |
| at work | none: the choice shows at once; a failure puts it back |
| done | `aisettings.may.priority_does`, `aisettings.may.priority_leaves`, `aisettings.may.learned` |
| failed | `aisettings.may.failed` |
| not connected | `aisettings.page.offline` |
| changed by somebody else meanwhile | `aisettings.may.learned`, `aisettings.page.changed` |
| no right to change | `aisettings.page.no_right` |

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
| Three choices | – | --space-3 | – | --radius-10 | text --ink; ground --ai-seg | --text-15, --weight-400, --leading-text | – | default | not clickable | not reached | “On this board” (radiogroup) | fixed words | none |
| A choice of three | min-height --size-30 | 0 | – | --radius-8 | text --ink; ground transparent; edge 0 solid transparent | --text-13, --weight-600, --leading-text | – | pointer | at least 44 × 44 px, 44 px high | in reading order | its words (radio) | fixed words | pointer over: colours: text --ink; ground --tint; edge 0 solid transparent. keyboard focus: outline: --edge-focus solid --focus. off: colours: text --muted; ground transparent; edge 0 solid transparent, type: --text-13, --weight-400, --leading-text, cursor: default. 820 px: size: min-height --size-touch. 390 px: size: min-height --size-touch |
| Page, left column | – | --space-32 --space-32 --space-34 --space-40 | --space-28 | – | text --ink | --text-15, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | 820 px: padding: --space-24 --space-28. 390 px: padding: --space-20 --space-14, gap: --space-20 |
| Setting | – | --space-14 0 | --space-12 | 0 | text --ink | --text-15, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | pointer over: colours: text --ink; ground --tint |
| Setting, name | – | 0 | – | – | text --ink | --text-15, --weight-700, --leading-text | – | default | not clickable | not reached | its words | fixed words | none |
| Setting, what it does | – | 0 | – | – | text --muted | --text-14, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | none |
| List button | min-height --size-36 | --space-6 --space-16 | --space-6 | --radius-10 | text --ink; ground --surface; edge --edge solid --line; edge colour --line-strong | --text-14, --weight-700, --leading-tight | – | pointer | at least 44 × 44 px, 44 px high | in reading order | “Look at the board: Every hour” | ops.board_ai.every_minutes, ops.board_ai.time, ops.board_ai.days, ops.board_ai.model, ops.board_ai.effort, ops.board_ai.stuck_days, ops.board_ai.wip_limit, ops.board_ai.max_insights, audit_retention_days | pointer over: colours: text --ink; ground --tint; edge --edge solid --line; edge colour --line-strong. pressed: colours: text --ink; ground --tint-pressed; edge --edge solid --line; edge colour --line-strong. keyboard focus: outline: --edge-focus solid --focus. off: colours: text --off-ink; ground --off-bg; edge --edge solid --line; edge colour --line, cursor: default. 820 px: size: min-height --size-touch. 390 px: size: min-height --size-touch |
| Switch | min-height --size-28 | 0 | – | --radius-round | text --ink; ground transparent; edge 0 solid transparent | --text-15, --weight-400, --leading-text | – | pointer | at least 44 × 44 px, 44 px high | in reading order | “On weekends too” (switch) | ops.board_ai.weekend, ops.board_ai.ai, ops.board_ai.return_if_worse, ops.board_ai.badge_toast, ops.board_ai.ask_teams | keyboard focus: outline: --edge-focus solid --focus. off: cursor: default. 820 px: size: min-height --size-touch. 390 px: size: min-height --size-touch |
| Uses your Claude plan | – | --space-2 --space-8 | – | --radius-round | text --ai-ink; ground --ai-plan | --text-12, --weight-700, --leading-text | – | default | not clickable | not reached | its words | fixed words | none |
| Button, main | min-height --size-36 | --space-6 --space-16 | --space-6 | --radius-10 | text --on-accent; ground --accent; edge --edge solid --line; edge colour --accent | --text-14, --weight-700, --leading-tight | – | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | fixed words | pointer over: colours: text --on-accent; ground --ai-hover; edge --edge solid --line; edge colour --ai-hover. pressed: colours: text --on-accent; ground --ai-pressed; edge --edge solid --line; edge colour --ai-pressed. keyboard focus: outline: --edge-focus solid --focus. off: colours: text --off-ink; ground --off-bg; edge --edge solid --line; edge colour --line, cursor: default. 820 px: size: min-height --size-touch. 390 px: size: min-height --size-touch |
| Button | min-height --size-36 | --space-6 --space-16 | --space-6 | --radius-10 | text --ink; ground --surface; edge --edge solid --line | --text-14, --weight-700, --leading-tight | – | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | fixed words | pointer over: colours: text --ink; ground --tint; edge --edge solid --line. pressed: colours: text --ink; ground --tint-pressed; edge --edge solid --line. keyboard focus: outline: --edge-focus solid --focus. off: colours: text --off-ink; ground --off-bg; edge --edge solid --line; edge colour --line, cursor: default. 820 px: size: min-height --size-touch. 390 px: size: min-height --size-touch |
| Page, right column | – | --space-32 | --space-28 | – | text --ink; ground --surface-quiet | --text-15, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | 820 px: padding: --space-24 --space-28. 390 px: padding: --space-20 --space-14, gap: --space-20 |
| Card, never | – | --space-24 | --space-14 | --radius-22 | text --night-ink; ground --night-panel | --text-15, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | 390 px: padding: --space-16 --space-14 |
| Heading of a part | – | 0 | – | – | text --night-ink | --text-22, --weight-800, --leading-tight | – | default | not clickable | not reached | its words | fixed words | none |
| Line, what happened | – | 0 | – | – | text --ink | --text-14, --weight-700, --leading-text | – | default | not clickable | not reached | its words (status) | fixed words | none |
| Line, what went wrong | – | 0 | – | – | text --ink | --text-14, --weight-700, --leading-text | – | default | not clickable | not reached | its words (alert) | fixed words | none |

## Part: aisettings.log

### States

| State | Enters by | Leaves by | Data | Keyboard |
|---|---|---|---|---|
| `normal` | the page opens while this is so; or Enter, Esc or click on “Not now” (from confirm_old); or Enter, Esc or click on “Not now” (from confirm); or the member becomes an admin (from not_admin) | click on “Empty after 90 days”, and no text is that old yet → confirm; click on “Empty after 90 days”, and there are older texts → confirm_old; click on “Check the log now” → checking | audit_retention_days, audit_retention_confirmed, would_empty, first_at; ai_audit_state | the focus is on the list “90 days” |
| `confirm_old` | the page opens while this is so; or click on “Empty after 90 days”, and there are older texts (from normal) | click on “Empty after 90 days” → saving; Enter, Esc or click on “Not now” → normal | would_empty (430) | the focus goes to “Not now”; Tab stays in the window, Esc closes it |
| `kept_old` | the page opens while this is so; or the board has kept it, and there are older texts (from saving) | click on “90 days” → kept_open; the job at 03:00 has emptied them → kept | audit_retention_days (90), would_empty (430) | the focus goes to the list “90 days” |
| `confirm` | click on “Empty after 90 days” (from aisettings.page.normal); or click on “Empty after 90 days”, and no text is that old yet (from normal); or click on “Empty after 90 days” (from save_failed) | click on “Empty after 90 days” → saving; Enter, Esc or click on “Not now” → normal | would_empty (0), first_at | the focus goes to “Not now”; Tab stays in the window, Esc closes it |
| `saving` | click on “Empty after 90 days” (from confirm_old); or click on “Empty after 90 days” (from confirm) | the board has kept it → kept; the board has kept it, and there are older texts → kept_old; the request fails → save_failed | audit_retention_days, audit_retention_confirmed, would_empty, first_at; ai_audit_state | the button keeps the focus |
| `save_failed` | the request fails (from saving) | click on “Empty after 90 days” → confirm | audit_retention_days, audit_retention_confirmed, would_empty, first_at; ai_audit_state | the focus goes to “Empty after 90 days” |
| `kept` | the page opens while this is so; or the job at 03:00 has emptied them (from kept_old); or the board has kept it (from saving); or click on “90 days”, Esc or a click beside it (from kept_open); or Enter, Esc or click on “Not now” (from shorter) | click on “90 days” → kept_open | audit_retention_days (90), audit_retention_confirmed | the focus goes to the list “90 days” |
| `kept_open` | click on “90 days” (from kept_old); or click on “90 days” (from kept) | click on “30 days”, or Enter → shorter; click on “90 days”, Esc or a click beside it → kept | audit_retention_days, audit_retention_confirmed, would_empty, first_at; ai_audit_state | the focus goes to the first line of the list; ↑ and ↓ move in it, Enter chooses, Esc closes it |
| `shorter` | click on “30 days”, or Enter (from kept_open) | Enter, Esc or click on “Not now” → kept | audit_retention_days, audit_retention_confirmed, would_empty, first_at; ai_audit_state | the focus goes to “Not now”; Tab stays in the window, Esc closes it |
| `never` | the page opens while this is so | click on “Check the log now” → checking | ai_audit_state is not there yet | Tab goes through the list, “Empty after 90 days” and “Check the log now” |
| `checking` | click on “Check the log now” (from aisettings.page.normal); or click on “Check the log now” (from normal); or click on “Check the log now” (from never); or click on “Check the log now” (from checked); or click on “Check the log now” (from broken) | every entry is in order → checked; an entry is wrong → broken | audit_retention_days, audit_retention_confirmed, would_empty, first_at; ai_audit_state | the button keeps the focus |
| `checked` | every entry is in order (from checking) | click on “Check the log now” → checking | ai_audit_state.state (`ok`) | the button keeps the focus |
| `broken` | the page opens while this is so; or an entry is wrong (from checking) | click on “Open the log”, or Enter → broken; click on “Check the log now” → checking | ai_audit_state.state (`broken`) | the focus goes to “Open the log” |
| `not_admin` | the page opens while this is so | the member becomes an admin → normal | the member is not an admin of this project | Tab leads to the three controls; they cannot be pressed and say why |

### The seventeen kinds

| Kind | State, or why there is none |
|---|---|
| empty | `aisettings.log.never` |
| loading | `aisettings.page.loading` |
| normal | `aisettings.log.normal` |
| long text | none: its sentences are the board’s own |
| Vietnamese text | none: the words of the app are English |
| many | none: two rows, always the same |
| too many | none: two rows, always the same |
| pointer over | none: the same buttons as in suggestion.open.hover |
| pressed | none: the same buttons as in suggestion.open.pressed |
| keyboard focus | `aisettings.log.normal`, `aisettings.log.confirm`, `aisettings.log.kept_open` |
| disabled with its reason | `aisettings.log.not_admin` |
| at work | `aisettings.log.saving`, `aisettings.log.checking` |
| done | `aisettings.log.kept`, `aisettings.log.checked` |
| failed | `aisettings.log.save_failed`, `aisettings.log.broken` |
| not connected | `aisettings.page.offline` |
| changed by somebody else meanwhile | `aisettings.page.changed` |
| no right to change | `aisettings.log.not_admin` |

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
| Three choices | – | --space-3 | – | --radius-10 | text --ink; ground --ai-seg | --text-15, --weight-400, --leading-text | – | default | not clickable | not reached | “On this board” (radiogroup) | fixed words | none |
| A choice of three | min-height --size-30 | 0 | – | --radius-8 | text --ink; ground transparent; edge 0 solid transparent | --text-13, --weight-600, --leading-text | – | pointer | at least 44 × 44 px, 44 px high | in reading order | its words (radio) | fixed words | pointer over: colours: text --ink; ground --tint; edge 0 solid transparent. keyboard focus: outline: --edge-focus solid --focus. off: colours: text --muted; ground transparent; edge 0 solid transparent, type: --text-13, --weight-400, --leading-text, cursor: default. 820 px: size: min-height --size-touch. 390 px: size: min-height --size-touch |
| Page, left column | – | --space-32 --space-32 --space-34 --space-40 | --space-28 | – | text --ink | --text-15, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | 820 px: padding: --space-24 --space-28. 390 px: padding: --space-20 --space-14, gap: --space-20 |
| Setting | – | --space-14 0 | --space-12 | 0 | text --ink | --text-15, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | pointer over: colours: text --ink; ground --tint |
| Setting, name | – | 0 | – | – | text --ink | --text-15, --weight-700, --leading-text | – | default | not clickable | not reached | its words | fixed words | none |
| Setting, what it does | – | 0 | – | – | text --muted | --text-14, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | none |
| List button | min-height --size-36 | --space-6 --space-16 | --space-6 | --radius-10 | text --ink; ground --surface; edge --edge solid --line; edge colour --line-strong | --text-14, --weight-700, --leading-tight | – | pointer | at least 44 × 44 px, 44 px high | in reading order | “Look at the board: Every hour” | ops.board_ai.every_minutes, ops.board_ai.time, ops.board_ai.days, ops.board_ai.model, ops.board_ai.effort, ops.board_ai.stuck_days, ops.board_ai.wip_limit, ops.board_ai.max_insights, audit_retention_days | pointer over: colours: text --ink; ground --tint; edge --edge solid --line; edge colour --line-strong. pressed: colours: text --ink; ground --tint-pressed; edge --edge solid --line; edge colour --line-strong. keyboard focus: outline: --edge-focus solid --focus. off: colours: text --off-ink; ground --off-bg; edge --edge solid --line; edge colour --line, cursor: default. 820 px: size: min-height --size-touch. 390 px: size: min-height --size-touch |
| Switch | min-height --size-28 | 0 | – | --radius-round | text --ink; ground transparent; edge 0 solid transparent | --text-15, --weight-400, --leading-text | – | pointer | at least 44 × 44 px, 44 px high | in reading order | “On weekends too” (switch) | ops.board_ai.weekend, ops.board_ai.ai, ops.board_ai.return_if_worse, ops.board_ai.badge_toast, ops.board_ai.ask_teams | keyboard focus: outline: --edge-focus solid --focus. off: cursor: default. 820 px: size: min-height --size-touch. 390 px: size: min-height --size-touch |
| Uses your Claude plan | – | --space-2 --space-8 | – | --radius-round | text --ai-ink; ground --ai-plan | --text-12, --weight-700, --leading-text | – | default | not clickable | not reached | its words | fixed words | none |
| Button, main | min-height --size-36 | --space-6 --space-16 | --space-6 | --radius-10 | text --on-accent; ground --accent; edge --edge solid --line; edge colour --accent | --text-14, --weight-700, --leading-tight | – | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | fixed words | pointer over: colours: text --on-accent; ground --ai-hover; edge --edge solid --line; edge colour --ai-hover. pressed: colours: text --on-accent; ground --ai-pressed; edge --edge solid --line; edge colour --ai-pressed. keyboard focus: outline: --edge-focus solid --focus. off: colours: text --off-ink; ground --off-bg; edge --edge solid --line; edge colour --line, cursor: default. 820 px: size: min-height --size-touch. 390 px: size: min-height --size-touch |
| Button | min-height --size-36 | --space-6 --space-16 | --space-6 | --radius-10 | text --ink; ground --surface; edge --edge solid --line | --text-14, --weight-700, --leading-tight | – | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | fixed words | pointer over: colours: text --ink; ground --tint; edge --edge solid --line. pressed: colours: text --ink; ground --tint-pressed; edge --edge solid --line. keyboard focus: outline: --edge-focus solid --focus. off: colours: text --off-ink; ground --off-bg; edge --edge solid --line; edge colour --line, cursor: default. 820 px: size: min-height --size-touch. 390 px: size: min-height --size-touch |
| Page, right column | – | --space-32 | --space-28 | – | text --ink; ground --surface-quiet | --text-15, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | 820 px: padding: --space-24 --space-28. 390 px: padding: --space-20 --space-14, gap: --space-20 |
| Card, never | – | --space-24 | --space-14 | --radius-22 | text --night-ink; ground --night-panel | --text-15, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | 390 px: padding: --space-16 --space-14 |
| Heading of a part | – | 0 | – | – | text --night-ink | --text-22, --weight-800, --leading-tight | – | default | not clickable | not reached | its words | fixed words | none |
| Dialog | width --size-dialog; max-width 100% | --space-20 | --space-14 | --radius-12 | text --ink; ground --surface; edge --edge solid --line; shadow --shadow-pop | --text-15, --weight-400, --leading-text | – | default | not clickable | not reached | “Empty old texts after 90 days?” (dialog) | fixed words | none |
| Line, what happened | – | 0 | – | – | text --ink | --text-14, --weight-700, --leading-text | – | default | not clickable | not reached | its words (status) | fixed words | none |
| Line, what went wrong | – | 0 | – | – | text --ink | --text-14, --weight-700, --leading-text | – | default | not clickable | not reached | its words (alert) | fixed words | none |
| List that opens | width --size-menu | --space-4 | – | --radius-12 | text --ink; ground --surface; edge --edge solid --line; shadow --shadow-pop | --text-12, --weight-400, --leading-text | --layer-menu | default | not clickable | not reached | its words (menu) | fixed words | none |
| Setting, what is wrong | – | 0 | – | – | text --bad-ink | --text-15, --weight-600, --leading-text | – | default | not clickable | not reached | its words (alert) | ai_audit_state.broken | none |
