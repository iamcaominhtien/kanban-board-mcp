# Home: layouts and settings

Built by #512 (B8b). Boards: `HaMenu`, `HaSet`, `HaWish`, `HaShelf`, `HaSide`, `HaPic`.

How to read this page: open `layouts.html` in a browser, no server or network needed; `layouts.html?state=<id>` shows one state. `README.md` says how the pages of Home fit together and what wins when two texts differ.

## Decided here

| What | Decided | The other choice, and why not |
|---|---|---|
| When “Your turn” is suggested | More than 2 questions wait (#512); the line counts the reviews too, as `HaMenu` writes it: “3 questions and 2 reviews wait for you.” | Count reviews into the rule, as the sample of `HaMenu` (1 question, 2 reviews) suggests: #512 says questions |
| “Lock screen” in Settings | “Board”, with the ticket titles (`LkNames`: “Board with ticket titles, the default”) | “Numbers only”, the value `HaSet` shows: a new computer would then show no titles; change the value if that is wanted |
| When no rule applies | With nothing waiting: “Picture”, “Nothing is waiting for your answer.” (`HaMenu`). With one or two things waiting: no line. When several rules apply: questions, then runs, then the evening | Drop the board’s line: it is approved |
| A wish | The answer is shown on Home with “Put back” and “Keep”; nothing is saved before Keep | A small drawing in the menu: nobody can judge it |
| Reset | It asks first and names the layout | Reset at once with Undo: the menu has no place to keep the Undo |
| Ask AI is off or has no account | The field is off, with the reason under it | Hide the field: nobody learns it exists |
| A change in Settings | Saved at once; there is no Save button. When it fails the control goes back and a line says so | A Save button: Home behind the panel could not follow |
| Other displays | The row of #512, until #532 puts “Screens” in its place (`screens.html`) | - |

## Before and after

New: the app has no settings for Home today.

<!-- made by check.mjs --write: do not edit below -->

## Part: layouts.home

### States

| State | Enters by | Leaves by | Data | Keyboard |
|---|---|---|---|---|
| `full` | the layout full is chosen: the widgets move to its places | click Layouts → open; click Widgets → now; click Settings → open | the layout; the widgets’ data | the Layouts button has the focus after the menu closes; Tab: project, widgets from the top left, Widgets, Layouts, Settings |
| `board` | the layout board is chosen: the widgets move to its places | click Layouts → open; click Widgets → now; click Settings → open | the layout; the widgets’ data | the Layouts button has the focus after the menu closes; Tab: project, widgets from the top left, Widgets, Layouts, Settings |
| `shelf` | the layout shelf is chosen: the widgets move to its places | click Layouts → open; click Widgets → now; click Settings → open | the layout; the widgets’ data | the Layouts button has the focus after the menu closes; Tab: project, widgets from the top left, Widgets, Layouts, Settings |
| `turn` | the layout turn is chosen: the widgets move to its places | click Layouts → open; click Widgets → now; click Settings → open | the layout; the widgets’ data | the Layouts button has the focus after the menu closes; Tab: project, widgets from the top left, Widgets, Layouts, Settings |
| `side` | the layout side is chosen: the widgets move to its places | click Layouts → open; click Widgets → now; click Settings → open | the layout; the widgets’ data | the Layouts button has the focus after the menu closes; Tab: project, widgets from the top left, Widgets, Layouts, Settings |
| `picture` | the layout picture is chosen: the widgets move to its places | click Layouts → open; click Widgets → now; click Settings → open | the layout; the widgets’ data | the Layouts button has the focus after the menu closes; Tab: project, widgets from the top left, Widgets, Layouts, Settings |
| `asked` | Claude answered a wish: the new layout is shown, not yet kept | click Keep → kept; click Put back → full | the layout; the widgets’ data | Keep has the focus; Esc is Put back |
| `kept` | Keep: the layout is saved as your own | click Put back → full | the layout; the widgets’ data | Tab: project, widgets from the top left, Widgets, Layouts, Settings |

### The seventeen kinds

| Kind | State, or why there is none |
|---|---|
| empty | none: the widgets have their own states on the page of the widgets, and Home on its page |
| loading | none: the widgets have their own states on the page of the widgets, and Home on its page |
| normal | `layouts.home.full`, `layouts.home.board`, `layouts.home.shelf`, `layouts.home.turn`, `layouts.home.side`, `layouts.home.picture` |
| long text | none: the widgets have their own states on the page of the widgets, and Home on its page |
| Vietnamese text | none: the widgets have their own states on the page of the widgets, and Home on its page |
| many | none: the widgets have their own states on the page of the widgets, and Home on its page |
| too many | none: the widgets have their own states on the page of the widgets, and Home on its page |
| pointer over | none: the widgets have their own states on the page of the widgets, and Home on its page |
| pressed | none: the widgets have their own states on the page of the widgets, and Home on its page |
| keyboard focus | `layouts.home.asked` |
| disabled with its reason | none: the widgets have their own states on the page of the widgets, and Home on its page |
| at work | `layouts.home.asked` |
| done | `layouts.home.kept` |
| failed | none: the widgets have their own states on the page of the widgets, and Home on its page |
| not connected | none: the widgets have their own states on the page of the widgets, and Home on its page |
| changed by somebody else meanwhile | none: the widgets have their own states on the page of the widgets, and Home on its page |
| no right to change | none: the widgets have their own states on the page of the widgets, and Home on its page |

### Values

| Element | Size | Padding | Gap | Radius | Colours | Type size, weight, line height | Layer | Cursor | Click area on touch | Tab | Screen reader says | Data field | Changes |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Home | – | 0 | – | – | text --night; ground --night | --text-14, --weight-400, --leading-body | – | default | not clickable | not reached | its words | fixed words | none |
| Column head | width --size-294; height --size-63 | 0 --space-18 | – | --radius-18 | text --cream; ground --navy; edge 0 solid transparent; shadow --shadow-widget | --text-14, --weight-400, --leading-body | --layer-widget | pointer | at least 44 × 44 px, grows with its text | in reading order | “To do, 2” | columns[].name, columns[].total | pointer over: colours: text --cream; ground --navy-hover; edge 0 solid transparent; shadow --shadow-widget. pressed: colours: text --cream; ground --night; edge 0 solid transparent; shadow --shadow-widget. keyboard focus: outline: --space-3 solid --yellow. off: cursor: default |
| Card, half | width --size-294; height --size-63 | 0 --space-12 0 --space-16 | --space-10 | --radius-18 | text --night; ground --card-todo; edge 0 solid transparent; shadow --shadow-widget | --text-14, --weight-400, --leading-body | --layer-widget | pointer | at least 44 × 44 px, grows with its text | in reading order | “KAN-160, Shortcut to jump between columns. KAN-160 · high” | ticket.key, ticket.why | pointer over: colours: text --night; ground --card-todo; edge 0 solid transparent; shadow --shadow-panel. pressed: colours: text --night; ground --card-todo; edge 0 solid transparent; shadow none. keyboard focus: outline: --space-3 solid --yellow. off: cursor: default |
| Title on a card | – | 0 | – | – | text --night | --text-15, --weight-700, --leading-tight | – | pointer | not clickable | not reached | its words | ticket.title | none |
| Second line of a card | – | 0 | – | – | text --night | --text-13, --weight-500, --leading-body | – | pointer | not clickable | not reached | its words | ticket.key, ticket.note | none |
| Who works on it | width --size-32; height --size-32 | 0 | – | --radius-round | text --night; ground --paper | --text-12, --weight-800, --leading-body | – | pointer | not clickable | not reached | nothing | fixed words | none |
| Card, whole | width --size-294; height --size-140 | --space-13 --space-16 0 | --space-4 | --radius-18 | text --night; ground --orange; edge 0 solid transparent; shadow --shadow-widget | --text-14, --weight-400, --leading-body | --layer-widget | pointer | at least 44 × 44 px, grows with its text | in reading order | “KAN-140, Filter bar keeps its state. Frontend team, Waits fo” | ticket.key, ticket.why | pointer over: colours: text --night; ground --orange; edge 0 solid transparent; shadow --shadow-panel. pressed: colours: text --night; ground --orange; edge 0 solid transparent; shadow none. keyboard focus: outline: --space-3 solid --yellow. off: cursor: default |
| Line on a whole card | – | 0 | – | – | text --night | --text-13, --weight-600, --leading-body | – | pointer | not clickable | not reached | its words | ticket.note | none |
| Widget, 2x2 | width --size-294; height --size-294 | --space-15 --space-18 --space-14 | – | --radius-24 | text --night; ground --orange; shadow --shadow-widget | --text-14, --weight-400, --leading-body | --layer-widget | default | not clickable | not reached | “Your turn” | fixed words | none |
| Heading of a widget | – | 0 | --space-8 | – | text --night | --text-14, --weight-700, --leading-tight | – | default | not clickable | not reached | its words | fixed words | none |
| Main sentence of a widget | – | 0 | – | – | text --night | --text-26, --weight-700, --leading-big | – | default | not clickable | not reached | its words | questions[].text, ready_to_close.title, ticket.title, reviews.length, next_up.title, away.moved, away.questions, away.failed | none |
| Small line of a widget | – | 0 | – | – | text --night | --text-13, --weight-500, --leading-body | – | default | not clickable | not reached | its words | questions[].title, ready_to_close.checks, usage[].opens, usage[].week, overdue[].due, project.name, ticket.note, reviews[].key, next_up.why | none |
| Answer button | min-height --size-touch | 0 --space-12 | – | --radius-14 | text --cream; ground --navy; edge 0 solid transparent | --text-15, --weight-700, --leading-body | – | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | fixed words | pointer over: colours: text --cream; ground --navy-hover; edge 0 solid transparent. pressed: colours: text --cream; ground --night; edge 0 solid transparent. keyboard focus: outline: --space-3 solid --yellow. off: cursor: default |
| Answer button, second | min-height --size-touch | 0 --space-12 | – | --radius-14 | text --night; ground --butter-soft; edge --edge solid --night | --text-15, --weight-700, --leading-body | – | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | fixed words | pointer over: colours: text --night; ground --butter; edge --edge solid --night. pressed: colours: text --night; ground --sand; edge --edge solid --night. keyboard focus: outline: --space-3 solid --yellow. off: cursor: default |
| Widget, 2x1 | width --size-294; height --size-140 | --space-15 --space-18 --space-14 | – | --radius-24 | text --cream; ground --navy; shadow --shadow-widget | --text-14, --weight-400, --leading-body | --layer-widget | default | not clickable | not reached | “Checks” | fixed words | none |
| Row in a widget | – | 0 | --space-8 | – | text --cream | --text-13, --weight-600, --leading-body | – | default | not clickable | not reached | its words | checks[], waiting_on[], context[] | none |
| Link in a widget | min-height --size-touch | 0 | – | – | text --night; ground transparent; edge 0 solid transparent | --text-14, --weight-700, --leading-body | --layer-raised | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | fixed words | keyboard focus: outline: --space-3 solid --yellow. off: cursor: default |
| Big number | – | 0 | – | – | text --night | --text-44, --weight-800, --leading-num | – | default | not clickable | not reached | its words | usage[].used, reviews.length, overdue.length, day, questions.length | none |
| Bar | height --size-10 | 0 | – | --radius-6 | text --night; ground --paper; edge --edge solid --line-field | --text-14, --weight-400, --leading-body | – | default | not clickable | not reached | nothing | usage[].used, ticket.tasks_done, ticket.tasks_total, context[].used | none |
| Widget, 1x1 | width --size-140; height --size-140 | --space-15 --space-18 --space-14 | – | --radius-24 | text --night; ground --yellow; shadow --shadow-widget | --text-14, --weight-400, --leading-body | --layer-widget | default | not clickable | not reached | “Review” | fixed words | none |
| Days of a week | – | 0 | --space-6 | – | text --night | --text-14, --weight-400, --leading-body | – | default | not clickable | not reached | its words | fixed words | none |
| Day | – | 0 | --space-4 | – | text --night | --text-12, --weight-600, --leading-body | – | default | not clickable | not reached | its words | tokens_by_day[] | none |
| Folded apps | height 100% | 0 | --space-4 | – | text --cream | --text-14, --weight-400, --leading-body | – | default | not clickable | not reached | nothing | apps[] | none |
| Folded app | width --size-30; height --size-30 | 0 | – | --radius-8 | text --cream; ground --navy | --text-12, --weight-700, --leading-body | – | default | not clickable | not reached | its words | fixed words | none |
| Project and period | height --size-48 | 0 --space-20 | --space-12 | --radius-24 | text --cream; ground --navy; edge 0 solid transparent; shadow --shadow-widget | --text-16, --weight-700, --leading-body | --layer-widget | pointer | at least 44 × 44 px, 48 px high | in reading order | its words | project.name, days | pointer over: colours: text --cream; ground --navy-hover; edge 0 solid transparent; shadow --shadow-widget. pressed: colours: text --cream; ground --night; edge 0 solid transparent; shadow --shadow-widget. keyboard focus: outline: --space-3 solid --yellow. off: cursor: default |
| Header button | height --size-48 | 0 --space-20 | --space-12 | --radius-24 | text --cream; ground --navy; edge 0 solid transparent; shadow --shadow-widget | --text-16, --weight-700, --leading-body | --layer-widget | pointer | at least 44 × 44 px, 48 px high | in reading order | its words | fixed words | pointer over: colours: text --cream; ground --navy-hover; edge 0 solid transparent; shadow --shadow-widget. pressed: colours: text --cream; ground --night; edge 0 solid transparent; shadow --shadow-widget. keyboard focus: outline: --space-3 solid --yellow. off: cursor: default |
| Settings button | width --size-48; height --size-48 | 0 | --space-12 | --radius-24 | text --cream; ground --navy; edge 0 solid transparent; shadow --shadow-widget | --text-16, --weight-700, --leading-body | --layer-widget | pointer | at least 44 × 44 px, 48 px high | in reading order | “Settings, Home and lock screen” | fixed words | pointer over: colours: text --cream; ground --navy-hover; edge 0 solid transparent; shadow --shadow-widget. pressed: colours: text --cream; ground --night; edge 0 solid transparent; shadow --shadow-widget. keyboard focus: outline: --space-3 solid --yellow. off: cursor: default |
| Dock of the system, a mock | width --size-420; height --size-52 | 0 | – | --radius-14 | text --label; ground --navy | --text-13, --weight-400, --leading-body | --layer-widget | default | not clickable | not reached | its words | fixed words | none |
| Widget, 3x1 | width --size-448; height --size-140 | --space-15 --space-18 --space-14 | – | --radius-24 | text --night; ground --orange; shadow --shadow-widget | --text-14, --weight-400, --leading-body | --layer-widget | default | not clickable | not reached | “Your turn” | fixed words | none |
| Widget, 4x1 | width --size-602; height --size-140 | --space-15 --space-18 --space-14 | – | --radius-24 | text --night; ground --sky; shadow --shadow-widget | --text-14, --weight-400, --leading-body | --layer-widget | default | not clickable | not reached | “Day so far” | fixed words | none |
| Line of news on Home | min-height --size-52; max-width --size-700 | --space-4 --space-8 --space-4 --space-18 | --space-10 | --radius-26 | text --cream; ground --navy; shadow --shadow-widget | --text-15, --weight-600, --leading-body | --layer-widget | default | not clickable | not reached | its words (status) | fixed words | none |
| Words of the line | – | 0 | – | – | text --cream | --text-15, --weight-600, --leading-body | – | default | not clickable | not reached | its words | fixed words | none |
| Button in the line | min-height --size-touch | 0 --space-15 | – | --radius-22 | text --night; ground --cream; edge 0 solid transparent | --text-15, --weight-700, --leading-body | – | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | fixed words | pointer over: colours: text --night; ground --butter; edge 0 solid transparent. pressed: colours: text --night; ground --sand; edge 0 solid transparent. keyboard focus: outline: --space-3 solid --yellow. off: cursor: default |

## Part: layouts.menu

### States

| State | Enters by | Leaves by | Data | Keyboard |
|---|---|---|---|---|
| `loading` | Layouts is clicked while the layouts are read | they are read → open; they cannot be read → failed; press Esc → normal | the layout; what waits; the local time | Tab: suggestion, the six layouts, the wish field, Ask AI, Arrange widgets, Reset; Esc or a click outside closes the menu |
| `failed` | the layouts cannot be read | click Try again → loading | the layout; what waits; the local time | Try again has the focus |
| `open` | Layouts is clicked: more than 2 questions wait, so Your turn is suggested | click the suggestion or the tile Your turn → turn; click the tile Board → board; click the tile Board and shelf → full; click the tile Shelf → shelf; click the tile Side → side; click the tile Picture → picture; click Ask AI → asking; a wish is typed → typed; click Arrange widgets → on; click Reset → reset_ask; the pointer is over a tile → hover; Tab reaches a tile → focus; press Esc → normal | the layout; what waits; the local time | Tab: suggestion, the six layouts, the wish field, Ask AI, Arrange widgets, Reset; Esc or a click outside closes the menu |
| `quiet` | no question waits and no other rule applies: the words of HaMenu | click the suggestion → picture; a third question arrives → open | the layout; what waits; the local time | Tab: suggestion, the six layouts, the wish field, Ask AI, Arrange widgets, Reset; Esc or a click outside closes the menu |
| `runs` | 3 or more runs are at work | click the suggestion → board; the runs finish → quiet | the layout; what waits; the local time | Tab: suggestion, the six layouts, the wish field, Ask AI, Arrange widgets, Reset; Esc or a click outside closes the menu |
| `evening` | the local time is after 19:00, or the screen is shared | click the suggestion → picture; press Esc → normal | the layout; what waits; the local time | Tab: suggestion, the six layouts, the wish field, Ask AI, Arrange widgets, Reset; Esc or a click outside closes the menu |
| `no_suggestion` | Suggest a layout is off in Settings, or a question or two wait and no rule applies | click a tile → board; press Esc → normal | the layout; what waits; the local time | Tab: suggestion, the six layouts, the wish field, Ask AI, Arrange widgets, Reset; Esc or a click outside closes the menu |
| `hover` | the pointer comes over a tile | the tile is pressed → pressed; the pointer leaves → open | the layout; what waits; the local time | Tab: suggestion, the six layouts, the wish field, Ask AI, Arrange widgets, Reset; Esc or a click outside closes the menu |
| `pressed` | a tile is held down | the pointer releases it → board | the layout; what waits; the local time | Tab: suggestion, the six layouts, the wish field, Ask AI, Arrange widgets, Reset; Esc or a click outside closes the menu |
| `focus` | Tab reaches a tile | press Enter → board; Tab moves on → open | the layout; what waits; the local time | the tile has the focus; Enter chooses it |
| `typed` | a wish is written in the field; nothing is sent yet | click Ask AI, or press Enter → asking; the field is emptied → open | the layout; what waits; the local time | Tab: suggestion, the six layouts, the wish field, Ask AI, Arrange widgets, Reset; Esc or a click outside closes the menu |
| `asking` | the wish is sent to Claude; this is the only call, and it uses the plan | Claude answers with a layout Home can draw → asked; the answer names no widget Home has, or two widgets overlap → not_possible; Claude does not answer → ai_failed; press Esc → open | the layout; what waits; the local time | Ask AI keeps the focus; Esc stops the call and closes |
| `not_possible` | what was asked cannot be drawn: an unknown widget is left out, an overlap is refused | click Ask AI again → asking; the field is emptied → open | the layout; what waits; the local time | Tab: suggestion, the six layouts, the wish field, Ask AI, Arrange widgets, Reset; Esc or a click outside closes the menu |
| `ai_failed` | Claude gives no answer | click Ask AI again → asking; press Esc → normal | the layout; what waits; the local time | Tab: suggestion, the six layouts, the wish field, Ask AI, Arrange widgets, Reset; Esc or a click outside closes the menu |
| `ai_off` | Ask AI for a layout is off | press Esc → normal | the layout; what waits; the local time | Tab: suggestion, the six layouts, the wish field, Ask AI, Arrange widgets, Reset; Esc or a click outside closes the menu |
| `no_account` | Claude has no account on this computer | press Esc → normal | the layout; what waits; the local time | Tab: suggestion, the six layouts, the wish field, Ask AI, Arrange widgets, Reset; Esc or a click outside closes the menu |
| `reset_ask` | Reset asks first | click Cancel → open; click Reset → reset_done | the layout; what waits; the local time | Reset has the focus; Esc is Cancel |
| `reset_done` | the layout is back at its first places | press Esc → normal | the layout; what waits; the local time | Tab: suggestion, the six layouts, the wish field, Ask AI, Arrange widgets, Reset; Esc or a click outside closes the menu |
| `long` | large numbers and a long wish in another language | press Esc → normal | the layout; what waits; the local time | Tab: suggestion, the six layouts, the wish field, Ask AI, Arrange widgets, Reset; Esc or a click outside closes the menu |

### The seventeen kinds

| Kind | State, or why there is none |
|---|---|
| empty | `layouts.menu.no_suggestion` |
| loading | `layouts.menu.loading` |
| normal | `layouts.menu.open`, `layouts.menu.quiet`, `layouts.menu.runs`, `layouts.menu.evening` |
| long text | `layouts.menu.long` |
| Vietnamese text | none: the menu works on this computer only |
| many | `layouts.menu.long` |
| too many | none: the menu works on this computer only |
| pointer over | `layouts.menu.hover` |
| pressed | `layouts.menu.pressed` |
| keyboard focus | `layouts.menu.focus` |
| disabled with its reason | `layouts.menu.ai_off`, `layouts.menu.no_account` |
| at work | `layouts.menu.asking` |
| done | `layouts.menu.reset_done`, `layouts.home.kept` |
| failed | `layouts.menu.failed`, `layouts.menu.ai_failed`, `layouts.menu.not_possible` |
| not connected | none: the menu works on this computer only |
| changed by somebody else meanwhile | `layouts.menu.runs` |
| no right to change | none: the menu works on this computer only |

### Values

| Element | Size | Padding | Gap | Radius | Colours | Type size, weight, line height | Layer | Cursor | Click area on touch | Tab | Screen reader says | Data field | Changes |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Home | – | 0 | – | – | text --night; ground --night | --text-14, --weight-400, --leading-body | – | default | not clickable | not reached | its words | fixed words | none |
| Column head | width --size-294; height --size-63 | 0 --space-18 | – | --radius-18 | text --cream; ground --navy; edge 0 solid transparent; shadow --shadow-widget | --text-14, --weight-400, --leading-body | --layer-widget | pointer | at least 44 × 44 px, grows with its text | in reading order | “To do, 2” | columns[].name, columns[].total | pointer over: colours: text --cream; ground --navy-hover; edge 0 solid transparent; shadow --shadow-widget. pressed: colours: text --cream; ground --night; edge 0 solid transparent; shadow --shadow-widget. keyboard focus: outline: --space-3 solid --yellow. off: cursor: default |
| Card, half | width --size-294; height --size-63 | 0 --space-12 0 --space-16 | --space-10 | --radius-18 | text --night; ground --card-todo; edge 0 solid transparent; shadow --shadow-widget | --text-14, --weight-400, --leading-body | --layer-widget | pointer | at least 44 × 44 px, grows with its text | in reading order | “KAN-160, Shortcut to jump between columns. KAN-160 · high” | ticket.key, ticket.why | pointer over: colours: text --night; ground --card-todo; edge 0 solid transparent; shadow --shadow-panel. pressed: colours: text --night; ground --card-todo; edge 0 solid transparent; shadow none. keyboard focus: outline: --space-3 solid --yellow. off: cursor: default |
| Title on a card | – | 0 | – | – | text --night | --text-15, --weight-700, --leading-tight | – | pointer | not clickable | not reached | its words | ticket.title | none |
| Second line of a card | – | 0 | – | – | text --night | --text-13, --weight-500, --leading-body | – | pointer | not clickable | not reached | its words | ticket.key, ticket.note | none |
| Who works on it | width --size-32; height --size-32 | 0 | – | --radius-round | text --night; ground --paper | --text-12, --weight-800, --leading-body | – | pointer | not clickable | not reached | nothing | fixed words | none |
| Card, whole | width --size-294; height --size-140 | --space-13 --space-16 0 | --space-4 | --radius-18 | text --night; ground --orange; edge 0 solid transparent; shadow --shadow-widget | --text-14, --weight-400, --leading-body | --layer-widget | pointer | at least 44 × 44 px, grows with its text | in reading order | “KAN-140, Filter bar keeps its state. Frontend team, Waits fo” | ticket.key, ticket.why | pointer over: colours: text --night; ground --orange; edge 0 solid transparent; shadow --shadow-panel. pressed: colours: text --night; ground --orange; edge 0 solid transparent; shadow none. keyboard focus: outline: --space-3 solid --yellow. off: cursor: default |
| Line on a whole card | – | 0 | – | – | text --night | --text-13, --weight-600, --leading-body | – | pointer | not clickable | not reached | its words | ticket.note | none |
| Widget, 2x2 | width --size-294; height --size-294 | --space-15 --space-18 --space-14 | – | --radius-24 | text --night; ground --orange; shadow --shadow-widget | --text-14, --weight-400, --leading-body | --layer-widget | default | not clickable | not reached | “Your turn” | fixed words | none |
| Heading of a widget | – | 0 | --space-8 | – | text --night | --text-14, --weight-700, --leading-tight | – | default | not clickable | not reached | its words | fixed words | none |
| Main sentence of a widget | – | 0 | – | – | text --night | --text-26, --weight-700, --leading-big | – | default | not clickable | not reached | its words | questions[].text, ready_to_close.title | none |
| Small line of a widget | – | 0 | – | – | text --night | --text-13, --weight-500, --leading-body | – | default | not clickable | not reached | its words | questions[].title, ready_to_close.checks, usage[].opens, usage[].week, overdue[].due, project.name | none |
| Answer button | min-height --size-touch | 0 --space-12 | – | --radius-14 | text --cream; ground --navy; edge 0 solid transparent | --text-15, --weight-700, --leading-body | – | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | fixed words | pointer over: colours: text --cream; ground --navy-hover; edge 0 solid transparent. pressed: colours: text --cream; ground --night; edge 0 solid transparent. keyboard focus: outline: --space-3 solid --yellow. off: cursor: default |
| Answer button, second | min-height --size-touch | 0 --space-12 | – | --radius-14 | text --night; ground --butter-soft; edge --edge solid --night | --text-15, --weight-700, --leading-body | – | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | fixed words | pointer over: colours: text --night; ground --butter; edge --edge solid --night. pressed: colours: text --night; ground --sand; edge --edge solid --night. keyboard focus: outline: --space-3 solid --yellow. off: cursor: default |
| Widget, 2x1 | width --size-294; height --size-140 | --space-15 --space-18 --space-14 | – | --radius-24 | text --cream; ground --navy; shadow --shadow-widget | --text-14, --weight-400, --leading-body | --layer-widget | default | not clickable | not reached | “Checks” | fixed words | none |
| Row in a widget | – | 0 | --space-8 | – | text --cream | --text-13, --weight-600, --leading-body | – | default | not clickable | not reached | its words | checks[], waiting_on[] | none |
| Link in a widget | min-height --size-touch | 0 | – | – | text --night; ground transparent; edge 0 solid transparent | --text-14, --weight-700, --leading-body | --layer-raised | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | fixed words | keyboard focus: outline: --space-3 solid --yellow. off: cursor: default |
| Big number | – | 0 | – | – | text --night | --text-44, --weight-800, --leading-num | – | default | not clickable | not reached | its words | usage[].used, reviews.length, overdue.length | none |
| Bar | height --size-10 | 0 | – | --radius-6 | text --night; ground --paper; edge --edge solid --line-field | --text-14, --weight-400, --leading-body | – | default | not clickable | not reached | nothing | usage[].used | none |
| Widget, 1x1 | width --size-140; height --size-140 | --space-15 --space-18 --space-14 | – | --radius-24 | text --night; ground --yellow; shadow --shadow-widget | --text-14, --weight-400, --leading-body | --layer-widget | default | not clickable | not reached | “Review” | fixed words | none |
| Days of a week | – | 0 | --space-6 | – | text --night | --text-14, --weight-400, --leading-body | – | default | not clickable | not reached | its words | fixed words | none |
| Day | – | 0 | --space-4 | – | text --night | --text-12, --weight-600, --leading-body | – | default | not clickable | not reached | its words | tokens_by_day[] | none |
| Folded apps | height 100% | 0 | --space-4 | – | text --cream | --text-14, --weight-400, --leading-body | – | default | not clickable | not reached | nothing | apps[] | none |
| Folded app | width --size-30; height --size-30 | 0 | – | --radius-8 | text --cream; ground --navy | --text-12, --weight-700, --leading-body | – | default | not clickable | not reached | its words | fixed words | none |
| Project and period | height --size-48 | 0 --space-20 | --space-12 | --radius-24 | text --cream; ground --navy; edge 0 solid transparent; shadow --shadow-widget | --text-16, --weight-700, --leading-body | --layer-widget | pointer | at least 44 × 44 px, 48 px high | in reading order | its words | project.name, days | pointer over: colours: text --cream; ground --navy-hover; edge 0 solid transparent; shadow --shadow-widget. pressed: colours: text --cream; ground --night; edge 0 solid transparent; shadow --shadow-widget. keyboard focus: outline: --space-3 solid --yellow. off: cursor: default |
| Header button | height --size-48 | 0 --space-20 | --space-12 | --radius-24 | text --cream; ground --navy; edge 0 solid transparent; shadow --shadow-widget | --text-16, --weight-700, --leading-body | --layer-widget | pointer | at least 44 × 44 px, 48 px high | in reading order | its words | fixed words | pointer over: colours: text --cream; ground --navy-hover; edge 0 solid transparent; shadow --shadow-widget. pressed: colours: text --cream; ground --night; edge 0 solid transparent; shadow --shadow-widget. keyboard focus: outline: --space-3 solid --yellow. off: cursor: default |
| Settings button | width --size-48; height --size-48 | 0 | --space-12 | --radius-24 | text --cream; ground --navy; edge 0 solid transparent; shadow --shadow-widget | --text-16, --weight-700, --leading-body | --layer-widget | pointer | at least 44 × 44 px, 48 px high | in reading order | “Settings, Home and lock screen” | fixed words | pointer over: colours: text --cream; ground --navy-hover; edge 0 solid transparent; shadow --shadow-widget. pressed: colours: text --cream; ground --night; edge 0 solid transparent; shadow --shadow-widget. keyboard focus: outline: --space-3 solid --yellow. off: cursor: default |
| Panel | – | --space-22 | – | --radius-26 | text --night; ground --paper; shadow --shadow-panel | --text-14, --weight-400, --leading-body | --layer-panel | default | not clickable | not reached | “Layouts” (dialog) | fixed words | none |
| Loading bars | – | 0 | --space-10 | – | text --night | --text-14, --weight-400, --leading-body | – | default | not clickable | not reached | its words | fixed words | none |
| Dock of the system, a mock | width --size-420; height --size-52 | 0 | – | --radius-14 | text --label; ground --navy | --text-13, --weight-400, --leading-body | --layer-widget | default | not clickable | not reached | its words | fixed words | none |
| Line, failed | – | --space-10 --space-14 | --space-10 | --radius-14 | text --red-ink; ground --sand-soft | --text-14, --weight-600, --leading-body | – | default | not clickable | not reached | its words (alert) | fixed words | none |
| Button, quiet | min-height --size-46 | 0 --space-18 | --space-8 | --radius-14 | text --night; ground --sand; edge 0 solid transparent | --text-15, --weight-700, --leading-body | – | pointer | at least 44 × 44 px, 46 px high | in reading order | its words | fixed words | pointer over: colours: text --night; ground --sand-soft; edge 0 solid transparent; edge colour --line-field. pressed: colours: text --night; ground --line-paper; edge 0 solid transparent. keyboard focus: outline: --space-3 solid --yellow. off: colours: text --quiet; ground --sand-soft; edge 0 solid transparent, cursor: default |
| Suggested layout | width 100% | --space-10 --space-14 | – | --radius-14 | text --night; ground --butter; edge 0 solid transparent | --text-14, --weight-400, --leading-body | – | pointer | at least 44 × 44 px, 59 px high | in reading order | its words | fixed words | pointer over: colours: text --night; ground --butter; edge 0 solid transparent; edge colour --line-field. pressed: colours: text --night; ground --butter-soft; edge 0 solid transparent. keyboard focus: outline: --space-3 solid --yellow. off: cursor: default |
| Layout tiles | – | 0 | --space-10 | – | text --night | --text-14, --weight-400, --leading-body | – | default | not clickable | not reached | its words | fixed words | none |
| Layout tile | width --size-168 | --space-8 | --space-4 | --radius-18 | text --night; ground --sand; edge --space-2 solid --sand-soft; edge colour --night | --text-14, --weight-400, --leading-body | – | pointer | at least 44 × 44 px, grows with its text | in reading order | “Board and shelf. Everything at once” | fixed words | keyboard focus: outline: --space-3 solid --yellow. off: cursor: default |
| Wish field | width 100%; min-height --size-touch | 0 --space-14 | – | --radius-14 | text --night; ground --paper; edge --edge solid --line-field | --text-15, --weight-400, --leading-body | – | default | at least 44 × 44 px, 46 px high | in reading order | the words of its label | fixed words | keyboard focus: outline: --space-3 solid --yellow |
| Button, main | min-height --size-46 | 0 --space-18 | --space-8 | --radius-14 | text --cream; ground --navy; edge 0 solid transparent | --text-15, --weight-700, --leading-body | – | pointer | at least 44 × 44 px, 46 px high | in reading order | its words | fixed words | pointer over: colours: text --cream; ground --navy-hover; edge 0 solid transparent. pressed: colours: text --cream; ground --night; edge 0 solid transparent. keyboard focus: outline: --space-3 solid --yellow. off: colours: text --quiet; ground --sand-soft; edge 0 solid transparent, cursor: default |
| What a wish costs | – | 0 | – | – | text --quiet | --text-13, --weight-400, --leading-body | – | default | not clickable | not reached | its words | fixed words | none |
| Line in a panel | – | --space-10 --space-14 | --space-10 | --radius-14 | text --night; ground --sand-soft | --text-14, --weight-600, --leading-body | – | default | not clickable | not reached | its words (status) | fixed words | none |
| Question panel | – | --space-22 | – | --radius-26 | text --night; ground --paper; shadow --shadow-panel | --text-14, --weight-400, --leading-body | --layer-panel | default | not clickable | not reached | “Reset Board and shelf?” (dialog) | fixed words | none |
| Title of a panel | – | 0 | – | – | text --night | --text-27, --weight-800, --leading-tight | – | default | not clickable | not reached | its words | fixed words | none |
| Sentence in a question | – | 0 | – | – | text --night | --text-16, --weight-400, --leading-help | – | default | not clickable | not reached | its words | fixed words | none |
| Buttons of a question | – | 0 | --space-8 | – | text --night | --text-14, --weight-400, --leading-body | – | default | not clickable | not reached | its words | fixed words | none |

## Part: layouts.settings

### States

| State | Enters by | Leaves by | Data | Keyboard |
|---|---|---|---|---|
| `loading` | Settings is opened while the settings are read | they are read → open; they cannot be read → failed; click Done → normal | the Home settings of this computer | Tab goes row by row, Space turns a switch, Enter opens a choice, Esc is Done |
| `failed` | the settings cannot be read | click Try again → loading | the Home settings of this computer | Try again has the focus |
| `open` | the Settings button is clicked | click the choice of Movement → choosing; click the switch Backlog column → switched; Tab reaches a choice → focus; another window changes a setting → other_window; a change cannot be saved → not_saved; click Done → normal | the Home settings of this computer | Tab goes row by row, Space turns a switch, Enter opens a choice, Esc is Done |
| `choosing` | a choice is opened: its list comes over the panel | click Calm → saved; press Esc → open | the Home settings of this computer | the chosen entry has the focus; arrows move, Enter chooses, Esc closes the list |
| `saved` | a choice is made: it is saved and Home follows at once | click Done → normal | the Home settings of this computer | Tab goes row by row, Space turns a switch, Enter opens a choice, Esc is Done |
| `switched` | a switch is turned: saved at once, no other button | click the switch again → open; click Done → normal | the Home settings of this computer | Tab goes row by row, Space turns a switch, Enter opens a choice, Esc is Done |
| `not_saved` | a change cannot be saved: the control goes back | click Done → normal | the Home settings of this computer | Tab goes row by row, Space turns a switch, Enter opens a choice, Esc is Done |
| `other_window` | another window saved a setting while the panel is open: the last save wins | click Done → normal | the Home settings of this computer | Tab goes row by row, Space turns a switch, Enter opens a choice, Esc is Done |
| `web` | Home runs in a browser: the part Computer is not there | click Done → normal | the Home settings of this computer | Tab goes row by row, Space turns a switch, Enter opens a choice, Esc is Done |
| `focus` | Tab reaches a choice | press Enter → choosing; Tab moves on → open | the Home settings of this computer | the choice has the focus; Enter opens its list |

### The seventeen kinds

| Kind | State, or why there is none |
|---|---|
| empty | none: the panel holds fixed rows: none of them is empty, long or many |
| loading | `layouts.settings.loading` |
| normal | `layouts.settings.open` |
| long text | none: the panel holds fixed rows: none of them is empty, long or many |
| Vietnamese text | none: the panel holds fixed rows: none of them is empty, long or many |
| many | none: the panel holds fixed rows: none of them is empty, long or many |
| too many | none: the panel holds fixed rows: none of them is empty, long or many |
| pointer over | `layouts.settings.open` |
| pressed | `layouts.settings.choosing` |
| keyboard focus | `layouts.settings.focus` |
| disabled with its reason | `layouts.settings.web` |
| at work | none: the panel holds fixed rows: none of them is empty, long or many |
| done | `layouts.settings.saved`, `layouts.settings.switched` |
| failed | `layouts.settings.failed`, `layouts.settings.not_saved` |
| not connected | none: the panel holds fixed rows: none of them is empty, long or many |
| changed by somebody else meanwhile | `layouts.settings.other_window` |
| no right to change | none: the panel holds fixed rows: none of them is empty, long or many |

### Values

| Element | Size | Padding | Gap | Radius | Colours | Type size, weight, line height | Layer | Cursor | Click area on touch | Tab | Screen reader says | Data field | Changes |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Home | – | 0 | – | – | text --night; ground --night | --text-14, --weight-400, --leading-body | – | default | not clickable | not reached | its words | fixed words | none |
| Column head | width --size-294; height --size-63 | 0 --space-18 | – | --radius-18 | text --cream; ground --navy; edge 0 solid transparent; shadow --shadow-widget | --text-14, --weight-400, --leading-body | --layer-widget | pointer | at least 44 × 44 px, grows with its text | in reading order | “To do, 2” | columns[].name, columns[].total | pointer over: colours: text --cream; ground --navy-hover; edge 0 solid transparent; shadow --shadow-widget. pressed: colours: text --cream; ground --night; edge 0 solid transparent; shadow --shadow-widget. keyboard focus: outline: --space-3 solid --yellow. off: cursor: default |
| Card, half | width --size-294; height --size-63 | 0 --space-12 0 --space-16 | --space-10 | --radius-18 | text --night; ground --card-todo; edge 0 solid transparent; shadow --shadow-widget | --text-14, --weight-400, --leading-body | --layer-widget | pointer | at least 44 × 44 px, grows with its text | in reading order | “KAN-160, Shortcut to jump between columns. KAN-160 · high” | ticket.key, ticket.why | pointer over: colours: text --night; ground --card-todo; edge 0 solid transparent; shadow --shadow-panel. pressed: colours: text --night; ground --card-todo; edge 0 solid transparent; shadow none. keyboard focus: outline: --space-3 solid --yellow. off: cursor: default |
| Title on a card | – | 0 | – | – | text --night | --text-15, --weight-700, --leading-tight | – | pointer | not clickable | not reached | its words | ticket.title | none |
| Second line of a card | – | 0 | – | – | text --night | --text-13, --weight-500, --leading-body | – | pointer | not clickable | not reached | its words | ticket.key, ticket.note | none |
| Who works on it | width --size-32; height --size-32 | 0 | – | --radius-round | text --night; ground --paper | --text-12, --weight-800, --leading-body | – | pointer | not clickable | not reached | nothing | fixed words | none |
| Card, whole | width --size-294; height --size-140 | --space-13 --space-16 0 | --space-4 | --radius-18 | text --night; ground --orange; edge 0 solid transparent; shadow --shadow-widget | --text-14, --weight-400, --leading-body | --layer-widget | pointer | at least 44 × 44 px, grows with its text | in reading order | “KAN-140, Filter bar keeps its state. Frontend team, Waits fo” | ticket.key, ticket.why | pointer over: colours: text --night; ground --orange; edge 0 solid transparent; shadow --shadow-panel. pressed: colours: text --night; ground --orange; edge 0 solid transparent; shadow none. keyboard focus: outline: --space-3 solid --yellow. off: cursor: default |
| Line on a whole card | – | 0 | – | – | text --night | --text-13, --weight-600, --leading-body | – | pointer | not clickable | not reached | its words | ticket.note | none |
| Widget, 2x2 | width --size-294; height --size-294 | --space-15 --space-18 --space-14 | – | --radius-24 | text --night; ground --orange; shadow --shadow-widget | --text-14, --weight-400, --leading-body | --layer-widget | default | not clickable | not reached | “Your turn” | fixed words | none |
| Heading of a widget | – | 0 | --space-8 | – | text --night | --text-14, --weight-700, --leading-tight | – | default | not clickable | not reached | its words | fixed words | none |
| Main sentence of a widget | – | 0 | – | – | text --night | --text-26, --weight-700, --leading-big | – | default | not clickable | not reached | its words | questions[].text, ready_to_close.title | none |
| Small line of a widget | – | 0 | – | – | text --night | --text-13, --weight-500, --leading-body | – | default | not clickable | not reached | its words | questions[].title, ready_to_close.checks, usage[].opens, usage[].week, overdue[].due, project.name | none |
| Answer button | min-height --size-touch | 0 --space-12 | – | --radius-14 | text --cream; ground --navy; edge 0 solid transparent | --text-15, --weight-700, --leading-body | – | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | fixed words | pointer over: colours: text --cream; ground --navy-hover; edge 0 solid transparent. pressed: colours: text --cream; ground --night; edge 0 solid transparent. keyboard focus: outline: --space-3 solid --yellow. off: cursor: default |
| Answer button, second | min-height --size-touch | 0 --space-12 | – | --radius-14 | text --night; ground --butter-soft; edge --edge solid --night | --text-15, --weight-700, --leading-body | – | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | fixed words | pointer over: colours: text --night; ground --butter; edge --edge solid --night. pressed: colours: text --night; ground --sand; edge --edge solid --night. keyboard focus: outline: --space-3 solid --yellow. off: cursor: default |
| Widget, 2x1 | width --size-294; height --size-140 | --space-15 --space-18 --space-14 | – | --radius-24 | text --cream; ground --navy; shadow --shadow-widget | --text-14, --weight-400, --leading-body | --layer-widget | default | not clickable | not reached | “Checks” | fixed words | none |
| Row in a widget | – | 0 | --space-8 | – | text --cream | --text-13, --weight-600, --leading-body | – | default | not clickable | not reached | its words | checks[], waiting_on[] | none |
| Link in a widget | min-height --size-touch | 0 | – | – | text --night; ground transparent; edge 0 solid transparent | --text-14, --weight-700, --leading-body | --layer-raised | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | fixed words | keyboard focus: outline: --space-3 solid --yellow. off: cursor: default |
| Big number | – | 0 | – | – | text --night | --text-44, --weight-800, --leading-num | – | default | not clickable | not reached | its words | usage[].used, reviews.length, overdue.length | none |
| Bar | height --size-10 | 0 | – | --radius-6 | text --night; ground --paper; edge --edge solid --line-field | --text-14, --weight-400, --leading-body | – | default | not clickable | not reached | nothing | usage[].used | none |
| Widget, 1x1 | width --size-140; height --size-140 | --space-15 --space-18 --space-14 | – | --radius-24 | text --night; ground --yellow; shadow --shadow-widget | --text-14, --weight-400, --leading-body | --layer-widget | default | not clickable | not reached | “Review” | fixed words | none |
| Days of a week | – | 0 | --space-6 | – | text --night | --text-14, --weight-400, --leading-body | – | default | not clickable | not reached | its words | fixed words | none |
| Day | – | 0 | --space-4 | – | text --night | --text-12, --weight-600, --leading-body | – | default | not clickable | not reached | its words | tokens_by_day[] | none |
| Folded apps | height 100% | 0 | --space-4 | – | text --cream | --text-14, --weight-400, --leading-body | – | default | not clickable | not reached | nothing | apps[] | none |
| Folded app | width --size-30; height --size-30 | 0 | – | --radius-8 | text --cream; ground --navy | --text-12, --weight-700, --leading-body | – | default | not clickable | not reached | its words | fixed words | none |
| Project and period | height --size-48 | 0 --space-20 | --space-12 | --radius-24 | text --cream; ground --navy; edge 0 solid transparent; shadow --shadow-widget | --text-16, --weight-700, --leading-body | --layer-widget | pointer | at least 44 × 44 px, 48 px high | in reading order | its words | project.name, days | pointer over: colours: text --cream; ground --navy-hover; edge 0 solid transparent; shadow --shadow-widget. pressed: colours: text --cream; ground --night; edge 0 solid transparent; shadow --shadow-widget. keyboard focus: outline: --space-3 solid --yellow. off: cursor: default |
| Header button | height --size-48 | 0 --space-20 | --space-12 | --radius-24 | text --cream; ground --navy; edge 0 solid transparent; shadow --shadow-widget | --text-16, --weight-700, --leading-body | --layer-widget | pointer | at least 44 × 44 px, 48 px high | in reading order | its words | fixed words | pointer over: colours: text --cream; ground --navy-hover; edge 0 solid transparent; shadow --shadow-widget. pressed: colours: text --cream; ground --night; edge 0 solid transparent; shadow --shadow-widget. keyboard focus: outline: --space-3 solid --yellow. off: cursor: default |
| Settings button | width --size-48; height --size-48 | 0 | --space-12 | --radius-24 | text --cream; ground --navy; edge 0 solid transparent; shadow --shadow-widget | --text-16, --weight-700, --leading-body | --layer-widget | pointer | at least 44 × 44 px, 48 px high | in reading order | “Settings, Home and lock screen” | fixed words | pointer over: colours: text --cream; ground --navy-hover; edge 0 solid transparent; shadow --shadow-widget. pressed: colours: text --cream; ground --night; edge 0 solid transparent; shadow --shadow-widget. keyboard focus: outline: --space-3 solid --yellow. off: cursor: default |
| Panel | – | --space-22 | – | --radius-26 | text --night; ground --paper; shadow --shadow-panel | --text-14, --weight-400, --leading-body | --layer-panel | default | not clickable | not reached | “Settings, Home & lock screen” (dialog) | fixed words | none |
| Title of a panel | – | 0 | – | – | text --night | --text-27, --weight-800, --leading-tight | – | default | not clickable | not reached | its words | fixed words | none |
| Button, main | min-height --size-46 | 0 --space-18 | --space-8 | --radius-14 | text --cream; ground --navy; edge 0 solid transparent | --text-15, --weight-700, --leading-body | – | pointer | at least 44 × 44 px, 46 px high | in reading order | its words | fixed words | pointer over: colours: text --cream; ground --navy-hover; edge 0 solid transparent. pressed: colours: text --cream; ground --night; edge 0 solid transparent. keyboard focus: outline: --space-3 solid --yellow. off: colours: text --quiet; ground --sand-soft; edge 0 solid transparent, cursor: default |
| Loading bars | – | 0 | --space-10 | – | text --night | --text-14, --weight-400, --leading-body | – | default | not clickable | not reached | its words | fixed words | none |
| Dock of the system, a mock | width --size-420; height --size-52 | 0 | – | --radius-14 | text --label; ground --navy | --text-13, --weight-400, --leading-body | --layer-widget | default | not clickable | not reached | its words | fixed words | none |
| Line, failed | – | --space-10 --space-14 | --space-10 | --radius-14 | text --red-ink; ground --sand-soft | --text-14, --weight-600, --leading-body | – | default | not clickable | not reached | its words (alert) | fixed words | none |
| Button, quiet | min-height --size-46 | 0 --space-18 | --space-8 | --radius-14 | text --night; ground --sand; edge 0 solid transparent | --text-15, --weight-700, --leading-body | – | pointer | at least 44 × 44 px, 46 px high | in reading order | its words | fixed words | pointer over: colours: text --night; ground --sand-soft; edge 0 solid transparent; edge colour --line-field. pressed: colours: text --night; ground --line-paper; edge 0 solid transparent. keyboard focus: outline: --space-3 solid --yellow. off: colours: text --quiet; ground --sand-soft; edge 0 solid transparent, cursor: default |
| Heading in a panel | – | 0 | – | – | text --night | --text-20, --weight-800, --leading-body | – | default | not clickable | not reached | its words | fixed words | none |
| Row of Settings | – | --space-9 0 | --space-20 | – | text --night | --text-14, --weight-400, --leading-body | – | default | not clickable | not reached | its words | fixed words | none |
| Name of a setting | – | 0 | – | – | text --night | --text-16, --weight-700, --leading-body | – | default | not clickable | not reached | its words | fixed words | none |
| Help of a setting | – | 0 | – | – | text --quiet | --text-14, --weight-400, --leading-note | – | default | not clickable | not reached | its words | fixed words | none |
| Choice | min-height --size-touch | 0 --space-15 | --space-9 | --radius-12 | text --night; ground --sand; edge 0 solid transparent | --text-15, --weight-700, --leading-body | – | pointer | at least 44 × 44 px, 44 px high | in reading order | “Background: The Starry Night” | fixed words | pointer over: colours: text --night; ground --sand-soft; edge 0 solid transparent; edge colour --line-field. pressed: colours: text --night; ground --line-paper; edge 0 solid transparent. keyboard focus: outline: --space-3 solid --yellow. off: colours: text --quiet; ground --sand-soft; edge 0 solid transparent, cursor: default |
| Switch | width --size-50; height --size-touch | 0 | – | – | text --night; ground transparent; edge 0 solid transparent | --text-14, --weight-400, --leading-body | – | pointer | at least 44 × 44 px, 44 px high | in reading order | “Backlog column” (switch) | fixed words | keyboard focus: outline: --space-3 solid --yellow. off: cursor: default |
| List of a choice | width --size-324 | --space-8 | --space-4 | --radius-26 | text --night; ground --paper; shadow --shadow-panel | --text-14, --weight-400, --leading-body | --layer-panel | default | not clickable | not reached | “Movement” (listbox) | fixed words | none |
| Entry of a list | width 100%; min-height --size-touch | 0 --space-15 | --space-9 | --radius-12 | text --night; ground --sand; edge 0 solid transparent | --text-15, --weight-700, --leading-body | – | pointer | at least 44 × 44 px, 44 px high | in reading order | its words (option) | fixed words | pointer over: colours: text --night; ground --sand-soft; edge 0 solid transparent; edge colour --line-field. pressed: colours: text --night; ground --line-paper; edge 0 solid transparent. keyboard focus: outline: --space-3 solid --yellow. off: colours: text --quiet; ground --sand-soft; edge 0 solid transparent, cursor: default |
| Line in a panel | – | --space-10 --space-14 | --space-10 | --radius-14 | text --night; ground --sand-soft | --text-14, --weight-600, --leading-body | – | default | not clickable | not reached | its words (status) | fixed words | none |
