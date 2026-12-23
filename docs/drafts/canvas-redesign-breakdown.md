# Canvas redesign: breakdown (approved 2026-12-22)

Source: [canvas-redesign-plan.md](canvas-redesign-plan.md) (what was asked and agreed, in Vietnamese). Tickets are GitHub issues; the story issue holds the approved plan. Story: gh-374; pieces A1 to A10: gh-375 to gh-385; Story B: gh-386.

**Words used here**

- **Frame:** one HTML page on the canvas plane. The screen says "frame"; code and data say `board`.
- **Plane:** the large surface the frames sit on.
- **Edit copy:** the version of a frame that the editor shows while you edit it, as opposed to the live page.
- **Static frame:** looks the same with its scripts switched off.
- **Runtime-styled frame:** its content is in the source, but scripts add its styles or draw its custom elements.
- **Script-rendered frame:** content you see is created by script and is not in the source.

## Shape

- **Story A: redo the Canvas.** A story because the parts merge separately: each needs its own pull request and waits for the one before.
- **Story B: a new design skill set and pattern library.** Starts after Story A is merged. Created now as one issue with its outline and split after its own research, because what Canvas offers at the end of Story A decides what the skills can use.

## Product rule: the user's view

- The person using Canvas is not expected to know how a frame is built. No screen, button or message uses "React", "script", "HTML", "source", "static copy", "CSS", "token", "revision", "lock" (except the Lock action on a layer), "class", "CDN" or an error code. Exceptions: the code view, an "Advanced" area for technical controls, and file type names in import and export.
- They never choose a kind of frame or a technique. They click a thing and change it.
- When something will be lost, one plain sentence says what the person will see, before it happens, and the way back.
- Every piece from A3 on checks that each label and message it shows follows this rule.

## For shipping

