# Home on the lock screen

Built by #515 (B11), #516 (B12), #522 (B18). Boards: `CallLock`, `AutoLock`, `LayoutLock`.

How to read this page: open `lock.html` in a browser, no server or network needed; `lock.html?state=<id>` shows one state. `README.md` says how the pages fit together and what wins when two texts differ.

## Decided here

| What | Decided | The other choice, and why not |
|---|---|---|
| What takes input | Nothing of the page: no button, link or field. Only the system’s password field | Answer from the lock screen: anybody at the desk could |
| Titles hidden | Cards keep the number, who works and how far; the banner reads “PM, Frontend team waits” and “Unlock to answer. Home opens on it.” (#515) | The question without the title: the question names the ticket’s content |
| `AutoLock` shows the release road, `CallLock` does not | As `CallLock` | The road too: the board and the banner leave no room for it |
| A notch | Nothing stands in the top `--at-clock-y` of the page, so a notch covers nothing; no picture of its own | A page with the notch cut out: the system does not say where it is |
| The clock | Drawn by the page (#515). On the macOS live lock screen the system draws its own and the page none | Two clocks on macOS |
| The words of the password question | “Could you see and use the password field each time?” Yes or No (#522). No, or no answer before the next lock, turns the page off | Ask nothing and keep it on: a person locked out has no way to say so |
| The quiet screen | The lock page filling the screen; any key or move closes it and is not passed on; off by default; it says it is not a lock (#516) | On by default: it looks like a lock and is none |
| What the quiet screen shows | What the lock screen is set to: the same look, and no titles when they are hidden | A look of its own: a second setting to get wrong |
| The look a new install has | Board with titles shown (`design/home/README.md`: follow `LkNames` and `LkEdit`) | “Numbers only”, as one board of Settings has it: a person who wants that picks it |
| The line under the widgets | “Tap to show or hide. 6 of 10 squares used. Room for 4 more squares.” (`LkEdit` with the count of #515) | Only one of the two sentences |
| How many widgets | Six at most, and no more than 10 squares (#515). At six the others say “No room” | The squares alone: ten small widgets do not fit the row |
| Which widgets a new install shows | The five of `LkNames`. A screen from 1900 px at the design size has room for “Day so far” too, as `Lk219` draws it (six widgets, ten squares). `Lk169` also has “Checks”; it is left out | All seven of `Lk169`: twelve squares, over the limits of six and ten |
| Where the panel says what happened | Under its title, above what scrolls: “Saving…”, “Couldn't save the lock screen settings.”, “Not connected…” are seen on every window | Under the choices: on an upright screen they are below the fold |
| The clock on the painting | A soft halo in the colour of the ground (`data-halo`); the contrast check reads that halo as what is behind the digits | A panel behind the clock: it hides the painting |
| A question while the look is Numbers | The counts stay above the banner and say how many wait, the one in the banner included, news not. They stand higher when the faces take a second row. Picture stays a picture, with the banner | The banner alone: the person chose to see the numbers |
| Nobody works | With Board or Numbers, two widgets take their place. Picture stays a picture | An empty board: it reads as a fault |
| The board cannot be reached | The last data stays, with “as of 14:32” beside the date | A line of its own: one more thing on a page read at a glance |
| The picture saved as the system’s lock picture | No clock, no ages, no password field: it may be up to 5 minutes old. It keeps the question, which may be answered by then; after unlocking, Home shows what is true | The page as it is: a stopped clock misleads |
| The name of the switch for the live page on macOS | “Lock screen (Beta)” (#522) | “Lock screen”: it promises more than a trial gives |
| What each look lets you choose | Ticket titles and the widgets belong to Board and are hidden for the others, as in `LkEdit`; Numbers says so in one line | Choices that change nothing |
| A change from another computer | The panel shows the new choice at once; Close takes only the line away | Go back to the choice before: it would undo the other person’s change |
| After unlocking | Home as the call page shows it: the first question in front, the others in the row, Take all (`call.md`) | The first question alone: the others look gone |
| Where the panel is opened | The row “Lock screen” of Home’s Settings opens this panel; Done and Esc go back to Settings. The short list of looks on that row in `layouts.html` is the earlier drawing and is replaced by this | Both a list and a panel: two places for one setting |
| “Keep the middle bottom third free” (#515) | The strip at the foot, under the widgets and the banner, where the system draws its password field (`LkNames`, `CallLock`) | A free third of the screen: none of the approved boards has one |
| What a card says in the look Board | As `LkNames`: a running whole card says “Working”, a half card “KAN-138, finished today”. While somebody waits, the cards keep the words of `CallLock` | The running step of Home: it names what the work is about |
| With titles hidden, the line of a half card | What it waits for, else when it changed or finished, else how far: “Waits for your answer”, “Changed yesterday”, “4 of 5, 4 min” | The title’s first words: a title must not show |
| The order of the widgets | The order they were turned on in; Numbers has its own six, as `LkNums` draws them, and takes no pick | The order of the picker: a new widget would push the others |
| Times on the page | Running times and the age in the banner tick with the clock, from the start times the page already has, with no request | Fixed until the next reading: the clock moves and the times stand still |
| Who is in the banner, and beside it | The first question of the server’s order, news last. Up to three faces beside it; from four others, two and “+n wait”. Under a face the same words as on Home (`call.md`), yellow for news and for a question that can wait | An order of its own: the person unlocks and meets another first |
| A long question in the banner | Two lines, then cut with “…” | Scrolling: a locked screen takes no input |
| All projects shown on Home | The lock page shows what Home shows; the ticket number tells the project | A project name on each card: it takes the title’s line |
| More cards than fit | As Home: the column draws what fits above the widgets and its heading says “3 of 7”; nothing scrolls | A smaller card: nobody reads it from two metres |
| Nobody works, other counts | The widget of Home for “done today” (`widgets.md`) draws the count. With no next run the line is left out; a run on another day says its day, “next run tomorrow at 08:00” | An empty line: it reads as a fault |
| The preview in Settings | Always a 16:10 sketch of the look, whatever this screen’s shape; the panel scrolls to the widgets on a low or upright window | A preview in each shape: it leaves no room for the choices |
| `renderLockImage(width, height)` | A PNG of exactly that size. It carries no title in its file name or metadata. It has no clock, no running times and no password field; a whole card says “3 of 5”, and “as of 14:32” stays when the board could not be reached | A picture with the times: they are wrong a minute later |
| Somebody waits while the quiet screen is up | The same row, with “It waits on Home: close this to answer.” | “Unlock to answer”: nothing is locked |
| No way to draw on the Mac’s lock screen works (B18) | No switch; Settings says so and that the quiet screen works | A switch that is off: it looks as if it could be turned on |
| Frame of the lock screen’s Settings | The Settings panel these pages share, with the order, the groups and the thumbnails of `LkEdit` | The frame of `LkEdit`: a second look for Settings |

## Where things stand

Names of `tokens.css`, at the design size of each shape: for the clock how far its top is from the top of the screen, for the others how far their top is above its foot.

| Part | 16:10 (`LkNames`) | 16:9 and 21:9 (`Lk169`, `Lk219`) | Upright (`Lk916`) |
|---|---|---|---|
| The clock, in the middle | `--at-clock-y` from the top, `--text-104` | `--at-clock-y-wide` from the top, `--text-116` | `--at-clock-y-upright` from the top, `--text-136` |
| The columns, 294 wide, one every 308, in the middle | `--at-lock-columns` | `--at-lock-columns` | `--at-lock-columns-upright`, three in a band, the second band 462 lower |
| The columns while somebody waits (`CallLock`) | `--at-lock-columns-asks` | `--at-lock-columns-asks` | where Home starts them |
| The widgets, `--size-140` high, one every 154, in the middle | `--at-lock-widgets` | `--at-lock-widgets` | `--at-lock-widgets` |
| The banner, `--size-756` × `--size-140`, and the faces, `--size-140`, 14 apart, in the middle together | `--at-lock-banner` | `--at-lock-banner` | `--at-lock-banner`, the rows that do not fit one above the other |
| The password field, `--size-324` × `--size-56`, in the middle | `--at-lock-password` | `--at-lock-password` | `--at-lock-password` |

<!-- made by check.mjs --write: do not edit below -->

## Part: lock.page

### States

| State | Enters by | Leaves by | Data | Keyboard |
|---|---|---|---|---|
| `board` | the computer is locked; Board is the look chosen | a minute passes → minute; somebody starts to wait → asks; the last one stops working → rest; titles are set to Hidden → board_hidden; Numbers is chosen → numbers; Picture is chosen → picture; the board cannot be reached → offline; the computer locks before anything was read → loading; the titles are long → long; the titles are Vietnamese → vi; a project without a ticket is shown → empty | columns[], usage[], done_today | nothing takes focus: the lock screen has no button, link or field of its own |
| `minute` | the minute changed; nothing is read again | a minute passes → board | the computer's clock | nothing takes focus: the lock screen has no button, link or field of its own |
| `board_hidden` | titles are hidden: cards keep number, who works and how far | titles are set to Shown → board; somebody starts to wait → asks_hidden | columns[].tickets[].key, worker, tasks_done | nothing takes focus: the lock screen has no button, link or field of its own |
| `asks` | somebody waits: its question, and the others beside it | it is answered elsewhere or withdrawn → board; eight wait → asks_many; you unlock → unlocked; titles are set to Hidden → asks_hidden; it is answered and no run is left → rest | questions[0].text, asker, asked_at | nothing takes focus: the lock screen has no button, link or field of its own |
| `asks_hidden` | somebody waits and titles are hidden: who, not what | titles are set to Shown → asks; it is answered elsewhere or withdrawn → board_hidden | questions[0].asker | nothing takes focus: the lock screen has no button, link or field of its own |
| `asks_many` | eight wait: the first in the banner, two beside it, the rest counted | most are answered → asks | questions[] 8 | nothing takes focus: the lock screen has no button, link or field of its own |
| `unlocked` | unlocked: Home opens with the first question in front and the others in the row, as call.caller.asking; the clicks are described there | the computer is locked again → asks | questions[0] | Home: focus is where the system puts it; the call takes none |
| `numbers` | Numbers: no titles, only counts | Board is chosen → board; a count changes → numbers_changed; somebody starts to wait → asks_numbers | summary, reviews, overdue, done_today, usage | nothing takes focus: the lock screen has no button, link or field of its own |
| `numbers_changed` | a number changed while locked | it changes back → numbers | summary | nothing takes focus: the lock screen has no button, link or field of its own |
| `picture` | Picture: the painting and the clock | Board is chosen → board; somebody starts to wait → asks_picture | none | nothing takes focus: the lock screen has no button, link or field of its own |
| `asks_numbers` | somebody waits while Numbers is chosen: the counts stand above the question | it is answered elsewhere or withdrawn → numbers; you unlock → unlocked | questions[0] | nothing takes focus: the lock screen has no button, link or field of its own |
| `asks_picture` | somebody waits while Picture is chosen: the question stands on the painting | it is answered elsewhere or withdrawn → picture; you unlock → unlocked | questions[0] | nothing takes focus: the lock screen has no button, link or field of its own |
| `saved` | the picture file for a system that takes a lock picture: no clock, no running ages, no password field | the computer is locked and the page is live → asks | columns[] at the time of drawing | nothing takes focus: the lock screen has no button, link or field of its own |
| `rest` | nobody works and nothing waits | a run starts → board; somebody starts to wait → asks | queue, done_today | nothing takes focus: the lock screen has no button, link or field of its own |
| `offline` | the board cannot be reached: the last state with its time | the board is back → board | at | nothing takes focus: the lock screen has no button, link or field of its own |
| `loading` | locked before the first reading: the painting and the clock only | it is read → board; it cannot be read → failed | none yet | nothing takes focus: the lock screen has no button, link or field of its own |
| `failed` | the board cannot be read at all | the board is read → board | error | nothing takes focus: the lock screen has no button, link or field of its own |
| `empty` | the project has no ticket | a ticket is added → board | columns[] empty | nothing takes focus: the lock screen has no button, link or field of its own |
| `long` | long titles are cut after two lines | shorter titles come → board | title | nothing takes focus: the lock screen has no button, link or field of its own |
| `vi` | Vietnamese titles | titles in English come → board | title | nothing takes focus: the lock screen has no button, link or field of its own |

### The seventeen kinds

| Kind | State, or why there is none |
|---|---|
| empty | `lock.page.empty` |
| loading | `lock.page.loading` |
| normal | `lock.page.board` |
| long text | `lock.page.long` |
| Vietnamese text | `lock.page.vi` |
| many | `lock.page.asks_many` |
| too many | `lock.page.asks_many` |
| pointer over | none: the locked screen has no control: nothing reacts to the pointer |
| pressed | none: nothing on the locked screen can be pressed |
| keyboard focus | none: the locked screen takes no focus: the password field is the system's |
| disabled with its reason | none: nothing on it can be turned on or off |
| at work | `lock.page.board` |
| done | `lock.page.rest` |
| failed | `lock.page.failed` |
| not connected | `lock.page.offline` |
| changed by somebody else meanwhile | `lock.page.numbers_changed` |
| no right to change | none: nothing can be changed from a locked screen |

### Values

| Element | Size | Padding | Gap | Radius | Colours | Type size, weight, line height | Layer | Cursor | Click area on touch | Tab | Screen reader says | Data field | Changes |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Home | – | 0 | – | – | text --night; ground --night | --text-14, --weight-400, --leading-body | – | default | not clickable | not reached | its words | fixed words | none |
| Clock of the lock screen | width --size-340 | 0 | – | – | text --cream | --text-14, --weight-400, --leading-body | --layer-widget | default | not clickable | not reached | its words | fixed words | none |
| Column head | width --size-294; height --size-63 | 0 --space-18 | – | --radius-18 | text --cream; ground --navy; shadow --shadow-widget | --text-14, --weight-400, --leading-body | --layer-widget | default | not clickable | not reached | its words | columns[].name, columns[].total | none |
| Card, half | width --size-294; height --size-63 | 0 --space-12 0 --space-16 | --space-12 | --radius-18 | text --night; ground --card-todo; shadow --shadow-widget | --text-14, --weight-400, --leading-body | --layer-widget | default | not clickable | not reached | its words | ticket.key, ticket.why | none |
| Title on a card | – | 0 | – | – | text --night | --text-15, --weight-700, --leading-tight | – | default | not clickable | not reached | its words | ticket.title | none |
| Who works on it | width --size-32; height --size-32 | 0 | – | --radius-round | text --white; ground --blue | --text-12, --weight-800, --leading-body | – | default | not clickable | not reached | nothing | fixed words | none |
| Card, whole | width --size-294; height --size-140 | --space-14 --space-18 --space-15 | 0 | --radius-18 | text --night; ground --orange; shadow --shadow-widget | --text-14, --weight-400, --leading-body | --layer-widget | default | not clickable | not reached | its words | ticket.key, ticket.why | none |
| Title on a whole card | – | 0 | – | – | text --night | --text-17, --weight-700, --leading-tight | – | default | not clickable | not reached | its words | ticket.title | none |
| Line on a whole card | – | 0 | – | – | text --night | --text-13, --weight-600, --leading-body | – | default | not clickable | not reached | its words | ticket.note | none |
| Steps on a whole card | height --size-22 | 0 | --space-6 | – | text --night | --text-14, --weight-400, --leading-body | – | default | not clickable | not reached | nothing | ticket.tasks_done, ticket.tasks_total | none |
| Progress of a half card | height --size-4 | 0 | – | – | text --night; ground --blue | --text-14, --weight-400, --leading-body | – | default | not clickable | not reached | nothing | ticket.tasks_done, ticket.tasks_total | none |
| Second line of a card | – | 0 | – | – | text --night | --text-13, --weight-500, --leading-body | – | default | not clickable | not reached | its words | ticket.key, ticket.note | none |
| Widget, 1x1 | width --size-140; height --size-140 | 0 | – | --radius-24 | text --night; ground --orange; shadow --shadow-widget | --text-14, --weight-400, --leading-body | --layer-widget | default | not clickable | not reached | its words | fixed words | none |
| Big number | – | 0 | – | – | text --night | --text-58, --weight-800, --leading-num | – | default | not clickable | not reached | its words | questions.length, reviews.length, overdue.length, usage[].five_hour.used, done_today, columns[].tickets[].run_id | none |
| Main sentence of a widget, 17 px | – | 0 | – | – | text --night | --text-17, --weight-700, --leading-big | – | default | not clickable | not reached | its words | fixed words | none |
| Small line of a widget | – | 0 | – | – | text --night | --text-13, --weight-500, --leading-body | – | default | not clickable | not reached | its words | overdue[].due, usage[].five_hour.resets_at, usage[].seven_day.used, pulls[].number, pulls[].state, ready_to_close[].criteria_done, ready_to_close[].tests_pass, questions.length, queue[].at | none |
| Widget, 2x1 | width --size-294; height --size-140 | 0 | – | --radius-24 | text --cream; ground --navy; shadow --shadow-widget | --text-14, --weight-400, --leading-body | --layer-widget | default | not clickable | not reached | its words | fixed words | none |
| Heading of a widget | – | 0 | --space-8 | – | text --cream | --text-14, --weight-700, --leading-tight | – | default | not clickable | not reached | its words | fixed words | none |
| Where the system draws its password field | width --size-324; height --size-56 | 0 | – | --radius-round | text --cream; ground --navy; edge --space-2 dashed --lock-line | --text-15, --weight-700, --leading-body | --layer-widget | default | not clickable | not reached | its words | fixed words | none |
| Card, whole, with a character | width --size-294; height --size-140 | --space-14 --space-118 --space-15 --space-18 | 0 | --radius-18 | text --night; ground --orange; shadow --shadow-widget | --text-14, --weight-400, --leading-body | --layer-widget | default | not clickable | not reached | its words | ticket.key, ticket.why | none |
| Character, 118 px | width --size-118; height --size-118 | 0 | – | – | text --night | --text-14, --weight-400, --leading-body | – | default | not clickable | not reached | nothing | columns[].tickets[].worker.role | none |
| Card, half, with a character | width --size-294; height --size-63 | 0 --space-64 0 --space-16 | --space-12 | --radius-18 | text --night; ground --orange; shadow --shadow-widget | --text-14, --weight-400, --leading-body | --layer-widget | default | not clickable | not reached | its words | ticket.key, ticket.why | none |
| Face, 48 px | width --size-48; height --size-48 | 0 | – | 50% | text --night; ground --sky | --text-14, --weight-800, --leading-body | – | default | not clickable | not reached | nothing | columns[].tickets[].worker.role | none |
| Question on the lock screen | width --size-756; height --size-140 | --space-14 --space-18 --space-14 --space-204 | – | --radius-24 | text --night; ground --orange; shadow --shadow-widget | --text-14, --weight-400, --leading-body | --layer-widget | default | not clickable | not reached | its words | fixed words | none |
| Character, 214 px | width --size-214; height --size-214 | 0 | – | – | text --night | --text-14, --weight-400, --leading-body | – | default | not clickable | not reached | “PM, Frontend team” (img) | columns[].tickets[].worker.role | none |
| One who waits, on the lock screen | width --size-140; height --size-140 | 0 | – | --radius-24 | text --night; ground --orange; shadow --shadow-widget | --text-14, --weight-700, --leading-body | --layer-widget | default | not clickable | not reached | its words | fixed words | none |
| Character, 96 px | width --size-96; height --size-96 | 0 | – | – | text --night | --text-14, --weight-700, --leading-body | – | default | not clickable | not reached | “Security, Backend team” (img) | columns[].tickets[].worker.role | none |
| More who wait | width --size-140; height --size-140 | 0 | – | --radius-24 | text --night; ground --orange; shadow --shadow-widget | --text-14, --weight-700, --leading-body | --layer-widget | default | not clickable | not reached | its words | fixed words | none |
| Project and period | height --size-48 | 0 --space-20 | --space-12 | --radius-24 | text --cream; ground --navy; edge 0 solid transparent; shadow --shadow-widget | --text-16, --weight-700, --leading-body | --layer-widget | pointer | at least 44 × 44 px, 48 px high | in reading order | its words | project.name, days | pointer over: colours: text --cream; ground --navy-hover; edge 0 solid transparent; shadow --shadow-widget. pressed: colours: text --cream; ground --night; edge 0 solid transparent; shadow --shadow-widget. keyboard focus: outline: --space-3 solid --yellow. off: cursor: default |
| Header button | height --size-48 | 0 --space-20 | --space-12 | --radius-24 | text --cream; ground --navy; edge 0 solid transparent; shadow --shadow-widget | --text-16, --weight-700, --leading-body | --layer-widget | pointer | at least 44 × 44 px, 48 px high | in reading order | its words | fixed words | pointer over: colours: text --cream; ground --navy-hover; edge 0 solid transparent; shadow --shadow-widget. pressed: colours: text --cream; ground --night; edge 0 solid transparent; shadow --shadow-widget. keyboard focus: outline: --space-3 solid --yellow. off: cursor: default |
| Settings button | width --size-48; height --size-48 | 0 | --space-12 | --radius-24 | text --cream; ground --navy; edge 0 solid transparent; shadow --shadow-widget | --text-16, --weight-700, --leading-body | --layer-widget | pointer | at least 44 × 44 px, 48 px high | in reading order | “Settings, Home and lock screen” | fixed words | pointer over: colours: text --cream; ground --navy-hover; edge 0 solid transparent; shadow --shadow-widget. pressed: colours: text --cream; ground --night; edge 0 solid transparent; shadow --shadow-widget. keyboard focus: outline: --space-3 solid --yellow. off: cursor: default |
| Widget, 2x2 | width --size-294; height --size-294 | 0 | – | --radius-24 | text --night; ground --card-todo; shadow --shadow-widget | --text-14, --weight-400, --leading-body | --layer-widget | default | not clickable | not reached | “Your turn” | fixed words | none |
| Whole widget, to open it | – | 0 | – | --radius-24 | text --night; ground transparent; edge 0 solid transparent | --text-14, --weight-400, --leading-body | --layer-raised | pointer | at least 44 × 44 px, grows with its text | in reading order | “Open Your turn” | fixed words | pointer over: colours: text --night; ground transparent; edge 0 solid transparent; shadow --shadow-hit. pressed: colours: text --night; ground transparent; edge 0 solid transparent; shadow --shadow-hit-pressed. keyboard focus: outline: --space-3 solid --yellow. off: cursor: default |
| Main sentence of a widget, 25 px | – | 0 | – | – | text --night | --text-25, --weight-700, --leading-big | – | default | not clickable | not reached | its words | fixed words | none |
| Main sentence of a widget, 20 px | max-width --size-180 | 0 | – | – | text --night | --text-20, --weight-700, --leading-big | – | default | not clickable | not reached | its words | ready_to_close[].title | none |
| Row in a widget | – | 0 | --space-8 | – | text --night | --text-14, --weight-400, --leading-body | – | default | not clickable | not reached | its words | waiting_on[] | none |
| Folded apps | height 100% | 0 | --space-6 | – | text --cream | --text-14, --weight-400, --leading-body | – | default | not clickable | not reached | nothing | apps[] | none |
| Main sentence of a widget, 27 px | – | 0 | – | – | text --cream | --text-27, --weight-700, --leading-big | – | default | not clickable | not reached | its words | fixed words | none |
| Home behind a caller | – | 0 | – | – | text --night; ground --dim-call | --text-14, --weight-400, --leading-body | --layer-shade | default | not clickable | not reached | its words | fixed words | none |
| Character, 460 px | width --size-460; height --size-460 | 0 | – | – | text --night | --text-14, --weight-400, --leading-body | --layer-panel | default | not clickable | not reached | “PM, Frontend team” (img) | columns[].tickets[].worker.role | none |
| Question card of a call | width --size-620 | --space-26 --space-30 --space-24 | – | --radius-30 | text --night; ground --paper; shadow --shadow-call | --text-14, --weight-400, --leading-body | --layer-panel | default | not clickable | not reached | “PM, Frontend team asks” | fixed words | none |
| Who asks | – | 0 | – | – | text --night | --text-16, --weight-700, --leading-body | – | default | not clickable | not reached | its words | questions[].asker | none |
| Later | min-height --size-touch | 0 | – | – | text --blue; ground transparent; edge 0 solid transparent | --text-15, --weight-700, --leading-body | – | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | fixed words | pointer over: underline: underline. pressed: colours: text --night; ground transparent; edge 0 solid transparent. keyboard focus: outline: --space-3 solid --yellow. off: colours: text --quiet; ground transparent; edge 0 solid transparent, cursor: default, underline: none |
| Which ticket | – | 0 | – | – | text --quiet | --text-15, --weight-400, --leading-body | – | default | not clickable | not reached | its words | questions[].ticket_id | none |
| Question of a call | max-height --size-196 | 0 | – | – | text --night | --text-14, --weight-400, --leading-body | – | default | not clickable | not reached | its words | fixed words | none |
| Answers of a call | – | 0 | --space-12 | – | text --night | --text-14, --weight-400, --leading-body | – | default | not clickable | not reached | its words | fixed words | none |
| Answer, suggested | min-height --size-56 | --space-15 --space-18 --space-16 | --space-4 | --radius-18 | text --night; ground --orange; edge 0 solid transparent | --text-14, --weight-400, --leading-body | – | pointer | at least 44 × 44 px, grows with its text | in reading order | its words | questions[].options | pointer over: colours: text --night; ground --orange; edge 0 solid transparent; shadow --shadow-hit. pressed: colours: text --night; ground --orange; edge 0 solid transparent; shadow --shadow-hit-pressed. keyboard focus: outline: --space-3 solid --yellow. off: colours: text --night; ground --line-paper; edge 0 solid transparent; shadow none, cursor: default |
| Answer, the other one | min-height --size-56 | --space-15 --space-18 --space-16 | --space-4 | --radius-18 | text --night; ground --sand; edge 0 solid transparent | --text-14, --weight-400, --leading-body | – | pointer | at least 44 × 44 px, grows with its text | in reading order | its words | questions[].options | pointer over: colours: text --night; ground --sand; edge 0 solid transparent; shadow --shadow-hit. pressed: colours: text --night; ground --sand; edge 0 solid transparent; shadow --shadow-hit-pressed. keyboard focus: outline: --space-3 solid --yellow. off: colours: text --night; ground --line-paper; edge 0 solid transparent; shadow none, cursor: default |
| One who waits | width --size-126 | 0 | – | --radius-18 | text --night; ground transparent; edge 0 solid transparent | --text-14, --weight-400, --leading-body | --layer-panel | pointer | at least 44 × 44 px, grows with its text | in reading order | “Security, Backend team, KAN-208 waits” | questions[] | keyboard focus: outline: --space-3 solid --yellow. off: cursor: default |
| Character, 176 px | width --size-176; height --size-176 | 0 | – | – | text --night | --text-14, --weight-400, --leading-body | – | pointer | not clickable | not reached | “Security, Backend team” (img) | columns[].tickets[].worker.role | none |
| Words under one who waits | – | --space-7 --space-6 | – | --radius-12 | text --night; ground --paper | --text-14, --weight-700, --leading-body | – | pointer | not clickable | not reached | its words | fixed words | none |
| Take all | height --size-48 | 0 --space-20 | – | --radius-24 | text --night; ground --paper; edge 0 solid transparent; shadow --shadow-widget | --text-16, --weight-700, --leading-body | --layer-panel | pointer | at least 44 × 44 px, 48 px high | in reading order | its words | questions[].options | pointer over: colours: text --night; ground --butter; edge 0 solid transparent; shadow --shadow-widget. pressed: colours: text --night; ground --sand; edge 0 solid transparent; shadow --shadow-widget. keyboard focus: outline: --space-3 solid --yellow. off: cursor: default |
| Dock of the system, a mock | width --size-420; height --size-52 | 0 | – | --radius-14 | text --label; ground --navy | --text-13, --weight-400, --leading-body | --layer-widget | default | not clickable | not reached | its words | fixed words | none |
| Main sentence of a widget, 18 px | – | 0 | – | – | text --cream | --text-18, --weight-700, --leading-big | – | default | not clickable | not reached | its words | questions.length | none |
| Line on the lock screen | – | --space-8 --space-18 | – | --radius-round | text --cream; ground --navy; shadow --shadow-widget | --text-16, --weight-700, --leading-body | --layer-widget | default | not clickable | not reached | its words | fixed words | none |

## Part: lock.settings

### States

| State | Enters by | Leaves by | Data | Keyboard |
|---|---|---|---|---|
| `board` | Settings, Lock screen | click Numbers → numbers; click Picture → picture; click Hidden → hidden; click a widget marked Add → full; the pointer is over a choice → hover; Tab reaches a choice → focus; the settings are saved → saving; they cannot be saved → failed; the board cannot be reached → offline; somebody changes it on another computer → changed; a second screen is set up → two_screens; a company policy fixes the picture → managed; click Done or press Esc → open | preference lock | Tab goes through What it shows, Ticket titles, the widgets and Done; arrows move inside a choice; Esc is Done |
| `numbers` | Numbers is chosen | click Board → board; click Done or press Esc → open | preference lock.show numbers | Tab goes through What it shows and Done; arrows move inside a choice; Esc is Done |
| `picture` | Picture is chosen | click Board → board; click Done or press Esc → open | preference lock.show picture | Tab goes through What it shows and Done; arrows move inside a choice; Esc is Done |
| `hidden` | titles hidden | click Shown → board; click Done or press Esc → open | preference lock.titles | Tab goes through What it shows, Ticket titles, the widgets and Done; arrows move inside a choice; Esc is Done |
| `full` | six widgets are shown, the most there can be: the others say there is no room | click a widget marked Shown → board; click Done or press Esc → open | preference lock.widgets | Tab goes through What it shows, Ticket titles, the widgets and Done; arrows move inside a choice; Esc is Done |
| `hover` | the pointer is over a choice | the pointer leaves → board; it is pressed → pressed; click Done or press Esc → open | preference lock | Tab goes through What it shows, Ticket titles, the widgets and Done; arrows move inside a choice; Esc is Done |
| `pressed` | the pointer button is down on a choice | the button is released → numbers; click Done or press Esc → open | preference lock | Tab goes through What it shows, Ticket titles, the widgets and Done; arrows move inside a choice; Esc is Done |
| `focus` | Tab reaches a choice | Tab moves on → board; click Done or press Esc → open | preference lock | the choice has the focus; arrows move, Space chooses |
| `saving` | the choice is being saved | it is saved → board; click Done or press Esc → open | preference lock: show, titles, widgets | Tab goes through What it shows, Ticket titles, the widgets and Done; arrows move inside a choice; Esc is Done |
| `failed` | the choice could not be saved | click Try again → saving; click Done or press Esc → open | error | Tab goes through What it shows, Ticket titles, the widgets and Done; arrows move inside a choice; Esc is Done |
| `offline` | the board cannot be reached: nothing can be saved | the board is back → board; click Done or press Esc → open | connection | Tab goes through What it shows, Ticket titles, the widgets and Done; arrows move inside a choice; Esc is Done |
| `changed` | changed on another computer meanwhile | the line is closed → hidden; click Done or press Esc → open | preference lock: show, titles, widgets | Tab goes through What it shows, Ticket titles, the widgets and Done; arrows move inside a choice; Esc is Done |
| `two_screens` | two screens set up: each has its own look | the second screen is removed → board; click Done or press Esc → open | preference screens[].lock | Tab goes through What it shows, Ticket titles, the widgets and Done; arrows move inside a choice; Esc is Done |
| `managed` | a company policy fixes the lock picture: the setting is off with its reason | the policy is lifted → board; click Done or press Esc → open | system policy | Tab goes through What it shows and Done; arrows move inside a choice; Esc is Done |

### The seventeen kinds

| Kind | State, or why there is none |
|---|---|
| empty | `lock.settings.picture` |
| loading | none: preferences are read with the app |
| normal | `lock.settings.board` |
| long text | `lock.settings.hidden` |
| Vietnamese text | none: fixed words of the app; titles shown are those of the board |
| many | `lock.settings.full` |
| too many | `lock.settings.full` |
| pointer over | `lock.settings.hover` |
| pressed | `lock.settings.pressed` |
| keyboard focus | `lock.settings.focus` |
| disabled with its reason | `lock.settings.managed`, `lock.settings.offline` |
| at work | `lock.settings.saving` |
| done | `lock.settings.board` |
| failed | `lock.settings.failed` |
| not connected | `lock.settings.offline` |
| changed by somebody else meanwhile | `lock.settings.changed` |
| no right to change | `lock.settings.managed` |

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
| Panel | – | --space-22 | – | --radius-26 | text --night; ground --paper; shadow --shadow-panel | --text-14, --weight-400, --leading-body | --layer-panel | default | not clickable | not reached | “Lock screen” (dialog) | fixed words | none |
| Title of a panel | – | 0 | – | – | text --night | --text-27, --weight-800, --leading-tight | – | default | not clickable | not reached | its words | fixed words | none |
| Button, main | min-height --size-46 | 0 --space-18 | --space-8 | --radius-14 | text --cream; ground --navy; edge 0 solid transparent | --text-15, --weight-700, --leading-body | – | pointer | at least 44 × 44 px, 46 px high | in reading order | its words | fixed words | pointer over: colours: text --cream; ground --navy-hover; edge 0 solid transparent. pressed: colours: text --cream; ground --night; edge 0 solid transparent. keyboard focus: outline: --space-3 solid --yellow. off: colours: text --quiet; ground --sand-soft; edge 0 solid transparent, cursor: default |
| Preview of the lock screen | width calc(--size-board * --scale-mini); height calc(--size-1000 * --scale-mini) | 0 | – | --radius-18 | text --night; ground --night | --text-14, --weight-400, --leading-body | – | default | not clickable | not reached | nothing | fixed words | none |
| Choice of a look | min-height --size-touch | 0 --space-14 | – | --radius-12 | text --night; ground transparent; edge 0 solid transparent | --text-15, --weight-700, --leading-body | – | pointer | at least 44 × 44 px, 44 px high | in reading order | its words (radio) | fixed words | pointer over: colours: text --night; ground transparent; edge 0 solid transparent; shadow --shadow-hit. pressed: colours: text --night; ground transparent; edge 0 solid transparent; shadow --shadow-hit-pressed. keyboard focus: outline: --space-3 solid --yellow. off: cursor: default |
| Widget to show | – | --space-8 | --space-4 | --radius-14 | text --night; ground transparent; edge --space-3 solid --sand | --text-14, --weight-700, --leading-body | – | pointer | at least 44 × 44 px, grows with its text | in reading order | “At work, 2x1, Add” | fixed words | pointer over: colours: text --night; ground transparent; edge --space-3 solid --sand; edge colour --line-field. pressed: colours: text --night; ground --sand; edge --space-3 solid --sand. keyboard focus: outline: --space-3 solid --yellow. off: colours: text --night; ground transparent; edge --space-3 solid --sand; edge colour --line-paper, cursor: default |
| Dock of the system, a mock | width --size-420; height --size-52 | 0 | – | --radius-14 | text --label; ground --navy | --text-13, --weight-400, --leading-body | --layer-widget | default | not clickable | not reached | its words | fixed words | none |
| Line in a panel | – | --space-10 --space-14 | --space-10 | --radius-14 | text --night; ground --sand-soft | --text-14, --weight-600, --leading-body | – | default | not clickable | not reached | its words (status) | fixed words | none |
| Line, failed | – | --space-10 --space-14 | --space-10 | --radius-14 | text --red-ink; ground --sand-soft | --text-14, --weight-600, --leading-body | – | default | not clickable | not reached | its words (alert) | fixed words | none |
| Button, quiet | min-height --size-46 | 0 --space-18 | --space-8 | --radius-14 | text --night; ground --sand; edge 0 solid transparent | --text-15, --weight-700, --leading-body | – | pointer | at least 44 × 44 px, 46 px high | in reading order | its words | fixed words | pointer over: colours: text --night; ground --sand-soft; edge 0 solid transparent; edge colour --line-field. pressed: colours: text --night; ground --line-paper; edge 0 solid transparent. keyboard focus: outline: --space-3 solid --yellow. off: colours: text --quiet; ground --sand-soft; edge 0 solid transparent, cursor: default |

## Part: lock.quiet

### States

| State | Enters by | Leaves by | Data | Keyboard |
|---|---|---|---|---|
| `off` | Settings, Quiet screen, off (the default) | click the choice → choosing | preference quiet_after 0 | Tab reaches the choice; arrows change it |
| `set` | the quiet screen comes after 5 minutes without input | 5 minutes pass without a key or a move → showing; click the choice → choosing; on a system that can set a lock picture → picture_off; this system has no lock picture → no_picture; a video or a full-screen app runs → held | preference quiet_after 5 | Tab reaches the choice |
| `choosing` | the list of times is open | choose 5 minutes → set; choose Never → off | preference quiet_after | arrows move in the list; Enter chooses; Esc closes it |
| `picture_off` | KDE: the board as the picture of the lock screen is off | click the switch → picture_on | preference lock picture | Tab reaches the choice, then the switch |
| `picture_on` | it is on: a new picture at most every 5 minutes | click the switch → picture_restored; a second screen is added → picture_one | preference lock picture | the switch keeps the focus |
| `picture_one` | two screens, and the system takes one picture for all of them | click the switch → picture_restored | system | Tab reaches the switch |
| `picture_restored` | turned off: the old lock picture is put back | click the switch → picture_on; the old picture file is gone → picture_gone | the old picture kept at turning on | the switch keeps the focus |
| `picture_gone` | turned off, but the old picture file is gone | click the switch → picture_on | the old picture kept at turning on | Tab reaches the switch |
| `showing` | the quiet screen: the lock page filling the screen; it is not a lock | a key is pressed or the pointer moves → leaving; a question arrives → asks | as lock.page | any key or pointer move closes the quiet screen and is not passed on |
| `asks` | the quiet screen is up and somebody waits: it never says to unlock | a key is pressed or the pointer moves → leaving | questions[0] | any key or pointer move closes the quiet screen and is not passed on |
| `leaving` | it goes; the desktop is as before | 5 minutes pass without input → showing | home.board | Home: focus is where it was |
| `held` | a video or a full-screen app runs: no quiet screen | it ends → set | home-state | Tab reaches the choice |
| `no_picture` | a system without a lock picture shows only the quiet screen in Settings | the line is closed → set | system | Tab reaches the choice |

### The seventeen kinds

| Kind | State, or why there is none |
|---|---|
| empty | `lock.quiet.off` |
| loading | none: the quiet screen draws what the lock page already holds |
| normal | `lock.quiet.set` |
| long text | none: fixed words; long titles are lock.page's |
| Vietnamese text | none: fixed words of the app |
| many | none: one quiet screen |
| too many | none: one quiet screen |
| pointer over | none: any move of the pointer closes it |
| pressed | none: any press closes it and is not passed on |
| keyboard focus | `lock.quiet.showing` |
| disabled with its reason | `lock.quiet.no_picture`, `lock.quiet.held` |
| at work | `lock.quiet.showing` |
| done | `lock.quiet.leaving` |
| failed | none: showing it saves nothing |
| not connected | none: it shows the last reading, as lock.page offline does |
| changed by somebody else meanwhile | `lock.quiet.held` |
| no right to change | none: it is this computer's own setting |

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
| Big number | – | 0 | – | – | text --cream | --text-56, --weight-800, --leading-num | – | default | not clickable | not reached | its words | usage[].five_hour.used, reviews.length, overdue.length, questions.length, done_today | none |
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
| Choice | min-height --size-touch | 0 --space-15 | --space-9 | --radius-12 | text --night; ground --sand; edge 0 solid transparent | --text-15, --weight-700, --leading-body | – | pointer | at least 44 × 44 px, 44 px high | in reading order | “Quiet screen after: Never” | fixed words | pointer over: colours: text --night; ground --sand-soft; edge 0 solid transparent; edge colour --line-field. pressed: colours: text --night; ground --line-paper; edge 0 solid transparent. keyboard focus: outline: --space-3 solid --yellow. off: colours: text --quiet; ground --sand-soft; edge 0 solid transparent, cursor: default |
| Dock of the system, a mock | width --size-420; height --size-52 | 0 | – | --radius-14 | text --label; ground --navy | --text-13, --weight-400, --leading-body | --layer-widget | default | not clickable | not reached | its words | fixed words | none |
| Choice in a list | min-height --size-touch | 0 --space-14 | – | --radius-10 | text --night; ground transparent; edge 0 solid transparent | --text-15, --weight-500, --leading-body | – | pointer | at least 44 × 44 px, 44 px high | in reading order | its words (option) | fixed words | keyboard focus: outline: --space-3 solid --yellow. off: cursor: default |
| Switch | width --size-50; height --size-touch | 0 | – | – | text --night; ground transparent; edge 0 solid transparent | --text-14, --weight-400, --leading-body | – | pointer | at least 44 × 44 px, 44 px high | in reading order | “Lock screen picture” (switch) | fixed words | pointer over: radius: --radius-15, colours: text --night; ground --sand; edge 0 solid transparent. keyboard focus: outline: --space-3 solid --yellow. off: cursor: default |
| Line in a panel | – | --space-10 --space-14 | --space-10 | --radius-14 | text --night; ground --sand-soft | --text-14, --weight-600, --leading-body | – | default | not clickable | not reached | its words (status) | fixed words | none |
| Clock of the lock screen | width --size-340 | 0 | – | – | text --cream | --text-14, --weight-400, --leading-body | --layer-widget | default | not clickable | not reached | its words | fixed words | none |
| Line on the lock screen | – | --space-8 --space-18 | – | --radius-round | text --cream; ground --navy; shadow --shadow-widget | --text-16, --weight-700, --leading-body | --layer-widget | default | not clickable | not reached | its words | fixed words | none |
| Card, whole, with a character | width --size-294; height --size-140 | --space-14 --space-118 --space-15 --space-18 | 0 | --radius-18 | text --night; ground --orange; shadow --shadow-widget | --text-14, --weight-400, --leading-body | --layer-widget | default | not clickable | not reached | its words | ticket.key, ticket.why | none |
| Character, 118 px | width --size-118; height --size-118 | 0 | – | – | text --night | --text-14, --weight-400, --leading-body | – | default | not clickable | not reached | nothing | columns[].tickets[].worker.role | none |
| Card, half, with a character | width --size-294; height --size-63 | 0 --space-64 0 --space-16 | --space-12 | --radius-18 | text --night; ground --orange; shadow --shadow-widget | --text-14, --weight-400, --leading-body | --layer-widget | default | not clickable | not reached | its words | ticket.key, ticket.why | none |
| Face, 48 px | width --size-48; height --size-48 | 0 | – | 50% | text --night; ground --sky | --text-14, --weight-800, --leading-body | – | default | not clickable | not reached | nothing | columns[].tickets[].worker.role | none |
| Question on the lock screen | width --size-756; height --size-140 | --space-14 --space-18 --space-14 --space-204 | – | --radius-24 | text --night; ground --orange; shadow --shadow-widget | --text-14, --weight-400, --leading-body | --layer-widget | default | not clickable | not reached | its words | fixed words | none |
| Character, 214 px | width --size-214; height --size-214 | 0 | – | – | text --night | --text-14, --weight-400, --leading-body | – | default | not clickable | not reached | “PM, Frontend team” (img) | columns[].tickets[].worker.role | none |
| One who waits, on the lock screen | width --size-140; height --size-140 | 0 | – | --radius-24 | text --night; ground --orange; shadow --shadow-widget | --text-14, --weight-700, --leading-body | --layer-widget | default | not clickable | not reached | its words | fixed words | none |
| Character, 96 px | width --size-96; height --size-96 | 0 | – | – | text --night | --text-14, --weight-700, --leading-body | – | default | not clickable | not reached | “Security, Backend team” (img) | columns[].tickets[].worker.role | none |
| Button, quiet | min-height --size-46 | 0 --space-18 | --space-8 | --radius-14 | text --night; ground --sand; edge 0 solid transparent | --text-15, --weight-700, --leading-body | – | pointer | at least 44 × 44 px, 46 px high | in reading order | its words | fixed words | pointer over: colours: text --night; ground --sand-soft; edge 0 solid transparent; edge colour --line-field. pressed: colours: text --night; ground --line-paper; edge 0 solid transparent. keyboard focus: outline: --space-3 solid --yellow. off: colours: text --quiet; ground --sand-soft; edge 0 solid transparent, cursor: default |

## Part: lock.password

### States

| State | Enters by | Leaves by | Data | Keyboard |
|---|---|---|---|---|
| `ask` | after the third unlock with the live page on macOS | click Yes → kept; click No → off; the next lock comes without an answer → unanswered; the pointer is over Yes → hover; Tab reaches Yes → focus | trial count | focus is on No; Tab reaches Yes |
| `hover` | the pointer is over Yes | the pointer leaves → ask; it is pressed → pressed | trial count | Tab goes from Yes to No; Enter chooses; Esc counts as no answer yet |
| `pressed` | the pointer button is down on Yes | the button is released → kept | trial count | Tab goes from Yes to No; Enter chooses; Esc counts as no answer yet |
| `focus` | Tab reaches Yes | Tab moves on → ask | trial count | Yes has the focus; Enter chooses it |
| `never` | the live lock page was never turned on | click the switch → trial | preference live lock | Tab reaches the switch |
| `trial` | the trial: the page shows for 10 s only, three locks | the computer is unlocked → trial_two; click the switch → turned_off | trial count | Tab goes through Settings |
| `trial_two` | the trial, after one lock | the computer is unlocked → trial_one; click the switch → turned_off | trial count | Tab goes through Settings |
| `trial_one` | the trial, one lock left | the third unlock of the trial → ask; click the switch → turned_off | trial count | Tab goes through Settings |
| `kept` | you said yes: the live page stays on the lock screen | click the switch → turned_off; a new version of macOS starts the trial again → trial; the last lock did not end well → crashed | preference live lock | Tab goes through Settings |
| `turned_off` | you turned it off with the switch | click the switch → trial | preference live lock | the switch keeps the focus |
| `off` | you said no | click Try again → trial | preference live lock | Tab reaches Try again |
| `unanswered` | no answer before the next lock: the feature turned itself off | click Try again → trial | preference live lock | Tab reaches Try again |
| `crashed` | the last lock did not end well: the feature turned itself off | click Try again → trial | the mark left by the last lock | Tab reaches Try again |
| `unsupported` | a macOS version the app does not know, or a call it needs is missing | an update of the app knows this version → never; no way to draw on the lock screen works → no_way | system version | Tab reaches the switch, which is off and says why |
| `no_way` | no way to draw on the lock screen works on this Mac: there is no switch | an update of the app finds a way → never | system | Tab goes through Settings; nothing here to reach |

### The seventeen kinds

| Kind | State, or why there is none |
|---|---|
| empty | `lock.password.off` |
| loading | none: the question is asked from a count already kept |
| normal | `lock.password.ask` |
| long text | `lock.password.ask` |
| Vietnamese text | none: fixed words of the app |
| many | none: one question at a time |
| too many | none: three locks, then one question |
| pointer over | `lock.password.hover` |
| pressed | `lock.password.pressed` |
| keyboard focus | `lock.password.focus` |
| disabled with its reason | `lock.password.off` |
| at work | `lock.password.trial` |
| done | `lock.password.kept` |
| failed | `lock.password.unanswered` |
| not connected | none: the question and its answer stay on this computer |
| changed by somebody else meanwhile | `lock.password.trial` |
| no right to change | none: it is this computer's own setting |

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
| Question panel | – | --space-22 | – | --radius-26 | text --night; ground --paper; shadow --shadow-panel | --text-14, --weight-400, --leading-body | --layer-panel | default | not clickable | not reached | “Could you see and use the password field each time?” (dialog) | fixed words | none |
| Title of a panel | – | 0 | – | – | text --night | --text-27, --weight-800, --leading-tight | – | default | not clickable | not reached | its words | fixed words | none |
| Sentence in a question | – | 0 | – | – | text --night | --text-16, --weight-400, --leading-help | – | default | not clickable | not reached | its words | fixed words | none |
| Buttons of a question | – | 0 | --space-8 | – | text --night | --text-14, --weight-400, --leading-body | – | default | not clickable | not reached | its words | fixed words | none |
| Button, quiet | min-height --size-46 | 0 --space-18 | --space-8 | --radius-14 | text --night; ground --sand; edge 0 solid transparent | --text-15, --weight-700, --leading-body | – | pointer | at least 44 × 44 px, 46 px high | in reading order | its words | fixed words | pointer over: colours: text --night; ground --sand-soft; edge 0 solid transparent; edge colour --line-field. pressed: colours: text --night; ground --line-paper; edge 0 solid transparent. keyboard focus: outline: --space-3 solid --yellow. off: colours: text --quiet; ground --sand-soft; edge 0 solid transparent, cursor: default |
| Button, main | min-height --size-46 | 0 --space-18 | --space-8 | --radius-14 | text --cream; ground --navy; edge 0 solid transparent | --text-15, --weight-700, --leading-body | – | pointer | at least 44 × 44 px, 46 px high | in reading order | its words | fixed words | pointer over: colours: text --cream; ground --navy-hover; edge 0 solid transparent. pressed: colours: text --cream; ground --night; edge 0 solid transparent. keyboard focus: outline: --space-3 solid --yellow. off: colours: text --quiet; ground --sand-soft; edge 0 solid transparent, cursor: default |
| Dock of the system, a mock | width --size-420; height --size-52 | 0 | – | --radius-14 | text --label; ground --navy | --text-13, --weight-400, --leading-body | --layer-widget | default | not clickable | not reached | its words | fixed words | none |
| Panel | – | --space-22 | – | --radius-26 | text --night; ground --paper; shadow --shadow-panel | --text-14, --weight-400, --leading-body | --layer-panel | default | not clickable | not reached | “Settings, Home & lock screen” (dialog) | fixed words | none |
| Heading in a panel | – | 0 | – | – | text --night | --text-20, --weight-800, --leading-body | – | default | not clickable | not reached | its words | fixed words | none |
| Row of Settings | – | --space-9 0 | --space-20 | – | text --night | --text-14, --weight-400, --leading-body | – | default | not clickable | not reached | its words | fixed words | none |
| Name of a setting | – | 0 | – | – | text --night | --text-16, --weight-700, --leading-body | – | default | not clickable | not reached | its words | fixed words | none |
| Help of a setting | – | 0 | – | – | text --quiet | --text-14, --weight-400, --leading-note | – | default | not clickable | not reached | its words | fixed words | none |
| Switch | width --size-50; height --size-touch | 0 | – | – | text --night; ground transparent; edge 0 solid transparent | --text-14, --weight-400, --leading-body | – | pointer | at least 44 × 44 px, 44 px high | in reading order | “Lock screen (Beta)” (switch) | fixed words | pointer over: radius: --radius-15, colours: text --night; ground --sand; edge 0 solid transparent. keyboard focus: outline: --space-3 solid --yellow. off: cursor: default |
| Line in a panel | – | --space-10 --space-14 | --space-10 | --radius-14 | text --night; ground --sand-soft | --text-14, --weight-600, --leading-body | – | default | not clickable | not reached | its words (status) | fixed words | none |
