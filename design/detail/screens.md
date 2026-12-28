# Settings: every screen its own Home

Built by #532 (B20). No board shows this part: **it waits for the owner’s yes** before #532 starts.

How to read this page: open `screens.html` in a browser, no server or network needed; `screens.html?state=<id>` shows one state. `README.md` says how the pages of Home fit together and what wins when two texts differ.

## Decided here

| What | Decided | The other choice, and why not |
|---|---|---|
| Where | Settings, part “Screens”, in place of the row “Other displays”; with one screen it is not there | A window of its own: one more thing to find |
| The desk | The screens drawn as they stand, with name and size; click one to set it up | A list of names: two equal screens cannot be told apart |
| A screen nobody set up | The painting and one line “Set up this screen”, once | Copy the main screen: a projector would show tickets |
| A screen without a name | It asks once “Is this Screen 2?” | Guess by size: a projector of the same size gets the board |
| Lock screen of a screen | “Board” (the default of `LkNames`) for the screens that were there, “Picture” for a new one (#532) | “Numbers only” for all, as `HaSet` shows |

## Before and after

New: today one setting holds for all other displays.

<!-- made by check.mjs --write: do not edit below -->

## Part: screens.list

### States

| State | Enters by | Leaves by | Data | Keyboard |
|---|---|---|---|---|
| `loading` | Settings is opened while the screens are not read yet | the screens are read → two; only one screen is there → one; the screens cannot be read → failed | preference home.screens; Electron getAllDisplays() | Tab goes through the screens, then the buttons and choices from the top; Esc closes Settings |
| `failed` | the system does not answer | click Try again → loading | preference home.screens; Electron getAllDisplays() | Try again has the focus; Enter reads again |
| `one` | one screen is connected | a second screen is plugged in → two | preference home.screens; Electron getAllDisplays() | Tab goes through the screens, then the buttons and choices from the top; Esc closes Settings |
| `two` | Settings is opened with two screens, or a second screen is plugged in | click Show numbers → numbers; click Copy from… → copy_menu; click Same as and choose Built-in → same_as; click Show and choose Nothing → show_nothing; click the screen Built-in → chosen_main; the pointer is over a screen → hover; Tab reaches a screen → focus; a third screen is plugged in → three; the screens are mirrored → mirrored; a screen with a long name is plugged in → long; the project of the chosen screen is deleted → deleted; a second screen of the same name and size is plugged in → equal; a screen without a name is plugged in → unnamed; the cable of the second screen is pulled → one | preference home.screens; Electron getAllDisplays() | Tab goes through the screens, then the buttons and choices from the top; Esc closes Settings |
| `chosen_main` | the screen Built-in is clicked | click the screen DELL U3423WE → two | preference home.screens; Electron getAllDisplays() | the chosen screen has the focus; Tab goes on to Show numbers |
| `chosen_new` | “Set up this screen” is clicked on a new screen | click the screen Built-in → two | preference home.screens; Electron getAllDisplays() | Tab goes through the screens, then the buttons and choices from the top; Esc closes Settings |
| `hover` | the pointer comes over a screen | the pointer leaves the screen → two | preference home.screens; Electron getAllDisplays() | Tab goes through the screens, then the buttons and choices from the top; Esc closes Settings |
| `focus` | Tab reaches a screen | Tab moves on → two | preference home.screens; Electron getAllDisplays() | the first screen has the focus; Enter chooses it |
| `numbers` | “Show numbers” is clicked: each screen shows a big number for 3 s | the 3 s are over → two | preference home.screens; Electron getAllDisplays() | Tab goes through the screens, then the buttons and choices from the top; Esc closes Settings |
| `copy_menu` | “Copy from…” is clicked | click Built-in → copied; press Esc → two | preference home.screens; Electron getAllDisplays() | the first screen of the menu has the focus; arrows move in it, Enter copies, Esc closes |
| `copied` | a screen is chosen in Copy from | click the screen Built-in → two | preference home.screens; Electron getAllDisplays() | Tab goes through the screens, then the buttons and choices from the top; Esc closes Settings |
| `same_as` | Same as is set to another screen | click Same as and choose Its own → two | preference home.screens; Electron getAllDisplays() | Tab goes through the screens, then the buttons and choices from the top; Esc closes Settings |
| `show_nothing` | Show is set to Nothing | click Show and choose Home → two | preference home.screens; Electron getAllDisplays() | Tab goes through the screens, then the buttons and choices from the top; Esc closes Settings |
| `three` | three screens are connected, or an unnamed one is known again | the cable of the upright screen is pulled → unplugged; three more screens are plugged in → six | preference home.screens; Electron getAllDisplays() | Tab goes through the screens, then the buttons and choices from the top; Esc closes Settings |
| `six` | six screens are connected; the page of Settings scrolls | screens are unplugged and three stay → three | preference home.screens; Electron getAllDisplays() | Tab goes through the screens, then the buttons and choices from the top; Esc closes Settings |
| `long` | a screen and a project with long names, in Vietnamese | the long-named screen is unplugged → two | preference home.screens; Electron getAllDisplays() | Tab goes through the screens, then the buttons and choices from the top; Esc closes Settings |
| `equal` | two screens of the same name and size are connected | click Swap → swapped | preference home.screens; Electron getAllDisplays() | Tab goes through the screens, then the buttons and choices from the top; Esc closes Settings |
| `swapped` | Swap is clicked: the two setups change places | click Swap → equal | preference home.screens; Electron getAllDisplays() | Tab goes through the screens, then the buttons and choices from the top; Esc closes Settings |
| `unnamed` | a screen without a name is connected beside another | click Yes → three; click No → unnamed_no | preference home.screens; Electron getAllDisplays() | Yes has the focus; Enter brings the setup back |
| `unnamed_no` | No is clicked for “Is this Screen 2?” | the screen is unplugged → two | preference home.screens; Electron getAllDisplays() | Tab goes through the screens, then the buttons and choices from the top; Esc closes Settings |
| `mirrored` | the system mirrors the screens | mirroring is turned off → two | preference home.screens; Electron getAllDisplays() | Tab goes through the screens, then the buttons and choices from the top; Esc closes Settings |
| `unplugged` | a screen that has a setup is unplugged; Settings keeps it, greyed | the cable is put back → three | preference home.screens; Electron getAllDisplays() | Tab goes through the screens, then the buttons and choices from the top; Esc closes Settings |
| `deleted` | the project a screen names was deleted | click Project and choose one → two | preference home.screens; Electron getAllDisplays() | Tab goes through the screens, then the buttons and choices from the top; Esc closes Settings |

### The seventeen kinds

| Kind | State, or why there is none |
|---|---|
| empty | `screens.list.one` |
| loading | `screens.list.loading` |
| normal | `screens.list.two`, `screens.list.three`, `screens.list.chosen_main`, `screens.list.chosen_new` |
| long text | `screens.list.long` |
| Vietnamese text | `screens.list.long` |
| many | `screens.list.three` |
| too many | `screens.list.six` |
| pointer over | `screens.list.hover` |
| pressed | none: a screen on the map changes at once to chosen, there is no held look of its own |
| keyboard focus | `screens.list.focus`, `screens.list.copy_menu` |
| disabled with its reason | `screens.list.same_as`, `screens.list.show_nothing` |
| at work | `screens.list.numbers` |
| done | `screens.list.copied`, `screens.list.swapped` |
| failed | `screens.list.failed` |
| not connected | `screens.list.unplugged` |
| changed by somebody else meanwhile | `screens.list.deleted`, `screens.list.mirrored`, `screens.list.unnamed` |
| no right to change | none: the owner of the computer can always change the screens |

### Values

| Element | Size | Padding | Gap | Radius | Colours | Type size, weight, line height | Layer | Cursor | Click area on touch | Tab | Screen reader says | Data field | Changes |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Home | – | 0 | – | – | text --night; ground --night | --text-14, --weight-400, --leading-body | – | default | not clickable | not reached | its words | fixed words | none |
| Project and period | height --size-48 | 0 --space-20 | --space-12 | --radius-24 | text --cream; ground --navy; edge 0 solid transparent; shadow --shadow-widget | --text-16, --weight-700, --leading-body | --layer-widget | pointer | at least 44 × 44 px, 48 px high | in reading order | its words | project.name, days | pointer over: colours: text --cream; ground --navy-hover; edge 0 solid transparent; shadow --shadow-widget. pressed: colours: text --cream; ground --night; edge 0 solid transparent; shadow --shadow-widget. keyboard focus: outline: --space-3 solid --yellow. off: cursor: default |
| Header button | height --size-48 | 0 --space-20 | --space-12 | --radius-24 | text --cream; ground --navy; edge 0 solid transparent; shadow --shadow-widget | --text-16, --weight-700, --leading-body | --layer-widget | pointer | at least 44 × 44 px, 48 px high | in reading order | its words | fixed words | pointer over: colours: text --cream; ground --navy-hover; edge 0 solid transparent; shadow --shadow-widget. pressed: colours: text --cream; ground --night; edge 0 solid transparent; shadow --shadow-widget. keyboard focus: outline: --space-3 solid --yellow. off: cursor: default |
| Settings button | width --size-48; height --size-48 | 0 | --space-12 | --radius-24 | text --cream; ground --navy; edge 0 solid transparent; shadow --shadow-widget | --text-16, --weight-700, --leading-body | --layer-widget | pointer | at least 44 × 44 px, 48 px high | in reading order | “Settings, Home and lock screen” | fixed words | pointer over: colours: text --cream; ground --navy-hover; edge 0 solid transparent; shadow --shadow-widget. pressed: colours: text --cream; ground --night; edge 0 solid transparent; shadow --shadow-widget. keyboard focus: outline: --space-3 solid --yellow. off: cursor: default |
| Column head | width --size-294; height --size-63 | 0 --space-18 | – | --radius-18 | text --cream; ground --navy; edge 0 solid transparent; shadow --shadow-widget | --text-14, --weight-400, --leading-body | --layer-widget | pointer | at least 44 × 44 px, grows with its text | in reading order | “To do, 2” | columns[].name, columns[].total | pointer over: colours: text --cream; ground --navy-hover; edge 0 solid transparent; shadow --shadow-widget. pressed: colours: text --cream; ground --night; edge 0 solid transparent; shadow --shadow-widget. keyboard focus: outline: --space-3 solid --yellow. off: cursor: default |
| Card, half | width --size-294; height --size-63 | 0 --space-12 0 --space-16 | --space-10 | --radius-18 | text --night; ground --card-todo; edge 0 solid transparent; shadow --shadow-widget | --text-14, --weight-400, --leading-body | --layer-widget | pointer | at least 44 × 44 px, grows with its text | in reading order | “KAN-160, Shortcut to jump between columns. KAN-160 · high” | ticket.key, ticket.why | pointer over: colours: text --night; ground --card-todo; edge 0 solid transparent; shadow --shadow-panel. pressed: colours: text --night; ground --card-todo; edge 0 solid transparent; shadow none. keyboard focus: outline: --space-3 solid --yellow. off: cursor: default |
| Title on a card | – | 0 | – | – | text --night | --text-15, --weight-700, --leading-tight | – | pointer | not clickable | not reached | its words | ticket.title | none |
| Second line of a card | – | 0 | – | – | text --night | --text-13, --weight-500, --leading-body | – | pointer | not clickable | not reached | its words | ticket.key, ticket.note | none |
| Who works on it | width --size-32; height --size-32 | 0 | – | --radius-round | text --night; ground --paper | --text-12, --weight-800, --leading-body | – | pointer | not clickable | not reached | nothing | fixed words | none |
| Card, whole | width --size-294; height --size-140 | --space-13 --space-16 0 | --space-4 | --radius-18 | text --night; ground --orange; edge 0 solid transparent; shadow --shadow-widget | --text-14, --weight-400, --leading-body | --layer-widget | pointer | at least 44 × 44 px, grows with its text | in reading order | “KAN-140, Filter bar keeps its state. Frontend team, Waits fo” | ticket.key, ticket.why | pointer over: colours: text --night; ground --orange; edge 0 solid transparent; shadow --shadow-panel. pressed: colours: text --night; ground --orange; edge 0 solid transparent; shadow none. keyboard focus: outline: --space-3 solid --yellow. off: cursor: default |
| Line on a whole card | – | 0 | – | – | text --night | --text-13, --weight-600, --leading-body | – | pointer | not clickable | not reached | its words | ticket.note | none |
| Widget, 2x2 | width --size-294; height --size-294 | --space-15 --space-18 --space-14 | – | --radius-24 | text --night; ground --orange; shadow --shadow-widget | --text-14, --weight-400, --leading-body | --layer-widget | default | not clickable | not reached | “Your turn” | fixed words | none |
| Whole widget, to open it | – | 0 | – | --radius-24 | text --night; ground transparent; edge 0 solid transparent | --text-14, --weight-400, --leading-body | – | pointer | at least 44 × 44 px, grows with its text | in reading order | “Open Your turn” | fixed words | pointer over: colours: text --night; ground transparent; edge 0 solid transparent; shadow inset 0 0 0 --space-3 currentColor. pressed: colours: text --night; ground transparent; edge 0 solid transparent; shadow inset 0 0 0 --space-5 currentColor. keyboard focus: outline: --space-3 solid --yellow. off: cursor: default |
| Heading of a widget | – | 0 | --space-8 | – | text --night | --text-14, --weight-700, --leading-tight | – | default | not clickable | not reached | its words | fixed words | none |
| Main sentence of a widget | – | 0 | – | – | text --night | --text-26, --weight-700, --leading-big | – | default | not clickable | not reached | its words | questions[].text, ready_to_close.title | none |
| Small line of a widget | – | 0 | – | – | text --night | --text-13, --weight-500, --leading-body | – | default | not clickable | not reached | its words | questions[].title, ready_to_close.checks, usage[].opens, usage[].week, overdue[].due, project.name | none |
| Answer button | min-height --size-touch | 0 --space-12 | – | --radius-14 | text --cream; ground --navy; edge 0 solid transparent | --text-15, --weight-700, --leading-body | – | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | fixed words | pointer over: colours: text --cream; ground --navy-hover; edge 0 solid transparent. pressed: colours: text --cream; ground --night; edge 0 solid transparent. keyboard focus: outline: --space-3 solid --yellow. off: cursor: default |
| Answer button, second | min-height --size-touch | 0 --space-12 | – | --radius-14 | text --night; ground --butter-soft; edge --edge solid --night | --text-15, --weight-700, --leading-body | – | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | fixed words | pointer over: colours: text --night; ground --butter; edge --edge solid --night. pressed: colours: text --night; ground --sand; edge --edge solid --night. keyboard focus: outline: --space-3 solid --yellow. off: cursor: default |
| Widget, 2x1 | width --size-294; height --size-140 | --space-15 --space-18 --space-14 | – | --radius-24 | text --night; ground --green; shadow --shadow-widget | --text-14, --weight-400, --leading-body | --layer-widget | default | not clickable | not reached | “Ready to close” | fixed words | none |
| Link in a widget | min-height --size-touch | 0 | – | – | text --night; ground transparent; edge 0 solid transparent | --text-14, --weight-700, --leading-body | --layer-raised | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | fixed words | keyboard focus: outline: --space-3 solid --yellow. off: cursor: default |
| Row in a widget | – | 0 | --space-8 | – | text --cream | --text-13, --weight-600, --leading-body | – | default | not clickable | not reached | its words | checks[], waiting_on[] | none |
| Big number | – | 0 | – | – | text --night | --text-44, --weight-800, --leading-num | – | default | not clickable | not reached | its words | usage[].used, reviews.length, overdue.length | none |
| Bar | height --size-10 | 0 | – | --radius-6 | text --night; ground --paper; edge --edge solid --line-field | --text-14, --weight-400, --leading-body | – | default | not clickable | not reached | nothing | usage[].used | none |
| Days of a week | – | 0 | --space-6 | – | text --night | --text-14, --weight-400, --leading-body | – | default | not clickable | not reached | its words | fixed words | none |
| Day | – | 0 | --space-4 | – | text --night | --text-12, --weight-600, --leading-body | – | default | not clickable | not reached | its words | tokens_by_day[] | none |
| Widget, 1x1 | width --size-140; height --size-140 | --space-15 --space-18 --space-14 | – | --radius-24 | text --night; ground --yellow; shadow --shadow-widget | --text-14, --weight-400, --leading-body | --layer-widget | default | not clickable | not reached | “Review” | fixed words | none |
| Folded apps | height 100% | 0 | --space-4 | – | text --cream | --text-14, --weight-400, --leading-body | – | default | not clickable | not reached | nothing | apps[] | none |
| Folded app | width --size-30; height --size-30 | 0 | – | --radius-8 | text --cream; ground --navy | --text-12, --weight-700, --leading-body | – | default | not clickable | not reached | its words | fixed words | none |
| Panel | – | --space-22 | – | --radius-26 | text --night; ground --paper; shadow --shadow-panel | --text-14, --weight-400, --leading-body | --layer-panel | default | not clickable | not reached | “Settings, Home & lock screen” (dialog) | fixed words | none |
| Title of a panel | – | 0 | – | – | text --night | --text-27, --weight-800, --leading-tight | – | default | not clickable | not reached | its words | fixed words | none |
| Button, main | min-height --size-46 | 0 --space-18 | --space-8 | --radius-14 | text --cream; ground --navy; edge 0 solid transparent | --text-15, --weight-700, --leading-body | – | pointer | at least 44 × 44 px, 46 px high | in reading order | its words | fixed words | pointer over: colours: text --cream; ground --navy-hover; edge 0 solid transparent. pressed: colours: text --cream; ground --night; edge 0 solid transparent. keyboard focus: outline: --space-3 solid --yellow. off: colours: text --quiet; ground --sand-soft; edge 0 solid transparent, cursor: default |
| Heading in a panel | – | 0 | – | – | text --night | --text-20, --weight-800, --leading-body | – | default | not clickable | not reached | its words | fixed words | none |
| Line in a panel | – | --space-10 --space-14 | --space-10 | --radius-14 | text --night; ground --sand-soft | --text-14, --weight-600, --leading-body | – | default | not clickable | not reached | its words (status) | fixed words | none |
| Loading bars | – | 0 | --space-10 | – | text --night | --text-14, --weight-400, --leading-body | – | default | not clickable | not reached | its words | fixed words | none |
| Dock of the system, a mock | width --size-420; height --size-52 | 0 | – | --radius-14 | text --label; ground --navy | --text-13, --weight-400, --leading-body | --layer-widget | default | not clickable | not reached | its words | fixed words | none |
| Line, failed | – | --space-10 --space-14 | --space-10 | --radius-14 | text --red-ink; ground --sand-soft | --text-14, --weight-600, --leading-body | – | default | not clickable | not reached | its words (alert) | fixed words | none |
| Button, quiet | min-height --size-46 | 0 --space-18 | --space-8 | --radius-14 | text --night; ground --sand; edge 0 solid transparent | --text-15, --weight-700, --leading-body | – | pointer | at least 44 × 44 px, 46 px high | in reading order | its words | fixed words | pointer over: colours: text --night; ground --sand-soft; edge 0 solid transparent; edge colour --line-field. pressed: colours: text --night; ground --line-paper; edge 0 solid transparent. keyboard focus: outline: --space-3 solid --yellow. off: colours: text --quiet; ground --sand-soft; edge 0 solid transparent, cursor: default |
| Row of Settings | – | --space-9 0 | --space-20 | – | text --night | --text-14, --weight-400, --leading-body | – | default | not clickable | not reached | its words | fixed words | none |
| Name of a setting | – | 0 | – | – | text --night | --text-16, --weight-700, --leading-body | – | default | not clickable | not reached | its words | fixed words | none |
| Help of a setting | – | 0 | – | – | text --quiet | --text-14, --weight-400, --leading-note | – | default | not clickable | not reached | its words | fixed words | none |
| Choice | min-height --size-touch | 0 --space-15 | --space-9 | --radius-12 | text --night; ground --sand; edge 0 solid transparent | --text-15, --weight-700, --leading-body | – | pointer | at least 44 × 44 px, 44 px high | in reading order | “Background: The Starry Night” | fixed words | pointer over: colours: text --night; ground --sand-soft; edge 0 solid transparent; edge colour --line-field. pressed: colours: text --night; ground --line-paper; edge 0 solid transparent. keyboard focus: outline: --space-3 solid --yellow. off: colours: text --quiet; ground --sand-soft; edge 0 solid transparent, cursor: default |
| Desk map | – | --space-15 | --space-10 | --radius-18 | text --night; ground --sand-soft | --text-14, --weight-400, --leading-body | – | default | not clickable | not reached | its words | fixed words | none |
| Screen on the desk | width --size-136; height --size-86 | --space-4 | --space-2 | --radius-10 | text --night; ground --paper; edge --space-2 solid --line-field | --text-14, --weight-400, --leading-body | – | pointer | at least 44 × 44 px, grows with its text | in reading order | “Built-in, 1512 × 982” | screens[].name, screens[].match | pointer over: colours: text --night; ground --paper; edge --space-2 solid --line-field; edge colour --night. keyboard focus: outline: --space-3 solid --yellow. off: cursor: default |
| Name of a screen | max-width 100% | 0 | – | – | text --night | --text-13, --weight-700, --leading-tight | – | pointer | not clickable | not reached | its words | fixed words | none |
| Size of a screen | – | 0 | – | – | text --night | --text-12, --weight-500, --leading-body | – | pointer | not clickable | not reached | its words | fixed words | none |
| Buttons under the desk map | – | 0 | --space-8 | – | text --night | --text-14, --weight-400, --leading-body | – | default | not clickable | not reached | its words | fixed words | none |
| Number on a screen | – | 0 | – | – | text --night | --text-44, --weight-800, --leading-tight | – | pointer | not clickable | not reached | its words | fixed words | none |
| Seconds left | – | 0 | – | – | text --night | --text-14, --weight-600, --leading-body | – | default | not clickable | not reached | its words | fixed words | none |
| Menu of screens | – | 0 | --space-8 | – | text --night | --text-14, --weight-400, --leading-body | – | default | not clickable | not reached | “Copy from” (menu) | fixed words | none |
| Screen, not connected | width --size-94; height --size-154 | --space-4 | --space-2 | --radius-10 | text --quiet; ground --sand; edge --space-2 solid --line-field; edge colour --navy | --text-14, --weight-400, --leading-body | – | pointer | at least 44 × 44 px, grows with its text | in reading order | “DELL P2419H, Not connected” | screens[].name, screens[].match | keyboard focus: outline: --space-3 solid --yellow. off: cursor: default |

## Part: screens.first

### States

| State | Enters by | Leaves by | Data | Keyboard |
|---|---|---|---|---|
| `new` | a screen that has no setup is connected: the painting and one small line | click Set up this screen → chosen_new; the pointer is over the button → pointer; Tab reaches the button → focus; Home starts again on this screen → gone | preference home.screens (no entry for this screen) | Tab reaches the line; Enter opens Settings with this screen chosen |
| `pointer` | the pointer comes over the button | the button is pressed → pressed; the pointer leaves the button → new | preference home.screens (no entry for this screen) | Tab reaches the line; Enter opens Settings with this screen chosen |
| `pressed` | the button is held down | the pointer releases the button → chosen_new | preference home.screens (no entry for this screen) | Tab reaches the line; Enter opens Settings with this screen chosen |
| `focus` | Tab reaches the button | press Enter → chosen_new; Tab moves on → new | preference home.screens (no entry for this screen) | the button has the focus; Enter opens Settings |
| `gone` | Home starts again on a screen that was not set up: the line was shown once and is not shown again | the owner opens Settings and picks this screen → chosen_new | preference home.screens (no entry for this screen) | nothing to reach: the screen shows the painting only |
| `ask` | a screen without a name is connected beside another: it shows the painting and asks | click Yes → restored; click No → new | preference home.screens (no entry for this screen) | Yes has the focus; Enter brings its Home back |
| `restored` | Yes: the setup of Screen 2 comes back | the screen is unplugged and plugged in again → ask | preference home.screens (no entry for this screen) | Tab goes over the header, the board and the widgets |

### The seventeen kinds

| Kind | State, or why there is none |
|---|---|
| empty | `screens.first.gone` |
| loading | none: the line holds fixed words only and asks for no data |
| normal | `screens.first.new`, `screens.first.restored` |
| long text | none: the line holds fixed words only and asks for no data |
| Vietnamese text | none: the line holds fixed words only and asks for no data |
| many | none: the line holds fixed words only and asks for no data |
| too many | none: the line holds fixed words only and asks for no data |
| pointer over | `screens.first.pointer` |
| pressed | `screens.first.pressed` |
| keyboard focus | `screens.first.focus` |
| disabled with its reason | none: the line holds fixed words only and asks for no data |
| at work | none: the line holds fixed words only and asks for no data |
| done | none: the line holds fixed words only and asks for no data |
| failed | none: the line holds fixed words only and asks for no data |
| not connected | none: the line holds fixed words only and asks for no data |
| changed by somebody else meanwhile | `screens.first.ask` |
| no right to change | none: the line holds fixed words only and asks for no data |

### Values

| Element | Size | Padding | Gap | Radius | Colours | Type size, weight, line height | Layer | Cursor | Click area on touch | Tab | Screen reader says | Data field | Changes |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Home | – | 0 | – | – | text --night; ground --night | --text-14, --weight-400, --leading-body | – | default | not clickable | not reached | its words | fixed words | none |
| Line on a new screen | min-height --size-52 | --space-4 --space-8 --space-4 --space-18 | --space-10 | --radius-26 | text --cream; ground --navy; shadow --shadow-widget | --text-15, --weight-600, --leading-body | --layer-widget | default | not clickable | not reached | its words (status) | fixed words | none |
| Words of the line | – | 0 | – | – | text --cream | --text-15, --weight-600, --leading-body | – | default | not clickable | not reached | its words | fixed words | none |
| Button in the line | min-height --size-touch | 0 --space-15 | – | --radius-22 | text --night; ground --cream; edge 0 solid transparent | --text-15, --weight-700, --leading-body | – | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | fixed words | pointer over: colours: text --night; ground --butter; edge 0 solid transparent. pressed: colours: text --night; ground --sand; edge 0 solid transparent. keyboard focus: outline: --space-3 solid --yellow. off: cursor: default |
| Project and period | height --size-48 | 0 --space-20 | --space-12 | --radius-24 | text --cream; ground --navy; edge 0 solid transparent; shadow --shadow-widget | --text-16, --weight-700, --leading-body | --layer-widget | pointer | at least 44 × 44 px, 48 px high | in reading order | its words | project.name, days | pointer over: colours: text --cream; ground --navy-hover; edge 0 solid transparent; shadow --shadow-widget. pressed: colours: text --cream; ground --night; edge 0 solid transparent; shadow --shadow-widget. keyboard focus: outline: --space-3 solid --yellow. off: cursor: default |
| Header button | height --size-48 | 0 --space-20 | --space-12 | --radius-24 | text --cream; ground --navy; edge 0 solid transparent; shadow --shadow-widget | --text-16, --weight-700, --leading-body | --layer-widget | pointer | at least 44 × 44 px, 48 px high | in reading order | its words | fixed words | pointer over: colours: text --cream; ground --navy-hover; edge 0 solid transparent; shadow --shadow-widget. pressed: colours: text --cream; ground --night; edge 0 solid transparent; shadow --shadow-widget. keyboard focus: outline: --space-3 solid --yellow. off: cursor: default |
| Settings button | width --size-48; height --size-48 | 0 | --space-12 | --radius-24 | text --cream; ground --navy; edge 0 solid transparent; shadow --shadow-widget | --text-16, --weight-700, --leading-body | --layer-widget | pointer | at least 44 × 44 px, 48 px high | in reading order | “Settings, Home and lock screen” | fixed words | pointer over: colours: text --cream; ground --navy-hover; edge 0 solid transparent; shadow --shadow-widget. pressed: colours: text --cream; ground --night; edge 0 solid transparent; shadow --shadow-widget. keyboard focus: outline: --space-3 solid --yellow. off: cursor: default |
| Column head | width --size-294; height --size-63 | 0 --space-18 | – | --radius-18 | text --cream; ground --navy; edge 0 solid transparent; shadow --shadow-widget | --text-14, --weight-400, --leading-body | --layer-widget | pointer | at least 44 × 44 px, grows with its text | in reading order | “To do, 1” | columns[].name, columns[].total | pointer over: colours: text --cream; ground --navy-hover; edge 0 solid transparent; shadow --shadow-widget. pressed: colours: text --cream; ground --night; edge 0 solid transparent; shadow --shadow-widget. keyboard focus: outline: --space-3 solid --yellow. off: cursor: default |
| Card, half | width --size-294; height --size-63 | 0 --space-12 0 --space-16 | --space-10 | --radius-18 | text --night; ground --card-todo; edge 0 solid transparent; shadow --shadow-widget | --text-14, --weight-400, --leading-body | --layer-widget | pointer | at least 44 × 44 px, grows with its text | in reading order | “KAN-152, Fix ghost card after a cancelled drag. KAN-152 · ch” | ticket.key, ticket.why | pointer over: colours: text --night; ground --card-todo; edge 0 solid transparent; shadow --shadow-panel. pressed: colours: text --night; ground --card-todo; edge 0 solid transparent; shadow none. keyboard focus: outline: --space-3 solid --yellow. off: cursor: default |
| Title on a card | – | 0 | – | – | text --night | --text-15, --weight-700, --leading-tight | – | pointer | not clickable | not reached | its words | ticket.title | none |
| Second line of a card | – | 0 | – | – | text --night | --text-13, --weight-500, --leading-body | – | pointer | not clickable | not reached | its words | ticket.key, ticket.note | none |
| Who works on it | width --size-32; height --size-32 | 0 | – | --radius-round | text --night; ground --paper | --text-12, --weight-800, --leading-body | – | pointer | not clickable | not reached | nothing | fixed words | none |
| Widget, 2x1 | width --size-294; height --size-140 | --space-15 --space-18 --space-14 | – | --radius-24 | text --night; ground --paper; shadow --shadow-widget | --text-14, --weight-400, --leading-body | --layer-widget | default | not clickable | not reached | “Claude usage” | fixed words | none |
| Whole widget, to open it | – | 0 | – | --radius-24 | text --night; ground transparent; edge 0 solid transparent | --text-14, --weight-400, --leading-body | – | pointer | at least 44 × 44 px, grows with its text | in reading order | “Open Claude usage” | fixed words | pointer over: colours: text --night; ground transparent; edge 0 solid transparent; shadow inset 0 0 0 --space-3 currentColor. pressed: colours: text --night; ground transparent; edge 0 solid transparent; shadow inset 0 0 0 --space-5 currentColor. keyboard focus: outline: --space-3 solid --yellow. off: cursor: default |
| Heading of a widget | – | 0 | --space-8 | – | text --night | --text-14, --weight-700, --leading-tight | – | default | not clickable | not reached | its words | fixed words | none |
| Big number | – | 0 | – | – | text --night | --text-44, --weight-800, --leading-num | – | default | not clickable | not reached | its words | usage[].used | none |
| Small line of a widget | – | 0 | – | – | text --night | --text-13, --weight-500, --leading-body | – | default | not clickable | not reached | its words | usage[].opens, usage[].week | none |
| Bar | height --size-10 | 0 | – | --radius-6 | text --night; ground --paper; edge --edge solid --line-field | --text-14, --weight-400, --leading-body | – | default | not clickable | not reached | nothing | usage[].used | none |
| Widget, 1x1 | width --size-140; height --size-140 | --space-15 --space-18 --space-14 | – | --radius-24 | text --night; ground --butter; shadow --shadow-widget | --text-14, --weight-400, --leading-body | --layer-widget | default | not clickable | not reached | “New ticket” | fixed words | none |
| Main sentence of a widget | – | 0 | – | – | text --night | --text-17, --weight-700, --leading-big | – | default | not clickable | not reached | its words | fixed words | none |
| Dock of the system, a mock | width --size-420; height --size-52 | 0 | – | --radius-14 | text --label; ground --navy | --text-13, --weight-400, --leading-body | --layer-widget | default | not clickable | not reached | its words | fixed words | none |
