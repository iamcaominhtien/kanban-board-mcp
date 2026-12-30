# Home and lock screen: the approved design

The 70 boards the owner approved for the desktop Home, the lock screen, the AI characters and the self-driving team. They were copied from the [design canvas](https://claude.ai/artifact/B3jiFjnoEL9erRN7QYRHj2) (private to the owner; version `1798314564-acae`) so that each later ticket can point to a file. Nothing in the app uses these files yet.

Paths in this file that start with `../` are relative to this folder; commands run from the root of the repository. Tickets B1 and B4 (#501, #506) are part of #485.

- A board's **source** is `../source/<Name>.dc.html`. Open it in a browser: `../source/support.js` runs it without the canvas. Fonts come from Google Fonts, so without a network the text uses a system font.
- A board's **picture** is `../images/home/<Name>.webp`, at twice the board's size. It is for comparing by eye; build from the source.
- A board asks the canvas for its characters and paintings (`/_blob/<id>`). `support.js` swaps in the still frames of `../images/home/art/`; the browser may log those first requests as failed.
- Its row in `../MANIFEST.json` holds the title, the size, the canvas version and the sha256 of both.
- `node design/home/check.mjs` checks that all three agree for all 70 boards. `node --test design/home/check.test.mjs` tests that script.

**Truth for Home:** `HaFull`. **Truth for Home with characters:** `AutoHome`. Where another board differs from these two, these win. Where the two differ from each other (a running card has brush dashes in `HaFull` and `Step 2 of 6` in `AutoHome`), `AutoHome` wins once characters are on.

**One conflict to settle:** `LkNames` and `LkEdit` show the lock screen's default as the board with ticket titles; the settings board `HaSet` shows `Numbers only`. Follow `LkNames` and `LkEdit`, and ask the owner before shipping the settings, because it decides whether titles can be read on a locked computer.

## Pages, in this order

The names are the pages of the canvas. The page `home_looks` is history (three looks that were not all taken) and is not here.

### 1. `home_widgets`

| Board | Shows |
|---|---|
| `WidgetKit` | Every widget before any layout, with its sizes and states, and what each colour means |

### 2. `home_layouts`

| Board | Shows |
|---|---|
| `LayoutShelf` | Layout 1, Shelf: widgets on the land, the sky open |
| `LayoutSide` | Layout 2, Column: widgets on the left |
| `LayoutQuiet` | Layout 3, One line: mostly the painting |
| `LayoutLock` | The lock screen, view only |
| `Shelf169`, `Shelf219`, `Shelf916` | The shelf on 16:9 (12 squares wide), 21:9 (16) and upright 9:16 (6) |

### 3. `home_board`

| Board | Shows |
|---|---|
| `HomeActive` | Home with "Board and shelf", to try. Its picture is the same as `HaFull`'s |
| `BoardRules` | How the board fills the screen: card sizes, which cards show, clicks and projects |
| `HaFull` | 1. Board and shelf, the default: **the truth for Home** |
| `HaBoard`, `HaShelf`, `HaTurn`, `HaSide`, `HaPic` | The other ready layouts: Board, Shelf, Your turn, Side, Picture |
| `HaMenu` | The Layouts menu |
| `HaWish` | A wish to AI, shown as a preview |
| `HaSet` | Settings, from the gear |
| `Ha60` | A busy project: 60 tickets, 23 shown |
| `HaEmpty` | Nothing changed in the period |
| `Ha169`, `Ha219`, `Ha916` | 16:9 with 60 tickets, 21:9, and upright |

### 4. `home_add`

| Board | Shows |
|---|---|
| `WgTry` | **The widget gallery**, to try: press Add, or drag a widget down |
| `WgAll` | One category of the gallery |
| `WgNone` | The gallery when a search finds nothing |
| `WgFree` | Arrange, after a widget was taken off |
| `WgRow` | A third row of widgets: the board makes room |

### 5. `home_lock`

| Board | Shows |
|---|---|
| `LkEdit` | Choosing what the lock screen shows, to try |
| `LkNames`, `LkBoard` | The board with ticket titles (the default), and with titles hidden |
| `LkNums` | Numbers only |
| `LkRest` | Nobody is working |
| `Lk169`, `Lk219`, `Lk916` | 16:9, 21:9 and upright |

### 6. `home_paintings`

`PtKit` shows the same widgets in seven paintings: The Starry Night (the boards above), Impression, Sunrise, Water Lilies, The Magpie, Sunflowers, Snowy city and Woman in the Garden. Sizes, places and words stay; only the paint and drawings change. For each of the other six there is a Home, a lock screen with the board and a lock screen with numbers:

| Painting | Boards |
|---|---|
| Impression, Sunrise | `PtSuHome`, `PtSuLock`, `PtSuNums` |
| Water Lilies | `PtLiHome`, `PtLiLock`, `PtLiNums` |
| The Magpie | `PtMgHome`, `PtMgLock`, `PtMgNums` |
| Sunflowers | `PtFlHome`, `PtFlLock`, `PtFlNums` |
| Snowy city | `PtCiHome`, `PtCiLock`, `PtCiNums` |
| Woman in the Garden | `PtGaHome`, `PtGaLock`, `PtGaNums` |

### 7. `home_cast`

| Board | Shows |
|---|---|
| `CastMeet` | The characters: twelve roles, their teams, five states, sizes, and when they move |

### 8. `home_call`

| Board | Shows |
|---|---|
| `CallTry` | AI calls you; answer them one by one (to try) |
| `CallApps` | Over another app, it comes to the edge |
| `CallTab` | After 20 seconds, a small tab at the edge |
| `CallLock` | On the lock screen: who waits, and for what |
| `CallRules` | When AI wants you: three levels and the order of one call |

### 9. `home_auto`

| Board | Shows |
|---|---|
| `AutoWhy` | Why the team is weak today |
| `AutoFlow` | How a team drives itself |
| `AutoTicket` | A ticket anyone can build from |
| `AutoRules` | What AI may do without you |
| `AutoGoal` | Making the goal clear before anything is planned |
| `AutoRelease` | The release ticket |
| `AutoHome` | Home while the team drives itself: **the truth for Home with characters** |
| `AutoLock` | The lock screen at the same moment |

## The grid

All widgets fit one grid: **a square is 140 px and the gap is 14 px**, so any set closes into a clean block. Sizes are written as columns × rows (`2 × 1`). The number of squares follows the screen, not the painting. The board takes whole squares of the same grid; a card is half a square high or a whole one, and nothing scrolls on Home.

## Colours

The same four meanings in every painting (`WidgetKit`). The exact paint differs from painting to painting; see `PtKit` and `build/boards/themes.py`.

| Colour | Means |
|---|---|
| Warm (orange) | Needs you |
| Blue | Work going on |
| Green | Done, ready, or help |
| Cream and night | Facts, cost, computer |

The boards also use these, here in The Starry Night:

| Colour | Means |
|---|---|
| Yellow, a second warm colour | A lighter "needs you": a review asked of you, a question that can wait, something ready to read (`CallRules`, `CallLock`). In "Day so far" it is time a team waited for you. Water Lilies uses pink for review cards, Impression, Sunrise apricot |
| Lavender | A running ticket of your own Claude Code (`HaFull`). `AutoHome` also paints "Review round 1" lavender; no board says why |
| Pink-red | A failed ticket (`WidgetKit`) |
| Pale blue | A ticket that is not moving: quiet, or waiting for you (with an orange line) (`WidgetKit`). Also the widgets Waiting on someone and Tokens this week |

## Words of each state

Words on the boards use sample data; `…` stands for what changes.

**A ticket that is worked on** (`WidgetKit`): the team, `2 of 6, 31 min`, the title, then one line:

| State | Line |
|---|---|
| Working | what it is doing: `Running cargo test` |
| Waits for you | `Waits for your answer` |
| Your own Claude Code, with hooks on | `Editing docs/filters.md` |
| Quiet | `No step for 25 min` |
| Failed | the reason: `Tests did not start` |
| Finished | `Finished, now in Review` |

**A card on the board** (`BoardRules`): `KAN-140, Waits for your answer`; `KAN-145, Running cargo test`; `KAN-156, asks for your review`. The key is shown only on a half-square card whose title is short (at most 27 characters); with all projects shown, every half-square card says the key and the project instead (`HaFull`). A column heading with more tickets than fit says `5 of 18`.

**Other words on some boards:** the lock screen says `Working` instead of the step, and `Changed yesterday`, `Finished today` or `KAN-131, finished 2 days ago` (`LkBoard`, `LkNames`). Cards with characters say `Step 4 of 6`, `Review round 1`, `In the release` (`AutoHome`). `CallLock` says `Waits for you`.

**A character** (`CastMeet`): At work, Needs you, Set aside, Just finished, Resting.

**How loud a question is** (`CallRules`): Stops the work, Can wait, News.

## Words of each empty widget

"Source only" means the picture shows the widget with data; the words are in the board's source and appear when the board is in that state.

| Where | Words | Board |
|---|---|---|
| Your turn 2 × 2, no question waits | `Next up`, then `0` `to answer` and `2` `done today` | `HaFull`, source only |
| Your turn 3 × 1 | `Next up` and `2` `done today` | `HaFull`, source only |
| Your turn 1 × 1 | `0` `to answer` | `HaFull`, source only |
| Calls, all answered | `0`, `Nobody waits for you` | `CallTry`, source only |
| A column with no ticket | Only its heading, with `0` (`Testing`) | `HaFull` |
| A widget that does not fit, on the lock screen settings | `No room` | `LkEdit`, source only |
| Board, nothing in the period | `Nothing changed in 7 days`, `4 older tickets in Notes.`, buttons `Show all` and `New ticket`; `1 waits in Kanban Redesign` when another project waits | `HaEmpty` |
| Widget gallery, search finds nothing | `No widget matches “calendar”`, `Try a word such as review, tokens or people.`, button `Show all again` | `WgNone` |
| Suggested layout, nothing to answer | `Nothing is waiting for your answer.` | `HaMenu`, source only |
| Lock screen, nobody working | `Nobody is working`, `Nothing waits for you`, `next run at 08:00` | `LkRest` |
| Placing a widget with no space | `No room there`, `No room for that size`, `No room left for 2 × 2 squares. Take a widget off first.` | `HaFull`, source only |

The boards draw no empty state for the other widgets. A ticket that needs one says so and asks, rather than inventing words.

## Other files here

| Path | What |
|---|---|
| `home-snapshot.json`, `home-snapshot-60.json` | Sample answers for the Home data (ticket B4). All names and numbers are made up |
| `boards.mjs` | The 70 board names by page |
| `export.mjs` | Renders pictures again: `node design/home/export.mjs <Name> ...`, then `node design/home/check.mjs --write`. Name the boards you changed: with no name all 70 are rendered, and some come out with slightly different bytes each time. Needs Playwright on `NODE_PATH` and a network for the fonts |
| `check.mjs`, `check.test.mjs` | The check and its tests |
| `check.mjs --assets`, `assets.mjs`, `assets.test.mjs` | The check of the files Home ships, `ui/src/home/assets/`: sizes, frame counts, weight (44 MB at most), the team-colour parts and the contrast of the letters. Needs Playwright on `NODE_PATH` |
| `characters/` | How the characters are rendered, and a page that shows all of them: its `README.md` |
| `fonts.mjs` | Writes `ui/src/home/assets/fonts/` from the npm packages of the boards' fonts |
| `build/` | Scripts from the design hand-over, **for reference only**, see below |

## What the app ships

`ui/src/home/assets/` (nothing uses it yet):

| Folder | What |
|---|---|
| `characters/` | For each of 15 roles and 5 states an `art` and a `mask` sheet (`characters/README.md`) |
| `paintings/` | Each painting of Home as one still for each of 16:10, 16:9, 21:9 and 9:16, what moves in it (below) and a small preview in `previews/` |
| `fonts/` | The fonts of the boards with their licences; `fonts.css` declares them under the names the boards use |

### `paintings/<painting>.json`

The stills never move. Up to six sprite strips are laid over them (The Starry Night has five kinds of star and the moon). `strips` gives
each file and the size of its square frames; a strip is one row of `loop.frames` frames, `loop.ms` each.
`ratios.<ratio>.places` says where each strip goes on that still, as `x`, `y` (top left corner) and `size`
in pixels of the still; a strip is used in many places. `x` and `y` can be negative, for a star at the edge.

For whoever builds the Home screen:

- Put the still and its strips in one box of the still's own ratio and give each place in percent of that box
  (`left: x / width`, `top: y / height`, `width: size / width`), then scale and clip the box as a whole
  (`overflow: hidden`). For a screen of another ratio, cover it with the nearest still.
- All places of one strip show the same frame. A different start for each place (`animation-delay`) breaks
  the unison, and then a place does not start on frame 0.
- Frame 0 is what the still shows there, apart from the short sparkle rays of some stars. With reduced motion,
  show the still alone.
- Whoever imports `fonts/fonts.css` must also ship the `fonts/LICENSE-*.txt` files and `NOTICE` with the app:
  the fonts' licence asks for it, and a bundler does not copy them by itself.

The stills were rendered with code that is not in this repository (`NOTICE`).

### `build/`

None of these is run here: they expect their own working folders, Blender or the full painting scans, and not every file they read is in this folder. The large painting files are left out; `ui/src/home/assets/` has them in the form the app ships.

| Files | What they did |
|---|---|
| `boards/kit2.py`, `wk.py`, `hb.py`, `hc.py`, `lk.py`, `build2.py`, `mkjs.py` | Wrote the boards: widgets, the board, the gallery, the lock screen |
| `boards/themes.py`, `pt.py` | **The colour tables and drawings of each painting**, and the boards made from them |
| `boards/cast.json`, `names50.json` | The canvas id and the name of each character still |
| `boards/bodypatch.py`, `tagpatch.py`, `small.py` | One-off edits and small pictures |
| `characters/vox6.py`, `rec.py`, `pack.py`, `check.py`, `border.py`, `contrast.py`, `sheetlib.py` | Rendered the voxel characters (Blender), coloured them by team, packed and checked the animations |
| `city/scene.py`, `post.py`, `post2.py`, `fr.halos.json` | Built the snowy city |
| `garden/build.py`, `garden.js`, `garden.html`, `render.js` | Took "Woman in the Garden" apart into brush strokes and animated it |
