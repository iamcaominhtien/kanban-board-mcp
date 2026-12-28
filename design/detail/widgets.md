# Home: the widgets

Built by #509 (B7a) and #510 (B7b). Boards: `WgAll`, `WgRow`, `WgNone`, `WgFree`.

How to read this page: open `widgets.html` in a browser, no server or network needed; `widgets.html?state=<id>` shows one state. `README.md` says how the pages of Home fit together and what wins when two texts differ.

## Decided here

| What | Decided | The other choice, and why not |
|---|---|---|
| Loading, empty, failed | The widget keeps its size, place and name. Loading: grey bars. Empty: one sentence on paper. Failed: “Couldn’t read …” and “Try again”; 1 × 1 says “No answer.” | Take an empty widget away: the shelf would move by itself |
| An answer in “Your turn” | “Sent in 10” with Undo, then “Answered” | Ask first: two clicks for every answer |
| “Close ticket” and “Start” | One step to confirm inside the widget | A window over Home: it hides the reason |
| Long and Vietnamese text | A sentence is cut after its lines with three dots, a name after one line; the whole text is read out | Smaller letters: under 13 px they cannot be read from a chair |
| “Your turn” with no question | “Next up”, 0 to answer, 2 done today (`design/home/README.md`) | - |
| Empty words the boards do not have | New, one short sentence each, for every widget but “Your turn” (the `.empty` states). **For the owner to read** | Show an empty widget with its name only: nobody knows whether it is broken |
| Release | It is the 25th widget, 6 × 1, in “Work going on” | Part of the board head: the board of `WidgetKit` lists it as a widget |

## Before and after

New: the app has no widgets today.

<!-- made by check.mjs --write: do not edit below -->

## Part: widgets.your_turn_2x2

### States

| State | Enters by | Leaves by | Data | Keyboard |
|---|---|---|---|---|
| `loading` | Home opens and nothing was read yet | the answer arrives → normal; there is nothing to show → empty; the read fails → failed | home snapshot: questions[] | nothing to press until it is filled |
| `normal` | the data is there | the text grows long → long; the last item goes → empty; click In the URL → sent; the pointer is over an answer → hover; Tab reaches an answer → focus; a question without choices arrives → text_field; click In memory after the run ended → answer_failed | home snapshot: questions[] | Tab reaches the whole widget, then its buttons; Enter does what a click does |
| `long` | a long title, a large count or Vietnamese text arrives | the long item is done → normal | home snapshot: questions[] | Tab reaches the whole widget, then its buttons; Enter does what a click does |
| `empty` | there is nothing to show | something arrives → normal | home snapshot: questions[] | Tab reaches the whole widget, then its buttons; Enter does what a click does |
| `failed` | the read fails | click Try again → loading | home snapshot: questions[] | Try again has the focus; Enter reads again |
| `hover` | the pointer comes over an answer | the button is pressed → pressed; the pointer leaves → normal | home snapshot: questions[] | Tab reaches the whole widget, then its buttons; Enter does what a click does |
| `pressed` | an answer is held down | the pointer releases the button → sent | home snapshot: questions[] | Tab reaches the whole widget, then its buttons; Enter does what a click does |
| `focus` | Tab reaches an answer | press Enter → sent; Tab moves on → normal | home snapshot: questions[] | the first answer has the focus; Enter sends it |
| `sent` | an answer is chosen; it goes after 10 s | click Undo → normal; the 10 s are over → answered | home snapshot: questions[] | Undo has the focus |
| `answered` | the 10 s passed and the answer went | click Show the next question → normal | home snapshot: questions[] | the link has the focus |
| `answer_failed` | the answer could not be sent; why stays for 6 s | the 6 s are over → normal | home snapshot: questions[] | Tab reaches the whole widget, then its buttons; Enter does what a click does |
| `text_field` | the question has no choices | press Enter → sent | home snapshot: questions[] | Send has the focus; Enter in the field sends too |

### The seventeen kinds

| Kind | State, or why there is none |
|---|---|
| empty | `widgets.your_turn_2x2.empty` |
| loading | `widgets.your_turn_2x2.loading` |
| normal | `widgets.your_turn_2x2.normal` |
| long text | `widgets.your_turn_2x2.long` |
| Vietnamese text | `widgets.your_turn_2x2.long` |
| many | `widgets.your_turn_2x2.long` |
| too many | `widgets.your_turn_2x2.long` |
| pointer over | `widgets.your_turn_2x2.hover` |
| pressed | `widgets.your_turn_2x2.pressed` |
| keyboard focus | `widgets.your_turn_2x2.focus` |
| disabled with its reason | none: it has no control that can be off |
| at work | `widgets.your_turn_2x2.sent` |
| done | `widgets.your_turn_2x2.answered` |
| failed | `widgets.your_turn_2x2.failed` |
| not connected | none: one state for all of Home, home.board.offline: each widget keeps what it showed |
| changed by somebody else meanwhile | `widgets.your_turn_2x2.answer_failed` |
| no right to change | none: the owner of the computer may use everything on Home |

### Values

| Element | Size | Padding | Gap | Radius | Colours | Type size, weight, line height | Layer | Cursor | Click area on touch | Tab | Screen reader says | Data field | Changes |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Home | – | 0 | – | – | text --night; ground --night | --text-14, --weight-400, --leading-body | – | default | not clickable | not reached | its words | fixed words | none |
| Widget, 2x2 | width --size-294; height --size-294 | --space-15 --space-18 --space-14 | – | --radius-24 | text --night; ground --paper; shadow --shadow-widget | --text-14, --weight-400, --leading-body | --layer-widget | default | not clickable | not reached | “Your turn” | fixed words | none |
| Heading of a widget | – | 0 | --space-8 | – | text --night | --text-14, --weight-700, --leading-tight | – | default | not clickable | not reached | its words | fixed words | none |
| Loading bars | – | 0 | --space-10 | – | text --night | --text-14, --weight-400, --leading-body | – | default | not clickable | not reached | its words | fixed words | none |
| Dock of the system, a mock | width --size-420; height --size-52 | 0 | – | --radius-14 | text --label; ground --navy | --text-13, --weight-400, --leading-body | --layer-widget | default | not clickable | not reached | its words | fixed words | none |
| Whole widget, to open it | – | 0 | – | --radius-24 | text --night; ground transparent; edge 0 solid transparent | --text-14, --weight-400, --leading-body | – | pointer | at least 44 × 44 px, grows with its text | in reading order | “Open Your turn” | fixed words | pointer over: colours: text --night; ground transparent; edge 0 solid transparent; shadow inset 0 0 0 --space-3 currentColor. pressed: colours: text --night; ground transparent; edge 0 solid transparent; shadow inset 0 0 0 --space-5 currentColor. keyboard focus: outline: --space-3 solid --yellow. off: cursor: default |
| Main sentence of a widget | – | 0 | – | – | text --night | --text-26, --weight-700, --leading-big | – | default | not clickable | not reached | its words | questions[].text, done_today.length, questions[].options, questions[].answer | none |
| Small line of a widget | – | 0 | – | – | text --night | --text-13, --weight-500, --leading-body | – | default | not clickable | not reached | its words | questions[].title | none |
| Answer button | min-height --size-touch | 0 --space-12 | – | --radius-14 | text --cream; ground --navy; edge 0 solid transparent | --text-15, --weight-700, --leading-body | – | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | fixed words | pointer over: colours: text --cream; ground --navy-hover; edge 0 solid transparent. pressed: colours: text --cream; ground --night; edge 0 solid transparent. keyboard focus: outline: --space-3 solid --yellow. off: cursor: default |
| Answer button, second | min-height --size-touch | 0 --space-12 | – | --radius-14 | text --night; ground --butter-soft; edge --edge solid --night | --text-15, --weight-700, --leading-body | – | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | fixed words | pointer over: colours: text --night; ground --butter; edge --edge solid --night. pressed: colours: text --night; ground --sand; edge --edge solid --night. keyboard focus: outline: --space-3 solid --yellow. off: cursor: default |
| Big number | – | 0 | – | – | text --night | --text-58, --weight-800, --leading-num | – | default | not clickable | not reached | its words | questions.length | none |
| Link in a widget | min-height --size-touch | 0 | – | – | text --night; ground transparent; edge 0 solid transparent | --text-14, --weight-700, --leading-body | --layer-raised | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | fixed words | keyboard focus: outline: --space-3 solid --yellow. off: cursor: default |
| Field of an answer | width 100%; min-height --size-touch | 0 --space-14 | – | --radius-14 | text --night; ground --paper; edge --edge solid --line-field | --text-15, --weight-400, --leading-body | – | default | at least 44 × 44 px, 44 px high | in reading order | “Your answer” | fixed words | keyboard focus: outline: --space-3 solid --yellow |

## Part: widgets.your_turn_3x1

### States

| State | Enters by | Leaves by | Data | Keyboard |
|---|---|---|---|---|
| `loading` | Home opens and nothing was read yet | the answer arrives → normal; there is nothing to show → empty; the read fails → failed | home snapshot: questions[] | nothing to press until it is filled |
| `normal` | the data is there | the text grows long → long; the last item goes → empty | home snapshot: questions[] | Tab reaches the whole widget, then its buttons; Enter does what a click does |
| `long` | a long title, a large count or Vietnamese text arrives | the long item is done → normal | home snapshot: questions[] | Tab reaches the whole widget, then its buttons; Enter does what a click does |
| `empty` | there is nothing to show | something arrives → normal | home snapshot: questions[] | Tab reaches the whole widget, then its buttons; Enter does what a click does |
| `failed` | the read fails | click Try again → loading | home snapshot: questions[] | Try again has the focus; Enter reads again |

### The seventeen kinds

| Kind | State, or why there is none |
|---|---|
| empty | `widgets.your_turn_3x1.empty` |
| loading | `widgets.your_turn_3x1.loading` |
| normal | `widgets.your_turn_3x1.normal` |
| long text | `widgets.your_turn_3x1.long` |
| Vietnamese text | `widgets.your_turn_3x1.long` |
| many | `widgets.your_turn_3x1.long` |
| too many | `widgets.your_turn_3x1.long` |
| pointer over | none: its look is in the Values table, column Changes, measured from desk.css |
| pressed | none: its look is in the Values table, column Changes, measured from desk.css |
| keyboard focus | `widgets.your_turn_3x1.failed` |
| disabled with its reason | none: it has no control that can be off |
| at work | none: it reports what the board knows and starts nothing |
| done | none: nothing is finished from here |
| failed | `widgets.your_turn_3x1.failed` |
| not connected | none: one state for all of Home, home.board.offline: each widget keeps what it showed |
| changed by somebody else meanwhile | none: the next read draws it anew, with no state of its own |
| no right to change | none: the owner of the computer may use everything on Home |

### Values

| Element | Size | Padding | Gap | Radius | Colours | Type size, weight, line height | Layer | Cursor | Click area on touch | Tab | Screen reader says | Data field | Changes |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Home | – | 0 | – | – | text --night; ground --night | --text-14, --weight-400, --leading-body | – | default | not clickable | not reached | its words | fixed words | none |
| Widget, 3x1 | width --size-448; height --size-140 | --space-15 --space-18 --space-14 | – | --radius-24 | text --night; ground --paper; shadow --shadow-widget | --text-14, --weight-400, --leading-body | --layer-widget | default | not clickable | not reached | “Your turn” | fixed words | none |
| Heading of a widget | – | 0 | --space-8 | – | text --night | --text-14, --weight-700, --leading-tight | – | default | not clickable | not reached | its words | fixed words | none |
| Loading bars | – | 0 | --space-10 | – | text --night | --text-14, --weight-400, --leading-body | – | default | not clickable | not reached | its words | fixed words | none |
| Dock of the system, a mock | width --size-420; height --size-52 | 0 | – | --radius-14 | text --label; ground --navy | --text-13, --weight-400, --leading-body | --layer-widget | default | not clickable | not reached | its words | fixed words | none |
| Whole widget, to open it | – | 0 | – | --radius-24 | text --night; ground transparent; edge 0 solid transparent | --text-14, --weight-400, --leading-body | – | pointer | at least 44 × 44 px, grows with its text | in reading order | “Open Your turn” | fixed words | pointer over: colours: text --night; ground transparent; edge 0 solid transparent; shadow inset 0 0 0 --space-3 currentColor. pressed: colours: text --night; ground transparent; edge 0 solid transparent; shadow inset 0 0 0 --space-5 currentColor. keyboard focus: outline: --space-3 solid --yellow. off: cursor: default |
| Main sentence of a widget | – | 0 | – | – | text --night | --text-17, --weight-700, --leading-big | – | default | not clickable | not reached | its words | questions[].text, done_today.length | none |
| Answer button | min-height --size-touch | 0 --space-12 | – | --radius-14 | text --cream; ground --navy; edge 0 solid transparent | --text-15, --weight-700, --leading-body | – | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | fixed words | pointer over: colours: text --cream; ground --navy-hover; edge 0 solid transparent. pressed: colours: text --cream; ground --night; edge 0 solid transparent. keyboard focus: outline: --space-3 solid --yellow. off: cursor: default |
| Answer button, second | min-height --size-touch | 0 --space-12 | – | --radius-14 | text --night; ground --butter-soft; edge --edge solid --night | --text-15, --weight-700, --leading-body | – | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | fixed words | pointer over: colours: text --night; ground --butter; edge --edge solid --night. pressed: colours: text --night; ground --sand; edge --edge solid --night. keyboard focus: outline: --space-3 solid --yellow. off: cursor: default |
| Small line of a widget | – | 0 | – | – | text --night | --text-13, --weight-500, --leading-body | – | default | not clickable | not reached | its words | fixed words | none |
| Link in a widget | min-height --size-touch | 0 | – | – | text --night; ground transparent; edge 0 solid transparent | --text-14, --weight-700, --leading-body | --layer-raised | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | fixed words | keyboard focus: outline: --space-3 solid --yellow. off: cursor: default |

## Part: widgets.your_turn_1x1

### States

| State | Enters by | Leaves by | Data | Keyboard |
|---|---|---|---|---|
| `loading` | Home opens and nothing was read yet | the answer arrives → normal; there is nothing to show → empty; the read fails → failed | home snapshot: questions[] | nothing to press until it is filled |
| `normal` | the data is there | the text grows long → long; the last item goes → empty | home snapshot: questions[] | Tab reaches the whole widget, then its buttons; Enter does what a click does |
| `long` | a long title, a large count or Vietnamese text arrives | the long item is done → normal | home snapshot: questions[] | Tab reaches the whole widget, then its buttons; Enter does what a click does |
| `empty` | there is nothing to show | something arrives → normal | home snapshot: questions[] | Tab reaches the whole widget, then its buttons; Enter does what a click does |
| `failed` | the read fails | click Try again → loading | home snapshot: questions[] | Try again has the focus; Enter reads again |

### The seventeen kinds

| Kind | State, or why there is none |
|---|---|
| empty | `widgets.your_turn_1x1.empty` |
| loading | `widgets.your_turn_1x1.loading` |
| normal | `widgets.your_turn_1x1.normal` |
| long text | `widgets.your_turn_1x1.long` |
| Vietnamese text | `widgets.your_turn_1x1.long` |
| many | `widgets.your_turn_1x1.long` |
| too many | `widgets.your_turn_1x1.long` |
| pointer over | none: its look is in the Values table, column Changes, measured from desk.css |
| pressed | none: its look is in the Values table, column Changes, measured from desk.css |
| keyboard focus | `widgets.your_turn_1x1.failed` |
| disabled with its reason | none: it has no control that can be off |
| at work | none: it reports what the board knows and starts nothing |
| done | none: nothing is finished from here |
| failed | `widgets.your_turn_1x1.failed` |
| not connected | none: one state for all of Home, home.board.offline: each widget keeps what it showed |
| changed by somebody else meanwhile | none: the next read draws it anew, with no state of its own |
| no right to change | none: the owner of the computer may use everything on Home |

### Values

| Element | Size | Padding | Gap | Radius | Colours | Type size, weight, line height | Layer | Cursor | Click area on touch | Tab | Screen reader says | Data field | Changes |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Home | – | 0 | – | – | text --night; ground --night | --text-14, --weight-400, --leading-body | – | default | not clickable | not reached | its words | fixed words | none |
| Widget, 1x1 | width --size-140; height --size-140 | --space-15 --space-18 --space-14 | – | --radius-24 | text --night; ground --paper; shadow --shadow-widget | --text-14, --weight-400, --leading-body | --layer-widget | default | not clickable | not reached | “Your turn” | fixed words | none |
| Heading of a widget | – | 0 | --space-8 | – | text --night | --text-14, --weight-700, --leading-tight | – | default | not clickable | not reached | its words | fixed words | none |
| Loading bars | – | 0 | --space-10 | – | text --night | --text-14, --weight-400, --leading-body | – | default | not clickable | not reached | its words | fixed words | none |
| Dock of the system, a mock | width --size-420; height --size-52 | 0 | – | --radius-14 | text --label; ground --navy | --text-13, --weight-400, --leading-body | --layer-widget | default | not clickable | not reached | its words | fixed words | none |
| Whole widget, to open it | – | 0 | – | --radius-24 | text --night; ground transparent; edge 0 solid transparent | --text-14, --weight-400, --leading-body | – | pointer | at least 44 × 44 px, grows with its text | in reading order | “Open Your turn” | fixed words | pointer over: colours: text --night; ground transparent; edge 0 solid transparent; shadow inset 0 0 0 --space-3 currentColor. pressed: colours: text --night; ground transparent; edge 0 solid transparent; shadow inset 0 0 0 --space-5 currentColor. keyboard focus: outline: --space-3 solid --yellow. off: cursor: default |
| Big number | – | 0 | – | – | text --night | --text-44, --weight-800, --leading-num | – | default | not clickable | not reached | its words | questions.length | none |
| Main sentence of a widget | – | 0 | – | – | text --night | --text-17, --weight-700, --leading-big | – | default | not clickable | not reached | its words | fixed words | none |
| Small line of a widget | – | 0 | – | – | text --night | --text-12, --weight-500, --leading-body | – | default | not clickable | not reached | its words | fixed words | none |
| Link in a widget | min-height --size-touch | 0 | – | – | text --night; ground transparent; edge 0 solid transparent | --text-14, --weight-700, --leading-body | --layer-raised | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | fixed words | keyboard focus: outline: --space-3 solid --yellow. off: cursor: default |

## Part: widgets.review_1x1

### States

| State | Enters by | Leaves by | Data | Keyboard |
|---|---|---|---|---|
| `loading` | Home opens and nothing was read yet | the answer arrives → normal; there is nothing to show → empty; the read fails → failed | home snapshot: review | nothing to press until it is filled |
| `normal` | the data is there | the text grows long → long; the last item goes → empty | home snapshot: review | Tab reaches the whole widget, then its buttons; Enter does what a click does |
| `long` | a long title, a large count or Vietnamese text arrives | the long item is done → normal | home snapshot: review | Tab reaches the whole widget, then its buttons; Enter does what a click does |
| `empty` | there is nothing to show | something arrives → normal | home snapshot: review | Tab reaches the whole widget, then its buttons; Enter does what a click does |
| `failed` | the read fails | click Try again → loading | home snapshot: review | Try again has the focus; Enter reads again |

### The seventeen kinds

