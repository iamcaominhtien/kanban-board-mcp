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
| Open board and New ticket, long text | Their words are fixed; what grows is the project name, shown only when Home shows another project than the app | No long state: a person cannot tell which project “New ticket” fills |
| A 1 × 1 whose number has four characters (“1.2k”) | The number stands alone, without the drawing | A smaller number: it cannot be read from a chair |
| A team name in “Day so far” | More than 9 letters are cut to 8 and three dots; the tooltip has the whole name | A wider column: the hours lose a quarter of their room |
| A release with every ticket in | The stones are cream, because the widget is green | Green stones: they cannot be seen |
| Release | It is the 25th widget, 6 × 1, in “Work going on” | Part of the board head: the board of `WidgetKit` lists it as a widget |

## “Your turn” and the question card of A3

The widget is a smaller drawing of the same question (`question.md`), not the card itself. What is not the same, and why:

| On the card of A3 | In the widget | Why |
|---|---|---|
| “Suggested” on an option | No mark; the suggested option is the first, navy button | No room for a chip on a button of this size |
| “At 14:28 it goes on with the suggestion.” | “At 14:40 it goes on with “In the URL”.” under the question in 2 × 2 (the question is cut after three lines); “At 14:40: In the URL” beside the heading in 3 × 1; neither in 1 × 1, which shows a count. A question that only waits shows no time | The widget marks no option as suggested, so it names it. A person who only glances learns that an answer will be taken for them |
| “Later, remind me in 10 min” | Not there | No room for a third control. The reminder is set on the card in the app. The widget keeps a question until it is answered or withdrawn, or its time passes and the suggestion is taken; then it shows the next one, or “Next up” |
| “Sent in 10 s” with Undo | “In the URL: sent in 10 s” with Undo | The widget says which answer goes, because the options are gone |
| “Sent”, then “The team goes on.” | “Answered. Frontend team goes on.” | One sentence, and it names the team, because the question is gone from the widget |
| Change, after the ten seconds | Not there | Changed in the ticket chat, as on the card |

## Before and after

New: the app has no widgets today.

<!-- made by check.mjs --write: do not edit below -->

## Part: widgets.your_turn_2x2

### States

| State | Enters by | Leaves by | Data | Keyboard |
|---|---|---|---|---|
| `loading` | Home opens and nothing was read yet | the answer arrives → normal; there is nothing to show → empty; the read fails → failed | home snapshot: questions[] | nothing to press until it is filled |
| `normal` | the data is there | the text grows long → long; it is answered or withdrawn in the app, or its time passes, and no other question waits → empty; the pointer is over an answer → hover; Tab reaches an answer → focus; click In the URL → sent; a question without choices arrives → text_field; click In memory after the run ended → answer_failed; three more questions arrive → several | home snapshot: questions[] | Tab reaches the whole widget, then its buttons; Enter does what a click does |
| `long` | a long title, a large count or Vietnamese text arrives | the long item is done → normal | home snapshot: questions[] | Tab reaches the whole widget, then its buttons; Enter does what a click does |
| `empty` | there is nothing to show | something arrives → normal | home snapshot: questions[] | Tab reaches the whole widget, then its buttons; Enter does what a click does |
| `failed` | the read fails | click Try again → loading | home snapshot: questions[] | Try again has the focus; Enter reads again |
| `hover` | the pointer comes over an answer | it is pressed → pressed; the pointer leaves → normal | home snapshot: questions[] | Tab reaches the whole widget, then its buttons; Enter does what a click does |
| `pressed` | an answer is held down | the pointer releases it → sent | home snapshot: questions[] | Tab reaches the whole widget, then its buttons; Enter does what a click does |
| `focus` | Tab reaches an answer | press Enter → sent; Tab moves on → normal | home snapshot: questions[] | the first answer has the focus; Enter sends it |
| `sent` | an answer is chosen; it goes after 10 s | click Undo → normal; the 10 s are over → sending | home snapshot: questions[] | Undo has the focus |
| `sending` | the 10 s passed: the answer is on its way | the server takes the answer → answered; the run has ended meanwhile → answer_failed | home snapshot: questions[] | nothing to press |
| `answered` | the answer went | click Show the next question → normal | home snapshot: questions[] | the link has the focus |
| `answer_failed` | the answer could not be sent; why stays for 6 s | the 6 s are over → normal | home snapshot: questions[] | Tab reaches the whole widget, then its buttons; Enter does what a click does |
| `text_field` | the question has no choices | press Enter → sent | home snapshot: questions[] | Send has the focus; the field takes it only when clicked; Enter in the field sends |
| `several` | more questions wait: the heading counts them; the widget shows the oldest | click In the URL → sent; this question is answered or withdrawn in the app, or its time passes: the next one shows → normal | home snapshot: questions[] | Tab reaches the whole widget, then its buttons; Enter does what a click does |

### The seventeen kinds

| Kind | State, or why there is none |
|---|---|
| empty | `widgets.your_turn_2x2.empty` |
| loading | `widgets.your_turn_2x2.loading` |
| normal | `widgets.your_turn_2x2.normal` |
| long text | `widgets.your_turn_2x2.long` |
| Vietnamese text | `widgets.your_turn_2x2.long` |
| many | `widgets.your_turn_2x2.several` |
| too many | `widgets.your_turn_2x2.long` |
| pointer over | `widgets.your_turn_2x2.hover` |
| pressed | `widgets.your_turn_2x2.pressed` |
| keyboard focus | `widgets.your_turn_2x2.focus` |
| disabled with its reason | `home.board.offline` |
| at work | `widgets.your_turn_2x2.sending` |
| done | `widgets.your_turn_2x2.answered` |
| failed | `widgets.your_turn_2x2.failed` |
| not connected | none: one state for all of Home, home.board.offline: each widget keeps what it showed |
| changed by somebody else meanwhile | `widgets.your_turn_2x2.answer_failed` |
| no right to change | none: the owner of the computer may use everything on Home |

### Values

| Element | Size | Padding | Gap | Radius | Colours | Type size, weight, line height | Layer | Cursor | Click area on touch | Tab | Screen reader says | Data field | Changes |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Home | – | 0 | – | – | text --night; ground --night | --text-14, --weight-400, --leading-body | – | default | not clickable | not reached | its words | fixed words | none |
| Widget, 2x2 | width --size-294; height --size-294 | 0 | – | --radius-24 | text --night; ground --orange; shadow --shadow-widget | --text-14, --weight-400, --leading-body | --layer-widget | default | not clickable | not reached | “Your turn” | fixed words | none |
| Whole widget, to open it | – | 0 | – | --radius-24 | text --night; ground transparent; edge 0 solid transparent | --text-14, --weight-400, --leading-body | --layer-raised | pointer | at least 44 × 44 px, grows with its text | in reading order | “Open Your turn” | fixed words | pointer over: colours: text --night; ground transparent; edge 0 solid transparent; shadow --shadow-hit. pressed: colours: text --night; ground transparent; edge 0 solid transparent; shadow --shadow-hit-pressed. keyboard focus: outline: --space-3 solid --yellow. off: cursor: default |
| Heading of a widget | – | 0 | --space-8 | – | text --night | --text-14, --weight-700, --leading-tight | – | default | not clickable | not reached | its words | fixed words | none |
| Main sentence of a widget, 25 px | – | 0 | – | – | text --night | --text-25, --weight-700, --leading-big | – | default | not clickable | not reached | its words | questions[].text | none |
| Small line of a widget | – | 0 | – | – | text --night | --text-13, --weight-500, --leading-body | – | default | not clickable | not reached | its words | questions[].default_at, questions[].options | none |
| Answer button | min-height --size-touch | 0 --space-12 | – | --radius-14 | text --cream; ground --night; edge 0 solid transparent | --text-15, --weight-700, --leading-body | --layer-widget | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | questions[].options | pointer over: colours: text --cream; ground --navy-hover; edge 0 solid transparent. pressed: colours: text --cream; ground --navy; edge 0 solid transparent. keyboard focus: outline: --space-3 solid --yellow. off: cursor: default |
| Answer button, second | min-height --size-touch | 0 --space-12 | – | --radius-14 | text --night; ground --butter-soft; edge 0 solid transparent | --text-15, --weight-700, --leading-body | --layer-widget | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | questions[].options | pointer over: colours: text --night; ground --butter; edge 0 solid transparent. pressed: colours: text --night; ground --sand; edge 0 solid transparent. keyboard focus: outline: --space-3 solid --yellow. off: cursor: default |
| Dock of the system, a mock | width --size-420; height --size-52 | 0 | – | --radius-14 | text --label; ground --navy | --text-13, --weight-400, --leading-body | --layer-widget | default | not clickable | not reached | its words | fixed words | none |
| Big number | – | 0 | – | – | text --night | --text-58, --weight-800, --leading-num | – | default | not clickable | not reached | its words | questions.length | none |
| Main sentence of a widget, 17 px | – | 0 | – | – | text --night | --text-17, --weight-700, --leading-big | – | default | not clickable | not reached | its words | done_today | none |
| Link in a widget | min-height --size-touch | 0 | – | – | text --night; ground transparent; edge 0 solid transparent | --text-14, --weight-700, --leading-body | --layer-widget | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | fixed words | keyboard focus: outline: --space-3 solid --yellow. off: cursor: default |
| Main sentence of a widget | – | 0 | – | – | text --night | --text-20, --weight-700, --leading-big | – | default | not clickable | not reached | its words | questions[].answer, questions[].text | none |
| Field of an answer | width 100%; min-height --size-touch | 0 --space-14 | – | --radius-14 | text --night; ground --paper; edge --edge solid --line-field | --text-15, --weight-400, --leading-body | --layer-widget | default | at least 44 × 44 px, 44 px high | in reading order | “Your answer” | fixed words | keyboard focus: outline: --space-3 solid --yellow |
| Loading bars | – | 0 | --space-10 | – | text --night | --text-14, --weight-400, --leading-body | – | default | not clickable | not reached | its words | fixed words | none |

## Part: widgets.your_turn_3x1

### States

| State | Enters by | Leaves by | Data | Keyboard |
|---|---|---|---|---|
| `loading` | Home opens and nothing was read yet | the answer arrives → normal; there is nothing to show → empty; the read fails → failed | home snapshot: questions[] | nothing to press until it is filled |
| `normal` | the data is there | the text grows long → long; it is answered or withdrawn in the app, or its time passes, and no other question waits → empty; click In the URL → sent; a question without choices arrives → text_field; click In memory after the run ended → answer_failed | home snapshot: questions[] | Tab reaches the whole widget, then its buttons; Enter does what a click does |
| `long` | a long title, a large count or Vietnamese text arrives | the long item is done → normal | home snapshot: questions[] | Tab reaches the whole widget, then its buttons; Enter does what a click does |
| `empty` | there is nothing to show | something arrives → normal | home snapshot: questions[] | Tab reaches the whole widget, then its buttons; Enter does what a click does |
| `failed` | the read fails | click Try again → loading | home snapshot: questions[] | Try again has the focus; Enter reads again |
| `sent` | an answer is chosen; it goes after 10 s | click Undo → normal; the 10 s are over → sending | home snapshot: questions[] | Undo has the focus |
| `sending` | the 10 s passed: the answer is on its way | the server takes the answer → answered; the run has ended meanwhile → answer_failed | home snapshot: questions[] | nothing to press |
| `answered` | the answer went | click Show the next question → normal | home snapshot: questions[] | the link has the focus |
| `answer_failed` | the answer could not be sent; why stays for 6 s | the 6 s are over → normal | home snapshot: questions[] | Tab reaches the whole widget, then its buttons; Enter does what a click does |
| `text_field` | the question has no choices | press Enter → sent | home snapshot: questions[] | Send has the focus; the field takes it only when clicked; Enter in the field sends |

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
| disabled with its reason | `home.board.offline` |
| at work | `widgets.your_turn_3x1.sending` |
| done | `widgets.your_turn_3x1.answered` |
| failed | `widgets.your_turn_3x1.failed` |
| not connected | none: one state for all of Home, home.board.offline: each widget keeps what it showed |
| changed by somebody else meanwhile | `widgets.your_turn_3x1.answer_failed` |
| no right to change | none: the owner of the computer may use everything on Home |

### Values

