# Detailed design

Every state of the team's screens and of Home, and every change from one state to the next, exact enough to build from without a question. The boards in `design/images/home/` are the general view; they stay as they are.

| Page | Ticket | What it shows |
|---|---|---|
| [`criteria.html`](criteria.html), [`criteria.md`](criteria.md) | #490 (A2) | A criterion with its check and result, the findings of a review |
| [`question.html`](question.html), [`question.md`](question.md) | #491 (A3) | The question card in each of its places, the list Needs you |
| [`outside.html`](outside.html), [`outside.md`](outside.md) | #492 (A4) | The name of an AI from outside, and the list of them |
| [`checks.html`](checks.html), [`checks.md`](checks.md) | #493 (A5) | Tests, lint and build in the AI panel of a ticket |
| [`release.html`](release.html), [`release.md`](release.md) | #494 (A6) | A release and its tickets as a plain list |
| [`goal.html`](goal.html), [`goal.md`](goal.md) | #495 (A7a) | The goal of a release and what the PM asks |
| [`plan.html`](plan.html), [`plan.md`](plan.md) | #496 (A7b) | The plan and the Ready check |
| [`drive.html`](drive.html), [`drive.md`](drive.md) | #497 (A8) | Pause, Stop, “Start anyway?”, the board’s questions, Settings “When the team works alone” |
| [`rules.html`](rules.html), [`rules.md`](rules.md) | #498 (A9) | What AI may do without you, “Chosen for you”, the morning note |
| [`go.html`](go.html), [`go.md`](go.md) | #499 (A10a) | “Before it goes out”, Go, “Not yet”, the pictures |
| [`releasepage.html`](releasepage.html), [`releasepage.md`](releasepage.md) | #500 (A10b) | The release page |

## Home

