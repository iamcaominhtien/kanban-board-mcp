# Home: Apps and the gathered icons

Built by #521 (B15). Boards: `WidgetKit` (the Apps widget, its icons) and `HaFull` (the widget on the shelf).

How to read this page: open `apps.html` in a browser, no server or network needed; `apps.html?state=<id>` shows one state. `README.md` says how the pages of Home fit together and what wins when two texts differ.

## Decided here

| What | Decided | The other choice, and why not |
|---|---|---|
| Turning gathering on | It asks first and says that no file moves; on macOS also that Finder restarts | No question: the icons vanish and people think the files are gone |
| Turning it off | At once, no question | - |
| After a crash with hidden icons | The next start asks, with “Show icons” focused | Show them without asking: Finder restarts by surprise |
| A removed app | It keeps its place, says “Not found”, and one line offers Remove | Take it away unasked: the person looks for it |
| More than 500 apps | The search comes first | Draw them all: seconds of nothing |
| Choosing and sorting | A list with one switch and two arrows for each item; the first 8 show on Home (9 folded), the rest are in the list | Drag only: not reachable by keyboard |
| Before anything is chosen | The items of the desktop | An empty widget: a first look with nothing to open |
| A file added to the desktop | It appears in the list within 10 s | Only after a restart |
| The sign of an app | The system's icon; with none, the first letter | Two letters: #521 says the first |

## Before and after

New: the app has no list of programs today.

<!-- made by check.mjs --write: do not edit below -->

## Part: apps.tray

### States

| State | Enters by | Leaves by | Data | Keyboard |
|---|---|---|---|---|
| `loading` | the Apps widget is clicked while the apps are read | they are read → open; they cannot be read → failed; click Close or press Esc → normal | the apps of this computer that were chosen | the field has the focus at first; Tab goes to the apps, arrows move, Enter opens, Esc closes |
| `failed` | the apps cannot be read | click Try again → loading; click Close or press Esc → normal | the apps of this computer that were chosen | Try again has the focus |
| `open` | the Apps widget is clicked | click Mail → opened; click an app that was removed → not_found; ca is typed → results; spreadsheet is typed → no_match; the pointer is over an app → hover; Tab reaches an app → focus; click Close or press Esc → normal; click Choose apps → open; a file is added to the desktop → new_file | the apps of this computer that were chosen | the field has the focus at first; Tab goes to the apps, arrows move, Enter opens, Esc closes |
| `new_file` | a file is added to the desktop: it appears within 10 s | the file is removed → open; click Close or press Esc → normal | the apps of this computer that were chosen | the field has the focus at first; Tab goes to the apps, arrows move, Enter opens, Esc closes |
| `hover` | the pointer comes over an app | it is pressed → pressed; the pointer leaves → open; click Close or press Esc → normal | the apps of this computer that were chosen | the field has the focus at first; Tab goes to the apps, arrows move, Enter opens, Esc closes |
| `pressed` | an app is held down | the pointer releases it → opened; click Close or press Esc → normal | the apps of this computer that were chosen | the field has the focus at first; Tab goes to the apps, arrows move, Enter opens, Esc closes |
| `focus` | Tab reaches an app | press Enter → opened; Tab moves on → open; click Close or press Esc → normal | the apps of this computer that were chosen | the app has the focus; Enter opens it |
| `results` | a name is typed: the apps that match | the field is emptied → open; click Close or press Esc → normal | the apps of this computer that were chosen | the field has the focus at first; Tab goes to the apps, arrows move, Enter opens, Esc closes |
| `no_match` | no app matches | click Show all again → open; click Close or press Esc → normal | the apps of this computer that were chosen | Show all again has the focus |
| `empty` | no app is chosen yet | click Choose apps → open; click Close or press Esc → normal | the apps of this computer that were chosen | Choose apps has the focus |
| `too_many` | more than 500 apps: the search comes first | a name is typed → results; click Close or press Esc → normal | the apps of this computer that were chosen | the field has the focus at first; Tab goes to the apps, arrows move, Enter opens, Esc closes |
| `long` | long names are cut with three dots; the whole name is read out | click Close or press Esc → normal | the apps of this computer that were chosen | the field has the focus at first; Tab goes to the apps, arrows move, Enter opens, Esc closes |
| `not_found` | the app was removed from the computer | click Remove → open; click Close or press Esc → normal | the apps of this computer that were chosen | the field has the focus at first; Tab goes to the apps, arrows move, Enter opens, Esc closes |
| `opened` | an app is chosen: the tray closes and the system opens it | after 2 s → normal | the apps of this computer that were chosen | the system gives the app the keyboard |

### The seventeen kinds

| Kind | State, or why there is none |
|---|---|
| empty | `apps.tray.empty`, `apps.tray.no_match` |
| loading | `apps.tray.loading` |
| normal | `apps.tray.open` |
| long text | `apps.tray.long` |
| Vietnamese text | none: the tray shows what is on this computer: nobody else changes it |
| many | `apps.tray.open` |
| too many | `apps.tray.too_many` |
| pointer over | `apps.tray.hover` |
| pressed | `apps.tray.pressed` |
| keyboard focus | `apps.tray.focus` |
| disabled with its reason | `apps.tray.not_found` |
| at work | none: the tray shows what is on this computer: nobody else changes it |
| done | `apps.tray.opened` |
| failed | `apps.tray.failed` |
| not connected | none: the tray shows what is on this computer: nobody else changes it |
| changed by somebody else meanwhile | `apps.tray.new_file`, `apps.tray.not_found` |
| no right to change | none: the tray shows what is on this computer: nobody else changes it |

### Values

