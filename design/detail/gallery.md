# Home: the gallery and arranging

Built by #511 (B8a). Board: `WgTry`.

How to read this page: open `gallery.html` in a browser, no server or network needed; `gallery.html?state=<id>` shows one state. `README.md` says how the pages of Home fit together and what wins when two texts differ.

## Decided here

| What | Decided | The other choice, and why not |
|---|---|---|
| Where a new widget goes | The first free place, from the bottom left; when there is none but the board can give a row, it gives one | Ask where: one more step for each widget |
| No free place | One line says which size has no room and what to do | Turn “Add” off: nobody learns why |
| Drop on another widget | The two change places when both fit there; else it goes back with “No room there” | Push the others along: the whole shelf moves |
| A change on the board during a drag | Cards and the other widgets follow at once; what is under the hand stays | Hold every change until the drop: the board looks dead |
| Keyboard | Arrows move, Shift and arrows size, Delete takes off, Ctrl+Z puts back up to 20 steps | A menu for each widget: slower, and the board shows none |
| Twice on Home | Only Ticket and One column; adding any other again moves the eye to where it is | Allow all: two equal widgets say nothing new |
| Two windows | The last save wins and the window says so | Merge two layouts: the result is one nobody made |

## Before and after

New: the app has no gallery today.

<!-- made by check.mjs --write: do not edit below -->

## Part: gallery.open

### States

| State | Enters by | Leaves by | Data | Keyboard |
|---|---|---|---|---|
| `loading` | Widgets is clicked while the layout is read | the layout is read → now; the layout cannot be read → failed; click Done → normal | layout of this screen; the widget list | Tab: find field, categories, Arrange, Done, then item by item; Esc closes the gallery |
| `failed` | the layout cannot be read | click Try again → loading | layout of this screen; the widget list | Try again has the focus |
| `now` | Widgets is clicked: the gallery comes in from above | click Needs you → needs_you; click Work going on → work; click What it costs → costs; click The board → board; click Computer → computer; click Add → added; click Take off → taken_off; click Arrange → on; a picture is dragged down → drag; click a second size → size; review is typed in the find field → results; calendar is typed in the find field → no_match; the pointer is over a category → hover; Tab reaches a category → focus | layout of this screen; the widget list | Tab: find field, categories, Arrange, Done, then item by item; Esc closes the gallery |
| `needs_you` | the category Needs you | click For you now → now | layout of this screen; the widget list | Tab: find field, categories, Arrange, Done, then item by item; Esc closes the gallery |
| `work` | the category Work going on | click For you now → now; click Add on a widget that has no room → no_room; click Add on Ticket → which | layout of this screen; the widget list | Tab: find field, categories, Arrange, Done, then item by item; Esc closes the gallery |
| `costs` | the category What it costs | click For you now → now | layout of this screen; the widget list | Tab: find field, categories, Arrange, Done, then item by item; Esc closes the gallery |
| `board` | the category The board | click For you now → now | layout of this screen; the widget list | Tab: find field, categories, Arrange, Done, then item by item; Esc closes the gallery |
| `computer` | the category Computer | click For you now → now | layout of this screen; the widget list | Tab: find field, categories, Arrange, Done, then item by item; Esc closes the gallery |
| `results` | a word is typed: the widgets that match | the field is emptied → now | layout of this screen; the widget list | Tab: find field, categories, Arrange, Done, then item by item; Esc closes the gallery |
| `no_match` | no widget matches the word | click Show all again → now | layout of this screen; the widget list | Show all again has the focus |
| `added` | Add puts the widget on the first free place; if it needs a row, the board gives one | click Take off → now | layout of this screen; the widget list | Tab: find field, categories, Arrange, Done, then item by item; Esc closes the gallery |
| `taken_off` | Take off removes a widget from Home | click Add → now | layout of this screen; the widget list | Tab: find field, categories, Arrange, Done, then item by item; Esc closes the gallery |
| `no_room` | no free place is large enough | click Arrange → on | layout of this screen; the widget list | Tab: find field, categories, Arrange, Done, then item by item; Esc closes the gallery |
| `size` | another size is chosen for a widget | click Add → no_room | layout of this screen; the widget list | Tab: find field, categories, Arrange, Done, then item by item; Esc closes the gallery |
| `which` | Ticket is added: it asks which one; every other widget is only once on Home | click KAN-145 → added | layout of this screen; the widget list | the first ticket has the focus |
| `hover` | the pointer comes over a category | the category is pressed → pressed; the pointer leaves → now | layout of this screen; the widget list | Tab: find field, categories, Arrange, Done, then item by item; Esc closes the gallery |
| `pressed` | a category is held down | the pointer releases it → needs_you | layout of this screen; the widget list | Tab: find field, categories, Arrange, Done, then item by item; Esc closes the gallery |
| `focus` | Tab reaches a category | press Enter → needs_you; Tab moves on → now | layout of this screen; the widget list | the category has the focus; Enter opens it |