| Kind | State, or why there is none |
|---|---|
| empty | `widgets.review_1x1.empty` |
| loading | `widgets.review_1x1.loading` |
| normal | `widgets.review_1x1.normal` |
| long text | `widgets.review_1x1.long` |
| Vietnamese text | `widgets.review_1x1.long` |
| many | `widgets.review_1x1.long` |
| too many | `widgets.review_1x1.long` |
| pointer over | none: its look is in the Values table, column Changes, measured from desk.css |
| pressed | none: its look is in the Values table, column Changes, measured from desk.css |
| keyboard focus | `widgets.review_1x1.failed` |
| disabled with its reason | none: it has no control that can be off |
| at work | none: it reports what the board knows and starts nothing |
| done | none: nothing is finished from here |
| failed | `widgets.review_1x1.failed` |
| not connected | none: one state for all of Home, home.board.offline: each widget keeps what it showed |
| changed by somebody else meanwhile | none: the next read draws it anew, with no state of its own |
| no right to change | none: the owner of the computer may use everything on Home |

### Values

| Element | Size | Padding | Gap | Radius | Colours | Type size, weight, line height | Layer | Cursor | Click area on touch | Tab | Screen reader says | Data field | Changes |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Home | – | 0 | – | – | text --night; ground --night | --text-14, --weight-400, --leading-body | – | default | not clickable | not reached | its words | fixed words | none |
| Widget, 1x1 | width --size-140; height --size-140 | --space-15 --space-18 --space-14 | – | --radius-24 | text --night; ground --paper; shadow --shadow-widget | --text-14, --weight-400, --leading-body | --layer-widget | default | not clickable | not reached | “Review” | fixed words | none |
| Heading of a widget | – | 0 | --space-8 | – | text --night | --text-14, --weight-700, --leading-tight | – | default | not clickable | not reached | its words | fixed words | none |
| Loading bars | – | 0 | --space-10 | – | text --night | --text-14, --weight-400, --leading-body | – | default | not clickable | not reached | its words | fixed words | none |
| Dock of the system, a mock | width --size-420; height --size-52 | 0 | – | --radius-14 | text --label; ground --navy | --text-13, --weight-400, --leading-body | --layer-widget | default | not clickable | not reached | its words | fixed words | none |
| Whole widget, to open it | – | 0 | – | --radius-24 | text --night; ground transparent; edge 0 solid transparent | --text-14, --weight-400, --leading-body | – | pointer | at least 44 × 44 px, grows with its text | in reading order | “Open Review” | fixed words | pointer over: colours: text --night; ground transparent; edge 0 solid transparent; shadow inset 0 0 0 --space-3 currentColor. pressed: colours: text --night; ground transparent; edge 0 solid transparent; shadow inset 0 0 0 --space-5 currentColor. keyboard focus: outline: --space-3 solid --yellow. off: cursor: default |
| Big number | – | 0 | – | – | text --night | --text-44, --weight-800, --leading-num | – | default | not clickable | not reached | its words | reviews.length | none |
| Main sentence of a widget | – | 0 | – | – | text --night | --text-17, --weight-700, --leading-big | – | default | not clickable | not reached | its words | fixed words | none |
| Small line of a widget | – | 0 | – | – | text --night | --text-12, --weight-500, --leading-body | – | default | not clickable | not reached | its words | fixed words | none |
| Link in a widget | min-height --size-touch | 0 | – | – | text --night; ground transparent; edge 0 solid transparent | --text-14, --weight-700, --leading-body | --layer-raised | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | fixed words | keyboard focus: outline: --space-3 solid --yellow. off: cursor: default |

## Part: widgets.review_2x1

### States

| State | Enters by | Leaves by | Data | Keyboard |
|---|---|---|---|---|
| `loading` | Home opens and nothing was read yet | the answer arrives → normal; there is nothing to show → empty; the read fails → failed | home snapshot: review | nothing to press until it is filled |
| `normal` | the data is there | the text grows long → long; the last item goes → empty | home snapshot: review | Tab reaches the whole widget, then its buttons; Enter does what a click does |
| `long` | a long title, a large count or Vietnamese text arrives | the long item is done → normal | home snapshot: review | Tab reaches the whole widget, then its buttons; Enter does what a click does |
| `empty` | there is nothing to show | something arrives → normal | home snapshot: review | Tab reaches the whole widget, then its buttons; Enter does what a click does |
| `failed` | the read fails | click Try again → loading | home snapshot: review | Try again has the focus; Enter reads again |

### The seventeen kinds

| Kind | State, or why there is none |
|---|---|
| empty | `widgets.review_2x1.empty` |
| loading | `widgets.review_2x1.loading` |
| normal | `widgets.review_2x1.normal` |
| long text | `widgets.review_2x1.long` |
| Vietnamese text | `widgets.review_2x1.long` |
| many | `widgets.review_2x1.long` |
| too many | `widgets.review_2x1.long` |
| pointer over | none: its look is in the Values table, column Changes, measured from desk.css |
| pressed | none: its look is in the Values table, column Changes, measured from desk.css |
| keyboard focus | `widgets.review_2x1.failed` |
| disabled with its reason | none: it has no control that can be off |
| at work | none: it reports what the board knows and starts nothing |
| done | none: nothing is finished from here |
| failed | `widgets.review_2x1.failed` |
| not connected | none: one state for all of Home, home.board.offline: each widget keeps what it showed |
| changed by somebody else meanwhile | none: the next read draws it anew, with no state of its own |
| no right to change | none: the owner of the computer may use everything on Home |

### Values

| Element | Size | Padding | Gap | Radius | Colours | Type size, weight, line height | Layer | Cursor | Click area on touch | Tab | Screen reader says | Data field | Changes |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Home | – | 0 | – | – | text --night; ground --night | --text-14, --weight-400, --leading-body | – | default | not clickable | not reached | its words | fixed words | none |
| Widget, 2x1 | width --size-294; height --size-140 | --space-15 --space-18 --space-14 | – | --radius-24 | text --night; ground --paper; shadow --shadow-widget | --text-14, --weight-400, --leading-body | --layer-widget | default | not clickable | not reached | “Review” | fixed words | none |
| Heading of a widget | – | 0 | --space-8 | – | text --night | --text-14, --weight-700, --leading-tight | – | default | not clickable | not reached | its words | fixed words | none |
| Loading bars | – | 0 | --space-10 | – | text --night | --text-14, --weight-400, --leading-body | – | default | not clickable | not reached | its words | fixed words | none |
| Dock of the system, a mock | width --size-420; height --size-52 | 0 | – | --radius-14 | text --label; ground --navy | --text-13, --weight-400, --leading-body | --layer-widget | default | not clickable | not reached | its words | fixed words | none |
| Whole widget, to open it | – | 0 | – | --radius-24 | text --night; ground transparent; edge 0 solid transparent | --text-14, --weight-400, --leading-body | – | pointer | at least 44 × 44 px, grows with its text | in reading order | “Open Review” | fixed words | pointer over: colours: text --night; ground transparent; edge 0 solid transparent; shadow inset 0 0 0 --space-3 currentColor. pressed: colours: text --night; ground transparent; edge 0 solid transparent; shadow inset 0 0 0 --space-5 currentColor. keyboard focus: outline: --space-3 solid --yellow. off: cursor: default |
| Main sentence of a widget | – | 0 | – | – | text --night | --text-20, --weight-700, --leading-big | – | default | not clickable | not reached | its words | reviews.length, reviews[].title | none |
| Small line of a widget | – | 0 | – | – | text --night | --text-13, --weight-500, --leading-body | – | default | not clickable | not reached | its words | reviews[].key, reviews.length | none |
| Link in a widget | min-height --size-touch | 0 | – | – | text --night; ground transparent; edge 0 solid transparent | --text-14, --weight-700, --leading-body | --layer-raised | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | fixed words | keyboard focus: outline: --space-3 solid --yellow. off: cursor: default |

## Part: widgets.overdue_1x1

### States

| State | Enters by | Leaves by | Data | Keyboard |
|---|---|---|---|---|
| `loading` | Home opens and nothing was read yet | the answer arrives → normal; there is nothing to show → empty; the read fails → failed | home snapshot: overdue | nothing to press until it is filled |
| `normal` | the data is there | the text grows long → long; the last item goes → empty | home snapshot: overdue | Tab reaches the whole widget, then its buttons; Enter does what a click does |
| `long` | a long title, a large count or Vietnamese text arrives | the long item is done → normal | home snapshot: overdue | Tab reaches the whole widget, then its buttons; Enter does what a click does |
| `empty` | there is nothing to show | something arrives → normal | home snapshot: overdue | Tab reaches the whole widget, then its buttons; Enter does what a click does |
| `failed` | the read fails | click Try again → loading | home snapshot: overdue | Try again has the focus; Enter reads again |

### The seventeen kinds

| Kind | State, or why there is none |
|---|---|
| empty | `widgets.overdue_1x1.empty` |
| loading | `widgets.overdue_1x1.loading` |
| normal | `widgets.overdue_1x1.normal` |
| long text | `widgets.overdue_1x1.long` |
| Vietnamese text | `widgets.overdue_1x1.long` |
| many | `widgets.overdue_1x1.long` |
| too many | `widgets.overdue_1x1.long` |
| pointer over | none: its look is in the Values table, column Changes, measured from desk.css |
| pressed | none: its look is in the Values table, column Changes, measured from desk.css |
| keyboard focus | `widgets.overdue_1x1.failed` |
| disabled with its reason | none: it has no control that can be off |
| at work | none: it reports what the board knows and starts nothing |
| done | none: nothing is finished from here |
| failed | `widgets.overdue_1x1.failed` |
| not connected | none: one state for all of Home, home.board.offline: each widget keeps what it showed |
| changed by somebody else meanwhile | none: the next read draws it anew, with no state of its own |
| no right to change | none: the owner of the computer may use everything on Home |

### Values

| Element | Size | Padding | Gap | Radius | Colours | Type size, weight, line height | Layer | Cursor | Click area on touch | Tab | Screen reader says | Data field | Changes |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Home | – | 0 | – | – | text --night; ground --night | --text-14, --weight-400, --leading-body | – | default | not clickable | not reached | its words | fixed words | none |
| Widget, 1x1 | width --size-140; height --size-140 | --space-15 --space-18 --space-14 | – | --radius-24 | text --night; ground --paper; shadow --shadow-widget | --text-14, --weight-400, --leading-body | --layer-widget | default | not clickable | not reached | “Overdue” | fixed words | none |
| Heading of a widget | – | 0 | --space-8 | – | text --night | --text-14, --weight-700, --leading-tight | – | default | not clickable | not reached | its words | fixed words | none |
| Loading bars | – | 0 | --space-10 | – | text --night | --text-14, --weight-400, --leading-body | – | default | not clickable | not reached | its words | fixed words | none |
| Dock of the system, a mock | width --size-420; height --size-52 | 0 | – | --radius-14 | text --label; ground --navy | --text-13, --weight-400, --leading-body | --layer-widget | default | not clickable | not reached | its words | fixed words | none |
| Whole widget, to open it | – | 0 | – | --radius-24 | text --night; ground transparent; edge 0 solid transparent | --text-14, --weight-400, --leading-body | – | pointer | at least 44 × 44 px, grows with its text | in reading order | “Open Overdue” | fixed words | pointer over: colours: text --night; ground transparent; edge 0 solid transparent; shadow inset 0 0 0 --space-3 currentColor. pressed: colours: text --night; ground transparent; edge 0 solid transparent; shadow inset 0 0 0 --space-5 currentColor. keyboard focus: outline: --space-3 solid --yellow. off: cursor: default |
| Big number | – | 0 | – | – | text --night | --text-44, --weight-800, --leading-num | – | default | not clickable | not reached | its words | overdue.length | none |
| Main sentence of a widget | – | 0 | – | – | text --night | --text-17, --weight-700, --leading-big | – | default | not clickable | not reached | its words | fixed words | none |
| Small line of a widget | – | 0 | – | – | text --night | --text-12, --weight-500, --leading-body | – | default | not clickable | not reached | its words | overdue[].due | none |
| Link in a widget | min-height --size-touch | 0 | – | – | text --night; ground transparent; edge 0 solid transparent | --text-14, --weight-700, --leading-body | --layer-raised | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | fixed words | keyboard focus: outline: --space-3 solid --yellow. off: cursor: default |

## Part: widgets.next_up_2x1

### States

| State | Enters by | Leaves by | Data | Keyboard |
|---|---|---|---|---|
| `loading` | Home opens and nothing was read yet | the answer arrives → normal; there is nothing to show → empty; the read fails → failed | home snapshot: next_up | nothing to press until it is filled |
| `normal` | the data is there | the text grows long → long; the last item goes → empty; click Start with Frontend team → confirm; the team is deleted → no_team | home snapshot: next_up | Tab reaches the whole widget, then its buttons; Enter does what a click does |
| `long` | a long title, a large count or Vietnamese text arrives | the long item is done → normal | home snapshot: next_up | Tab reaches the whole widget, then its buttons; Enter does what a click does |
| `empty` | there is nothing to show | something arrives → normal | home snapshot: next_up | Tab reaches the whole widget, then its buttons; Enter does what a click does |
| `failed` | the read fails | click Try again → loading | home snapshot: next_up | Try again has the focus; Enter reads again |
| `confirm` | Start is clicked: it asks first | click Start → started; click Not now → normal | home snapshot: next_up | Start has the focus |
| `started` | Start is clicked in the question | the next ticket comes up → normal | home snapshot: next_up | Tab reaches the whole widget, then its buttons; Enter does what a click does |
| `no_team` | no team can take the ticket | a team is set up → normal | home snapshot: next_up | Tab reaches the whole widget, then its buttons; Enter does what a click does |

### The seventeen kinds

| Kind | State, or why there is none |
|---|---|
| empty | `widgets.next_up_2x1.empty` |
| loading | `widgets.next_up_2x1.loading` |
| normal | `widgets.next_up_2x1.normal` |
| long text | `widgets.next_up_2x1.long` |
| Vietnamese text | `widgets.next_up_2x1.long` |
| many | `widgets.next_up_2x1.long` |
| too many | `widgets.next_up_2x1.long` |
| pointer over | none: its look is in the Values table, column Changes, measured from desk.css |
| pressed | none: its look is in the Values table, column Changes, measured from desk.css |
| keyboard focus | `widgets.next_up_2x1.failed` |
| disabled with its reason | `widgets.next_up_2x1.no_team` |
| at work | none: it reports what the board knows and starts nothing |
| done | `widgets.next_up_2x1.started` |
| failed | `widgets.next_up_2x1.failed` |
| not connected | none: one state for all of Home, home.board.offline: each widget keeps what it showed |
| changed by somebody else meanwhile | none: the next read draws it anew, with no state of its own |
| no right to change | none: the owner of the computer may use everything on Home |

### Values

| Element | Size | Padding | Gap | Radius | Colours | Type size, weight, line height | Layer | Cursor | Click area on touch | Tab | Screen reader says | Data field | Changes |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Home | – | 0 | – | – | text --night; ground --night | --text-14, --weight-400, --leading-body | – | default | not clickable | not reached | its words | fixed words | none |
| Widget, 2x1 | width --size-294; height --size-140 | --space-15 --space-18 --space-14 | – | --radius-24 | text --night; ground --paper; shadow --shadow-widget | --text-14, --weight-400, --leading-body | --layer-widget | default | not clickable | not reached | “Next up” | fixed words | none |
| Heading of a widget | – | 0 | --space-8 | – | text --night | --text-14, --weight-700, --leading-tight | – | default | not clickable | not reached | its words | fixed words | none |
| Loading bars | – | 0 | --space-10 | – | text --night | --text-14, --weight-400, --leading-body | – | default | not clickable | not reached | its words | fixed words | none |
| Dock of the system, a mock | width --size-420; height --size-52 | 0 | – | --radius-14 | text --label; ground --navy | --text-13, --weight-400, --leading-body | --layer-widget | default | not clickable | not reached | its words | fixed words | none |
| Whole widget, to open it | – | 0 | – | --radius-24 | text --night; ground transparent; edge 0 solid transparent | --text-14, --weight-400, --leading-body | – | pointer | at least 44 × 44 px, grows with its text | in reading order | “Open Next up” | fixed words | pointer over: colours: text --night; ground transparent; edge 0 solid transparent; shadow inset 0 0 0 --space-3 currentColor. pressed: colours: text --night; ground transparent; edge 0 solid transparent; shadow inset 0 0 0 --space-5 currentColor. keyboard focus: outline: --space-3 solid --yellow. off: cursor: default |
| Main sentence of a widget | – | 0 | – | – | text --night | --text-20, --weight-700, --leading-big | – | default | not clickable | not reached | its words | next_up.title | none |
| Small line of a widget | – | 0 | – | – | text --night | --text-13, --weight-500, --leading-body | – | default | not clickable | not reached | its words | next_up.why | none |
| Link in a widget | min-height --size-touch | 0 | – | – | text --night; ground transparent; edge 0 solid transparent | --text-14, --weight-700, --leading-body | --layer-raised | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | fixed words | keyboard focus: outline: --space-3 solid --yellow. off: cursor: default |
| Answer button | min-height --size-touch | 0 --space-12 | – | --radius-14 | text --cream; ground --navy; edge 0 solid transparent | --text-15, --weight-700, --leading-body | – | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | fixed words | pointer over: colours: text --cream; ground --navy-hover; edge 0 solid transparent. pressed: colours: text --cream; ground --night; edge 0 solid transparent. keyboard focus: outline: --space-3 solid --yellow. off: cursor: default |
| Answer button, second | min-height --size-touch | 0 --space-12 | – | --radius-14 | text --night; ground --butter-soft; edge --edge solid --night | --text-15, --weight-700, --leading-body | – | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | fixed words | pointer over: colours: text --night; ground --butter; edge --edge solid --night. pressed: colours: text --night; ground --sand; edge --edge solid --night. keyboard focus: outline: --space-3 solid --yellow. off: cursor: default |

## Part: widgets.ready_to_close_2x1

### States

| State | Enters by | Leaves by | Data | Keyboard |
|---|---|---|---|---|
| `loading` | Home opens and nothing was read yet | the answer arrives → normal; there is nothing to show → empty; the read fails → failed | home snapshot: ready_to_close | nothing to press until it is filled |
| `normal` | the data is there | the text grows long → long; the last item goes → empty; click Close ticket → confirm; the pointer is over Close ticket → hover; Tab reaches Close ticket → focus | home snapshot: ready_to_close | Tab reaches the whole widget, then its buttons; Enter does what a click does |
| `long` | a long title, a large count or Vietnamese text arrives | the long item is done → normal | home snapshot: ready_to_close | Tab reaches the whole widget, then its buttons; Enter does what a click does |
| `empty` | there is nothing to show | something arrives → normal | home snapshot: ready_to_close | Tab reaches the whole widget, then its buttons; Enter does what a click does |
| `failed` | the read fails | click Try again → loading | home snapshot: ready_to_close | Try again has the focus; Enter reads again |
| `hover` | the pointer comes over Close ticket | the link is pressed → pressed; the pointer leaves → normal | home snapshot: ready_to_close | Tab reaches the whole widget, then its buttons; Enter does what a click does |
| `pressed` | Close ticket is held down | the pointer releases the link → confirm | home snapshot: ready_to_close | Tab reaches the whole widget, then its buttons; Enter does what a click does |
| `focus` | Tab reaches Close ticket | press Enter → confirm; Tab moves on → normal | home snapshot: ready_to_close | Close ticket has the focus; Enter asks |
| `confirm` | Close ticket is clicked: it asks first | click Close → closed; click Keep → normal | home snapshot: ready_to_close | Close has the focus |
| `closed` | Close is clicked | another ticket is finished → normal | home snapshot: ready_to_close | Tab reaches the whole widget, then its buttons; Enter does what a click does |