| Element | Size | Padding | Gap | Radius | Colours | Type size, weight, line height | Layer | Cursor | Click area on touch | Tab | Screen reader says | Data field | Changes |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Home | – | 0 | – | – | text --night; ground --night | --text-14, --weight-400, --leading-body | – | default | not clickable | not reached | its words | fixed words | none |
| Project and period | height --size-48 | 0 --space-20 | --space-12 | --radius-24 | text --cream; ground --navy; edge 0 solid transparent; shadow --shadow-widget | --text-16, --weight-700, --leading-body | --layer-widget | pointer | at least 44 × 44 px, 48 px high | in reading order | its words | project.name, days | pointer over: colours: text --cream; ground --navy-hover; edge 0 solid transparent; shadow --shadow-widget. pressed: colours: text --cream; ground --night; edge 0 solid transparent; shadow --shadow-widget. keyboard focus: outline: --space-3 solid --yellow. off: cursor: default |
| Header button | height --size-48 | 0 --space-20 | --space-12 | --radius-24 | text --cream; ground --navy; edge 0 solid transparent; shadow --shadow-widget | --text-16, --weight-700, --leading-body | --layer-widget | pointer | at least 44 × 44 px, 48 px high | in reading order | its words | fixed words | pointer over: colours: text --cream; ground --navy-hover; edge 0 solid transparent; shadow --shadow-widget. pressed: colours: text --cream; ground --night; edge 0 solid transparent; shadow --shadow-widget. keyboard focus: outline: --space-3 solid --yellow. off: cursor: default |
| Settings button | width --size-48; height --size-48 | 0 | --space-12 | --radius-24 | text --cream; ground --navy; edge 0 solid transparent; shadow --shadow-widget | --text-16, --weight-700, --leading-body | --layer-widget | pointer | at least 44 × 44 px, 48 px high | in reading order | “Settings, Home and lock screen” | fixed words | pointer over: colours: text --cream; ground --navy-hover; edge 0 solid transparent; shadow --shadow-widget. pressed: colours: text --cream; ground --night; edge 0 solid transparent; shadow --shadow-widget. keyboard focus: outline: --space-3 solid --yellow. off: cursor: default |
| Column head | width --size-294; height --size-63 | 0 --space-18 | – | --radius-18 | text --cream; ground --navy; edge 0 solid transparent; shadow --shadow-widget | --text-14, --weight-400, --leading-body | --layer-widget | pointer | at least 44 × 44 px, grows with its text | in reading order | “To do, 2” | columns[].name, columns[].total | pointer over: colours: text --cream; ground --navy-hover; edge 0 solid transparent; shadow --shadow-widget. pressed: colours: text --cream; ground --night; edge 0 solid transparent; shadow --shadow-widget. keyboard focus: outline: --space-3 solid --yellow. off: cursor: default |
| Card, half | width --size-294; height --size-63 | 0 --space-12 0 --space-16 | --space-12 | --radius-18 | text --night; ground --card-todo; edge 0 solid transparent; shadow --shadow-widget | --text-14, --weight-400, --leading-body | --layer-widget | pointer | at least 44 × 44 px, grows with its text | in reading order | “KAN-152, Fix ghost card after a cancelled drag. Ha My” | ticket.key, ticket.why | pointer over: colours: text --night; ground --card-todo; edge 0 solid transparent; shadow --shadow-panel. pressed: colours: text --night; ground --card-todo; edge 0 solid transparent; shadow none. keyboard focus: outline: --space-3 solid --yellow. off: cursor: default |
| Title on a card | – | 0 | – | – | text --night | --text-15, --weight-700, --leading-tight | – | pointer | not clickable | not reached | its words | ticket.title | none |
| Who works on it | width --size-32; height --size-32 | 0 | – | --radius-round | text --white; ground --blue | --text-12, --weight-800, --leading-body | – | pointer | not clickable | not reached | nothing | fixed words | none |
| Card, whole | width --size-294; height --size-140 | --space-14 --space-18 --space-15 | 0 | --radius-18 | text --night; ground --orange; edge 0 solid transparent; shadow --shadow-widget | --text-14, --weight-400, --leading-body | --layer-widget | pointer | at least 44 × 44 px, grows with its text | in reading order | “KAN-140, Filter bar keeps its state. Frontend team, Waits fo” | ticket.key, ticket.why | pointer over: colours: text --night; ground --orange; edge 0 solid transparent; shadow --shadow-panel. pressed: colours: text --night; ground --orange; edge 0 solid transparent; shadow none. keyboard focus: outline: --space-3 solid --yellow. off: cursor: default |
| Title on a whole card | – | 0 | – | – | text --night | --text-17, --weight-700, --leading-tight | – | pointer | not clickable | not reached | its words | ticket.title | none |
| Line on a whole card | – | 0 | – | – | text --night | --text-13, --weight-600, --leading-body | – | pointer | not clickable | not reached | its words | ticket.note | none |
| Steps on a whole card | height --size-22 | 0 | --space-6 | – | text --night | --text-14, --weight-400, --leading-body | – | pointer | not clickable | not reached | nothing | ticket.tasks_done, ticket.tasks_total | none |
| Progress of a half card | height --size-4 | 0 | – | – | text --night; ground --blue | --text-14, --weight-400, --leading-body | – | pointer | not clickable | not reached | nothing | ticket.tasks_done, ticket.tasks_total | none |
| Second line of a card | – | 0 | – | – | text --night | --text-13, --weight-500, --leading-body | – | pointer | not clickable | not reached | its words | ticket.key, ticket.note | none |
| Widget, 2x2 | width --size-294; height --size-294 | 0 | – | --radius-24 | text --night; ground --orange; shadow --shadow-widget | --text-14, --weight-400, --leading-body | --layer-widget | default | not clickable | not reached | “Your turn” | fixed words | none |
| Whole widget, to open it | – | 0 | – | --radius-24 | text --night; ground transparent; edge 0 solid transparent | --text-14, --weight-400, --leading-body | --layer-raised | pointer | at least 44 × 44 px, grows with its text | in reading order | “Open Your turn” | fixed words | pointer over: colours: text --night; ground transparent; edge 0 solid transparent; shadow --shadow-hit. pressed: colours: text --night; ground transparent; edge 0 solid transparent; shadow --shadow-hit-pressed. keyboard focus: outline: --space-3 solid --yellow. off: cursor: default |
| Heading of a widget | – | 0 | --space-8 | – | text --night | --text-14, --weight-700, --leading-tight | – | default | not clickable | not reached | its words | fixed words | none |
| Main sentence of a widget, 25 px | – | 0 | – | – | text --night | --text-25, --weight-700, --leading-big | – | default | not clickable | not reached | its words | questions[].text | none |
| Small line of a widget | – | 0 | – | – | text --night | --text-13, --weight-500, --leading-body | – | default | not clickable | not reached | its words | questions[].default_at, questions[].options, pulls[].number, pulls[].state, ready_to_close[].criteria_done, ready_to_close[].tests_pass, usage[].five_hour.resets_at, usage[].seven_day.used, overdue[].due | none |
| Answer button | min-height --size-touch | 0 --space-12 | – | --radius-14 | text --cream; ground --night; edge 0 solid transparent | --text-15, --weight-700, --leading-body | --layer-widget | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | questions[].options | pointer over: colours: text --cream; ground --navy-hover; edge 0 solid transparent. pressed: colours: text --cream; ground --navy; edge 0 solid transparent. keyboard focus: outline: --space-3 solid --yellow. off: cursor: default |
| Answer button, second | min-height --size-touch | 0 --space-12 | – | --radius-14 | text --night; ground --butter-soft; edge 0 solid transparent | --text-15, --weight-700, --leading-body | --layer-widget | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | questions[].options | pointer over: colours: text --night; ground --butter; edge 0 solid transparent. pressed: colours: text --night; ground --sand; edge 0 solid transparent. keyboard focus: outline: --space-3 solid --yellow. off: cursor: default |
| Widget, 2x1 | width --size-294; height --size-140 | 0 | – | --radius-24 | text --cream; ground --navy; shadow --shadow-widget | --text-14, --weight-400, --leading-body | --layer-widget | default | not clickable | not reached | “Checks” | fixed words | none |
| Main sentence of a widget, 20 px | max-width --size-180 | 0 | – | – | text --night | --text-20, --weight-700, --leading-big | – | default | not clickable | not reached | its words | ready_to_close[].title | none |
| Row in a widget | – | 0 | --space-8 | – | text --night | --text-14, --weight-400, --leading-body | – | default | not clickable | not reached | its words | waiting_on[] | none |
| Big number | – | 0 | – | – | text --cream | --text-56, --weight-800, --leading-num | – | default | not clickable | not reached | its words | usage[].five_hour.used, reviews.length, overdue.length | none |
| Widget, 1x1 | width --size-140; height --size-140 | 0 | – | --radius-24 | text --night; ground --yellow; shadow --shadow-widget | --text-14, --weight-400, --leading-body | --layer-widget | default | not clickable | not reached | “Review” | fixed words | none |
| Main sentence of a widget, 17 px | – | 0 | – | – | text --night | --text-17, --weight-700, --leading-big | – | default | not clickable | not reached | its words | fixed words | none |
| Folded apps | height 100% | 0 | --space-6 | – | text --cream | --text-14, --weight-400, --leading-body | – | default | not clickable | not reached | nothing | apps[] | none |
| Main sentence of a widget, 27 px | – | 0 | – | – | text --cream | --text-27, --weight-700, --leading-big | – | default | not clickable | not reached | its words | fixed words | none |
| Panel | – | --space-22 | – | --radius-26 | text --night; ground --paper; shadow --shadow-panel | --text-14, --weight-400, --leading-body | --layer-panel | default | not clickable | not reached | “Apps” (dialog) | fixed words | none |
| Title of a panel | – | 0 | – | – | text --night | --text-27, --weight-800, --leading-tight | – | default | not clickable | not reached | its words | fixed words | none |
| Button, quiet | min-height --size-46 | 0 --space-18 | --space-8 | --radius-14 | text --night; ground --sand; edge 0 solid transparent | --text-15, --weight-700, --leading-body | – | pointer | at least 44 × 44 px, 46 px high | in reading order | its words | fixed words | pointer over: colours: text --night; ground --sand-soft; edge 0 solid transparent; edge colour --line-field. pressed: colours: text --night; ground --line-paper; edge 0 solid transparent. keyboard focus: outline: --space-3 solid --yellow. off: colours: text --quiet; ground --sand-soft; edge 0 solid transparent, cursor: default |
| Button, main | min-height --size-46 | 0 --space-18 | --space-8 | --radius-14 | text --cream; ground --navy; edge 0 solid transparent | --text-15, --weight-700, --leading-body | – | pointer | at least 44 × 44 px, 46 px high | in reading order | its words | fixed words | pointer over: colours: text --cream; ground --navy-hover; edge 0 solid transparent. pressed: colours: text --cream; ground --night; edge 0 solid transparent. keyboard focus: outline: --space-3 solid --yellow. off: colours: text --quiet; ground --sand-soft; edge 0 solid transparent, cursor: default |
| Field to find an app | width 100%; min-height --size-touch | 0 --space-14 | – | --radius-14 | text --night; ground --paper; edge --edge solid --line-field | --text-15, --weight-400, --leading-body | – | default | at least 44 × 44 px, 44 px high | in reading order | “Find an app” | fixed words | keyboard focus: outline: --space-3 solid --yellow |
| Apps of the tray | – | 0 | --space-10 | – | text --night | --text-14, --weight-400, --leading-body | – | default | not clickable | not reached | its words (list) | fixed words | none |
| App in the tray | width --size-94 | --space-10 --space-4 | --space-6 | --radius-14 | text --night; ground --sand-soft; edge 0 solid transparent | --text-13, --weight-600, --leading-body | – | pointer | at least 44 × 44 px, grows with its text | in reading order | “Open Mail” (listitem) | fixed words | pointer over: colours: text --night; ground --sand; edge 0 solid transparent. pressed: colours: text --night; ground --line-paper; edge 0 solid transparent. keyboard focus: outline: --space-3 solid --yellow. off: cursor: default |
| Dock of the system, a mock | width --size-420; height --size-52 | 0 | – | --radius-14 | text --label; ground --navy | --text-13, --weight-400, --leading-body | --layer-widget | default | not clickable | not reached | its words | fixed words | none |
| Line in a panel | – | --space-10 --space-14 | --space-10 | --radius-14 | text --night; ground --sand-soft | --text-14, --weight-600, --leading-body | – | default | not clickable | not reached | its words (status) | fixed words | none |
| Line of news on Home | min-height --size-52; max-width --size-700 | --space-4 --space-8 --space-4 --space-18 | --space-10 | --radius-26 | text --cream; ground --navy; shadow --shadow-widget | --text-15, --weight-600, --leading-body | --layer-widget | default | not clickable | not reached | its words (status) | fixed words | none |
| Words of the line | – | 0 | – | – | text --cream | --text-15, --weight-600, --leading-body | – | default | not clickable | not reached | its words | fixed words | none |
| Loading bars | – | 0 | --space-10 | – | text --night | --text-14, --weight-400, --leading-body | – | default | not clickable | not reached | its words | fixed words | none |
| Line, failed | – | --space-10 --space-14 | --space-10 | --radius-14 | text --red-ink; ground --sand-soft | --text-14, --weight-600, --leading-body | – | default | not clickable | not reached | its words (alert) | fixed words | none |

