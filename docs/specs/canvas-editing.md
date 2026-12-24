# Canvas: editing real frames by hand (spike, gh-375)

## In short

**Go on**, with one thing to watch: on very large frames, adding or moving something can take slightly over a tenth of a second in Firefox and Safari's engine. A frame can stay one HTML page and still be edited by hand: the edit lands in the page itself and everything else in it stays exactly as it was.

What the person would lose:

- **Parts a page makes while it runs** (a chart it draws, a 3D picture, most app-like mock-ups): changing such a part keeps the frame as it looks at that moment. It no longer moves and its buttons stop working. Words written directly in the same page can still be changed with nothing lost.
- **Frames that finish their look on opening** (shared components, styling added on the fly): nothing is lost; while editing you see them as they looked when you started.
- **All other frames**: nothing.

![A chart page and a 3D drawing before and after being kept as they look](canvas-editing/converted.png)

![A heading edited in place, old hand edits moved, and one component used twice](canvas-editing/edited.png)

Nothing in the app changes yet. The code is a trial in `ui/src/components/canvas/edit/`; no shipped screen uses it.

## How to run the checks

From the repository root, after `cd ui && npm ci`:

```bash
cd ui && npx vitest run src/components/canvas/edit      # checks 1 to 3
cd .. && NODE_PATH="$(npm root -g)" node ui/src/components/canvas/edit/spike/run.mjs --browser chromium   # checks 4 to 11
```

Playwright is the installed copy, found the way `server/e2e/run.mjs` finds it; nothing is downloaded and nothing is fetched from the network. `--out <folder>` keeps the pictures. `.github/workflows/canvas-spike.yml` runs all of it in Firefox and WebKit.

## Results

| Check | What it asks | Chromium |
|---|---|---|
| 1 | An operation changes only its own range | pass |
| 2 | A live edit gives the page that reloading gives (9 static fixtures, all five operations; 30 changes in a row on 5 of them; jsdom) | pass |
| 3 | 50 changes, 50 undos, 50 redos return the same bytes (5 fixtures) | pass |
| 4 | Every fixture gets a label; each non-static one says why | pass |
| 5 | No page script or handler runs while selecting, dragging, typing | pass |
| 6 | Static and runtime-styled frames look the same in edit mode (limit 0.5%) | pass, 0.000% |
| 7 | Selection boxes within 1 px at 50%, 100%, 200% | pass, worst 0.78 px |
| 8 | Reorder in row, column, wrapped row, grid; detach within 1 px | pass, detach 0.00 px; resizing by any corner keeps the far corner (0.00 px) |
| 9 | Dragging under 16 ms (95th percentile), commit under 100 ms | pass, dragging 0.4 ms; commits 6 to 48 ms |
| 10 | Old `data-kb-edits` rules moved onto elements look the same | pass, 0.000% |
| 11 | Converted script-rendered frames look as before (limit 1%) and restore | pass, 0.000%, the 3D drawing included |

**Firefox 155 and WebKit 26.6** (the "Canvas editing spike" jobs on the pull request): checks 1 to 11 pass in both. Two things to know:

- **Speed is close to the limit on large frames.** Adding, moving or removing on the 3,872-element page took 44 to 78 ms in the last run, but 101 to 125 ms in some earlier runs on slower test machines. Decide before A3 whether that is acceptable; if not, A3 has to avoid reading the whole page again.
- **Firefox needs a virtual screen to draw 3D on a test machine**; without it the 3D check refuses to pass.

Check 9 ran on `AiTeam.dc.html` (3,872 elements, 4 x Intel Xeon 2.30 GHz). "Dragging" counts the script, style and layout work of one pointer move, not the browser's painting. The page is read once when the frame is entered (not counted). Changing a style or words then needs no second reading (about 7 ms); adding, moving or removing something reads the page again (30 to 50 ms here), so those grow with the page.

The run blocks every address outside this machine, so fonts the copies ask Google for are not loaded; pictures use the machine's own fonts. On a machine without Playwright: `npm install -g playwright@1.63.0 && npx playwright install --with-deps chromium`.

## Labels

| Fixture | Label | Differs with scripts off |
|---|---|---|
| `Canvas.dc.html`, `AiTeam.dc.html`, `TicketCard.dc.html` | static | 0% |
| `foundations.html`, `states.html` | static | 0% |
| `multi-file/index.html`, `malformed.html`, `kb-edits.html`, `responsive.html` | static | 0% |
| `tailwind-cdn.html` | runtime-styled | 89.8% |
| `ds-components.html` | runtime-styled | 11.7% |
| `react-cdn.html` | script-rendered | 0.7% |
| `webgl.html` | script-rendered | 69.3% |
| `mixed.html` | script-rendered | 3.9% |
| `react-components.html` | script-rendered | 11.8% |

All match the ticket's table. One caveat on the copies: the `.dc.html` files and `foundations.html` load a `./support.js` that is not in the repository, so their own script never runs here (the page reports `DCLogic is not defined`). "static" is what they measure without it; a frame that has its runtime could measure differently.

