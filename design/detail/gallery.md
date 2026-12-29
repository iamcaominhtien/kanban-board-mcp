# Home: the gallery and arranging

Built by #511 (B8a). Boards: `WgTry` (how it moves), `WgFree`, `WgAll`, `WgRow`, `WgNone`; sizes and tones are those of the widgets page.

How to read this page: open `gallery.html` in a browser, no server or network needed; `gallery.html?state=<id>` shows one state. `README.md` says how the pages of Home fit together and what wins when two texts differ.

## Decided here

| What | Decided | The other choice, and why not |
|---|---|---|
| Where a new widget goes | The first free place, from the bottom left; when there is none but the board can give a row, it gives one | Ask where: one more step for each widget |
| No free place | One line says that there is no room and what to do | Turn “Add” off: nobody learns why |
| Drop on another widget | The two change places; when the other does not fit there it takes the first free place (#511); when it fits nowhere, the dragged one goes back with “No room. Take one off or choose a smaller size.” | Push the others along: the whole shelf moves |
| A change on the board during a drag | Cards and the other widgets follow at once; what is under the hand stays | Hold every change until the drop: the board looks dead |
| Take off and size buttons | Only while arranging; the gallery has “Add”, “Take off” and the size buttons on each item | Also on the shelf behind the open gallery, as `WgTry` does: two places for one action, and the buttons crowd the widgets being looked at |
| Columns of the gallery | 3 at 1600 px of design width | 4, as `WgTry`: the names of the items are cut |
| Undo | A button in the bar while arranging, and Ctrl or Cmd and Z | The keys alone: a mouse or touch user cannot undo one step |
| No room | One sentence for every case: “No room. Take one off or choose a smaller size.” (#511, Edge cases); it replaces the boards’ “No room there”, “No room for that size” and “No room left for 2 × 2 squares. Take a widget off first.” | A sentence for each case, as the boards: the ticket gives one |
| Is the gallery a window | No: Tab goes on into Home’s widgets, which the person arranges; Escape closes the gallery | Keep Tab inside: the widgets could not be reached by keyboard |
| Keyboard | Arrows move, Shift and arrows size, Delete takes off, Ctrl or Cmd and Z takes back up to 20 steps | A menu for each widget: slower, and the board shows none |
| Twice on Home | Only Ticket and One column; adding any other again moves the eye to where it is | Allow all: two equal widgets say nothing new |
| Two windows | The last save wins and the window says so | Merge two layouts: the result is one nobody made |

## The rules of the gallery and of arranging

| Case | Rule |
|---|---|
| How many rows of widgets | 3 on 16:10, 16:9 and 21:9, 4 on an upright screen. A layout with no board has 5 (wide) or 9 (upright) |
| A third row | The board gives it: the board shows fewer cards, over 1200 ms (`home.board.third_row`, B8a) |
| Add | The first free place, row by row from the bottom left. With none, a new row. With no row left: “No room. Take one off or choose a smaller size.” |
| Drag a picture down | It lands on the square under the pointer. Widgets in the way take the place it left, or the first free one; when one of them fits nowhere, nothing moves |
| Drag threshold | 6 px; under that it is a click. The widget follows the pointer, the nearest square is marked, no mark where it cannot land. It settles in 280 ms. Let go outside the shelf: cancelled |
| Sizes in the gallery | The buttons show the sizes of the widget; the picture above is the widget itself at the chosen size; “Add” adds that size. A widget already on Home changes size at once when another size is pressed |
| Size button while arranging | Shows the **next** size in the widget's own order; the first press after the last size returns to the first. Its name for a screen reader has the present and the next size |
| Size change | The widget keeps its bottom left corner; if it does not fit there it takes the first free place; else “No room. Take one off or choose a smaller size.” and nothing changes |
| Keys while arranging | Arrows move one square. Shift with Right or Up takes the next larger size, with Left or Down the next smaller. Delete takes off; the focus goes to the next take-off button, after the last one to “Add widgets”. Tab goes widget by widget |
| Undo | Ctrl or Cmd with Z takes one step back (“Undone.”), up to 20. “Put back” returns to the layout as it was when arranging began, and can be undone itself |
| Escape | During a drag: lets go, the widget goes back. Else: Done |
| Done | Returns to Home; the focus goes back to the “Widgets” button |
| Entering arrange | The first widget's take-off button has the focus |
| Lines | A line while arranging sits under the shelf. It goes after 5 s, fading over 180 ms |
| Save | Every finished step is saved. When it fails, the change stays on screen with “Couldn't save Home.” and “Try again” |
| Another window | Its save wins, this window draws it and says so, and undo starts again |
| What is stored | Per screen ratio (`16:10`): each widget's id, size, column, row, and for Ticket the ticket key, for One column the column. Widgets that do not fit this window are kept and still count as taken |
| Twice on Home | Only Ticket and One column, with another ticket or column. Adding another widget again rings its place for 1 s (“Review is already on Home.”) |
| Which ticket, which column | Ticket asks among the tickets in progress (at most 5, key and title); One column asks the column. Escape drops the question, nothing is added |
| “For you now” | A widget is listed only while its sentence is true: reviews asked of you, tickets past their date, no ticket in progress, you were away, tickets in progress, checks failed, usage over 50 %, a run over 80 % full. A count of 0 hides it |
| Search | Matches the name and the line under it. A click on a category empties the field; the focus stays in the field while typing |
| Where the gallery stands | It comes down from above (240 ms) with the focus in the find field and ends above the shelf, so a picture can be dragged down; a drop ends in arranging. “Done” or Escape closes it; a click outside does not |
| Pointer and keyboard | Hover, focus and pressed change only the colour or the ring, 120 ms |
| Reader | Each widget in arrange mode reads its name, size and “column 9, row 3”, counted from 1 from the bottom |
| While arranging | The project chip, “Widgets” and “Layouts” are hidden; the board stays, dimmed and out of reach; widgets keep what they show, without their answer buttons |
| Widgets not built yet | The gallery lists only the widgets the app has; the counts beside the categories follow |
| After a button in the gallery | The focus stays on the button (“Add” becomes “Take off”), the list keeps its scroll position, and every change says its line |
| Sizes | Listed in the widget’s own order; the first is the one “Add” takes unless another is pressed |
| Which widgets may go | Every one, “Your turn” too; an empty shelf is allowed |
| Other ways in | A right click, or a press of 550 ms, on a widget starts arranging |
| Free places | Every free square of the rows in use; during a drag one row more. A “+” is a mark, not a button |
| Keys, said | Each widget in arrange mode is described by “Arrows move, Shift and arrows size, Delete takes off” |
| Not connected | Arranging works: the layout is kept on this computer |

## Before and after

New: the app has no gallery today.

<!-- made by check.mjs --write: do not edit below -->

## Part: gallery.open

### States

| State | Enters by | Leaves by | Data | Keyboard |
|---|---|---|---|---|
| `loading` | Widgets is clicked while the layout is read | the layout is read → now; the layout cannot be read → failed; click Done or press Esc → normal | layout of this screen; the widget list | Tab: find field, categories, Arrange, Done, then item by item; Esc closes the gallery |
| `failed` | the layout cannot be read | click Try again → loading; click Done or press Esc → normal | layout of this screen; the widget list | Try again has the focus |
| `now` | Widgets is clicked: the gallery comes in from above | click Needs you → needs_you; click Work going on → work; click What it costs → costs; click The board → board; click Computer → computer; click Add → added; click Take off → taken_off; click Arrange → on; a picture is dragged down → drag; a picture of a widget already on Home is dragged down → already; the change cannot be saved → save_failed; review is typed in the find field → results; calendar is typed in the find field → no_match; the pointer is over a category → hover; Tab reaches a category → focus; click Done or press Esc → normal | layout of this screen; the widget list | the find field has the focus; Tab: categories, Arrange, Done, then item by item; Esc closes the gallery |
| `needs_you` | the category Needs you | click For you now → now; click Done or press Esc → normal | layout of this screen; the widget list | Tab: find field, categories, Arrange, Done, then item by item; Esc closes the gallery |
| `work` | the category Work going on | click For you now → now; click Add on a widget that has no room → no_room; click Add on Ticket → which; press Esc → normal | layout of this screen; the widget list | Tab: find field, categories, Arrange, Done, then item by item; Esc closes the gallery |
| `costs` | the category What it costs | click For you now → now; click 1 × 1 of Claude usage → size; click Done or press Esc → normal | layout of this screen; the widget list | Tab: find field, categories, Arrange, Done, then item by item; Esc closes the gallery |
| `board` | the category The board | click For you now → now; click Add on One column → column; click Done or press Esc → normal | layout of this screen; the widget list | Tab: find field, categories, Arrange, Done, then item by item; Esc closes the gallery |
| `computer` | the category Computer | click For you now → now; click Done or press Esc → normal | layout of this screen; the widget list | Tab: find field, categories, Arrange, Done, then item by item; Esc closes the gallery |
| `results` | a word is typed: the widgets that match | the field is emptied → now; click Done or press Esc → normal | layout of this screen; the widget list | Tab: find field, categories, Arrange, Done, then item by item; Esc closes the gallery |
| `no_match` | no widget matches the word | click Show all again → now; click Done or press Esc → normal | layout of this screen; the widget list | Show all again has the focus |
| `added` | Add puts the widget on the first free place; if it needs a row, the board gives one | click Take off → now; click Done or press Esc → normal | layout of this screen; the widget list | Tab: find field, categories, Arrange, Done, then item by item; Esc closes the gallery |
| `taken_off` | Take off removes a widget from Home | click Add → now; click Done or press Esc → normal | layout of this screen; the widget list | Tab: find field, categories, Arrange, Done, then item by item; Esc closes the gallery |
| `no_room` | no free place is large enough | click Arrange → on; click Done or press Esc → normal | layout of this screen; the widget list | Tab: find field, categories, Arrange, Done, then item by item; Esc closes the gallery |
| `size` | another size is chosen for a widget that is on Home: it changes there at once | click 2 × 1 of Claude usage → costs; click Done or press Esc → normal | layout of this screen; the widget list | Tab: find field, categories, Arrange, Done, then item by item; Esc closes the gallery |
| `which` | Ticket is added: it asks which one; every other widget is only once on Home | click the first ticket → added_ticket; press Esc → work | layout of this screen; the widget list | the first ticket has the focus; Escape drops the question |
| `added_ticket` | a ticket is chosen: its widget stands on the shelf | click For you now → now; click Done or press Esc → normal | layout of this screen; the widget list | Tab: find field, categories, Arrange, Done, then item by item; Esc closes the gallery |
| `already` | a widget that is already on Home is added again: a ring shows where it stands for 1 s | 1 s passes → needs_you; click Done or press Esc → normal | layout of this screen; the widget list | Tab: find field, categories, Arrange, Done, then item by item; Esc closes the gallery |
| `column` | One column is added: it asks which column | click a column → added_column; press Esc → board | layout of this screen; the widget list | the first column has the focus; Escape drops the question |
| `added_column` | a column is chosen: its widget stands on the shelf | click For you now → now; click Done or press Esc → normal | layout of this screen; the widget list | Tab: find field, categories, Arrange, Done, then item by item; Esc closes the gallery |
| `save_failed` | the layout could not be saved: the change stays on screen | click Try again → added; click Done or press Esc → normal | layout of this screen; the widget list | Try again has the focus |
| `hover` | the pointer comes over a category | the category is pressed → pressed; the pointer leaves → now; click Done or press Esc → normal | layout of this screen; the widget list | Tab: find field, categories, Arrange, Done, then item by item; Esc closes the gallery |
| `pressed` | a category is held down | the pointer releases it → needs_you; click Done or press Esc → normal | layout of this screen; the widget list | Tab: find field, categories, Arrange, Done, then item by item; Esc closes the gallery |
| `focus` | Tab reaches a category | press Enter → needs_you; Tab moves on → now; click Done or press Esc → normal | layout of this screen; the widget list | the category has the focus; Enter opens it |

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
| failed | `gallery.open.failed`, `gallery.open.save_failed` |
| not connected | none: the widget names are fixed English words of the app; the gallery works on this computer only |
| changed by somebody else meanwhile | `gallery.arrange.other_window` |
| no right to change | none: the widget names are fixed English words of the app; the gallery works on this computer only |

### Values

| Element | Size | Padding | Gap | Radius | Colours | Type size, weight, line height | Layer | Cursor | Click area on touch | Tab | Screen reader says | Data field | Changes |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Home | – | 0 | – | – | text --night; ground --night | --text-14, --weight-400, --leading-body | – | default | not clickable | not reached | its words | fixed words | none |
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
| Gallery | – | 0 | – | --radius-26 | text --night; ground --paper; shadow --shadow-panel | --text-14, --weight-400, --leading-body | --layer-panel | default | not clickable | not reached | “Widgets” (dialog) | fixed words | none |
| Title of a panel | – | 0 | – | – | text --night | --text-27, --weight-800, --leading-tight | – | default | not clickable | not reached | its words | fixed words | none |
| Field to find a widget | width 100%; min-height --size-touch | 0 --space-14 | – | --radius-14 | text --night; ground --paper; edge --edge solid --line-field | --text-15, --weight-400, --leading-body | – | default | at least 44 × 44 px, 44 px high | in reading order | “Find a widget” | fixed words | keyboard focus: outline: --space-3 solid --yellow |
| Category | width --size-196; min-height --size-touch | 0 --space-14 | – | --radius-14 | text --cream; ground --navy; edge 0 solid transparent | --text-16, --weight-600, --leading-body | – | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | fixed words | keyboard focus: outline: --space-3 solid --yellow. off: cursor: default |
| Title of a category | – | 0 | – | – | text --night | --text-22, --weight-700, --leading-tight | – | default | not clickable | not reached | its words | fixed words | none |
| Hint of the gallery | – | 0 | – | – | text --quiet | --text-14, --weight-400, --leading-note | – | default | not clickable | not reached | its words | fixed words | none |
| Button, quiet | min-height --size-46 | 0 --space-18 | --space-8 | --radius-14 | text --night; ground --sand; edge 0 solid transparent | --text-15, --weight-700, --leading-body | – | pointer | at least 44 × 44 px, 46 px high | in reading order | its words | fixed words | pointer over: colours: text --night; ground --sand-soft; edge 0 solid transparent; edge colour --line-field. pressed: colours: text --night; ground --line-paper; edge 0 solid transparent. keyboard focus: outline: --space-3 solid --yellow. off: colours: text --quiet; ground --sand-soft; edge 0 solid transparent, cursor: default |
| Button, main | min-height --size-46 | 0 --space-18 | --space-8 | --radius-14 | text --cream; ground --navy; edge 0 solid transparent | --text-15, --weight-700, --leading-body | – | pointer | at least 44 × 44 px, 46 px high | in reading order | its words | fixed words | pointer over: colours: text --cream; ground --navy-hover; edge 0 solid transparent. pressed: colours: text --cream; ground --night; edge 0 solid transparent. keyboard focus: outline: --space-3 solid --yellow. off: colours: text --quiet; ground --sand-soft; edge 0 solid transparent, cursor: default |
| Items of the gallery | – | 0 | --space-18 | – | text --night | --text-14, --weight-400, --leading-body | – | default | not clickable | not reached | its words | fixed words | none |
| Item of the gallery | width --size-360 | 0 | --space-6 | – | text --night | --text-14, --weight-400, --leading-body | – | default | not clickable | not reached | its words | fixed words | none |
| Widget, 1x1 | width --size-140; height --size-140 | 0 | – | --radius-24 | text --night; ground --yellow; shadow --shadow-widget | --text-14, --weight-400, --leading-body | --layer-widget | default | not clickable | not reached | “Review” | fixed words | none |
| Big number | – | 0 | – | – | text --night | --text-58, --weight-800, --leading-num | – | default | not clickable | not reached | its words | usage[].five_hour.used, reviews.length, overdue.length, away.moved, away.questions, away.failed_runs | none |
| Main sentence of a widget, 17 px | – | 0 | – | – | text --night | --text-17, --weight-700, --leading-big | – | default | not clickable | not reached | its words | fixed words | none |
| Picture of a widget, to drag | – | 0 | – | --radius-18 | text --night; ground transparent; edge 0 solid transparent | --text-14, --weight-400, --leading-body | – | pointer | at least 44 × 44 px, grows with its text | in reading order | “Drag Review, 1 × 1, to its place” | fixed words | keyboard focus: outline: --space-3 solid --yellow. off: cursor: default |
| Name of a widget | – | 0 | – | – | text --night | --text-17, --weight-700, --leading-tight | – | default | not clickable | not reached | its words | fixed words | none |
| Why it is offered | – | 0 | – | – | text --quiet | --text-14, --weight-400, --leading-note | – | default | not clickable | not reached | its words | fixed words | none |
| Sizes and Add | – | 0 | --space-8 | – | text --night | --text-14, --weight-400, --leading-body | – | default | not clickable | not reached | its words | fixed words | none |
| Size choice | min-height --size-touch | 0 --space-11 | – | --radius-14 | text --night; ground --sand; edge --space-4 solid --paper | --text-13, --weight-700, --leading-body | – | pointer | at least 44 × 44 px, 44 px high | in reading order | “Review, 1 × 1” | fixed words | keyboard focus: outline: --space-3 solid --yellow. off: cursor: default |
| Widget, 2x1 | width --size-294; height --size-140 | 0 | – | --radius-24 | text --night; ground --butter; shadow --shadow-widget | --text-14, --weight-400, --leading-body | --layer-widget | default | not clickable | not reached | “Next up” | fixed words | none |
| Heading of a widget | – | 0 | --space-8 | – | text --night | --text-14, --weight-700, --leading-tight | – | default | not clickable | not reached | its words | fixed words | none |
| Main sentence of a widget, 20 px | max-width --size-200 | 0 | – | – | text --night | --text-20, --weight-700, --leading-big | – | default | not clickable | not reached | its words | ready_to_close[].title | none |
| Small line of a widget | – | 0 | – | – | text --night | --text-13, --weight-500, --leading-body | – | default | not clickable | not reached | its words | questions[].default_at, questions[].options, pulls[].number, pulls[].state, ready_to_close[].criteria_done, ready_to_close[].tests_pass, usage[].five_hour.resets_at, usage[].seven_day.used, overdue[].due, ticket.note | none |
| Main sentence of a widget, 18 px | – | 0 | – | – | text --night | --text-18, --weight-700, --leading-big | – | default | not clickable | not reached | its words | ticket.title | none |
| Widget, 2x2 | width --size-294; height --size-294 | 0 | – | --radius-24 | text --night; ground --orange; shadow --shadow-widget | --text-14, --weight-400, --leading-body | --layer-widget | default | not clickable | not reached | “Your turn” | fixed words | none |
| Whole widget, to open it | – | 0 | – | --radius-24 | text --night; ground transparent; edge 0 solid transparent | --text-14, --weight-400, --leading-body | --layer-raised | pointer | at least 44 × 44 px, grows with its text | in reading order | “Open Your turn” | fixed words | pointer over: colours: text --night; ground transparent; edge 0 solid transparent; shadow --shadow-hit. pressed: colours: text --night; ground transparent; edge 0 solid transparent; shadow --shadow-hit-pressed. keyboard focus: outline: --space-3 solid --yellow. off: cursor: default |
| Main sentence of a widget, 25 px | – | 0 | – | – | text --night | --text-25, --weight-700, --leading-big | – | default | not clickable | not reached | its words | questions[].text | none |
| Answer button | min-height --size-touch | 0 --space-12 | – | --radius-14 | text --cream; ground --night; edge 0 solid transparent | --text-15, --weight-700, --leading-body | --layer-widget | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | questions[].options | pointer over: colours: text --cream; ground --navy-hover; edge 0 solid transparent. pressed: colours: text --cream; ground --navy; edge 0 solid transparent. keyboard focus: outline: --space-3 solid --yellow. off: cursor: default |
| Answer button, second | min-height --size-touch | 0 --space-12 | – | --radius-14 | text --night; ground --butter-soft; edge 0 solid transparent | --text-15, --weight-700, --leading-body | --layer-widget | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | questions[].options | pointer over: colours: text --night; ground --butter; edge 0 solid transparent. pressed: colours: text --night; ground --sand; edge 0 solid transparent. keyboard focus: outline: --space-3 solid --yellow. off: cursor: default |
| Row in a widget | – | 0 | --space-8 | – | text --night | --text-14, --weight-400, --leading-body | – | default | not clickable | not reached | its words | waiting_on[] | none |
| Folded apps | height 100% | 0 | --space-6 | – | text --cream | --text-14, --weight-400, --leading-body | – | default | not clickable | not reached | nothing | apps[] | none |
| Main sentence of a widget, 27 px | – | 0 | – | – | text --cream | --text-27, --weight-700, --leading-big | – | default | not clickable | not reached | its words | fixed words | none |
| Dock of the system, a mock | width --size-420; height --size-52 | 0 | – | --radius-14 | text --label; ground --navy | --text-13, --weight-400, --leading-body | --layer-widget | default | not clickable | not reached | its words | fixed words | none |
| Main sentence of a widget, 15 px | – | 0 | – | – | text --night | --text-15, --weight-700, --leading-big | – | default | not clickable | not reached | its words | fixed words | none |
| Widget, 4x1 | width --size-602; height --size-140 | 0 | – | --radius-24 | text --cream; ground --navy; shadow --shadow-widget | --text-14, --weight-400, --leading-body | --layer-widget | default | not clickable | not reached | “Day so far” | fixed words | none |
| Widget, 6x1 | width --size-910; height --size-140 | 0 | – | --radius-24 | text --cream; ground --navy; shadow --shadow-widget | --text-14, --weight-400, --leading-body | --layer-widget | default | not clickable | not reached | “Release” | fixed words | none |
| Small card | – | --space-10 --space-11 | – | --radius-12 | text --night; ground --white | --text-14, --weight-400, --leading-tight | – | default | not clickable | not reached | its words | fixed words | none |
| Person | width --size-78 | 0 | – | – | text --night | --text-13, --weight-400, --leading-tight | – | default | not clickable | not reached | its words | fixed words | none |
| Main sentence of a widget, 19 px | max-width --size-214 | 0 | – | – | text --cream | --text-19, --weight-700, --leading-big | – | default | not clickable | not reached | its words | fixed words | none |
| Field of Board AI | width 100%; min-height --size-touch | 0 --space-13 | – | --radius-14 | text --night; ground --paint-leaf-paper | --text-14, --weight-400, --leading-body | --layer-widget | default | not clickable | not reached | its words | fixed words | none |
| Apps in a widget | height 100% | 0 | --space-16 | – | text --cream | --text-14, --weight-400, --leading-body | --layer-widget | default | not clickable | not reached | its words | fixed words | none |
| App | width --size-48; height --size-48 | 0 | – | --radius-8 | text --cream | --text-14, --weight-400, --leading-body | – | default | not clickable | not reached | “Open Browser” | fixed words | none |
| Nothing matches | width 100% | --space-40 0 | – | – | text --night | --text-20, --weight-400, --leading-body | – | default | not clickable | not reached | its words | fixed words | none |
| Line in a panel | – | --space-10 --space-14 | --space-10 | --radius-14 | text --night; ground --sand-soft | --text-14, --weight-600, --leading-body | – | default | not clickable | not reached | its words (status) | fixed words | none |
| Line, failed | – | --space-10 --space-14 | --space-10 | --radius-14 | text --red-ink; ground --sand-soft | --text-14, --weight-600, --leading-body | – | default | not clickable | not reached | its words (alert) | fixed words | none |
| Loading bars | – | 0 | --space-10 | – | text --night | --text-14, --weight-400, --leading-body | – | default | not clickable | not reached | its words | fixed words | none |

## Part: gallery.arrange

### States

| State | Enters by | Leaves by | Data | Keyboard |
|---|---|---|---|---|
| `on` | Arrange is pressed: each widget gets a take-off button, free places show | a widget is dragged → drag; a widget is dropped on another → swapped; a widget is dropped where it cannot fit → refused; click the size button, or press Shift and an arrow → resized; click a size button when the next size has no room → no_size; click Undo, or press Ctrl or Cmd and Z, after a change → undone; the layout cannot be saved → save_failed; click the take-off button, or press Delete → removed; an arrow key is pressed → keyboard; another window saves its layout → other_window; click Done or press Esc → normal; click Add widgets → now; click Put back → put_back | layout of this screen | the first take-off button has the focus; arrows move the widget, Shift and arrows change the size, Delete takes off, Ctrl or Cmd and Z undoes, Esc is Done |
| `drag` | a widget is dragged: it follows the pointer, the place it would land is marked | it is dropped on a free place → dropped_free; the board changes during the drag → drag_change; press Esc → on | layout of this screen | Esc lets go and the widget goes back |
| `drag_change` | the board changes while a widget is dragged: cards and the other widgets follow at once; the dragged widget, the mark and the places under the hand stay | it is dropped on a free place → dropped_free; press Esc → on | layout of this screen | Esc lets go and the widget goes back |
| `no_size` | the next size of the widget does not fit where it stands or anywhere free | click Put back, or 5 s pass → on; click Done or press Esc → normal | layout of this screen | Tab goes widget by widget; arrows move, Shift and arrows change the size, Delete takes off, Ctrl or Cmd and Z takes back the last step (20 steps), Esc is Done |
| `dropped_free` | the widget is dropped on a free place | click Undo → undone; click Put back → put_back; click Done or press Esc → normal | layout of this screen | Tab goes widget by widget; arrows move, Shift and arrows change the size, Delete takes off, Ctrl or Cmd and Z takes back the last step (20 steps), Esc is Done |
| `swapped` | the widget is dropped on another: the two change places | click Undo → undone; click Put back → put_back; click Done or press Esc → normal | layout of this screen | Tab goes widget by widget; arrows move, Shift and arrows change the size, Delete takes off, Ctrl or Cmd and Z takes back the last step (20 steps), Esc is Done |
| `refused` | the widget is dropped where it cannot fit: it goes back where it was | click Put back, or 5 s pass → on; click Done or press Esc → normal | layout of this screen | Tab goes widget by widget; arrows move, Shift and arrows change the size, Delete takes off, Ctrl or Cmd and Z takes back the last step (20 steps), Esc is Done |
| `undone` | Ctrl or Cmd and Z took the last change back | click Done or press Esc → normal; 5 s pass → on | layout of this screen | Tab goes widget by widget; arrows move, Shift and arrows change the size, Delete takes off, Ctrl or Cmd and Z takes back the last step (20 steps), Esc is Done |
| `save_failed` | a change while arranging could not be saved: it stays on screen | click Try again → dropped_free; click Done or press Esc → normal | layout of this screen | Try again has the focus |
| `keyboard` | a widget is moved with the arrow keys | click Done or press Esc → normal | layout of this screen | the take-off button of the moved widget has the focus and moves with it; Esc is Done |
| `resized` | the size button steps to the next size | the size button is pressed again → on; click Done or press Esc → normal | layout of this screen | Tab goes widget by widget; arrows move, Shift and arrows change the size, Delete takes off, Ctrl or Cmd and Z takes back the last step (20 steps), Esc is Done |
| `removed` | a widget is taken off; its free place shows | click Put back → put_back; click Done or press Esc → normal | layout of this screen | Tab goes widget by widget; arrows move, Shift and arrows change the size, Delete takes off, Ctrl or Cmd and Z takes back the last step (20 steps), Esc is Done |
| `put_back` | Put back returns the layout as it was when arranging began | click Done or press Esc → normal | layout of this screen | Tab goes widget by widget; arrows move, Shift and arrows change the size, Delete takes off, Ctrl or Cmd and Z takes back the last step (20 steps), Esc is Done |
| `other_window` | another window saved a layout while this one arranges: the last save wins | click Done or press Esc → normal; click Put back → on | layout of this screen | Tab goes widget by widget; arrows move, Shift and arrows change the size, Delete takes off, Ctrl or Cmd and Z takes back the last step (20 steps), Esc is Done |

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
| failed | `gallery.arrange.refused`, `gallery.arrange.save_failed` |
| not connected | none: arranging moves what is already on Home: there is nothing to read or wait for |
| changed by somebody else meanwhile | `gallery.arrange.other_window` |
| no right to change | none: arranging moves what is already on Home: there is nothing to read or wait for |

### Values

| Element | Size | Padding | Gap | Radius | Colours | Type size, weight, line height | Layer | Cursor | Click area on touch | Tab | Screen reader says | Data field | Changes |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Home | – | 0 | – | – | text --night; ground --night | --text-14, --weight-400, --leading-body | – | default | not clickable | not reached | its words | fixed words | none |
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
| Take off button | width --size-touch; height --size-touch | 0 | – | --radius-round | text --cream; ground --navy; edge --space-3 solid --paper; shadow --shadow-widget | --text-20, --weight-700, --leading-body | --layer-moving | pointer | at least 44 × 44 px, 44 px high | in reading order | “Take off Your turn” | fixed words | pointer over: colours: text --cream; ground --navy-hover; edge --space-3 solid --paper; shadow --shadow-widget. pressed: colours: text --cream; ground --night; edge --space-3 solid --paper; shadow --shadow-widget. keyboard focus: outline: --space-3 solid --yellow. off: cursor: default |
| Size button | height --size-touch | 0 --space-12 | – | --radius-22 | text --cream; ground --navy; edge 0 solid transparent; shadow --shadow-widget | --text-14, --weight-700, --leading-body | --layer-moving | pointer | at least 44 × 44 px, 44 px high | in reading order | “Your turn, 2 × 2. Change to 3 × 1” | fixed words | pointer over: colours: text --cream; ground --navy-hover; edge 0 solid transparent; shadow --shadow-widget. pressed: colours: text --cream; ground --night; edge 0 solid transparent; shadow --shadow-widget. keyboard focus: outline: --space-3 solid --yellow. off: cursor: default |
| Bar while arranging | width --size-820 | --space-14 --space-16 --space-14 --space-24 | --space-10 | --radius-24 | text --night; ground --paper; shadow --shadow-panel | --text-14, --weight-400, --leading-body | --layer-panel | default | not clickable | not reached | its words | fixed words | none |
| Words of the bar | – | 0 | – | – | text --night | --text-15, --weight-400, --leading-note | – | default | not clickable | not reached | its words | fixed words | none |
| Button, quiet | min-height --size-46 | 0 --space-18 | --space-8 | --radius-14 | text --night; ground --sand; edge 0 solid transparent | --text-15, --weight-700, --leading-body | – | pointer | at least 44 × 44 px, 46 px high | in reading order | its words | fixed words | pointer over: colours: text --night; ground --sand-soft; edge 0 solid transparent; edge colour --line-field. pressed: colours: text --night; ground --line-paper; edge 0 solid transparent. keyboard focus: outline: --space-3 solid --yellow. off: colours: text --quiet; ground --sand-soft; edge 0 solid transparent, cursor: default |
| Button, main | min-height --size-46 | 0 --space-18 | --space-8 | --radius-14 | text --cream; ground --navy; edge 0 solid transparent | --text-15, --weight-700, --leading-body | – | pointer | at least 44 × 44 px, 46 px high | in reading order | its words | fixed words | pointer over: colours: text --cream; ground --navy-hover; edge 0 solid transparent. pressed: colours: text --cream; ground --night; edge 0 solid transparent. keyboard focus: outline: --space-3 solid --yellow. off: colours: text --quiet; ground --sand-soft; edge 0 solid transparent, cursor: default |
| Dock of the system, a mock | width --size-420; height --size-52 | 0 | – | --radius-14 | text --label; ground --navy | --text-13, --weight-400, --leading-body | --layer-widget | default | not clickable | not reached | its words | fixed words | none |
| Free place | width --size-140; height --size-140 | 0 | – | --radius-24 | text --night; edge --space-3 dashed --cream | --text-14, --weight-400, --leading-body | – | default | not clickable | not reached | nothing | fixed words | none |
| Where it lands | width --size-294; height --size-140 | 0 | – | --radius-24 | text --night; ground --drop; edge --space-3 dashed --yellow | --text-14, --weight-400, --leading-body | --layer-widget | default | not clickable | not reached | nothing | fixed words | none |
| Line while arranging | min-height --size-52 | --space-4 --space-8 --space-4 --space-18 | --space-10 | --radius-26 | text --cream; ground --navy; shadow --shadow-widget | --text-15, --weight-600, --leading-body | --layer-widget | default | not clickable | not reached | its words (status) | fixed words | none |
| Words of the line | – | 0 | – | – | text --cream | --text-15, --weight-600, --leading-body | – | default | not clickable | not reached | its words | fixed words | none |