### The seventeen kinds

| Kind | State, or why there is none |
|---|---|
| empty | `widgets.ready_to_close_2x1.empty` |
| loading | `widgets.ready_to_close_2x1.loading` |
| normal | `widgets.ready_to_close_2x1.normal` |
| long text | `widgets.ready_to_close_2x1.long` |
| Vietnamese text | `widgets.ready_to_close_2x1.long` |
| many | `widgets.ready_to_close_2x1.long` |
| too many | `widgets.ready_to_close_2x1.long` |
| pointer over | `widgets.ready_to_close_2x1.hover` |
| pressed | `widgets.ready_to_close_2x1.pressed` |
| keyboard focus | `widgets.ready_to_close_2x1.focus` |
| disabled with its reason | none: it has no control that can be off |
| at work | none: it reports what the board knows and starts nothing |
| done | `widgets.ready_to_close_2x1.closed` |
| failed | `widgets.ready_to_close_2x1.failed` |
| not connected | none: one state for all of Home, home.board.offline: each widget keeps what it showed |
| changed by somebody else meanwhile | none: the next read draws it anew, with no state of its own |
| no right to change | none: the owner of the computer may use everything on Home |

### Values

| Element | Size | Padding | Gap | Radius | Colours | Type size, weight, line height | Layer | Cursor | Click area on touch | Tab | Screen reader says | Data field | Changes |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Home | – | 0 | – | – | text --night; ground --night | --text-14, --weight-400, --leading-body | – | default | not clickable | not reached | its words | fixed words | none |
| Widget, 2x1 | width --size-294; height --size-140 | --space-15 --space-18 --space-14 | – | --radius-24 | text --night; ground --paper; shadow --shadow-widget | --text-14, --weight-400, --leading-body | --layer-widget | default | not clickable | not reached | “Ready to close” | fixed words | none |
| Heading of a widget | – | 0 | --space-8 | – | text --night | --text-14, --weight-700, --leading-tight | – | default | not clickable | not reached | its words | fixed words | none |
| Loading bars | – | 0 | --space-10 | – | text --night | --text-14, --weight-400, --leading-body | – | default | not clickable | not reached | its words | fixed words | none |
| Dock of the system, a mock | width --size-420; height --size-52 | 0 | – | --radius-14 | text --label; ground --navy | --text-13, --weight-400, --leading-body | --layer-widget | default | not clickable | not reached | its words | fixed words | none |
| Whole widget, to open it | – | 0 | – | --radius-24 | text --night; ground transparent; edge 0 solid transparent | --text-14, --weight-400, --leading-body | – | pointer | at least 44 × 44 px, grows with its text | in reading order | “Open Ready to close” | fixed words | pointer over: colours: text --night; ground transparent; edge 0 solid transparent; shadow inset 0 0 0 --space-3 currentColor. pressed: colours: text --night; ground transparent; edge 0 solid transparent; shadow inset 0 0 0 --space-5 currentColor. keyboard focus: outline: --space-3 solid --yellow. off: cursor: default |
| Main sentence of a widget | – | 0 | – | – | text --night | --text-20, --weight-700, --leading-big | – | default | not clickable | not reached | its words | ready_to_close.title | none |
| Small line of a widget | – | 0 | – | – | text --night | --text-13, --weight-500, --leading-body | – | default | not clickable | not reached | its words | ready_to_close.checks | none |
| Link in a widget | min-height --size-touch | 0 | – | – | text --night; ground transparent; edge 0 solid transparent | --text-14, --weight-700, --leading-body | --layer-raised | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | fixed words | keyboard focus: outline: --space-3 solid --yellow. off: cursor: default |
| Answer button | min-height --size-touch | 0 --space-12 | – | --radius-14 | text --cream; ground --navy; edge 0 solid transparent | --text-15, --weight-700, --leading-body | – | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | fixed words | pointer over: colours: text --cream; ground --navy-hover; edge 0 solid transparent. pressed: colours: text --cream; ground --night; edge 0 solid transparent. keyboard focus: outline: --space-3 solid --yellow. off: cursor: default |
| Answer button, second | min-height --size-touch | 0 --space-12 | – | --radius-14 | text --night; ground --butter-soft; edge --edge solid --night | --text-15, --weight-700, --leading-body | – | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | fixed words | pointer over: colours: text --night; ground --butter; edge --edge solid --night. pressed: colours: text --night; ground --sand; edge --edge solid --night. keyboard focus: outline: --space-3 solid --yellow. off: cursor: default |

## Part: widgets.away_2x1

### States

| State | Enters by | Leaves by | Data | Keyboard |
|---|---|---|---|---|
| `loading` | Home opens and nothing was read yet | the answer arrives → normal; there is nothing to show → empty; the read fails → failed | home snapshot: away | nothing to press until it is filled |
| `normal` | the data is there | the text grows long → long; the last item goes → empty | home snapshot: away | Tab reaches the whole widget, then its buttons; Enter does what a click does |
| `long` | a long title, a large count or Vietnamese text arrives | the long item is done → normal | home snapshot: away | Tab reaches the whole widget, then its buttons; Enter does what a click does |
| `empty` | there is nothing to show | something arrives → normal | home snapshot: away | Tab reaches the whole widget, then its buttons; Enter does what a click does |
| `failed` | the read fails | click Try again → loading | home snapshot: away | Try again has the focus; Enter reads again |

### The seventeen kinds

| Kind | State, or why there is none |
|---|---|
| empty | `widgets.away_2x1.empty` |
| loading | `widgets.away_2x1.loading` |
| normal | `widgets.away_2x1.normal` |
| long text | `widgets.away_2x1.long` |
| Vietnamese text | `widgets.away_2x1.long` |
| many | `widgets.away_2x1.long` |
| too many | `widgets.away_2x1.long` |
| pointer over | none: its look is in the Values table, column Changes, measured from desk.css |
| pressed | none: its look is in the Values table, column Changes, measured from desk.css |
| keyboard focus | `widgets.away_2x1.failed` |
| disabled with its reason | none: it has no control that can be off |
| at work | none: it reports what the board knows and starts nothing |
| done | none: nothing is finished from here |
| failed | `widgets.away_2x1.failed` |
| not connected | none: one state for all of Home, home.board.offline: each widget keeps what it showed |
| changed by somebody else meanwhile | none: the next read draws it anew, with no state of its own |
| no right to change | none: the owner of the computer may use everything on Home |

### Values

| Element | Size | Padding | Gap | Radius | Colours | Type size, weight, line height | Layer | Cursor | Click area on touch | Tab | Screen reader says | Data field | Changes |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Home | – | 0 | – | – | text --night; ground --night | --text-14, --weight-400, --leading-body | – | default | not clickable | not reached | its words | fixed words | none |
| Widget, 2x1 | width --size-294; height --size-140 | --space-15 --space-18 --space-14 | – | --radius-24 | text --night; ground --paper; shadow --shadow-widget | --text-14, --weight-400, --leading-body | --layer-widget | default | not clickable | not reached | “While you were away” | fixed words | none |
| Heading of a widget | – | 0 | --space-8 | – | text --night | --text-14, --weight-700, --leading-tight | – | default | not clickable | not reached | its words | fixed words | none |
| Loading bars | – | 0 | --space-10 | – | text --night | --text-14, --weight-400, --leading-body | – | default | not clickable | not reached | its words | fixed words | none |
| Dock of the system, a mock | width --size-420; height --size-52 | 0 | – | --radius-14 | text --label; ground --navy | --text-13, --weight-400, --leading-body | --layer-widget | default | not clickable | not reached | its words | fixed words | none |
| Whole widget, to open it | – | 0 | – | --radius-24 | text --night; ground transparent; edge 0 solid transparent | --text-14, --weight-400, --leading-body | – | pointer | at least 44 × 44 px, grows with its text | in reading order | “Open While you were away” | fixed words | pointer over: colours: text --night; ground transparent; edge 0 solid transparent; shadow inset 0 0 0 --space-3 currentColor. pressed: colours: text --night; ground transparent; edge 0 solid transparent; shadow inset 0 0 0 --space-5 currentColor. keyboard focus: outline: --space-3 solid --yellow. off: cursor: default |
| Main sentence of a widget | – | 0 | – | – | text --night | --text-20, --weight-700, --leading-big | – | default | not clickable | not reached | its words | away.moved, away.questions, away.failed | none |
| Small line of a widget | – | 0 | – | – | text --night | --text-13, --weight-500, --leading-body | – | default | not clickable | not reached | its words | fixed words | none |
| Link in a widget | min-height --size-touch | 0 | – | – | text --night; ground transparent; edge 0 solid transparent | --text-14, --weight-700, --leading-body | --layer-raised | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | fixed words | keyboard focus: outline: --space-3 solid --yellow. off: cursor: default |

## Part: widgets.waiting_on_2x1

### States

| State | Enters by | Leaves by | Data | Keyboard |
|---|---|---|---|---|
| `loading` | Home opens and nothing was read yet | the answer arrives → normal; there is nothing to show → empty; the read fails → failed | home snapshot: waiting_on | nothing to press until it is filled |
| `normal` | the data is there | the text grows long → long; the last item goes → empty | home snapshot: waiting_on | Tab reaches the whole widget, then its buttons; Enter does what a click does |
| `long` | a long title, a large count or Vietnamese text arrives | the long item is done → normal | home snapshot: waiting_on | Tab reaches the whole widget, then its buttons; Enter does what a click does |
| `empty` | there is nothing to show | something arrives → normal | home snapshot: waiting_on | Tab reaches the whole widget, then its buttons; Enter does what a click does |
| `failed` | the read fails | click Try again → loading | home snapshot: waiting_on | Try again has the focus; Enter reads again |

### The seventeen kinds

| Kind | State, or why there is none |
|---|---|
| empty | `widgets.waiting_on_2x1.empty` |
| loading | `widgets.waiting_on_2x1.loading` |
| normal | `widgets.waiting_on_2x1.normal` |
| long text | `widgets.waiting_on_2x1.long` |
| Vietnamese text | `widgets.waiting_on_2x1.long` |
| many | `widgets.waiting_on_2x1.long` |
| too many | `widgets.waiting_on_2x1.long` |
| pointer over | none: its look is in the Values table, column Changes, measured from desk.css |
| pressed | none: its look is in the Values table, column Changes, measured from desk.css |
| keyboard focus | `widgets.waiting_on_2x1.failed` |
| disabled with its reason | none: it has no control that can be off |
| at work | none: it reports what the board knows and starts nothing |
| done | none: nothing is finished from here |
| failed | `widgets.waiting_on_2x1.failed` |
| not connected | none: one state for all of Home, home.board.offline: each widget keeps what it showed |
| changed by somebody else meanwhile | none: the next read draws it anew, with no state of its own |
| no right to change | none: the owner of the computer may use everything on Home |

### Values

| Element | Size | Padding | Gap | Radius | Colours | Type size, weight, line height | Layer | Cursor | Click area on touch | Tab | Screen reader says | Data field | Changes |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Home | – | 0 | – | – | text --night; ground --night | --text-14, --weight-400, --leading-body | – | default | not clickable | not reached | its words | fixed words | none |
| Widget, 2x1 | width --size-294; height --size-140 | --space-15 --space-18 --space-14 | – | --radius-24 | text --night; ground --paper; shadow --shadow-widget | --text-14, --weight-400, --leading-body | --layer-widget | default | not clickable | not reached | “Waiting on someone” | fixed words | none |
| Heading of a widget | – | 0 | --space-8 | – | text --night | --text-14, --weight-700, --leading-tight | – | default | not clickable | not reached | its words | fixed words | none |
| Loading bars | – | 0 | --space-10 | – | text --night | --text-14, --weight-400, --leading-body | – | default | not clickable | not reached | its words | fixed words | none |
| Dock of the system, a mock | width --size-420; height --size-52 | 0 | – | --radius-14 | text --label; ground --navy | --text-13, --weight-400, --leading-body | --layer-widget | default | not clickable | not reached | its words | fixed words | none |
| Whole widget, to open it | – | 0 | – | --radius-24 | text --night; ground transparent; edge 0 solid transparent | --text-14, --weight-400, --leading-body | – | pointer | at least 44 × 44 px, grows with its text | in reading order | “Open Waiting on someone” | fixed words | pointer over: colours: text --night; ground transparent; edge 0 solid transparent; shadow inset 0 0 0 --space-3 currentColor. pressed: colours: text --night; ground transparent; edge 0 solid transparent; shadow inset 0 0 0 --space-5 currentColor. keyboard focus: outline: --space-3 solid --yellow. off: cursor: default |
| Row in a widget | – | 0 | --space-8 | – | text --night | --text-13, --weight-600, --leading-body | – | default | not clickable | not reached | its words | waiting_on[] | none |
| Small line of a widget | – | 0 | – | – | text --night | --text-13, --weight-500, --leading-body | – | default | not clickable | not reached | its words | fixed words | none |
| Link in a widget | min-height --size-touch | 0 | – | – | text --night; ground transparent; edge 0 solid transparent | --text-14, --weight-700, --leading-body | --layer-raised | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | fixed words | keyboard focus: outline: --space-3 solid --yellow. off: cursor: default |

## Part: widgets.ticket_2x1

### States

| State | Enters by | Leaves by | Data | Keyboard |
|---|---|---|---|---|
| `loading` | Home opens and nothing was read yet | the answer arrives → normal; there is nothing to show → empty; the read fails → failed | home snapshot: ticket | nothing to press until it is filled |
| `normal` | the data is there | the text grows long → long; the last item goes → empty; the run asks a question → waits; the run edits a file → editing; no step for 25 min → idle; the tests do not start → tests_failed; the run ends well → finished | home snapshot: ticket | Tab reaches the whole widget, then its buttons; Enter does what a click does |
| `long` | a long title, a large count or Vietnamese text arrives | the long item is done → normal | home snapshot: ticket | Tab reaches the whole widget, then its buttons; Enter does what a click does |
| `empty` | there is nothing to show | something arrives → normal | home snapshot: ticket | Tab reaches the whole widget, then its buttons; Enter does what a click does |
| `failed` | the read fails | click Try again → loading | home snapshot: ticket | Try again has the focus; Enter reads again |
| `waits` | the run asks a question | the run goes on → normal | home snapshot: ticket | Tab reaches the whole widget, then its buttons; Enter does what a click does |
| `editing` | the run edits a file | the run goes on → normal | home snapshot: ticket | Tab reaches the whole widget, then its buttons; Enter does what a click does |
| `idle` | no step for 25 min | the run goes on → normal | home snapshot: ticket | Tab reaches the whole widget, then its buttons; Enter does what a click does |
| `tests_failed` | the tests do not start | the run goes on → normal | home snapshot: ticket | Tab reaches the whole widget, then its buttons; Enter does what a click does |
| `finished` | the run ends well | the run goes on → normal | home snapshot: ticket | Tab reaches the whole widget, then its buttons; Enter does what a click does |

### The seventeen kinds

| Kind | State, or why there is none |
|---|---|
| empty | `widgets.ticket_2x1.empty` |
| loading | `widgets.ticket_2x1.loading` |
| normal | `widgets.ticket_2x1.normal` |
| long text | `widgets.ticket_2x1.long` |
| Vietnamese text | `widgets.ticket_2x1.long` |
| many | `widgets.ticket_2x1.long` |
| too many | `widgets.ticket_2x1.long` |
| pointer over | none: its look is in the Values table, column Changes, measured from desk.css |
| pressed | none: its look is in the Values table, column Changes, measured from desk.css |
| keyboard focus | `widgets.ticket_2x1.failed` |
| disabled with its reason | none: it has no control that can be off |
| at work | `widgets.ticket_2x1.normal` |
| done | `widgets.ticket_2x1.finished` |
| failed | `widgets.ticket_2x1.failed` |
| not connected | none: one state for all of Home, home.board.offline: each widget keeps what it showed |
| changed by somebody else meanwhile | none: the next read draws it anew, with no state of its own |
| no right to change | none: the owner of the computer may use everything on Home |

### Values

| Element | Size | Padding | Gap | Radius | Colours | Type size, weight, line height | Layer | Cursor | Click area on touch | Tab | Screen reader says | Data field | Changes |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Home | – | 0 | – | – | text --night; ground --night | --text-14, --weight-400, --leading-body | – | default | not clickable | not reached | its words | fixed words | none |
| Widget, 2x1 | width --size-294; height --size-140 | --space-15 --space-18 --space-14 | – | --radius-24 | text --night; ground --paper; shadow --shadow-widget | --text-14, --weight-400, --leading-body | --layer-widget | default | not clickable | not reached | “Ticket” | fixed words | none |
| Heading of a widget | – | 0 | --space-8 | – | text --night | --text-14, --weight-700, --leading-tight | – | default | not clickable | not reached | its words | fixed words | none |
| Loading bars | – | 0 | --space-10 | – | text --night | --text-14, --weight-400, --leading-body | – | default | not clickable | not reached | its words | fixed words | none |
| Dock of the system, a mock | width --size-420; height --size-52 | 0 | – | --radius-14 | text --label; ground --navy | --text-13, --weight-400, --leading-body | --layer-widget | default | not clickable | not reached | its words | fixed words | none |
| Whole widget, to open it | – | 0 | – | --radius-24 | text --night; ground transparent; edge 0 solid transparent | --text-14, --weight-400, --leading-body | – | pointer | at least 44 × 44 px, grows with its text | in reading order | “Open Ticket” | fixed words | pointer over: colours: text --night; ground transparent; edge 0 solid transparent; shadow inset 0 0 0 --space-3 currentColor. pressed: colours: text --night; ground transparent; edge 0 solid transparent; shadow inset 0 0 0 --space-5 currentColor. keyboard focus: outline: --space-3 solid --yellow. off: cursor: default |
| Main sentence of a widget | – | 0 | – | – | text --night | --text-20, --weight-700, --leading-big | – | default | not clickable | not reached | its words | ticket.title | none |
| Small line of a widget | – | 0 | – | – | text --night | --text-13, --weight-500, --leading-body | – | default | not clickable | not reached | its words | ticket.note | none |
| Bar | height --size-10 | 0 | – | --radius-6 | text --night; ground --paper; edge --edge solid --line-field | --text-14, --weight-400, --leading-body | – | default | not clickable | not reached | nothing | ticket.tasks_done, ticket.tasks_total | none |
| Link in a widget | min-height --size-touch | 0 | – | – | text --night; ground transparent; edge 0 solid transparent | --text-14, --weight-700, --leading-body | --layer-raised | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | fixed words | keyboard focus: outline: --space-3 solid --yellow. off: cursor: default |

## Part: widgets.at_work_2x1

### States

| State | Enters by | Leaves by | Data | Keyboard |
|---|---|---|---|---|
| `loading` | Home opens and nothing was read yet | the answer arrives → normal; there is nothing to show → empty; the read fails → failed | home snapshot: at_work | nothing to press until it is filled |
| `normal` | the data is there | the text grows long → long; the last item goes → empty | home snapshot: at_work | Tab reaches the whole widget, then its buttons; Enter does what a click does |
| `long` | a long title, a large count or Vietnamese text arrives | the long item is done → normal | home snapshot: at_work | Tab reaches the whole widget, then its buttons; Enter does what a click does |
| `empty` | there is nothing to show | something arrives → normal | home snapshot: at_work | Tab reaches the whole widget, then its buttons; Enter does what a click does |
| `failed` | the read fails | click Try again → loading | home snapshot: at_work | Try again has the focus; Enter reads again |

