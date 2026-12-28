# Detailed design

Every state of the team's screens and every change from one state to the next, exact enough to build from without a question. The boards in `design/images/home/` are the general view; they stay as they are.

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
| [`desk.html`](desk.html), [`desk.md`](desk.md) | #540 (C5) | Board AI: today, your yes, what it did, the findings; the morning note, the chip |
| [`suggestion.html`](suggestion.html), [`suggestion.md`](suggestion.md) | #536 (C2) | One suggestion of each kind: why, what changes, Yes, No, Undo |
| [`team.html`](team.html), [`team.md`](team.md) | #537 (C3) | A team is asked how it goes; the line on the ticket |
| [`log.html`](log.html), [`log.md`](log.md) | #538, #539 (C4a, C4b) | What every AI did, one entry, the check of the log |
| [`requests.html`](requests.html), [`requests.md`](requests.md) | #542 (C6b) | Standing requests and the card of a new one |
| [`aisettings.html`](aisettings.html), [`aisettings.md`](aisettings.md) | #535, #536, #537, #539, #540 | Settings › AI › Board AI |
| [`firstlook.html`](firstlook.html), [`firstlook.md`](firstlook.md) | #540 (C5) | The first look: how much Board AI may do |
| [`answer.html`](answer.html), [`answer.md`](answer.md) | #541 (C6a) | An answer of Board AI in the chat |

## Build a ticket from it

1. Open the page of your ticket in a browser. It needs no server, no build and no network. The bar goes through the states, plays each move at normal and at one tenth speed, and changes the look, the width and the motion. Under the state stand its words, its data, its keys and its moves with their times.
2. `<screen>.html?state=<id>` opens one state, for example `question.html?state=question.card.answering`. More: `&theme=dark`, `&width=390`, `&before=1` (the screen as it is today), `&bar=0` (the part alone, to compare with).
3. `<screen>.md` has, for each part, the exact values as names, what a screen reader says, and which field of the data each text comes from. `tokens.css` says what a name is worth.
4. `states.json` is the list: filter it by `tickets` to get what your ticket has to build.

**What wins.** For look, words and motion the pages win over the general boards. For server times, limits, states, rights and data the ticket wins over the pages. A difference that somebody chose stands under "Decided here" in `<screen>.md`.

**What is only of these pages:** the bar and the list under the state; the window around a part (only as much as is needed to see where it stands); the free room under a small window or a message. The list under a state has the moves of that state. A control that is not in it still works when another state of the same part plays it: it does the same, and the bar says from which state that is. For a control that no state plays, a line says so. Typing in a field is played from the bar. A window stands at the top of the page here; in the app it is in the middle of the window. The classes `is-hover`, `is-pressed` and `is-focus` stand for `:hover`, `:active` and `:focus-visible`, and `[data-w='390']` and `[data-w='820']` for media queries up to 600 px and up to 1100 px.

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

## The pages of Board AI

They are drawn as their boards show them (`design/board-ai/README.md`): `.home.is-ai`, with the names `--ai-*` in `tokens.css`. Their parts are in `boardai.js` (`AI.*`) and `boardai.css`; what they share with the other pages comes from `parts.js` and `parts.css`.

- A coloured card (orange: needs your yes; green: done; blue: what an AI says; yellow: a question about the plan or the log) keeps its colour in the dark look, and so does what lies on it (`.is-paper`).
- The character stands in the head at 1280 and 820 px in front of its rings, and small above the tabs at 390. `boardai_work`, `_ask`, `_done`, `_rest` and `_stuck` say how the page is; the character is never the only sign of it.
- What stands on a page of the app (the line on a ticket, the chip, the note, the chat) keeps the app’s look.
- The sample day is Wednesday 14 October 2026, 08:12 for the desk and 15:02 for the teams. Its tickets are invented and are the same on every page.
- The keys ↑ ↓ Y N U are named on the desk at 1280 only, and work at every width.
- Two columns are 7 to 5 parts of the width; from 1100 px down there is one, in the order of the page. Edge lengths, rings, the scene and the switch have their sizes in `boardai.css`, words and times of the moves in `states.json`, everything else in the tables of `<screen>.md`.
- The tables of states name a state by the last part of its id: `normal` under "Part: desk.page" is `desk.page.normal`.
- Tickets that the day of Home has too (`design/home/home-snapshot.json`) keep their title from there. The others (KAN-164 to KAN-176, for example) are invented here; on the older pages a number can be another example.
- A card in colour is paper: a menu, a field or a button on it is light in the dark look too. The line of a menu that is chosen has a tick and bold words.

### Which ticket builds what