- **Order:** A1, A2, A3, A3b, then A4 to A10, one at a time (most pieces change `ui/src/components/canvas/CanvasEditor.tsx`).
- **Story branch base:** `.claude/settings.json` on branch `claude/affectionate-mendel-0c3mzs` sets auto-compaction at 60% of the session's auto-compact window. Until that commit is on `main`, create the story branch from this branch (or cherry-pick the commit), so every child session gets it.
- **Spike gate (after A1):** if check 1, 2, 3, 5, 7, 8 or 11 fails, the run stops and reports, and A3 onward are re-planned. If check 6 fails for runtime-styled frames, the run stops and asks in terms of what the person loses, for example: "More frames would stop moving when edited by hand. Accept, or look for another way?"
- **Browser gate (before A3):** a GitHub Actions job runs the spike in Firefox and WebKit on the pull request; the user is told only the result and runs nothing. A failure is reported and decided before A3. A2 does not wait, so a late failure of check 5 can affect an approved design.
- **Design gates (in A2):** the run stops twice, first for the user to pick a style, then for the user to approve the design after watching the video. No code piece (A3 onward) starts before the approval.
- **Roles:** from piece A4 on, each child session is opened with the model and effort the user chose (2026-12-23); earlier pieces took those of the session that opened them. Its helpers keep the kit's own defaults. At most two tester rounds.
- **Minute limit per piece:** 180 (a stop limit, not an estimate).
- **User's answers (2026-12-22):** children merge into the story branch only, never into `main` by the run; children run in cloud sessions; reject the result, even with every criterion passing, if it has many bugs, still looks ugly, is still hard to use by hand, or breaks what works today. The user chose "Create and ship" on 2026-12-22.
- **Two looks (user, 2026-12-22):** the user picked styles A and B. The Canvas has a light look (B, "Giấy sáng") and a dark look (A, "Studio đêm"), with a switch on the Canvas to change at any time to rest the eyes. The choice is remembered on this computer; the first time it is light. It changes the editor around the frames, never the frames. A2 draws both, A4 builds the switch, every piece from A4 on shows its controls correctly in both.
- **The approved design (user, 2026-12-23):** every code piece builds from the design canvas (page "Canvas redo (gh-376)" of https://claude.ai/artifact/B3jiFjnoEL9erRN7QYRHj2), opening each board's picture and HTML before writing it, plus `design/foundations/canvas-redesign-values.md`. Where the canvas and the prototype (`design/prototype/canvas/`) differ, the canvas wins; what no board draws comes from the prototype and is not dropped. The known differences are listed in the report on gh-376.
- **Responsive (user, 2026-12-23):** the editor is checked at 1920x1080, 1440x900, 1280x800, 1100 px and inside Docs; a phone (below 760 px) stays read only and a tablet keeps the editor, as today; what a person builds in a frame does not overflow at 390, 820 and 1440 wide. Each code ticket carries these as criteria.
- **CI (user, 2026-12-23):** a piece's pull request merges into the story branch without waiting for GitHub CI (30 to 45 minutes). The building session still runs the related tests, and a check that has already failed is fixed before the merge. The merge into `main` waits for CI.
- **Money:** none beyond the plan's normal usage. No paid services.
- **Allowed without asking:** commit, push, open pull requests, merge each child into the story branch when the merge gates hold. **Not allowed:** merge into `main`, publish a release, close an issue.
- **Open findings:** after the second tester round, a finding outside the written cases that is not severe is reported, not fixed. New severe behaviour the plan asks for is built as the safe choice and listed. Severe behaviour that already ships is left and listed.

## Open questions (each has a default)

1. **Some frames draw their content while they run.** The approved design (A2, 2026-12-23): changing the colour or size of such a part keeps it running and asks nothing; changing its text or moving it asks first. The A1 spike did not try keeping a colour or size change on a running part, so A5 tries that before building the rest, and stops and asks if it cannot be done. Default: the person clicks and edits as in any frame. The first time, one question: "If you edit this frame by hand, it stays as it looks now: its movement and buttons stop working for everyone. You can bring the old one back from the frame's menu, without the changes you make now." with "Edit" and "Cancel". The same frame changes; no second frame appears.
2. **Something you place freely, on a narrow screen.** Default: it stays near the left, right or centre as the screen gets narrower. You cannot set a separate position for phones yet.
3. **AI in Story A.** Default: AI works as it does today; nothing new.
4. **Old versions of a frame.** Default: they are never deleted, so the app uses more disk space over time. A10 reports how much.
5. **The video with at least 5 canvas designs of different complexity** belongs to Story B (default). Story A has its own video of building a screen by hand.
6. **AI changes a frame you edited by hand.** Default: the change applies at once, the frame says "AI changed this frame", and you can bring yours back from the frame's menu.

## Out of scope for Story A

New AI features; an animation timeline editor; two people editing at once; editing on a phone (read only stays); the design skills and pattern library (Story B).

## Escape and selection levels

Escape does the first of these that applies; A2 confirms the list, A4 and A5 build it.

| Order | If | Escape does |
|---|---|---|
| 1 | a drag or resize is in progress | cancels it |
| 2 | a menu, dialog or keys list is open | closes it |
| 3 | "Try it" is running, or a comment draft or rubber band exists | ends it |
| 4 | text is being edited | leaves text editing |
| 5 | a tool other than Select is active | returns to Select |
| 6 | an element is selected | selects its parent; from the root element, clears the selection |
| 7 | inside a frame with nothing selected | leaves the frame |
| 8 | a side panel is open | closes it |
| 9 | focus mode (F) is on | ends it |
| 10 | frames are selected on the plane | clears the selection |
| 11 | nothing of the above, full-window editor | closes the editor (not inside Docs or a Workspace tab) |

```mermaid
stateDiagram-v2
    Plane --> Frame: double click (zooms to 40% or more, frame goes live)
    Frame --> Element: click
    Element --> Text: double click on text
    Text --> Element: Esc
    Element --> Frame: Esc at the root element (nothing selected)
    Frame --> Plane: Esc
```

## Saving and locking

```mermaid
sequenceDiagram
    participant U as Person
    participant E as Editor
    participant S as Server
    U->>E: first edit in a frame
    E->>S: take the lock, start heartbeat
    U->>E: more edits (kept in a local draft)
    E->>S: save after 30 s idle, at least every 2 minutes, and before Done, Present, export, history, copy, restore and close
    Note over E: if the local draft cannot be stored, save at once
    U->>E: leave the frame, or 10 minutes idle
    E->>S: release the lock
```

## Story A: redo the Canvas

**Outcome:** a person can design a screen by hand on the canvas, with no code and no AI, in an interface they approved.

**Story criteria**

- The user approved the design (A2).
- The user, not a tester, starts from an empty frame and with no code and no AI builds a sign-in screen (heading, two inputs, button, image), moves and resizes each, and undoes every step back to empty.
- A video shows that journey on the merged build (A10).

**Story journeys** (run once on the integrated branch)

1. New canvas, empty frame, build a sign-in screen by hand, present it.
2. Open an AI-made frame, change a heading and the spacing of one card, reorder two cards, undo all.
3. Delete a frame by mistake, reload the page, and get it back from "Recently deleted".

---

### A1. Spike: edit real HTML frames directly

- **Why:** the redesign assumes HTML can stay the only storage and still be edited by hand. This proves or disproves it before anything is designed around it.
- **Where:** new folder `ui/src/components/canvas/edit/` (operations and tests), `edit/spike/` (fixtures and `run.mjs`), `.github/workflows/canvas-spike.yml` (new), `ui/.prettierignore` (add `src/components/canvas/edit/spike/fixtures`, or CI's `prettier --check` fails and reformatting would break the byte-exact tests), new `docs/specs/canvas-editing.md` (results). Read first: `SourceEditor.tsx` (current visual editing), `sourcePreview.ts`, `pinAnchor.ts`, `BoardFrame.tsx`, `server/crates/kb-draw/src/canvases/design_system.rs` (`render_js`: components are custom elements with a shadow root; `inject_into_html` adds their tags).
- **Approach to test:** parse the source with `parse5` (add it to `ui/package.json`; MIT); give elements ids only in the edit copy; write each change back by replacing the source range of that node, never by re-serialising the document. Build the edit copy by running the page once, freezing the styles and component content its scripts produced, then keeping scripts from running. Hit-test from an overlay in the parent page.
- **Fixtures** (in `edit/spike/fixtures/`, with the expected label):

  | Fixture | Expected |
  |---|---|
  | copies of `design/source/Canvas.dc.html`, `AiTeam.dc.html`, `TicketCard.dc.html` | static |
  | copies of `server/crates/kb-draw/assets/design_examples/foundations.html`, `states.html` | static |
  | `multi-file/index.html` with a CSS file; `malformed.html`; `kb-edits.html` (with `<style data-kb-edits>`); `responsive.html` | static |
  | `tailwind-cdn.html`; `ds-components.html` (canvas design-system components) | runtime-styled |
  | `react-cdn.html`; `webgl.html` (a 3D drawing); `mixed.html` (plain heading plus a chart drawn by script); `react-components.html` (script-built content with design-system components) | script-rendered |

  Rule: static if screenshots with scripts on and off match; otherwise script-rendered if a script makes visible text or a drawing (canvas, WebGL), else runtime-styled. Text that comes from a design-system component does not count. For a copied file the measured label wins over the table (record the difference); a written fixture must measure as the table says.
- **Steps**
  1. Add the fixtures. They load React and Tailwind from copies stored with the fixtures, not from the network; `webgl.html` draws a still picture; component fixtures get their design-system tags the way the server adds them. `run.mjs` loads Playwright as `server/e2e/run.mjs` does (`require` of the installed copy). See: all load.
  2. Write operations `setText`, `setStyle`, `insert`, `move`, `remove` over the source. See: unit tests pass.
  3. Label each fixture by the rule above. See: a table in the results.
  4. Try select, drag and resize over an overlay; compare the `moveable` library (MIT, last commit 2024) with custom handles; choose. See: choice and reason in the results.
  5. Answer: can a selection become a component, and what can differ per copy (for example its text)? See: the answer with an example.
  6. Write `run.mjs --browser chromium|firefox|webkit`, which prints pass or fail for each check below that needs a browser. Run the checks and record them.
  7. Convert the script-rendered fixtures to the page as drawn (A5 step 5) and restore them. Test whether clicking something already written in the page can be edited with the effects kept. Write the rule the editor uses to decide when to ask; run it as the editor would (no screenshot comparison) on every fixture. See: the rule gives the expected answer on each, and pictures before and after.
  8. Add a GitHub Actions workflow that runs `run.mjs` in Firefox and WebKit. See: the job passes or names the failing check.
- **Examples:** input `<h1 class="t">Sign in</h1>`, `setStyle(h1, color, #2e6f40)`; output `<h1 class="t" style="color: #2e6f40">Sign in</h1>`, every other byte unchanged.
- **Edge cases:** malformed HTML keeps its bytes outside the edited node; a page over 3,000 elements; text containing `<b>` or `<a>`; Vietnamese typed with an input method; a `!important` rule that would win over the new value is reported.
- **How a user will try it:** n/a, nothing ships. The user gets a few plain sentences with pictures on whether to go on.
- **Do not touch:** the shipped editor; the server.
- **Criteria** (checks 1 to 3: `cd ui && npx vitest run src/components/canvas/edit`; 4 to 11: `node ui/src/components/canvas/edit/spike/run.mjs --browser chromium`, all print `pass`)
  1. Minimal diff: each operation changes only the intended range.
  2. Same result: on static fixtures the DOM after a live edit equals the DOM after reloading the patched source.
  3. Undo: 50 random operations then 50 undos return the original bytes; 50 redos return the edited bytes.
  4. Every fixture gets a label; each non-static one shows a message saying why.
  5. No page script or handler runs in edit mode while select, drag and typing work.
  6. Static and runtime-styled fixtures look the same in edit mode as live (screenshot difference under 0.5% of pixels).
  7. Selection boxes are within 1 px of the element at 50%, 100% and 200% zoom, including scrolled and transformed parents.
  8. Reorder works in flex row, flex column, wrapped flex and grid; detach keeps the on-screen position within 1 px.
  9. On the largest fixture, dragging stays under 16 ms per frame (95th percentile) and a commit under 100 ms.
  10. A frame with old `data-kb-edits` looks the same after its rules are moved onto the elements.
  11. Each converted script-rendered fixture looks as before (under 1% of pixels differ, the 3D drawing included), keeps its component look, and restores to the original bytes.
  - Firefox and WebKit: see the browser gate under For shipping.
- **Links:** waits for nothing.

### A2. Design the new Canvas, whole, with a video

- **Why:** the user finds the current interface not efficient, not friendly and not good looking, and reviews the new one before it is built. The design is delivered once, complete.
- **Where:** new board(s) in the design artifact <https://claude.ai/artifact/B3jiFjnoEL9erRN7QYRHj2>, saying which sections of `Canvas.dc.html` they replace; then the export in `design/`. Read first: `canvas-redesign-plan.md`, `docs/specs/canvas-editing.md`, `docs/specs/canvas.md`, the two tables and diagrams above.
- **Steps**
  1. Research comparable editors and record sources; have the advisor challenge the direction; show 2 or 3 style tiles (a sheet of colours, type and a few controls). **Stop: the user picks one.** Done on 2026-12-22: A and B, with a switch between them.
  2. User flows and page map for: empty canvas, build a screen by hand, edit an AI-made frame, comment and review, present.
  3. Wireframes, then every screen, in both the light and the dark look, with every state of every control and element (resting, pointed at, pressed, selected, several selected, keyboard focus, dragging with its drop mark, resizing, typing, unavailable, open and closed, saving and saved), covering the controls of A3 to A9: shell; left panel (pages, frames, layers, recently deleted); right panel (properties, comments, design, history); insert tools and every element type of A6; context menu; empty, loading, error, locked, read-only states; the question of A5 step 5; "Earlier versions of this frame"; the "AI changed this frame" notice; the two-tab message; the "Undo anyway" or "Keep their change" question; full window, inside a Docs page, and a 1100 px window.
  4. A clickable prototype of the five flows, as a local HTML page.
  5. A walkthrough video of the prototype with Vietnamese narration, made with the `demo-video` skill pointed at the prototype served on localhost. The skill's rule that every scene must work in the shipped board does not apply here. Send the MP4 to the user in the chat session, not to a public issue.
  6. Change what the user asks. **Stop: the user approves.**
- **Examples:** the walkthrough shows "insert a button, drag it under the inputs, change its colour, undo".
- **Edge cases:** long names, Vietnamese text, 80 frames (there is no frame limit), several elements selected, a frame locked by an AI edit.
- **How a user will try it:** watches the video, clicks the prototype, comments on the artifact.
- **Do not touch:** product code. The user chose both styles with a switch (2026-12-22), so the dark plane stays in the dark look only.
- **Criteria**
  1. Every screen and state in step 3 is on the artifact; a checklist in the pull request names the board for each.
  2. The MP4 shows all five flows; a contact sheet of its frames is sent with it.
  3. Every label and message on the designs follows the product rule.
  4. The user says the design is approved.
  5. For each screen a table says, for every control and element, each state it can be in, what causes it and what happens next; colours, sizes, spacing and animation times are named values with one value per look, so that whoever builds a screen does not have to guess.
- **Links:** waits for A1.

### A3. Edit engine: operations, one undo history, safe deletes

- **Why:** today a deleted frame cannot be undone, and undo history is cleared by ordinary actions and by other people's saves.
- **Where:** `ui/src/components/canvas/edit/`, `useCanvasEditor.ts`, `docMerge.ts`, `PageMenu.tsx`, `ui/src/api/canvases.ts`, `server/crates/kb-draw/src/canvases/{save,boards,content}.rs`, `server/crates/kb-draw/src/api/canvases/mod.rs` (routes), `server/contract/golden/canvas_routes.json`.
- **Steps**
  1. Move A1's operations into a product module (`insert`, `move`, `setStyle`, `setText`, `wrap`, `remove`), each with its inverse.
  2. One history for plane and frame edits. Another person's change updates the items it touched and keeps the rest. If a kept step belongs to a frame that changed elsewhere, undo asks first: "Undo anyway" or "Keep their change".
  3. Deleted frames and pages go to a `deleted` list in `canvas.json` (the item, who, when, its notes, labels and arrows); ZIP export and MCP reads leave it out; frames deleted before this ships are not listed. Server routes list and restore them. Show "Undo" after a delete and a plain "Recently deleted" entry in the page menu (A4 moves it to the left panel).
  4. Save and lock as in the diagram above: build this saving logic in `edit/` and prove it with tests; `SourceEditor` keeps saving when asked, and A5 connects the logic to the canvas. Do not reload the frame being edited.
  5. Content saves trigger the same 10-minute version that plane saves do in a Docs canvas; Done makes a version; restoring a version first saves and leaves the open frame (today it returns 423 while you hold your own lock); it also saves the current state as a version first.
- **Examples:** delete a frame, wait 5 seconds, press Ctrl+Z: it is back with content, arrows and comments. Reload instead: it is in "Recently deleted".
- **Edge cases:** an AI update while the user holds the lock is refused with a message the AI can read; the same person in two tabs (today both get the lock: the second save must not overwrite silently; it says "You also changed this in another tab" with "Keep this one" or "Use the other"); somebody else holds a frame when a version is restored ("Someone is editing a frame. Try again when they finish."); closing the tab mid-edit restores the draft; restoring a frame when the canvas already has 60.
- **How a user will try it:** someone working while an AI edits the same canvas. Journeys: delete and undo; delete, reload, restore; rename the canvas then undo a move. Stuck or lost work: empty history, lost draft, silent overwrite, frame left locked. Kinds: API, UI, data, journey, neighbours, exploratory ("explore undo across two tabs to find lost or doubled items", 20 minutes); CLI n/a, no command changes. Only a person can judge: whether saving feels invisible. Frame editing is exercised through unit and API tests and the existing source editor; the on-canvas part is A5's.
- **Do not touch:** the interface layout (A4).
- **Criteria** (check: `cargo test -p kb-draw`, `cd ui && npx vitest run src/components/canvas`, `cd server/e2e && node run.mjs --target rust --only 29`, all pass with a new case for each)
  1. Delete then Ctrl+Z returns the frame or page with content, arrows and comments.
  2. After a delete and a page reload, "Recently deleted" restores the same.
  3. Adding a frame or renaming the canvas leaves earlier steps undoable.
  4. A test with two sessions: the second save is refused or asks; nothing is overwritten silently.
  5. Ten edits to one frame within a second make one new revision.
  6. A hand edit in a Docs canvas makes a version within 10 minutes; Done makes one; restoring while editing works.
  7. Present right after an edit shows the edit.
- **Links:** waits for A1 and A2.

### A3b. Earlier versions of one frame, and AI changes

- **Why:** History brings back the whole canvas, so a person cannot get back one frame; and an AI update replaces a person's hand edit without saying so.
- **Where:** `server/crates/kb-draw/src/canvases/{content,boards,versions}.rs`, `server/crates/kb-draw/src/api/canvases/mod.rs`, `server/crates/kb-mcp/src/operations/canvases.rs` and its tests, `ui/src/components/canvas/{CanvasEditor.tsx,EditorParts.tsx}` (the frame menu is the board menu in `EditorParts.tsx`; the AI chip is in `CanvasEditor.tsx`), `ui/src/api/canvases.ts`, the golden files.
- **Steps**
  1. With each content save, record beside the revision folder (not inside it) its time, who saved it, the main page and why. For older revisions use the folder's file time and the main page from stored versions or the current frame.
  2. "Earlier versions of this frame" in the frame menu: list, preview, bring back one frame only. Label the important entries "Before you edited by hand" and "Changed by AI"; group the others by editing session. Bringing one back saves a new revision, and is refused while someone else is editing the frame.
  3. An AI change to a frame a person last saved applies at once; the frame says "AI changed this frame" with a way to see and bring back the earlier one, and the AI's read says a person edited it. This notice replaces the existing AI chip (`aiSavedBy`). Creating a frame by AI also records the AI as the last to save it.
- **Examples:** bring back "Before you edited by hand": the movement is back, and the other frames did not change.
- **Edge cases:** a frame whose main page is not `index.html`; a folder left by a failed save is not listed; the frame was deleted.
- **How a user will try it:** someone who edited a frame by hand and wants the old one. Journeys: bring back one frame after a reload; see what the AI changed. Stuck: cannot tell which entry is the old one, other frames change too. Kinds: API, UI, data, journey, neighbours, exploratory ("explore many saves and AI updates to find entries that are wrong or missing", 20 minutes); CLI n/a. Only a person can judge: whether the list is understandable.
- **Do not touch:** History of the whole canvas.
- **Criteria** (check: `cargo test -p kb-draw -p kb-mcp`, vitest, e2e `--only 29`, each with a new case)
  1. After a page reload, bringing back an earlier version of one AI-made frame on a canvas outside Docs restores its original bytes and leaves every other frame unchanged.
  2. An AI update after a hand edit shows the notice, and the hand-edited version can be brought back.
  3. An AI that creates a frame and then updates it causes no notice.
- **Links:** waits for A3.

### A4. New shell

- **Why:** eleven equal buttons in the header, pages hidden in the bottom bar and frames hidden behind "Comments" make people lost.
- **Where:** `CanvasEditor.tsx`, `Canvas.module.css`, `EditorParts.tsx`, `PageMenu.tsx`, `CommentsPanel.tsx`, `HistoryPanel.tsx`, `DesignSystemPanel.tsx`, `SourceEditor.tsx`; hosts `docs/CanvasPageView.tsx` and `workspace/WorkspaceWindowApp.tsx`.
- **Steps**
  1. Top bar, left panel (pages, frames, recently deleted), one right panel with tabs, tool bar, as approved in A2. Controls of pieces not built yet (layers, properties, insert tools) are not shown.
  2. Move comments, history, design system and export into it; every action that exists today stays reachable.
  3. Escape follows the table above; the minimap is not clipped.
  4. Replace the browser `prompt` and `confirm` boxes with the app's dialogs.
  5. A switch between the light and the dark look, as approved in A2, remembered on this computer; the first time it is light.
- **Examples:** press Escape with the history panel open: the panel closes, the canvas stays.
- **Edge cases:** 1100 px window; inside a Docs page; 80 frames with long names (there is no frame limit).
- **How a user will try it:** a returning user looking for the old actions, and a viewer who may only read and comment. Journeys: find a frame by name; open comments and reply; save a copy. Stuck: an action gone, a panel covering the selection, Escape leaving the editor, a tiny plane in Docs, unlabeled icons, edit controls shown to a viewer. Kinds: UI, journey, neighbours, exploratory ("explore every old header action to find a missing one", 20 minutes); API, CLI, data n/a. Only a person can judge: whether it matches the design and looks good.
- **Do not touch:** editing inside frames (A5).
- **Criteria** (check: vitest on `src/components/canvas`, e2e `--only 29` updated)
  1. A list in the pull request shows where every header action of today went; a test clicks each.
  2. Escape never closes the editor while a panel, menu or dialog is open.
  3. Screenshots at 1440 and 1100 px in both looks are sent to the user beside the design; the user reviews them with the final build, not mid-way (user, 2026-12-23).
  4. A test reads every visible label and message outside the code view and "Advanced", as whole words, skipping text the user typed (frame names, comments): none uses a word the product rule bans.
  5. The switch changes every part of the editor around the frames and no frame; after closing and reopening, the chosen look is still there; a test checks text contrast of at least 4.5:1 in both looks.
- **Links:** waits for A2 and A3b.

### A5. Edit directly on the canvas

- **Why:** today changing anything inside a frame means leaving the canvas for a separate screen.
- **Where:** `edit/`, `CanvasEditor.tsx`, `BoardFrame.tsx`, `SourceEditor.tsx` (the code view stays; its visual mode is removed), `docs/specs/canvas.md` (frames are live at every zoom; keep it so).
- **Steps**
  1. Enter a frame as in the diagram above: it zooms to at least 40% and shows the live edit copy. Click selects; Escape follows the table.
  2. Double click edits text in place.
  3. Drag moves: a flow child reorders, "Move freely" takes it out of the flow; handles resize; snapping guides show.
  4. On first edit of a frame with `<style data-kb-edits>`, move those rules onto the elements as one undoable step.
  5. A change of size (and, in A7, of colour) on a part a script-rendered frame draws itself keeps the part running and asks nothing (approved design, A2); try this first, because the A1 spike did not, and stop and ask if it cannot be done. When A1's rule says so, the first other change on a script-rendered frame (text, move; A6 to A8 add insert, paste, layers, components) asks the question of open question 1. On "Edit", save the page as drawn after its scripts ran (scripts removed, canvas and WebGL drawings turned into images, the injected `data-kb-ds` tags removed so the server adds them again) as a new version of the same frame, as one undoable step, then apply the change.
- **Examples:** drag the second card above the first: the two blocks are swapped in the source and nothing else changes.
- **Edge cases:** nested flex, grid, transformed parents, scrolled frames, an element covered by another, a frame whose converted page would be over 5 MB (one plain sentence that says to ask AI to change it instead).
- **How a user will try it:** someone fixing an AI-made screen; a viewer. Journeys: change a heading; reorder cards; detach a badge into a corner. Stuck: cannot select the wanted element, a drag jumps, a change does not show, the frame scrolls instead of dragging, no way out, flash and lost selection on save, a viewer seeing handles. Kinds: UI, data, journey, neighbours, exploratory ("explore drag on grid and nested flex to find broken layouts", 30 minutes); API, CLI n/a. Only a person can judge: whether dragging feels like a design tool.
- **Do not touch:** inserting (A6), the properties panel and layers (A7).
- **Criteria** (check: vitest and the new e2e scenario `47-canvas-hand-edit.mjs`, `node run.mjs --target rust --only 47`)
  1. Select, edit text, move, resize, reorder and detach work on a static and a runtime-styled frame and undo to the original bytes.
  2. Converting old `data-kb-edits` leaves the frame looking the same, and undo restores the block.
  3. On an AI-made script-rendered frame with a comment pinned on it, on a canvas outside Docs: "Cancel" changes nothing; after "Edit" the frame looks as before (under 1% of pixels differ), the pin stays on its element, the heading can be edited, and both undo and "Earlier versions of this frame" after a page reload bring back the original bytes.
  4. Resizing a part that a script-rendered frame draws itself asks nothing, and after the save and a reload the part still moves and reacts as before, at the new size.
- **Links:** waits for A3b and A4.

### A6. Insert elements

- **Why:** without this a person cannot build a screen from an empty frame.
- **Where:** tool bar and insert panel, `edit/`, `server/crates/kb-draw/src/api/canvases/mod.rs` and `canvases/boards.rs` (a new route that adds one file to a frame; today `PUT …/content` takes text only and `replace` swaps the whole frame), golden file, `ui/src/api/canvases.ts`.
- **Steps**
  1. Insert container, rectangle, ellipse, line, text, link, image, icon, button, input, text area, checkbox, select, list, table.
  2. Image: upload, drop or paste; saved as a file of the frame, not as a data address. The new route takes `base_content_rev`, keeps the lock and returns the new revision; on an empty frame it writes the page first.
  3. An empty frame offers a starting layout and says how to insert.
- **Examples:** empty frame, insert container (column), heading, two inputs, button, image: a sign-in screen with no code.
- **Edge cases:** an image that would take the frame over 5 MB is refused with "This picture is too big. Use one under N MB." (N is the room left); inserting into a script-rendered frame asks the question of A5 step 5 first; inserting where nothing is selected goes to the frame root.
- **How a user will try it:** the sign-in journey from an empty frame, first run. Stuck: element lands off screen, image refused silently, no idea how to start. Kinds: API, UI, data, journey, neighbours, exploratory ("explore inserting into odd containers to find invalid HTML", 20 minutes); CLI n/a. Only a person can judge: whether the default elements look good.
- **Do not touch:** components and shared styles (A8).
- **Criteria** (check: vitest, `cargo test -p kb-draw`, e2e `--only 47`)
  1. The sign-in screen is built by clicks only, reads back over MCP as HTML, and undo returns every step to an empty frame (a page with an empty body that shows the empty-frame hint).
  2. Every element type in step 1 inserts valid HTML.
  3. A 6 MB image shows the size message and changes nothing.
- **Links:** waits for A5.

### A7. Properties, layers and arranging

- **Why:** people need to see what they selected and change it precisely.
- **Where:** `VisualInspector.tsx`, a layers tab in the left panel, `CanvasEditor.tsx`, `edit/`.
- **Steps**
  1. Right panel for the selection: position, size, spacing, auto layout (direction, gap, padding, alignment), fill, border, corner radius, shadow, text.
  2. Changes apply to the selected element; "Change all 6 like this" (with the real count, those elements highlighted first) when a shared style supplies the value.
  3. Layers tree: rename (stored as `data-kb-name`), reorder, hide (hidden in the design, not only in the editor), lock (`data-kb-locked`, cannot be selected on the canvas).
  4. Multi-select, align, distribute, group; right-click menu; copy, cut, paste, duplicate, also between frames; shortcut list.
- **Examples:** select three buttons, "distribute horizontally": equal gaps.
- **Edge cases:** mixed values show "Mixed"; a value that another style overrides says "This frame's own style overrides this" and offers "Use my value"; pasting into another frame keeps the look; shortcuts act on the frame while inside it and on the plane outside.
- **How a user will try it:** someone tidying a screen. Journeys: align three cards; restyle one button and then all buttons; move a layer into a container. Stuck: a value that does nothing, a change that hits every element unasked, a lost layer, a shortcut that acts on the plane instead. Kinds: UI, data, journey, neighbours, exploratory ("explore the panel on imported pages to find values that do not apply", 30 minutes); API, CLI n/a. Only a person can judge: whether the panel is calm enough to scan.
- **Do not touch:** components (A8).
- **Criteria** (check: vitest, e2e `--only 47`, a new case for each)
  1. Every field changes the source and undoes exactly.
  2. Align and distribute give equal positions or gaps within 1 px.
  3. "Change all like this" changes all the highlighted elements; the default changes one.
  4. Rename, reorder, hide, lock, group, paste into another frame and each listed shortcut work.
- **Links:** waits for A6.

### A8. Components and shared styles

- **Why:** a screen set needs the same button and the same colours everywhere.
- **Where:** `DesignSystemPanel.tsx`, insert panel, properties panel, `server/crates/kb-draw/src/canvases/design_system.rs`, the design system route in `server/crates/kb-draw/src/api/canvases/mod.rs`, the MCP action `canvas_design_system`.
- **Steps**
  1. Save a selection as a component, insert it, update all copies, as far as A1's answer allows.
  2. Pick shared colours and text styles of the canvas design system in the properties panel.
  3. Saving the design system takes an optional base revision (today the last write wins): the editor always sends it; MCP calls without it behave as before.
- **Examples:** change the primary colour once: every button using it changes.
- **Edge cases:** a component used on a frame that is later deleted; a component edited while an AI changes the design system (the second save says "Someone changed this while you were editing" with "Keep mine" or "Use theirs").
- **How a user will try it:** someone building a second screen that matches the first. Journeys: make a button a component and reuse it; change a shared colour. Stuck: the component looks different from the selection, an update changes unrelated items. Kinds: API (`docs_write(canvas_design_system)` still works), UI, data, journey, neighbours, exploratory ("explore component updates across pages to find stale copies", 20 minutes); CLI n/a. Only a person can judge: whether reuse is obvious.
- **Do not touch:** the pattern library (Story B).
- **Criteria** (check: vitest, `cargo test -p kb-draw`, e2e `--only 47`)
  1. A saved component looks like the selection it came from.
  2. Changing a component or a shared colour updates every use, and undo restores it.
  3. A save with an old base revision is refused and changes nothing.
- **Links:** waits for A7.

### A9. Prototype links and one way to view

- **Why:** "Open", "Try it", "Edit" and "Present" confuse, and frames cannot be joined into a clickable flow.
- **Where:** `CanvasViewer.tsx` (also serves embeds and the phone view), `CanvasEditor.tsx`, `edit/`, the MCP canvas guidance in `server/crates/kb-mcp/src/instructions.rs` (one short line; the text has a 10,000 character limit) and its golden file, `server/crates/kb-draw/src/text/canvas_design_guide.md` and its copy `.claude/skills/canvas-design/SKILL.md` (a test fails if they differ). The guidance also covers `data-kb-name` and `data-kb-locked` from A7.
- **Steps**
  1. Link an element to a frame, stored in the frame's HTML as `data-kb-link="<board_id>"`; show the link on the plane; tell AI agents to keep the attribute.
  2. One "Present" view that follows links, with next and previous by frame order, and comments reachable from it.
  3. Remove the duplicate view buttons.
- **Examples:** link "Sign in" to the dashboard frame; in Present, clicking it shows the dashboard.
- **Edge cases:** the target is deleted (the link shows as broken, with the reason); a target on another page of the canvas; circular links; old arrows keep working.
- **How a user will try it:** someone showing a flow to a teammate. Journeys: link two screens and present; review comments one by one. Stuck: a dead link with no message, no way back, a button that does nothing. Kinds: API, UI, data, journey, neighbours, exploratory ("explore broken and circular links", 15 minutes); CLI n/a. Only a person can judge: whether presenting feels smooth.
- **Do not touch:** editing tools.
- **Criteria** (check: vitest, `cargo test -p kb-draw -p kb-mcp`, e2e `--only 29,47`)
  1. A link survives save, reload, export, and an AI update that returns the element with its attribute.
  2. Present follows a link to the same and to another page; Escape returns to the editor.
  3. A link to a deleted frame shows a message.
  4. Comments open from Present; embeds and the phone view still show frames.
- **Links:** waits for A5.

### A10. Acceptance, spec and demo video

- **Why:** the story ends with the user doing the test themselves and with a record that matches the product.
- **Where:** `docs/specs/canvas.md`, `CHANGELOG.md`, `server/README.md` (scenario table), `design/`.
- **Steps**
  0. Report the disk space the canvas takes after the sign-in journey.
  1. Update the spec (layout, Escape, entering a frame, locks, versions, delete and restore, Present) and the changelog.
  2. Run the three story journeys on the integrated branch.
  3. Record the video of journeys 1 to 3 with the `demo-video` skill and send it in the chat session.
  4. Hand the user the sign-in test to do by hand.
- **Examples:** the video starts from an empty frame and ends presenting the sign-in screen.
- **Edge cases:** a journey that fails is reported with the step, not left out of the video.
- **How a user will try it:** the story criteria themselves. Kinds: journey; others n/a, no new behaviour.
- **Do not touch:** product behaviour, apart from fixes the journeys require.
- **Criteria**
  1. The three journeys pass on the integrated branch.
  2. The video is delivered.
  3. The user does the sign-in test and says it passes.
- **Links:** waits for A8 and A9.

---

## Story B: design skills and pattern library (outline, split later)

- **Why:** AI designs made on the canvas have no taste or style; the user stopped using it.
- **Where:** `kanban-agent-kit` (skills in a new bundle) and this repo (the built-in design guide must yield to the new skills, or they are overridden: it says "other design skills never set the look").
- **Content:** research and advisor challenge first; then a workflow skill set; a searchable pattern library, each entry with a picture, source and licence; motion and 3D recipes. The skills tell the AI to write a frame's content as HTML and to use scripts only for motion and 3D, so frames stay editable by hand (a script-rendered frame is not).
- **Criteria:** five fixed briefs, judged without knowing which is old, new wins at least four; a video showing at least five canvas designs of different complexity.
- **Open for its own breakdown:** prove a small library before growing to thousands; keep or remove the old guide for people without the kit; where a large library is shipped (kit bundles hold text only and are built into the program).