## Part: apps.choose

### States

| State | Enters by | Leaves by | Data | Keyboard |
|---|---|---|---|---|
| `loading` | Choose apps is clicked while the apps are read | they are read → open; click Done or press Esc → open | the chosen apps and their order | Tab goes row by row: up, down, the switch; Enter and Space act; Esc is Done |
| `open` | Choose apps is clicked | click the up arrow of Terminal → moved; click the last switch that is on → none; the change cannot be saved → not_saved; click Done or press Esc → open | the chosen apps and their order | Tab goes row by row: up, down, the switch; Enter and Space act; Esc is Done |
| `moved` | an arrow moves an app up: it keeps the focus | click the down arrow → open; click Done or press Esc → open | the chosen apps and their order | the arrow of the moved app has the focus |
| `none` | every switch is off | click Done or press Esc → empty | the chosen apps and their order | Tab goes row by row: up, down, the switch; Enter and Space act; Esc is Done |
| `not_saved` | the choice could not be saved: the screen keeps it | click Try again → open; click Done or press Esc → open | the chosen apps and their order | Try again has the focus |

### The seventeen kinds

| Kind | State, or why there is none |
|---|---|
| empty | `apps.choose.none` |
| loading | `apps.choose.loading` |
| normal | `apps.choose.open` |
| long text | `apps.tray.long` |
| Vietnamese text | none: the choice is made on this computer by one person; long names and large numbers are as in the list |
| many | `apps.tray.open` |
| too many | `apps.tray.too_many` |
| pointer over | `apps.choose.open` |
| pressed | `apps.choose.open` |
| keyboard focus | `apps.choose.moved` |
| disabled with its reason | none: the choice is made on this computer by one person; long names and large numbers are as in the list |
| at work | none: the choice is made on this computer by one person; long names and large numbers are as in the list |
| done | `apps.choose.moved` |
| failed | `apps.choose.not_saved` |
| not connected | none: the choice is made on this computer by one person; long names and large numbers are as in the list |
| changed by somebody else meanwhile | none: the choice is made on this computer by one person; long names and large numbers are as in the list |
| no right to change | none: the choice is made on this computer by one person; long names and large numbers are as in the list |