### The seventeen kinds

| Kind | State, or why there is none |
|---|---|
| empty | `gallery.open.no_match` |
| loading | `gallery.open.loading` |
| normal | `gallery.open.now` |
| long text | `gallery.open.taken_off` |
| Vietnamese text | none: the widget names are fixed English words of the app; the gallery works on this computer only |
| many | `gallery.open.work`, `gallery.open.needs_you` |
| too many | `gallery.open.work` |
| pointer over | `gallery.open.hover` |
| pressed | `gallery.open.pressed` |
| keyboard focus | `gallery.open.focus` |
| disabled with its reason | `gallery.open.no_room` |
| at work | none: the widget names are fixed English words of the app; the gallery works on this computer only |
| done | `gallery.open.added`, `gallery.open.taken_off` |
| failed | `gallery.open.failed` |
| not connected | none: the widget names are fixed English words of the app; the gallery works on this computer only |
| changed by somebody else meanwhile | `gallery.arrange.other_window` |
| no right to change | none: the widget names are fixed English words of the app; the gallery works on this computer only |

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
| Gallery | – | 0 | – | --radius-26 | text --night; ground --paper; shadow --shadow-panel | --text-14, --weight-400, --leading-body | --layer-panel | default | not clickable | not reached | “Widgets” (dialog) | fixed words | none |
| Title of a panel | – | 0 | – | – | text --night | --text-27, --weight-800, --leading-tight | – | default | not clickable | not reached | its words | fixed words | none |
| Field to find a widget | width 100%; min-height --size-touch | 0 --space-14 | – | --radius-14 | text --night; ground --paper; edge --edge solid --line-field | --text-15, --weight-400, --leading-body | – | default | at least 44 × 44 px, 44 px high | in reading order | “Find a widget” | fixed words | keyboard focus: outline: --space-3 solid --yellow |
| Category | width --size-196; min-height --size-touch | 0 --space-14 | – | --radius-14 | text --cream; ground --navy; edge 0 solid transparent | --text-16, --weight-600, --leading-body | – | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | fixed words | keyboard focus: outline: --space-3 solid --yellow. off: cursor: default |
| Title of a category | – | 0 | – | – | text --night | --text-22, --weight-700, --leading-tight | – | default | not clickable | not reached | its words | fixed words | none |
| Hint of the gallery | – | 0 | – | – | text --quiet | --text-14, --weight-400, --leading-note | – | default | not clickable | not reached | its words | fixed words | none |
| Button, quiet | min-height --size-46 | 0 --space-18 | --space-8 | --radius-14 | text --night; ground --sand; edge 0 solid transparent | --text-15, --weight-700, --leading-body | – | pointer | at least 44 × 44 px, 46 px high | in reading order | its words | fixed words | pointer over: colours: text --night; ground --sand-soft; edge 0 solid transparent; edge colour --line-field. pressed: colours: text --night; ground --line-paper; edge 0 solid transparent. keyboard focus: outline: --space-3 solid --yellow. off: colours: text --quiet; ground --sand-soft; edge 0 solid transparent, cursor: default |
| Button, main | min-height --size-46 | 0 --space-18 | --space-8 | --radius-14 | text --cream; ground --navy; edge 0 solid transparent | --text-15, --weight-700, --leading-body | – | pointer | at least 44 × 44 px, 46 px high | in reading order | its words | fixed words | pointer over: colours: text --cream; ground --navy-hover; edge 0 solid transparent. pressed: colours: text --cream; ground --night; edge 0 solid transparent. keyboard focus: outline: --space-3 solid --yellow. off: colours: text --quiet; ground --sand-soft; edge 0 solid transparent, cursor: default |
| Loading bars | – | 0 | --space-10 | – | text --night | --text-14, --weight-400, --leading-body | – | default | not clickable | not reached | its words | fixed words | none |
| Items of the gallery | – | 0 | --space-18 | – | text --night | --text-14, --weight-400, --leading-body | – | default | not clickable | not reached | its words | fixed words | none |
| Dock of the system, a mock | width --size-420; height --size-52 | 0 | – | --radius-14 | text --label; ground --navy | --text-13, --weight-400, --leading-body | --layer-widget | default | not clickable | not reached | its words | fixed words | none |
| Line, failed | – | --space-10 --space-14 | --space-10 | --radius-14 | text --red-ink; ground --sand-soft | --text-14, --weight-600, --leading-body | – | default | not clickable | not reached | its words (alert) | fixed words | none |
| Item of the gallery | width --size-360 | 0 | --space-6 | – | text --night | --text-14, --weight-400, --leading-body | – | default | not clickable | not reached | its words | fixed words | none |
| Picture of a widget, to drag | width --size-294; height --size-86 | --space-10 --space-14 | – | --radius-18 | text --night; ground --yellow; edge 0 solid transparent | --text-14, --weight-400, --leading-body | – | grab | at least 44 × 44 px, grows with its text | in reading order | “Drag Review to its place” | fixed words | keyboard focus: outline: --space-3 solid --yellow |
| Name of a widget | – | 0 | – | – | text --night | --text-17, --weight-700, --leading-tight | – | default | not clickable | not reached | its words | fixed words | none |
| Why it is offered | – | 0 | – | – | text --quiet | --text-14, --weight-400, --leading-note | – | default | not clickable | not reached | its words | fixed words | none |
| Sizes and Add | – | 0 | --space-8 | – | text --night | --text-14, --weight-400, --leading-body | – | default | not clickable | not reached | its words | fixed words | none |
| Size choice | min-height --size-touch | 0 --space-11 | – | --radius-14 | text --night; ground --sand; edge --space-4 solid --paper | --text-13, --weight-700, --leading-body | – | pointer | at least 44 × 44 px, 44 px high | in reading order | “Review, 1 × 1” | fixed words | keyboard focus: outline: --space-3 solid --yellow. off: cursor: default |
| Line in a panel | – | --space-10 --space-14 | --space-10 | --radius-14 | text --night; ground --sand-soft | --text-14, --weight-600, --leading-body | – | default | not clickable | not reached | its words (status) | fixed words | none |