| Element | Size | Padding | Gap | Radius | Colours | Type size, weight, line height | Layer | Cursor | Click area on touch | Tab | Screen reader says | Data field | Changes |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Home | – | 0 | – | – | text --night; ground --night | --text-14, --weight-400, --leading-body | – | default | not clickable | not reached | its words | fixed words | none |
| Widget, 3x1 | width --size-448; height --size-140 | 0 | – | --radius-24 | text --night; ground --orange; shadow --shadow-widget | --text-14, --weight-400, --leading-body | --layer-widget | default | not clickable | not reached | “Your turn” | fixed words | none |
| Whole widget, to open it | – | 0 | – | --radius-24 | text --night; ground transparent; edge 0 solid transparent | --text-14, --weight-400, --leading-body | --layer-raised | pointer | at least 44 × 44 px, grows with its text | in reading order | “Open Your turn” | fixed words | pointer over: colours: text --night; ground transparent; edge 0 solid transparent; shadow --shadow-hit. pressed: colours: text --night; ground transparent; edge 0 solid transparent; shadow --shadow-hit-pressed. keyboard focus: outline: --space-3 solid --yellow. off: cursor: default |
| Heading of a widget | – | 0 | --space-8 | – | text --night | --text-14, --weight-700, --leading-tight | – | default | not clickable | not reached | its words | fixed words | none |
| Main sentence of a widget, 17 px | max-width --size-300 | 0 | – | – | text --night | --text-17, --weight-700, --leading-big | – | default | not clickable | not reached | its words | questions[].text, done_today | none |
| Answer button | min-height --size-touch | 0 --space-12 | – | --radius-14 | text --cream; ground --night; edge 0 solid transparent | --text-15, --weight-700, --leading-body | --layer-widget | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | questions[].options | pointer over: colours: text --cream; ground --navy-hover; edge 0 solid transparent. pressed: colours: text --cream; ground --navy; edge 0 solid transparent. keyboard focus: outline: --space-3 solid --yellow. off: cursor: default |
| Answer button, second | min-height --size-touch | 0 --space-12 | – | --radius-14 | text --night; ground --butter-soft; edge 0 solid transparent | --text-15, --weight-700, --leading-body | --layer-widget | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | questions[].options | pointer over: colours: text --night; ground --butter; edge 0 solid transparent. pressed: colours: text --night; ground --sand; edge 0 solid transparent. keyboard focus: outline: --space-3 solid --yellow. off: cursor: default |
| Dock of the system, a mock | width --size-420; height --size-52 | 0 | – | --radius-14 | text --label; ground --navy | --text-13, --weight-400, --leading-body | --layer-widget | default | not clickable | not reached | its words | fixed words | none |
| Small line of a widget | – | 0 | – | – | text --night | --text-13, --weight-500, --leading-body | – | default | not clickable | not reached | its words (status) | questions[].options | none |
| Link in a widget | min-height --size-touch | 0 | – | – | text --night; ground transparent; edge 0 solid transparent | --text-14, --weight-700, --leading-body | --layer-widget | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | fixed words | keyboard focus: outline: --space-3 solid --yellow. off: cursor: default |
| Main sentence of a widget | max-width --size-300 | 0 | – | – | text --night | --text-20, --weight-700, --leading-big | – | default | not clickable | not reached | its words | questions[].answer, questions[].text | none |
| Field of an answer | width 100%; min-height --size-touch | 0 --space-14 | – | --radius-14 | text --night; ground --paper; edge --edge solid --line-field | --text-15, --weight-400, --leading-body | --layer-widget | default | at least 44 × 44 px, 44 px high | in reading order | “Your answer” | fixed words | keyboard focus: outline: --space-3 solid --yellow |
| Loading bars | – | 0 | --space-10 | – | text --night | --text-14, --weight-400, --leading-body | – | default | not clickable | not reached | its words | fixed words | none |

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
| Widget, 1x1 | width --size-140; height --size-140 | 0 | – | --radius-24 | text --night; ground --orange; shadow --shadow-widget | --text-14, --weight-400, --leading-body | --layer-widget | default | not clickable | not reached | “Your turn” | fixed words | none |
| Whole widget, to open it | – | 0 | – | --radius-24 | text --night; ground transparent; edge 0 solid transparent | --text-14, --weight-400, --leading-body | --layer-raised | pointer | at least 44 × 44 px, grows with its text | in reading order | “Open Your turn” | fixed words | pointer over: colours: text --night; ground transparent; edge 0 solid transparent; shadow --shadow-hit. pressed: colours: text --night; ground transparent; edge 0 solid transparent; shadow --shadow-hit-pressed. keyboard focus: outline: --space-3 solid --yellow. off: cursor: default |
| Big number | – | 0 | – | – | text --night | --text-58, --weight-800, --leading-num | – | default | not clickable | not reached | its words | questions.length | none |
| Main sentence of a widget, 17 px | – | 0 | – | – | text --night | --text-17, --weight-700, --leading-big | – | default | not clickable | not reached | its words | fixed words | none |
| Dock of the system, a mock | width --size-420; height --size-52 | 0 | – | --radius-14 | text --label; ground --navy | --text-13, --weight-400, --leading-body | --layer-widget | default | not clickable | not reached | its words | fixed words | none |
| Heading of a widget | – | 0 | --space-8 | – | text --night | --text-14, --weight-700, --leading-tight | – | default | not clickable | not reached | its words | fixed words | none |
| Loading bars | – | 0 | --space-10 | – | text --night | --text-14, --weight-400, --leading-body | – | default | not clickable | not reached | its words | fixed words | none |
| Small line of a widget | – | 0 | – | – | text --night | --text-13, --weight-500, --leading-body | – | default | not clickable | not reached | its words | fixed words | none |
| Link in a widget | min-height --size-touch | 0 | – | – | text --night; ground transparent; edge 0 solid transparent | --text-14, --weight-700, --leading-body | --layer-widget | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | fixed words | keyboard focus: outline: --space-3 solid --yellow. off: cursor: default |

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
| Widget, 1x1 | width --size-140; height --size-140 | 0 | – | --radius-24 | text --night; ground --yellow; shadow --shadow-widget | --text-14, --weight-400, --leading-body | --layer-widget | default | not clickable | not reached | “Review” | fixed words | none |
| Whole widget, to open it | – | 0 | – | --radius-24 | text --night; ground transparent; edge 0 solid transparent | --text-14, --weight-400, --leading-body | --layer-raised | pointer | at least 44 × 44 px, grows with its text | in reading order | “Open Review” | fixed words | pointer over: colours: text --night; ground transparent; edge 0 solid transparent; shadow --shadow-hit. pressed: colours: text --night; ground transparent; edge 0 solid transparent; shadow --shadow-hit-pressed. keyboard focus: outline: --space-3 solid --yellow. off: cursor: default |
| Big number | – | 0 | – | – | text --night | --text-58, --weight-800, --leading-num | – | default | not clickable | not reached | its words | reviews.length | none |
| Main sentence of a widget, 17 px | – | 0 | – | – | text --night | --text-17, --weight-700, --leading-big | – | default | not clickable | not reached | its words | fixed words | none |
| Dock of the system, a mock | width --size-420; height --size-52 | 0 | – | --radius-14 | text --label; ground --navy | --text-13, --weight-400, --leading-body | --layer-widget | default | not clickable | not reached | its words | fixed words | none |
| Heading of a widget | – | 0 | --space-8 | – | text --night | --text-14, --weight-700, --leading-tight | – | default | not clickable | not reached | its words | fixed words | none |
| Small line of a widget | – | 0 | – | – | text --night | --text-13, --weight-500, --leading-body | – | default | not clickable | not reached | its words | fixed words | none |
| Loading bars | – | 0 | --space-10 | – | text --night | --text-14, --weight-400, --leading-body | – | default | not clickable | not reached | its words | fixed words | none |
| Link in a widget | min-height --size-touch | 0 | – | – | text --night; ground transparent; edge 0 solid transparent | --text-14, --weight-700, --leading-body | --layer-widget | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | fixed words | keyboard focus: outline: --space-3 solid --yellow. off: cursor: default |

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
| Widget, 2x1 | width --size-294; height --size-140 | 0 | – | --radius-24 | text --night; ground --yellow; shadow --shadow-widget | --text-14, --weight-400, --leading-body | --layer-widget | default | not clickable | not reached | “Review” | fixed words | none |
| Whole widget, to open it | – | 0 | – | --radius-24 | text --night; ground transparent; edge 0 solid transparent | --text-14, --weight-400, --leading-body | --layer-raised | pointer | at least 44 × 44 px, grows with its text | in reading order | “Open Review” | fixed words | pointer over: colours: text --night; ground transparent; edge 0 solid transparent; shadow --shadow-hit. pressed: colours: text --night; ground transparent; edge 0 solid transparent; shadow --shadow-hit-pressed. keyboard focus: outline: --space-3 solid --yellow. off: cursor: default |
| Heading of a widget | – | 0 | --space-8 | – | text --night | --text-14, --weight-700, --leading-tight | – | default | not clickable | not reached | its words | fixed words | none |
| Row in a widget | – | 0 | – | – | text --night | --text-14, --weight-400, --leading-body | – | default | not clickable | not reached | its words | reviews[] | none |
| Main sentence of a widget, 16 px | – | 0 | – | – | text --night | --text-16, --weight-700, --leading-big | – | default | not clickable | not reached | its words | reviews[].title | none |
| Small line of a widget | – | 0 | – | – | text --night | --text-13, --weight-500, --leading-body | – | default | not clickable | not reached | its words | reviews[].by, reviews[].since | none |
| Dock of the system, a mock | width --size-420; height --size-52 | 0 | – | --radius-14 | text --label; ground --navy | --text-13, --weight-400, --leading-body | --layer-widget | default | not clickable | not reached | its words | fixed words | none |
| Loading bars | – | 0 | --space-10 | – | text --night | --text-14, --weight-400, --leading-body | – | default | not clickable | not reached | its words | fixed words | none |
| Link in a widget | min-height --size-touch | 0 | – | – | text --night; ground transparent; edge 0 solid transparent | --text-14, --weight-700, --leading-body | --layer-widget | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | fixed words | keyboard focus: outline: --space-3 solid --yellow. off: cursor: default |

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
| Widget, 1x1 | width --size-140; height --size-140 | 0 | – | --radius-24 | text --night; ground --late; shadow --shadow-widget | --text-14, --weight-400, --leading-body | --layer-widget | default | not clickable | not reached | “Overdue” | fixed words | none |
| Whole widget, to open it | – | 0 | – | --radius-24 | text --night; ground transparent; edge 0 solid transparent | --text-14, --weight-400, --leading-body | --layer-raised | pointer | at least 44 × 44 px, grows with its text | in reading order | “Open Overdue” | fixed words | pointer over: colours: text --night; ground transparent; edge 0 solid transparent; shadow --shadow-hit. pressed: colours: text --night; ground transparent; edge 0 solid transparent; shadow --shadow-hit-pressed. keyboard focus: outline: --space-3 solid --yellow. off: cursor: default |
| Big number | – | 0 | – | – | text --night | --text-58, --weight-800, --leading-num | – | default | not clickable | not reached | its words | overdue.length | none |
| Main sentence of a widget, 17 px | – | 0 | – | – | text --night | --text-17, --weight-700, --leading-big | – | default | not clickable | not reached | its words | fixed words | none |
| Small line of a widget | – | 0 | – | – | text --night | --text-13, --weight-500, --leading-body | – | default | not clickable | not reached | its words | overdue[].due | none |
| Dock of the system, a mock | width --size-420; height --size-52 | 0 | – | --radius-14 | text --label; ground --navy | --text-13, --weight-400, --leading-body | --layer-widget | default | not clickable | not reached | its words | fixed words | none |
| Heading of a widget | – | 0 | --space-8 | – | text --night | --text-14, --weight-700, --leading-tight | – | default | not clickable | not reached | its words | fixed words | none |
| Loading bars | – | 0 | --space-10 | – | text --night | --text-14, --weight-400, --leading-body | – | default | not clickable | not reached | its words | fixed words | none |
| Link in a widget | min-height --size-touch | 0 | – | – | text --night; ground transparent; edge 0 solid transparent | --text-14, --weight-700, --leading-body | --layer-widget | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | fixed words | keyboard focus: outline: --space-3 solid --yellow. off: cursor: default |

## Part: widgets.next_up_2x1

### States