### The seventeen kinds

| Kind | State, or why there is none |
|---|---|
| empty | `widgets.at_work_2x1.empty` |
| loading | `widgets.at_work_2x1.loading` |
| normal | `widgets.at_work_2x1.normal` |
| long text | `widgets.at_work_2x1.long` |
| Vietnamese text | `widgets.at_work_2x1.long` |
| many | `widgets.at_work_2x1.long` |
| too many | `widgets.at_work_2x1.long` |
| pointer over | none: its look is in the Values table, column Changes, measured from desk.css |
| pressed | none: its look is in the Values table, column Changes, measured from desk.css |
| keyboard focus | `widgets.at_work_2x1.failed` |
| disabled with its reason | none: it has no control that can be off |
| at work | `widgets.at_work_2x1.normal` |
| done | none: nothing is finished from here |
| failed | `widgets.at_work_2x1.failed` |
| not connected | none: one state for all of Home, home.board.offline: each widget keeps what it showed |
| changed by somebody else meanwhile | none: the next read draws it anew, with no state of its own |
| no right to change | none: the owner of the computer may use everything on Home |

### Values

| Element | Size | Padding | Gap | Radius | Colours | Type size, weight, line height | Layer | Cursor | Click area on touch | Tab | Screen reader says | Data field | Changes |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Home | – | 0 | – | – | text --night; ground --night | --text-14, --weight-400, --leading-body | – | default | not clickable | not reached | its words | fixed words | none |
| Widget, 2x1 | width --size-294; height --size-140 | --space-15 --space-18 --space-14 | – | --radius-24 | text --cream; ground --navy; shadow --shadow-widget | --text-14, --weight-400, --leading-body | --layer-widget | default | not clickable | not reached | “At work” | fixed words | none |
| Heading of a widget | – | 0 | --space-8 | – | text --cream | --text-14, --weight-700, --leading-tight | – | default | not clickable | not reached | its words | fixed words | none |
| Loading bars | – | 0 | --space-10 | – | text --cream | --text-14, --weight-400, --leading-body | – | default | not clickable | not reached | its words | fixed words | none |
| Dock of the system, a mock | width --size-420; height --size-52 | 0 | – | --radius-14 | text --label; ground --navy | --text-13, --weight-400, --leading-body | --layer-widget | default | not clickable | not reached | its words | fixed words | none |
| Whole widget, to open it | – | 0 | – | --radius-24 | text --cream; ground transparent; edge 0 solid transparent | --text-14, --weight-400, --leading-body | – | pointer | at least 44 × 44 px, grows with its text | in reading order | “Open At work” | fixed words | pointer over: colours: text --cream; ground transparent; edge 0 solid transparent; shadow inset 0 0 0 --space-3 currentColor. pressed: colours: text --cream; ground transparent; edge 0 solid transparent; shadow inset 0 0 0 --space-5 currentColor. keyboard focus: outline: --space-3 solid --yellow. off: cursor: default |
| Row in a widget | – | 0 | --space-8 | – | text --cream | --text-13, --weight-600, --leading-body | – | default | not clickable | not reached | its words | runs[] | none |
| Small line of a widget | – | 0 | – | – | text --cream | --text-13, --weight-500, --leading-body | – | default | not clickable | not reached | its words | fixed words | none |
| Link in a widget | min-height --size-touch | 0 | – | – | text --cream; ground transparent; edge 0 solid transparent | --text-14, --weight-700, --leading-body | --layer-raised | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | fixed words | keyboard focus: outline: --space-3 solid --yellow. off: cursor: default |

## Part: widgets.at_work_2x2

### States

| State | Enters by | Leaves by | Data | Keyboard |
|---|---|---|---|---|
| `loading` | Home opens and nothing was read yet | the answer arrives → normal; there is nothing to show → empty; the read fails → failed | home snapshot: at_work | nothing to press until it is filled |
| `normal` | the data is there | the text grows long → long; the last item goes → empty | home snapshot: at_work | Tab reaches the whole widget, then its buttons; Enter does what a click does |
| `long` | a long title, a large count or Vietnamese text arrives | the long item is done → normal | home snapshot: at_work | Tab reaches the whole widget, then its buttons; Enter does what a click does |
| `empty` | there is nothing to show | something arrives → normal | home snapshot: at_work | Tab reaches the whole widget, then its buttons; Enter does what a click does |
| `failed` | the read fails | click Try again → loading | home snapshot: at_work | Try again has the focus; Enter reads again |

### The seventeen kinds

| Kind | State, or why there is none |
|---|---|
| empty | `widgets.at_work_2x2.empty` |
| loading | `widgets.at_work_2x2.loading` |
| normal | `widgets.at_work_2x2.normal` |
| long text | `widgets.at_work_2x2.long` |
| Vietnamese text | `widgets.at_work_2x2.long` |
| many | `widgets.at_work_2x2.long` |
| too many | `widgets.at_work_2x2.long` |
| pointer over | none: its look is in the Values table, column Changes, measured from desk.css |
| pressed | none: its look is in the Values table, column Changes, measured from desk.css |
| keyboard focus | `widgets.at_work_2x2.failed` |
| disabled with its reason | none: it has no control that can be off |
| at work | `widgets.at_work_2x2.normal` |
| done | none: nothing is finished from here |
| failed | `widgets.at_work_2x2.failed` |
| not connected | none: one state for all of Home, home.board.offline: each widget keeps what it showed |
| changed by somebody else meanwhile | none: the next read draws it anew, with no state of its own |
| no right to change | none: the owner of the computer may use everything on Home |

### Values

| Element | Size | Padding | Gap | Radius | Colours | Type size, weight, line height | Layer | Cursor | Click area on touch | Tab | Screen reader says | Data field | Changes |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Home | – | 0 | – | – | text --night; ground --night | --text-14, --weight-400, --leading-body | – | default | not clickable | not reached | its words | fixed words | none |
| Widget, 2x2 | width --size-294; height --size-294 | --space-15 --space-18 --space-14 | – | --radius-24 | text --cream; ground --navy; shadow --shadow-widget | --text-14, --weight-400, --leading-body | --layer-widget | default | not clickable | not reached | “At work” | fixed words | none |
| Heading of a widget | – | 0 | --space-8 | – | text --cream | --text-14, --weight-700, --leading-tight | – | default | not clickable | not reached | its words | fixed words | none |
| Loading bars | – | 0 | --space-10 | – | text --cream | --text-14, --weight-400, --leading-body | – | default | not clickable | not reached | its words | fixed words | none |
| Dock of the system, a mock | width --size-420; height --size-52 | 0 | – | --radius-14 | text --label; ground --navy | --text-13, --weight-400, --leading-body | --layer-widget | default | not clickable | not reached | its words | fixed words | none |
| Whole widget, to open it | – | 0 | – | --radius-24 | text --cream; ground transparent; edge 0 solid transparent | --text-14, --weight-400, --leading-body | – | pointer | at least 44 × 44 px, grows with its text | in reading order | “Open At work” | fixed words | pointer over: colours: text --cream; ground transparent; edge 0 solid transparent; shadow inset 0 0 0 --space-3 currentColor. pressed: colours: text --cream; ground transparent; edge 0 solid transparent; shadow inset 0 0 0 --space-5 currentColor. keyboard focus: outline: --space-3 solid --yellow. off: cursor: default |
| Row in a widget | – | 0 | --space-8 | – | text --cream | --text-13, --weight-600, --leading-body | – | default | not clickable | not reached | its words | runs[] | none |
| Small line of a widget | – | 0 | – | – | text --cream | --text-13, --weight-500, --leading-body | – | default | not clickable | not reached | its words | ticket.note | none |
| Link in a widget | min-height --size-touch | 0 | – | – | text --cream; ground transparent; edge 0 solid transparent | --text-14, --weight-700, --leading-body | --layer-raised | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | fixed words | keyboard focus: outline: --space-3 solid --yellow. off: cursor: default |

## Part: widgets.checks_2x1

### States

| State | Enters by | Leaves by | Data | Keyboard |
|---|---|---|---|---|
| `loading` | Home opens and nothing was read yet | the answer arrives → normal; there is nothing to show → empty; the read fails → failed | home snapshot: checks | nothing to press until it is filled |
| `normal` | the data is there | the text grows long → long; the last item goes → empty | home snapshot: checks | Tab reaches the whole widget, then its buttons; Enter does what a click does |
| `long` | a long title, a large count or Vietnamese text arrives | the long item is done → normal | home snapshot: checks | Tab reaches the whole widget, then its buttons; Enter does what a click does |
| `empty` | there is nothing to show | something arrives → normal | home snapshot: checks | Tab reaches the whole widget, then its buttons; Enter does what a click does |
| `failed` | the read fails | click Try again → loading | home snapshot: checks | Try again has the focus; Enter reads again |

### The seventeen kinds

| Kind | State, or why there is none |
|---|---|
| empty | `widgets.checks_2x1.empty` |
| loading | `widgets.checks_2x1.loading` |
| normal | `widgets.checks_2x1.normal` |
| long text | `widgets.checks_2x1.long` |
| Vietnamese text | `widgets.checks_2x1.long` |
| many | `widgets.checks_2x1.long` |
| too many | `widgets.checks_2x1.long` |
| pointer over | none: its look is in the Values table, column Changes, measured from desk.css |
| pressed | none: its look is in the Values table, column Changes, measured from desk.css |
| keyboard focus | `widgets.checks_2x1.failed` |
| disabled with its reason | none: it has no control that can be off |
| at work | `widgets.checks_2x1.normal` |
| done | none: nothing is finished from here |
| failed | `widgets.checks_2x1.failed` |
| not connected | none: one state for all of Home, home.board.offline: each widget keeps what it showed |
| changed by somebody else meanwhile | none: the next read draws it anew, with no state of its own |
| no right to change | none: the owner of the computer may use everything on Home |

### Values

| Element | Size | Padding | Gap | Radius | Colours | Type size, weight, line height | Layer | Cursor | Click area on touch | Tab | Screen reader says | Data field | Changes |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Home | – | 0 | – | – | text --night; ground --night | --text-14, --weight-400, --leading-body | – | default | not clickable | not reached | its words | fixed words | none |
| Widget, 2x1 | width --size-294; height --size-140 | --space-15 --space-18 --space-14 | – | --radius-24 | text --cream; ground --navy; shadow --shadow-widget | --text-14, --weight-400, --leading-body | --layer-widget | default | not clickable | not reached | “Checks” | fixed words | none |
| Heading of a widget | – | 0 | --space-8 | – | text --cream | --text-14, --weight-700, --leading-tight | – | default | not clickable | not reached | its words | fixed words | none |
| Loading bars | – | 0 | --space-10 | – | text --cream | --text-14, --weight-400, --leading-body | – | default | not clickable | not reached | its words | fixed words | none |
| Dock of the system, a mock | width --size-420; height --size-52 | 0 | – | --radius-14 | text --label; ground --navy | --text-13, --weight-400, --leading-body | --layer-widget | default | not clickable | not reached | its words | fixed words | none |
| Whole widget, to open it | – | 0 | – | --radius-24 | text --cream; ground transparent; edge 0 solid transparent | --text-14, --weight-400, --leading-body | – | pointer | at least 44 × 44 px, grows with its text | in reading order | “Open Checks” | fixed words | pointer over: colours: text --cream; ground transparent; edge 0 solid transparent; shadow inset 0 0 0 --space-3 currentColor. pressed: colours: text --cream; ground transparent; edge 0 solid transparent; shadow inset 0 0 0 --space-5 currentColor. keyboard focus: outline: --space-3 solid --yellow. off: cursor: default |
| Row in a widget | – | 0 | --space-8 | – | text --cream | --text-13, --weight-600, --leading-body | – | default | not clickable | not reached | its words | checks[] | none |
| Small line of a widget | – | 0 | – | – | text --cream | --text-13, --weight-500, --leading-body | – | default | not clickable | not reached | its words | fixed words | none |
| Link in a widget | min-height --size-touch | 0 | – | – | text --cream; ground transparent; edge 0 solid transparent | --text-14, --weight-700, --leading-body | --layer-raised | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | fixed words | keyboard focus: outline: --space-3 solid --yellow. off: cursor: default |

## Part: widgets.waiting_to_start_2x1

### States

| State | Enters by | Leaves by | Data | Keyboard |
|---|---|---|---|---|
| `loading` | Home opens and nothing was read yet | the answer arrives → normal; there is nothing to show → empty; the read fails → failed | home snapshot: waiting_to_start | nothing to press until it is filled |
| `normal` | the data is there | the text grows long → long; the last item goes → empty | home snapshot: waiting_to_start | Tab reaches the whole widget, then its buttons; Enter does what a click does |
| `long` | a long title, a large count or Vietnamese text arrives | the long item is done → normal | home snapshot: waiting_to_start | Tab reaches the whole widget, then its buttons; Enter does what a click does |
| `empty` | there is nothing to show | something arrives → normal | home snapshot: waiting_to_start | Tab reaches the whole widget, then its buttons; Enter does what a click does |
| `failed` | the read fails | click Try again → loading | home snapshot: waiting_to_start | Try again has the focus; Enter reads again |

### The seventeen kinds

| Kind | State, or why there is none |
|---|---|
| empty | `widgets.waiting_to_start_2x1.empty` |
| loading | `widgets.waiting_to_start_2x1.loading` |
| normal | `widgets.waiting_to_start_2x1.normal` |
| long text | `widgets.waiting_to_start_2x1.long` |
| Vietnamese text | `widgets.waiting_to_start_2x1.long` |
| many | `widgets.waiting_to_start_2x1.long` |
| too many | `widgets.waiting_to_start_2x1.long` |
| pointer over | none: its look is in the Values table, column Changes, measured from desk.css |
| pressed | none: its look is in the Values table, column Changes, measured from desk.css |
| keyboard focus | `widgets.waiting_to_start_2x1.failed` |
| disabled with its reason | none: it has no control that can be off |
| at work | none: it reports what the board knows and starts nothing |
| done | none: nothing is finished from here |
| failed | `widgets.waiting_to_start_2x1.failed` |
| not connected | none: one state for all of Home, home.board.offline: each widget keeps what it showed |
| changed by somebody else meanwhile | none: the next read draws it anew, with no state of its own |
| no right to change | none: the owner of the computer may use everything on Home |

### Values

| Element | Size | Padding | Gap | Radius | Colours | Type size, weight, line height | Layer | Cursor | Click area on touch | Tab | Screen reader says | Data field | Changes |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Home | – | 0 | – | – | text --night; ground --night | --text-14, --weight-400, --leading-body | – | default | not clickable | not reached | its words | fixed words | none |
| Widget, 2x1 | width --size-294; height --size-140 | --space-15 --space-18 --space-14 | – | --radius-24 | text --night; ground --paper; shadow --shadow-widget | --text-14, --weight-400, --leading-body | --layer-widget | default | not clickable | not reached | “Waiting to start” | fixed words | none |
| Heading of a widget | – | 0 | --space-8 | – | text --night | --text-14, --weight-700, --leading-tight | – | default | not clickable | not reached | its words | fixed words | none |
| Loading bars | – | 0 | --space-10 | – | text --night | --text-14, --weight-400, --leading-body | – | default | not clickable | not reached | its words | fixed words | none |
| Dock of the system, a mock | width --size-420; height --size-52 | 0 | – | --radius-14 | text --label; ground --navy | --text-13, --weight-400, --leading-body | --layer-widget | default | not clickable | not reached | its words | fixed words | none |
| Whole widget, to open it | – | 0 | – | --radius-24 | text --night; ground transparent; edge 0 solid transparent | --text-14, --weight-400, --leading-body | – | pointer | at least 44 × 44 px, grows with its text | in reading order | “Open Waiting to start” | fixed words | pointer over: colours: text --night; ground transparent; edge 0 solid transparent; shadow inset 0 0 0 --space-3 currentColor. pressed: colours: text --night; ground transparent; edge 0 solid transparent; shadow inset 0 0 0 --space-5 currentColor. keyboard focus: outline: --space-3 solid --yellow. off: cursor: default |
| Row in a widget | – | 0 | --space-8 | – | text --night | --text-13, --weight-600, --leading-body | – | default | not clickable | not reached | its words | queue[] | none |
| Small line of a widget | – | 0 | – | – | text --night | --text-13, --weight-500, --leading-body | – | default | not clickable | not reached | its words | fixed words | none |
| Link in a widget | min-height --size-touch | 0 | – | – | text --night; ground transparent; edge 0 solid transparent | --text-14, --weight-700, --leading-body | --layer-raised | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | fixed words | keyboard focus: outline: --space-3 solid --yellow. off: cursor: default |

## Part: widgets.just_now_2x1

### States

| State | Enters by | Leaves by | Data | Keyboard |
|---|---|---|---|---|
| `loading` | Home opens and nothing was read yet | the answer arrives → normal; there is nothing to show → empty; the read fails → failed | home snapshot: just_now | nothing to press until it is filled |
| `normal` | the data is there | the text grows long → long; the last item goes → empty | home snapshot: just_now | Tab reaches the whole widget, then its buttons; Enter does what a click does |
| `long` | a long title, a large count or Vietnamese text arrives | the long item is done → normal | home snapshot: just_now | Tab reaches the whole widget, then its buttons; Enter does what a click does |
| `empty` | there is nothing to show | something arrives → normal | home snapshot: just_now | Tab reaches the whole widget, then its buttons; Enter does what a click does |
| `failed` | the read fails | click Try again → loading | home snapshot: just_now | Try again has the focus; Enter reads again |

### The seventeen kinds

| Kind | State, or why there is none |
|---|---|
| empty | `widgets.just_now_2x1.empty` |
| loading | `widgets.just_now_2x1.loading` |
| normal | `widgets.just_now_2x1.normal` |
| long text | `widgets.just_now_2x1.long` |
| Vietnamese text | `widgets.just_now_2x1.long` |
| many | `widgets.just_now_2x1.long` |
| too many | `widgets.just_now_2x1.long` |
| pointer over | none: its look is in the Values table, column Changes, measured from desk.css |
| pressed | none: its look is in the Values table, column Changes, measured from desk.css |
| keyboard focus | `widgets.just_now_2x1.failed` |
| disabled with its reason | none: it has no control that can be off |
| at work | none: it reports what the board knows and starts nothing |
| done | none: nothing is finished from here |
| failed | `widgets.just_now_2x1.failed` |
| not connected | none: one state for all of Home, home.board.offline: each widget keeps what it showed |
| changed by somebody else meanwhile | none: the next read draws it anew, with no state of its own |
| no right to change | none: the owner of the computer may use everything on Home |

### Values