### Values

| Element | Size | Padding | Gap | Radius | Colours | Type size, weight, line height | Layer | Cursor | Click area on touch | Tab | Screen reader says | Data field | Changes |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Home | – | 0 | – | – | text --night; ground --night | --text-14, --weight-400, --leading-body | – | default | not clickable | not reached | its words | fixed words | none |
| Project and period | height --size-48 | 0 --space-20 | --space-12 | --radius-24 | text --cream; ground --navy; edge 0 solid transparent; shadow --shadow-widget | --text-16, --weight-700, --leading-body | --layer-widget | pointer | at least 44 × 44 px, 48 px high | in reading order | its words | project.name, days | pointer over: colours: text --cream; ground --navy-hover; edge 0 solid transparent; shadow --shadow-widget. pressed: colours: text --cream; ground --night; edge 0 solid transparent; shadow --shadow-widget. keyboard focus: outline: --space-3 solid --yellow. off: cursor: default |
| Header button | height --size-48 | 0 --space-20 | --space-12 | --radius-24 | text --cream; ground --navy; edge 0 solid transparent; shadow --shadow-widget | --text-16, --weight-700, --leading-body | --layer-widget | pointer | at least 44 × 44 px, 48 px high | in reading order | its words | fixed words | pointer over: colours: text --cream; ground --navy-hover; edge 0 solid transparent; shadow --shadow-widget. pressed: colours: text --cream; ground --night; edge 0 solid transparent; shadow --shadow-widget. keyboard focus: outline: --space-3 solid --yellow. off: cursor: default |
| Settings button | width --size-48; height --size-48 | 0 | --space-12 | --radius-24 | text --cream; ground --navy; edge 0 solid transparent; shadow --shadow-widget | --text-16, --weight-700, --leading-body | --layer-widget | pointer | at least 44 × 44 px, 48 px high | in reading order | “Settings, Home and lock screen” | fixed words | pointer over: colours: text --cream; ground --navy-hover; edge 0 solid transparent; shadow --shadow-widget. pressed: colours: text --cream; ground --night; edge 0 solid transparent; shadow --shadow-widget. keyboard focus: outline: --space-3 solid --yellow. off: cursor: default |
| Column head | width --size-294; height --size-63 | 0 --space-18 | – | --radius-18 | text --cream; ground --navy; edge 0 solid transparent; shadow --shadow-widget | --text-14, --weight-400, --leading-body | --layer-widget | pointer | at least 44 × 44 px, grows with its text | in reading order | “To do, 2” | columns[].name, columns[].total | pointer over: colours: text --cream; ground --navy-hover; edge 0 solid transparent; shadow --shadow-widget. pressed: colours: text --cream; ground --night; edge 0 solid transparent; shadow --shadow-widget. keyboard focus: outline: --space-3 solid --yellow. off: cursor: default |
| Card, half | width --size-294; height --size-63 | 0 --space-12 0 --space-16 | --space-12 | --radius-18 | text --night; ground --card-todo; edge 0 solid transparent; shadow --shadow-widget | --text-14, --weight-400, --leading-body | --layer-widget | pointer | at least 44 × 44 px, grows with its text | in reading order | “KAN-152, Fix ghost card after a cancelled drag. Ha My” | ticket.key, ticket.why | pointer over: colours: text --night; ground --card-todo; edge 0 solid transparent; shadow --shadow-panel. pressed: colours: text --night; ground --card-todo; edge 0 solid transparent; shadow none. keyboard focus: outline: --space-3 solid --yellow. off: cursor: default |
| Title on a card | – | 0 | – | – | text --night | --text-15, --weight-700, --leading-tight | – | pointer | not clickable | not reached | its words | ticket.title | none |
| Who works on it | width --size-32; height --size-32 | 0 | – | --radius-round | text --white; ground --blue | --text-12, --weight-800, --leading-body | – | pointer | not clickable | not reached | nothing | fixed words | none |
| Card, whole | width --size-294; height --size-140 | --space-14 --space-18 --space-15 | 0 | --radius-18 | text --night; ground --orange; edge 0 solid transparent; shadow --shadow-widget | --text-14, --weight-400, --leading-body | --layer-widget | pointer | at least 44 × 44 px, grows with its text | in reading order | “KAN-140, Filter bar keeps its state. Frontend team, Waits fo” | ticket.key, ticket.why | pointer over: colours: text --night; ground --orange; edge 0 solid transparent; shadow --shadow-panel. pressed: colours: text --night; ground --orange; edge 0 solid transparent; shadow none. keyboard focus: outline: --space-3 solid --yellow. off: cursor: default |
| Title on a whole card | – | 0 | – | – | text --night | --text-17, --weight-700, --leading-tight | – | pointer | not clickable | not reached | its words | ticket.title | none |
| Line on a whole card | – | 0 | – | – | text --night | --text-13, --weight-600, --leading-body | – | pointer | not clickable | not reached | its words | ticket.note | none |
| Steps on a whole card | height --size-22 | 0 | --space-6 | – | text --night | --text-14, --weight-400, --leading-body | – | pointer | not clickable | not reached | nothing | ticket.tasks_done, ticket.tasks_total | none |
| Progress of a half card | height --size-4 | 0 | – | – | text --night; ground --blue | --text-14, --weight-400, --leading-body | – | pointer | not clickable | not reached | nothing | ticket.tasks_done, ticket.tasks_total | none |
| Second line of a card | – | 0 | – | – | text --night | --text-13, --weight-500, --leading-body | – | pointer | not clickable | not reached | its words | ticket.key, ticket.note | none |
| Widget, 2x2 | width --size-294; height --size-294 | 0 | – | --radius-24 | text --night; ground --orange; shadow --shadow-widget | --text-14, --weight-400, --leading-body | --layer-widget | default | not clickable | not reached | “Your turn” | fixed words | none |
| Whole widget, to open it | – | 0 | – | --radius-24 | text --night; ground transparent; edge 0 solid transparent | --text-14, --weight-400, --leading-body | --layer-raised | pointer | at least 44 × 44 px, grows with its text | in reading order | “Open Your turn” | fixed words | pointer over: colours: text --night; ground transparent; edge 0 solid transparent; shadow --shadow-hit. pressed: colours: text --night; ground transparent; edge 0 solid transparent; shadow --shadow-hit-pressed. keyboard focus: outline: --space-3 solid --yellow. off: cursor: default |
| Heading of a widget | – | 0 | --space-8 | – | text --night | --text-14, --weight-700, --leading-tight | – | default | not clickable | not reached | its words | fixed words | none |
| Main sentence of a widget, 25 px | – | 0 | – | – | text --night | --text-25, --weight-700, --leading-big | – | default | not clickable | not reached | its words | questions[].text | none |
| Small line of a widget | – | 0 | – | – | text --night | --text-13, --weight-500, --leading-body | – | default | not clickable | not reached | its words | questions[].default_at, questions[].options, pulls[].number, pulls[].state, ready_to_close[].criteria_done, ready_to_close[].tests_pass, usage[].five_hour.resets_at, usage[].seven_day.used, overdue[].due | none |
| Answer button | min-height --size-touch | 0 --space-12 | – | --radius-14 | text --cream; ground --night; edge 0 solid transparent | --text-15, --weight-700, --leading-body | --layer-widget | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | questions[].options | pointer over: colours: text --cream; ground --navy-hover; edge 0 solid transparent. pressed: colours: text --cream; ground --navy; edge 0 solid transparent. keyboard focus: outline: --space-3 solid --yellow. off: cursor: default |
| Answer button, second | min-height --size-touch | 0 --space-12 | – | --radius-14 | text --night; ground --butter-soft; edge 0 solid transparent | --text-15, --weight-700, --leading-body | --layer-widget | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | questions[].options | pointer over: colours: text --night; ground --butter; edge 0 solid transparent. pressed: colours: text --night; ground --sand; edge 0 solid transparent. keyboard focus: outline: --space-3 solid --yellow. off: cursor: default |
| Widget, 2x1 | width --size-294; height --size-140 | 0 | – | --radius-24 | text --cream; ground --navy; shadow --shadow-widget | --text-14, --weight-400, --leading-body | --layer-widget | default | not clickable | not reached | “Checks” | fixed words | none |
| Main sentence of a widget, 20 px | max-width --size-180 | 0 | – | – | text --night | --text-20, --weight-700, --leading-big | – | default | not clickable | not reached | its words | ready_to_close[].title | none |
| Row in a widget | – | 0 | --space-8 | – | text --night | --text-14, --weight-400, --leading-body | – | default | not clickable | not reached | its words | waiting_on[] | none |
| Big number | – | 0 | – | – | text --cream | --text-56, --weight-800, --leading-num | – | default | not clickable | not reached | its words | usage[].five_hour.used, reviews.length, overdue.length | none |
| Widget, 1x1 | width --size-140; height --size-140 | 0 | – | --radius-24 | text --night; ground --yellow; shadow --shadow-widget | --text-14, --weight-400, --leading-body | --layer-widget | default | not clickable | not reached | “Review” | fixed words | none |
| Main sentence of a widget, 17 px | – | 0 | – | – | text --night | --text-17, --weight-700, --leading-big | – | default | not clickable | not reached | its words | fixed words | none |
| Folded apps | height 100% | 0 | --space-6 | – | text --cream | --text-14, --weight-400, --leading-body | – | default | not clickable | not reached | nothing | apps[] | none |
| Main sentence of a widget, 27 px | – | 0 | – | – | text --cream | --text-27, --weight-700, --leading-big | – | default | not clickable | not reached | its words | fixed words | none |
| Panel | – | --space-22 | – | --radius-26 | text --night; ground --paper; shadow --shadow-panel | --text-14, --weight-400, --leading-body | --layer-panel | default | not clickable | not reached | “Choose apps” (dialog) | fixed words | none |
| Title of a panel | – | 0 | – | – | text --night | --text-27, --weight-800, --leading-tight | – | default | not clickable | not reached | its words | fixed words | none |
| Button, main | min-height --size-46 | 0 --space-18 | --space-8 | --radius-14 | text --cream; ground --navy; edge 0 solid transparent | --text-15, --weight-700, --leading-body | – | pointer | at least 44 × 44 px, 46 px high | in reading order | its words | fixed words | pointer over: colours: text --cream; ground --navy-hover; edge 0 solid transparent. pressed: colours: text --cream; ground --night; edge 0 solid transparent. keyboard focus: outline: --space-3 solid --yellow. off: colours: text --quiet; ground --sand-soft; edge 0 solid transparent, cursor: default |
| Row of Settings | – | --space-9 0 | --space-20 | – | text --night | --text-14, --weight-400, --leading-body | – | default | not clickable | not reached | its words | fixed words | none |
| Name of a setting | – | 0 | – | – | text --night | --text-16, --weight-700, --leading-body | – | default | not clickable | not reached | its words | fixed words | none |
| Button, quiet | min-height --size-46 | 0 --space-18 | --space-8 | --radius-14 | text --night; ground --sand; edge 0 solid transparent | --text-15, --weight-700, --leading-body | – | pointer | at least 44 × 44 px, 46 px high | in reading order | “Move Mail up” | fixed words | pointer over: colours: text --night; ground --sand-soft; edge 0 solid transparent; edge colour --line-field. pressed: colours: text --night; ground --line-paper; edge 0 solid transparent. keyboard focus: outline: --space-3 solid --yellow. off: colours: text --quiet; ground --sand-soft; edge 0 solid transparent, cursor: default |
| Switch | width --size-50; height --size-touch | 0 | – | – | text --night; ground transparent; edge 0 solid transparent | --text-14, --weight-400, --leading-body | – | pointer | at least 44 × 44 px, 44 px high | in reading order | “Show Mail on Home” (switch) | fixed words | pointer over: radius: --radius-15, colours: text --night; ground --sand; edge 0 solid transparent. keyboard focus: outline: --space-3 solid --yellow. off: cursor: default |
| Dock of the system, a mock | width --size-420; height --size-52 | 0 | – | --radius-14 | text --label; ground --navy | --text-13, --weight-400, --leading-body | --layer-widget | default | not clickable | not reached | its words | fixed words | none |
| Line in a panel | – | --space-10 --space-14 | --space-10 | --radius-14 | text --night; ground --sand-soft | --text-14, --weight-600, --leading-body | – | default | not clickable | not reached | its words (status) | fixed words | none |
| Line, failed | – | --space-10 --space-14 | --space-10 | --radius-14 | text --red-ink; ground --sand-soft | --text-14, --weight-600, --leading-body | – | default | not clickable | not reached | its words (alert) | fixed words | none |
| Loading bars | – | 0 | --space-10 | – | text --night | --text-14, --weight-400, --leading-body | – | default | not clickable | not reached | its words | fixed words | none |