| State | Enters by | Leaves by | Data | Keyboard |
|---|---|---|---|---|
| `loading` | Home opens and nothing was read yet | the answer arrives → normal; there is nothing to show → empty; the read fails → failed | home snapshot: next_up | nothing to press until it is filled |
| `normal` | the data is there | the text grows long → long; the last item goes → empty; the pointer is over the widget → hover; Tab reaches the widget → focus; click the widget → confirm; the run cannot start → start_failed; the team is deleted → no_team | home snapshot: next_up | Tab reaches the whole widget, then its buttons; Enter does what a click does |
| `long` | a long title, a large count or Vietnamese text arrives | the long item is done → normal | home snapshot: next_up | Tab reaches the whole widget, then its buttons; Enter does what a click does |
| `empty` | there is nothing to show | something arrives → normal | home snapshot: next_up | Tab reaches the whole widget, then its buttons; Enter does what a click does |
| `failed` | the read fails | click Try again → loading | home snapshot: next_up | Try again has the focus; Enter reads again |
| `hover` | the pointer comes over the widget | it is pressed → pressed; the pointer leaves → normal | home snapshot: next_up | Tab reaches the whole widget, then its buttons; Enter does what a click does |
| `pressed` | the widget is held down | the pointer releases it → confirm | home snapshot: next_up | Tab reaches the whole widget, then its buttons; Enter does what a click does |
| `focus` | Tab reaches the widget | press Enter → confirm; Tab moves on → normal | home snapshot: next_up | the widget has the focus; Enter asks |
| `confirm` | the widget is clicked: it asks first | click Start → started; click Not now → normal | home snapshot: next_up | Start has the focus |
| `started` | Start is clicked in the question | the next ticket comes up → normal | home snapshot: next_up | Tab reaches the whole widget, then its buttons; Enter does what a click does |
| `start_failed` | the run cannot start: the reason of the app stays for 6 s | the 6 s are over → normal | home snapshot: next_up | Tab reaches the whole widget, then its buttons; Enter does what a click does |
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
| pointer over | `widgets.next_up_2x1.hover` |
| pressed | `widgets.next_up_2x1.pressed` |
| keyboard focus | `widgets.next_up_2x1.focus` |
| disabled with its reason | `widgets.next_up_2x1.no_team`, `home.board.offline` |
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
| Widget, 2x1 | width --size-294; height --size-140 | 0 | – | --radius-24 | text --night; ground --butter; shadow --shadow-widget | --text-14, --weight-400, --leading-body | --layer-widget | default | not clickable | not reached | “Next up” | fixed words | none |
| Whole widget, to open it | – | 0 | – | --radius-24 | text --night; ground transparent; edge 0 solid transparent | --text-14, --weight-400, --leading-body | --layer-raised | pointer | at least 44 × 44 px, grows with its text | in reading order | “Start the next ticket” | fixed words | pointer over: colours: text --night; ground transparent; edge 0 solid transparent; shadow --shadow-hit. pressed: colours: text --night; ground transparent; edge 0 solid transparent; shadow --shadow-hit-pressed. keyboard focus: outline: --space-3 solid --yellow. off: cursor: default |
| Heading of a widget | – | 0 | --space-8 | – | text --night | --text-14, --weight-700, --leading-tight | – | default | not clickable | not reached | its words | fixed words | none |
| Main sentence of a widget, 20 px | max-width --size-200 | 0 | – | – | text --night | --text-20, --weight-700, --leading-big | – | default | not clickable | not reached | its words | next_up.title | none |
| Small line of a widget | – | 0 | – | – | text --night | --text-13, --weight-500, --leading-body | – | default | not clickable | not reached | its words | next_up.priority | none |
| Dock of the system, a mock | width --size-420; height --size-52 | 0 | – | --radius-14 | text --label; ground --navy | --text-13, --weight-400, --leading-body | --layer-widget | default | not clickable | not reached | its words | fixed words | none |
| Answer button | min-height --size-touch | 0 --space-12 | – | --radius-14 | text --cream; ground --night; edge 0 solid transparent | --text-15, --weight-700, --leading-body | --layer-widget | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | fixed words | pointer over: colours: text --cream; ground --navy-hover; edge 0 solid transparent. pressed: colours: text --cream; ground --navy; edge 0 solid transparent. keyboard focus: outline: --space-3 solid --yellow. off: cursor: default |
| Answer button, second | min-height --size-touch | 0 --space-12 | – | --radius-14 | text --night; ground --butter-soft; edge 0 solid transparent | --text-15, --weight-700, --leading-body | --layer-widget | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | fixed words | pointer over: colours: text --night; ground --butter; edge 0 solid transparent. pressed: colours: text --night; ground --sand; edge 0 solid transparent. keyboard focus: outline: --space-3 solid --yellow. off: cursor: default |
| Main sentence of a widget | – | 0 | – | – | text --night | --text-20, --weight-700, --leading-big | – | default | not clickable | not reached | its words | next_up.title | none |
| Loading bars | – | 0 | --space-10 | – | text --night | --text-14, --weight-400, --leading-body | – | default | not clickable | not reached | its words | fixed words | none |
| Link in a widget | min-height --size-touch | 0 | – | – | text --night; ground transparent; edge 0 solid transparent | --text-14, --weight-700, --leading-body | --layer-widget | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | fixed words | keyboard focus: outline: --space-3 solid --yellow. off: cursor: default |

## Part: widgets.ready_to_close_2x1

### States

| State | Enters by | Leaves by | Data | Keyboard |
|---|---|---|---|---|
| `loading` | Home opens and nothing was read yet | the answer arrives → normal; there is nothing to show → empty; the read fails → failed | home snapshot: ready_to_close | nothing to press until it is filled |
| `normal` | the data is there | the text grows long → long; the last item goes → empty; the pointer is over the widget → hover; Tab reaches the widget → focus; click the widget → confirm; the server refuses to close it → close_failed | home snapshot: ready_to_close | Tab reaches the whole widget, then its buttons; Enter does what a click does |
| `long` | a long title, a large count or Vietnamese text arrives | the long item is done → normal | home snapshot: ready_to_close | Tab reaches the whole widget, then its buttons; Enter does what a click does |
| `empty` | there is nothing to show | something arrives → normal | home snapshot: ready_to_close | Tab reaches the whole widget, then its buttons; Enter does what a click does |
| `failed` | the read fails | click Try again → loading | home snapshot: ready_to_close | Try again has the focus; Enter reads again |
| `hover` | the pointer comes over the widget | it is pressed → pressed; the pointer leaves → normal | home snapshot: ready_to_close | Tab reaches the whole widget, then its buttons; Enter does what a click does |
| `pressed` | the widget is held down | the pointer releases it → confirm | home snapshot: ready_to_close | Tab reaches the whole widget, then its buttons; Enter does what a click does |
| `focus` | Tab reaches the widget | press Enter → confirm; Tab moves on → normal | home snapshot: ready_to_close | the widget has the focus; Enter asks |
| `confirm` | the widget is clicked: it asks first | click Close → closed; click Keep → normal | home snapshot: ready_to_close | Close has the focus |
| `closed` | Close is clicked | another ticket is finished → normal | home snapshot: ready_to_close | Tab reaches the whole widget, then its buttons; Enter does what a click does |
| `close_failed` | the server refuses; why stays for 6 s and nothing changes | the 6 s are over → normal | home snapshot: ready_to_close | Tab reaches the whole widget, then its buttons; Enter does what a click does |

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
| disabled with its reason | `home.board.offline` |
| at work | none: it reports what the board knows and starts nothing |
| done | `widgets.ready_to_close_2x1.closed` |
| failed | `widgets.ready_to_close_2x1.failed` |
| not connected | none: one state for all of Home, home.board.offline: each widget keeps what it showed |
| changed by somebody else meanwhile | `widgets.ready_to_close_2x1.close_failed` |
| no right to change | none: the owner of the computer may use everything on Home |

### Values

| Element | Size | Padding | Gap | Radius | Colours | Type size, weight, line height | Layer | Cursor | Click area on touch | Tab | Screen reader says | Data field | Changes |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Home | – | 0 | – | – | text --night; ground --night | --text-14, --weight-400, --leading-body | – | default | not clickable | not reached | its words | fixed words | none |
| Widget, 2x1 | width --size-294; height --size-140 | 0 | – | --radius-24 | text --night; ground --green; shadow --shadow-widget | --text-14, --weight-400, --leading-body | --layer-widget | default | not clickable | not reached | “Ready to close” | fixed words | none |
| Whole widget, to open it | – | 0 | – | --radius-24 | text --night; ground transparent; edge 0 solid transparent | --text-14, --weight-400, --leading-body | --layer-raised | pointer | at least 44 × 44 px, grows with its text | in reading order | “Close the ticket” | fixed words | pointer over: colours: text --night; ground transparent; edge 0 solid transparent; shadow --shadow-hit. pressed: colours: text --night; ground transparent; edge 0 solid transparent; shadow --shadow-hit-pressed. keyboard focus: outline: --space-3 solid --yellow. off: cursor: default |
| Heading of a widget | – | 0 | --space-8 | – | text --night | --text-14, --weight-700, --leading-tight | – | default | not clickable | not reached | its words | fixed words | none |
| Main sentence of a widget, 20 px | max-width --size-180 | 0 | – | – | text --night | --text-20, --weight-700, --leading-big | – | default | not clickable | not reached | its words | ready_to_close[].title | none |
| Small line of a widget | – | 0 | – | – | text --night | --text-13, --weight-500, --leading-body | – | default | not clickable | not reached | its words | ready_to_close[].criteria_done, ready_to_close[].tests_pass | none |
| Dock of the system, a mock | width --size-420; height --size-52 | 0 | – | --radius-14 | text --label; ground --navy | --text-13, --weight-400, --leading-body | --layer-widget | default | not clickable | not reached | its words | fixed words | none |
| Answer button | min-height --size-touch | 0 --space-12 | – | --radius-14 | text --cream; ground --night; edge 0 solid transparent | --text-15, --weight-700, --leading-body | --layer-widget | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | fixed words | pointer over: colours: text --cream; ground --navy-hover; edge 0 solid transparent. pressed: colours: text --cream; ground --navy; edge 0 solid transparent. keyboard focus: outline: --space-3 solid --yellow. off: cursor: default |
| Answer button, second | min-height --size-touch | 0 --space-12 | – | --radius-14 | text --night; ground --butter-soft; edge 0 solid transparent | --text-15, --weight-700, --leading-body | --layer-widget | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | fixed words | pointer over: colours: text --night; ground --butter; edge 0 solid transparent. pressed: colours: text --night; ground --sand; edge 0 solid transparent. keyboard focus: outline: --space-3 solid --yellow. off: cursor: default |
| Main sentence of a widget | – | 0 | – | – | text --night | --text-20, --weight-700, --leading-big | – | default | not clickable | not reached | its words | ready_to_close[].title | none |
| Loading bars | – | 0 | --space-10 | – | text --night | --text-14, --weight-400, --leading-body | – | default | not clickable | not reached | its words | fixed words | none |
| Link in a widget | min-height --size-touch | 0 | – | – | text --night; ground transparent; edge 0 solid transparent | --text-14, --weight-700, --leading-body | --layer-widget | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | fixed words | keyboard focus: outline: --space-3 solid --yellow. off: cursor: default |

## Part: widgets.away_2x1

### States