| Element | Size | Padding | Gap | Radius | Colours | Type size, weight, line height | Layer | Cursor | Click area on touch | Tab | Screen reader says | Data field | Changes |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Home | – | 0 | – | – | text --night; ground --night | --text-14, --weight-400, --leading-body | – | default | not clickable | not reached | its words | fixed words | none |
| Widget, 2x1 | width --size-294; height --size-140 | --space-15 --space-18 --space-14 | – | --radius-24 | text --night; ground --paper; shadow --shadow-widget | --text-14, --weight-400, --leading-body | --layer-widget | default | not clickable | not reached | “Just now” | fixed words | none |
| Heading of a widget | – | 0 | --space-8 | – | text --night | --text-14, --weight-700, --leading-tight | – | default | not clickable | not reached | its words | fixed words | none |
| Loading bars | – | 0 | --space-10 | – | text --night | --text-14, --weight-400, --leading-body | – | default | not clickable | not reached | its words | fixed words | none |
| Dock of the system, a mock | width --size-420; height --size-52 | 0 | – | --radius-14 | text --label; ground --navy | --text-13, --weight-400, --leading-body | --layer-widget | default | not clickable | not reached | its words | fixed words | none |
| Whole widget, to open it | – | 0 | – | --radius-24 | text --night; ground transparent; edge 0 solid transparent | --text-14, --weight-400, --leading-body | – | pointer | at least 44 × 44 px, grows with its text | in reading order | “Open Just now” | fixed words | pointer over: colours: text --night; ground transparent; edge 0 solid transparent; shadow inset 0 0 0 --space-3 currentColor. pressed: colours: text --night; ground transparent; edge 0 solid transparent; shadow inset 0 0 0 --space-5 currentColor. keyboard focus: outline: --space-3 solid --yellow. off: cursor: default |
| Row in a widget | – | 0 | --space-8 | – | text --night | --text-13, --weight-600, --leading-body | – | default | not clickable | not reached | its words | recent[] | none |
| Small line of a widget | – | 0 | – | – | text --night | --text-13, --weight-500, --leading-body | – | default | not clickable | not reached | its words | fixed words | none |
| Link in a widget | min-height --size-touch | 0 | – | – | text --night; ground transparent; edge 0 solid transparent | --text-14, --weight-700, --leading-body | --layer-raised | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | fixed words | keyboard focus: outline: --space-3 solid --yellow. off: cursor: default |

## Part: widgets.day_so_far_4x1

### States

| State | Enters by | Leaves by | Data | Keyboard |
|---|---|---|---|---|
| `loading` | Home opens and nothing was read yet | the answer arrives → normal; there is nothing to show → empty; the read fails → failed | home snapshot: day_so_far | nothing to press until it is filled |
| `normal` | the data is there | the text grows long → long; the last item goes → empty | home snapshot: day_so_far | Tab reaches the whole widget, then its buttons; Enter does what a click does |
| `long` | a long title, a large count or Vietnamese text arrives | the long item is done → normal | home snapshot: day_so_far | Tab reaches the whole widget, then its buttons; Enter does what a click does |
| `empty` | there is nothing to show | something arrives → normal | home snapshot: day_so_far | Tab reaches the whole widget, then its buttons; Enter does what a click does |
| `failed` | the read fails | click Try again → loading | home snapshot: day_so_far | Try again has the focus; Enter reads again |

### The seventeen kinds

| Kind | State, or why there is none |
|---|---|
| empty | `widgets.day_so_far_4x1.empty` |
| loading | `widgets.day_so_far_4x1.loading` |
| normal | `widgets.day_so_far_4x1.normal` |
| long text | `widgets.day_so_far_4x1.long` |
| Vietnamese text | `widgets.day_so_far_4x1.long` |
| many | `widgets.day_so_far_4x1.long` |
| too many | `widgets.day_so_far_4x1.long` |
| pointer over | none: its look is in the Values table, column Changes, measured from desk.css |
| pressed | none: its look is in the Values table, column Changes, measured from desk.css |
| keyboard focus | `widgets.day_so_far_4x1.failed` |
| disabled with its reason | none: it has no control that can be off |
| at work | none: it reports what the board knows and starts nothing |
| done | none: nothing is finished from here |
| failed | `widgets.day_so_far_4x1.failed` |
| not connected | none: one state for all of Home, home.board.offline: each widget keeps what it showed |
| changed by somebody else meanwhile | none: the next read draws it anew, with no state of its own |
| no right to change | none: the owner of the computer may use everything on Home |

### Values

| Element | Size | Padding | Gap | Radius | Colours | Type size, weight, line height | Layer | Cursor | Click area on touch | Tab | Screen reader says | Data field | Changes |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Home | – | 0 | – | – | text --night; ground --night | --text-14, --weight-400, --leading-body | – | default | not clickable | not reached | its words | fixed words | none |
| Widget, 4x1 | width --size-602; height --size-140 | --space-15 --space-18 --space-14 | – | --radius-24 | text --night; ground --paper; shadow --shadow-widget | --text-14, --weight-400, --leading-body | --layer-widget | default | not clickable | not reached | “Day so far” | fixed words | none |
| Heading of a widget | – | 0 | --space-8 | – | text --night | --text-14, --weight-700, --leading-tight | – | default | not clickable | not reached | its words | fixed words | none |
| Loading bars | – | 0 | --space-10 | – | text --night | --text-14, --weight-400, --leading-body | – | default | not clickable | not reached | its words | fixed words | none |
| Dock of the system, a mock | width --size-420; height --size-52 | 0 | – | --radius-14 | text --label; ground --navy | --text-13, --weight-400, --leading-body | --layer-widget | default | not clickable | not reached | its words | fixed words | none |
| Whole widget, to open it | – | 0 | – | --radius-24 | text --night; ground transparent; edge 0 solid transparent | --text-14, --weight-400, --leading-body | – | pointer | at least 44 × 44 px, grows with its text | in reading order | “Open Day so far” | fixed words | pointer over: colours: text --night; ground transparent; edge 0 solid transparent; shadow inset 0 0 0 --space-3 currentColor. pressed: colours: text --night; ground transparent; edge 0 solid transparent; shadow inset 0 0 0 --space-5 currentColor. keyboard focus: outline: --space-3 solid --yellow. off: cursor: default |
| Big number | – | --space-4 --space-8 | – | --radius-8 | text --night; ground --sand-soft | --text-44, --weight-800, --leading-num | – | default | not clickable | not reached | its words | day | none |
| Small line of a widget | – | --space-4 --space-8 | – | --radius-8 | text --night; ground --sand-soft | --text-13, --weight-500, --leading-body | – | default | not clickable | not reached | its words | fixed words | none |
| Link in a widget | min-height --size-touch | 0 | – | – | text --night; ground transparent; edge 0 solid transparent | --text-14, --weight-700, --leading-body | --layer-raised | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | fixed words | keyboard focus: outline: --space-3 solid --yellow. off: cursor: default |

## Part: widgets.claude_usage_2x1

### States

| State | Enters by | Leaves by | Data | Keyboard |
|---|---|---|---|---|
| `loading` | Home opens and nothing was read yet | the answer arrives → normal; there is nothing to show → empty; the read fails → failed | home snapshot: claude_usage | nothing to press until it is filled |
| `normal` | the data is there | the text grows long → long; the last item goes → empty; there is no reading → no_reading; the 5 hours open again → opens | home snapshot: claude_usage | Tab reaches the whole widget, then its buttons; Enter does what a click does |
| `long` | a long title, a large count or Vietnamese text arrives | the long item is done → normal | home snapshot: claude_usage | Tab reaches the whole widget, then its buttons; Enter does what a click does |
| `empty` | there is nothing to show | something arrives → normal | home snapshot: claude_usage | Tab reaches the whole widget, then its buttons; Enter does what a click does |
| `failed` | the read fails | click Try again → loading | home snapshot: claude_usage | Try again has the focus; Enter reads again |
| `no_reading` | no run reported the usage yet | a run reports the usage → normal | home snapshot: claude_usage | Tab reaches the whole widget, then its buttons; Enter does what a click does |
| `opens` | the 5 hours open again | a run uses some of it → normal | home snapshot: claude_usage | Tab reaches the whole widget, then its buttons; Enter does what a click does |

### The seventeen kinds

| Kind | State, or why there is none |
|---|---|
| empty | `widgets.claude_usage_2x1.empty` |
| loading | `widgets.claude_usage_2x1.loading` |
| normal | `widgets.claude_usage_2x1.normal` |
| long text | `widgets.claude_usage_2x1.long` |
| Vietnamese text | `widgets.claude_usage_2x1.long` |
| many | `widgets.claude_usage_2x1.long` |
| too many | `widgets.claude_usage_2x1.long` |
| pointer over | none: its look is in the Values table, column Changes, measured from desk.css |
| pressed | none: its look is in the Values table, column Changes, measured from desk.css |
| keyboard focus | `widgets.claude_usage_2x1.failed` |
| disabled with its reason | none: it has no control that can be off |
| at work | none: it reports what the board knows and starts nothing |
| done | none: nothing is finished from here |
| failed | `widgets.claude_usage_2x1.failed` |
| not connected | none: one state for all of Home, home.board.offline: each widget keeps what it showed |
| changed by somebody else meanwhile | none: the next read draws it anew, with no state of its own |
| no right to change | none: the owner of the computer may use everything on Home |

### Values

| Element | Size | Padding | Gap | Radius | Colours | Type size, weight, line height | Layer | Cursor | Click area on touch | Tab | Screen reader says | Data field | Changes |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Home | – | 0 | – | – | text --night; ground --night | --text-14, --weight-400, --leading-body | – | default | not clickable | not reached | its words | fixed words | none |
| Widget, 2x1 | width --size-294; height --size-140 | --space-15 --space-18 --space-14 | – | --radius-24 | text --night; ground --paper; shadow --shadow-widget | --text-14, --weight-400, --leading-body | --layer-widget | default | not clickable | not reached | “Claude usage” | fixed words | none |
| Heading of a widget | – | 0 | --space-8 | – | text --night | --text-14, --weight-700, --leading-tight | – | default | not clickable | not reached | its words | fixed words | none |
| Loading bars | – | 0 | --space-10 | – | text --night | --text-14, --weight-400, --leading-body | – | default | not clickable | not reached | its words | fixed words | none |
| Dock of the system, a mock | width --size-420; height --size-52 | 0 | – | --radius-14 | text --label; ground --navy | --text-13, --weight-400, --leading-body | --layer-widget | default | not clickable | not reached | its words | fixed words | none |
| Whole widget, to open it | – | 0 | – | --radius-24 | text --night; ground transparent; edge 0 solid transparent | --text-14, --weight-400, --leading-body | – | pointer | at least 44 × 44 px, grows with its text | in reading order | “Open Claude usage” | fixed words | pointer over: colours: text --night; ground transparent; edge 0 solid transparent; shadow inset 0 0 0 --space-3 currentColor. pressed: colours: text --night; ground transparent; edge 0 solid transparent; shadow inset 0 0 0 --space-5 currentColor. keyboard focus: outline: --space-3 solid --yellow. off: cursor: default |
| Big number | – | 0 | – | – | text --night | --text-44, --weight-800, --leading-num | – | default | not clickable | not reached | its words | usage[].used | none |
| Small line of a widget | – | 0 | – | – | text --night | --text-13, --weight-500, --leading-body | – | default | not clickable | not reached | its words | usage[].opens, usage[].week | none |
| Bar | height --size-10 | 0 | – | --radius-6 | text --night; ground --paper; edge --edge solid --line-field | --text-14, --weight-400, --leading-body | – | default | not clickable | not reached | nothing | usage[].used | none |
| Link in a widget | min-height --size-touch | 0 | – | – | text --night; ground transparent; edge 0 solid transparent | --text-14, --weight-700, --leading-body | --layer-raised | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | fixed words | keyboard focus: outline: --space-3 solid --yellow. off: cursor: default |

## Part: widgets.claude_usage_1x1

### States

| State | Enters by | Leaves by | Data | Keyboard |
|---|---|---|---|---|
| `loading` | Home opens and nothing was read yet | the answer arrives → normal; there is nothing to show → empty; the read fails → failed | home snapshot: claude_usage | nothing to press until it is filled |
| `normal` | the data is there | the text grows long → long; the last item goes → empty | home snapshot: claude_usage | Tab reaches the whole widget, then its buttons; Enter does what a click does |
| `long` | a long title, a large count or Vietnamese text arrives | the long item is done → normal | home snapshot: claude_usage | Tab reaches the whole widget, then its buttons; Enter does what a click does |
| `empty` | there is nothing to show | something arrives → normal | home snapshot: claude_usage | Tab reaches the whole widget, then its buttons; Enter does what a click does |
| `failed` | the read fails | click Try again → loading | home snapshot: claude_usage | Try again has the focus; Enter reads again |

### The seventeen kinds

| Kind | State, or why there is none |
|---|---|
| empty | `widgets.claude_usage_1x1.empty` |
| loading | `widgets.claude_usage_1x1.loading` |
| normal | `widgets.claude_usage_1x1.normal` |
| long text | `widgets.claude_usage_1x1.long` |
| Vietnamese text | `widgets.claude_usage_1x1.long` |
| many | `widgets.claude_usage_1x1.long` |
| too many | `widgets.claude_usage_1x1.long` |
| pointer over | none: its look is in the Values table, column Changes, measured from desk.css |
| pressed | none: its look is in the Values table, column Changes, measured from desk.css |
| keyboard focus | `widgets.claude_usage_1x1.failed` |
| disabled with its reason | none: it has no control that can be off |
| at work | none: it reports what the board knows and starts nothing |
| done | none: nothing is finished from here |
| failed | `widgets.claude_usage_1x1.failed` |
| not connected | none: one state for all of Home, home.board.offline: each widget keeps what it showed |
| changed by somebody else meanwhile | none: the next read draws it anew, with no state of its own |
| no right to change | none: the owner of the computer may use everything on Home |

### Values

| Element | Size | Padding | Gap | Radius | Colours | Type size, weight, line height | Layer | Cursor | Click area on touch | Tab | Screen reader says | Data field | Changes |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Home | – | 0 | – | – | text --night; ground --night | --text-14, --weight-400, --leading-body | – | default | not clickable | not reached | its words | fixed words | none |
| Widget, 1x1 | width --size-140; height --size-140 | --space-15 --space-18 --space-14 | – | --radius-24 | text --night; ground --paper; shadow --shadow-widget | --text-14, --weight-400, --leading-body | --layer-widget | default | not clickable | not reached | “Claude usage” | fixed words | none |
| Heading of a widget | – | 0 | --space-8 | – | text --night | --text-14, --weight-700, --leading-tight | – | default | not clickable | not reached | its words | fixed words | none |
| Loading bars | – | 0 | --space-10 | – | text --night | --text-14, --weight-400, --leading-body | – | default | not clickable | not reached | its words | fixed words | none |
| Dock of the system, a mock | width --size-420; height --size-52 | 0 | – | --radius-14 | text --label; ground --navy | --text-13, --weight-400, --leading-body | --layer-widget | default | not clickable | not reached | its words | fixed words | none |
| Whole widget, to open it | – | 0 | – | --radius-24 | text --night; ground transparent; edge 0 solid transparent | --text-14, --weight-400, --leading-body | – | pointer | at least 44 × 44 px, grows with its text | in reading order | “Open Claude usage” | fixed words | pointer over: colours: text --night; ground transparent; edge 0 solid transparent; shadow inset 0 0 0 --space-3 currentColor. pressed: colours: text --night; ground transparent; edge 0 solid transparent; shadow inset 0 0 0 --space-5 currentColor. keyboard focus: outline: --space-3 solid --yellow. off: cursor: default |
| Big number | – | 0 | – | – | text --night | --text-44, --weight-800, --leading-num | – | default | not clickable | not reached | its words | usage[].used | none |
| Small line of a widget | – | 0 | – | – | text --night | --text-12, --weight-500, --leading-body | – | default | not clickable | not reached | its words | fixed words | none |
| Bar | height --size-10 | 0 | – | --radius-6 | text --night; ground --paper; edge --edge solid --line-field | --text-14, --weight-400, --leading-body | – | default | not clickable | not reached | nothing | usage[].used | none |
| Link in a widget | min-height --size-touch | 0 | – | – | text --night; ground transparent; edge 0 solid transparent | --text-14, --weight-700, --leading-body | --layer-raised | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | fixed words | keyboard focus: outline: --space-3 solid --yellow. off: cursor: default |

## Part: widgets.tokens_2x1

### States

| State | Enters by | Leaves by | Data | Keyboard |
|---|---|---|---|---|
| `loading` | Home opens and nothing was read yet | the answer arrives → normal; there is nothing to show → empty; the read fails → failed | home snapshot: tokens | nothing to press until it is filled |
| `normal` | the data is there | the text grows long → long; the last item goes → empty | home snapshot: tokens | Tab reaches the whole widget, then its buttons; Enter does what a click does |
| `long` | a long title, a large count or Vietnamese text arrives | the long item is done → normal | home snapshot: tokens | Tab reaches the whole widget, then its buttons; Enter does what a click does |
| `empty` | there is nothing to show | something arrives → normal | home snapshot: tokens | Tab reaches the whole widget, then its buttons; Enter does what a click does |
| `failed` | the read fails | click Try again → loading | home snapshot: tokens | Try again has the focus; Enter reads again |

### The seventeen kinds

| Kind | State, or why there is none |
|---|---|
| empty | `widgets.tokens_2x1.empty` |
| loading | `widgets.tokens_2x1.loading` |
| normal | `widgets.tokens_2x1.normal` |
| long text | `widgets.tokens_2x1.long` |
| Vietnamese text | `widgets.tokens_2x1.long` |
| many | `widgets.tokens_2x1.long` |
| too many | `widgets.tokens_2x1.long` |
| pointer over | none: its look is in the Values table, column Changes, measured from desk.css |
| pressed | none: its look is in the Values table, column Changes, measured from desk.css |
| keyboard focus | `widgets.tokens_2x1.failed` |
| disabled with its reason | none: it has no control that can be off |
| at work | none: it reports what the board knows and starts nothing |
| done | none: nothing is finished from here |
| failed | `widgets.tokens_2x1.failed` |
| not connected | none: one state for all of Home, home.board.offline: each widget keeps what it showed |
| changed by somebody else meanwhile | none: the next read draws it anew, with no state of its own |
| no right to change | none: the owner of the computer may use everything on Home |

### Values

| Element | Size | Padding | Gap | Radius | Colours | Type size, weight, line height | Layer | Cursor | Click area on touch | Tab | Screen reader says | Data field | Changes |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Home | – | 0 | – | – | text --night; ground --night | --text-14, --weight-400, --leading-body | – | default | not clickable | not reached | its words | fixed words | none |
| Widget, 2x1 | width --size-294; height --size-140 | --space-15 --space-18 --space-14 | – | --radius-24 | text --night; ground --paper; shadow --shadow-widget | --text-14, --weight-400, --leading-body | --layer-widget | default | not clickable | not reached | “Tokens this week” | fixed words | none |
| Heading of a widget | – | 0 | --space-8 | – | text --night | --text-14, --weight-700, --leading-tight | – | default | not clickable | not reached | its words | fixed words | none |
| Loading bars | – | 0 | --space-10 | – | text --night | --text-14, --weight-400, --leading-body | – | default | not clickable | not reached | its words | fixed words | none |
| Dock of the system, a mock | width --size-420; height --size-52 | 0 | – | --radius-14 | text --label; ground --navy | --text-13, --weight-400, --leading-body | --layer-widget | default | not clickable | not reached | its words | fixed words | none |
| Whole widget, to open it | – | 0 | – | --radius-24 | text --night; ground transparent; edge 0 solid transparent | --text-14, --weight-400, --leading-body | – | pointer | at least 44 × 44 px, grows with its text | in reading order | “Open Tokens this week” | fixed words | pointer over: colours: text --night; ground transparent; edge 0 solid transparent; shadow inset 0 0 0 --space-3 currentColor. pressed: colours: text --night; ground transparent; edge 0 solid transparent; shadow inset 0 0 0 --space-5 currentColor. keyboard focus: outline: --space-3 solid --yellow. off: cursor: default |
| Days of a week | – | 0 | --space-6 | – | text --night | --text-14, --weight-400, --leading-body | – | default | not clickable | not reached | its words | fixed words | none |
| Day | – | 0 | --space-4 | – | text --night | --text-12, --weight-600, --leading-body | – | default | not clickable | not reached | its words | tokens_by_day[] | none |
| Small line of a widget | – | 0 | – | – | text --night | --text-13, --weight-500, --leading-body | – | default | not clickable | not reached | its words | fixed words | none |
| Link in a widget | min-height --size-touch | 0 | – | – | text --night; ground transparent; edge 0 solid transparent | --text-14, --weight-700, --leading-body | --layer-raised | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | fixed words | keyboard focus: outline: --space-3 solid --yellow. off: cursor: default |