## Part: apps.gather

### States

| State | Enters by | Leaves by | Data | Keyboard |
|---|---|---|---|---|
| `off` | the default | click the switch → ask; click Done or press Esc → normal | the preference of gathering; the system | Tab goes row by row, Space turns the switch, Esc is Done |
| `ask` | the switch is turned on: it asks first | click Gather → gathering; click Cancel or press Esc → off | the preference of gathering; the system | Gather has the focus; Tab goes to Cancel; Esc is Cancel |
| `ask_mac` | the same question on macOS | click Gather → gathering; click Cancel or press Esc → off | the preference of gathering; the system | Gather has the focus; Tab goes to Cancel; Esc is Cancel |
| `gathering` | the icons are being hidden | they are hidden → on; a rule of the computer forbids it → blocked; it fails → failed; click Done or press Esc → normal | the preference of gathering; the system | Tab goes row by row; Esc is Done: Settings closes and the work goes on |
| `on` | the icons are hidden and stand in Apps | click the switch → restoring; click Done or press Esc → normal | the preference of gathering; the system | Tab goes row by row, Space turns the switch, Esc is Done |
| `restoring` | the switch is turned off: the icons come back, with no question | they are back → off; click Done or press Esc → normal | the preference of gathering; the system | Tab goes row by row; Esc is Done: Settings closes and the work goes on |
| `blocked` | a policy of this computer forbids hiding icons | click Done or press Esc → normal | the preference of gathering; the system | Tab goes row by row, Space turns the switch, Esc is Done |
| `failed` | the icons cannot be hidden | click Try again → gathering; click Done or press Esc → normal | the preference of gathering; the system | Tab goes row by row, Space turns the switch, Esc is Done |
| `after_crash` | the app starts after it stopped while the icons were hidden | click Show icons → restoring; click Keep hidden or press Esc → on | the preference of gathering; the system | Show icons has the focus; Esc is Keep hidden |