| State | Enters by | Leaves by | Data | Keyboard |
|---|---|---|---|---|
| `loading` | Home opens and nothing was read yet | the answer arrives → normal; there is nothing to show → empty; the read fails → failed | home snapshot: away | nothing to press until it is filled |
| `normal` | the data is there | the text grows long → long; 5 minutes pass after you came back → empty | home snapshot: away | Tab reaches the whole widget, then its buttons; Enter does what a click does |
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
| Widget, 2x1 | width --size-294; height --size-140 | 0 | – | --radius-24 | text --night; ground --card-todo; shadow --shadow-widget | --text-14, --weight-400, --leading-body | --layer-widget | default | not clickable | not reached | “While you were away” | fixed words | none |
| Whole widget, to open it | – | 0 | – | --radius-24 | text --night; ground transparent; edge 0 solid transparent | --text-14, --weight-400, --leading-body | --layer-raised | pointer | at least 44 × 44 px, grows with its text | in reading order | “Open While you were away” | fixed words | pointer over: colours: text --night; ground transparent; edge 0 solid transparent; shadow --shadow-hit. pressed: colours: text --night; ground transparent; edge 0 solid transparent; shadow --shadow-hit-pressed. keyboard focus: outline: --space-3 solid --yellow. off: cursor: default |
| Heading of a widget | – | 0 | --space-8 | – | text --night | --text-14, --weight-700, --leading-tight | – | default | not clickable | not reached | its words | fixed words | none |
| Big number | – | 0 | – | – | text --blue | --text-50, --weight-800, --leading-num | – | default | not clickable | not reached | its words | away.moved, away.questions, away.failed_runs | none |
| Small line of a widget | – | 0 | – | – | text --night | --text-13, --weight-500, --leading-body | – | default | not clickable | not reached | its words | fixed words | none |
| Dock of the system, a mock | width --size-420; height --size-52 | 0 | – | --radius-14 | text --label; ground --navy | --text-13, --weight-400, --leading-body | --layer-widget | default | not clickable | not reached | its words | fixed words | none |
| Loading bars | – | 0 | --space-10 | – | text --night | --text-14, --weight-400, --leading-body | – | default | not clickable | not reached | its words | fixed words | none |
| Link in a widget | min-height --size-touch | 0 | – | – | text --night; ground transparent; edge 0 solid transparent | --text-14, --weight-700, --leading-body | --layer-widget | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | fixed words | keyboard focus: outline: --space-3 solid --yellow. off: cursor: default |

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
| Widget, 2x1 | width --size-294; height --size-140 | 0 | – | --radius-24 | text --night; ground --sky; shadow --shadow-widget | --text-14, --weight-400, --leading-body | --layer-widget | default | not clickable | not reached | “Waiting on someone” | fixed words | none |
| Whole widget, to open it | – | 0 | – | --radius-24 | text --night; ground transparent; edge 0 solid transparent | --text-14, --weight-400, --leading-body | --layer-raised | pointer | at least 44 × 44 px, grows with its text | in reading order | “Open Waiting on someone” | fixed words | pointer over: colours: text --night; ground transparent; edge 0 solid transparent; shadow --shadow-hit. pressed: colours: text --night; ground transparent; edge 0 solid transparent; shadow --shadow-hit-pressed. keyboard focus: outline: --space-3 solid --yellow. off: cursor: default |
| Heading of a widget | – | 0 | --space-8 | – | text --night | --text-14, --weight-700, --leading-tight | – | default | not clickable | not reached | its words | fixed words | none |
| Row in a widget | – | 0 | --space-8 | – | text --night | --text-14, --weight-400, --leading-body | – | default | not clickable | not reached | its words | waiting_on[] | none |
| Dock of the system, a mock | width --size-420; height --size-52 | 0 | – | --radius-14 | text --label; ground --navy | --text-13, --weight-400, --leading-body | --layer-widget | default | not clickable | not reached | its words | fixed words | none |
| Small line of a widget | – | 0 | – | – | text --night | --text-13, --weight-500, --leading-body | – | default | not clickable | not reached | its words | fixed words | none |
| Loading bars | – | 0 | --space-10 | – | text --night | --text-14, --weight-400, --leading-body | – | default | not clickable | not reached | its words | fixed words | none |
| Link in a widget | min-height --size-touch | 0 | – | – | text --night; ground transparent; edge 0 solid transparent | --text-14, --weight-700, --leading-body | --layer-widget | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | fixed words | keyboard focus: outline: --space-3 solid --yellow. off: cursor: default |

## Part: widgets.ticket_2x1

### States

| State | Enters by | Leaves by | Data | Keyboard |
|---|---|---|---|---|
| `loading` | Home opens and nothing was read yet | the answer arrives → normal; there is nothing to show → empty; the read fails → failed | home snapshot: ticket | nothing to press until it is filled |
| `normal` | the data is there | the text grows long → long; the last item goes → empty; the run asks a question → waits; your own Claude Code takes the ticket → own; no step for 25 min → quiet; the tests do not start → failed_run; the run ends well → finished | home snapshot: ticket | Tab reaches the whole widget, then its buttons; Enter does what a click does |
| `long` | a long title, a large count or Vietnamese text arrives | the long item is done → normal | home snapshot: ticket | Tab reaches the whole widget, then its buttons; Enter does what a click does |
| `empty` | there is nothing to show | something arrives → normal | home snapshot: ticket | Tab reaches the whole widget, then its buttons; Enter does what a click does |
| `failed` | the read fails | click Try again → loading | home snapshot: ticket | Try again has the focus; Enter reads again |
| `waits` | the run asks a question | the run goes on → normal | home snapshot: ticket | Tab reaches the whole widget, then its buttons; Enter does what a click does |
| `own` | your own Claude Code works on it | the run goes on → normal | home snapshot: ticket | Tab reaches the whole widget, then its buttons; Enter does what a click does |
| `quiet` | no step for 25 min | the run goes on → normal | home snapshot: ticket | Tab reaches the whole widget, then its buttons; Enter does what a click does |
| `failed_run` | the tests do not start | the run goes on → normal | home snapshot: ticket | Tab reaches the whole widget, then its buttons; Enter does what a click does |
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
| Widget, 2x1 | width --size-294; height --size-140 | 0 | – | --radius-24 | text --night; ground --work; shadow --shadow-widget | --text-14, --weight-400, --leading-body | --layer-widget | default | not clickable | not reached | “Ticket” | fixed words | none |
| Whole widget, to open it | – | 0 | – | --radius-24 | text --night; ground transparent; edge 0 solid transparent | --text-14, --weight-400, --leading-body | --layer-raised | pointer | at least 44 × 44 px, grows with its text | in reading order | “Open Ticket” | fixed words | pointer over: colours: text --night; ground transparent; edge 0 solid transparent; shadow --shadow-hit. pressed: colours: text --night; ground transparent; edge 0 solid transparent; shadow --shadow-hit-pressed. keyboard focus: outline: --space-3 solid --yellow. off: cursor: default |
| Heading of a widget | – | 0 | --space-8 | – | text --night | --text-14, --weight-700, --leading-tight | – | default | not clickable | not reached | its words | fixed words | none |
| Main sentence of a widget, 18 px | – | 0 | – | – | text --night | --text-18, --weight-700, --leading-big | – | default | not clickable | not reached | its words | ticket.title | none |
| Small line of a widget | – | 0 | – | – | text --night | --text-13, --weight-500, --leading-body | – | default | not clickable | not reached | its words | ticket.note | none |
| Dock of the system, a mock | width --size-420; height --size-52 | 0 | – | --radius-14 | text --label; ground --navy | --text-13, --weight-400, --leading-body | --layer-widget | default | not clickable | not reached | its words | fixed words | none |
| Loading bars | – | 0 | --space-10 | – | text --night | --text-14, --weight-400, --leading-body | – | default | not clickable | not reached | its words | fixed words | none |
| Link in a widget | min-height --size-touch | 0 | – | – | text --night; ground transparent; edge 0 solid transparent | --text-14, --weight-700, --leading-body | --layer-widget | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | fixed words | keyboard focus: outline: --space-3 solid --yellow. off: cursor: default |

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
| Widget, 2x1 | width --size-294; height --size-140 | 0 | – | --radius-24 | text --cream; ground --blue; shadow --shadow-widget | --text-14, --weight-400, --leading-body | --layer-widget | default | not clickable | not reached | “At work” | fixed words | none |
| Whole widget, to open it | – | 0 | – | --radius-24 | text --cream; ground transparent; edge 0 solid transparent | --text-14, --weight-400, --leading-body | --layer-raised | pointer | at least 44 × 44 px, grows with its text | in reading order | “Open At work” | fixed words | pointer over: colours: text --cream; ground transparent; edge 0 solid transparent; shadow --shadow-hit. pressed: colours: text --cream; ground transparent; edge 0 solid transparent; shadow --shadow-hit-pressed. keyboard focus: outline: --space-3 solid --yellow. off: cursor: default |
| Big number | – | 0 | – | – | text --cream | --text-74, --weight-800, --leading-num | – | default | not clickable | not reached | its words | columns[].tickets[].run_id | none |
| Main sentence of a widget, 18 px | – | 0 | – | – | text --cream | --text-18, --weight-700, --leading-big | – | default | not clickable | not reached | its words | fixed words | none |
| Small line of a widget | – | 0 | – | – | text --cream | --text-13, --weight-500, --leading-body | – | default | not clickable | not reached | its words | questions.length | none |
| Dock of the system, a mock | width --size-420; height --size-52 | 0 | – | --radius-14 | text --label; ground --navy | --text-13, --weight-400, --leading-body | --layer-widget | default | not clickable | not reached | its words | fixed words | none |
| Heading of a widget | – | 0 | --space-8 | – | text --cream | --text-14, --weight-700, --leading-tight | – | default | not clickable | not reached | its words | fixed words | none |
| Loading bars | – | 0 | --space-10 | – | text --cream | --text-14, --weight-400, --leading-body | – | default | not clickable | not reached | its words | fixed words | none |
| Link in a widget | min-height --size-touch | 0 | – | – | text --cream; ground transparent; edge 0 solid transparent | --text-14, --weight-700, --leading-body | --layer-widget | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | fixed words | keyboard focus: outline: --space-3 solid --yellow. off: cursor: default |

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
| Widget, 2x2 | width --size-294; height --size-294 | 0 | – | --radius-24 | text --cream; ground --blue; shadow --shadow-widget | --text-14, --weight-400, --leading-body | --layer-widget | default | not clickable | not reached | “At work” | fixed words | none |
| Whole widget, to open it | – | 0 | – | --radius-24 | text --cream; ground transparent; edge 0 solid transparent | --text-14, --weight-400, --leading-body | --layer-raised | pointer | at least 44 × 44 px, grows with its text | in reading order | “Open At work” | fixed words | pointer over: colours: text --cream; ground transparent; edge 0 solid transparent; shadow --shadow-hit. pressed: colours: text --cream; ground transparent; edge 0 solid transparent; shadow --shadow-hit-pressed. keyboard focus: outline: --space-3 solid --yellow. off: cursor: default |
| Heading of a widget | – | 0 | --space-8 | – | text --cream | --text-14, --weight-700, --leading-tight | – | default | not clickable | not reached | its words | fixed words | none |
| Row in a widget | – | 0 | --space-12 | – | text --cream | --text-14, --weight-400, --leading-body | – | default | not clickable | not reached | its words | columns[].tickets[] | none |
| Main sentence of a widget, 16 px | – | 0 | – | – | text --cream | --text-16, --weight-700, --leading-big | – | default | not clickable | not reached | its words | ticket.title | none |
| Small line of a widget | – | 0 | – | – | text --cream | --text-13, --weight-500, --leading-body | – | default | not clickable | not reached | its words | ticket.worker.name | none |
| Dock of the system, a mock | width --size-420; height --size-52 | 0 | – | --radius-14 | text --label; ground --navy | --text-13, --weight-400, --leading-body | --layer-widget | default | not clickable | not reached | its words | fixed words | none |
| Loading bars | – | 0 | --space-10 | – | text --cream | --text-14, --weight-400, --leading-body | – | default | not clickable | not reached | its words | fixed words | none |
| Link in a widget | min-height --size-touch | 0 | – | – | text --cream; ground transparent; edge 0 solid transparent | --text-14, --weight-700, --leading-body | --layer-widget | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | fixed words | keyboard focus: outline: --space-3 solid --yellow. off: cursor: default |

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
| Widget, 2x1 | width --size-294; height --size-140 | 0 | – | --radius-24 | text --cream; ground --navy; shadow --shadow-widget | --text-14, --weight-400, --leading-body | --layer-widget | default | not clickable | not reached | “Checks” | fixed words | none |
| Whole widget, to open it | – | 0 | – | --radius-24 | text --cream; ground transparent; edge 0 solid transparent | --text-14, --weight-400, --leading-body | --layer-raised | pointer | at least 44 × 44 px, grows with its text | in reading order | “Open Checks” | fixed words | pointer over: colours: text --cream; ground transparent; edge 0 solid transparent; shadow --shadow-hit. pressed: colours: text --cream; ground transparent; edge 0 solid transparent; shadow --shadow-hit-pressed. keyboard focus: outline: --space-3 solid --yellow. off: cursor: default |
| Heading of a widget | – | 0 | --space-8 | – | text --cream | --text-14, --weight-700, --leading-tight | – | default | not clickable | not reached | its words | fixed words | none |
| Small line of a widget | width --size-94 | 0 | – | – | text --cream | --text-13, --weight-500, --leading-body | – | default | not clickable | not reached | its words | pulls[].number, pulls[].state | none |
| Dock of the system, a mock | width --size-420; height --size-52 | 0 | – | --radius-14 | text --label; ground --navy | --text-13, --weight-400, --leading-body | --layer-widget | default | not clickable | not reached | its words | fixed words | none |
| Loading bars | – | 0 | --space-10 | – | text --cream | --text-14, --weight-400, --leading-body | – | default | not clickable | not reached | its words | fixed words | none |
| Link in a widget | min-height --size-touch | 0 | – | – | text --cream; ground transparent; edge 0 solid transparent | --text-14, --weight-700, --leading-body | --layer-widget | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | fixed words | keyboard focus: outline: --space-3 solid --yellow. off: cursor: default |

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
| Widget, 2x1 | width --size-294; height --size-140 | 0 | – | --radius-24 | text --night; ground --paint-wave-light; shadow --shadow-widget | --text-14, --weight-400, --leading-body | --layer-widget | default | not clickable | not reached | “Waiting to start” | fixed words | none |
| Whole widget, to open it | – | 0 | – | --radius-24 | text --night; ground transparent; edge 0 solid transparent | --text-14, --weight-400, --leading-body | --layer-raised | pointer | at least 44 × 44 px, grows with its text | in reading order | “Open Waiting to start” | fixed words | pointer over: colours: text --night; ground transparent; edge 0 solid transparent; shadow --shadow-hit. pressed: colours: text --night; ground transparent; edge 0 solid transparent; shadow --shadow-hit-pressed. keyboard focus: outline: --space-3 solid --yellow. off: cursor: default |
| Heading of a widget | – | 0 | --space-8 | – | text --night | --text-14, --weight-700, --leading-tight | – | default | not clickable | not reached | its words | fixed words | none |
| Row in a widget | – | 0 | --space-12 | – | text --night | --text-14, --weight-400, --leading-body | – | default | not clickable | not reached | its words | queue[] | none |
| Main sentence of a widget, 15 px | – | 0 | – | – | text --night | --text-15, --weight-700, --leading-big | – | default | not clickable | not reached | its words | queue[].title | none |
| Small line of a widget | – | 0 | – | – | text --night | --text-13, --weight-500, --leading-body | – | default | not clickable | not reached | its words | queue[].reason, queue[].after | none |
| Dock of the system, a mock | width --size-420; height --size-52 | 0 | – | --radius-14 | text --label; ground --navy | --text-13, --weight-400, --leading-body | --layer-widget | default | not clickable | not reached | its words | fixed words | none |
| Loading bars | – | 0 | --space-10 | – | text --night | --text-14, --weight-400, --leading-body | – | default | not clickable | not reached | its words | fixed words | none |
| Link in a widget | min-height --size-touch | 0 | – | – | text --night; ground transparent; edge 0 solid transparent | --text-14, --weight-700, --leading-body | --layer-widget | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | fixed words | keyboard focus: outline: --space-3 solid --yellow. off: cursor: default |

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
| Widget, 2x1 | width --size-294; height --size-140 | 0 | – | --radius-24 | text --night; ground --card-todo; shadow --shadow-widget | --text-14, --weight-400, --leading-body | --layer-widget | default | not clickable | not reached | “Just now” | fixed words | none |
| Whole widget, to open it | – | 0 | – | --radius-24 | text --night; ground transparent; edge 0 solid transparent | --text-14, --weight-400, --leading-body | --layer-raised | pointer | at least 44 × 44 px, grows with its text | in reading order | “Open Just now” | fixed words | pointer over: colours: text --night; ground transparent; edge 0 solid transparent; shadow --shadow-hit. pressed: colours: text --night; ground transparent; edge 0 solid transparent; shadow --shadow-hit-pressed. keyboard focus: outline: --space-3 solid --yellow. off: cursor: default |
| Heading of a widget | – | 0 | --space-8 | – | text --night | --text-14, --weight-700, --leading-tight | – | default | not clickable | not reached | its words | fixed words | none |
| Row in a widget | – | 0 | --space-10 | – | text --night | --text-13, --weight-500, --leading-body | – | default | not clickable | not reached | its words | recent[] | none |
| Dock of the system, a mock | width --size-420; height --size-52 | 0 | – | --radius-14 | text --label; ground --navy | --text-13, --weight-400, --leading-body | --layer-widget | default | not clickable | not reached | its words | fixed words | none |
| Small line of a widget | – | 0 | – | – | text --night | --text-13, --weight-500, --leading-body | – | default | not clickable | not reached | its words | fixed words | none |
| Loading bars | – | 0 | --space-10 | – | text --night | --text-14, --weight-400, --leading-body | – | default | not clickable | not reached | its words | fixed words | none |
| Link in a widget | min-height --size-touch | 0 | – | – | text --night; ground transparent; edge 0 solid transparent | --text-14, --weight-700, --leading-body | --layer-widget | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | fixed words | keyboard focus: outline: --space-3 solid --yellow. off: cursor: default |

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
| Widget, 4x1 | width --size-602; height --size-140 | 0 | – | --radius-24 | text --cream; ground --navy; shadow --shadow-widget | --text-14, --weight-400, --leading-body | --layer-widget | default | not clickable | not reached | “Day so far” | fixed words | none |
| Whole widget, to open it | – | 0 | – | --radius-24 | text --cream; ground transparent; edge 0 solid transparent | --text-14, --weight-400, --leading-body | --layer-raised | pointer | at least 44 × 44 px, grows with its text | in reading order | “Open Day so far” | fixed words | pointer over: colours: text --cream; ground transparent; edge 0 solid transparent; shadow --shadow-hit. pressed: colours: text --cream; ground transparent; edge 0 solid transparent; shadow --shadow-hit-pressed. keyboard focus: outline: --space-3 solid --yellow. off: cursor: default |
| Heading of a widget | – | 0 | --space-8 | – | text --cream | --text-14, --weight-700, --leading-tight | – | default | not clickable | not reached | its words | fixed words | none |
| Dock of the system, a mock | width --size-420; height --size-52 | 0 | – | --radius-14 | text --label; ground --navy | --text-13, --weight-400, --leading-body | --layer-widget | default | not clickable | not reached | its words | fixed words | none |
| Small line of a widget | – | 0 | – | – | text --cream | --text-13, --weight-500, --leading-body | – | default | not clickable | not reached | its words | fixed words | none |
| Loading bars | – | 0 | --space-10 | – | text --cream | --text-14, --weight-400, --leading-body | – | default | not clickable | not reached | its words | fixed words | none |
| Link in a widget | min-height --size-touch | 0 | – | – | text --cream; ground transparent; edge 0 solid transparent | --text-14, --weight-700, --leading-body | --layer-widget | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | fixed words | keyboard focus: outline: --space-3 solid --yellow. off: cursor: default |