## Part: widgets.context_2x1

### States

| State | Enters by | Leaves by | Data | Keyboard |
|---|---|---|---|---|
| `loading` | Home opens and nothing was read yet | the answer arrives → normal; there is nothing to show → empty; the read fails → failed | home snapshot: context | nothing to press until it is filled |
| `normal` | the data is there | the text grows long → long; the last item goes → empty | home snapshot: context | Tab reaches the whole widget, then its buttons; Enter does what a click does |
| `long` | a long title, a large count or Vietnamese text arrives | the long item is done → normal | home snapshot: context | Tab reaches the whole widget, then its buttons; Enter does what a click does |
| `empty` | there is nothing to show | something arrives → normal | home snapshot: context | Tab reaches the whole widget, then its buttons; Enter does what a click does |
| `failed` | the read fails | click Try again → loading | home snapshot: context | Try again has the focus; Enter reads again |

### The seventeen kinds

| Kind | State, or why there is none |
|---|---|
| empty | `widgets.context_2x1.empty` |
| loading | `widgets.context_2x1.loading` |
| normal | `widgets.context_2x1.normal` |
| long text | `widgets.context_2x1.long` |
| Vietnamese text | `widgets.context_2x1.long` |
| many | `widgets.context_2x1.long` |
| too many | `widgets.context_2x1.long` |
| pointer over | none: its look is in the Values table, column Changes, measured from desk.css |
| pressed | none: its look is in the Values table, column Changes, measured from desk.css |
| keyboard focus | `widgets.context_2x1.failed` |
| disabled with its reason | none: it has no control that can be off |
| at work | none: it reports what the board knows and starts nothing |
| done | none: nothing is finished from here |
| failed | `widgets.context_2x1.failed` |
| not connected | none: one state for all of Home, home.board.offline: each widget keeps what it showed |
| changed by somebody else meanwhile | none: the next read draws it anew, with no state of its own |
| no right to change | none: the owner of the computer may use everything on Home |

### Values

| Element | Size | Padding | Gap | Radius | Colours | Type size, weight, line height | Layer | Cursor | Click area on touch | Tab | Screen reader says | Data field | Changes |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Home | – | 0 | – | – | text --night; ground --night | --text-14, --weight-400, --leading-body | – | default | not clickable | not reached | its words | fixed words | none |
| Widget, 2x1 | width --size-294; height --size-140 | --space-15 --space-18 --space-14 | – | --radius-24 | text --cream; ground --navy; shadow --shadow-widget | --text-14, --weight-400, --leading-body | --layer-widget | default | not clickable | not reached | “Context used” | fixed words | none |
| Heading of a widget | – | 0 | --space-8 | – | text --cream | --text-14, --weight-700, --leading-tight | – | default | not clickable | not reached | its words | fixed words | none |
| Loading bars | – | 0 | --space-10 | – | text --cream | --text-14, --weight-400, --leading-body | – | default | not clickable | not reached | its words | fixed words | none |
| Dock of the system, a mock | width --size-420; height --size-52 | 0 | – | --radius-14 | text --label; ground --navy | --text-13, --weight-400, --leading-body | --layer-widget | default | not clickable | not reached | its words | fixed words | none |
| Whole widget, to open it | – | 0 | – | --radius-24 | text --cream; ground transparent; edge 0 solid transparent | --text-14, --weight-400, --leading-body | – | pointer | at least 44 × 44 px, grows with its text | in reading order | “Open Context used” | fixed words | pointer over: colours: text --cream; ground transparent; edge 0 solid transparent; shadow inset 0 0 0 --space-3 currentColor. pressed: colours: text --cream; ground transparent; edge 0 solid transparent; shadow inset 0 0 0 --space-5 currentColor. keyboard focus: outline: --space-3 solid --yellow. off: cursor: default |
| Row in a widget | – | 0 | --space-8 | – | text --cream | --text-13, --weight-600, --leading-body | – | default | not clickable | not reached | its words | context[] | none |
| Bar | height --size-10 | 0 | – | --radius-6 | text --cream; ground --paper; edge --edge solid --line-field; edge colour --line-navy | --text-14, --weight-400, --leading-body | – | default | not clickable | not reached | nothing | context[].used | none |
| Small line of a widget | – | 0 | – | – | text --cream | --text-13, --weight-500, --leading-body | – | default | not clickable | not reached | its words | fixed words | none |
| Link in a widget | min-height --size-touch | 0 | – | – | text --cream; ground transparent; edge 0 solid transparent | --text-14, --weight-700, --leading-body | --layer-raised | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | fixed words | keyboard focus: outline: --space-3 solid --yellow. off: cursor: default |

## Part: widgets.board_6x2

### States

| State | Enters by | Leaves by | Data | Keyboard |
|---|---|---|---|---|
| `loading` | Home opens and nothing was read yet | the answer arrives → normal; there is nothing to show → empty; the read fails → failed | home snapshot: board | nothing to press until it is filled |
| `normal` | the data is there | the text grows long → long; the last item goes → empty | home snapshot: board | Tab reaches the whole widget, then its buttons; Enter does what a click does |
| `long` | a long title, a large count or Vietnamese text arrives | the long item is done → normal | home snapshot: board | Tab reaches the whole widget, then its buttons; Enter does what a click does |
| `empty` | there is nothing to show | something arrives → normal | home snapshot: board | Tab reaches the whole widget, then its buttons; Enter does what a click does |
| `failed` | the read fails | click Try again → loading | home snapshot: board | Try again has the focus; Enter reads again |

### The seventeen kinds

| Kind | State, or why there is none |
|---|---|
| empty | `widgets.board_6x2.empty` |
| loading | `widgets.board_6x2.loading` |
| normal | `widgets.board_6x2.normal` |
| long text | `widgets.board_6x2.long` |
| Vietnamese text | `widgets.board_6x2.long` |
| many | `widgets.board_6x2.long` |
| too many | `widgets.board_6x2.long` |
| pointer over | none: its look is in the Values table, column Changes, measured from desk.css |
| pressed | none: its look is in the Values table, column Changes, measured from desk.css |
| keyboard focus | `widgets.board_6x2.failed` |
| disabled with its reason | none: it has no control that can be off |
| at work | none: it reports what the board knows and starts nothing |
| done | none: nothing is finished from here |
| failed | `widgets.board_6x2.failed` |
| not connected | none: one state for all of Home, home.board.offline: each widget keeps what it showed |
| changed by somebody else meanwhile | none: the next read draws it anew, with no state of its own |
| no right to change | none: the owner of the computer may use everything on Home |

### Values

| Element | Size | Padding | Gap | Radius | Colours | Type size, weight, line height | Layer | Cursor | Click area on touch | Tab | Screen reader says | Data field | Changes |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Home | – | 0 | – | – | text --night; ground --night | --text-14, --weight-400, --leading-body | – | default | not clickable | not reached | its words | fixed words | none |
| Widget, 6x2 | width --size-910; height --size-294 | --space-15 --space-18 --space-14 | – | --radius-24 | text --night; ground --paper; shadow --shadow-widget | --text-14, --weight-400, --leading-body | --layer-widget | default | not clickable | not reached | “Board” | fixed words | none |
| Heading of a widget | – | 0 | --space-8 | – | text --night | --text-14, --weight-700, --leading-tight | – | default | not clickable | not reached | its words | fixed words | none |
| Loading bars | – | 0 | --space-10 | – | text --night | --text-14, --weight-400, --leading-body | – | default | not clickable | not reached | its words | fixed words | none |
| Dock of the system, a mock | width --size-420; height --size-52 | 0 | – | --radius-14 | text --label; ground --navy | --text-13, --weight-400, --leading-body | --layer-widget | default | not clickable | not reached | its words | fixed words | none |
| Whole widget, to open it | – | 0 | – | --radius-24 | text --night; ground transparent; edge 0 solid transparent | --text-14, --weight-400, --leading-body | – | pointer | at least 44 × 44 px, grows with its text | in reading order | “Open Board” | fixed words | pointer over: colours: text --night; ground transparent; edge 0 solid transparent; shadow inset 0 0 0 --space-3 currentColor. pressed: colours: text --night; ground transparent; edge 0 solid transparent; shadow inset 0 0 0 --space-5 currentColor. keyboard focus: outline: --space-3 solid --yellow. off: cursor: default |
| Small columns | min-height 0 | 0 | --space-8 | – | text --night | --text-14, --weight-400, --leading-body | – | default | not clickable | not reached | its words | fixed words | none |
| Small column | – | 0 | --space-4 | – | text --night | --text-12, --weight-600, --leading-body | – | default | not clickable | not reached | its words | columns[] | none |
| Small card | – | --space-4 --space-8 | – | --radius-8 | text --night; ground --sand-soft | --text-12, --weight-600, --leading-body | – | default | not clickable | not reached | its words | fixed words | none |
| Small line of a widget | – | 0 | – | – | text --night | --text-13, --weight-500, --leading-body | – | default | not clickable | not reached | its words | fixed words | none |
| Link in a widget | min-height --size-touch | 0 | – | – | text --night; ground transparent; edge 0 solid transparent | --text-14, --weight-700, --leading-body | --layer-raised | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | fixed words | keyboard focus: outline: --space-3 solid --yellow. off: cursor: default |

## Part: widgets.one_column_2x2

### States

| State | Enters by | Leaves by | Data | Keyboard |
|---|---|---|---|---|
| `loading` | Home opens and nothing was read yet | the answer arrives → normal; there is nothing to show → empty; the read fails → failed | home snapshot: one_column | nothing to press until it is filled |
| `normal` | the data is there | the text grows long → long; the last item goes → empty | home snapshot: one_column | Tab reaches the whole widget, then its buttons; Enter does what a click does |
| `long` | a long title, a large count or Vietnamese text arrives | the long item is done → normal | home snapshot: one_column | Tab reaches the whole widget, then its buttons; Enter does what a click does |
| `empty` | there is nothing to show | something arrives → normal | home snapshot: one_column | Tab reaches the whole widget, then its buttons; Enter does what a click does |
| `failed` | the read fails | click Try again → loading | home snapshot: one_column | Try again has the focus; Enter reads again |

### The seventeen kinds

| Kind | State, or why there is none |
|---|---|
| empty | `widgets.one_column_2x2.empty` |
| loading | `widgets.one_column_2x2.loading` |
| normal | `widgets.one_column_2x2.normal` |
| long text | `widgets.one_column_2x2.long` |
| Vietnamese text | `widgets.one_column_2x2.long` |
| many | `widgets.one_column_2x2.long` |
| too many | `widgets.one_column_2x2.long` |
| pointer over | none: its look is in the Values table, column Changes, measured from desk.css |
| pressed | none: its look is in the Values table, column Changes, measured from desk.css |
| keyboard focus | `widgets.one_column_2x2.failed` |
| disabled with its reason | none: it has no control that can be off |
| at work | none: it reports what the board knows and starts nothing |
| done | none: nothing is finished from here |
| failed | `widgets.one_column_2x2.failed` |
| not connected | none: one state for all of Home, home.board.offline: each widget keeps what it showed |
| changed by somebody else meanwhile | none: the next read draws it anew, with no state of its own |
| no right to change | none: the owner of the computer may use everything on Home |

### Values

| Element | Size | Padding | Gap | Radius | Colours | Type size, weight, line height | Layer | Cursor | Click area on touch | Tab | Screen reader says | Data field | Changes |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Home | – | 0 | – | – | text --night; ground --night | --text-14, --weight-400, --leading-body | – | default | not clickable | not reached | its words | fixed words | none |
| Widget, 2x2 | width --size-294; height --size-294 | --space-15 --space-18 --space-14 | – | --radius-24 | text --night; ground --paper; shadow --shadow-widget | --text-14, --weight-400, --leading-body | --layer-widget | default | not clickable | not reached | “One column” | fixed words | none |
| Heading of a widget | – | 0 | --space-8 | – | text --night | --text-14, --weight-700, --leading-tight | – | default | not clickable | not reached | its words | fixed words | none |
| Loading bars | – | 0 | --space-10 | – | text --night | --text-14, --weight-400, --leading-body | – | default | not clickable | not reached | its words | fixed words | none |
| Dock of the system, a mock | width --size-420; height --size-52 | 0 | – | --radius-14 | text --label; ground --navy | --text-13, --weight-400, --leading-body | --layer-widget | default | not clickable | not reached | its words | fixed words | none |
| Whole widget, to open it | – | 0 | – | --radius-24 | text --night; ground transparent; edge 0 solid transparent | --text-14, --weight-400, --leading-body | – | pointer | at least 44 × 44 px, grows with its text | in reading order | “Open One column” | fixed words | pointer over: colours: text --night; ground transparent; edge 0 solid transparent; shadow inset 0 0 0 --space-3 currentColor. pressed: colours: text --night; ground transparent; edge 0 solid transparent; shadow inset 0 0 0 --space-5 currentColor. keyboard focus: outline: --space-3 solid --yellow. off: cursor: default |
| Small columns | min-height 0 | 0 | --space-8 | – | text --night | --text-14, --weight-400, --leading-body | – | default | not clickable | not reached | its words | fixed words | none |
| Small column | – | 0 | --space-4 | – | text --night | --text-12, --weight-600, --leading-body | – | default | not clickable | not reached | its words | columns[] | none |
| Small card | – | --space-4 --space-8 | – | --radius-8 | text --night; ground --sand-soft | --text-12, --weight-600, --leading-body | – | default | not clickable | not reached | its words | fixed words | none |
| Small line of a widget | – | 0 | – | – | text --night | --text-13, --weight-500, --leading-body | – | default | not clickable | not reached | its words | fixed words | none |
| Link in a widget | min-height --size-touch | 0 | – | – | text --night; ground transparent; edge 0 solid transparent | --text-14, --weight-700, --leading-body | --layer-raised | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | fixed words | keyboard focus: outline: --space-3 solid --yellow. off: cursor: default |

## Part: widgets.done_today_1x1

### States

| State | Enters by | Leaves by | Data | Keyboard |
|---|---|---|---|---|
| `loading` | Home opens and nothing was read yet | the answer arrives → normal; there is nothing to show → empty; the read fails → failed | home snapshot: done_today | nothing to press until it is filled |
| `normal` | the data is there | the text grows long → long; the last item goes → empty | home snapshot: done_today | Tab reaches the whole widget, then its buttons; Enter does what a click does |
| `long` | a long title, a large count or Vietnamese text arrives | the long item is done → normal | home snapshot: done_today | Tab reaches the whole widget, then its buttons; Enter does what a click does |
| `empty` | there is nothing to show | something arrives → normal | home snapshot: done_today | Tab reaches the whole widget, then its buttons; Enter does what a click does |
| `failed` | the read fails | click Try again → loading | home snapshot: done_today | Try again has the focus; Enter reads again |

### The seventeen kinds

| Kind | State, or why there is none |
|---|---|
| empty | `widgets.done_today_1x1.empty` |
| loading | `widgets.done_today_1x1.loading` |
| normal | `widgets.done_today_1x1.normal` |
| long text | `widgets.done_today_1x1.long` |
| Vietnamese text | `widgets.done_today_1x1.long` |
| many | `widgets.done_today_1x1.long` |
| too many | `widgets.done_today_1x1.long` |
| pointer over | none: its look is in the Values table, column Changes, measured from desk.css |
| pressed | none: its look is in the Values table, column Changes, measured from desk.css |
| keyboard focus | `widgets.done_today_1x1.failed` |
| disabled with its reason | none: it has no control that can be off |
| at work | none: it reports what the board knows and starts nothing |
| done | none: nothing is finished from here |
| failed | `widgets.done_today_1x1.failed` |
| not connected | none: one state for all of Home, home.board.offline: each widget keeps what it showed |
| changed by somebody else meanwhile | none: the next read draws it anew, with no state of its own |
| no right to change | none: the owner of the computer may use everything on Home |

### Values

| Element | Size | Padding | Gap | Radius | Colours | Type size, weight, line height | Layer | Cursor | Click area on touch | Tab | Screen reader says | Data field | Changes |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Home | – | 0 | – | – | text --night; ground --night | --text-14, --weight-400, --leading-body | – | default | not clickable | not reached | its words | fixed words | none |
| Widget, 1x1 | width --size-140; height --size-140 | --space-15 --space-18 --space-14 | – | --radius-24 | text --night; ground --paper; shadow --shadow-widget | --text-14, --weight-400, --leading-body | --layer-widget | default | not clickable | not reached | “Done today” | fixed words | none |
| Heading of a widget | – | 0 | --space-8 | – | text --night | --text-14, --weight-700, --leading-tight | – | default | not clickable | not reached | its words | fixed words | none |
| Loading bars | – | 0 | --space-10 | – | text --night | --text-14, --weight-400, --leading-body | – | default | not clickable | not reached | its words | fixed words | none |
| Dock of the system, a mock | width --size-420; height --size-52 | 0 | – | --radius-14 | text --label; ground --navy | --text-13, --weight-400, --leading-body | --layer-widget | default | not clickable | not reached | its words | fixed words | none |
| Whole widget, to open it | – | 0 | – | --radius-24 | text --night; ground transparent; edge 0 solid transparent | --text-14, --weight-400, --leading-body | – | pointer | at least 44 × 44 px, grows with its text | in reading order | “Open Done today” | fixed words | pointer over: colours: text --night; ground transparent; edge 0 solid transparent; shadow inset 0 0 0 --space-3 currentColor. pressed: colours: text --night; ground transparent; edge 0 solid transparent; shadow inset 0 0 0 --space-5 currentColor. keyboard focus: outline: --space-3 solid --yellow. off: cursor: default |
| Big number | – | 0 | – | – | text --night | --text-44, --weight-800, --leading-num | – | default | not clickable | not reached | its words | done_today | none |
| Main sentence of a widget | – | 0 | – | – | text --night | --text-17, --weight-700, --leading-big | – | default | not clickable | not reached | its words | fixed words | none |
| Small line of a widget | – | 0 | – | – | text --night | --text-12, --weight-500, --leading-body | – | default | not clickable | not reached | its words | fixed words | none |
| Link in a widget | min-height --size-touch | 0 | – | – | text --night; ground transparent; edge 0 solid transparent | --text-14, --weight-700, --leading-body | --layer-raised | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | fixed words | keyboard focus: outline: --space-3 solid --yellow. off: cursor: default |