Home (#485) has pages of its own, in the same shape and with the same check.

| Page | Ticket | What it shows |
|---|---|---|
| [`home.html`](home.html), [`home.md`](home.md) | #508 (B6) | The painting, the columns, the cards and their moves, one sample day in a minute |
| [`widgets.html`](widgets.html), [`widgets.md`](widgets.md) | #509, #510 (B7a, B7b) | Each widget in each size |
| [`gallery.html`](gallery.html), [`gallery.md`](gallery.md) | #511 (B8a) | The gallery and arranging |
| [`layouts.html`](layouts.html), [`layouts.md`](layouts.md) | #512 (B8b) | The ready layouts, a wish to AI, Settings |
| [`desktop.html`](desktop.html), [`desktop.md`](desktop.md) | #514, #519 (B10, B17) | Home behind the desktop icons, the first page, the tray |
| [`apps.html`](apps.html), [`apps.md`](apps.md) | #521 (B15) | The Apps tray and the gathered icons |
| [`screens.html`](screens.html), [`screens.md`](screens.md) | #532 (B20) | Settings › Screens and the first look of a new screen |
| [`cast.html`](cast.html), [`cast.md`](cast.md) | #513 (B9) | The characters on a card, on the shelf and on the road; which state follows which |
| [`call.html`](call.html), [`call.md`](call.md) | #517 (B13) | An AI steps forward and calls you: the card, who else waits, Take all |
| [`corner.html`](corner.html), [`corner.md`](corner.md) | #520 (B14) | A call while another app covers Home: the window, the tab, Settings |
| [`lock.html`](lock.html), [`lock.md`](lock.md) | #515, #516, #522 (B11, B12, B18) | The lock screen, its Settings, the quiet screen and the password question |

What differs from the team's pages:

- **Parts** are in `desk.js` (`D`) and `desk.css`, under `.desk`; the colours of The Starry Night are the `.desk` block of `tokens.css` (#518 fills the other paintings). The painting and the fonts are the files of `ui/src/home/assets/`.
- **Windows.** A page is drawn in a design box of its ratio (16:10, 16:9, 21:9, 9:16) and scaled from 0.8 to 1.6. The check looks at 1600 × 1000, 2560 × 1080, 1280 × 800 (with touch), 1920 × 1080, 1080 × 1920, and 1920 × 1080 with text at 125% and 150%. Pictures: `<id>.png` (2560 × 1080) and `<id>.small.png` (1280 × 800). Home has one look, no dark one.
- **Characters** are in `cast.js` (`CAST`) and `cast.css`, drawn from the sheets in `ui/src/home/assets/characters/`. A page plays no sound: a move that brings a call names it (`sound`).
- **A line in a dashed frame** (`.calm-note`) is a note to you: it says what a picture cannot show. Nobody sees it in the app.
- **The sample day** is `day.js`: `home.html?state=home.day.playing` plays it, `home.test.mjs` checks that no two cards are ever in one place and that only `transform` and `opacity` are animated.

## Build a ticket from it

1. Open the page of your ticket in a browser. It needs no server, no build and no network. The bar goes through the states, plays each move at normal and at one tenth speed, and changes the look, the width and the motion. Under the state stand its words, its data, its keys and its moves with their times.
2. `<screen>.html?state=<id>` opens one state, for example `question.html?state=question.card.answering`. More: `&theme=dark`, `&width=390`, `&before=1` (the screen as it is today), `&bar=0` (the part alone, to compare with).
3. `<screen>.md` has, for each part, the exact values as names, what a screen reader says, and which field of the data each text comes from. `tokens.css` says what a name is worth.
4. `states.json` is the list: filter it by `tickets` to get what your ticket has to build.

**What wins.** For look, words and motion the pages win over the general boards. For server times, limits, states, rights and data the ticket wins over the pages. A difference that somebody chose stands under "Decided here" in `<screen>.md`.

**What is only of these pages:** the bar and the list under the state; the window around a part (only as much as is needed to see where it stands); the free room under a small window or a message. A control that leads on only in another state is drawn and does nothing here: the bar lists what the state plays (“More” in the rows of a whole release is played in `release.ticket.*`). The classes `is-hover`, `is-pressed` and `is-focus` stand for `:hover`, `:active` and `:focus-visible`, and `[data-w='390']` and `[data-w='820']` for media queries up to 600 px and up to 1100 px.

The demo data of a screen is its own: the plan pages show a short release of four tickets so that every row can be read, the release page one of eleven.

## What holds on every screen

| | Rule |
|---|---|
| Names | “you” for the person who looks, the name for everybody else (“Stopped by you”, “Stopped by Ha Nguyen”) |
| A time | “just now” in the first minute; “14:18” today; “yesterday, 14:18”; “24 Dec, 14:18”; with the year when it is another one. “3 min ago” only in the list of the AIs from outside |
| A duration | “under 1 s”, “18 s”, “2 min 10 s”, “1 h 4 min”. A clock that runs: “0:42” |
| A commit | Its first seven letters |
| Something failed | “Couldn't <verb>.”, then what is true now (“Nothing was changed.”), then “Try again” with the focus on it |
| Not connected | The page keeps what it shows, with “Not connected. This is what the board last said, at 14:25.” Buttons are off, typed text stays, clocks and rings stand still |
| Back again, loaded, or the right is given | The page goes to whatever is true then. The list has one move for it, to the most common state |
| A clicked button that waits for the server | From 120 ms on it shows a ring before its words, as `checks.panel.starting` and `release.list.approving`. It keeps the focus and its colour, and a second click does nothing. The other buttons are off so long, without a line that says why: it is a moment. It is over with the answer: the next state, or “Couldn't …” |
| A “·” between a text and a button in a ticket | Stands for the space between them; it is not shown |
| No right to change | The state is shown, what changes it is off or not there, and one line says why |
| Loading | Three grey lines until the answer is there |
| Changed by somebody else | The new state is there at once with its move, and “Changed just now” for 10 s |
| Focus | It moves only when the person caused the change. When the control that had it goes away, it goes to what took its place (`data-focus` in the page), or to the heading of the part. A change by somebody else, a clock or the server never moves it |
| Esc | Closes the innermost thing first: menu, small window, window. The focus goes back to what opened it |
| A window | Tab stays inside it; the page behind cannot be reached until it is closed |
| Screen reader | A result is said once, politely; an error at once. Clocks and rings say nothing |
| Width | The width of the window decides, not that of the part. Below 600 px the values of `390`, up to 1100 px those of `820` |
| Reduced motion | The new state shows at once and no ring turns. The words and the end are the same |

## The team’s own pages

The goal, the plan, the rules, Go and the release page are drawn as their boards show them: `.home` gives them the board’s colours, light and dark, and Bricolage Grotesque for headings. Buttons, fields and chips are the app’s, with the board’s colours. Their parts are in `parts.js` and, at the end, in `parts.css`.

## Where a part differs from the app's

The parts are those of the app (`ui/src/components/ai/ai.css`). These values are new, on purpose; everything built from these pages uses them, and the app's other screens keep theirs.

| Part | The app | Here | Why |
|---|---|---|---|
| Button, padding | 8 px 14 px | 6 px 14 px, at least 34 px high | The height decides, also with an icon or a ring in it |
| Button and field, type size | 12.5 px | 13 px (`--text-13`) | One size with the text beside it, and no half pixels |
| Field, edge | `#c7d2cb` | `--line-strong` | The edge is what shows that it is a field: 3:1 on white, the app's has 1.6:1 |
| Field, corner and padding | 7 px; 8 px 10 px | 8 px; 6 px 10 px | The corner of the button beside it, and its height of 34 px |
| Dialog, corner and shadow | 16 px, a shadow of its own | 12 px (`--radius-12`), the shadow of the menu (`--shadow-pop`) | These windows are small and hold one question |
| Chip, gap and side padding | 5 px; 9 px | 4 px; 8 px | The steps of the spacing in `tokens.css` |

## The files

| File | What it is |
|---|---|
| `states.json` | One row for each state. The one list everything else is checked against |
| `kinds.json` | For each part the seventeen kinds of state (empty, loading, … no right to change): the states that show it, or why there is none |
| `tokens.css` | Every colour, size, time, curve and layer, with a name, light and dark |
| `parts.css`, `parts.js` | Each part once: button, chip, avatar, question card, output, … |
| `player.css`, `player.js` | The bar, and what plays a move |
| `check.mjs`, `check-page.mjs` | The check, and what it runs inside the page |
| `rules.mjs` | The rules of Home alone that need no browser: what a move may fade, what may flash (three times a second at most), one sound per call, where a character stands (4 px), which data a part may name |
| `states.js` | `states.json` for a page without a server. Made by the check |
| `desk.css`, `desk.js` | The parts of Home, each once |
| `day.js`, `home.test.mjs` | The sample day of Home and its test |
| `flow.js` | What each click does to each question of a call: the table of `call.md` as code, for `call.html` and `corner.html` |
| `flow.test.mjs` | That table checked without a browser, and that no order of clicks loses a question |
| `call.test.mjs` | The call and the window over another app played by clicking: Later, Undo and what follows an answer |
| `fonts/` | The two typefaces of the app and the heading type of the team’s pages (Bricolage Grotesque), with their licences, so that a page measures the same on every computer |

A row of `states.json`: `id` is `<screen>.<part>.<state>`; `tickets` who builds it; `enters_by`, `leaves_by`; `data` the fields it depends on; `words` the texts, separated by ` | `, which the check looks for on the page; `keyboard`; `moves`. A move has `to`, `start` (what starts it), `changes`, `meanwhile` (what can be done while it plays), `interrupted`, `reduced`. A change has the `part` (the element with this `data-el`), `on` (`from`: it plays on the state that is left; `to`: on the one that is reached), `property`, `from`, `to`, `ms`, `delay`, `curve`. A move plays first all its changes `on: from`, then those `on: to`. The part `content` stands for what differs between the two states: only that fades in, a part that is the same on both (a card, a widget, the header) stays as it is, and what is gone goes at once unless the move names it. Two properties move nothing: `clicks` (`off` to `on`) is how long a part takes no click, `time` (0 to 1) how long a state stands before it goes on. `runs` is what goes on moving while the state is shown. `opens: true` marks a state the page can open in (the board was already so when the person came), so no move has to lead there. `motion` is the text of the moves, made by the check.

A state that nothing leaves has `leaves_by: ["none: <the rule>"]` and `moves: []`.

## Check it

    node design/detail/check.mjs            # everything, about 9 minutes
    node design/detail/check.mjs --write    # after a change: makes states.js, the texts of the moves and the tables again
    node --test design/detail/check.test.mjs    # that the check finds each kind of fault
    node --test design/detail/home.test.mjs     # the sample day of Home
    node --test design/detail/flow.test.mjs     # what a click does to each question of a call
    node --test design/detail/call.test.mjs     # the call pages, clicked through

It needs Playwright with Chromium (`NODE_PATH=$(npm root -g)` when it is installed for the whole computer). It takes a picture of every state into `shots/`, which is not committed: `<id>.png` (1280 px, light), `<id>.390.png`, `<id>.dark.png`; for the pages of Home, which have one look, `<id>.png` (2560 × 1080) and `<id>.small.png` (1280 × 800).

A window with a veil (Settings, a question) keeps Tab inside it. A menu closes when Tab leaves it; the gallery is not a window. What a menu or the gallery covers takes no focus, so Tab starts inside it, and from the gallery it goes on to the widgets on the shelf.

It fails when an id is there twice or `tickets` is empty; a state has no picture, cannot be reached from a state that a page opens in, or cannot be left for another one; a move has no start, end, time or reduced form, or does not end in the state it names; `leaves_by` does not name the start and the state of each move; a ring turns that `runs` does not name; the release and its tickets are not those of the two tables of #494; a page uses a colour, size or time without a name (a share such as `width: 40%` needs none; what a script puts together, such as `style.setProperty`, is not read, and a text that looks like one, “500ms” or `'#812'` alone in quotes, is taken for one); a text is outside its box, on another text, cut to less than 60 px, broken in the middle of a word, or under 4.5:1 (3:1 from 24 px); after a click or a key nothing has the focus (a move whose control is not drawn in its state is played without this check, and of the keyboard text only the first part is read: that something is marked, not that it is the right thing); a click area is under 44 px at 390 or 820 px; a control in front of Home (a call, a line, a panel) is partly under something else, so that a click there does another thing; the question on the lock screen or one who waits covers a widget, a card or the clock; clicking about at random on a call loses a question, meets a control that does nothing, or brings any other fault of this list; a word of `states.json` is not on the page; or a table of `<screen>.md` is not that of the page.

## Add a screen

1. Write its rows into `states.json` and its parts into `kinds.json`. Go through all seventeen kinds.
2. Copy a page. Draw each state with the functions of `parts.js`; a new part that two screens use goes there. Name what moves with `data-el`, what belongs in the value table with `data-v`, its field with `data-f`, and where a click leads with `data-to`.
3. Add the screen to `SCREENS` in `check.mjs`, then run it with `--write`.
4. Write "Decided here" and "Before and after" at the top of `<screen>.md`.