## Part: widgets.claude_usage_2x1

### States

| State | Enters by | Leaves by | Data | Keyboard |
|---|---|---|---|---|
| `loading` | Home opens and nothing was read yet | the answer arrives → normal; there is nothing to show → empty; the read fails → failed | home snapshot: claude_usage | nothing to press until it is filled |
| `normal` | the data is there | the text grows long → long; the last item goes → empty; there is no reading → no_reading; the 5 hours open again → opens; the reading gets old → old_reading; a second account is used → two_accounts | home snapshot: claude_usage | Tab reaches the whole widget, then its buttons; Enter does what a click does |
| `long` | a long title, a large count or Vietnamese text arrives | the long item is done → normal | home snapshot: claude_usage | Tab reaches the whole widget, then its buttons; Enter does what a click does |
| `empty` | there is nothing to show | something arrives → normal | home snapshot: claude_usage | Tab reaches the whole widget, then its buttons; Enter does what a click does |
| `failed` | the read fails | click Try again → loading | home snapshot: claude_usage | Try again has the focus; Enter reads again |
| `no_reading` | no run reported the usage yet | a run reports the usage → normal | home snapshot: claude_usage | Tab reaches the whole widget, then its buttons; Enter does what a click does |
| `opens` | the 5 hours open again | a run uses some of it → normal | home snapshot: claude_usage | Tab reaches the whole widget, then its buttons; Enter does what a click does |
| `old_reading` | no run reported for over an hour: the widget says when it was read | a run reports the usage → normal | home snapshot: claude_usage | Tab reaches the whole widget, then its buttons; Enter does what a click does |
| `two_accounts` | two accounts report: the one used last is shown, the other is in the tooltip | one account is removed → normal | home snapshot: claude_usage | Tab reaches the whole widget, then its buttons; Enter does what a click does |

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
| Widget, 2x1 | width --size-294; height --size-140 | 0 | – | --radius-24 | text --cream; ground --navy; shadow --shadow-widget | --text-14, --weight-400, --leading-body | --layer-widget | default | not clickable | not reached | “Claude usage” | fixed words | none |
| Whole widget, to open it | – | 0 | – | --radius-24 | text --cream; ground transparent; edge 0 solid transparent | --text-14, --weight-400, --leading-body | --layer-raised | pointer | at least 44 × 44 px, grows with its text | in reading order | “Open Claude usage” | fixed words | pointer over: colours: text --cream; ground transparent; edge 0 solid transparent; shadow --shadow-hit. pressed: colours: text --cream; ground transparent; edge 0 solid transparent; shadow --shadow-hit-pressed. keyboard focus: outline: --space-3 solid --yellow. off: cursor: default |
| Heading of a widget | – | 0 | --space-8 | – | text --cream | --text-14, --weight-700, --leading-tight | – | default | not clickable | not reached | its words | fixed words | none |
| Big number | – | 0 | – | – | text --cream | --text-56, --weight-800, --leading-num | – | default | not clickable | not reached | its words | usage[].five_hour.used | none |
| Small line of a widget | – | 0 | – | – | text --cream | --text-13, --weight-500, --leading-body | – | default | not clickable | not reached | its words | usage[].five_hour.resets_at, usage[].seven_day.used, usage[].read_at, usage[].account | none |
| Dock of the system, a mock | width --size-420; height --size-52 | 0 | – | --radius-14 | text --label; ground --navy | --text-13, --weight-400, --leading-body | --layer-widget | default | not clickable | not reached | its words | fixed words | none |
| Loading bars | – | 0 | --space-10 | – | text --cream | --text-14, --weight-400, --leading-body | – | default | not clickable | not reached | its words | fixed words | none |
| Link in a widget | min-height --size-touch | 0 | – | – | text --cream; ground transparent; edge 0 solid transparent | --text-14, --weight-700, --leading-body | --layer-widget | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | fixed words | keyboard focus: outline: --space-3 solid --yellow. off: cursor: default |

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
| Widget, 1x1 | width --size-140; height --size-140 | 0 | – | --radius-24 | text --cream; ground --navy; shadow --shadow-widget | --text-14, --weight-400, --leading-body | --layer-widget | default | not clickable | not reached | “Claude usage” | fixed words | none |
| Whole widget, to open it | – | 0 | – | --radius-24 | text --cream; ground transparent; edge 0 solid transparent | --text-14, --weight-400, --leading-body | --layer-raised | pointer | at least 44 × 44 px, grows with its text | in reading order | “Open Claude usage” | fixed words | pointer over: colours: text --cream; ground transparent; edge 0 solid transparent; shadow --shadow-hit. pressed: colours: text --cream; ground transparent; edge 0 solid transparent; shadow --shadow-hit-pressed. keyboard focus: outline: --space-3 solid --yellow. off: cursor: default |
| Heading of a widget | – | 0 | --space-8 | – | text --cream | --text-14, --weight-700, --leading-tight | – | default | not clickable | not reached | its words | fixed words | none |
| Big number | – | 0 | – | – | text --cream | --text-42, --weight-800, --leading-num | – | default | not clickable | not reached | its words | usage[].five_hour.used | none |
| Small line of a widget | – | 0 | – | – | text --cream | --text-13, --weight-500, --leading-body | – | default | not clickable | not reached | its words | usage[].five_hour.resets_at | none |
| Dock of the system, a mock | width --size-420; height --size-52 | 0 | – | --radius-14 | text --label; ground --navy | --text-13, --weight-400, --leading-body | --layer-widget | default | not clickable | not reached | its words | fixed words | none |
| Loading bars | – | 0 | --space-10 | – | text --cream | --text-14, --weight-400, --leading-body | – | default | not clickable | not reached | its words | fixed words | none |
| Link in a widget | min-height --size-touch | 0 | – | – | text --cream; ground transparent; edge 0 solid transparent | --text-14, --weight-700, --leading-body | --layer-widget | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | fixed words | keyboard focus: outline: --space-3 solid --yellow. off: cursor: default |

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
| Widget, 2x1 | width --size-294; height --size-140 | 0 | – | --radius-24 | text --night; ground --sky; shadow --shadow-widget | --text-14, --weight-400, --leading-body | --layer-widget | default | not clickable | not reached | “Tokens this week” | fixed words | none |
| Whole widget, to open it | – | 0 | – | --radius-24 | text --night; ground transparent; edge 0 solid transparent | --text-14, --weight-400, --leading-body | --layer-raised | pointer | at least 44 × 44 px, grows with its text | in reading order | “Open Tokens this week” | fixed words | pointer over: colours: text --night; ground transparent; edge 0 solid transparent; shadow --shadow-hit. pressed: colours: text --night; ground transparent; edge 0 solid transparent; shadow --shadow-hit-pressed. keyboard focus: outline: --space-3 solid --yellow. off: cursor: default |
| Heading of a widget | – | 0 | --space-8 | – | text --night | --text-14, --weight-700, --leading-tight | – | default | not clickable | not reached | its words | fixed words | none |
| Dock of the system, a mock | width --size-420; height --size-52 | 0 | – | --radius-14 | text --label; ground --navy | --text-13, --weight-400, --leading-body | --layer-widget | default | not clickable | not reached | its words | fixed words | none |
| Small line of a widget | – | 0 | – | – | text --night | --text-13, --weight-500, --leading-body | – | default | not clickable | not reached | its words | fixed words | none |
| Loading bars | – | 0 | --space-10 | – | text --night | --text-14, --weight-400, --leading-body | – | default | not clickable | not reached | its words | fixed words | none |
| Link in a widget | min-height --size-touch | 0 | – | – | text --night; ground transparent; edge 0 solid transparent | --text-14, --weight-700, --leading-body | --layer-widget | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | fixed words | keyboard focus: outline: --space-3 solid --yellow. off: cursor: default |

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
| Widget, 2x1 | width --size-294; height --size-140 | 0 | – | --radius-24 | text --cream; ground --navy; shadow --shadow-widget | --text-14, --weight-400, --leading-body | --layer-widget | default | not clickable | not reached | “Context used” | fixed words | none |
| Whole widget, to open it | – | 0 | – | --radius-24 | text --cream; ground transparent; edge 0 solid transparent | --text-14, --weight-400, --leading-body | --layer-raised | pointer | at least 44 × 44 px, grows with its text | in reading order | “Open Context used” | fixed words | pointer over: colours: text --cream; ground transparent; edge 0 solid transparent; shadow --shadow-hit. pressed: colours: text --cream; ground transparent; edge 0 solid transparent; shadow --shadow-hit-pressed. keyboard focus: outline: --space-3 solid --yellow. off: cursor: default |
| Heading of a widget | – | 0 | --space-8 | – | text --cream | --text-14, --weight-700, --leading-tight | – | default | not clickable | not reached | its words | fixed words | none |
| Dock of the system, a mock | width --size-420; height --size-52 | 0 | – | --radius-14 | text --label; ground --navy | --text-13, --weight-400, --leading-body | --layer-widget | default | not clickable | not reached | its words | fixed words | none |
| Small line of a widget | – | 0 | – | – | text --cream | --text-13, --weight-500, --leading-body | – | default | not clickable | not reached | its words | fixed words | none |
| Loading bars | – | 0 | --space-10 | – | text --cream | --text-14, --weight-400, --leading-body | – | default | not clickable | not reached | its words | fixed words | none |
| Link in a widget | min-height --size-touch | 0 | – | – | text --cream; ground transparent; edge 0 solid transparent | --text-14, --weight-700, --leading-body | --layer-widget | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | fixed words | keyboard focus: outline: --space-3 solid --yellow. off: cursor: default |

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
| Widget, 6x2 | width --size-910; height --size-294 | 0 | – | --radius-24 | text --night; ground --card-todo; shadow --shadow-widget | --text-14, --weight-400, --leading-body | --layer-widget | default | not clickable | not reached | “Board” | fixed words | none |
| Whole widget, to open it | – | 0 | – | --radius-24 | text --night; ground transparent; edge 0 solid transparent | --text-14, --weight-400, --leading-body | --layer-raised | pointer | at least 44 × 44 px, grows with its text | in reading order | “Open Board” | fixed words | pointer over: colours: text --night; ground transparent; edge 0 solid transparent; shadow --shadow-hit. pressed: colours: text --night; ground transparent; edge 0 solid transparent; shadow --shadow-hit-pressed. keyboard focus: outline: --space-3 solid --yellow. off: cursor: default |
| Main sentence of a widget, 19 px | – | 0 | – | – | text --night | --text-19, --weight-700, --leading-big | – | default | not clickable | not reached | its words | project.name | none |
| Small columns | – | 0 | --space-12 | – | text --night | --text-14, --weight-400, --leading-body | – | default | not clickable | not reached | its words | fixed words | none |
| Small column | – | 0 | – | – | text --night | --text-14, --weight-400, --leading-body | – | default | not clickable | not reached | its words | columns[] | none |
| Small card | min-height --size-52 | --space-10 --space-11 | – | --radius-12 | text --night; ground --white | --text-14, --weight-400, --leading-tight | – | default | not clickable | not reached | its words | fixed words | none |
| Dock of the system, a mock | width --size-420; height --size-52 | 0 | – | --radius-14 | text --label; ground --navy | --text-13, --weight-400, --leading-body | --layer-widget | default | not clickable | not reached | its words | fixed words | none |
| Heading of a widget | – | 0 | --space-8 | – | text --night | --text-14, --weight-700, --leading-tight | – | default | not clickable | not reached | its words | fixed words | none |
| Small line of a widget | – | 0 | – | – | text --night | --text-13, --weight-500, --leading-body | – | default | not clickable | not reached | its words | fixed words | none |
| Loading bars | – | 0 | --space-10 | – | text --night | --text-14, --weight-400, --leading-body | – | default | not clickable | not reached | its words | fixed words | none |
| Link in a widget | min-height --size-touch | 0 | – | – | text --night; ground transparent; edge 0 solid transparent | --text-14, --weight-700, --leading-body | --layer-widget | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | fixed words | keyboard focus: outline: --space-3 solid --yellow. off: cursor: default |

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
| Widget, 2x2 | width --size-294; height --size-294 | 0 | – | --radius-24 | text --night; ground --card-todo; shadow --shadow-widget | --text-14, --weight-400, --leading-body | --layer-widget | default | not clickable | not reached | “One column” | fixed words | none |
| Whole widget, to open it | – | 0 | – | --radius-24 | text --night; ground transparent; edge 0 solid transparent | --text-14, --weight-400, --leading-body | --layer-raised | pointer | at least 44 × 44 px, grows with its text | in reading order | “Open One column” | fixed words | pointer over: colours: text --night; ground transparent; edge 0 solid transparent; shadow --shadow-hit. pressed: colours: text --night; ground transparent; edge 0 solid transparent; shadow --shadow-hit-pressed. keyboard focus: outline: --space-3 solid --yellow. off: cursor: default |
| Heading of a widget | – | 0 | --space-8 | – | text --night | --text-14, --weight-700, --leading-tight | – | default | not clickable | not reached | its words | fixed words | none |
| Small card | – | --space-10 --space-11 | – | --radius-12 | text --night; ground --white | --text-14, --weight-400, --leading-tight | – | default | not clickable | not reached | its words | columns[].tickets[] | none |
| Dock of the system, a mock | width --size-420; height --size-52 | 0 | – | --radius-14 | text --label; ground --navy | --text-13, --weight-400, --leading-body | --layer-widget | default | not clickable | not reached | its words | fixed words | none |
| Small line of a widget | – | 0 | – | – | text --night | --text-13, --weight-500, --leading-body | – | default | not clickable | not reached | its words | fixed words | none |
| Loading bars | – | 0 | --space-10 | – | text --night | --text-14, --weight-400, --leading-body | – | default | not clickable | not reached | its words | fixed words | none |
| Link in a widget | min-height --size-touch | 0 | – | – | text --night; ground transparent; edge 0 solid transparent | --text-14, --weight-700, --leading-body | --layer-widget | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | fixed words | keyboard focus: outline: --space-3 solid --yellow. off: cursor: default |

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
| Widget, 1x1 | width --size-140; height --size-140 | 0 | – | --radius-24 | text --cream; ground --paint-cypress; shadow --shadow-widget | --text-14, --weight-400, --leading-body | --layer-widget | default | not clickable | not reached | “Done today” | fixed words | none |
| Whole widget, to open it | – | 0 | – | --radius-24 | text --cream; ground transparent; edge 0 solid transparent | --text-14, --weight-400, --leading-body | --layer-raised | pointer | at least 44 × 44 px, grows with its text | in reading order | “Open Done today” | fixed words | pointer over: colours: text --cream; ground transparent; edge 0 solid transparent; shadow --shadow-hit. pressed: colours: text --cream; ground transparent; edge 0 solid transparent; shadow --shadow-hit-pressed. keyboard focus: outline: --space-3 solid --yellow. off: cursor: default |
| Big number | – | 0 | – | – | text --cream | --text-58, --weight-800, --leading-num | – | default | not clickable | not reached | its words | done_today | none |
| Main sentence of a widget, 17 px | – | 0 | – | – | text --cream | --text-17, --weight-700, --leading-big | – | default | not clickable | not reached | its words | fixed words | none |
| Dock of the system, a mock | width --size-420; height --size-52 | 0 | – | --radius-14 | text --label; ground --navy | --text-13, --weight-400, --leading-body | --layer-widget | default | not clickable | not reached | its words | fixed words | none |
| Heading of a widget | – | 0 | --space-8 | – | text --cream | --text-14, --weight-700, --leading-tight | – | default | not clickable | not reached | its words | fixed words | none |
| Small line of a widget | – | 0 | – | – | text --cream | --text-13, --weight-500, --leading-body | – | default | not clickable | not reached | its words | fixed words | none |
| Loading bars | – | 0 | --space-10 | – | text --cream | --text-14, --weight-400, --leading-body | – | default | not clickable | not reached | its words | fixed words | none |
| Link in a widget | min-height --size-touch | 0 | – | – | text --cream; ground transparent; edge 0 solid transparent | --text-14, --weight-700, --leading-body | --layer-widget | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | fixed words | keyboard focus: outline: --space-3 solid --yellow. off: cursor: default |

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
| Widget, 2x1 | width --size-294; height --size-140 | 0 | – | --radius-24 | text --night; ground --work; shadow --shadow-widget | --text-14, --weight-400, --leading-body | --layer-widget | default | not clickable | not reached | “People” | fixed words | none |
| Whole widget, to open it | – | 0 | – | --radius-24 | text --night; ground transparent; edge 0 solid transparent | --text-14, --weight-400, --leading-body | --layer-raised | pointer | at least 44 × 44 px, grows with its text | in reading order | “Open People” | fixed words | pointer over: colours: text --night; ground transparent; edge 0 solid transparent; shadow --shadow-hit. pressed: colours: text --night; ground transparent; edge 0 solid transparent; shadow --shadow-hit-pressed. keyboard focus: outline: --space-3 solid --yellow. off: cursor: default |
| Person | width --size-78 | 0 | – | – | text --night | --text-13, --weight-400, --leading-tight | – | default | not clickable | not reached | its words | people[] | none |
| Dock of the system, a mock | width --size-420; height --size-52 | 0 | – | --radius-14 | text --label; ground --navy | --text-13, --weight-400, --leading-body | --layer-widget | default | not clickable | not reached | its words | fixed words | none |
| Heading of a widget | – | 0 | --space-8 | – | text --night | --text-14, --weight-700, --leading-tight | – | default | not clickable | not reached | its words | fixed words | none |
| Small line of a widget | – | 0 | – | – | text --night | --text-13, --weight-500, --leading-body | – | default | not clickable | not reached | its words | fixed words | none |
| Loading bars | – | 0 | --space-10 | – | text --night | --text-14, --weight-400, --leading-body | – | default | not clickable | not reached | its words | fixed words | none |
| Link in a widget | min-height --size-touch | 0 | – | – | text --night; ground transparent; edge 0 solid transparent | --text-14, --weight-700, --leading-body | --layer-widget | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | fixed words | keyboard focus: outline: --space-3 solid --yellow. off: cursor: default |