## Part: widgets.people_2x1

### States

| State | Enters by | Leaves by | Data | Keyboard |
|---|---|---|---|---|
| `loading` | Home opens and nothing was read yet | the answer arrives → normal; there is nothing to show → empty; the read fails → failed | home snapshot: people | nothing to press until it is filled |
| `normal` | the data is there | the text grows long → long; the last item goes → empty | home snapshot: people | Tab reaches the whole widget, then its buttons; Enter does what a click does |
| `long` | a long title, a large count or Vietnamese text arrives | the long item is done → normal | home snapshot: people | Tab reaches the whole widget, then its buttons; Enter does what a click does |
| `empty` | there is nothing to show | something arrives → normal | home snapshot: people | Tab reaches the whole widget, then its buttons; Enter does what a click does |
| `failed` | the read fails | click Try again → loading | home snapshot: people | Try again has the focus; Enter reads again |

### The seventeen kinds

| Kind | State, or why there is none |
|---|---|
| empty | `widgets.people_2x1.empty` |
| loading | `widgets.people_2x1.loading` |
| normal | `widgets.people_2x1.normal` |
| long text | `widgets.people_2x1.long` |
| Vietnamese text | `widgets.people_2x1.long` |
| many | `widgets.people_2x1.long` |
| too many | `widgets.people_2x1.long` |
| pointer over | none: its look is in the Values table, column Changes, measured from desk.css |
| pressed | none: its look is in the Values table, column Changes, measured from desk.css |
| keyboard focus | `widgets.people_2x1.failed` |
| disabled with its reason | none: it has no control that can be off |
| at work | none: it reports what the board knows and starts nothing |
| done | none: nothing is finished from here |
| failed | `widgets.people_2x1.failed` |
| not connected | none: one state for all of Home, home.board.offline: each widget keeps what it showed |
| changed by somebody else meanwhile | none: the next read draws it anew, with no state of its own |
| no right to change | none: the owner of the computer may use everything on Home |

### Values

| Element | Size | Padding | Gap | Radius | Colours | Type size, weight, line height | Layer | Cursor | Click area on touch | Tab | Screen reader says | Data field | Changes |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Home | – | 0 | – | – | text --night; ground --night | --text-14, --weight-400, --leading-body | – | default | not clickable | not reached | its words | fixed words | none |
| Widget, 2x1 | width --size-294; height --size-140 | --space-15 --space-18 --space-14 | – | --radius-24 | text --night; ground --paper; shadow --shadow-widget | --text-14, --weight-400, --leading-body | --layer-widget | default | not clickable | not reached | “People” | fixed words | none |
| Heading of a widget | – | 0 | --space-8 | – | text --night | --text-14, --weight-700, --leading-tight | – | default | not clickable | not reached | its words | fixed words | none |
| Loading bars | – | 0 | --space-10 | – | text --night | --text-14, --weight-400, --leading-body | – | default | not clickable | not reached | its words | fixed words | none |
| Dock of the system, a mock | width --size-420; height --size-52 | 0 | – | --radius-14 | text --label; ground --navy | --text-13, --weight-400, --leading-body | --layer-widget | default | not clickable | not reached | its words | fixed words | none |
| Whole widget, to open it | – | 0 | – | --radius-24 | text --night; ground transparent; edge 0 solid transparent | --text-14, --weight-400, --leading-body | – | pointer | at least 44 × 44 px, grows with its text | in reading order | “Open People” | fixed words | pointer over: colours: text --night; ground transparent; edge 0 solid transparent; shadow inset 0 0 0 --space-3 currentColor. pressed: colours: text --night; ground transparent; edge 0 solid transparent; shadow inset 0 0 0 --space-5 currentColor. keyboard focus: outline: --space-3 solid --yellow. off: cursor: default |
| Row in a widget | – | 0 | --space-8 | – | text --night | --text-13, --weight-600, --leading-body | – | default | not clickable | not reached | its words | people[] | none |
| Small line of a widget | – | 0 | – | – | text --night | --text-13, --weight-500, --leading-body | – | default | not clickable | not reached | its words | fixed words | none |
| Link in a widget | min-height --size-touch | 0 | – | – | text --night; ground transparent; edge 0 solid transparent | --text-14, --weight-700, --leading-body | --layer-raised | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | fixed words | keyboard focus: outline: --space-3 solid --yellow. off: cursor: default |

## Part: widgets.board_ai_2x1

### States

| State | Enters by | Leaves by | Data | Keyboard |
|---|---|---|---|---|
| `loading` | Home opens and nothing was read yet | the answer arrives → normal; there is nothing to show → empty; the read fails → failed | home snapshot: board_ai | nothing to press until it is filled |
| `normal` | the data is there | the text grows long → long; the last item goes → empty; click Ask the board → field; a change waits for your yes → needs_yes | home snapshot: board_ai | Tab reaches the whole widget, then its buttons; Enter does what a click does |
| `long` | a long title, a large count or Vietnamese text arrives | the long item is done → normal | home snapshot: board_ai | Tab reaches the whole widget, then its buttons; Enter does what a click does |
| `empty` | there is nothing to show | something arrives → normal | home snapshot: board_ai | Tab reaches the whole widget, then its buttons; Enter does what a click does |
| `failed` | the read fails | click Try again → loading | home snapshot: board_ai | Try again has the focus; Enter reads again |
| `field` | Ask the board is clicked | click Send → needs_yes; press Esc → normal | home snapshot: board_ai | Send has the focus; Enter in the field sends too |
| `needs_yes` | Board AI wants to change something | click Yes → normal | home snapshot: board_ai | Yes has the focus |

### The seventeen kinds

| Kind | State, or why there is none |
|---|---|
| empty | `widgets.board_ai_2x1.empty` |
| loading | `widgets.board_ai_2x1.loading` |
| normal | `widgets.board_ai_2x1.normal` |
| long text | `widgets.board_ai_2x1.long` |
| Vietnamese text | `widgets.board_ai_2x1.long` |
| many | `widgets.board_ai_2x1.long` |
| too many | `widgets.board_ai_2x1.long` |
| pointer over | none: its look is in the Values table, column Changes, measured from desk.css |
| pressed | none: its look is in the Values table, column Changes, measured from desk.css |
| keyboard focus | `widgets.board_ai_2x1.failed` |
| disabled with its reason | none: it has no control that can be off |
| at work | `widgets.board_ai_2x1.needs_yes` |
| done | none: nothing is finished from here |
| failed | `widgets.board_ai_2x1.failed` |
| not connected | none: one state for all of Home, home.board.offline: each widget keeps what it showed |
| changed by somebody else meanwhile | none: the next read draws it anew, with no state of its own |
| no right to change | none: the owner of the computer may use everything on Home |

### Values

| Element | Size | Padding | Gap | Radius | Colours | Type size, weight, line height | Layer | Cursor | Click area on touch | Tab | Screen reader says | Data field | Changes |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Home | – | 0 | – | – | text --night; ground --night | --text-14, --weight-400, --leading-body | – | default | not clickable | not reached | its words | fixed words | none |
| Widget, 2x1 | width --size-294; height --size-140 | --space-15 --space-18 --space-14 | – | --radius-24 | text --night; ground --paper; shadow --shadow-widget | --text-14, --weight-400, --leading-body | --layer-widget | default | not clickable | not reached | “Board AI” | fixed words | none |
| Heading of a widget | – | 0 | --space-8 | – | text --night | --text-14, --weight-700, --leading-tight | – | default | not clickable | not reached | its words | fixed words | none |
| Loading bars | – | 0 | --space-10 | – | text --night | --text-14, --weight-400, --leading-body | – | default | not clickable | not reached | its words | fixed words | none |
| Dock of the system, a mock | width --size-420; height --size-52 | 0 | – | --radius-14 | text --label; ground --navy | --text-13, --weight-400, --leading-body | --layer-widget | default | not clickable | not reached | its words | fixed words | none |
| Whole widget, to open it | – | 0 | – | --radius-24 | text --night; ground transparent; edge 0 solid transparent | --text-14, --weight-400, --leading-body | – | pointer | at least 44 × 44 px, grows with its text | in reading order | “Open Board AI” | fixed words | pointer over: colours: text --night; ground transparent; edge 0 solid transparent; shadow inset 0 0 0 --space-3 currentColor. pressed: colours: text --night; ground transparent; edge 0 solid transparent; shadow inset 0 0 0 --space-5 currentColor. keyboard focus: outline: --space-3 solid --yellow. off: cursor: default |
| Small line of a widget | – | 0 | – | – | text --night | --text-13, --weight-500, --leading-body | – | default | not clickable | not reached | its words | board_ai.wish | none |
| Answer button | min-height --size-touch | 0 --space-12 | – | --radius-14 | text --cream; ground --navy; edge 0 solid transparent | --text-15, --weight-700, --leading-body | – | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | fixed words | pointer over: colours: text --cream; ground --navy-hover; edge 0 solid transparent. pressed: colours: text --cream; ground --night; edge 0 solid transparent. keyboard focus: outline: --space-3 solid --yellow. off: cursor: default |
| Link in a widget | min-height --size-touch | 0 | – | – | text --night; ground transparent; edge 0 solid transparent | --text-14, --weight-700, --leading-body | --layer-raised | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | fixed words | keyboard focus: outline: --space-3 solid --yellow. off: cursor: default |
| Field of an answer | width 100%; min-height --size-touch | 0 --space-14 | – | --radius-14 | text --night; ground --paper; edge --edge solid --line-field | --text-15, --weight-400, --leading-body | – | default | at least 44 × 44 px, 44 px high | in reading order | “Ask about the board” | fixed words | keyboard focus: outline: --space-3 solid --yellow |
| Answer button, second | min-height --size-touch | 0 --space-12 | – | --radius-14 | text --night; ground --butter-soft; edge --edge solid --night | --text-15, --weight-700, --leading-body | – | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | fixed words | pointer over: colours: text --night; ground --butter; edge --edge solid --night. pressed: colours: text --night; ground --sand; edge --edge solid --night. keyboard focus: outline: --space-3 solid --yellow. off: cursor: default |

## Part: widgets.apps_2x1

### States

| State | Enters by | Leaves by | Data | Keyboard |
|---|---|---|---|---|
| `loading` | Home opens and nothing was read yet | the answer arrives → normal; there is nothing to show → empty; the read fails → failed | home snapshot: apps | nothing to press until it is filled |
| `normal` | the data is there | the text grows long → long; the last item goes → empty | home snapshot: apps | Tab reaches the whole widget, then its buttons; Enter does what a click does |
| `long` | a long title, a large count or Vietnamese text arrives | the long item is done → normal | home snapshot: apps | Tab reaches the whole widget, then its buttons; Enter does what a click does |
| `empty` | there is nothing to show | something arrives → normal | home snapshot: apps | Tab reaches the whole widget, then its buttons; Enter does what a click does |
| `failed` | the read fails | click Try again → loading | home snapshot: apps | Try again has the focus; Enter reads again |

### The seventeen kinds

| Kind | State, or why there is none |
|---|---|
| empty | `widgets.apps_2x1.empty` |
| loading | `widgets.apps_2x1.loading` |
| normal | `widgets.apps_2x1.normal` |
| long text | `widgets.apps_2x1.long` |
| Vietnamese text | `widgets.apps_2x1.long` |
| many | `widgets.apps_2x1.long` |
| too many | `widgets.apps_2x1.long` |
| pointer over | none: its look is in the Values table, column Changes, measured from desk.css |
| pressed | none: its look is in the Values table, column Changes, measured from desk.css |
| keyboard focus | `widgets.apps_2x1.failed` |
| disabled with its reason | none: it has no control that can be off |
| at work | none: it reports what the board knows and starts nothing |
| done | none: nothing is finished from here |
| failed | `widgets.apps_2x1.failed` |
| not connected | none: one state for all of Home, home.board.offline: each widget keeps what it showed |
| changed by somebody else meanwhile | none: the next read draws it anew, with no state of its own |
| no right to change | none: the owner of the computer may use everything on Home |

### Values

| Element | Size | Padding | Gap | Radius | Colours | Type size, weight, line height | Layer | Cursor | Click area on touch | Tab | Screen reader says | Data field | Changes |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Home | – | 0 | – | – | text --night; ground --night | --text-14, --weight-400, --leading-body | – | default | not clickable | not reached | its words | fixed words | none |
| Widget, 2x1 | width --size-294; height --size-140 | --space-15 --space-18 --space-14 | – | --radius-24 | text --cream; ground --navy-deep; shadow --shadow-widget | --text-14, --weight-400, --leading-body | --layer-widget | default | not clickable | not reached | “Apps” | fixed words | none |
| Heading of a widget | – | 0 | --space-8 | – | text --cream | --text-14, --weight-700, --leading-tight | – | default | not clickable | not reached | its words | fixed words | none |
| Loading bars | – | 0 | --space-10 | – | text --cream | --text-14, --weight-400, --leading-body | – | default | not clickable | not reached | its words | fixed words | none |
| Dock of the system, a mock | width --size-420; height --size-52 | 0 | – | --radius-14 | text --label; ground --navy | --text-13, --weight-400, --leading-body | --layer-widget | default | not clickable | not reached | its words | fixed words | none |
| Whole widget, to open it | – | 0 | – | --radius-24 | text --cream; ground transparent; edge 0 solid transparent | --text-14, --weight-400, --leading-body | – | pointer | at least 44 × 44 px, grows with its text | in reading order | “Open Apps” | fixed words | pointer over: colours: text --cream; ground transparent; edge 0 solid transparent; shadow inset 0 0 0 --space-3 currentColor. pressed: colours: text --cream; ground transparent; edge 0 solid transparent; shadow inset 0 0 0 --space-5 currentColor. keyboard focus: outline: --space-3 solid --yellow. off: cursor: default |
| Apps in a widget | – | 0 | --space-8 | – | text --cream | --text-14, --weight-400, --leading-body | --layer-raised | default | not clickable | not reached | its words | fixed words | none |
| App | min-height --size-touch | 0 --space-12 | – | --radius-14 | text --cream; ground --navy; edge 0 solid transparent | --text-15, --weight-700, --leading-body | – | pointer | at least 44 × 44 px, 44 px high | in reading order | “Open Mail” | fixed words | pointer over: colours: text --cream; ground --navy-hover; edge 0 solid transparent. pressed: colours: text --cream; ground --night; edge 0 solid transparent. keyboard focus: outline: --space-3 solid --yellow. off: cursor: default |
| All apps | min-height --size-touch | 0 --space-12 | – | --radius-14 | text --night; ground --butter-soft; edge --edge solid --night | --text-15, --weight-700, --leading-body | – | pointer | at least 44 × 44 px, 44 px high | in reading order | “All apps” | fixed words | pointer over: colours: text --night; ground --butter; edge --edge solid --night. pressed: colours: text --night; ground --sand; edge --edge solid --night. keyboard focus: outline: --space-3 solid --yellow. off: cursor: default |
| Small line of a widget | – | 0 | – | – | text --cream | --text-13, --weight-500, --leading-body | – | default | not clickable | not reached | its words | fixed words | none |
| Link in a widget | min-height --size-touch | 0 | – | – | text --cream; ground transparent; edge 0 solid transparent | --text-14, --weight-700, --leading-body | --layer-raised | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | fixed words | keyboard focus: outline: --space-3 solid --yellow. off: cursor: default |

## Part: widgets.apps_1x1

### States

| State | Enters by | Leaves by | Data | Keyboard |
|---|---|---|---|---|
| `loading` | Home opens and nothing was read yet | the answer arrives → normal; there is nothing to show → empty; the read fails → failed | home snapshot: apps | nothing to press until it is filled |
| `normal` | the data is there | the text grows long → long; the last item goes → empty | home snapshot: apps | Tab reaches the whole widget, then its buttons; Enter does what a click does |
| `long` | a long title, a large count or Vietnamese text arrives | the long item is done → normal | home snapshot: apps | Tab reaches the whole widget, then its buttons; Enter does what a click does |
| `empty` | there is nothing to show | something arrives → normal | home snapshot: apps | Tab reaches the whole widget, then its buttons; Enter does what a click does |
| `failed` | the read fails | click Try again → loading | home snapshot: apps | Try again has the focus; Enter reads again |

### The seventeen kinds

| Kind | State, or why there is none |
|---|---|
| empty | `widgets.apps_1x1.empty` |
| loading | `widgets.apps_1x1.loading` |
| normal | `widgets.apps_1x1.normal` |
| long text | `widgets.apps_1x1.long` |
| Vietnamese text | `widgets.apps_1x1.long` |
| many | `widgets.apps_1x1.long` |
| too many | `widgets.apps_1x1.long` |
| pointer over | none: its look is in the Values table, column Changes, measured from desk.css |
| pressed | none: its look is in the Values table, column Changes, measured from desk.css |
| keyboard focus | `widgets.apps_1x1.failed` |
| disabled with its reason | none: it has no control that can be off |
| at work | none: it reports what the board knows and starts nothing |
| done | none: nothing is finished from here |
| failed | `widgets.apps_1x1.failed` |
| not connected | none: one state for all of Home, home.board.offline: each widget keeps what it showed |
| changed by somebody else meanwhile | none: the next read draws it anew, with no state of its own |
| no right to change | none: the owner of the computer may use everything on Home |

### Values

| Element | Size | Padding | Gap | Radius | Colours | Type size, weight, line height | Layer | Cursor | Click area on touch | Tab | Screen reader says | Data field | Changes |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Home | – | 0 | – | – | text --night; ground --night | --text-14, --weight-400, --leading-body | – | default | not clickable | not reached | its words | fixed words | none |
| Widget, 1x1 | width --size-140; height --size-140 | --space-15 --space-18 --space-14 | – | --radius-24 | text --cream; ground --navy-deep; shadow --shadow-widget | --text-14, --weight-400, --leading-body | --layer-widget | default | not clickable | not reached | “Apps” | fixed words | none |
| Heading of a widget | – | 0 | --space-8 | – | text --cream | --text-14, --weight-700, --leading-tight | – | default | not clickable | not reached | its words | fixed words | none |
| Loading bars | – | 0 | --space-10 | – | text --cream | --text-14, --weight-400, --leading-body | – | default | not clickable | not reached | its words | fixed words | none |
| Dock of the system, a mock | width --size-420; height --size-52 | 0 | – | --radius-14 | text --label; ground --navy | --text-13, --weight-400, --leading-body | --layer-widget | default | not clickable | not reached | its words | fixed words | none |
| Whole widget, to open it | – | 0 | – | --radius-24 | text --cream; ground transparent; edge 0 solid transparent | --text-14, --weight-400, --leading-body | – | pointer | at least 44 × 44 px, grows with its text | in reading order | “Open Apps” | fixed words | pointer over: colours: text --cream; ground transparent; edge 0 solid transparent; shadow inset 0 0 0 --space-3 currentColor. pressed: colours: text --cream; ground transparent; edge 0 solid transparent; shadow inset 0 0 0 --space-5 currentColor. keyboard focus: outline: --space-3 solid --yellow. off: cursor: default |
| Folded apps | height 100% | 0 | --space-4 | – | text --cream | --text-14, --weight-400, --leading-body | – | default | not clickable | not reached | nothing | apps[] | none |
| Folded app | width --size-30; height --size-30 | 0 | – | --radius-8 | text --cream; ground --navy | --text-12, --weight-700, --leading-body | – | default | not clickable | not reached | its words | fixed words | none |
| Small line of a widget | – | 0 | – | – | text --cream | --text-12, --weight-500, --leading-body | – | default | not clickable | not reached | its words | fixed words | none |
| Link in a widget | min-height --size-touch | 0 | – | – | text --cream; ground transparent; edge 0 solid transparent | --text-14, --weight-700, --leading-body | --layer-raised | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | fixed words | keyboard focus: outline: --space-3 solid --yellow. off: cursor: default |