## Part: gallery.arrange

### States

| State | Enters by | Leaves by | Data | Keyboard |
|---|---|---|---|---|
| `on` | Arrange is pressed: each widget gets a take-off button, free places show | a widget is dragged → drag; a widget is dropped on another → swapped; a widget is dropped where it cannot fit → refused; click the size button → resized; click a size button when the next size has no room → no_size; click the take-off button → removed; an arrow key is pressed → keyboard; another window saves its layout → other_window; click Done → normal; click Add widgets → now; click Put back → put_back | layout of this screen | Tab goes widget by widget; arrows move, Shift and arrows change the size, Delete takes off, Ctrl+Z puts back (20 steps), Esc is Done |
| `drag` | a widget is dragged: it follows the pointer, the place it would land is marked | it is dropped on a free place → dropped_free; the board changes during the drag → drag_change; press Esc → on | layout of this screen | Esc lets go and the widget goes back |
| `drag_change` | the board changes while a widget is dragged: cards and the other widgets follow at once; the dragged widget, the mark and the places under the hand stay | it is dropped on a free place → dropped_free; press Esc → on | layout of this screen | Esc lets go and the widget goes back |
| `no_size` | the next size of the widget does not fit where it stands or anywhere free | click Put back → on | layout of this screen | Tab goes widget by widget; arrows move, Shift and arrows change the size, Delete takes off, Ctrl+Z puts back (20 steps), Esc is Done |
| `dropped_free` | the widget is dropped on a free place | click Put back → put_back; click Done → normal | layout of this screen | Tab goes widget by widget; arrows move, Shift and arrows change the size, Delete takes off, Ctrl+Z puts back (20 steps), Esc is Done |
| `swapped` | the widget is dropped on another: the two change places | click Put back → put_back | layout of this screen | Tab goes widget by widget; arrows move, Shift and arrows change the size, Delete takes off, Ctrl+Z puts back (20 steps), Esc is Done |
| `refused` | the widget is dropped where it cannot fit: it goes back where it was | click Put back → on | layout of this screen | Tab goes widget by widget; arrows move, Shift and arrows change the size, Delete takes off, Ctrl+Z puts back (20 steps), Esc is Done |
| `keyboard` | a widget is moved with the arrow keys | press Esc → on | layout of this screen | the take-off button of the moved widget has the focus and moves with it |
| `resized` | the size button steps to the next size | the size button is pressed again → on | layout of this screen | Tab goes widget by widget; arrows move, Shift and arrows change the size, Delete takes off, Ctrl+Z puts back (20 steps), Esc is Done |
| `removed` | a widget is taken off; its free place shows | click Put back → put_back | layout of this screen | Tab goes widget by widget; arrows move, Shift and arrows change the size, Delete takes off, Ctrl+Z puts back (20 steps), Esc is Done |
| `put_back` | Put back returns the layout as it was when arranging began | click Done → normal | layout of this screen | Tab goes widget by widget; arrows move, Shift and arrows change the size, Delete takes off, Ctrl+Z puts back (20 steps), Esc is Done |
| `other_window` | another window saved a layout while this one arranges: the last save wins | click Done → normal; click Put back → on | layout of this screen | Tab goes widget by widget; arrows move, Shift and arrows change the size, Delete takes off, Ctrl+Z puts back (20 steps), Esc is Done |