### The seventeen kinds

| Kind | State, or why there is none |
|---|---|
| empty | none: one switch and one question: nothing to list, and nobody else turns it |
| loading | `apps.gather.gathering` |
| normal | `apps.gather.off`, `apps.gather.on` |
| long text | none: one switch and one question: nothing to list, and nobody else turns it |
| Vietnamese text | none: one switch and one question: nothing to list, and nobody else turns it |
| many | none: one switch and one question: nothing to list, and nobody else turns it |
| too many | none: one switch and one question: nothing to list, and nobody else turns it |
| pointer over | `apps.gather.off` |
| pressed | `apps.gather.off` |
| keyboard focus | `apps.gather.ask` |
| disabled with its reason | `apps.gather.blocked` |
| at work | `apps.gather.gathering`, `apps.gather.restoring` |
| done | `apps.gather.on` |
| failed | `apps.gather.failed`, `apps.gather.blocked` |
| not connected | none: one switch and one question: nothing to list, and nobody else turns it |
| changed by somebody else meanwhile | none: one switch and one question: nothing to list, and nobody else turns it |
| no right to change | none: one switch and one question: nothing to list, and nobody else turns it |

### Values

| Element | Size | Padding | Gap | Radius | Colours | Type size, weight, line height | Layer | Cursor | Click area on touch | Tab | Screen reader says | Data field | Changes |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Home | – | 0 | – | – | text --night; ground --night | --text-14, --weight-400, --leading-body | – | default | not clickable | not reached | its words | fixed words | none |
| Project and period | height --size-48 | 0 --space-20 | --space-12 | --radius-24 | text --cream; ground --navy; edge 0 solid transparent; shadow --shadow-widget | --text-16, --weight-700, --leading-body | --layer-widget | pointer | at least 44 × 44 px, 48 px high | in reading order | its words | project.name, days | pointer over: colours: text --cream; ground --navy-hover; edge 0 solid transparent; shadow --shadow-widget. pressed: colours: text --cream; ground --night; edge 0 solid transparent; shadow --shadow-widget. keyboard focus: outline: --space-3 solid --yellow. off: cursor: default |
| Header button | height --size-48 | 0 --space-20 | --space-12 | --radius-24 | text --cream; ground --navy; edge 0 solid transparent; shadow --shadow-widget | --text-16, --weight-700, --leading-body | --layer-widget | pointer | at least 44 × 44 px, 48 px high | in reading order | its words | fixed words | pointer over: colours: text --cream; ground --navy-hover; edge 0 solid transparent; shadow --shadow-widget. pressed: colours: text --cream; ground --night; edge 0 solid transparent; shadow --shadow-widget. keyboard focus: outline: --space-3 solid --yellow. off: cursor: default |
| Settings button | width --size-48; height --size-48 | 0 | --space-12 | --radius-24 | text --cream; ground --navy; edge 0 solid transparent; shadow --shadow-widget | --text-16, --weight-700, --leading-body | --layer-widget | pointer | at least 44 × 44 px, 48 px high | in reading order | “Settings, Home and lock screen” | fixed words | pointer over: colours: text --cream; ground --navy-hover; edge 0 solid transparent; shadow --shadow-widget. pressed: colours: text --cream; ground --night; edge 0 solid transparent; shadow --shadow-widget. keyboard focus: outline: --space-3 solid --yellow. off: cursor: default |
| Column head | width --size-294; height --size-63 | 0 --space-18 | – | --radius-18 | text --cream; ground --navy; edge 0 solid transparent; shadow --shadow-widget | --text-14, --weight-400, --leading-body | --layer-widget | pointer | at least 44 × 44 px, grows with its text | in reading order | “To do, 2” | columns[].name, columns[].total | pointer over: colours: text --cream; ground --navy-hover; edge 0 solid transparent; shadow --shadow-widget. pressed: colours: text --cream; ground --night; edge 0 solid transparent; shadow --shadow-widget. keyboard focus: outline: --space-3 solid --yellow. off: cursor: default |
| Card, half | width --size-294; height --size-63 | 0 --space-12 0 --space-16 | --space-12 | --radius-18 | text --night; ground --card-todo; edge 0 solid transparent; shadow --shadow-widget | --text-14, --weight-400, --leading-body | --layer-widget | pointer | at least 44 × 44 px, grows with its text | in reading order | “KAN-152, Fix ghost card after a cancelled drag. Ha My” | ticket.key, ticket.why | pointer over: colours: text --night; ground --card-todo; edge 0 solid transparent; shadow --shadow-panel. pressed: colours: text --night; ground --card-todo; edge 0 solid transparent; shadow none. keyboard focus: outline: --space-3 solid --yellow. off: cursor: default |
| Title on a card | – | 0 | – | – | text --night | --text-15, --weight-700, --leading-tight | – | pointer | not clickable | not reached | its words | ticket.title | none |
| Who works on it | width --size-32; height --size-32 | 0 | – | --radius-round | text --white; ground --blue | --text-12, --weight-800, --leading-body | – | pointer | not clickable | not reached | nothing | fixed words | none |
| Card, whole | width --size-294; height --size-140 | --space-14 --space-18 --space-15 | 0 | --radius-18 | text --night; ground --orange; edge 0 solid transparent; shadow --shadow-widget | --text-14, --weight-400, --leading-body | --layer-widget | pointer | at least 44 × 44 px, grows with its text | in reading order | “KAN-140, Filter bar keeps its state. Frontend team, Waits fo” | ticket.key, ticket.why | pointer over: colours: text --night; ground --orange; edge 0 solid transparent; shadow --shadow-panel. pressed: colours: text --night; ground --orange; edge 0 solid transparent; shadow none. keyboard focus: outline: --space-3 solid --yellow. off: cursor: default |
| Title on a whole card | – | 0 | – | – | text --night | --text-17, --weight-700, --leading-tight | – | pointer | not clickable | not reached | its words | ticket.title | none |
| Line on a whole card | – | 0 | – | – | text --night | --text-13, --weight-600, --leading-body | – | pointer | not clickable | not reached | its words | ticket.note | none |
| Steps on a whole card | height --size-22 | 0 | --space-6 | – | text --night | --text-14, --weight-400, --leading-body | – | pointer | not clickable | not reached | nothing | ticket.tasks_done, ticket.tasks_total | none |
| Progress of a half card | height --size-4 | 0 | – | – | text --night; ground --blue | --text-14, --weight-400, --leading-body | – | pointer | not clickable | not reached | nothing | ticket.tasks_done, ticket.tasks_total | none |
| Second line of a card | – | 0 | – | – | text --night | --text-13, --weight-500, --leading-body | – | pointer | not clickable | not reached | its words | ticket.key, ticket.note | none |
| Widget, 2x2 | width --size-294; height --size-294 | 0 | – | --radius-24 | text --night; ground --orange; shadow --shadow-widget | --text-14, --weight-400, --leading-body | --layer-widget | default | not clickable | not reached | “Your turn” | fixed words | none |
| Whole widget, to open it | – | 0 | – | --radius-24 | text --night; ground transparent; edge 0 solid transparent | --text-14, --weight-400, --leading-body | --layer-raised | pointer | at least 44 × 44 px, grows with its text | in reading order | “Open Your turn” | fixed words | pointer over: colours: text --night; ground transparent; edge 0 solid transparent; shadow --shadow-hit. pressed: colours: text --night; ground transparent; edge 0 solid transparent; shadow --shadow-hit-pressed. keyboard focus: outline: --space-3 solid --yellow. off: cursor: default |
| Heading of a widget | – | 0 | --space-8 | – | text --night | --text-14, --weight-700, --leading-tight | – | default | not clickable | not reached | its words | fixed words | none |
| Main sentence of a widget, 25 px | – | 0 | – | – | text --night | --text-25, --weight-700, --leading-big | – | default | not clickable | not reached | its words | questions[].text | none |
| Small line of a widget | – | 0 | – | – | text --night | --text-13, --weight-500, --leading-body | – | default | not clickable | not reached | its words | questions[].default_at, questions[].options, pulls[].number, pulls[].state, ready_to_close[].criteria_done, ready_to_close[].tests_pass, usage[].five_hour.resets_at, usage[].seven_day.used, overdue[].due | none |
| Answer button | min-height --size-touch | 0 --space-12 | – | --radius-14 | text --cream; ground --night; edge 0 solid transparent | --text-15, --weight-700, --leading-body | --layer-widget | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | questions[].options | pointer over: colours: text --cream; ground --navy-hover; edge 0 solid transparent. pressed: colours: text --cream; ground --navy; edge 0 solid transparent. keyboard focus: outline: --space-3 solid --yellow. off: cursor: default |
| Answer button, second | min-height --size-touch | 0 --space-12 | – | --radius-14 | text --night; ground --butter-soft; edge 0 solid transparent | --text-15, --weight-700, --leading-body | --layer-widget | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | questions[].options | pointer over: colours: text --night; ground --butter; edge 0 solid transparent. pressed: colours: text --night; ground --sand; edge 0 solid transparent. keyboard focus: outline: --space-3 solid --yellow. off: cursor: default |
| Widget, 2x1 | width --size-294; height --size-140 | 0 | – | --radius-24 | text --cream; ground --navy; shadow --shadow-widget | --text-14, --weight-400, --leading-body | --layer-widget | default | not clickable | not reached | “Checks” | fixed words | none |
| Main sentence of a widget, 20 px | max-width --size-180 | 0 | – | – | text --night | --text-20, --weight-700, --leading-big | – | default | not clickable | not reached | its words | ready_to_close[].title | none |
| Row in a widget | – | 0 | --space-8 | – | text --night | --text-14, --weight-400, --leading-body | – | default | not clickable | not reached | its words | waiting_on[] | none |
| Big number | – | 0 | – | – | text --cream | --text-56, --weight-800, --leading-num | – | default | not clickable | not reached | its words | usage[].five_hour.used, reviews.length, overdue.length | none |
| Widget, 1x1 | width --size-140; height --size-140 | 0 | – | --radius-24 | text --night; ground --yellow; shadow --shadow-widget | --text-14, --weight-400, --leading-body | --layer-widget | default | not clickable | not reached | “Review” | fixed words | none |
| Main sentence of a widget, 17 px | – | 0 | – | – | text --night | --text-17, --weight-700, --leading-big | – | default | not clickable | not reached | its words | fixed words | none |
| Folded apps | height 100% | 0 | --space-6 | – | text --cream | --text-14, --weight-400, --leading-body | – | default | not clickable | not reached | nothing | apps[] | none |
| Main sentence of a widget, 27 px | – | 0 | – | – | text --cream | --text-27, --weight-700, --leading-big | – | default | not clickable | not reached | its words | fixed words | none |
| Panel | – | --space-22 | – | --radius-26 | text --night; ground --paper; shadow --shadow-panel | --text-14, --weight-400, --leading-body | --layer-panel | default | not clickable | not reached | “Settings, Home & lock screen” (dialog) | fixed words | none |
| Title of a panel | – | 0 | – | – | text --night | --text-27, --weight-800, --leading-tight | – | default | not clickable | not reached | its words | fixed words | none |
| Button, main | min-height --size-46 | 0 --space-18 | --space-8 | --radius-14 | text --cream; ground --navy; edge 0 solid transparent | --text-15, --weight-700, --leading-body | – | pointer | at least 44 × 44 px, 46 px high | in reading order | its words | fixed words | pointer over: colours: text --cream; ground --navy-hover; edge 0 solid transparent. pressed: colours: text --cream; ground --night; edge 0 solid transparent. keyboard focus: outline: --space-3 solid --yellow. off: colours: text --quiet; ground --sand-soft; edge 0 solid transparent, cursor: default |
| Heading in a panel | – | 0 | – | – | text --night | --text-20, --weight-800, --leading-body | – | default | not clickable | not reached | its words | fixed words | none |
| Row of Settings | – | --space-9 0 | --space-20 | – | text --night | --text-14, --weight-400, --leading-body | – | default | not clickable | not reached | its words | fixed words | none |
| Name of a setting | – | 0 | – | – | text --night | --text-16, --weight-700, --leading-body | – | default | not clickable | not reached | its words | fixed words | none |
| Help of a setting | – | 0 | – | – | text --quiet | --text-14, --weight-400, --leading-note | – | default | not clickable | not reached | its words | fixed words | none |
| Switch | width --size-50; height --size-touch | 0 | – | – | text --night; ground transparent; edge 0 solid transparent | --text-14, --weight-400, --leading-body | – | pointer | at least 44 × 44 px, 44 px high | in reading order | “Gather desktop icons in Apps” (switch) | fixed words | pointer over: radius: --radius-15, colours: text --night; ground --sand; edge 0 solid transparent. keyboard focus: outline: --space-3 solid --yellow. off: cursor: default |
| Choice | min-height --size-touch | 0 --space-15 | --space-9 | --radius-12 | text --night; ground --sand; edge 0 solid transparent | --text-15, --weight-700, --leading-body | – | pointer | at least 44 × 44 px, 44 px high | in reading order | “Lock screen: Board” | fixed words | pointer over: colours: text --night; ground --sand-soft; edge 0 solid transparent; edge colour --line-field. pressed: colours: text --night; ground --line-paper; edge 0 solid transparent. keyboard focus: outline: --space-3 solid --yellow. off: colours: text --quiet; ground --sand-soft; edge 0 solid transparent, cursor: default |
| Dock of the system, a mock | width --size-420; height --size-52 | 0 | – | --radius-14 | text --label; ground --navy | --text-13, --weight-400, --leading-body | --layer-widget | default | not clickable | not reached | its words | fixed words | none |
| Question panel | – | --space-22 | – | --radius-26 | text --night; ground --paper; shadow --shadow-panel | --text-14, --weight-400, --leading-body | --layer-panel | default | not clickable | not reached | “Gather desktop icons?” (dialog) | fixed words | none |
| Sentence in a question | – | 0 | – | – | text --night | --text-16, --weight-400, --leading-help | – | default | not clickable | not reached | its words | fixed words | none |
| Buttons of a question | – | 0 | --space-8 | – | text --night | --text-14, --weight-400, --leading-body | – | default | not clickable | not reached | its words | fixed words | none |
| Button, quiet | min-height --size-46 | 0 --space-18 | --space-8 | --radius-14 | text --night; ground --sand; edge 0 solid transparent | --text-15, --weight-700, --leading-body | – | pointer | at least 44 × 44 px, 46 px high | in reading order | its words | fixed words | pointer over: colours: text --night; ground --sand-soft; edge 0 solid transparent; edge colour --line-field. pressed: colours: text --night; ground --line-paper; edge 0 solid transparent. keyboard focus: outline: --space-3 solid --yellow. off: colours: text --quiet; ground --sand-soft; edge 0 solid transparent, cursor: default |
| Line in a panel | – | --space-10 --space-14 | --space-10 | --radius-14 | text --night; ground --sand-soft | --text-14, --weight-600, --leading-body | – | default | not clickable | not reached | its words (status) | fixed words | none |
| Line, failed | – | --space-10 --space-14 | --space-10 | --radius-14 | text --red-ink; ground --sand-soft | --text-14, --weight-600, --leading-body | – | default | not clickable | not reached | its words (alert) | fixed words | none |