## Part: widgets.board_ai_2x1

### States

| State | Enters by | Leaves by | Data | Keyboard |
|---|---|---|---|---|
| `loading` | Home opens and nothing was read yet | the answer arrives → normal; there is nothing to show → empty; the read fails → failed | home snapshot: board_ai | nothing to press until it is filled |
| `normal` | the data is there | the text grows long → long; the last item goes → empty; click Ask about this board → field; a change waits for your yes → needs_yes; the server has no day of the board yet → no_day | home snapshot: board_ai | Tab reaches the whole widget, then its buttons; Enter does what a click does |
| `long` | a long title, a large count or Vietnamese text arrives | the long item is done → normal | home snapshot: board_ai | Tab reaches the whole widget, then its buttons; Enter does what a click does |
| `empty` | there is nothing to show | something arrives → normal | home snapshot: board_ai | Tab reaches the whole widget, then its buttons; Enter does what a click does |
| `failed` | the read fails | click Try again → loading | home snapshot: board_ai | Try again has the focus; Enter reads again |
| `field` | Ask about this board is clicked: the field takes the words | click Send, and the app opens its Board AI panel with the answer; or press Esc → normal | home snapshot: board_ai | Send has the focus; Enter in the field sends too |
| `needs_yes` | Board AI waits for your yes: the count opens its page in the app | click 1 needs your yes: the app opens the Board AI page → normal | home snapshot: board_ai | the count has the focus; Enter opens the page |
| `no_day` | GET /api/projects/{id}/board-ai answers 404 (story C is not there yet): only the field | click Ask about this board → field | home snapshot: board_ai | the field has the focus; Enter opens it |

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
| Widget, 2x1 | width --size-294; height --size-140 | 0 | – | --radius-24 | text --cream; ground --paint-cypress; shadow --shadow-widget | --text-14, --weight-400, --leading-body | --layer-widget | default | not clickable | not reached | “Board AI” | fixed words | none |
| Whole widget, to open it | – | 0 | – | --radius-24 | text --cream; ground transparent; edge 0 solid transparent | --text-14, --weight-400, --leading-body | --layer-raised | pointer | at least 44 × 44 px, grows with its text | in reading order | “Open Board AI” | fixed words | pointer over: colours: text --cream; ground transparent; edge 0 solid transparent; shadow --shadow-hit. pressed: colours: text --cream; ground transparent; edge 0 solid transparent; shadow --shadow-hit-pressed. keyboard focus: outline: --space-3 solid --yellow. off: cursor: default |
| Heading of a widget | – | 0 | --space-8 | – | text --cream | --text-14, --weight-700, --leading-tight | – | default | not clickable | not reached | its words | fixed words | none |
| Main sentence of a widget, 19 px | max-width --size-214 | 0 | – | – | text --cream | --text-19, --weight-700, --leading-big | – | default | not clickable | not reached | its words | board_ai, C5:day.text | none |
| Field of Board AI | width 100%; min-height --size-touch | 0 --space-13 | – | --radius-14 | text --night; ground --paint-leaf-paper; edge 0 solid transparent | --text-14, --weight-400, --leading-body | --layer-widget | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | fixed words | pointer over: colours: text --night; ground --white; edge 0 solid transparent. keyboard focus: outline: --space-3 solid --yellow. off: cursor: default |
| Dock of the system, a mock | width --size-420; height --size-52 | 0 | – | --radius-14 | text --label; ground --navy | --text-13, --weight-400, --leading-body | --layer-widget | default | not clickable | not reached | its words | fixed words | none |
| Small line of a widget | – | 0 | – | – | text --cream | --text-13, --weight-500, --leading-body | – | default | not clickable | not reached | its words | fixed words | none |
| Answer button | min-height --size-touch | 0 --space-12 | – | --radius-14 | text --cream; ground --night; edge 0 solid transparent | --text-15, --weight-700, --leading-body | --layer-widget | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | fixed words | pointer over: colours: text --cream; ground --navy-hover; edge 0 solid transparent. pressed: colours: text --cream; ground --navy; edge 0 solid transparent. keyboard focus: outline: --space-3 solid --yellow. off: cursor: default |
| Link in a widget | min-height --size-touch | 0 | – | – | text --cream; ground transparent; edge 0 solid transparent | --text-14, --weight-700, --leading-tight | --layer-widget | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | C5:needs_yes.total | keyboard focus: outline: --space-3 solid --yellow. off: cursor: default |
| Loading bars | – | 0 | --space-10 | – | text --cream | --text-14, --weight-400, --leading-body | – | default | not clickable | not reached | its words | fixed words | none |