| Ticket | Builds | Where it stands until #540 (C5) |
|---|---|---|
| #535 (C1) | The look and the round: `desk.panel.*` about the round, `desk.found.kinds`, “How often” and “What it looks for” (`desk.panel.schedule`, and the parts of `aisettings.page` that name it) | The Board health panel |
| #536 (C2) | Suggestions and what was done: `suggestion.*`, `desk.ask.*`, `desk.done.*`, `desk.panel.suggestion` and its answers, “How much it may do” (`desk.panel.settings`, `aisettings.may.*`) | The Board health panel |
| #537 (C3) | Asking a team: `team.ticket`, `suggestion.open.team_blocked` and `.restart`, their rows in `desk.ask.kinds`, `desk.panel.teams`, `desk.panel.team_rows` | The ticket, and the Board health panel |
| #538 (C4a) | `log.page`, `log.entry`: the filter bar and the left column, and `log.page.before_c4b` as a whole | A tab “Log” on the page of the AI team, without the head of Board AI, as `log.page.before_c4b` shows it |
| #539 (C4b) | `log.check`: the right column of the log; `aisettings.log` | On the same tab |
| #540 (C5) | `desk.*`, `firstlook.*`, `aisettings.*`, `log.*`, `team.talk`: the page with its head, its four tabs and the parts above moved into it | |
| #541 (C6a) | `answer.*` | The chat of the app |
| #542 (C6b) | `requests.*`, `answer.chat.request`, `aisettings.page.day_off`, `desk.note.request` | |

A state with two tickets is built in two steps: the first one builds the part, #540 the page around it. Who tests the first ticket compares only the part. In `log.*` that is the filter bar and the left column for #538, and the right column too for #539.

The link “How I asked” on a ticket (`team.ticket.*`) leads to `team.talk`, so it comes with #540; #537 leaves it out.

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
| `boardai.css`, `boardai.js` | The parts that only the pages of Board AI have |
| `player.css`, `player.js` | The bar, and what plays a move |
| `check.mjs`, `check-page.mjs` | The check, and what it runs inside the page |
| `states.js` | `states.json` for a page without a server. Made by the check |
| `fonts/` | The two typefaces of the app and the heading type of the team’s pages (Bricolage Grotesque), with their licences, so that a page measures the same on every computer |

A row of `states.json`: `id` is `<screen>.<part>.<state>`; `tickets` who builds it; `enters_by`, `leaves_by`; `data` the fields it depends on; `words` the texts, separated by ` | `, which the check looks for on the page; `keyboard`; `moves`. A move has `to`, `start` (what starts it), `changes`, `meanwhile` (what can be done while it plays), `interrupted`, `reduced`. A change has the `part` (the element with this `data-el`), `on` (`from`: it plays on the state that is left; `to`: on the one that is reached), `property`, `from`, `to`, `ms`, `delay`, `curve`. A move plays first all its changes `on: from`, then those `on: to`. `runs` is what goes on moving while the state is shown. `opens: true` marks a state the page can open in (the board was already so when the person came), so no move has to lead there. `motion` is the text of the moves, made by the check.

A state that nothing leaves has `leaves_by: ["none: <the rule>"]` and `moves: []`.

## Check it

    node design/detail/check.mjs            # everything, about two minutes
    node design/detail/check.mjs --write    # after a change: makes states.js, the texts of the moves and the tables again
    node --test design/detail/check.test.mjs    # that the check finds each kind of fault

It needs Playwright with Chromium (`NODE_PATH=$(npm root -g)` when it is installed for the whole computer). It takes a picture of every state into `shots/`, which is not committed: `<id>.png` (1280 px, light), `<id>.390.png`, `<id>.dark.png`.

It fails when an id is there twice or `tickets` is empty; a state has no picture, cannot be reached from a state that a page opens in, or cannot be left for another one; a move has no start, end, time or reduced form, or does not end in the state it names; `leaves_by` does not name the start and the state of each move; a ring turns that `runs` does not name; the release and its tickets are not those of the two tables of #494; a page uses a colour, size or time without a name (a share such as `width: 40%` needs none; what a script puts together, such as `style.setProperty`, is not read, and a text that looks like one, “500ms” or `'#812'` alone in quotes, is taken for one); a text is outside its box, on another text, cut to less than 60 px, broken in the middle of a word, or under 4.5:1 (3:1 from 24 px); after a click or a key nothing has the focus (a move whose control is not drawn in its state is played without this check, and of the keyboard text only the first part is read: that something is marked, not that it is the right thing); a click area is under 44 px at 390 or 820 px; a word of `states.json` is not on the page; or a table of `<screen>.md` is not that of the page.

## Add a screen

1. Write its rows into `states.json` and its parts into `kinds.json`. Go through all seventeen kinds.
2. Copy a page. Draw each state with the functions of `parts.js`; a new part that two screens use goes there. Name what moves with `data-el`, what belongs in the value table with `data-v`, its field with `data-f`, and where a click leads with `data-to`.
3. Add the screen to `SCREENS` in `check.mjs`, then run it with `--write`.
4. Write "Decided here" and "Before and after" at the top of `<screen>.md`.