### The seventeen kinds

| Kind | State, or why there is none |
|---|---|
| empty | `gallery.arrange.removed` |
| loading | none: arranging moves what is already on Home: there is nothing to read or wait for |
| normal | `gallery.arrange.on` |
| long text | none: arranging moves what is already on Home: there is nothing to read or wait for |
| Vietnamese text | none: arranging moves what is already on Home: there is nothing to read or wait for |
| many | none: arranging moves what is already on Home: there is nothing to read or wait for |
| too many | none: arranging moves what is already on Home: there is nothing to read or wait for |
| pointer over | `gallery.arrange.on` |
| pressed | `gallery.arrange.drag` |
| keyboard focus | `gallery.arrange.keyboard` |
| disabled with its reason | `gallery.arrange.refused` |
| at work | `gallery.arrange.drag` |
| done | `gallery.arrange.dropped_free`, `gallery.arrange.swapped`, `gallery.arrange.resized`, `gallery.arrange.put_back` |
| failed | `gallery.arrange.refused` |
| not connected | none: arranging moves what is already on Home: there is nothing to read or wait for |
| changed by somebody else meanwhile | `gallery.arrange.other_window` |
| no right to change | none: arranging moves what is already on Home: there is nothing to read or wait for |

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
| Free place | width --size-140; height --size-140 | 0 | – | --radius-24 | text --night; edge --space-3 dashed --cream | --text-14, --weight-400, --leading-body | – | default | not clickable | not reached | nothing | fixed words | none |
| Widget, 2x2 | width --size-294; height --size-294 | --space-15 --space-18 --space-14 | – | --radius-24 | text --night; ground --orange; shadow --shadow-widget | --text-14, --weight-400, --leading-body | --layer-widget | default | not clickable | not reached | “Your turn” | fixed words | none |
| Heading of a widget | – | 0 | --space-8 | – | text --night | --text-14, --weight-700, --leading-tight | – | default | not clickable | not reached | its words | fixed words | none |
| Widget, 2x1 | width --size-294; height --size-140 | --space-15 --space-18 --space-14 | – | --radius-24 | text --night; ground --green; shadow --shadow-widget | --text-14, --weight-400, --leading-body | --layer-widget | default | not clickable | not reached | “Ready to close” | fixed words | none |
| Widget, 1x1 | width --size-140; height --size-140 | --space-15 --space-18 --space-14 | – | --radius-24 | text --night; ground --yellow; shadow --shadow-widget | --text-14, --weight-400, --leading-body | --layer-widget | default | not clickable | not reached | “Review” | fixed words | none |
| Take off button | width --size-touch; height --size-touch | 0 | – | --radius-round | text --cream; ground --navy; edge --space-3 solid --paper; shadow --shadow-widget | --text-20, --weight-700, --leading-body | --layer-moving | pointer | at least 44 × 44 px, 44 px high | in reading order | “Take off Your turn” | fixed words | pointer over: colours: text --cream; ground --navy-hover; edge --space-3 solid --paper; shadow --shadow-widget. pressed: colours: text --cream; ground --night; edge --space-3 solid --paper; shadow --shadow-widget. keyboard focus: outline: --space-3 solid --yellow. off: cursor: default |
| Size button | height --size-touch | 0 --space-12 | – | --radius-22 | text --cream; ground --navy; edge 0 solid transparent; shadow --shadow-widget | --text-14, --weight-700, --leading-body | --layer-moving | pointer | at least 44 × 44 px, 44 px high | in reading order | “Size of Your turn” | fixed words | pointer over: colours: text --cream; ground --navy-hover; edge 0 solid transparent; shadow --shadow-widget. pressed: colours: text --cream; ground --night; edge 0 solid transparent; shadow --shadow-widget. keyboard focus: outline: --space-3 solid --yellow. off: cursor: default |
| Bar while arranging | width --size-820 | --space-14 --space-16 --space-14 --space-24 | --space-10 | --radius-24 | text --night; ground --paper; shadow --shadow-panel | --text-14, --weight-400, --leading-body | --layer-panel | default | not clickable | not reached | its words | fixed words | none |
| Words of the bar | – | 0 | – | – | text --night | --text-15, --weight-400, --leading-note | – | default | not clickable | not reached | its words | fixed words | none |
| Button, quiet | min-height --size-46 | 0 --space-18 | --space-8 | --radius-14 | text --night; ground --sand; edge 0 solid transparent | --text-15, --weight-700, --leading-body | – | pointer | at least 44 × 44 px, 46 px high | in reading order | its words | fixed words | pointer over: colours: text --night; ground --sand-soft; edge 0 solid transparent; edge colour --line-field. pressed: colours: text --night; ground --line-paper; edge 0 solid transparent. keyboard focus: outline: --space-3 solid --yellow. off: colours: text --quiet; ground --sand-soft; edge 0 solid transparent, cursor: default |
| Button, main | min-height --size-46 | 0 --space-18 | --space-8 | --radius-14 | text --cream; ground --navy; edge 0 solid transparent | --text-15, --weight-700, --leading-body | – | pointer | at least 44 × 44 px, 46 px high | in reading order | its words | fixed words | pointer over: colours: text --cream; ground --navy-hover; edge 0 solid transparent. pressed: colours: text --cream; ground --night; edge 0 solid transparent. keyboard focus: outline: --space-3 solid --yellow. off: colours: text --quiet; ground --sand-soft; edge 0 solid transparent, cursor: default |
| Dock of the system, a mock | width --size-420; height --size-52 | 0 | – | --radius-14 | text --label; ground --navy | --text-13, --weight-400, --leading-body | --layer-widget | default | not clickable | not reached | its words | fixed words | none |
| Where it lands | width --size-294; height --size-140 | 0 | – | --radius-24 | text --night; ground --drop; edge --space-3 dashed --yellow | --text-14, --weight-400, --leading-body | --layer-widget | default | not clickable | not reached | nothing | fixed words | none |
| Line while arranging | min-height --size-52 | --space-4 --space-8 --space-4 --space-18 | --space-10 | --radius-26 | text --cream; ground --navy; shadow --shadow-widget | --text-15, --weight-600, --leading-body | --layer-widget | default | not clickable | not reached | its words (status) | fixed words | none |
| Words of the line | – | 0 | – | – | text --cream | --text-15, --weight-600, --leading-body | – | default | not clickable | not reached | its words | fixed words | none |