## Part: widgets.apps_2x1

### States

| State | Enters by | Leaves by | Data | Keyboard |
|---|---|---|---|---|
| `loading` | Home opens and nothing was read yet | the answer arrives → normal; there is nothing to show → empty; the read fails → failed | home snapshot: apps | nothing to press until it is filled |
| `normal` | the data is there | the text grows long → long; the last item goes → empty; only three apps are chosen → three; a ninth app is added → nine | home snapshot: apps | Tab reaches the whole widget, then its buttons; Enter does what a click does |
| `long` | a long title, a large count or Vietnamese text arrives | the long item is done → normal | home snapshot: apps | Tab reaches the whole widget, then its buttons; Enter does what a click does |
| `empty` | there is nothing to show | something arrives → normal | home snapshot: apps | Tab reaches the whole widget, then its buttons; Enter does what a click does |
| `failed` | the read fails | click Try again → loading | home snapshot: apps | Try again has the focus; Enter reads again |
| `three` | fewer than eight apps are chosen | more apps are chosen → normal | home snapshot: apps | Tab reaches the whole widget, then its buttons; Enter does what a click does |
| `nine` | more than eight apps: seven and the count of the rest | two apps are removed → normal | home snapshot: apps | Tab reaches the whole widget, then its buttons; Enter does what a click does |

### The seventeen kinds

| Kind | State, or why there is none |
|---|---|
| empty | `widgets.apps_2x1.empty` |
| loading | `widgets.apps_2x1.loading` |
| normal | `widgets.apps_2x1.normal` |
| long text | `widgets.apps_2x1.long` |
| Vietnamese text | `widgets.apps_2x1.long` |
| many | `widgets.apps_2x1.nine` |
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
| Widget, 2x1 | width --size-294; height --size-140 | 0 | – | --radius-24 | text --cream; ground --navy-deep; shadow --shadow-widget | --text-14, --weight-400, --leading-body | --layer-widget | default | not clickable | not reached | “Apps” | fixed words | none |
| Whole widget, to open it | – | 0 | – | --radius-24 | text --cream; ground transparent; edge 0 solid transparent | --text-14, --weight-400, --leading-body | --layer-raised | pointer | at least 44 × 44 px, grows with its text | in reading order | “Open Apps” | fixed words | pointer over: colours: text --cream; ground transparent; edge 0 solid transparent; shadow --shadow-hit. pressed: colours: text --cream; ground transparent; edge 0 solid transparent; shadow --shadow-hit-pressed. keyboard focus: outline: --space-3 solid --yellow. off: cursor: default |
| Apps in a widget | height 100% | 0 | --space-16 | – | text --cream | --text-14, --weight-400, --leading-body | --layer-widget | default | not clickable | not reached | its words | fixed words | none |
| App | width --size-48; height --size-48 | 0 | – | --radius-8 | text --cream; ground transparent; edge 0 solid transparent | --text-14, --weight-400, --leading-body | --layer-widget | pointer | at least 44 × 44 px, 48 px high | in reading order | “Open Browser” | fixed words | keyboard focus: outline: --space-3 solid --yellow. off: cursor: default |
| Dock of the system, a mock | width --size-420; height --size-52 | 0 | – | --radius-14 | text --label; ground --navy | --text-13, --weight-400, --leading-body | --layer-widget | default | not clickable | not reached | its words | fixed words | none |
| All apps | width --size-48; height --size-48 | 0 | – | --radius-8 | text --cream; ground --navy; edge 0 solid transparent | --text-14, --weight-400, --leading-body | --layer-widget | pointer | at least 44 × 44 px, 48 px high | in reading order | “All apps” | fixed words | keyboard focus: outline: --space-3 solid --yellow. off: cursor: default |
| Heading of a widget | – | 0 | --space-8 | – | text --cream | --text-14, --weight-700, --leading-tight | – | default | not clickable | not reached | its words | fixed words | none |
| Small line of a widget | – | 0 | – | – | text --cream | --text-13, --weight-500, --leading-body | – | default | not clickable | not reached | its words | fixed words | none |
| Loading bars | – | 0 | --space-10 | – | text --cream | --text-14, --weight-400, --leading-body | – | default | not clickable | not reached | its words | fixed words | none |
| Link in a widget | min-height --size-touch | 0 | – | – | text --cream; ground transparent; edge 0 solid transparent | --text-14, --weight-700, --leading-body | --layer-widget | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | fixed words | keyboard focus: outline: --space-3 solid --yellow. off: cursor: default |

## Part: widgets.apps_1x1

### States

| State | Enters by | Leaves by | Data | Keyboard |
|---|---|---|---|---|
| `loading` | Home opens and nothing was read yet | the answer arrives → normal; there is nothing to show → empty; the read fails → failed | home snapshot: apps | nothing to press until it is filled |
| `normal` | the data is there | the text grows long → long; the last item goes → empty; one app is removed → eight | home snapshot: apps | Tab reaches the whole widget, then its buttons; Enter does what a click does |
| `long` | a long title, a large count or Vietnamese text arrives | the long item is done → normal | home snapshot: apps | Tab reaches the whole widget, then its buttons; Enter does what a click does |
| `empty` | there is nothing to show | something arrives → normal | home snapshot: apps | Tab reaches the whole widget, then its buttons; Enter does what a click does |
| `failed` | the read fails | click Try again → loading | home snapshot: apps | Try again has the focus; Enter reads again |
| `eight` | eight apps: one place stays empty | one app is added → normal | home snapshot: apps | Tab reaches the whole widget, then its buttons; Enter does what a click does |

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
| Widget, 1x1 | width --size-140; height --size-140 | 0 | – | --radius-24 | text --cream; ground --navy-deep; shadow --shadow-widget | --text-14, --weight-400, --leading-body | --layer-widget | default | not clickable | not reached | “Apps” | fixed words | none |
| Whole widget, to open it | – | 0 | – | --radius-24 | text --cream; ground transparent; edge 0 solid transparent | --text-14, --weight-400, --leading-body | --layer-raised | pointer | at least 44 × 44 px, grows with its text | in reading order | “Open Apps” | fixed words | pointer over: colours: text --cream; ground transparent; edge 0 solid transparent; shadow --shadow-hit. pressed: colours: text --cream; ground transparent; edge 0 solid transparent; shadow --shadow-hit-pressed. keyboard focus: outline: --space-3 solid --yellow. off: cursor: default |
| Folded apps | height 100% | 0 | --space-6 | – | text --cream | --text-14, --weight-400, --leading-body | – | default | not clickable | not reached | nothing | apps[] | none |
| Dock of the system, a mock | width --size-420; height --size-52 | 0 | – | --radius-14 | text --label; ground --navy | --text-13, --weight-400, --leading-body | --layer-widget | default | not clickable | not reached | its words | fixed words | none |
| Heading of a widget | – | 0 | --space-8 | – | text --cream | --text-14, --weight-700, --leading-tight | – | default | not clickable | not reached | its words | fixed words | none |
| Small line of a widget | – | 0 | – | – | text --cream | --text-13, --weight-500, --leading-body | – | default | not clickable | not reached | its words | fixed words | none |
| Loading bars | – | 0 | --space-10 | – | text --cream | --text-14, --weight-400, --leading-body | – | default | not clickable | not reached | its words | fixed words | none |
| Link in a widget | min-height --size-touch | 0 | – | – | text --cream; ground transparent; edge 0 solid transparent | --text-14, --weight-700, --leading-body | --layer-widget | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | fixed words | keyboard focus: outline: --space-3 solid --yellow. off: cursor: default |

## Part: widgets.open_board_2x1

### States