## Part: widgets.open_board_2x1

### States

| State | Enters by | Leaves by | Data | Keyboard |
|---|---|---|---|---|
| `loading` | Home opens and nothing was read yet | the answer arrives → normal; there is nothing to show → empty; the read fails → failed | home snapshot: open_board | nothing to press until it is filled |
| `normal` | the data is there | the text grows long → long; the last item goes → empty; the pointer is over the widget → hover; Tab reaches the widget → focus | home snapshot: open_board | Tab reaches the whole widget, then its buttons; Enter does what a click does |
| `long` | a long title, a large count or Vietnamese text arrives | the long item is done → normal | home snapshot: open_board | Tab reaches the whole widget, then its buttons; Enter does what a click does |
| `empty` | there is nothing to show | something arrives → normal | home snapshot: open_board | Tab reaches the whole widget, then its buttons; Enter does what a click does |
| `failed` | the read fails | click Try again → loading | home snapshot: open_board | Try again has the focus; Enter reads again |
| `hover` | the pointer comes over the widget | the widget is pressed → pressed; the pointer leaves → normal | home snapshot: open_board | Tab reaches the whole widget, then its buttons; Enter does what a click does |
| `pressed` | the widget is held down | the pointer releases the widget: the board opens in the app → normal | home snapshot: open_board | Tab reaches the whole widget, then its buttons; Enter does what a click does |
| `focus` | Tab reaches the widget | Tab moves on → normal | home snapshot: open_board | the widget has the focus; Enter opens the board in the app |

### The seventeen kinds

| Kind | State, or why there is none |
|---|---|
| empty | `widgets.open_board_2x1.empty` |
| loading | `widgets.open_board_2x1.loading` |
| normal | `widgets.open_board_2x1.normal` |
| long text | `widgets.open_board_2x1.long` |
| Vietnamese text | `widgets.open_board_2x1.long` |
| many | `widgets.open_board_2x1.long` |
| too many | `widgets.open_board_2x1.long` |
| pointer over | `widgets.open_board_2x1.hover` |
| pressed | `widgets.open_board_2x1.pressed` |
| keyboard focus | `widgets.open_board_2x1.focus` |
| disabled with its reason | none: it has no control that can be off |
| at work | none: it reports what the board knows and starts nothing |
| done | none: nothing is finished from here |
| failed | `widgets.open_board_2x1.failed` |
| not connected | none: one state for all of Home, home.board.offline: each widget keeps what it showed |
| changed by somebody else meanwhile | none: the next read draws it anew, with no state of its own |
| no right to change | none: the owner of the computer may use everything on Home |

### Values

| Element | Size | Padding | Gap | Radius | Colours | Type size, weight, line height | Layer | Cursor | Click area on touch | Tab | Screen reader says | Data field | Changes |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Home | – | 0 | – | – | text --night; ground --night | --text-14, --weight-400, --leading-body | – | default | not clickable | not reached | its words | fixed words | none |
| Widget, 2x1 | width --size-294; height --size-140 | --space-15 --space-18 --space-14 | – | --radius-24 | text --cream; ground --navy; shadow --shadow-widget | --text-14, --weight-400, --leading-body | --layer-widget | default | not clickable | not reached | “Open board” | fixed words | none |
| Heading of a widget | – | 0 | --space-8 | – | text --cream | --text-14, --weight-700, --leading-tight | – | default | not clickable | not reached | its words | fixed words | none |
| Loading bars | – | 0 | --space-10 | – | text --cream | --text-14, --weight-400, --leading-body | – | default | not clickable | not reached | its words | fixed words | none |
| Dock of the system, a mock | width --size-420; height --size-52 | 0 | – | --radius-14 | text --label; ground --navy | --text-13, --weight-400, --leading-body | --layer-widget | default | not clickable | not reached | its words | fixed words | none |
| Whole widget, to open it | – | 0 | – | --radius-24 | text --cream; ground transparent; edge 0 solid transparent | --text-14, --weight-400, --leading-body | – | pointer | at least 44 × 44 px, grows with its text | in reading order | “Open Open board” | fixed words | pointer over: colours: text --cream; ground transparent; edge 0 solid transparent; shadow inset 0 0 0 --space-3 currentColor. pressed: colours: text --cream; ground transparent; edge 0 solid transparent; shadow inset 0 0 0 --space-5 currentColor. keyboard focus: outline: --space-3 solid --yellow. off: cursor: default |
| Small line of a widget | – | 0 | – | – | text --cream | --text-13, --weight-500, --leading-body | – | default | not clickable | not reached | its words | project.name | none |
| Main sentence of a widget | – | 0 | – | – | text --cream | --text-20, --weight-700, --leading-big | – | default | not clickable | not reached | its words | fixed words | none |
| Link in a widget | min-height --size-touch | 0 | – | – | text --cream; ground transparent; edge 0 solid transparent | --text-14, --weight-700, --leading-body | --layer-raised | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | fixed words | keyboard focus: outline: --space-3 solid --yellow. off: cursor: default |

## Part: widgets.open_board_1x1

### States

| State | Enters by | Leaves by | Data | Keyboard |
|---|---|---|---|---|
| `loading` | Home opens and nothing was read yet | the answer arrives → normal; there is nothing to show → empty; the read fails → failed | home snapshot: open_board | nothing to press until it is filled |
| `normal` | the data is there | the text grows long → long; the last item goes → empty | home snapshot: open_board | Tab reaches the whole widget, then its buttons; Enter does what a click does |
| `long` | a long title, a large count or Vietnamese text arrives | the long item is done → normal | home snapshot: open_board | Tab reaches the whole widget, then its buttons; Enter does what a click does |
| `empty` | there is nothing to show | something arrives → normal | home snapshot: open_board | Tab reaches the whole widget, then its buttons; Enter does what a click does |
| `failed` | the read fails | click Try again → loading | home snapshot: open_board | Try again has the focus; Enter reads again |

### The seventeen kinds

| Kind | State, or why there is none |
|---|---|
| empty | `widgets.open_board_1x1.empty` |
| loading | `widgets.open_board_1x1.loading` |
| normal | `widgets.open_board_1x1.normal` |
| long text | `widgets.open_board_1x1.long` |
| Vietnamese text | `widgets.open_board_1x1.long` |
| many | `widgets.open_board_1x1.long` |
| too many | `widgets.open_board_1x1.long` |
| pointer over | none: its look is in the Values table, column Changes, measured from desk.css |
| pressed | none: its look is in the Values table, column Changes, measured from desk.css |
| keyboard focus | `widgets.open_board_1x1.failed` |
| disabled with its reason | none: it has no control that can be off |
| at work | none: it reports what the board knows and starts nothing |
| done | none: nothing is finished from here |
| failed | `widgets.open_board_1x1.failed` |
| not connected | none: one state for all of Home, home.board.offline: each widget keeps what it showed |
| changed by somebody else meanwhile | none: the next read draws it anew, with no state of its own |
| no right to change | none: the owner of the computer may use everything on Home |

### Values

| Element | Size | Padding | Gap | Radius | Colours | Type size, weight, line height | Layer | Cursor | Click area on touch | Tab | Screen reader says | Data field | Changes |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Home | – | 0 | – | – | text --night; ground --night | --text-14, --weight-400, --leading-body | – | default | not clickable | not reached | its words | fixed words | none |
| Widget, 1x1 | width --size-140; height --size-140 | --space-15 --space-18 --space-14 | – | --radius-24 | text --cream; ground --navy; shadow --shadow-widget | --text-14, --weight-400, --leading-body | --layer-widget | default | not clickable | not reached | “Open board” | fixed words | none |
| Heading of a widget | – | 0 | --space-8 | – | text --cream | --text-14, --weight-700, --leading-tight | – | default | not clickable | not reached | its words | fixed words | none |
| Loading bars | – | 0 | --space-10 | – | text --cream | --text-14, --weight-400, --leading-body | – | default | not clickable | not reached | its words | fixed words | none |
| Dock of the system, a mock | width --size-420; height --size-52 | 0 | – | --radius-14 | text --label; ground --navy | --text-13, --weight-400, --leading-body | --layer-widget | default | not clickable | not reached | its words | fixed words | none |
| Whole widget, to open it | – | 0 | – | --radius-24 | text --cream; ground transparent; edge 0 solid transparent | --text-14, --weight-400, --leading-body | – | pointer | at least 44 × 44 px, grows with its text | in reading order | “Open Open board” | fixed words | pointer over: colours: text --cream; ground transparent; edge 0 solid transparent; shadow inset 0 0 0 --space-3 currentColor. pressed: colours: text --cream; ground transparent; edge 0 solid transparent; shadow inset 0 0 0 --space-5 currentColor. keyboard focus: outline: --space-3 solid --yellow. off: cursor: default |
| Main sentence of a widget | – | 0 | – | – | text --cream | --text-17, --weight-700, --leading-big | – | default | not clickable | not reached | its words | fixed words | none |
| Small line of a widget | – | 0 | – | – | text --cream | --text-12, --weight-500, --leading-body | – | default | not clickable | not reached | its words | project.name | none |
| Link in a widget | min-height --size-touch | 0 | – | – | text --cream; ground transparent; edge 0 solid transparent | --text-14, --weight-700, --leading-body | --layer-raised | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | fixed words | keyboard focus: outline: --space-3 solid --yellow. off: cursor: default |

## Part: widgets.new_ticket_1x1

### States

| State | Enters by | Leaves by | Data | Keyboard |
|---|---|---|---|---|
| `loading` | Home opens and nothing was read yet | the answer arrives → normal; there is nothing to show → empty; the read fails → failed | home snapshot: new_ticket | nothing to press until it is filled |
| `normal` | the data is there | the text grows long → long; the last item goes → empty | home snapshot: new_ticket | Tab reaches the whole widget, then its buttons; Enter does what a click does |
| `long` | a long title, a large count or Vietnamese text arrives | the long item is done → normal | home snapshot: new_ticket | Tab reaches the whole widget, then its buttons; Enter does what a click does |
| `empty` | there is nothing to show | something arrives → normal | home snapshot: new_ticket | Tab reaches the whole widget, then its buttons; Enter does what a click does |
| `failed` | the read fails | click Try again → loading | home snapshot: new_ticket | Try again has the focus; Enter reads again |

### The seventeen kinds

| Kind | State, or why there is none |
|---|---|
| empty | `widgets.new_ticket_1x1.empty` |
| loading | `widgets.new_ticket_1x1.loading` |
| normal | `widgets.new_ticket_1x1.normal` |
| long text | `widgets.new_ticket_1x1.long` |
| Vietnamese text | `widgets.new_ticket_1x1.long` |
| many | `widgets.new_ticket_1x1.long` |
| too many | `widgets.new_ticket_1x1.long` |
| pointer over | none: its look is in the Values table, column Changes, measured from desk.css |
| pressed | none: its look is in the Values table, column Changes, measured from desk.css |
| keyboard focus | `widgets.new_ticket_1x1.failed` |
| disabled with its reason | none: it has no control that can be off |
| at work | none: it reports what the board knows and starts nothing |
| done | none: nothing is finished from here |
| failed | `widgets.new_ticket_1x1.failed` |
| not connected | none: one state for all of Home, home.board.offline: each widget keeps what it showed |
| changed by somebody else meanwhile | none: the next read draws it anew, with no state of its own |
| no right to change | none: the owner of the computer may use everything on Home |

### Values

| Element | Size | Padding | Gap | Radius | Colours | Type size, weight, line height | Layer | Cursor | Click area on touch | Tab | Screen reader says | Data field | Changes |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Home | – | 0 | – | – | text --night; ground --night | --text-14, --weight-400, --leading-body | – | default | not clickable | not reached | its words | fixed words | none |
| Widget, 1x1 | width --size-140; height --size-140 | --space-15 --space-18 --space-14 | – | --radius-24 | text --night; ground --paper; shadow --shadow-widget | --text-14, --weight-400, --leading-body | --layer-widget | default | not clickable | not reached | “New ticket” | fixed words | none |
| Heading of a widget | – | 0 | --space-8 | – | text --night | --text-14, --weight-700, --leading-tight | – | default | not clickable | not reached | its words | fixed words | none |
| Loading bars | – | 0 | --space-10 | – | text --night | --text-14, --weight-400, --leading-body | – | default | not clickable | not reached | its words | fixed words | none |
| Dock of the system, a mock | width --size-420; height --size-52 | 0 | – | --radius-14 | text --label; ground --navy | --text-13, --weight-400, --leading-body | --layer-widget | default | not clickable | not reached | its words | fixed words | none |
| Whole widget, to open it | – | 0 | – | --radius-24 | text --night; ground transparent; edge 0 solid transparent | --text-14, --weight-400, --leading-body | – | pointer | at least 44 × 44 px, grows with its text | in reading order | “Open New ticket” | fixed words | pointer over: colours: text --night; ground transparent; edge 0 solid transparent; shadow inset 0 0 0 --space-3 currentColor. pressed: colours: text --night; ground transparent; edge 0 solid transparent; shadow inset 0 0 0 --space-5 currentColor. keyboard focus: outline: --space-3 solid --yellow. off: cursor: default |
| Big number | – | 0 | – | – | text --night | --text-44, --weight-800, --leading-num | – | default | not clickable | not reached | its words | fixed words | none |
| Main sentence of a widget | – | 0 | – | – | text --night | --text-17, --weight-700, --leading-big | – | default | not clickable | not reached | its words | fixed words | none |
| Small line of a widget | – | 0 | – | – | text --night | --text-12, --weight-500, --leading-body | – | default | not clickable | not reached | its words | project.name | none |
| Link in a widget | min-height --size-touch | 0 | – | – | text --night; ground transparent; edge 0 solid transparent | --text-14, --weight-700, --leading-body | --layer-raised | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | fixed words | keyboard focus: outline: --space-3 solid --yellow. off: cursor: default |

## Part: widgets.release_6x1

### States

| State | Enters by | Leaves by | Data | Keyboard |
|---|---|---|---|---|
| `loading` | Home opens and nothing was read yet | the answer arrives → normal; there is nothing to show → empty; the read fails → failed | home snapshot: release | nothing to press until it is filled |
| `normal` | the data is there | the text grows long → long; the last item goes → empty; the release holds more than 14 tickets → many; the release holds more than 30 tickets → too_many; every ticket is in → ready | home snapshot: release | Tab reaches the whole widget, then its buttons; Enter does what a click does |
| `long` | a long title, a large count or Vietnamese text arrives | the long item is done → normal | home snapshot: release | Tab reaches the whole widget, then its buttons; Enter does what a click does |
| `empty` | there is nothing to show | something arrives → normal | home snapshot: release | Tab reaches the whole widget, then its buttons; Enter does what a click does |
| `failed` | the read fails | click Try again → loading | home snapshot: release | Try again has the focus; Enter reads again |
| `many` | the release has more than 14 tickets: the stones are smaller | tickets leave the release → normal | home snapshot: release | Tab reaches the whole widget, then its buttons; Enter does what a click does |
| `too_many` | the release has more than 30 tickets: one bar | tickets leave the release → normal | home snapshot: release | Tab reaches the whole widget, then its buttons; Enter does what a click does |
| `ready` | every ticket is in | a ticket is added → normal | home snapshot: release | Tab reaches the whole widget, then its buttons; Enter does what a click does |

### The seventeen kinds

| Kind | State, or why there is none |
|---|---|
| empty | `widgets.release_6x1.empty` |
| loading | `widgets.release_6x1.loading` |
| normal | `widgets.release_6x1.normal` |
| long text | `widgets.release_6x1.long` |
| Vietnamese text | `widgets.release_6x1.long` |
| many | `widgets.release_6x1.many` |
| too many | `widgets.release_6x1.too_many` |
| pointer over | none: its look is in the Values table, column Changes, measured from desk.css |
| pressed | none: its look is in the Values table, column Changes, measured from desk.css |
| keyboard focus | `widgets.release_6x1.failed` |
| disabled with its reason | none: it has no control that can be off |
| at work | none: it reports what the board knows and starts nothing |
| done | `widgets.release_6x1.ready` |
| failed | `widgets.release_6x1.failed` |
| not connected | none: one state for all of Home, home.board.offline: each widget keeps what it showed |
| changed by somebody else meanwhile | none: the next read draws it anew, with no state of its own |
| no right to change | none: the owner of the computer may use everything on Home |

### Values

| Element | Size | Padding | Gap | Radius | Colours | Type size, weight, line height | Layer | Cursor | Click area on touch | Tab | Screen reader says | Data field | Changes |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Home | – | 0 | – | – | text --night; ground --night | --text-14, --weight-400, --leading-body | – | default | not clickable | not reached | its words | fixed words | none |
| Widget, 6x1 | width --size-910; height --size-140 | --space-15 --space-18 --space-14 | – | --radius-24 | text --cream; ground --navy; shadow --shadow-widget | --text-14, --weight-400, --leading-body | --layer-widget | default | not clickable | not reached | “Release” | fixed words | none |
| Heading of a widget | – | 0 | --space-8 | – | text --cream | --text-14, --weight-700, --leading-tight | – | default | not clickable | not reached | its words | fixed words | none |
| Loading bars | – | 0 | --space-10 | – | text --cream | --text-14, --weight-400, --leading-body | – | default | not clickable | not reached | its words | fixed words | none |
| Dock of the system, a mock | width --size-420; height --size-52 | 0 | – | --radius-14 | text --label; ground --navy | --text-13, --weight-400, --leading-body | --layer-widget | default | not clickable | not reached | its words | fixed words | none |
| Whole widget, to open it | – | 0 | – | --radius-24 | text --cream; ground transparent; edge 0 solid transparent | --text-14, --weight-400, --leading-body | – | pointer | at least 44 × 44 px, grows with its text | in reading order | “Open Release” | fixed words | pointer over: colours: text --cream; ground transparent; edge 0 solid transparent; shadow inset 0 0 0 --space-3 currentColor. pressed: colours: text --cream; ground transparent; edge 0 solid transparent; shadow inset 0 0 0 --space-5 currentColor. keyboard focus: outline: --space-3 solid --yellow. off: cursor: default |
| Main sentence of a widget | – | 0 | – | – | text --cream | --text-20, --weight-700, --leading-big | – | default | not clickable | not reached | its words | release.in, release.total | none |
| Bar | height --size-10 | 0 | – | --radius-6 | text --cream; ground --paper; edge --edge solid --line-field; edge colour --line-navy | --text-14, --weight-400, --leading-body | – | default | not clickable | not reached | nothing | release.in, release.total | none |
| Small line of a widget | – | 0 | – | – | text --cream | --text-13, --weight-500, --leading-body | – | default | not clickable | not reached | its words | fixed words | none |
| Link in a widget | min-height --size-touch | 0 | – | – | text --cream; ground transparent; edge 0 solid transparent | --text-14, --weight-700, --leading-body | --layer-raised | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | fixed words | keyboard focus: outline: --space-3 solid --yellow. off: cursor: default |