## The rule for asking

The editor asks (open question 1) when the thing clicked **is not written in the page as it is seen**. For the clicked element, compared with the same element in the page's text:

1. it is not in the text at all (anything a script made, with or without words), or a script made a copy of a written element;
2. a script changed its words or its own `style` (inside a drawing, any attribute), or painted on it (a `canvas`); a class a script adds does not count, it is added again after the edit;
3. it was written empty and a script filled it (`<div id="chart">`).

Otherwise the change goes into the page's text and the effects stay. No pictures are compared: it needs the running page and its text. Run on every clickable element of every fixture: it never asks on static and runtime-styled frames and asks on each script-rendered one. On `mixed.html` it does not ask for the heading and does for the chart and its bars; after the heading was changed in place, the reloaded page still drew its chart and answered clicks.

The frame is labelled script-rendered when this finds something made, rewritten, painted or redrawn that can be seen; a class or style set on a written box does not count. A chart made of bars or shapes without words is covered.

It cannot see a script that reads a written element **later** and overwrites it (on a timer or a click). The edit is then saved and the script paints over it. A4/A5 should keep Undo at hand; there is no cheap way to detect this ahead of time.

## Dragging and resizing: custom handles, not `moveable`

`moveable` 0.53.0 (MIT, last release December 2023, 246 KB minified, 78 KB gzipped, 25 packages) was tried over a locked frame shown at 200%:

- aimed at the element inside the frame, its box came out at half the size and in the wrong place (it does not count the frame's scale);
- aimed at a stand-in box in the editor's own page, it worked.

These numbers come from a trial by hand; no script for it is kept. So it needs the same stand-in and coordinate mapping that custom handles need, and what is left for it to do (eight handles and a drag) is about 100 lines in `spike/harness.ts`, which keeps the far side still but does not yet hold proportions. Chosen: custom handles. Snapping guides (A5) are the one thing it would have given for free.

## Can a selection become a component?

Yes. Each run of text becomes a named slot; the structure and styles are shared.

```html
<!-- selection -->
<div class="note"><b>Monday</b><p>Plan the week</p></div>
<!-- component ds-note -->
<div class="note"><b><slot name="t1">Monday</slot></b><p><slot name="t2">Plan the week</slot></p></div>
<!-- two copies -->
<ds-note><span slot="t1">Monday</span><span slot="t2">Plan the week</span></ds-note>
<ds-note><span slot="t1">Friday</span><span slot="t2">Ship it</span></ds-note>
```

What can differ per copy: the words, and whatever the component is written to take from outside (a CSS variable, an attribute read by `:host([...])`). What cannot: its structure and inner styles. The page's own rules do not reach inside a component, so A8 has to carry the rules the selection needs into the component; `toComponent` takes them as an argument and does not work them out. Words inside a `<style>`, drawing, list option or text box cannot become slots and stay the same in every copy.

## For the next pieces

- **Edit copy:** the running page written down once (`freeze.ts`): scripts made inert, event attributes removed, animations held still (one that repeats for ever may stop at a moment where the element is faint or not visible), component content as declarative shadow DOM, canvases as pictures. Shown in `<iframe sandbox="allow-same-origin">`.
- **Undo** restores the page text exactly; the edit copy goes back with it (`applyTracked` in `live.ts` returns the way back). Only a step the copy on screen does not know is shown by making the copy again from the text (and a frame that is not static then runs once more).
- **A size on a part a script draws** is a rule in a `<style data-kb-sizes>` block that finds the part by its place (`sizes.ts`), so the frame keeps running. Tried first on a block that is remade at every click and moved by a script: it kept moving and counting at the new size.
- **Ids** are a position in the text. After adding, moving or removing, each change says which old id is which new one; never count the live page.
- **A page without a written `<body>`** (a bare fragment) has no top level to add to; A6 has to write one.
- **Dragging** reorders a flex or grid child only where screen order follows the page (also reversed rows). With `order`, a grid area or `wrap-reverse` it shifts the item instead. A link or bold word becomes a box of its own before it can be moved or sized.
- **Converted frames** keep their design-system components because the server adds that script again; opened as a bare file with scripts off, those components are unstyled.
- **Typing** comes from a multi-line input in the editor's page, not `contenteditable` in the frame: the frame stays deaf in every browser, and an input method (Vietnamese) finishes a word before it is taken. Tried with simulated input only, not with a real input method.
- **Old edits:** a declaration that a `:hover` rule also sets stays in the block. Moved inline as `!important` it would silently switch the hover off.
- **`!important`:** `importantOverride` names the rule that would still win over a new value; A7 has to show it.
- **Mixed text** (`<b>`, `<a>`): `setText` changes one run of text; it refuses to replace an element that holds others.
- **Refused changes:** where the parser would rearrange the page (a block inside `<p>`, badly nested tags), the operation is refused and the file is left alone.
- **Criterion 6 is loose on very tall pages:** 0.5% of a 17,000 px frame could hide a missing button. The run measured 0.000%.