| State | Enters by | Leaves by | Data | Keyboard |
|---|---|---|---|---|
| `loading` | Home opens and nothing was read yet | the answer arrives → normal; there is nothing to show → empty; the read fails → failed | home snapshot: open_board | nothing to press until it is filled |
| `normal` | the data is there | Home shows another project than the app, with a long name → long; the last item goes → empty; the pointer is over the widget → hover; Tab reaches the widget → focus | home snapshot: open_board | Tab reaches the whole widget, then its buttons; Enter does what a click does |
| `long` | Home shows another project than the app: its name stands under the words, cut with … when long | Home and the app show the same project → normal | home snapshot: open_board | Tab reaches the whole widget, then its buttons; Enter does what a click does |
| `empty` | there is nothing to show | something arrives → normal | home snapshot: open_board | Tab reaches the whole widget, then its buttons; Enter does what a click does |
| `failed` | the read fails | click Try again → loading | home snapshot: open_board | Try again has the focus; Enter reads again |
| `hover` | the pointer comes over the widget | it is pressed → pressed; the pointer leaves → normal | home snapshot: open_board | Tab reaches the whole widget, then its buttons; Enter does what a click does |
| `pressed` | the widget is held down | the pointer releases it: the board opens in the app → normal | home snapshot: open_board | Tab reaches the whole widget, then its buttons; Enter does what a click does |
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
| Widget, 2x1 | width --size-294; height --size-140 | 0 | – | --radius-24 | text --cream; ground --blue; shadow --shadow-widget | --text-14, --weight-400, --leading-body | --layer-widget | default | not clickable | not reached | “Open board” | fixed words | none |
| Whole widget, to open it | – | 0 | – | --radius-24 | text --cream; ground transparent; edge 0 solid transparent | --text-14, --weight-400, --leading-body | --layer-raised | pointer | at least 44 × 44 px, grows with its text | in reading order | “Open Open board” | fixed words | pointer over: colours: text --cream; ground transparent; edge 0 solid transparent; shadow --shadow-hit. pressed: colours: text --cream; ground transparent; edge 0 solid transparent; shadow --shadow-hit-pressed. keyboard focus: outline: --space-3 solid --yellow. off: cursor: default |
| Main sentence of a widget, 27 px | – | 0 | – | – | text --cream | --text-27, --weight-700, --leading-big | – | default | not clickable | not reached | its words | fixed words | none |
| Dock of the system, a mock | width --size-420; height --size-52 | 0 | – | --radius-14 | text --label; ground --navy | --text-13, --weight-400, --leading-body | --layer-widget | default | not clickable | not reached | its words | fixed words | none |
| Small line of a widget | – | 0 | – | – | text --cream | --text-13, --weight-500, --leading-body | – | default | not clickable | not reached | its words | project.name | none |
| Heading of a widget | – | 0 | --space-8 | – | text --cream | --text-14, --weight-700, --leading-tight | – | default | not clickable | not reached | its words | fixed words | none |
| Link in a widget | min-height --size-touch | 0 | – | – | text --cream; ground transparent; edge 0 solid transparent | --text-14, --weight-700, --leading-body | --layer-widget | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | fixed words | keyboard focus: outline: --space-3 solid --yellow. off: cursor: default |
| Loading bars | – | 0 | --space-10 | – | text --cream | --text-14, --weight-400, --leading-body | – | default | not clickable | not reached | its words | fixed words | none |

## Part: widgets.open_board_1x1

### States

| State | Enters by | Leaves by | Data | Keyboard |
|---|---|---|---|---|
| `loading` | Home opens and nothing was read yet | the answer arrives → normal; there is nothing to show → empty; the read fails → failed | home snapshot: open_board | nothing to press until it is filled |
| `normal` | the data is there | Home shows another project than the app, with a long name → long; the last item goes → empty | home snapshot: open_board | Tab reaches the whole widget, then its buttons; Enter does what a click does |
| `long` | Home shows another project than the app: its name stands under the words, cut with … when long | Home and the app show the same project → normal | home snapshot: open_board | Tab reaches the whole widget, then its buttons; Enter does what a click does |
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
| pointer over | `widgets.open_board_2x1.hover` |
| pressed | `widgets.open_board_2x1.pressed` |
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
| Widget, 1x1 | width --size-140; height --size-140 | 0 | – | --radius-24 | text --cream; ground --blue; shadow --shadow-widget | --text-14, --weight-400, --leading-body | --layer-widget | default | not clickable | not reached | “Open board” | fixed words | none |
| Whole widget, to open it | – | 0 | – | --radius-24 | text --cream; ground transparent; edge 0 solid transparent | --text-14, --weight-400, --leading-body | --layer-raised | pointer | at least 44 × 44 px, grows with its text | in reading order | “Open Open board” | fixed words | pointer over: colours: text --cream; ground transparent; edge 0 solid transparent; shadow --shadow-hit. pressed: colours: text --cream; ground transparent; edge 0 solid transparent; shadow --shadow-hit-pressed. keyboard focus: outline: --space-3 solid --yellow. off: cursor: default |
| Main sentence of a widget, 20 px | – | 0 | – | – | text --cream | --text-20, --weight-700, --leading-big | – | default | not clickable | not reached | its words | fixed words | none |
| Dock of the system, a mock | width --size-420; height --size-52 | 0 | – | --radius-14 | text --label; ground --navy | --text-13, --weight-400, --leading-body | --layer-widget | default | not clickable | not reached | its words | fixed words | none |
| Small line of a widget | – | 0 | – | – | text --cream | --text-13, --weight-500, --leading-body | – | default | not clickable | not reached | its words | project.name | none |
| Heading of a widget | – | 0 | --space-8 | – | text --cream | --text-14, --weight-700, --leading-tight | – | default | not clickable | not reached | its words | fixed words | none |
| Link in a widget | min-height --size-touch | 0 | – | – | text --cream; ground transparent; edge 0 solid transparent | --text-14, --weight-700, --leading-body | --layer-widget | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | fixed words | keyboard focus: outline: --space-3 solid --yellow. off: cursor: default |
| Loading bars | – | 0 | --space-10 | – | text --cream | --text-14, --weight-400, --leading-body | – | default | not clickable | not reached | its words | fixed words | none |

## Part: widgets.new_ticket_1x1

### States

| State | Enters by | Leaves by | Data | Keyboard |
|---|---|---|---|---|
| `loading` | Home opens and nothing was read yet | the answer arrives → normal; there is nothing to show → empty; the read fails → failed | home snapshot: new_ticket | nothing to press until it is filled |
| `normal` | the data is there | Home shows another project than the app, with a long name → long; the last item goes → empty | home snapshot: new_ticket | Tab reaches the whole widget, then its buttons; Enter does what a click does |
| `long` | Home shows another project than the app: its name stands under the words, cut with … when long | Home and the app show the same project → normal | home snapshot: new_ticket | Tab reaches the whole widget, then its buttons; Enter does what a click does |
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
| pointer over | `widgets.open_board_2x1.hover` |
| pressed | `widgets.open_board_2x1.pressed` |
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
| Widget, 1x1 | width --size-140; height --size-140 | 0 | – | --radius-24 | text --night; ground --card-todo; shadow --shadow-widget | --text-14, --weight-400, --leading-body | --layer-widget | default | not clickable | not reached | “New ticket” | fixed words | none |
| Whole widget, to open it | – | 0 | – | --radius-24 | text --night; ground transparent; edge 0 solid transparent | --text-14, --weight-400, --leading-body | --layer-raised | pointer | at least 44 × 44 px, grows with its text | in reading order | “Open New ticket” | fixed words | pointer over: colours: text --night; ground transparent; edge 0 solid transparent; shadow --shadow-hit. pressed: colours: text --night; ground transparent; edge 0 solid transparent; shadow --shadow-hit-pressed. keyboard focus: outline: --space-3 solid --yellow. off: cursor: default |
| Main sentence of a widget, 17 px | – | 0 | – | – | text --night | --text-17, --weight-700, --leading-big | – | default | not clickable | not reached | its words | fixed words | none |
| Dock of the system, a mock | width --size-420; height --size-52 | 0 | – | --radius-14 | text --label; ground --navy | --text-13, --weight-400, --leading-body | --layer-widget | default | not clickable | not reached | its words | fixed words | none |
| Small line of a widget | – | 0 | – | – | text --night | --text-13, --weight-500, --leading-body | – | default | not clickable | not reached | its words | project.name | none |
| Heading of a widget | – | 0 | --space-8 | – | text --night | --text-14, --weight-700, --leading-tight | – | default | not clickable | not reached | its words | fixed words | none |
| Link in a widget | min-height --size-touch | 0 | – | – | text --night; ground transparent; edge 0 solid transparent | --text-14, --weight-700, --leading-body | --layer-widget | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | fixed words | keyboard focus: outline: --space-3 solid --yellow. off: cursor: default |
| Loading bars | – | 0 | --space-10 | – | text --night | --text-14, --weight-400, --leading-body | – | default | not clickable | not reached | its words | fixed words | none |

## Part: widgets.release_6x1

### States

| State | Enters by | Leaves by | Data | Keyboard |
|---|---|---|---|---|
| `loading` | Home opens and nothing was read yet | the answer arrives → normal; there is nothing to show → empty; the read fails → failed | home snapshot: release | nothing to press until it is filled |
| `normal` | the data is there | the text grows long → long; the last item goes → empty; the release holds more than 14 tickets → many; the release holds more than 30 tickets → too_many; every ticket is in → ready; a second release runs → two_releases | home snapshot: release | Tab reaches the whole widget, then its buttons; Enter does what a click does |
| `long` | a long title, a large count or Vietnamese text arrives | the long item is done → normal | home snapshot: release | Tab reaches the whole widget, then its buttons; Enter does what a click does |
| `empty` | there is nothing to show | something arrives → normal | home snapshot: release | Tab reaches the whole widget, then its buttons; Enter does what a click does |
| `failed` | the read fails | click Try again → loading | home snapshot: release | Try again has the focus; Enter reads again |
| `many` | the release has more than 14 tickets: the stones are smaller | tickets leave the release → normal | home snapshot: release | Tab reaches the whole widget, then its buttons; Enter does what a click does |
| `too_many` | the release has more than 30 tickets: one bar | tickets leave the release → normal | home snapshot: release | Tab reaches the whole widget, then its buttons; Enter does what a click does |
| `ready` | every ticket is in | a ticket is added → normal | home snapshot: release | Tab reaches the whole widget, then its buttons; Enter does what a click does |
| `two_releases` | two releases run: the one that changed last is shown, the other is in the tooltip | one of them ends → normal | home snapshot: release | Tab reaches the whole widget, then its buttons; Enter does what a click does |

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
| Widget, 6x1 | width --size-910; height --size-140 | 0 | – | --radius-24 | text --cream; ground --navy; shadow --shadow-widget | --text-14, --weight-400, --leading-body | --layer-widget | default | not clickable | not reached | “Release” | fixed words | none |
| Whole widget, to open it | – | 0 | – | --radius-24 | text --cream; ground transparent; edge 0 solid transparent | --text-14, --weight-400, --leading-body | --layer-raised | pointer | at least 44 × 44 px, grows with its text | in reading order | “Open Release” | fixed words | pointer over: colours: text --cream; ground transparent; edge 0 solid transparent; shadow --shadow-hit. pressed: colours: text --cream; ground transparent; edge 0 solid transparent; shadow --shadow-hit-pressed. keyboard focus: outline: --space-3 solid --yellow. off: cursor: default |
| Heading of a widget | – | 0 | --space-8 | – | text --cream | --text-14, --weight-700, --leading-tight | – | default | not clickable | not reached | its words | release.version, release.name | none |
| Dock of the system, a mock | width --size-420; height --size-52 | 0 | – | --radius-14 | text --label; ground --navy | --text-13, --weight-400, --leading-body | --layer-widget | default | not clickable | not reached | its words | fixed words | none |
| Small line of a widget | – | 0 | – | – | text --cream | --text-13, --weight-500, --leading-body | – | default | not clickable | not reached | its words | fixed words | none |
| Loading bars | – | 0 | --space-10 | – | text --cream | --text-14, --weight-400, --leading-body | – | default | not clickable | not reached | its words | fixed words | none |
| Link in a widget | min-height --size-touch | 0 | – | – | text --cream; ground transparent; edge 0 solid transparent | --text-14, --weight-700, --leading-body | --layer-widget | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | fixed words | keyboard focus: outline: --space-3 solid --yellow. off: cursor: default |
