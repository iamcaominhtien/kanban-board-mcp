# Canvas

[#246](https://github.com/iamcaominhtien/kanban-board-mcp/issues/246). Design:
[`design/screens/canvas.md`](../../design/screens/canvas.md) (source `design/source/Canvas.dc.html`). Version 3.17.0.
The editor, editing by hand and viewing were redesigned by [#374](https://github.com/iamcaominhtien/kanban-board-mcp/issues/374):
[`design/screens/canvas-redesign.md`](../../design/screens/canvas-redesign.md).

A **canvas** is the third drawing object, next to [Sketch](sketch-tool.md) and Diagram: design **frames** (HTML pages,
pictures, Sketches, Diagrams) sit side by side on one large plane, with notes, arrows and labels. It appears wherever
Sketch and Diagram appear, and can be a Docs page of its own. It was built the way Sketch was: one object, stored as
attachments of its owner, one markdown line in the text, the same buttons and slash entries, the same save, draft and
conflict behaviour.

## The five questions of section M, answered

| Question | Decision |
|---|---|
| **Name.** "Board" clashes with the Board view. | The screens say **frame** (and "board" nowhere a person reads). Ids, files and code keep `board` (`b_…`, `boards`), because it is text only. |
| **Both forms in v1?** | **Both.** An inline canvas is an attachment of its owner; a canvas can also be a Docs page (`docs_page.kind = 'canvas'`, layers icon in the tree, **Docs › New page › Canvas**). **Move to Docs** turns the first into the second without changing the id, so every text that embeds it keeps showing it. |
| **History of a page that embeds a canvas.** | **Always the latest**, as the design's cheaper option says. A text never freezes a canvas; the canvas has its own history (versions). |
| **Limits.** | **5 MB per frame**, and the lock is released after **10 idle minutes**. The first version also capped frames, pages, canvas size, notes, arrows and labels; 5.7.0 removed those caps, so do not bring them back. |
| **HTML boards.** | **A folder**: `index.html` (or the page you name) with its CSS, pictures and fonts, shown as an open web page (scripts and CDN links run). A ZIP of a built page works. |

## What is stored

Everything of one canvas is inside the uploads folder (so a backup of the data folder carries it):

```
uploads/canvases/cv_8f3a1c2d/
  canvas.json                    the plane: page tabs, boards, notes, arrows, labels (the "one file")
  overview.png                   an outline picture of the first page tab, written on every save (exports use it)
  boards/b_0a1b2c3d/r2/…         the files of one revision of a frame's content; revisions are never rewritten
  boards/b_0a1b2c3d/r2.json      who saved that revision, when and how (the frame's earlier versions)
```

The tables (migration `b8c9d0e1f2a3`): `canvas` (owner, `rev`, latest `version`), `canvas_version` (a frozen copy of
`canvas.json` per version), `canvas_thread` / `canvas_comment` (comments, same shape as Docs comments),
and `docs_page.kind`. (The `canvas_proposal` table and its entity are left from the proposals of AI v1; nothing reads or writes them now.)

### `canvas.json` (format `kanban-canvas`, version 1)

```json
{
  "format": "kanban-canvas", "version": 1,
  "pages":  [{ "id": "p_…", "name": "Sign in", "rev": 3 }],
  "boards": [{ "id": "b_…", "page": "p_…", "name": "Sign in", "kind": "html|image|sketch|diagram|empty",
               "x": 0, "y": 0, "w": 1280, "h": 800, "order": 0, "ref": null, "rev": 5,
               "content": { "rev": 2, "entry": "index.html", "files": [{"path": "index.html", "bytes": 1234}],
                            "bytes": 1234, "skipped": [], "title": "Sign in", "by": "user" } }],
  "notes":  [{ "id": "n_…", "page": "p_…", "x": 0, "y": 0, "w": 160, "h": 100, "text": "", "color": "yellow", "by": "HM", "rev": 5 }],
  "arrows": [{ "id": "a_…", "page": "p_…", "from": "b_…", "to": "n_…", "label": "", "rev": 5 }],
  "labels": [{ "id": "t_…", "page": "p_…", "x": 0, "y": 0, "text": "Step 2", "size": 20, "rev": 5 }],
  "deleted": [{ "id": "d_…", "kind": "board|page", "item": {…}, "by": "user", "at": "…",
                "boards": [], "notes": [], "arrows": [], "labels": [] }]
}
```

`deleted` is "Recently deleted": each frame or page tab a save removed, with what left with it. Reads of the canvas,
its ZIP, its versions, a copy and the MCP tools leave it out. Naming a deleted frame or tab again in a save without a
`rev` (Undo) brings it back with its content. An arrow comes back once both of its ends are there: until then it waits
with the deleted frame it joins, also an arrow drawn to a frame somebody else had just deleted. Restoring a version lists
the frames and page tabs the version does not have. What was deleted before this list existed is not in it.

A frame also carries `ai_saved_by` (the AI that saved what it shows) and `ai_changed: {before_rev}` (an AI saved over a
person's work and nobody has looked yet).

A **sketch** or **diagram** frame has `ref` (`sk_…` / `dg_…`) and no `content`: it shows the *latest version* of that
object, so editing the Sketch elsewhere changes the frame. `order` is the list Present and the viewer step through; by
default (all in step with the plane) it is reading order, left to right then top to bottom.

## The markdown line

```
![Login redesign](canvas:cv_8f3a1c2d)            the whole canvas, current page tab (a card)
![Wrong password](canvas:cv_8f3a1c2d#b_0a1b2c3d)  one frame
![Sign in flow](canvas:cv_8f3a1c2d#p_0a1b2c3d)    one page tab
[Login redesign](canvas:cv_8f3a1c2d)              "link only": a chip in the sentence
```

The image form on its own line is a card (Edit, Download, View full size, Copy link on hover; a **⋯** menu with Move to
Docs, Save as copy, Remove from text). **View full size** opens [Present](#present-and-links-between-frames). A deleted frame falls back to the whole canvas with a note; a canvas that is gone
shows "Canvas not found" with the alt text. In an export (`docs` Export) the card becomes
`![Name](/uploads/canvases/cv_…/overview.png)` and a chip becomes its text. A ticket's attachment strip lists a canvas
as its overview picture.

It is read by `MarkdownRenderer`, `DocsMarkdown`, the WYSIWYG editor (`canvasBlockElement`, with **Show…** for whole
canvas / one frame / link only), and the Docs editor (`Canvas` TipTap node, `/canvas`, a toolbar button).

## API (`server/crates/kb-draw/src/api/canvases/`)

Errors use the Docs error shape `{detail: {code, message, …}}`. Viewers (and strangers) can read; anything that changes
needs the member role (`403 read_only`). **Access is the owner's**: the project is resolved from the ticket, page or idea
(a comment still being written passes `project_id`). There is no public link.

| Route | Purpose |
|---|---|
| `POST /canvases` · `POST /canvases/pages` | Create for an owner (`start: blank \| none`), or a Docs page of kind canvas. |
| `GET /canvases?owner_kind&owner_id` · `GET /canvases/{id}` | List an owner's canvases · the canvas with its file, locks and counts. |
| `PATCH /canvases/{id}` | **Save the plane, merged per item.** Body `{base_rev, upsert: {pages, boards, notes, arrows, labels}, remove, force, checkpoint, name, note, title}`. |
| `DELETE /canvases/{id}` · `POST …/restore` · `POST …/copy` · `POST …/move-to-docs` | Unlink, bring back, save a copy, give it a Docs page. |
| `GET …/deleted` · `POST …/deleted/{entry}/restore` | "Recently deleted": list it, bring one frame or page tab back (with its page tab, if that is deleted too). |
| `POST …/boards` · `POST …/import` · `POST …/boards/{b}/duplicate` · `POST …/boards/{b}/replace` | Add a frame (files, picture, `ref`, empty), make frames from files / a ZIP, copy, replace the content. |
| `GET/PUT …/boards/{b}/source` · `…/content` | The text files of an HTML frame; save a new source (needs the lock). |
| `POST …/boards/{b}/files` | Put one picture beside the page of an HTML frame (multipart `file`, `base_content_rev`; `page` writes the page of an empty frame along with it; each `keep` names an added picture still in use, others may go when room is short). Needs the frame free or held by you. |
| `POST/DELETE …/boards/{b}/lock` · `POST …/heartbeat` | Take, release, keep a lock. |
| `GET …/boards/{b}/r/{rev}/{path}` | A file of a frame, served with the locking policy below. `…/snapshot.png`, `…/overview.png`: outline pictures. |
| `GET …/download?board_id&version` | ZIP of every frame with `canvas.json`, or of one frame. |
| `GET/POST …/versions` · `GET/PATCH …/versions/{n}` · `POST …/versions/{n}/restore` · `GET …/compare?a&b` · `GET …/boards/{b}/source-diff` | History. |
| `GET …/boards/{b}/earlier` · `POST …/earlier/{rev}/restore` · `DELETE …/boards/{b}/ai-notice` | Earlier versions of one frame, bring one back, dismiss "AI changed this frame". |
| `GET/PUT …/design-system` · `GET …/design-system.css`, `.js` | Shared styles and components. A `PUT` replaces the sections it names (`source_canvas_id`, `tokens`, `shared_css`, `components`) and keeps the others. A `PUT` with a stale `base_rev` answers `409 design_system_changed`. |
| `GET/POST …/threads` · `POST /canvases/threads/{id}/replies · resolve · reopen` · `PATCH/DELETE /canvases/comments/{id}` | Comments. |

### Layout changes merge per item

Every item carries `rev`, the canvas revision it was last changed in. A save names the `rev` of each item it changes;
the server applies an item only when it still has that `rev`. So two people can arrange at once (different items never
conflict, and no one is asked anything), and only the **same frame or note changed by both** answers
`409 canvas_conflict` with `conflicts: [ids]`, the author and time. The editor then shows the card of the design (Save as
copy, Load theirs; **Replace theirs** is `force`). A save that fails (offline) keeps a draft in `localStorage`
(`kanban-canvas-draft:<id>`) and retries on its own. Leaving the
editor (Back, a reload, a closed tab) before a change is saved writes the same draft and sends the change. An item
typed over a form somebody else has replaced keeps the revision it was typed on, through undo and reloads, so the save
is refused and the person is asked. The top bar says **Saved**, **Saving…** or **Kept on this computer**.

**Undo** (`ui/src/components/canvas/edit/history.ts`) is one history of steps, each holding only the items it changed, so
another person's change (and adding a frame, or renaming the canvas) keeps it. A step whose item was changed since asks
first: **Keep their change** (the step is dropped) or **Undo anyway**, which takes back only the fields that step
changed. A hand edit inside a frame is a step of the same history (page text before and after); a save in the code view is
not. Undoing a hand edit in a frame that is not open loads its page first.

### Locks

One lock per frame, **only while its content is open for changing** (the code view, or a frame edited in place, from the
first edit until it is left). Moving, resizing, notes,
arrows and comments need no lock. In memory with a time limit (`canvas_locks.rs`): ends on Save, Cancel, leaving the
frame, closing the editor, or **10 idle minutes** (the code view warns after 9, then lets the lock go and keeps the text;
a frame edited in place saves and lets go). A frame
somebody else holds answers `423 board_locked` with the holder; it shows an "… is editing" ribbon, cannot be opened or
deleted, and says who when somebody tries. A lost lock of the code view leaves
the source as a draft with **Save as new board** / **Copy my source**. A draft whose frame has changed since it was typed
is offered when the editor opens, or at the first change if the frame moved on while the editor sat there (use it, or the
newer frame); nothing is written over until the person picks. A restore waits while somebody else holds a frame
and lets go of your own. **An AI member never takes a lock** (it has no route that does). The same person in two tabs
holds the same lock: the second save is refused (`409 board_conflict`, `latest_author` being who wrote the content) and
the editor asks which one to keep. An empty frame has no content revision; the editor sends `0`, so this holds there too.

### Versions of the whole canvas

On **Done**, on **restore** (first of the canvas as it is, unless the latest version already holds it, then of what was
restored), and **every 10 minutes of change** (the plane or a frame's content) for a canvas that is a Docs page; a new
canvas and a copy start with one. A version holds a frozen copy of `canvas.json`; frame content is never overwritten (a
revision folder per change), so any version can be looked at, compared and restored. **Restoring makes a new version**;
nothing is lost. What was deleted stays in "Recently deleted".

**History** is a right panel (opening it saves first). Picking a version shows it on the plane, read only. An editor can
**Restore this version** (asked first; the message after it has **Undo**), **Name…** it, **Compare** it with the one
before (the two frames side by side, a list of the frames that changed, were added or removed, and **Open code view** for
the source diff) and **Download ZIP**. A restore waits while somebody else holds a frame, names them, and lets go of your
own locks.

### Earlier versions of one frame, and AI changes

History restores the whole canvas. **Earlier versions of this frame** (in the menu of a frame with a page, or an empty
one; `canvases/earlier.rs`) lists the revisions of that frame only: **Now**, a person's edits (saves no more than 10
minutes apart are one entry), **Before you edited by hand**, **Changed by AI** and **Added**, each with a preview.
**Bring back this version** saves it as a new revision of that frame, changes no other, and offers **Undo**. It is refused
while somebody else holds the frame or when the frame changed meanwhile. Revisions saved before this list existed show
what the stored versions say about them.

When an AI saves over content that a person saved last, a notice under the frame says **AI changed this frame**, for
people who may edit. **See the earlier one** puts the two side by side: **Bring back my version** (or the other person's),
**Keep what is here now**, **All earlier versions**. **Dismiss** and **Keep what is here now** end the notice, and so
does any save by a person or a restore from History; closing the comparison without choosing keeps it. A frame that an AI saved also carries the AI's name on the plane.

### Deleting and bringing back

Deleting frames shows a message with **Undo**; deleting a page tab that holds something asks first. Both go to
**Recently deleted** in the left panel (editors only), which says who deleted each and when. **Bring back** returns a frame
or a page tab with its content, comments, and the arrows, notes and labels that left with it; a frame whose place is now
taken goes to a free spot nearby. A note, label or arrow deleted on its own is not listed (Undo brings it back).

## HTML frames: open web pages

A frame runs like an HTML file opened in a browser tab: scripts, event handlers, forms, pop-ups, CDN libraries (React, Tailwind,
icon sets), web fonts and outside images all work, so a mockup can be clicked through and a prototype can have logic.

* **Nothing is removed on the way in.** `canvas_html.rs` only reads a page (outline and title for AI and the
  thumbnail). Files are stored exactly as given; `.js`, `.mjs`, `.json`, `.wasm`, audio and video files are kept too. Only
  file types outside the list are skipped (reported as `skipped`).
* **No policy when served.** `api/canvases/` sends the files with `X-Content-Type-Options: nosniff` and CORS for fonts, and
  no `Content-Security-Policy` and no `sandbox`.
* **No `sandbox` on the iframe** of a running frame: in the editor, Present, History, the source editor's live preview,
  the before / after of an AI change and Preview of an HTML file. In the plane a frame is a picture the canvas can move
  (`pointer-events: none`); **Try it** (in the frame's menu, key `I`) lets the page take clicks and keys in the editor (a
  "Trying it … Stop" chip; Esc ends it). In Present the frame always takes them.

**Trust.** This is a local-first app with no sign-in, so a script in a frame can call the board's own API like any page on its
origin (read, change or delete tickets). Open a ZIP or HTML file from someone else only if you trust it. Exports (PNG, PDF)
still draw a static copy without scripts.

## Limits and their errors

| Limit | Error |
|---|---|
| 5 MB per frame (all its files) | `413 board_too_large` (names the size, the limit and what to do) |
| Frame width at least 320 (clamped at 50,000) | clamped |

## AI

AI v2: an AI team reads and writes a canvas through the Docs MCP tools of its run, like a person with the member role. There is
no proposal step, no "Ask AI" job on the canvas and no approval layer.

* **An AI team saves the new files of a frame at once.** `docs_write(canvas_update, canvas_id, board_id, path [, note])` takes a
  folder of files for one HTML frame and the frame changes straight away. It makes no version of the canvas of its own (on a
  Docs page canvas the 10-minute version can be made by it); what was there is in the frame's
  [earlier versions](#earlier-versions-of-one-frame-and-ai-changes). A frame a person is editing is locked: the error names
  them and the team tries again later.
* **AI is told to keep `data-kb-*` attributes**, `data-kb-link` among them, and how to link frames with it.
* **AI comments** go under the team's own name (`docs_write(canvas_comment, ...)`) and never resolve a person's thread
  (`403 ai_cannot_resolve`).
* **MCP: no new tool.** Five actions of the Docs tools: `docs_read(canvases)`, `docs_read(canvas, canvas_id [, board_id,
  path])` (frames, notes, arrows, labels, comments, locks; with `board_id` a frame's source or, with `path`, its files written to a
  folder), `docs_write(canvas_create, path [, owner_kind, owner_id, title | canvas_id])` (a new canvas, or frames added to one,
  from a folder: a sub-folder with an `.html` page per frame, optional `frame.json` `{"name", "size"}`; every frame is checked
  before anything is created), `docs_write(canvas_comment, canvas_id, body [, board_id, at, thread_id])` and
  `docs_write(canvas_update, canvas_id, board_id, path [, note])`. An AI run may only touch canvases of its own project. A
  folder an AI run names must not be the computer's root, the home folder or one of its dot-folders; files in dot-folders,
  `node_modules` and key or secret-named files are left out.

## Design quality of what an AI writes

An AI that writes frames is told how to design them, not only how to deliver them. The guide is one text, `GUIDE` in
`kb-draw/src/canvas_design.rs` (`text/canvas_design_guide.md`, about 17,000 characters, sections 0 to 11). It is given whole to every Claude Code run of an AI team that has a designer, PM or BA role
(as its `canvas-design` skill, `kb-ai-know/src/board_skills.rs`, `CRAFT_ROLES`) and to any other MCP agent through `docs_read(design_guide)` (it is
not in the MCP server instructions: Claude Code keeps only their first 10,000 characters), and `.claude/skills/canvas-design/SKILL.md` for Claude Code is the same text with a header: a test fails if the file and
the constant differ, so there is one source to edit. It borrows its shape from the Design skill used for artifacts. The process: **context first** (the product's own
screens, brand, code; match its vocabulary), a **direction** named and kept (purpose, tone, the one memorable thing; 2 to 4
genuinely different low-fi options with their tradeoffs when it is still open), **real content** (no lorem ipsum, no
invented facts, `[YOUR PRICE]` placeholders, nothing added unasked), **tokens first** (tinted neutrals, a dominant colour,
spacing, radius and type scales) reused by every frame, layout and hierarchy (one primary action, gap-based flex or grid,
44 px targets), built to be used (real buttons, links and labelled inputs, inline SVG icons, no fake status bar, every state
drawn), contrast and access, things to avoid (gradient washes, left-border cards, sameness from one brief to the next),
"a small change stays small", and a check before sending (squint test, everything from the scale, holds at 390, 820 and
1280 px). The skill adds one round of questions for a person who can answer; headless runs decide and
state assumptions in a line. `kb-draw/tests/test_visual_tools_267.rs` checks that the skill file and the guide match.

## Comment pins on a page

A pin on a frame stores `x` and `y` (0..1 of the frame) and, when the frame was drawn live, an **anchor**
(`canvas_thread.anchor`, JSON `{sel, text, ox, oy, w}`): the CSS selector of the element under the pin (its id, a stable
attribute or the path by tag and position), a short piece of its visible text, where inside the element (`ox`, `oy`) and the
frame width at the time. Frames are same-origin, so the editor and Present look the element up in the loaded page
(`pinAnchor.ts`: selector first, then the smallest element holding the text) and draw the pin there; a change of width
(the Size menu, Present's Desktop / Tablet / Phone switch) moves the pin with its element. A pin whose element is gone,
uses `x` and `y`. The server only checks and stores the anchor
(`canvas_comments::clean_anchor`); an AI gives `at` (a CSS selector, or `text=Add task`), and the pin then sits on that element
as soon as a person's browser draws the page.

## The editor

Full window over the page (`CanvasEditor`), or inside Docs for a canvas page.

* **Top bar:** the name, where it belongs, whether it is saved (or **View only**), Undo, Redo, the light / dark look,
  **History**, **Comments**, **Present**, **⋯** (Save a copy, Download, Code view, Shared styles, Keyboard shortcuts, Copy
  link to canvas, a Workspace tab or its own window, Move to Docs) and **Done**. A Docs page saves as it goes and has
  **Share** (copies the markdown link) instead of Done; a viewer has **Close**.
* **Left panel:** Pages, Frames (find, drag to set the order), Layers (of the open or selected frame) and **Recently
  deleted**. It stands open in a window of 1600 px or more (1100 px of canvas in a Docs page); narrower, it folds to a rail
  of icons whose lists open over the plane. It can be hidden (**Show panel** brings it back). Viewers have no Layers and no
  Recently deleted.
* **Right panel:** one of **Properties**, **Comments**, **Shared styles** or **History**; Properties and Shared styles are
  for editors. Properties opens by itself with a selection when the canvas is at least 900 px wide; narrower, a **Show
  panel** button does. Hiding the panel is remembered.
* **Bottom:** the tool bar (Insert `/`, Select V, Hand H, Frame B, Text T, Note N, Arrow A, Comment C), the map (bottom
  left, M) and zoom 10% to 400% with Fit (bottom right); on a narrow plane the map and zoom sit above the tool bar. Inside
  a frame the tools for the plane step aside.

The top bar never wraps: as it gets narrower, words and the page button give way before controls. **F** (focus) hides the
top bar and both panels. **Shift D** switches the look of the editor, never of a frame, and is kept on the computer. Frames
are drawn live at every zoom (since 5.7.0); only those off screen are left out. Every page tab keeps its own position and
zoom for each person (`localStorage`). The keys are listed under **?**.

A **phone** (a window up to 760 px) opens a canvas read only in Present, one frame at a time, with sheets for pages and
comments and the line "Read only on a phone. Edit on a computer." A **tablet** gets the editor, with larger targets for a
finger.

### Escape

It takes away one thing at a time, the nearest first: a drag; an open menu, the insert list or a message that waits; Try
it; a comment being written (asked first when it has words); an arrow being drawn; a tool other than Select; a comment card
on the plane; inside a frame, the selection goes to what holds it, then nothing is selected, then you are out of the frame;
an old version being looked at; a list opened from the rail; the right panel (History, a thread, Comments or Shared
styles); focus mode; the selection on the plane; last the editor itself (never a Docs page or a Workspace tab). While words
are typed, Escape ends the typing. A dialog closes itself first.

## Changing a frame on the canvas

Double click a frame (or **Enter**, or **Open** in its menu) to go into it (editors only; a frame somebody else holds says
who instead): the plane zooms to it (at least 40%), the other
frames are dimmed, and what is drawn is an **edit copy** of the running page (`edit/editCopy.ts`: scripts inert, animations
held still) in an iframe that takes no clicks. The overlay is `edit/FrameEditor.tsx`. Every change is written into the page's
text by byte range (`edit/source.ts`) and shown in the copy without loading it again (`edit/session.ts`), so nothing else in
the file changes and Undo gives back the same bytes.

* **Select:** a click takes the smallest thing under the pointer, **Ctrl click** what lies under it (a drag moves what is selected,
  also under something else), **Tab** the next one,
  **Escape** what holds it (see [Escape](#escape)). **All frames**, a click on the empty plane, selecting something else or
  another page leave the frame; leaving saves and lets go of the lock.
* **Words:** double click or **Enter**. Typing goes into an invisible text field of the editor (`edit/TextBox.tsx`), which draws
  the caret and the selection over the copy. **Enter** ends it, **Shift Enter** makes a new line (in a paragraph, Enter does).
* **Move:** a thing in a row, column or grid changes place there or goes into another box; a line or a box shows where. **Move
  freely** (part menu, **Shift M**) places it exactly where it is dropped, with guides; it holds on to the left, the right or the
  centre, whichever third it was put in, so it stays on a narrower screen (`edit/place.ts`). **In line** puts it back.
* **Size:** eight handles; at the full width of its box it becomes "Fills the width". `edit/resize.ts` tries the size and adds a
  declaration only when something stood in its way.
* **Insert** (the green button, or **/**): a list of 15 elements, and the canvas's components, to click, search or drag from
  (`edit/elements.ts`, `shell/InsertPanel.tsx`). A click puts it in the selected box, else after the selected part, else at the end of the frame
  (`edit/landing.ts`); never inside a sentence, a list, a table, a button or a label. The foot of the list names the place. Each
  element carries its whole look itself, so it means the same in any page.
* **Properties** (`props/`) opens by itself with one thing selected: a frame, a note, a label, an arrow, or parts of the open
  frame. In a canvas under 900 px wide a "Show panel" button opens it. Each field writes the page through `PartsApi`
  (`edit/parts.ts`) and is one undo step. A value set here is written on the element, so only what is selected changes.
  * When a shared style gave the old value, "Change all N like this" is offered. It changes the shared style and takes the
    element's own value away again, as one `SharedStep`. N counts every frame of the canvas (`edit/cascade.ts` reads which
    declaration wins).
  * A value the frame's own rules beat is said, with "Use my value" (`!important`); one that cannot win is taken back.
  * A look (colour, size, space) of a part the frame draws itself goes in the frame's own rule block, so the frame keeps
    running and nothing is asked. Changing its words or its place asks first, as before.
* **Layers** (`shell/LayersTree.tsx`, `edit/tree.ts`) lists what the open or selected frame holds. What it sets is in the page:
  `data-kb-name`, `data-kb-hidden` (with `display: none`), `data-kb-locked` (the canvas passes it by; the list still selects it)
  and `data-kb-group` on a box made with Group.
* **Arranging** (`edit/arrange.ts`): a freely placed part gets another place; one in line keeps its place in the page and moves
  by the space around it. **Copy** (`edit/clipboard.ts`) remembers how each element looked, and pasting into another frame
  writes on it what that frame would make different.
* **An empty frame** opens as an empty page and offers "Blank" or a "Sign in" layout. Its page is written with the first change.
* **Pictures** are chosen, dropped or pasted, and saved as files of the frame in `added-pictures/`, never inside the page text.
  Undo keeps working because the editor names every picture that its history still speaks of; the server drops the others only
  when room is short. A picture that does not get in says why and leaves no step behind,
  whatever was done since. Leaving waits for one on its way
  (or leaves it out, when asked to), and stays when it is refused; one that was given up is in no undo or redo.
  While one is on its way its box carries `data-kb-coming`, by which the box is found again in every undo step.
  Going to another page of the app gives it up: a note there says so, and the page is saved without its box.
* **A frame an earlier editor changed** (`<style data-kb-edits>`): its rules move onto their elements with the first change, as a
  step of its own.
* **A frame that draws itself** is asked about before the first change (`edit/rules.ts`). **Edit** saves the page as it looks now
  as a new version of the same frame (scripts out, drawings as pictures); "Before you edited by hand" stays in its earlier
  versions. **Size is the exception:** it asks nothing and the frame keeps running. The size is a rule in a
  `<style data-kb-sizes>` block of the page, which finds the part by its place each time it is drawn (`edit/sizes.ts`). If the
  frame later draws other things in front of the part, the rule can meet another one.
  A list the page's script put in another order is asked about too before its order is changed.
* **Too big:** when the page as it looks would pass the limit of a frame, the person is told to ask AI. So are they when a drawing
  of the frame holds a picture from another site, which a browser lets nobody read; what is written in such a frame can be changed.
* **The page runs once more, out of sight,** each time a frame is entered and after another person's change to it: the edit copy is
  taken from that run. A page that sends something when it loads sends it then too.
* **Saving:** 30 seconds after the last change, at least every 2 minutes, and before Done, Present, export, history, copy,
  restore and closing (`edit/frameSaver.ts`, `edit/frameStore.ts`). A draft stays in `localStorage`
  (`kanban-canvas-hand:…`, apart from the code view's, which only "Save to canvas" sends) until the server has it; it also
  holds words that are still being typed. The lock is taken when typing or a drag begins and
  let go when the frame is left or after 10 idle minutes. Somebody else's newer version is shown at once, but never in the middle
  of typing or a drag, nor over a change that is not saved: saving that change asks whose to keep. Changes that never
  reached the server are told about when the canvas is opened again.

The **code view** (**E**) shows the text beside a preview (**Split** or **Code**); its visual mode is gone. A frame that is
a Sketch or a Diagram opens in its own editor, and a double click on a picture only zooms to it.

## Components and shared styles

The **Shared styles** tab holds the canvas's colours, text styles and components (raw tokens and code under **Advanced**).
A canvas can take them from another canvas (**Use styles from another canvas**), and **Show styles as frames** makes a page
that shows them all. Changing a shared colour changes every use of it. A save made from an old revision is refused: the
editor asks **Keep mine** or **Use theirs**, and closing that question keeps the change unsaved and asks again at the next
save.

* **Save as component** (a part's menu, or the tab) keeps the selected part as self-contained markup, its hover, focus and
  press rules included (`edit/component.ts`, `edit/states.ts`). The selection becomes its first copy. A selection too long
  for the server is refused.
* A **copy** is ordinary markup marked with `data-kb-component`, inserted from the tab or the Insert list and edited like
  anything else.
* **Update copies** (asked first) gives every copy the look of the selected one, or the component's new look. The words,
  links and pictures a person changed on a copy stay; a copy with no place for them is left as it is, and the app says so.
  A hover, focus or press rule the component already has stays when the selected frame says nothing about it.
  An update that was put off (somebody else saved first) and is made later leaves the copies changed or added since, and
  says so (the component's hover, focus and press rules still reach them); it is dropped when the component, or the copy
  its look came from, changed in between.
* **Deleting** a component leaves its copies as ordinary elements. A component from another canvas is changed there; here
  **Update copies** brings the copies that lack its new look up to date.

## Present and links between frames

**Present** is the one way to view a canvas (`present/`). It opens from the top bar or **P** (at the selected frame, else
the first), **Present from here** in a frame's menu, an embed (**View full size**, or a click on the card), and a viewer's
double click on a frame. It saves first when opened from the editor. It steps through every frame of every page in order
(arrows, Space, Page Up / Down); frames are live. It has a page menu, **All frames** (G), a strip of small frames, sizes and
Rotate for responsive frames, a device outline, zoom and fit, notes, focus (F), the frame's open and resolved comments, new
comments (pin, element, box, drawing), and **Open canvas** for editors.

**Links** make a prototype: with an element of an open frame selected, **Properties → When clicked → Go to frame** picks any
other frame, also on another page. The link is an attribute of the frame's own page (`data-kb-link="b_…"`), so it travels
with saves, copies, downloads and AI updates. The editor marks the links of the open frame and draws an arrow from the
selected one. In Present a click goes there; **Backspace** or **Back** returns, until you move on by hand. A link whose
frame was deleted says by whom and when, and the Properties tab offers **Bring it back** or **Remove link**; deleting frames
says how many links now lead nowhere. A web link in a frame opens a new tab.

## Where it differs from the design

* **Frames, not boards**, in the words of the screens (decision 1).
* **Snapshots and overview pictures are outlines, not screenshots.** There is no browser on the server, so the picture shown
  where no live page can be drawn and written for an export (`overview.png`, `snapshot.png`) is a wireframe drawn from the page's outline
  (headings, text, buttons, fields) and from the plane (`canvas_png.rs`). The editor's
  **Download** in a frame's menu (and in the top bar's **⋯** menu) draws the real page in the browser (`boardCapture.ts`): the page
  is loaded in a hidden frame at the frame's size, so what is drawn is the page after its scripts ran. **Files** (ZIP),
  **Image** (PNG, 2x), **SVG** (the page laid out inside an SVG `foreignObject` with its styles, fonts and pictures embedded;
  a browser shows it exactly, a vector editor may not; scripts, handlers, frames and `javascript:` links are taken out so
  the file is safe to open on its own) and **GIF** (only for a page whose CSS or Web Animations animate: the animations are
  stepped at 15 frames a second for up to 6 seconds and drawn at up to 2x (at most 1280 px wide), with one shared palette
  chosen from frames across the animation and an ordered dither for gradients and soft shadows, looping when an animation repeats; an animation
  driven by a script timer cannot be stepped and is not recorded). Fonts and pictures from another website are embedded only
  when that site allows it. **Copy as picture** copies the PNG; **PDF** opens the browser's print dialog with one frame per
  page. Uses `html-to-image` and `gifenc` (both MIT).
* **Grouping frames on the plane is not built.** **Ctrl G** groups elements inside a frame; on the plane there are duplicate,
  snapping and multi-select.
* **Copy link** copies the markdown link (`[Name](canvas:cv_…#b_…)`), which is what a text takes; there is no app URL
  scheme to open a canvas at a frame from outside the app.
* **Create ticket** from a comment thread creates the ticket in the canvas's project with a link back to the frame.
* `.sketch` and `.drawio` files dropped on the plane are turned into a Sketch / Diagram by the editor (flattened in the
  browser, or opened in the Diagram editor to check) and a frame then points at it; the server's import takes HTML, pictures
  and ZIPs.
* Present needs a person at the keys; handing it to a remote presenter is not designed (as in the design).

## Not built

* Real-time editing and live cursors (out of scope in v1).
* Free drawing and a shape library (that is Sketch and Diagram).
* `canvas_update` for picture, Sketch and Diagram frames (they have their own editors); it changes HTML frames only.
* A frame's own comments are kept when the frame is deleted but are only shown in the Comments tab.

## Known limits (found in review, left as they are)

* A delete carries no revision: someone who removes a note or frame they last saw removes it even if another person edited it
  since. (A stale *move* of a frame that was deleted is a conflict; a frame or page tab somebody is editing cannot be removed:
  `423`.)
* Writes of one canvas are serialised in this process (`canvases::serial`); a second server process would need a database lock.

## Tests

* `server/crates/kb-draw/tests/`: `test_canvases.rs`, `canvas_service.rs` and `canvas_routes.rs` (the routes and services),
  `test_canvas_deleted.rs` (Recently deleted, older-revision saves, restore), `test_earlier.rs` (earlier versions and the AI
  mark), `test_design_system.rs` (stale shared styles), and the `canvas*_golden.rs` files.
* `server/crates/kb-mcp/tests/test_canvas_gaps.rs` (MCP canvas cases) and `server/crates/kb-docs/tests/canvas_docs_hook.rs`
  (canvas pages in Docs).
* `ui/src/components/canvas/**/*.test.ts(x)`: the plane and the merge, the edit engine (`edit/`), the panels (`shell/`,
  `props/`), Present, the safety screens and the editor.
* `server/e2e/scenarios/`: `29-canvas`, `47-canvas-hand-edit`, `47b-canvas-properties`, `47c-canvas-components`,
  `47d-canvas-links`.
