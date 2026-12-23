# Canvas, redesigned: every screen and state

> Screens · proposal for gh-376, waiting for approval. Replaces sections C (editor), E (changing a frame), F (comments), H (looking at it large), I (moving around), J (history), K (sharing and files) and L (states) of [`Canvas.dc.html`](../source/Canvas.dc.html); sections A, B, D, G and M of the [old design](canvas.md) still hold.

## Research behind the direction

- Figma first floated its side panels, then fixed them again because floating ones slowed people down ([Figma](https://www.figma.com/blog/our-approach-to-designing-ui3/)): here both panels are fixed and the tool bar floats.
- Penpot keeps pages and layers on the left and properties on the right ([guide](https://help.penpot.app/user-guide/the-interface/)).
- tldraw puts a small toolbar beside the selection and shows “mixed” for differing values ([toolbar](https://tldraw.dev/examples/ui/context-toolbar), [panels](https://tldraw.dev/sdk-features/ui-components)).
- For Canva and Framer no reliable source on their layout was found, so nothing rests on them.

## Which board shows what

| Step 3 of gh-376 | Boards (`design/source/`) |
|---|---|
| User flows and page map | `CanvasRedoFlows` |
| Wireframes | `CanvasRedoWire` |
| Shell; full window, inside a Docs page, 1100 px window | `CanvasRedoShell`, `CanvasRedoShell2`, `CanvasRedoShell3` |
| Every control state; named values | `CanvasRedoControls`, `CanvasRedoValues` |
| Left panel: pages, frames, layers, recently deleted | `CanvasRedoPanelPages`, `CanvasRedoPanelFrames`, `CanvasRedoPanelLayers`, `CanvasRedoPanelDeleted` |
| Kept from today: releases 5.7.0 to 5.8.0 | `CanvasRedoParityPresent`, `CanvasRedoParityEditor` |
| Right panel: properties | `CanvasRedoPanelProps`, `CanvasRedoPanelPropsMore`, `CanvasRedoPanelPropsContent`, `CanvasRedoPanelPropsContent2`, `CanvasRedoPanelPropsLists`, `CanvasRedoPanelPropsShapes`, `CanvasRedoPanelStyle` |
| Right panel: comments, design (shared styles), history | `CanvasRedoPanelComments`, `CanvasRedoPanelCommentsMore`, `CanvasRedoPanelCommentsMore2`, `CanvasRedoPanelCommentsMore3`, `CanvasRedoPanelShared`, `CanvasRedoPanelHistory`, `CanvasRedoPanelHistory2` |
| Insert tools and every element type of gh-381 | `CanvasRedoEditInsert`, `CanvasRedoEditInsert2`, `CanvasRedoEditElements` |
| Selecting, typing, moving, resizing, drag with its drop mark | `CanvasRedoEditSelect`, `CanvasRedoEditReach`, `CanvasRedoEditReach2`, `CanvasRedoEditText`, `CanvasRedoEditText2`, `CanvasRedoEditMove`, `CanvasRedoEditMove2` |
| Context menu and shortcuts | `CanvasRedoEditMenus` |
| Frames, notes, arrows, labels and comments on the plane | `CanvasRedoEditPlane`, `CanvasRedoEditPlane2`, `CanvasRedoEditMarks`, `CanvasRedoEditMarks2` |
| Empty, loading, error states | `CanvasRedoMomentStates`, `CanvasRedoMomentStates2` |
| Read-only, saving, offline, limits | `CanvasRedoMomentAccess` |
| Locked frame, AI changing a frame, “AI changed this frame” | `CanvasRedoMomentBusy`, `CanvasRedoMomentBusy2` |
| The question of gh-380 step 5 | `CanvasRedoEditText` |
| “Earlier versions of this frame” | `CanvasRedoMomentVersions` |
| Two-tab message, “Undo anyway” or “Keep their change” | `CanvasRedoMomentConflicts`, `CanvasRedoMomentConflicts2` |
| Delete, Undo and Recently deleted | `CanvasRedoMomentSafety` |
| Menus, code view, dialogs, Escape order | `CanvasRedoMomentMenus`, `CanvasRedoMomentMenus2`, `CanvasRedoMomentDialogs` |
| Present and prototype links (gh-384) | `CanvasRedoMomentPresent`, `CanvasRedoMomentPresent2`, `CanvasRedoMomentPresent3`, `CanvasRedoMomentPresentTools`, `CanvasRedoMomentPresentTools2`, `CanvasRedoMomentLinks`, `CanvasRedoMomentLinks2` |

## Where each of today's actions went

| Today | In the new design |
|---|---|
| Header: Comments / History / Present / Done / Share | Top bar: Comments button with its count, History, Present, Done; Share in a Docs page |
| Header: Download (all frames, this frame, image, SVG, GIF, page picture, PDF) | Top bar ⋯ › Download, and the frame menu |
| Header: Save a copy, copy link, Move to Docs | Top bar ⋯ |
| Header: open in a Workspace tab, open in its own window | Top bar ⋯ |
| Header: Design System | Right panel tab “Shared styles” |
| Header: keys list (?) | Top bar ⋯ › Keyboard shortcuts, or ? |
| Page tabs under the header | Left panel › Pages |
| Side panel “Boards” | Left panel › Frames |
| Tools Select, Hand, Frame, Note, Arrow, Label, Comment | Bottom tool bar (Label is called Text on the plane) |
| Comment modes Pin, Element, Box, Draw | Comment tool, see the Comments board |
| AI stream control (batch or realtime, send to AI) | Comments tab |
| Zoom, Fit, map, snapping, multi-select | Plane, as before |
| Frame menu: Open, Try it, rename, size, duplicate, replace, download, copy link, delete | Frame menu (right click, or ⋯ on the frame) |
| Source editor | “Code view” (E); its visual mode is replaced by editing on the canvas (gh-380) |
| Large view and “Open”: width switch, rotate, device outline, all frames, filmstrip, zoom, fit width, focus | Present |
| Focus mode (F) | Shell board, focus mode |
| Phone: read only | Access board |

## What earlier fixes must keep working

These shipped in 5.7.0 and 5.8.0. The redesign keeps them; a build that loses one is wrong.

| Keep | Where |
|---|---|
| No limit on frames, pages or canvas size; only 5 MB per frame | Every board; no board shows such a limit |
| Frame width has no 1920 cap (minimum 320) | Edit on the canvas, Side panels, prototype |
| Frames stay live pages at every zoom | Edit on the canvas |
| Ctrl or ⌘ + Enter sends a comment; Enter is a new line; comments are Markdown with Write, Preview and upload | Comments boards, prototype |
| Input methods (Vietnamese Telex, VNI) own Enter and Escape in every field while composing | Comments and Edit boards, prototype |
| A very long page opens in Present fitted to width, from the top (a screen-sized frame opens whole) | Present boards, prototype |
| The address keeps the open canvas and page, so a reload or a link returns there | Not drawn: check in code |
| No white bands while scrolling a tall frame: the editor behind Present is not painted | Not drawn: check in code |
| A frame that draws itself while running is not blank in the preview | Not drawn: check in code |
| Frames list with live thumbnails, order, size and kind; page search; frame count per page | Side panels |
| A frame an AI saved last is marked with its name | Side panels, Moments |
| The pin box flips above and stays clear of the tool bar | Comments boards |
| The wheel moves the plane, Ctrl or ⌘ + wheel zooms, also over a frame (except Try it and Present) | Edit on the canvas, prototype |
| Dark plane was the 5.7.0 look; this design has both looks and opens light the first time (chosen 2026-12-22) | Shell; ask before changing |

Removed on purpose: the separate “Open” and “Try it” buttons in the large view, because Present is always live (gh-384); the visual mode of the source editor (gh-380).

Two looks, light and dark, switchable on the Canvas; the switch changes the editor around the frames, never the frames. Values: [named values](../foundations/canvas-redesign-values.md). Clickable prototype: [`prototype/canvas/index.html`](../prototype/canvas/index.html).

## Flows and page map

Source: [CanvasRedoFlows.dc.html](../source/CanvasRedoFlows.dc.html). The five journeys and where everything lives.

### Page map

![Page map](../images/canvas-redesign/CanvasRedoFlows-1.png)

### 1. Empty canvas

Green start, yellow a decision or warning, pale green the end.

![1. Empty canvas](../images/canvas-redesign/CanvasRedoFlows-2.png)

### 2. Build a screen by hand

Green start, yellow a decision or warning, pale green the end.

![2. Build a screen by hand](../images/canvas-redesign/CanvasRedoFlows-3.png)

### 3. Edit an AI-made frame

Green start, yellow a decision or warning, pale green the end.

![3. Edit an AI-made frame](../images/canvas-redesign/CanvasRedoFlows-4.png)

### 4. Comment and review

Green start, yellow a decision or warning, pale green the end.

![4. Comment and review](../images/canvas-redesign/CanvasRedoFlows-5.png)

### 5. Present

Green start, yellow a decision or warning, pale green the end.

![5. Present](../images/canvas-redesign/CanvasRedoFlows-6.png)

## Wireframes

Source: [CanvasRedoWire.dc.html](../source/CanvasRedoWire.dc.html). Layout only, before colour and type.

### Six layouts

![Six layouts](../images/canvas-redesign/CanvasRedoWire-1.png)

## Named values

Source: [CanvasRedoValues.dc.html](../source/CanvasRedoValues.dc.html). Every colour, size, spacing and animation time, one value per look. Build with these names; do not invent new values.

### Values

![Values](../images/canvas-redesign/CanvasRedoValues-1.png)

## Shell · one window, three sizes

Source: [CanvasRedoShell.dc.html](../source/CanvasRedoShell.dc.html). The canvas editor: a low top bar, the left panel folded to icons, the plane, and the tool bar at the bottom. The right panel opens only when something is selected or asked for. Replaces sections C1 to C4 of Canvas.dc.html.

### Full window, nothing selected

![Full window, nothing selected](../images/canvas-redesign/CanvasRedoShell-1.png)

| Control or element | State | What causes it | What happens next |
|---|---|---|---|
| Top bar | Resting | The editor opens | Shows name, where it belongs and the save state |
| Save state | Saved / Saving… / Kept on this computer | A change is made, is being sent, or cannot be sent | Returns to Saved when the server has it |
| Look button | Moon (“Dark look”) in light, sun (“Light look”) in dark | Click it, or press Shift + D | Editor colours change in 200ms; frames do not; the choice is remembered on this computer; first time is light |
| Undo, Redo | Available / unavailable | There is or is not a step to undo or redo | One step is undone; the changed thing is selected |
| Done | Resting | Click | Saves, records a version and closes the editor |
| Comments button | With the number of open comments | Click it | The right panel opens on Comments |
| Left panel | Folded to icons / opened out | Window under 1600px / 1600px or wider, or pinned by the person | The choice is remembered on this computer and wins over the width |
| Right panel | Closed / open | Nothing is selected / something is selected, a tab is asked for, or a frame is open | What is on the plane does not move or change size |
| Zoom and map | In the corners / above the tool bar | Plane wider than 780px / narrower | They never cover the tool bar |
| Tool bar | Icons only | Pointer or keyboard focus on a tool | A hint shows its name and shortcut after 500ms; screen readers get the name |

### A frame selected: the right panel opens

![A frame selected: the right panel opens](../images/canvas-redesign/CanvasRedoShell-2.png)

## Shell · other window sizes

Source: [CanvasRedoShell2.dc.html](../source/CanvasRedoShell2.dc.html). The same editor at 1440 × 900, 1920 × 1080, 1100px wide and inside a Docs page.

### Window 1440 × 900

![Window 1440 × 900](../images/canvas-redesign/CanvasRedoShell2-1.png)

### Window 1920 × 1080: the left panel is opened out

![Window 1920 × 1080: the left panel is opened out](../images/canvas-redesign/CanvasRedoShell2-2.png)

### Focus mode

![Focus mode](../images/canvas-redesign/CanvasRedoShell2-3.png)

| Control or element | State | What causes it | What happens next |
|---|---|---|---|
| Focus mode | On | Press F | Top bar and both panels hide in 180ms; tool bar and zoom stay |
| Focus mode | Off | Press F, Escape, or “Leave focus” | Everything returns as it was |

### Inside a Docs page

![Inside a Docs page](../images/canvas-redesign/CanvasRedoShell2-4.png)

| Control or element | State | What causes it | What happens next |
|---|---|---|---|
| Done | Not shown | The canvas is a Docs page | Changes save as they are made |
| Share | Resting | Docs page only | Opens the page's share panel |
| Left panel | Folded to icons | Less than 1100px is left beside the Docs tree | Same as the narrow window |

## Shell · narrow window and inside a Docs page

Source: [CanvasRedoShell3.dc.html](../source/CanvasRedoShell3.dc.html). The editor when there is little room.

### Window 1100px wide

![Window 1100px wide](../images/canvas-redesign/CanvasRedoShell3-1.png)

| Control or element | State | What causes it | What happens next |
|---|---|---|---|
| Left panel | Folded to icons | The window is under 1600px | Click an icon to open that list over the plane; Escape or a click outside closes it |
| Top bar buttons | Icons with hints; Present and Done keep their words | Every width | The hint shows the name after 500ms |

### Both panels hidden

![Both panels hidden](../images/canvas-redesign/CanvasRedoShell3-2.png)

| Control or element | State | What causes it | What happens next |
|---|---|---|---|
| Panel chevron “Hide panel” | Resting / pointed at / focus | Top corner of each panel | Click: the panel slides out in 180ms and the plane takes its space |
| “Show panel” | Shown | A panel is hidden | Click: the panel returns with the tab it had; the choice is remembered on this computer |
| Escape | A list or panel opened on demand (History, Comments, Recently deleted, a folded list) | Nothing earlier in the Escape order applies | Closes it and shows what was there before; the two standing panels stay |

## Controls · every state

Source: [CanvasRedoControls.dc.html](../source/CanvasRedoControls.dc.html). How a button, a tool, a tab and a field look in each state. The same rules apply everywhere in the editor.

### Buttons, tools, fields and tabs

![Buttons, tools, fields and tabs](../images/canvas-redesign/CanvasRedoControls-1.png)

| Control or element | State | What causes it | What happens next |
|---|---|---|---|
| Any button or tool | Pointed at | Pointer over it | Background changes in 120ms; a hint with its shortcut shows after 500ms |
| Any button or tool | Pressed | Mouse or Space/Enter held | Moves down 1px; acts on release |
| Any control | Keyboard focus | Reached with Tab | 2px ring; Enter or Space acts; arrows move inside a group |
| Any control | Unavailable | The action cannot be done now | Cannot be clicked; the hint says why |
| Field | Typing | Click or Tab into it and type | Enter or leaving applies; Escape puts the old value back |
| Field | Several values | Selected elements differ | Typing sets all of them |
| Switch, tick box | Off / on | Click or Space | Applies at once and can be undone |
| List field | Closed / open | Click, Enter or Down arrow | Arrows move, Enter picks, Escape closes without change |
| Colour | Chosen | Click or arrows then Enter | Applies to the selection at once |
| Field | Not accepted | The text is not a usable value | Old value stays; a plain sentence under the field says what to type |

## Edit on the canvas · selecting

Source: [CanvasRedoEditSelect.dc.html](../source/CanvasRedoEditSelect.dc.html). A frame is entered by double click and then behaves like a design tool: point, click, climb to the parent, select several, and reach everything from a small toolbar beside the selection.

### Entering and leaving a frame

![Entering and leaving a frame](../images/canvas-redesign/CanvasRedoEditSelect-1.png)

| Control or element | State | What causes it | What happens next |
|---|---|---|---|
| Frame on the plane | Pointed at | Pointer over it | 1px outline; after 500ms the hint “Double click to open” |
| Frame on the plane | Entering | Double click, or “Open” (Enter) on the selected frame | Zooms in 250ms to fit the frame, to at least 40%; the page is already live, and can now be changed |
| Frame | Already at 40% or more | Double click | No zoom jump if the whole frame is visible; otherwise it pans and zooms so it fits |
| Frame | Inside | Entered | Layers show on the left; Frame, Note and Arrow tools hide; other frames stay visible, dimmed |
| Chip “All frames” | Resting | While inside | The chip, Escape with nothing selected, or a click on the empty plane leaves; changes are kept |
| Zoom | Changed while inside | Ctrl/⌘ + wheel, or Ctrl/⌘ − and + | The frame stays open and live at every zoom; zooming out never leaves it |
| Frame | Cannot be changed by hand (picture, Sketch, Diagram) | Double click | A picture zooms in only; a Sketch or Diagram opens its own editor |

### Selected, with the small toolbar

A click selects the smallest thing under the pointer. Its name and size sit under it; the toolbar sits above the frame, never over what is in it.

![Selected, with the small toolbar](../images/canvas-redesign/CanvasRedoEditSelect-2.png)

| Control or element | State | What causes it | What happens next |
|---|---|---|---|
| Element | Pointed at | Pointer over it inside the frame | 1px outline, no handles; in a list row on the left the same element is outlined |
| Element | Selected | Click, or click its row in Layers | 2px outline, 8 handles, name and size badge, toolbar; the right panel shows its settings |
| Toolbar “Edit text” | Unavailable | The element holds no text (picture, line, container) | The button is left out for that element |
| Toolbar | Hidden | A drag, a resize or text editing is in progress, or Shift is held | Comes back in 120ms when it ends |
| Element covered by another | Not reachable by a click | Something lies over it | Ctrl + click steps down through everything under the pointer; Layers also reaches it |
| Element | Locked | Lock was used on its layer | A click passes to what holds it; its Layers row shows the lock |

### Climbing to the parent, deselect, leave

![Climbing to the parent, deselect, leave](../images/canvas-redesign/CanvasRedoEditSelect-3.png)

| Control or element | State | What causes it | What happens next |
|---|---|---|---|
| Selection | Parent | Escape on a selected element | What holds it is selected; repeat up to the page |
| Selection | Cleared | Escape on the page, or click an empty part of the plane beside the frame | Toolbar and badge go; inside a frame the right panel shows the frame’s settings |
| Frame | Left | Escape inside a frame with nothing selected | Back on the plane at the same zoom with the frame selected |
| Escape | Order | Several things are open at once | Cancels a drag, then closes a menu, then ends a rubber band or Try it, then leaves text, then returns to Select, then climbs |

### Several selected and the rubber band

![Several selected and the rubber band](../images/canvas-redesign/CanvasRedoEditSelect-4.png)

| Control or element | State | What causes it | What happens next |
|---|---|---|---|
| Rubber band | Drawing | Press on an empty spot (page or container background) and drag | Everything it touches is selected and outlined as you go; release keeps it |
| Rubber band | Cancelled | Escape while dragging | The selection from before comes back |
| Selection | Added or removed | Shift + click an element or a Layers row | It joins or leaves the selection |
| Several selected | Resting | Two or more | No “Edit text”; settings that differ read “Mixed”; drag, Delete and Duplicate act on all |
| Ctrl + A | Inside a frame | Pressed | Selects everything beside the current selection (same holder) |

## Edit on the canvas · keyboard, the small toolbar, viewers

Source: [CanvasRedoEditReach.dc.html](../source/CanvasRedoEditReach.dc.html). Reaching things without a pointer, where the small toolbar goes, and what a person who can only look gets.

### Keyboard focus on an element

![Keyboard focus on an element](../images/canvas-redesign/CanvasRedoEditReach-1.png)

| Control or element | State | What causes it | What happens next |
|---|---|---|---|
| Element | Keyboard focus | Tab / Shift + Tab inside a frame | Blue 2px ring moves in page order among things beside each other; the view moves to show it |
| Element | Selected by keyboard | Enter on the focused element | Selected; Enter again goes into a container or starts typing in text |
| Focus | Back to the toolbar | Ctrl + F6 | Moves between plane, toolbar, left panel and right panel |

### Where the small toolbar goes

The toolbar never covers what is in a frame while there is room outside it.

![Where the small toolbar goes](../images/canvas-redesign/CanvasRedoEditReach-2.png)

| Control or element | State | What causes it | What happens next |
|---|---|---|---|
| Toolbar | Above the frame (usual) | Room above the frame | 8px above the frame’s name, centred on the selection |
| Toolbar | Below the frame | No room above the frame | 8px under the frame |
| Toolbar | Along the top edge | No room above or below the frame | Stays at the top of the plane |
| Toolbar | Slid sideways | It would pass the left or right edge of the plane | Stays 8px inside the plane |
| Toolbar | Hidden | Shift is held, or a drag, a resize or typing | Comes back when it ends |

### A locked element

![A locked element](../images/canvas-redesign/CanvasRedoEditReach-3.png)

| Control or element | State | What causes it | What happens next |
|---|---|---|---|
| Locked element | Pointed at | Pointer over it | No outline of its own; after 500ms the hint says it is locked and where to unlock it |

## Edit on the canvas · keyboard, the small toolbar, viewers (2)

Source: [CanvasRedoEditReach2.dc.html](../source/CanvasRedoEditReach2.dc.html). Reaching things without a pointer, where the small toolbar goes, and what a person who can only look gets.

### A person who can only look

![A person who can only look](../images/canvas-redesign/CanvasRedoEditReach2-1.png)

| Control or element | State | What causes it | What happens next |
|---|---|---|---|
| Insert, handles, small toolbar, Undo, Redo | Not shown | The person is a viewer | Nothing can be changed; right click offers Comment and Copy link |
| Right panel | Comments tab only | A viewer clicks a pin | Reading and replying; closed when nothing is selected |
| History | Read only | “History” in the top bar | Versions can be looked at, not restored |
| Comment tool | Available | C | A viewer can comment |

### A viewer double clicks a frame: Present

![A viewer double clicks a frame: Present](../images/canvas-redesign/CanvasRedoEditReach2-2.png)

| Control or element | State | What causes it | What happens next |
|---|---|---|---|
| Frame | Double click | Viewer | The frame opens in Present; links work |
| Close | Resting | Click, or Escape | Back to the canvas at the same place |

## Edit on the canvas · text, and before the first hand change

Source: [CanvasRedoEditText.dc.html](../source/CanvasRedoEditText.dc.html). Words are typed where they are. A frame that draws itself while running asks one question before its first hand change.

### Typing in place

![Typing in place](../images/canvas-redesign/CanvasRedoEditText-1.png)

| Control or element | State | What causes it | What happens next |
|---|---|---|---|
| Text | Editing starts | Double click it, or Enter when it is selected, or “Edit text” in the toolbar | A 2px box appears, handles and toolbar hide, all words are selected |
| Text | Typing | Keys | Shows at once in the frame’s own font; the box grows with the words; Ctrl + Z undoes typing |
| Text | Composing (Vietnamese and other input methods) | Telex or VNI is building a letter | The unfinished word is underlined; Enter, Escape and one-letter shortcuts belong to the input method until it finishes |
| Enter | Finish | Enter in a heading, button or label | Editing ends; Shift + Enter makes a new line; in a paragraph or text area Enter makes a new line |
| Text | Left | Escape, or click outside | The words are kept as one undo step; the element stays selected |
| Text | Emptied | All words removed and left | A faint “Empty text” is shown in the editor only, so it can still be found or deleted |
| Paste into text | Plain | Ctrl + V while typing | Only the words come in, in the text’s own style |
| Letter shortcuts (V, H, T, C) | Off | While typing | Letters are typed, tools do not change |

### The question before the first hand change

![The question before the first hand change](../images/canvas-redesign/CanvasRedoEditText-2.png)

| Control or element | State | What causes it | What happens next |
|---|---|---|---|
| Question | Shown | First change by hand (words, move, resize, insert, paste) on a frame that draws itself while running | The change waits; nothing has changed yet |
| Cancel | Focused when it opens | Click, Enter on it, or Escape | Closes; the frame is exactly as before and keeps running; asked again at the next try |
| Edit | Resting / working | Click, or Tab to it and Enter | The frame is kept as it looks now as a new version, then the change you made is applied; one Undo brings the old one back |
| Edit | Working | While the frame is being kept | Button shows a turning circle and cannot be pressed twice |
| Edit | Could not be done | Saving fails | A message “The frame could not be changed. Nothing was lost. Try again.”; frame as before |
| Frame menu “Earlier versions of this frame” | Available | After Edit | Lists “Before you edited by hand”; restoring it brings movement and buttons back |
| Question | Not shown again | The frame was already edited, or draws nothing while running | The change applies at once |

### After “Edit”

![After “Edit”](../images/canvas-redesign/CanvasRedoEditText-3.png)

| Control or element | State | What causes it | What happens next |
|---|---|---|---|
| Message “Getting this frame ready…” | Shown | Edit was pressed | Goes when the frame can be changed; the zoom and the selection stay where they were |
| Message with Undo | Shown for 6000ms | The frame is ready | Stays while pointed at; Undo brings back the running frame and removes your change |

### While “Edit” works, and if it fails

![While “Edit” works, and if it fails](../images/canvas-redesign/CanvasRedoEditText-4.png)

| Control or element | State | What causes it | What happens next |
|---|---|---|---|
| Cancel | Unavailable | The frame is being kept | Cannot be pressed until it ends |

## Edit on the canvas · text, and before the first hand change (2)

Source: [CanvasRedoEditText2.dc.html](../source/CanvasRedoEditText2.dc.html). Words are typed where they are. A frame that draws itself while running asks one question before its first hand change.

### A frame too big to change

![A frame too big to change](../images/canvas-redesign/CanvasRedoEditText2-1.png)

| Control or element | State | What causes it | What happens next |
|---|---|---|---|
| Message | Shown | The first change on a frame whose kept page would be over 5 MB | Nothing changes; no question is asked first |
| OK | Resting | Click, or Escape | Message closes; you can still look, select, comment and present |

## Edit on the canvas · moving and resizing

Source: [CanvasRedoEditMove.dc.html](../source/CanvasRedoEditMove.dc.html). Dragging reorders things that sit in a row or column. “Move freely” takes one out. Handles resize; arrow keys nudge.

### Dragging to reorder

![Dragging to reorder](../images/canvas-redesign/CanvasRedoEditMove-1.png)

| Control or element | State | What causes it | What happens next |
|---|---|---|---|
| Element in a row or column | Pressed | Press and move 4px or more | It lifts; its old place stays faint; toolbar hides |
| Drop mark | Line between two things | Pointer between them | Moves in 100ms; horizontal in a column, vertical in a row |
| Drop mark | Box around a container | Pointer over an empty container or its middle | Dropping puts it inside |
| Drop mark | None | Pointer over a place that cannot hold it (itself, a text, outside the frame) | Releasing puts it back where it was |
| Drag | Cancelled | Escape while dragging | Back to the old place, no undo step |
| Frame | Taller than the view | Drag near the top or bottom edge of the plane (40px) | The view moves slowly; a drag never moves it anywhere else |
| Grid or side-by-side boxes | Reorder | Drag across cells | The mark sits at the cell where it will go; the others move along only after release |

### Dropping inside, nowhere, and in a grid

![Dropping inside, nowhere, and in a grid](../images/canvas-redesign/CanvasRedoEditMove-2.png)

### Move freely, and a detached element

![Move freely, and a detached element](../images/canvas-redesign/CanvasRedoEditMove-3.png)

| Control or element | State | What causes it | What happens next |
|---|---|---|---|
| Move freely | Pointed at / focused | Pointer or keyboard | Shows the one line: “It stays exactly where you drop it, and the things around it close up.” |
| Move freely | Applied | Click, or Shift + M | The element stays where it is on screen, then drags anywhere in the frame; one undo step |
| Detached element | Dragged | Drag | Follows the pointer; guides snap it; no drop mark |
| Detached element | Narrower screen | The frame is made narrower | Stays near the left, right or centre, whichever it was nearest to |
| In line | Resting | A detached element is selected | Returns to the row or column at the nearest place |
| Element | Dragged out past the frame edge | Release outside the frame | Kept just inside the edge so it cannot be lost |

### Snapping guides

![Snapping guides](../images/canvas-redesign/CanvasRedoEditMove-4.png)

| Control or element | State | What causes it | What happens next |
|---|---|---|---|
| Guide | Shown | A dragged or resized edge or centre comes within 6px on screen of another edge, centre or equal gap | Snaps and draws the line until you move away or release |
| Snapping | Off for a moment | Hold Ctrl while dragging | Moves 1px at a time, no lines |
| Shift while dragging | One direction | Held | Moves only across or only down |

## Edit on the canvas · moving and resizing (2)

Source: [CanvasRedoEditMove2.dc.html](../source/CanvasRedoEditMove2.dc.html). Dragging reorders things that sit in a row or column. “Move freely” takes one out. Handles resize; arrow keys nudge.

### Resizing by each handle

The badge shows width × height while you drag.

![Resizing by each handle](../images/canvas-redesign/CanvasRedoEditMove2-1.png)

| Control or element | State | What causes it | What happens next |
|---|---|---|---|
| Corner handle | Dragging | Press and drag | Width and height change; Shift keeps the shape |
| Side handle | Dragging | Press and drag | Only width (left, right) or only height (top, bottom) changes |
| Any handle | From the centre | Alt while dragging | Both sides move together |
| Left or top handle on a thing in a row or column | Dragging | Drag | Its size changes; the row or column decides where it starts |
| Size badge | Shown | While resizing | Follows the element; “Fills the width” when it reaches the holder’s width |
| Double click a side handle | Back to automatic | Double click | The size is decided by what is inside again |
| Resize | Smallest size / cancelled | Dragged under 8px, or Escape | Stops at 8px; Escape brings the old size back |

### Filling the width, and back to automatic

![Filling the width, and back to automatic](../images/canvas-redesign/CanvasRedoEditMove2-2.png)

### Nudging with the arrow keys

![Nudging with the arrow keys](../images/canvas-redesign/CanvasRedoEditMove2-3.png)

| Control or element | State | What causes it | What happens next |
|---|---|---|---|
| Arrow key | Detached element | Press | Moves 1px; Shift + arrow 10px; presses within 1 second are one undo step |
| Arrow key | Element in a row or column | Up/Down in a column, Left/Right in a row | Moves one place; the other two arrows do nothing |
| Arrow key | Frame or note on the plane | Press with it selected | Moves 10; Shift + arrow 50 (as today) |

## Edit on the canvas · the Insert panel

Source: [CanvasRedoEditInsert.dc.html](../source/CanvasRedoEditInsert.dc.html). “Insert” in the tool bar opens every element in three groups and your own components. The panel says where the element will land, and the frame shows it.

### Panel open, with the landing mark

![Panel open, with the landing mark](../images/canvas-redesign/CanvasRedoEditInsert-1.png)

| Control or element | State | What causes it | What happens next |
|---|---|---|---|
| Insert button | Open | Click it, or press / (slash) | Panel rises above the tool bar in 180ms; the search field has the focus |
| Element entry | Pointed at | Pointer over it | The drop mark in the frame shows where it will land |
| Element entry | Chosen | Click, or Enter | Inserted at the mark, selected, panel closes; one undo step |
| Element entry | Dragged into the frame | Drag it from the panel | The mark follows the pointer; release inserts there; Escape cancels |
| Panel | Closed | Escape, a click outside, or Insert again | Nothing is inserted |
| Components | Listed | Components were saved on this canvas | Choosing one inserts a copy that follows the component |
| Components | None yet | Nothing was saved | One line says how to save one |

### Searching, pointed at and focused

![Searching, pointed at and focused](../images/canvas-redesign/CanvasRedoEditInsert-2.png)

| Control or element | State | What causes it | What happens next |
|---|---|---|---|
| Search field | Typing | Type | Entries filter by name at once; the first match is ready for Enter |
| Search field | No match | A word that names no element | A plain line with words to try; Enter does nothing |
| Search field | Has words | Escape | First press empties it, second closes the panel |
| Element entry | Keyboard focus | Arrow keys or Tab from the field | Ring moves in the grid; the drop mark follows; Enter inserts |

### Pressing an entry, and dragging it in

![Pressing an entry, and dragging it in](../images/canvas-redesign/CanvasRedoEditInsert-3.png)

### The Components group

![The Components group](../images/canvas-redesign/CanvasRedoEditInsert-4.png)

## Edit on the canvas · the Insert panel (2)

Source: [CanvasRedoEditInsert2.dc.html](../source/CanvasRedoEditInsert2.dc.html). “Insert” in the tool bar opens every element in three groups and your own components. The panel says where the element will land, and the frame shows it.

### Where it will land

![Where it will land](../images/canvas-redesign/CanvasRedoEditInsert2-1.png)

| Control or element | State | What causes it | What happens next |
|---|---|---|---|
| Drop mark | After the selection | A thing that holds nothing is selected | New element is its next neighbour |
| Drop mark | Inside | A container is selected | New element is the last thing inside |
| Drop mark | End of the page | Nothing is selected | The view moves to show the new element |
| Insert on the plane | No frame entered | Insert pressed with one frame selected | That frame is entered first; with none selected the panel says “Open a frame first” and offers “New frame” |

### No frame open, or out of view

![No frame open, or out of view](../images/canvas-redesign/CanvasRedoEditInsert2-2.png)

| Control or element | State | What causes it | What happens next |
|---|---|---|---|
| New frame | Resting | Click | An empty frame is added in the middle of the view and entered |
| Inserted element | Out of view | It lands below or beside what is on screen | The view moves to it in 250ms; if the person has moved the view meanwhile, a message with “Show it” instead |
| Insert | Frame draws itself while running | First change to it | The question before the first hand change is asked first |

## Edit on the canvas · elements, pictures, the empty frame

Source: [CanvasRedoEditElements.dc.html](../source/CanvasRedoEditElements.dc.html). What each element looks like the moment it is inserted, how a picture gets in, and how an empty frame helps you start.

### Every element, as inserted inside a frame

![Every element, as inserted inside a frame](../images/canvas-redesign/CanvasRedoEditElements-1.png)

| Control or element | State | What causes it | What happens next |
|---|---|---|---|
| Container | Empty | Just inserted | Dashed outline and line are shown by the editor only; they go when something is inside; new things stack downward |
| Container, line, input, text area, dropdown, table, image | Width | Inserted | Fills the width of what holds it |
| Text, link, button, list, checkbox | Words | Inserted | Sample words; typing starts at once for Text so they can be replaced |
| Icon | Default star | Inserted | Another one is chosen in the right panel |
| Image | No picture yet | Inserted from the panel | The file window opens; closing it leaves the placeholder |
| Any element | Just inserted | Insert | Selected, 16px gap to its neighbours, size badge for 1 second |

### A picture: upload, drop, paste

![A picture: upload, drop, paste](../images/canvas-redesign/CanvasRedoEditElements-2.png)

| Control or element | State | What causes it | What happens next |
|---|---|---|---|
| Choose a file | Resting | Click | File window opens for PNG, JPG, GIF, WebP or SVG files |
| File from the computer | Dragged over a frame | Drag | Dashed edge and drop mark; dropped outside a frame it becomes a new picture frame (as today) |
| Paste | Picture on the clipboard | Ctrl + V inside a frame | Lands where Insert would put it; on a selected picture it replaces that picture |
| Picture | Uploading | A file was chosen, dropped or pasted | Placeholder with percent; you can go on working; Delete cancels the upload |
| Message “This picture is too big. Use one under 3 MB.” | Shown | The file is bigger than the room left in the frame; the number is that room, rounded down | Nothing changes; stays until OK or Escape |
| Replace picture… | Too big | The new file is bigger than the room left in the frame | The same message; the old picture stays |
| Upload | Failed | No connection or the server refused | “The picture was not added. Try again.” with “Try again” |
| File that is not a picture | Refused | Dropped or pasted | “This kind of file cannot go inside a frame.”; nothing changes |

### A picture that does not get in

![A picture that does not get in](../images/canvas-redesign/CanvasRedoEditElements-3.png)

### Empty frame: hint and starting layouts

![Empty frame: hint and starting layouts](../images/canvas-redesign/CanvasRedoEditElements-4.png)

| Control or element | State | What causes it | What happens next |
|---|---|---|---|
| Card “This frame is empty” | Shown | The frame has nothing in it, also after Undo back to empty | Goes as soon as something is inserted |
| Blank | Resting | Click | The card goes for this visit; the Insert button gets one soft pulse |
| Sign in | Resting | Click | Adds heading, two inputs, button and picture as ordinary elements; one Undo removes them all |
| Empty frame | On the plane | Not entered | White frame with its name; double click opens it |

## Edit on the canvas · right-click menus and keyboard shortcuts

Source: [CanvasRedoEditMenus.dc.html](../source/CanvasRedoEditMenus.dc.html). Every menu lists all its items; what cannot be done now is greyed, not hidden.

### Right-click menus

![Right-click menus](../images/canvas-redesign/CanvasRedoEditMenus-1.png)

| Control or element | State | What causes it | What happens next |
|---|---|---|---|
| Menu | Open | Right click, the Menu key, or Shift + F10 | Appears in 120ms at the pointer, flipped to stay in the window; right click on something unselected selects it first |
| Menu item | Pointed at / focused | Pointer or arrow keys | Highlighted; Enter runs it; typing a first letter jumps to it |
| Menu item | Unavailable | Nothing copied (Paste); not moved freely (Bring to front, Send to back); no words (Edit text); not a group (Ungroup) | Greyed and cannot be chosen; a hint says why |
| Menu | Closed | Escape, a click outside, or choosing an item | The selection stays |
| Delete | Done | Click, or Del | Goes at once with a message with “Undo” (6000ms); frames go to Recently deleted |
| Change size ›, Download ›, Align › | Submenu | Point or Right arrow | Opens beside the menu; Left arrow goes back |
| Align, Equal gaps | Unavailable | One element in a row or column; equal gaps need three | Greyed; a hint says why |

### Submenus and an unavailable item

![Submenus and an unavailable item](../images/canvas-redesign/CanvasRedoEditMenus-2.png)

### Keyboard shortcuts list

![Keyboard shortcuts list](../images/canvas-redesign/CanvasRedoEditMenus-3.png)

| Control or element | State | What causes it | What happens next |
|---|---|---|---|
| List | Open | Press ? or choose “Keyboard shortcuts” in a menu | Dialog in 180ms; focus stays inside it |
| List | Closed | Escape, the cross, or a click outside | Focus returns to where it was |
| Keys | On a Mac | The computer is a Mac | Ctrl reads ⌘ and Alt reads ⌥ |
| One-letter keys | Off | While typing in a field, note or text, or while Try it runs | The letter is typed |
| Enter, Escape in any text field | Composing | Telex, VNI or another input method is building a word | They belong to the input method; nothing is sent, applied or closed |

## The plane · frames, new frame, hand, zoom and map

Source: [CanvasRedoEditPlane.dc.html](../source/CanvasRedoEditPlane.dc.html). What happens outside a frame. Everything that works today stays.

### Frames on the plane

![Frames on the plane](../images/canvas-redesign/CanvasRedoEditPlane-1.png)

| Control or element | State | What causes it | What happens next |
|---|---|---|---|
| Frame | Selected | Click it or its name | Handles and a small toolbar above it: Open, Comment, Duplicate, Delete. Right click has these and the rest, “Try it” and “Change size” among them |
| Order number | Beside the frame | The frames list is open | The frame’s place in that list |
| Frame | Dragged | Drag | Guides line it up with other frames and notes; no change inside the frame |
| Frame | Resized | Drag a handle | Width is never under 320; the page inside lays itself out again |
| Frame name | Renaming | Double click the name, or F2 | A field in place; Enter keeps, Escape cancels; while an input method is composing, both belong to it |
| “Comment” on a frame | Resting | Click it in the small toolbar or the right-click menu | A comment box opens on the middle of the frame |
| Frames, notes, labels | Several selected | Shift + click, or drag a rubber band on the empty plane | Move, duplicate and delete together |
| Try it | Running | I, or “Try it” in the right-click menu | The frame takes clicks and keys; a “Stop” chip; Escape or a click on the plane ends it |

### Renaming, Try it, a big canvas

![Renaming, Try it, a big canvas](../images/canvas-redesign/CanvasRedoEditPlane-2.png)

| Control or element | State | What causes it | What happens next |
|---|---|---|---|
| New frame, Duplicate | Available | However many frames and pages the canvas has | The frame is added |
| A picture or file | Refused | The frame would be over 5 MB | Nothing is added; a message says why |

### A frame an AI saved last

![A frame an AI saved last](../images/canvas-redesign/CanvasRedoEditPlane-3.png)

| Control or element | State | What causes it | What happens next |
|---|---|---|---|
| Green outline and AI name | Shown | An AI saved the frame last | Stays at every zoom; pointing at the name says “Antigravity changed this frame” |
| Green outline and AI name | Gone | A person saves the frame | The frame looks like any other |

### Zoomed far out: frames stay live pages

![Zoomed far out: frames stay live pages](../images/canvas-redesign/CanvasRedoEditPlane-4.png)

| Control or element | State | What causes it | What happens next |
|---|---|---|---|
| Frame | Live | Any zoom, 10% to 400% | The real page is drawn; it is never swapped for a picture or an outline |
| Frame | Out of view | It is moved off the screen | Not drawn until it comes back |
| Frame | Double click | Under 40% | Zooms to 40% or more and opens it |
| Comment pin | Any zoom | Always | Sits at its place on the frame, at its own size |

## The plane · frames, new frame, hand, zoom and map (2)

Source: [CanvasRedoEditPlane2.dc.html](../source/CanvasRedoEditPlane2.dc.html). What happens outside a frame. Everything that works today stays.

### New frame

![New frame](../images/canvas-redesign/CanvasRedoEditPlane2-1.png)

| Control or element | State | What causes it | What happens next |
|---|---|---|---|
| Frame tool | On | Click “Frame” or press B | Cross pointer; a bar with the other ways to add a frame |
| Box | Drawing | Press and drag on the plane | Size badge follows; Escape cancels |
| Box | Released | Mouse up | Empty frame of that size (never narrower than 320); tool returns to Select |
| Plane | Click without dragging | Frame tool on | A phone frame 390 × 844 is placed there |
| From a file…, Sketch…, Diagram… | Resting / unavailable | Click | Adds that kind of frame as today; Sketch and Diagram are greyed when not offered here |

### Hand tool

![Hand tool](../images/canvas-redesign/CanvasRedoEditPlane2-2.png)

| Control or element | State | What causes it | What happens next |
|---|---|---|---|
| Hand | Resting | Click “Hand”, press H, or hold Space | Open hand pointer; nothing can be selected or moved |
| Hand | Dragging | Press and drag | The view follows the pointer; release stops; the middle mouse button does the same |
| Space | Released | Let go | Back to the tool used before |

### Zoom control and map

![Zoom control and map](../images/canvas-redesign/CanvasRedoEditPlane2-3.png)

| Control or element | State | What causes it | What happens next |
|---|---|---|---|
| Minus, Plus | Resting / unavailable at 10% and 400% | Click, or Ctrl − / Ctrl + | Steps the zoom around the middle of the view in 250ms |
| Percent | Resting | Click it | Back to 100% |
| Fit | Resting | Click, or 0 | Everything on this page tab is shown; 2 fits the selection, 1 shows the selected frame at 100% |
| Map | Shown / hidden | M, or the plane menu | Remembered on this computer |
| Map | Dragging | Press and drag the box, or click a spot | The view moves there |
| Wheel over the plane or over a frame | Moves the view | Scroll; Shift + scroll for sideways; also inside an open frame | The plane moves; the page in the frame does not scroll |
| Ctrl/⌘ + wheel, over a frame too | Zooms | Scroll with Ctrl or ⌘ held | Zooms around the pointer |
| Wheel over a frame | Scrolls the page (the one exception) | “Try it” is on, or in Present | The page scrolls; the view stays |

## The plane · notes, arrows, labels and comments

Source: [CanvasRedoEditMarks.dc.html](../source/CanvasRedoEditMarks.dc.html). The things that sit beside frames, each with its tool.

### Note

![Note](../images/canvas-redesign/CanvasRedoEditMarks-1.png)

| Control or element | State | What causes it | What happens next |
|---|---|---|---|
| Note tool | On | “Note” or N | Click the plane to place a note and type; the tool returns to Select |
| Note | Typing | Just placed, or double click | Grows downward with the words; Escape or a click outside keeps them |
| Note | Selected | Click | Colour swatches, Delete, handles; drag moves it; initials show who wrote it |
| Note | Empty when left | Nothing typed | It is removed |

### Arrow

![Arrow](../images/canvas-redesign/CanvasRedoEditMarks-2.png)

| Control or element | State | What causes it | What happens next |
|---|---|---|---|
| Arrow tool | On | “Arrow” or A | Frames and notes outline under the pointer as possible starts |
| Arrow | Drawing | Drag from a frame or note | Dashed line follows; release on a second one joins them, on empty plane cancels |
| Arrow | Selected | Click the line | Label and Delete; it follows when either end moves |
| Arrow label | Typing | Double click the line, or Label | Enter keeps; empty removes the label |

### Words on an arrow, and an empty comment

![Words on an arrow, and an empty comment](../images/canvas-redesign/CanvasRedoEditMarks-3.png)

### Escape on a comment with words

![Escape on a comment with words](../images/canvas-redesign/CanvasRedoEditMarks-4.png)

| Control or element | State | What causes it | What happens next |
|---|---|---|---|
| Keep writing | Focused when it opens | Click, Enter or Escape | Back to the draft, words as they were |
| Discard | Resting | Click | The draft and its pin go |

## The plane · notes, arrows, labels and comments (2)

Source: [CanvasRedoEditMarks2.dc.html](../source/CanvasRedoEditMarks2.dc.html). The things that sit beside frames, each with its tool.

### Label (the Text tool on the plane)

![Label (the Text tool on the plane)](../images/canvas-redesign/CanvasRedoEditMarks2-1.png)

| Control or element | State | What causes it | What happens next |
|---|---|---|---|
| Text tool | On the plane | “Text” or T outside a frame | Click places a label and starts typing |
| Text tool | Inside a frame | T while inside | Click places a Text element where the drop mark shows |
| Label | Selected | Click | Small, Medium, Large; Delete; drag moves it |
| Label | Empty when left | Nothing typed | It is removed |

### Comment

![Comment](../images/canvas-redesign/CanvasRedoEditMarks2-2.png)

| Control or element | State | What causes it | What happens next |
|---|---|---|---|
| Comment tool | On | “Comment” or C | Click a frame, an element or the plane |
| Draft | Open | A spot was clicked | The box has focus; @ suggests people; Escape closes an empty draft, and asks “Discard this comment?” if there are words |
| Send | Unavailable | The box is empty, or a file is still uploading | Cannot be pressed |
| Ctrl/⌘ + Enter | Sends | There are words or a file | The comment is sent; Enter alone is a new line |
| Enter, Escape | Composing | Telex, VNI or another input method is building a word | They belong to the input method; nothing is sent or closed |
| Pin | On an element | Sent on an element | Follows the element when it moves or is reordered |
| Pin | Clicked | Click | The thread opens in a card beside the pin; the list stays in the Comments tab |

### The comment box near the bottom edge

![The comment box near the bottom edge](../images/canvas-redesign/CanvasRedoEditMarks2-3.png)

| Control or element | State | What causes it | What happens next |
|---|---|---|---|
| Comment box | Below the pin (usual) | There is room above the tool bar | Opens under the spot |
| Comment box | Flipped above the pin | The spot is near the bottom edge | Stays clear of the tool bar and inside the plane |
| Write / Preview | One is on | Click | Preview shows the words formatted; the toolbar shows on Write only |
| Bold, Italic, Code words, Bullet list | Resting | Click | Marks the selected words |
| Attach | Resting | Click, or paste or drop a file on the box | The file uploads; a chip reads “Uploading…”, then “Attached” or “Failed” |

## Left panel · pages

Source: [CanvasRedoPanelPages.dc.html](../source/CanvasRedoPanelPages.dc.html). Pages sit at the top of the left panel instead of the bottom bar. Each row says how many frames the page holds; from 6 pages there is a search box.

### Pages list: resting, pointed at, focus, rename

![Pages list: resting, pointed at, focus, rename](../images/canvas-redesign/CanvasRedoPanelPages-1.png)

| Control or element | State | What causes it | What happens next |
|---|---|---|---|
| Page row | Selected | Click it, or Enter on it | The plane shows that page at the place and zoom you left it |
| Page row | Pointed at or keyboard focus | Pointer over it, or arrows from the list | A “…” button appears; right click or Shift + F10 opens the same menu |
| Page row | Renaming | Double click, F2, or “Rename” in its menu | Enter or leaving keeps the new name; Escape puts the old one back; an empty name keeps the old one; while an input method is composing, Enter and Escape belong to it |
| Frame count on a row | Shown | Always | The number of frames on that page |
| “+” | Resting | Click | A page “Page 4” is added at the end, opened, with its name ready to type |

### Page menu

![Page menu](../images/canvas-redesign/CanvasRedoPanelPages-2.png)

| Control or element | State | What causes it | What happens next |
|---|---|---|---|
| Move up, Move down | Available / unavailable | The page is or is not at an end | The page moves one place; the same move by dragging |
| Delete page | Unavailable | It is the only page | The hint says “A canvas needs at least one page” |
| Page menu | Open | “…”, right click or Shift + F10 | Arrows move, Enter acts, Escape or a click outside closes it and focus returns to the row |

### Reorder pages by drag

![Reorder pages by drag](../images/canvas-redesign/CanvasRedoPanelPages-3.png)

| Control or element | State | What causes it | What happens next |
|---|---|---|---|
| Page row | Dragged | Press and move more than 4px | The row lifts; an orange line marks the place it will go |
| Page row | Dropped | Release over a place | New order is saved; Undo puts it back |
| Page row | Cancelled | Escape, or release outside the list | Nothing changes |

### Delete a page

![Delete a page](../images/canvas-redesign/CanvasRedoPanelPages-4.png)

| Control or element | State | What causes it | What happens next |
|---|---|---|---|
| Delete page | Page has frames, notes or comments | Choose “Delete page” | A dialog says what moves; “Cancel” or Escape keeps the page |
| Delete page | Empty page | Choose “Delete page” | Deleted at once with “Undo” for 6 seconds |
| Message with Undo | Shown | A page was deleted | “Undo” or Ctrl + Z returns the page with its frames, notes, arrows and comments |
| Delete page | Refused | A frame on it is being edited by someone else | Nothing is deleted; the sentence above is shown |

### Many pages, search and long names

![Many pages, search and long names](../images/canvas-redesign/CanvasRedoPanelPages-5.png)

| Control or element | State | What causes it | What happens next |
|---|---|---|---|
| “+” | Available | However many pages the canvas has | A page is added |
| Search box | Shown | 6 or more pages | Typing keeps the matching names; accents and capitals are ignored |
| Search box | Has words | Escape | Empties it; while an input method is composing, Escape belongs to it |
| Page count | Shown | 6 or more pages | The title reads “Pages · 14” |
| Page name | Cut with “…” | Longer than the row | Resting on it for 500ms shows the whole name |
| List | Scrolls | More pages than fit | Only the list scrolls |
| List | Loading | The canvas is opening | Three grey bars stand in for rows; nothing can be clicked |

### Loading, failed, read only

![Loading, failed, read only](../images/canvas-redesign/CanvasRedoPanelPages-6.png)

| Control or element | State | What causes it | What happens next |
|---|---|---|---|
| “Try again” | Shown | The canvas could not be read | Reads it again |
| Pages | Read only | You may not change this canvas | Pages can be switched; add, rename, drag and delete are not shown |

## Left panel · frames

Source: [CanvasRedoPanelFrames.dc.html](../source/CanvasRedoPanelFrames.dc.html). The list of frames on the open page. Its order is the order Present steps through; each row shows the order number, a live picture, the kind and the size.

### Frame rows

![Frame rows](../images/canvas-redesign/CanvasRedoPanelFrames-1.png)

| Control or element | State | What causes it | What happens next |
|---|---|---|---|
| Picture in the row | Live | Always | Shows the frame as it is now, and follows every change |
| Kind icon | Page, picture, Sketch or Diagram | What the frame holds | A different icon for each; its name shows after 500ms |
| Order number | 1, 2, 3 … | The place in the list | The same number sits on the frame on the plane |
| Frame row | Selected | Click it | The frame is selected and the plane moves to show it; Properties shows it |
| Frame row | Double click or Enter | Open | Zooms to the frame and goes inside it |
| Frame row | Several selected | Shift click for a range, Ctrl click for one | The same frames are selected on the plane |
| Comment count | Shown / not shown | The frame has open comments or not | Click the number to open Comments for that frame |

### Search

![Search](../images/canvas-redesign/CanvasRedoPanelFrames-2.png)

| Control or element | State | What causes it | What happens next |
|---|---|---|---|
| Search button | Open | Click the magnifier, or Ctrl + F with the panel focused | A field appears and takes the keyboard |
| Search field | Typing | Each letter | The list keeps matching names; accents and capitals are ignored |
| Search field | No match | Nothing on this page matches | “Search all pages” lists matches under their page; picking one switches page |
| Search field | Closed | Escape or the cross | The full list returns at the same scroll place |
| Drag to reorder | Unavailable | A search is on | Rows cannot be dragged until the search is closed |

### Reorder, rename, row menu

![Reorder, rename, row menu](../images/canvas-redesign/CanvasRedoPanelFrames-3.png)

| Control or element | State | What causes it | What happens next |
|---|---|---|---|
| Frame row | Dragged | Press and move | A line shows the new place; frames on the plane do not move |
| Present order | Set by hand | A drop, or Alt + up and down arrows | Present follows this list; Undo restores the order |
| Present order | Not yet set by hand | Nobody has dragged a row | Follows the plane, left to right then top to bottom |
| Rename | Typing | F2, double click on the name, or the menu | Enter or leaving saves; Escape cancels; while an input method is composing, both belong to it |
| Row menu | Open | “…” or right click | The frame menu, word for word as on the plane, “Comment” included |
| Delete frame | Chosen | Menu or Del | The frame moves to Recently deleted; a message with “Undo” shows for 6 seconds |

### Order numbers on the plane

![Order numbers on the plane](../images/canvas-redesign/CanvasRedoPanelFrames-4.png)

| Control or element | State | What causes it | What happens next |
|---|---|---|---|
| Order badge | Shown | The frames list is open | Each frame carries its number; a drag in the list renumbers them at once |
| Order badge | Not shown | Inside a frame, or the panel is hidden | The frames are left clean |

### 80 frames with long names

The list scrolls on its own; pages above and Recently deleted below stay put.

![80 frames with long names](../images/canvas-redesign/CanvasRedoPanelFrames-5.png)

| Control or element | State | What causes it | What happens next |
|---|---|---|---|
| Frame list | Scrolling | More rows than fit | Only the list scrolls; selecting a frame on the plane scrolls its row into view |
| Frame name | Cut | Longer than the row | A hint with the whole name after 500ms |
| Frame tool, Duplicate, adding by drop | Available | However many frames the canvas has | The frame is added |

### Empty, loading, read only

![Empty, loading, read only](../images/canvas-redesign/CanvasRedoPanelFrames-6.png)

| Control or element | State | What causes it | What happens next |
|---|---|---|---|
| “New frame” | Resting | The page has no frames | Adds a blank frame in the middle of the view and selects it |
| Frame rows | Read only | You may not change this canvas | Select, search and open comment counts work; order and names cannot change |

## Left panel · layers

Source: [CanvasRedoPanelLayers.dc.html](../source/CanvasRedoPanelLayers.dc.html). Inside a frame the left panel lists what is in it, as a tree. Names, order, hidden and locked belong to the design and are saved with the frame.

### Tree: none, empty, open, closed, selected

![Tree: none, empty, open, closed, selected](../images/canvas-redesign/CanvasRedoPanelLayers-1.png)

| Control or element | State | What causes it | What happens next |
|---|---|---|---|
| Arrow beside a container | Open / closed | Click it, or Left and Right arrows | Children are shown or hidden in the list only |
| Layer row | Selected | Click it, or click the element on the frame | The element is outlined on the frame; parents open and the row scrolls into view |
| Layer row | Pointed at | Pointer over it | The element is outlined thinly on the frame |
| Name | Given automatically | Nobody renamed it | Its words, else its kind: Text, Button, Container, Picture, Input |

### Hide, show, Lock and unlock

![Hide, show, Lock and unlock](../images/canvas-redesign/CanvasRedoPanelLayers-2.png)

| Control or element | State | What causes it | What happens next |
|---|---|---|---|
| Eye | Hide | Click it, or Ctrl + Shift + H | The element disappears from the design, also in Present and exports; the row stays, greyed |
| Eye | Show | Click the crossed eye | The element returns where it was |
| Lock | Locked | Click the lock, or Ctrl + Shift + L | The element cannot be selected or moved on the frame; it can still be selected in this list |
| Lock | Unlocked | Click the closed lock | It can be selected on the frame again |

### Rename, reorder, move into a container

![Rename, reorder, move into a container](../images/canvas-redesign/CanvasRedoPanelLayers-3.png)

| Control or element | State | What causes it | What happens next |
|---|---|---|---|
| Layer name | Typing | Double click, or F2 | Enter or leaving saves the name in the design; Escape cancels; an empty name returns to the automatic one |
| Layer row | Over a gap | Drag between two rows | An orange line shows the new order; the frame shows the same place |
| Layer row | Over a container | Drag onto its row | The container is outlined; resting 500ms opens it; release puts the element inside, last |
| Layer row | Not allowed | Over itself, its own children, or something that cannot hold others | No mark; release changes nothing |
| Layer row | Cancelled | Escape while dragging | Nothing changes |

### Several selected, group and ungroup

![Several selected, group and ungroup](../images/canvas-redesign/CanvasRedoPanelLayers-4.png)

| Control or element | State | What causes it | What happens next |
|---|---|---|---|
| Layer rows | Several selected | Shift click for a range, Ctrl click for one | All are outlined on the frame; Properties shows shared values |
| Group | Available / unavailable | Two or more with the same parent, or not | They are wrapped in a new “Group” in the same place; looks do not move |
| Ungroup | Available / unavailable | A group is selected, or not | Its contents return to the parent; the group goes away |
| Delete | Chosen | Menu or Del | Removed from the frame; Undo returns it |

## Left panel · recently deleted and the folded rail

Source: [CanvasRedoPanelDeleted.dc.html](../source/CanvasRedoPanelDeleted.dc.html). Deleted frames and pages, with who deleted them and when. In a window 1100px or narrower the left panel folds to icons and opens over the plane.

### The row at the foot of the panel

![The row at the foot of the panel](../images/canvas-redesign/CanvasRedoPanelDeleted-1.png)

| Control or element | State | What causes it | What happens next |
|---|---|---|---|
| “Recently deleted” | With a number | Something on this canvas was deleted | Opens the list in the left panel |
| “Recently deleted” | No number | Nothing is deleted | Still opens, showing the empty state |

### The list

![The list](../images/canvas-redesign/CanvasRedoPanelDeleted-2.png)

| Control or element | State | What causes it | What happens next |
|---|---|---|---|
| Bring back | Resting | Click it | The frame or page returns to its old place with its content, notes, arrows and comments, and is selected |
| Bring back | Old place taken | Something now sits where it was | It is put in the nearest free space |
| Bring back | Frame whose page is deleted | Its page is also in this list | Its page is brought back with it |
| Bring back | Working | The request is running | All “Bring back” buttons are off until it ends |
| Back arrow or cross | Resting | Click, or Escape | Returns to pages and frames |

### Bring back on a big canvas

![Bring back on a big canvas](../images/canvas-redesign/CanvasRedoPanelDeleted-3.png)

| Control or element | State | What causes it | What happens next |
|---|---|---|---|
| Bring back | Available | However many frames and pages the canvas has | The frame or page returns |
| Message | Shown | Something was brought back | “Show it” moves the plane to it |

### Folded rail and its fly-out panel

![Folded rail and its fly-out panel](../images/canvas-redesign/CanvasRedoPanelDeleted-4.png)

| Control or element | State | What causes it | What happens next |
|---|---|---|---|
| Rail icon | Pointed at or focus | Pointer or Tab | The name shows after 500ms |
| Fly-out | Open | Click an icon, or Enter on it | The list opens over the plane; the plane does not resize; focus goes into the list |
| Fly-out | Closed | Escape, a click outside, or the same icon again | Focus returns to the icon |
| Fly-out | Switched | Click another icon | It shows that list |
| Fly-out | While dragging a row | A drag started inside it | Stays open until the drag ends |

## Right panel · Properties (frame, text, button, container)

Source: [CanvasRedoPanelProps.dc.html](../source/CanvasRedoPanelProps.dc.html). What the Properties tab shows for each kind of selection. With nothing selected there is no right panel. Panels are drawn at full length; in the window the tab row stays and the groups scroll. Every change shows on the frame at once and can be undone.

### A frame, a text

![A frame, a text](../images/canvas-redesign/CanvasRedoPanelProps-1.png)

| Control or element | State | What causes it | What happens next |
|---|---|---|---|
| Right panel | Not shown | Nothing is selected and no frame is open | The plane takes its space; it opens again when something is selected |
| Properties tab | Frame selected | Click a frame or its row | Name, place, size and the frame's own settings |
| Screen size | Menu open | Click it | Desktop, Laptop, Wide, Tablet, Phone, Custom; the frame takes that size at once |
| Width of a frame | Too small | A width under 320 | 320 is used and shown |
| Text selected | Resting | Click a text once | Double click edits the words on the frame |
| Number field | Arrows | Up or Down in the field; with Shift | Changes by 1; by 10 |

### A button, a container

![A button, a container](../images/canvas-redesign/CanvasRedoPanelProps-2.png)

| Control or element | State | What causes it | What happens next |
|---|---|---|---|
| Words | Typing | Type in the field | The button's words change as you type; one undo step |
| Move freely | In line / Move freely | Click one of the two | In line: its container places it and X and Y are greyed. Move freely: X and Y place it anywhere |
| X, Y | Unavailable | “In line” is chosen | Greyed; the line under them says why |
| Width is, Height is | Fixed, Fill, Fit content | Choose in the list | Fill takes the room of the container; Fit content follows what is inside |
| Arrange the contents | Off / on | Click the switch on a container or frame | On: contents line up with the direction, gap, padding and alignment below |
| Alignment | One of nine | Click a dot, or arrows | Contents move to that side or the middle |
| Each corner | Open | Click it | Four fields, one per corner |
| Value that does not apply | Not shown | The element cannot use it | The group is left out, so no control does nothing |

## Right panel · Properties (image, input, several)

Source: [CanvasRedoPanelPropsMore.dc.html](../source/CanvasRedoPanelPropsMore.dc.html). A picture, an input box, and several things at once.

### Image, input, several elements

![Image, input, several elements](../images/canvas-redesign/CanvasRedoPanelPropsMore-1.png)

| Control or element | State | What causes it | What happens next |
|---|---|---|---|
| Replace picture… | Resting | Click | A file window; the new picture takes the same place and size |
| Replace picture… | Too big | The file is over the limit | “This picture is too big. Use one under 3 MB.” (the room left in the frame); nothing changes |
| Field | Mixed | The selected elements differ | Typing or choosing sets all of them in one undo step |
| Align buttons | Resting | Click one | The elements line up within 1px; one undo step |
| Space across, Space down | Available | 3 or more selected | Gaps become equal within 1px; the first and last stay |
| Space across, Space down | Unavailable | Fewer than 3 selected | Greyed; the hint says “Select 3 or more” |
| Words, Description | Not shown | Several selected | One-element fields are left out |

### Groups and fields: closed, open, focus, errors

![Groups and fields: closed, open, focus, errors](../images/canvas-redesign/CanvasRedoPanelPropsMore-2.png)

| Control or element | State | What causes it | What happens next |
|---|---|---|---|
| Group heading | Open / closed | Click, Enter or Space | The choice is remembered for that group on this computer |
| “Advanced” | Closed (first time) | Nobody opened it | Technical settings are hidden |
| “Advanced” | Open | Click its heading | Shows the name in the code, kind of element, extra style rules and the code view |
| Field | Not accepted | Text that is not a usable value | Old value stays; the sentence under it says what to type |
| Field | Unavailable | The value is set by the container | The line under it says why |
| Padding | Four numbers | In “Auto layout” only | Space inside, per side; “Spacing” holds the space around the element |

## Right panel · Properties (link, icon, form elements, list, table)

Source: [CanvasRedoPanelPropsContent.dc.html](../source/CanvasRedoPanelPropsContent.dc.html). The panels of the other elements. Groups that are the same as on the earlier boards behave the same.

### Link

![Link](../images/canvas-redesign/CanvasRedoPanelPropsContent-1.png)

| Control or element | State | What causes it | What happens next |
|---|---|---|---|
| Words | Typing | Type in the field | The link's words change as you type |
| Web address | Set | Type an address and press Enter | In Present a click opens it in a new tab |
| Web address | Not accepted | The text is not an address | Old address stays; the sentence says what to type |
| Web address | Unavailable | A frame is chosen under “When clicked” | A link goes to one place; choose “Do nothing” to type an address again |

### Icon and its chooser

![Icon and its chooser](../images/canvas-redesign/CanvasRedoPanelPropsContent-2.png)

| Control or element | State | What causes it | What happens next |
|---|---|---|---|
| “Change icon” | Open | Click it, or Enter | The chooser opens beside the panel; the search field has focus |
| Icon in the chooser | Current / focused | It is in use / arrows | Click or Enter swaps the icon, keeps size and colour, and closes |
| Search | No match | No icon has that name | A sentence with words to try |
| Chooser | Closed | Escape or a click outside | Nothing changes |

## Right panel · Properties (link, icon, form elements, list, table) (2)

Source: [CanvasRedoPanelPropsContent2.dc.html](../source/CanvasRedoPanelPropsContent2.dc.html). The panels of the other elements. Groups that are the same as on the earlier boards behave the same.

### Text area, checkbox, dropdown

![Text area, checkbox, dropdown](../images/canvas-redesign/CanvasRedoPanelPropsContent2-1.png)

| Control or element | State | What causes it | What happens next |
|---|---|---|---|
| Lines shown | Typing | Type a number from 2 to 20 | The box grows or shrinks |
| “Ticked at start” | Off / on | Click the switch | The box is empty or ticked when the frame opens |
| “Must be filled in”, “Must be ticked” | Off / on | Click the switch | In Present the form cannot be sent without it |
| “Chosen at start” | List open | Click it | Lists the choices and “Nothing” |

## Right panel · Properties (choices, list, table)

Source: [CanvasRedoPanelPropsLists.dc.html](../source/CanvasRedoPanelPropsLists.dc.html). Editing the choices of a dropdown, and the panels of a list and a table.

### Editing the choices of a dropdown (list items work the same)

![Editing the choices of a dropdown (list items work the same)](../images/canvas-redesign/CanvasRedoPanelPropsLists-1.png)

| Control or element | State | What causes it | What happens next |
|---|---|---|---|
| “Add choice”, “Add item” | Resting | Click | A row is added at the end with its words ready to type |
| Choice | Typing | Double click it, or Enter | Enter or leaving keeps; Escape puts the old words back; empty removes the row |
| Choice | Dragged | Drag its grip, or Alt + arrows | A line shows the new place; the frame follows on release |
| Cross | Resting | Click | Removes the row; Undo returns it |
| Cross | Unavailable | Only one row is left | Greyed; a dropdown or list needs one |

### List and table

![List and table](../images/canvas-redesign/CanvasRedoPanelPropsLists-2.png)

| Control or element | State | What causes it | What happens next |
|---|---|---|---|
| Markers | Dots, Numbers, None | Choose one | Every item of the list shows it |
| “Add row”, “Add column” | Resting | Click | Added after the selected cell, or at the end with no cell selected |
| “Remove row”, “Remove column” | Unavailable | Only one is left, or no cell is selected | Greyed |
| “First row is a heading” | On / off | Click the switch | The first row is bold and read as a heading |

## Right panel · Properties (shapes, notes, arrows, labels, other frames)

Source: [CanvasRedoPanelPropsShapes.dc.html](../source/CanvasRedoPanelPropsShapes.dc.html). Lines and shapes inside a frame, and the things that sit on the plane.

### Line, rectangle, ellipse

![Line, rectangle, ellipse](../images/canvas-redesign/CanvasRedoPanelPropsShapes-1.png)

| Control or element | State | What causes it | What happens next |
|---|---|---|---|
| Style | Solid, Dashed, Dotted | Choose in the list | The line or border is drawn that way |
| Direction | Across / Down | Click | The line turns; its length stays |
| Thickness | Typing | Type a number from 1 to 32 | Applied on Enter or leaving |
| Corner radius | Not shown | A line or an ellipse is selected | It has no corners |

### Note, arrow, label

![Note, arrow, label](../images/canvas-redesign/CanvasRedoPanelPropsShapes-2.png)

| Control or element | State | What causes it | What happens next |
|---|---|---|---|
| Note words | Typing | Click in the box | The note on the plane follows each letter and grows downward |
| Note colour | One of six | Click a circle | The note changes at once; one undo step |
| From, To | Read only | Always | Shows what the arrow joins |
| Label size | Small, Medium, Large | Click | The label changes at once |
| “Delete note”, “Delete arrow”, “Delete label” | Resting | Click, or Del | Removed at once; message with “Undo” for 6 seconds |

### Picture frame, Sketch frame, Diagram frame

![Picture frame, Sketch frame, Diagram frame](../images/canvas-redesign/CanvasRedoPanelPropsShapes-3.png)

| Control or element | State | What causes it | What happens next |
|---|---|---|---|
| “Replace content…” | Resting | Click | A file window; the frame keeps its place, size, name and comments |
| “Open Sketch”, “Open Diagram” | Resting | Click | Opens that editor; on saving, the frame shows the new version |
| “Open Sketch” | Read only | You may only view it | The right panel has the Comments tab only, so it is not shown |
| Sketch or Diagram | Missing | It was deleted elsewhere | The frame says so; the sentence offers to delete the frame |

## Right panel · colours, shared values, overrides and links

Source: [CanvasRedoPanelStyle.dc.html](../source/CanvasRedoPanelStyle.dc.html). Picking a colour, changing one thing or all that share a value, a value the frame overrides, and linking to another frame.

### Colour picker with shared colours

![Colour picker with shared colours](../images/canvas-redesign/CanvasRedoPanelStyle-1.png)

| Control or element | State | What causes it | What happens next |
|---|---|---|---|
| Colour field | Open | Click it, or Enter | The picker opens beside the panel; Escape or a click outside closes it |
| Shared colour | Chosen | Click a circle | The element follows that shared colour from now on |
| Own colour | Picking | Drag in the square or sliders | The frame changes while dragging; release is one undo step |
| Colour number | Not a colour | Letters outside 0 to F | Old colour stays and the sentence is shown |
| “Add to shared” | Available | Your own colour | Asks for a name, then adds it to Shared styles |
| Circle | Pointed at | Pointer over it | Its name shows after 500ms |

### “Change all 6 like this”

A plain change touches the selected element only. “Change all 6 like this” changes the shared colour or text style itself, and the field keeps showing its shared name.

![“Change all 6 like this”](../images/canvas-redesign/CanvasRedoPanelStyle-2.png)

| Control or element | State | What causes it | What happens next |
|---|---|---|---|
| Colour field | Own colour | You pick a colour for one element | Only that element changes; the field shows the colour number |
| Card | Shown | The element used a shared colour or text style that others use too | Offers the real count |
| “Change all 6 like this” | Pointed at or focus | Pointer or Tab | All 6 are marked, including those on other frames, which the card names (“and 2 on other frames”) |
| “Change all 6 like this” | Clicked | Click | The shared colour takes the new value; all 6 follow; the field shows “Accent” again; one Undo restores it all |
| Card | Gone | You select something else | Only the one element keeps your colour |

### A value the frame overrides

![A value the frame overrides](../images/canvas-redesign/CanvasRedoPanelStyle-3.png)

| Control or element | State | What causes it | What happens next |
|---|---|---|---|
| Notice | Shown | You set a value and the frame still shows another | Says why nothing changed |
| “Use my value” | Clicked | Click or Enter | Your value is applied to this element so that it wins; Undo restores |
| Notice | Cannot be applied | The frame forces its own value | A plain sentence; nothing else changes |

### Link to a frame

![Link to a frame](../images/canvas-redesign/CanvasRedoPanelStyle-4.png)

| Control or element | State | What causes it | What happens next |
|---|---|---|---|
| Go to frame | Do nothing | No link set | A click in Present does nothing |
| Go to frame | List open | Click it | Frames of all pages, grouped by page; the frame you are in cannot be picked |
| Go to frame | Chosen | Pick a frame | In Present a click goes there; one undo step |
| Go to frame | Frame was deleted | The linked frame is in Recently deleted | In Present, clicking says so |
| “Bring it back” | Resting | Click | The frame returns and the link works again |
| “Remove link” | Resting | Click | Back to “Do nothing”; one Undo restores the link |

## Right panel · Comments

Source: [CanvasRedoPanelComments.dc.html](../source/CanvasRedoPanelComments.dc.html). Threads of the whole canvas, newest first. A thread is tied to a spot on a frame or on the plane, shown by a numbered pin.

### List and filters

![List and filters](../images/canvas-redesign/CanvasRedoPanelComments-1.png)

| Control or element | State | What causes it | What happens next |
|---|---|---|---|
| Comments tab | With a number | There are open comments | The number is the open ones on this page |
| Thread card | Clicked | Click or Enter | Opens the thread; the plane moves to its pin, switching page if needed |
| Open, Resolved | One is always on | Click the other | The list swaps |
| This frame, Mine, Written by AI | On / off | Click | Narrows the list further; several can be on |
| This frame | Unavailable | No frame is selected | Greyed; the hint says “Select a frame” |
| Reopen | Resting | On a resolved thread | It is open again and its pin returns |

### An open thread

![An open thread](../images/canvas-redesign/CanvasRedoPanelComments-2.png)

| Control or element | State | What causes it | What happens next |
|---|---|---|---|
| “All comments” or Escape | Resting | Click | Back to the list at the same scroll place |
| Edit | Shown | A comment or reply of your own | The text turns into a field with “Save” and “Cancel” |
| Delete | Shown | The first comment of a thread, when it is yours | Asks “Delete this thread?” with “Cancel” focused; “Delete” removes the thread |
| Delete | Not shown | Replies, and other people's comments | A reply can only be edited |
| Show more | Shown | Over 8 lines | The whole comment shows; a picture opens large and Escape closes it |
| Create ticket | Resting | Click | A ticket with the comment and a link to the frame; message “Ticket created” |
| Copy link | Resting | Click | Link to the frame copied; message “Link copied” |
| AI team line | Waiting | A mentioned team has the comment | Replaced by its reply under its own name; an AI never resolves a person's thread |

### Writing a reply and mentions

![Writing a reply and mentions](../images/canvas-redesign/CanvasRedoPanelComments-3.png)

| Control or element | State | What causes it | What happens next |
|---|---|---|---|
| Send | Unavailable | The box is empty, or a file is still uploading | Cannot be sent |
| Ctrl/⌘ + Enter | Sends | There are words or a file | The reply is sent |
| Enter | New line | Press it in the box | Nothing is sent |
| Enter, Escape | Composing | Telex, VNI or another input method is building a word | They belong to the input method; nothing is sent, picked or closed |
| Write / Preview | One is on | Click | Preview shows the words formatted; the toolbar shows on Write only |
| Bold, Italic, Code words, Bullet list | Resting | Click | Marks the selected words |
| Attach | Uploading, attached, failed | Choose, paste or drop a file | A chip under the words says which |
| Mention list | Open | Type @ | Arrows move, Enter or Tab inserts, Escape closes only the list |
| Cancel or Escape | Empty draft | With the list closed | The box closes |
| Cancel or Escape | Words written | With the list closed | Asks “Discard this comment?”; “Keep writing” returns to the words |
| Send | Sending / failed | No connection | A spinner; on failure the text stays with “Try again” |

## Right panel · comment tool, AI, pins

Source: [CanvasRedoPanelCommentsMore.dc.html](../source/CanvasRedoPanelCommentsMore.dc.html). Empty states, the four ways of commenting, the AI that watches the comments, pins on the plane and the thread beside its pin.

### Empty, resolved just now, loading

![Empty, resolved just now, loading](../images/canvas-redesign/CanvasRedoPanelCommentsMore-1.png)

| Control or element | State | What causes it | What happens next |
|---|---|---|---|
| Resolve | Clicked | Resolve a thread | It leaves the open list, its pin goes, and “Undo” shows for 6 seconds |
| “Add a comment” | Resting | No comments | Switches to the Comment tool |
| Right panel | Viewer | You may only view this canvas | It has the Comments tab only; you can read and add comments; no editing controls |

### The Comment tool: Pin, Element, Box, Draw

![The Comment tool: Pin, Element, Box, Draw](../images/canvas-redesign/CanvasRedoPanelCommentsMore-2.png)

| Control or element | State | What causes it | What happens next |
|---|---|---|---|
| Way bar | Shown | The Comment tool is on (viewers too) | Sits above the tool bar; gone when another tool is chosen |
| Pin | On (first time) | Chosen | A click places a pin and opens a draft |
| Element | Pointing | Pointer over an element of a frame | It is outlined; a click pins the comment to it, and the pin follows it |
| Box | Dragging | Press and drag on a frame | A dashed box follows; release opens a draft for that area |
| Draw | Drawing | Press and drag freely | The line follows the pointer; release opens a draft |
| Any way | Cancelled | Escape while dragging or drawing | Nothing is made |
| Way | Remembered | Chosen | Stays until changed, while the canvas is open |

### AI watching the comments

![AI watching the comments](../images/canvas-redesign/CanvasRedoPanelCommentsMore-3.png)

| Control or element | State | What causes it | What happens next |
|---|---|---|---|
| “Connect an AI” | Resting | No AI is watching | Copies the line to give your AI; a message says so |
| AI line | Listening / Working | An AI is connected / is answering | Shows its name; with two or more, the number (names in a hint) |
| “Send together” | On (first time) | Chosen | New comments wait; “Send 3 to AI” sends them in one go |
| “Send at once” | On | Chosen | Each new comment goes to the AI as it is written |
| “Send 3 to AI” | Shown | Comments are waiting and “Send together” is on | Sends them; message “Sent 3 comments to AI” |
| “Send 3 to AI” | Sending | Clicked | Greyed until done |
| Cross | Resting | Click | Disconnects every AI watching this canvas |
| Any of these | Failed | No connection | “Could not send comments to AI”, “Could not change how comments are sent” or “Could not disconnect the AI”; nothing changes |

## Right panel · comment tool, AI, pins (2)

Source: [CanvasRedoPanelCommentsMore2.dc.html](../source/CanvasRedoPanelCommentsMore2.dc.html). Empty states, the four ways of commenting, the AI that watches the comments, pins on the plane and the thread beside its pin.

### Pins on the plane

![Pins on the plane](../images/canvas-redesign/CanvasRedoPanelCommentsMore2-1.png)

| Control or element | State | What causes it | What happens next |
|---|---|---|---|
| Pin | Pointed at | Pointer over it | A preview of the first comment and the number of replies |
| Pin | Clicked | Click or Enter | Opens its thread in a card beside the pin; the list stays in the Comments tab |
| Pin | Follows its element | The frame changes width or the element moves | Stays on the element; if it is gone, stays at the same spot of the frame |
| Pins close together | Grouped | Under 20px apart | “+2” opens a short list to choose from |
| New comment | Writing | Comment tool, click a spot | “Send” or Ctrl/⌘ + Enter sends; Enter is a new line; Escape closes an empty draft and asks “Discard this comment?” when there are words |
| New comment | Near the bottom edge | The spot is low on the plane | The box flips above the pin and stays clear of the tool bar |

## Right panel · comment tool, AI, pins (3)

Source: [CanvasRedoPanelCommentsMore3.dc.html](../source/CanvasRedoPanelCommentsMore3.dc.html). Empty states, the four ways of commenting, the AI that watches the comments, pins on the plane and the thread beside its pin.

### The thread floating beside its pin

![The thread floating beside its pin](../images/canvas-redesign/CanvasRedoPanelCommentsMore3-1.png)

| Control or element | State | What causes it | What happens next |
|---|---|---|---|
| Thread card | Resting | Click a pin, or a thread in the list | Opens beside the pin, clear of the tool bar; the numbered list stays in the right panel; the plane moves if the pin is out of sight |
| Reply box | Typing | Type in it | Write / Preview, the small toolbar and Attach; Ctrl/⌘ + Enter or “Reply” sends, Enter is a new line |
| “Edit” | Editing | Click it on your own comment | The words become a field with “Save” and “Cancel”; after saving it reads “(edited)” |
| AI line | Waiting to be sent | “Send together” is on and the comment has not been sent | “Send to AI” in the right panel sends it |
| AI line | Working | The AI received it | “Antigravity is working on it…” until it answers |
| AI line | Answered | The AI replied | Its reply shows under its name with an “AI” mark; the waiting line goes |
| “Resolve” | Resolved | Click it | The card closes, the pin goes, and “Resolved” shows with “Undo”; opened from the Resolved list, the card sits top left and offers “Reopen” |
| “Create ticket” | Resting | Click it | A ticket is made; its number takes the button’s place |
| Close | Resting | The cross, or Escape | The card closes; the pin stays |

## Right panel · Shared styles

Source: [CanvasRedoPanelShared.dc.html](../source/CanvasRedoPanelShared.dc.html). Today's design system: colours, text styles and components used by every frame of the canvas.

### Colours, text styles, components

![Colours, text styles, components](../images/canvas-redesign/CanvasRedoPanelShared-1.png)

| Control or element | State | What causes it | What happens next |
|---|---|---|---|
| Colour tile | Clicked | Click it | Opens the colour picker with its name; a change updates every use and can be undone |
| “Collect from frames” | Resting | Click | Adds colours and fonts found on the frames; if none, “No new colours found” |
| Text style | Clicked | Click it | Edit its font, size, weight and line height; every use follows |
| “Use styles from another canvas” | Picked | Choose a canvas of the project | Its shared styles apply here; editing them is done there |
| “Show styles as frames” | Resting | Click | Creates a page “Design System” of frames, or opens it if it exists |

### Save a selection as a component

![Save a selection as a component](../images/canvas-redesign/CanvasRedoPanelShared-2.png)

| Control or element | State | What causes it | What happens next |
|---|---|---|---|
| “Save as component” | Shown | One element or group is selected | Also in the right-click menu |
| “Save as component” | Unavailable | Several separate elements | The hint says “Group them first” |
| Name | Empty or used | No name, or one already taken | “Save” is off |
| Save | Done | Click or Enter | The component looks exactly like the selection and appears in the list; the selection becomes its first copy |

### Insert a component, update all copies

![Insert a component, update all copies](../images/canvas-redesign/CanvasRedoPanelShared-3.png)

| Control or element | State | What causes it | What happens next |
|---|---|---|---|
| Insert | Click | A frame is open | A copy is added inside the selected container, or at the end of the frame |
| Insert | Drag | Drag the card onto a frame | A line shows where it lands; Escape cancels |
| Insert | Unavailable | No frame is selected | The hint says “Select a frame first” |
| “Update copies” | Unavailable | Every copy already matches | Greyed |
| “Update copies” | Confirmed | “Update 6 copies” | All copies on all pages change, including frames not in view; one Undo restores them |
| Update | A frame is being edited by someone else | Held by another person | Nothing changes: “Someone is editing a frame. Try again when they finish.” |
| Component menu | “…” | Click | Rename, Delete; deleting keeps the copies as ordinary elements |

### Empty, saving, failed, changed by someone else

![Empty, saving, failed, changed by someone else](../images/canvas-redesign/CanvasRedoPanelShared-4.png)

| Control or element | State | What causes it | What happens next |
|---|---|---|---|
| Shared styles | Saving / Saved | A change is being sent, then stored | Saved changes show on every frame |
| Shared styles | Failed | No connection | Changes stay on screen with “Try again” |
| Dialog | Shown | Another person or AI saved after you opened this | Nothing is overwritten until you choose; Escape means “not yet”, the dialog returns at the next save |
| “Keep mine” / “Use theirs” | Chosen | Click | Yours is saved over theirs, or theirs replaces yours |

## Right panel · History

Source: [CanvasRedoPanelHistory.dc.html](../source/CanvasRedoPanelHistory.dc.html). Opened from “History” in the top bar; it takes the place of the right panel. A version is made by Done, by a restore, and every 10 minutes of change in a Docs page.

### Versions, naming, empty

![Versions, naming, empty](../images/canvas-redesign/CanvasRedoPanelHistory-1.png)

| Control or element | State | What causes it | What happens next |
|---|---|---|---|
| “History” in the top bar | Switched on | Click it | The right panel shows versions, newest first; click again, the cross or Escape returns to the tab you had |
| Version row | Selected | Click or arrows | Its preview shows on the plane and its actions under it |
| “Name…” | Typing | Click it | A field in place of a browser box; Enter saves, Escape cancels, empty removes the name |
| “Restore this version” | Unavailable | The newest version is selected | Reads “This is the current version” |
| Restore, Name | Not shown | Read only | Preview, compare and download stay |

### Preview a version

![Preview a version](../images/canvas-redesign/CanvasRedoPanelHistory-2.png)

| Control or element | State | What causes it | What happens next |
|---|---|---|---|
| Preview | Shown | An older version is selected | The plane shows that version; nothing can be moved or edited; Undo and Redo are off |
| “Back to now” | Resting | Click, or Escape | The plane shows the canvas as it is; History stays open |
| “Download ZIP” | Resting | Click | Downloads the files of that version |

## Right panel · History (2)

Source: [CanvasRedoPanelHistory2.dc.html](../source/CanvasRedoPanelHistory2.dc.html). Opened from “History” in the top bar; it takes the place of the right panel. A version is made by Done, by a restore, and every 10 minutes of change in a Docs page.

### Compare

![Compare](../images/canvas-redesign/CanvasRedoPanelHistory2-1.png)

| Control or element | State | What causes it | What happens next |
|---|---|---|---|
| “Compare” | Unavailable | The first version is selected | Greyed; there is nothing before it |
| Frame in the list | Selected | Click it | Before and after side by side; an added frame has an empty “Before”, a removed one an empty “After” |
| “Open code view” | Resting | Click | Shows the changed lines (the code view is the technical area) |
| Cross or Escape | Resting | Click | Closes compare; History stays open |

### Restore

![Restore](../images/canvas-redesign/CanvasRedoPanelHistory2-2.png)

| Control or element | State | What causes it | What happens next |
|---|---|---|---|
| “Restore this version” | Clicked | Click | The dialog asks first; unsaved edits of yours are saved before anything |
| Dialog | Open | The dialog appears | Focus starts on “Cancel” |
| Dialog | Cancel | “Cancel” or Escape | Nothing changes |
| Restore | Done | “Restore” | A version is saved of today's canvas, the old one returns as a new version, History shows it on top |
| Restore | Refused | Someone else is editing a frame | The sentence is shown; nothing changes |
| Message “Undo” | Resting | Click within 6 seconds | Returns to the canvas saved just before the restore |

## Moments · empty, loading and failed

Source: [CanvasRedoMomentStates.dc.html](../source/CanvasRedoMomentStates.dc.html). What a person sees before there is anything, while things arrive, and when something cannot be shown.

### Empty canvas (first run)

![Empty canvas (first run)](../images/canvas-redesign/CanvasRedoMomentStates-1.png)

| Control or element | State | What causes it | What happens next |
|---|---|---|---|
| “Add your first frame” | Has keyboard focus when the canvas opens | A canvas with no frames opens | Opens the two choices, Blank and Sign in |
| “Start from files” | Resting | Click | Opens the computer's file chooser; each page or picture becomes a frame |
| Plane | Files dragged over it | A file is held over the plane | A dashed outline and “Drop to add frames”; dropping adds them |
| Empty card | Gone | The first frame, note or label exists | The plane shows it; the card comes back if everything is deleted |

### The obvious second step: choose a frame

![The obvious second step: choose a frame](../images/canvas-redesign/CanvasRedoMomentStates-2.png)

| Control or element | State | What causes it | What happens next |
|---|---|---|---|
| Blank | Keyboard focus | The choices open | Enter adds an empty frame and opens it, with the hint “Press Insert to add something” |
| Sign in | Pointed at | Pointer over it | Click adds a ready sign-in frame and opens it |
| Cancel | Resting | Click or Escape | Back to the empty card |

### While files are dragged in, and a slow load

![While files are dragged in, and a slow load](../images/canvas-redesign/CanvasRedoMomentStates-3.png)

| Control or element | State | What causes it | What happens next |
|---|---|---|---|
| Plane | Drop target | A file is held over it | Release adds the frames; leaving removes the outline |
| Loading line | Still trying | 10 seconds without an answer | Becomes the failed screen if the request fails |

### Loading the canvas

![Loading the canvas](../images/canvas-redesign/CanvasRedoMomentStates-4.png)

| Control or element | State | What causes it | What happens next |
|---|---|---|---|
| Panels and plane | Grey shapes | The canvas has not arrived yet | Replaced by the real content; nothing moves when it does |
| Present | Unavailable | Nothing to show yet | Available once the frames are known |
| Close | Available | Always | Leaves at once; nothing can be lost while loading |
| “Opening the canvas…” | Shown | Loading takes more than 300ms | Read aloud by screen readers; after 10s it adds “Still trying” |

## Moments · empty, loading and failed (2)

Source: [CanvasRedoMomentStates2.dc.html](../source/CanvasRedoMomentStates2.dc.html). What a person sees before there is anything, while things arrive, and when something cannot be shown.

### One frame loading, one frame failed

![One frame loading, one frame failed](../images/canvas-redesign/CanvasRedoMomentStates2-1.png)

| Control or element | State | What causes it | What happens next |
|---|---|---|---|
| Loading frame | Grey shapes with its name | Its content has not arrived | The content fills in; it can already be moved |
| Failed frame | Message in its place | Its files are missing or cannot be read | It can be moved, renamed and deleted; editing inside it is off |
| Try again | Pressed, then loading | Click or Enter | Loads it again; the message returns if it fails |
| Earlier versions of this frame | Resting | Click | Opens the list, so a working version can be brought back |

### The whole canvas could not load, or is not found

![The whole canvas could not load, or is not found](../images/canvas-redesign/CanvasRedoMomentStates2-2.png)

| Control or element | State | What causes it | What happens next |
|---|---|---|---|
| Could not load | Try again has focus | The server cannot be reached or answers with a failure | Try again reloads; Close leaves |
| Canvas not found | Close has focus | It was deleted or the person may not see it | Close returns to where they came from |

### Inside a ticket or a Docs text

![Inside a ticket or a Docs text](../images/canvas-redesign/CanvasRedoMomentStates2-3.png)

| Control or element | State | What causes it | What happens next |
|---|---|---|---|
| Canvas card | Not found | The canvas is gone | The card keeps the name written in the text |
| Frame card | Falls back to the whole canvas | The frame it showed was deleted | Opening it shows the canvas; Recently deleted can bring the frame back |

## Moments · view only, phone, saving and the size limit

Source: [CanvasRedoMomentAccess.dc.html](../source/CanvasRedoMomentAccess.dc.html). Looking without editing, what the save state says, and the one limit: 5 MB for a frame.

### Someone who can only view

![Someone who can only view](../images/canvas-redesign/CanvasRedoMomentAccess-1.png)

| Control or element | State | What causes it | What happens next |
|---|---|---|---|
| Edit controls | Not shown | The person may not change this canvas | No Undo, Redo, Insert, add page, delete, rename or “Recently deleted” |
| Tool bar | Select, Hand, Comment | View only | Comment is shown only if they may comment |
| Frame | Double click | A viewer double clicks | Opens that frame in Present |
| Right panel | Comments tab only | View only | They can read, reply and add comments |
| History | Read only | The top bar button | Versions can be looked at; there is no Restore |
| ⋯ menu | Short | View only | Download, Code view (read only), Keyboard shortcuts |

### Phone, read only: one frame, page list, comments

![Phone, read only: one frame, page list, comments](../images/canvas-redesign/CanvasRedoMomentAccess-2.png)

| Control or element | State | What causes it | What happens next |
|---|---|---|---|
| Frame | One at a time, fitted to the width | The canvas opens on a phone | Swipe or Back / Next moves by frame order; links work when tapped |
| Back / Next | Unavailable at the ends | First or last frame | Nothing happens; the count says where you are |
| Page button | Sheet open | Tap it | Pick a page; Escape, the back gesture or a tap outside closes |
| Comments | Sheet open | Tap the bubble or a pin | Read and reply; editing of frames is never offered |

### Saving, saved, offline, back online

![Saving, saved, offline, back online](../images/canvas-redesign/CanvasRedoMomentAccess-3.png)

| Control or element | State | What causes it | What happens next |
|---|---|---|---|
| Save state | Saved | The server has every change | No action needed |
| Save state | Saving… | 30s after typing stops, at least every 2 minutes, and before Done, Present, download, history, copy and close | Becomes Saved |
| Save state | Kept on this computer | A save could not be sent | Retries by itself; Try again retries now; closing is safe |
| Save state | Back online. Saving… | The connection returns | Sends what was kept; if someone changed the same frame, the choice about the two versions opens |
| Remove them | Pressed | Click | Unsaved changes are taken off; a message with Undo brings them back |
| Closing the tab | While offline | The person closes it | Nothing asked; the changes come back next time on this computer |

### The one size limit: 5 MB for a frame

![The one size limit: 5 MB for a frame](../images/canvas-redesign/CanvasRedoMomentAccess-4.png)

| Control or element | State | What causes it | What happens next |
|---|---|---|---|
| Add frame from files, picture, Replace content | Refused | The frame would pass 5 MB | Nothing changes; the sentence gives the size |
| New frame, Duplicate, Add page | Always available | Any number of frames and pages; any canvas size | They are added |

## Moments · someone else, and AI

Source: [CanvasRedoMomentBusy.dc.html](../source/CanvasRedoMomentBusy.dc.html). A frame another person or AI is working on, and how a person learns what changed.

### Someone else is editing a frame

![Someone else is editing a frame](../images/canvas-redesign/CanvasRedoMomentBusy-1.png)

| Control or element | State | What causes it | What happens next |
|---|---|---|---|
| Frame chip | “Hoa Mai is editing” | Another person has the frame open for changes | Goes away when they leave it, or after 10 idle minutes |
| Double click on it | Refused | Try to edit | The message above; the frame stays as it is |
| Move, resize, comment | Available | Always | Work as usual; only the inside of the frame waits |
| Delete | Refused | Delete a frame someone is editing | “Someone is editing a frame. Try again when they finish.” |

### You have been away (ships today)

![You have been away (ships today)](../images/canvas-redesign/CanvasRedoMomentBusy-2.png)

| Control or element | State | What causes it | What happens next |
|---|---|---|---|
| Question | Shown | 9 minutes with no action inside a frame | Keep editing restarts the 10 minutes |
| No answer | Frame left | 10 idle minutes | Changes are saved, the frame is free; coming back shows “You were away, so your changes were saved.” |
| I am done | Pressed | Click | Saves and leaves the frame |

### A big canvas: 80 frames on the plane and the map, 14 pages

![A big canvas: 80 frames on the plane and the map, 14 pages](../images/canvas-redesign/CanvasRedoMomentBusy-3.png)

| Control or element | State | What causes it | What happens next |
|---|---|---|---|
| Frames | Live at every zoom | Zoomed far out | Each frame is still the real page; names are cut and shown whole on hover |
| Frames list | Scrolls | More frames than fit | Find a frame by name with the search in the list header |
| Map | Shows all 80 | Always | Click or drag it to move the plane |

### AI is changing this frame: editing paused

Needs a decision: today Canvas cannot tell that an AI is working on a frame, and no later piece builds it.

![AI is changing this frame: editing paused](../images/canvas-redesign/CanvasRedoMomentBusy-4.png)

| Control or element | State | What causes it | What happens next |
|---|---|---|---|
| Frame | Dimmed with a card | An AI run is working on this frame and nobody is editing it | Card goes away when the change is saved or the run stops |
| Other frames | Available | Always | Edit them as usual |
| A person already editing it | AI waits | AI tries to save | AI is told the frame is being edited; the person sees nothing |

## Moments · someone else, and AI (2)

Source: [CanvasRedoMomentBusy2.dc.html](../source/CanvasRedoMomentBusy2.dc.html). A frame another person or AI is working on, and how a person learns what changed.

### The “AI changed this frame” notice

![The “AI changed this frame” notice](../images/canvas-redesign/CanvasRedoMomentBusy2-1.png)

| Control or element | State | What causes it | What happens next |
|---|---|---|---|
| Green outline and AI name | On the frame | An AI saved it last | Stays until a person saves the frame |
| Notice | Shown under the frame | AI saved a frame that a person was the last to save | Stays until Dismiss, or the person opens the earlier one; one per frame |
| Notice | Never shown | AI changes a frame that only AI ever saved | Nothing to tell |
| Dismiss | Pressed | Click | Notice goes; the earlier one stays in “Earlier versions of this frame” |

### Message after being taken out of a frame

![Message after being taken out of a frame](../images/canvas-redesign/CanvasRedoMomentBusy2-2.png)

| Control or element | State | What causes it | What happens next |
|---|---|---|---|
| Away message | Shown once | Returning after being taken out of a frame | Double click the frame to go on |

### Seeing the earlier one

![Seeing the earlier one](../images/canvas-redesign/CanvasRedoMomentBusy2-3.png)

| Control or element | State | What causes it | What happens next |
|---|---|---|---|
| See the earlier one | Opens two previews | Click it in the notice | Yours on the left, the current one on the right |
| Bring back my version | Pressed | Click or Enter | This frame becomes yours again; message with Undo |
| Keep what is here now | Pressed | Click or Escape | Closes; the notice is gone |
| All earlier versions | Resting | Click | Opens the full list for this frame |

## Moments · delete and get back

Source: [CanvasRedoMomentSafety.dc.html](../source/CanvasRedoMomentSafety.dc.html). Nothing is lost without a sentence that says so first, and a way back.

### Delete a frame

![Delete a frame](../images/canvas-redesign/CanvasRedoMomentSafety-1.png)

| Control or element | State | What causes it | What happens next |
|---|---|---|---|
| Delete (key or menu) | Done at once, no question | A frame is selected | Message with Undo; the frame goes to Recently deleted |
| Undo message | Stays 6s, or while pointed at or focused | After a delete | Undo brings back content, arrows, labels and comments |
| Ctrl + Z | Same as Undo | Any time before the canvas is closed | Brings it back |

### Delete a page: the question

![Delete a page: the question](../images/canvas-redesign/CanvasRedoMomentSafety-2.png)

| Control or element | State | What causes it | What happens next |
|---|---|---|---|
| Cancel | Has focus | The dialog opens | Enter or Escape keeps the page |
| Delete page | Resting | Click | The page goes; the next page is shown; message with Undo |
| Delete page menu item | Unavailable | It is the only page | Hint: “A canvas needs at least one page.” |

### Delete a page: after

![Delete a page: after](../images/canvas-redesign/CanvasRedoMomentSafety-3.png)

| Control or element | State | What causes it | What happens next |
|---|---|---|---|
| Undo | Resting | Click or Ctrl + Z | The page returns in its old place with everything in it |

### Recently deleted (after a reload, too)

![Recently deleted (after a reload, too)](../images/canvas-redesign/CanvasRedoMomentSafety-4.png)

| Control or element | State | What causes it | What happens next |
|---|---|---|---|
| Recently deleted | Count beside it | Something was deleted | The list takes the place of pages and frames in the left panel; the back arrow or Escape returns |
| Bring back | Pressed, then row gone | Click | The frame or page returns where it was, with comments and arrows; message “Brought back” |
| Frame whose page was deleted | Bring back | Its page was deleted too | Its page is brought back with it |

### Smaller delete states

![Smaller delete states](../images/canvas-redesign/CanvasRedoMomentSafety-5.png)

| Control or element | State | What causes it | What happens next |
|---|---|---|---|
| Recently deleted | Empty | Nothing was deleted | Close |
| Delete page | Unavailable | Only one page | The hint says why |
| Messages | With Undo | After the action | Undo reverses it |

## Moments · two people, two tabs

Source: [CanvasRedoMomentConflicts.dc.html](../source/CanvasRedoMomentConflicts.dc.html). When the same thing was changed twice, the person chooses, and can change their mind.

### Undo a step on a frame someone else changed since

![Undo a step on a frame someone else changed since](../images/canvas-redesign/CanvasRedoMomentConflicts-1.png)

| Control or element | State | What causes it | What happens next |
|---|---|---|---|
| Keep their change | Has focus | Undo reaches a frame changed elsewhere | That step is skipped; earlier steps stay undoable |
| Undo anyway | Resting | Click | Your step is undone over their change; Redo restores it |
| Escape | Closes | Press it | Nothing is undone; the step stays |
| Undo on other things | No question | Only untouched items are affected | Undone at once |

### The same frame changed in two tabs

![The same frame changed in two tabs](../images/canvas-redesign/CanvasRedoMomentConflicts-2.png)

| Control or element | State | What causes it | What happens next |
|---|---|---|---|
| Dialog | Shown in the tab that saves second | Both tabs changed the frame | Nothing is saved over until a choice is made |
| Keep this one | Has focus | Click or Enter | This tab's frame is saved; the other version is listed in Earlier versions |
| Use the other | Resting | Click | The frame reloads with the other one; this one is listed in Earlier versions |
| Escape | Decide later | Press it | Dialog closes, save state reads “Kept on this computer”; clicking it reopens the question |

### Restore while someone is editing

![Restore while someone is editing](../images/canvas-redesign/CanvasRedoMomentConflicts-3.png)

| Control or element | State | What causes it | What happens next |
|---|---|---|---|
| Message | Shown | A version restore is asked while another person edits any frame | Nothing is changed |
| Try again | Refused again or succeeds | Click | Succeeds once they have left the frame |

### The same frame or note changed by another person

![The same frame or note changed by another person](../images/canvas-redesign/CanvasRedoMomentConflicts-4.png)

| Control or element | State | What causes it | What happens next |
|---|---|---|---|
| Dialog | Shown | Saving finds the same frame or note changed by someone else | Other changes are already saved and merged |
| Save as copy | Has focus | Click or Enter | “Sign in (your copy)” appears beside theirs and is selected |
| Load theirs | Resting | Click | Theirs is shown; message with Undo |
| Replace theirs | Red text | Click | Yours is saved; theirs is one of the earlier versions |
| A note or label | Same three choices | Both changed the same one | Replace theirs can be taken back with Undo |

## Moments · two people, two tabs (2)

Source: [CanvasRedoMomentConflicts2.dc.html](../source/CanvasRedoMomentConflicts2.dc.html). When the same thing was changed twice, the person chooses, and can change their mind.

### The frame was deleted under you

![The frame was deleted under you](../images/canvas-redesign/CanvasRedoMomentConflicts2-1.png)

| Control or element | State | What causes it | What happens next |
|---|---|---|---|
| Save as a new frame | Has focus | Your save finds the frame deleted | A new frame with your content appears where it was |
| Let them go | Resting | Click | Message with Undo, so the choice can be taken back |

### After the choice

![After the choice](../images/canvas-redesign/CanvasRedoMomentConflicts2-2.png)

| Control or element | State | What causes it | What happens next |
|---|---|---|---|
| Undo | Available 6s and by Ctrl + Z | After either choice | Your version comes back |
| Choose now | Shown in the top bar | The two-tab question was put off | Opens the question again |

## Moments · earlier versions of one frame

Source: [CanvasRedoMomentVersions.dc.html](../source/CanvasRedoMomentVersions.dc.html). From the frame menu: a list, a preview, and bringing back one frame only.

### Menu entry

![Menu entry](../images/canvas-redesign/CanvasRedoMomentVersions-1.png)

| Control or element | State | What causes it | What happens next |
|---|---|---|---|
| “Earlier versions of this frame” | Pointed at | Frame menu (right click, or ⋯ beside the frame name) | Opens the list for this frame |
| The same entry | Not shown | A picture, Sketch or Diagram frame | Those keep their own history |

### List and preview

![List and preview](../images/canvas-redesign/CanvasRedoMomentVersions-2.png)

| Control or element | State | What causes it | What happens next |
|---|---|---|---|
| List | Newest first | Opened | Saves close together by one person are one entry |
| Entry | “Before you edited by hand” | The version just before the first hand edit | Has its movement and buttons as they were |
| Entry | “Changed by AI” | A save made by AI | Each AI change is its own entry |
| Entry | Selected | Click or arrow keys | Preview shows it, live; nothing is changed |
| “Now” | Selected | Pick the current one | Bring back is unavailable |
| Escape / Close | — | Press it | Back to the editor; focus returns to the frame |

### Brought back

![Brought back](../images/canvas-redesign/CanvasRedoMomentVersions-3.png)

| Control or element | State | What causes it | What happens next |
|---|---|---|---|
| Message | With Undo | A version was brought back | Undo puts back what was there a moment ago |
| Bringing back | A new save | Every time | Nothing is removed from the list |

### The current one picked, and a frame deleted meanwhile

![The current one picked, and a frame deleted meanwhile](../images/canvas-redesign/CanvasRedoMomentVersions-4.png)

| Control or element | State | What causes it | What happens next |
|---|---|---|---|
| Bring back | Unavailable | The current version is selected | Pick an earlier one |
| Message | Shown | Another person deletes the frame | Close returns to the editor |

### Loading, empty, refused, failed

![Loading, empty, refused, failed](../images/canvas-redesign/CanvasRedoMomentVersions-5.png)

| Control or element | State | What causes it | What happens next |
|---|---|---|---|
| List | Loading | Just opened | Rows appear; Bring back waits |
| List | Empty | The frame was never changed | Only Close |
| Bring back | Refused | Someone else is editing the frame | Nothing changes; try again later |
| List | Could not load | No connection | Try again reloads the list |
| Frame deleted while the list is open | Message | Another person deletes it | “This frame was deleted. Bring it back from Recently deleted first.” |

## Moments · menus, code view and keys

Source: [CanvasRedoMomentMenus.dc.html](../source/CanvasRedoMomentMenus.dc.html). The ⋯ menu in the top bar, the frame menu, the code view, shortcuts and Move to Docs.

### Top bar ⋯ menu and download kinds

![Top bar ⋯ menu and download kinds](../images/canvas-redesign/CanvasRedoMomentMenus-1.png)

| Control or element | State | What causes it | What happens next |
|---|---|---|---|
| ⋯ | Switched on | Click or Enter | Menu opens with focus on the first item; arrows move; Escape closes |
| Save a copy | Resting | Click | A new canvas with the same pages and frames; message with “Open the copy” |
| Download | Submenu open | Point, click or Right arrow | With a frame selected it downloads that frame, otherwise every frame (ZIP or PDF) |
| Download | Working | A kind is picked | Message “Making the picture…”, then the file; on failure “Could not make the file. Try Files (ZIP).” |
| Moving picture (GIF) | Unavailable | Nothing in the frame moves | The sentence says why |
| Code view | Unavailable | No frame selected | Hint: “Select a frame first.” |
| Move to Docs | Not shown | The canvas is already a Docs page, or view only | — |
| Copy link to canvas | Resting | Click | The link goes to the clipboard; message “Link copied. Paste it in a ticket or a Docs page.” |
| Open in a Workspace tab / its own window | Resting | Click | Saves, then opens this canvas there; Escape never closes a Workspace tab |
| This page as one picture (PNG) | Resting | Click | Downloads a picture of every frame on the open page, laid out as on the plane |

### Frame menu

![Frame menu](../images/canvas-redesign/CanvasRedoMomentMenus-2.png)

| Control or element | State | What causes it | What happens next |
|---|---|---|---|
| Frame menu | Open | Right click a frame, its ⋯, or Shift + F10 | Acts on that frame |
| Open | Resting | Click, Enter or double click | Goes into the frame; E opens the code view instead |
| Comment | Resting | Click | A comment box opens on the middle of the frame |
| Cut, Copy, Duplicate | Resting | Click or the keys shown | Cut and Copy wait for Paste; Duplicate adds a copy beside it |
| Replace content… | Resting | Click | Choose files; the old content stays in “Earlier versions of this frame” |
| Copy link to frame | Done | Click | Message “Link copied. Paste it in a ticket or a Docs page.” |
| Change size | Current one marked | Open the submenu | Picks a size; comment pins move with what they point at |
| Delete frame | Red | Click or Del | Deletes at once, with Undo |
| Editing rows | Not shown | View only | The shorter menu below |

### Frame menu for someone who can only view

![Frame menu for someone who can only view](../images/canvas-redesign/CanvasRedoMomentMenus-3.png)

| Control or element | State | What causes it | What happens next |
|---|---|---|---|
| Short menu | Open | Right click a frame while view only | Nothing in it changes the frame; Code view is read only |

### Code view (technical words are allowed here)

![Code view (technical words are allowed here)](../images/canvas-redesign/CanvasRedoMomentMenus-4.png)

| Control or element | State | What causes it | What happens next |
|---|---|---|---|
| Code view | Open | From either menu, or E on the selected frame | Text on the left of a live preview; the preview follows typing |
| Save | Unavailable | Nothing changed, or someone else is editing | Saving makes a new earlier version |
| Cancel / Escape | With changes | Press it | Closes; message “Your typing was set aside.” with Undo, which reopens with it |
| Tab key | Indents in the text | Focus is in the code | Escape then Tab leaves the text, said in a hint under it |

### The code view loses hold of the frame

![The code view loses hold of the frame](../images/canvas-redesign/CanvasRedoMomentMenus-5.png)

| Control or element | State | What causes it | What happens next |
|---|---|---|---|
| Notice | Shown, Save unavailable | Idle too long, or someone else took the frame while you were away | Your typing stays on screen and on this computer |
| Save as a new frame | Has focus | Click or Enter | A new frame holds your version beside “Sign in”, which is left as it is |
| Copy my code | “Copied” | Click | All the files are on the clipboard |

## Moments · menus, code view and keys (2)

Source: [CanvasRedoMomentMenus2.dc.html](../source/CanvasRedoMomentMenus2.dc.html). The ⋯ menu in the top bar, the frame menu, the code view, shortcuts and Move to Docs.

### Code view while someone else is editing

![Code view while someone else is editing](../images/canvas-redesign/CanvasRedoMomentMenus2-1.png)

| Control or element | State | What causes it | What happens next |
|---|---|---|---|
| Text | Read only | Another person has the frame | Copy still works |

### Messages and short menus

![Messages and short menus](../images/canvas-redesign/CanvasRedoMomentMenus2-2.png)

| Control or element | State | What causes it | What happens next |
|---|---|---|---|
| Messages | Stay 6s, or while pointed at | The action ends | Read aloud; the button acts |
| Code view item | Unavailable | No frame selected | Hint says why |

### Move to Docs

![Move to Docs](../images/canvas-redesign/CanvasRedoMomentMenus2-3.png)

| Control or element | State | What causes it | What happens next |
|---|---|---|---|
| Cancel | Has focus | Dialog opens | Nothing happens |
| Move to Docs | Working | Click | Saves first, then the Docs page opens; on failure “Could not move it. It is still here.” |

## Moments · app dialogs, keyboard order and Escape

Source: [CanvasRedoMomentDialogs.dc.html](../source/CanvasRedoMomentDialogs.dc.html). The app's own dialogs replace the browser's boxes. Focus stays inside them, and Escape has one fixed order.

### Rename (frame, page or canvas)

![Rename (frame, page or canvas)](../images/canvas-redesign/CanvasRedoMomentDialogs-1.png)

| Control or element | State | What causes it | What happens next |
|---|---|---|---|
| Name field | Selected text, focus | Dialog opens | Typing replaces it |
| Rename | Unavailable | The name is empty | A sentence under the field says what to type |
| Enter, Escape | Composing | Telex, VNI or another input method is building a word | They belong to the input method; the dialog stays |
| Rename | Working, then closed | Enter or click | The new name shows; Ctrl + Z puts the old one back |

### Restore a version of the whole canvas

![Restore a version of the whole canvas](../images/canvas-redesign/CanvasRedoMomentDialogs-2.png)

| Control or element | State | What causes it | What happens next |
|---|---|---|---|
| Cancel | Has focus | Dialog opens | Nothing changes |
| Restore | Working | Click | Saves and leaves your open frame, saves the current state as a version, then restores |
| Restore | Refused | Someone is editing a frame | “Someone is editing a frame. Try again when they finish.” |

### Keyboard order inside a dialog

![Keyboard order inside a dialog](../images/canvas-redesign/CanvasRedoMomentDialogs-3.png)

| Control or element | State | What causes it | What happens next |
|---|---|---|---|
| 1. Safe choice | Focus on open | Any dialog that can lose something | In a rename dialog the field gets focus first instead |
| 2. Tab / Shift + Tab | Cycle | Press it | Order 1, 2 then 1 again; focus never reaches the page behind |
| Enter | Acts on the focused control | Press it | In a one-line field it presses the main button; in a comment box it is a new line and Ctrl/⌘ + Enter sends |
| Escape | Same as Cancel | Press it | Closes; focus returns to the control that opened the dialog, or the next row if that is gone |
| Screen reader | Says title and sentences | Dialog opens | Messages with Undo are read out without taking focus; Ctrl + F6 moves to them |

### Escape order

![Escape order](../images/canvas-redesign/CanvasRedoMomentDialogs-4.png)

| Control or element | State | What causes it | What happens next |
|---|---|---|---|
| Escape | 1. An input method is composing a word, in any text field | Press Escape once | Ends the word only; nothing closes |
| Escape | 2. A drag or resize is in progress | Press Escape once | Cancels it |
| Escape | 3. A menu, dialog or keys list is open | Press Escape once | Closes it |
| Escape | 4. “Try it” is running, or a comment draft or selection box exists | Press Escape once | Ends it |
| Escape | 5. Text is being edited | Press Escape once | Leaves text editing |
| Escape | 6. A tool other than Select is active | Press Escape once | Returns to Select |
| Escape | 7. An element is selected | Press Escape once | Selects what holds it; from the outermost one, clears the selection |
| Escape | 8. Inside a frame with nothing selected | Press Escape once | Leaves the frame |
| Escape | 9. A fly-out from the folded rail is open | Press Escape once | Closes it |
| Escape | 10. Focus mode is on | Press Escape once | Ends it |
| Escape | 11. Frames are selected on the plane | Press Escape once | Clears the selection |
| Escape | 12. Nothing of the above, full-window editor | Press Escape once | Closes the editor (not inside Docs or a Workspace tab) |

### Every text field while an input method is composing

![Every text field while an input method is composing](../images/canvas-redesign/CanvasRedoMomentDialogs-5.png)

| Control or element | State | What causes it | What happens next |
|---|---|---|---|
| Enter, Escape in every field above | Composing | Telex, VNI or another input method is building a word | They belong to the input method; nothing is sent, applied or closed |
| Enter, Escape | Word finished | Press again | Do what the field says |

## Moments · Present

Source: [CanvasRedoMomentPresent.dc.html](../source/CanvasRedoMomentPresent.dc.html). One view for showing frames: step by order, follow links, read comments. It replaces Open, the large view and Present as separate buttons.

### The view, with its bar

![The view, with its bar](../images/canvas-redesign/CanvasRedoMomentPresent-1.png)

| Control or element | State | What causes it | What happens next |
|---|---|---|---|
| Present | Opens | Top bar button or “Present from here” | Saves first; starts on the selected frame, else the first by frame order |
| Next / Previous | Unavailable at the ends | First or last frame | → ← , Space and Page Down / Up do the same; order runs through every page |
| The frame | Live | Always | Buttons, fields and links in it work, as with “Try it”; nothing typed here is saved |
| Keys while typing in the frame | Go to the frame | A field in the frame has focus | Arrows and Space stay there; Escape still leaves Present |
| Escape | One thing at a time | Press it | A comment being written, then the comment tool, an open menu, “All frames”, “Focus”, the comments panel; then leaves |
| Close | Resting | Click | Returns to where Present was opened from: the editor on the same page and zoom, or the ticket or Docs text |
| Open canvas | Shown when opened from a ticket or Docs text | The person may edit | Opens the editor on this frame |

### Bar hidden

![Bar hidden](../images/canvas-redesign/CanvasRedoMomentPresent-2.png)

| Control or element | State | What causes it | What happens next |
|---|---|---|---|
| Bar | Hidden | 3 seconds with no pointer move or key | Moving the pointer, tapping or pressing Tab brings it back |
| Bar | Stays | Pointer or keyboard focus is on it, comments are open, or a message shows | Hides again only after these end |
| Screen readers | Bar always present | Hidden only to the eye | It can be reached with Tab at any time |

### Followed a link to a frame on another page

![Followed a link to a frame on another page](../images/canvas-redesign/CanvasRedoMomentPresent-3.png)

| Control or element | State | What causes it | What happens next |
|---|---|---|---|
| Linked element | Pointed at or focused | Pointer or Tab reaches it | Hand cursor and a ring; click or Enter goes to the frame |
| Back | In the message and as Backspace | After following a link | Returns to the frame you came from |
| Previous / Next | From the new frame | After a link | Follow the order around the frame you are on |
| Circular links | Allowed | A links to B and B to A | Each step goes into the back list; Escape still leaves at once |
| Link to the same frame | Nothing moves | Click | Message “You are already on this frame.” |

## Moments · Present (2)

Source: [CanvasRedoMomentPresent2.dc.html](../source/CanvasRedoMomentPresent2.dc.html). One view for showing frames: step by order, follow links, read comments. It replaces Open, the large view and Present as separate buttons.

### A broken link

![A broken link](../images/canvas-redesign/CanvasRedoMomentPresent2-1.png)

| Control or element | State | What causes it | What happens next |
|---|---|---|---|
| Click on a broken link | Message with the reason | The linked frame was deleted | Stays on the frame; OK or Escape closes the message |
| Reason | Deleted | In Recently deleted | Says who and when |
| Reason | Not found | No longer anywhere (for example a copy from another canvas) | “This link goes nowhere: its frame is not on this canvas.” |

### A tall frame opens fitted to width

![A tall frame opens fitted to width](../images/canvas-redesign/CanvasRedoMomentPresent2-2.png)

| Control or element | State | What causes it | What happens next |
|---|---|---|---|
| Frame | Fitted to width, from the top | Its height is more than 1.4 times its width | Scroll or the wheel moves down the page; never enlarged past 125% |
| Frame | Whole frame in the window | Any other shape | Nothing to scroll |
| Fit screen | Resting | Click it | The whole tall frame in the window |

### Comments from Present

![Comments from Present](../images/canvas-redesign/CanvasRedoMomentPresent2-3.png)

| Control or element | State | What causes it | What happens next |
|---|---|---|---|
| Reply box | Write / Preview | Under a thread | Several lines of Markdown, Attach; Ctrl/⌘ + Enter sends, Enter is a new line |
| Comments | Switched on | Click, or C | Panel opens beside the frame; pins appear |
| Previous / Next under the comments | Moves across frames | Click | Shows the next open comment and its frame, in frame order |
| Pin | Clicked | Click it | Its thread is highlighted in the panel |
| Reply / Resolve | Available | The person may comment | A viewer who may not comment sees the threads only |
| No comments | Empty | None on the canvas | “No comments yet.” |

## Moments · Present (3)

Source: [CanvasRedoMomentPresent3.dc.html](../source/CanvasRedoMomentPresent3.dc.html). One view for showing frames: step by order, follow links, read comments. It replaces Open, the large view and Present as separate buttons.

### Writing a comment from Present

![Writing a comment from Present](../images/canvas-redesign/CanvasRedoMomentPresent3-1.png)

| Control or element | State | What causes it | What happens next |
|---|---|---|---|
| Comment | Switched on | Click, or C | Offers Pin on a spot, On an element, Draw a box and Draw freehand; the last used one is marked |
| Comment tool | Active | A way was picked | The next click or drag marks the frame instead of using it |
| Send | Unavailable while empty | Type, then Send or Ctrl/⌘ + Enter | A pin appears and the comments panel opens on it; Enter alone is a new line |
| Enter, Escape | Composing | An input method is building a word | They belong to the input method; nothing is sent or closed |
| Escape, empty box | Closes | Press it | Nothing to lose |
| Escape, with words | Asks | Press it | “Discard this comment?” |
| Comment | Not shown | The person may not comment | — |

### Discard a comment

![Discard a comment](../images/canvas-redesign/CanvasRedoMomentPresent3-2.png)

| Control or element | State | What causes it | What happens next |
|---|---|---|---|
| Keep writing | Has focus | Enter or Escape | Back to the box with the words in it |
| Discard | Red text | Click | The box closes |

### Small states in Present

![Small states in Present](../images/canvas-redesign/CanvasRedoMomentPresent3-3.png)

| Control or element | State | What causes it | What happens next |
|---|---|---|---|
| Linked element | Focus ring | Tab reaches it | Enter follows the link |
| Messages | Shown | The click has nowhere to go | OK or Escape closes |

## Moments · Present, ways of looking

Source: [CanvasRedoMomentPresentTools.dc.html](../source/CanvasRedoMomentPresentTools.dc.html). The viewing tools of today’s large view, kept in Present: widths and device outlines, every frame at once, small frames, zoom and focus.

### Desktop, tablet, phone, rotate and device outline

![Desktop, tablet, phone, rotate and device outline](../images/canvas-redesign/CanvasRedoMomentPresentTools-1.png)

| Control or element | State | What causes it | What happens next |
|---|---|---|---|
| Desktop / Tablet / Phone | One is on | Click | The frame is drawn at that width; comment pins move with what they point at |
| Desktop / Tablet / Phone | Hidden | The frame does not change with width | 'Fixed width' and its own size take their place |
| Rotate | Only on tablet and phone | Click | Swaps width and height |
| Device outline | On / off | Click | Draws or removes the device around the frame |
| Custom… | Not accepted | A number outside 200 to 3840 | The sentence says the range |

### All frames (G)

![All frames (G)](../images/canvas-redesign/CanvasRedoMomentPresentTools-2.png)

| Control or element | State | What causes it | What happens next |
|---|---|---|---|
| All frames | Open | Click it, or G | Every frame, grouped by page; the current one is ringed |
| A frame | Keyboard focus | Arrow keys | Enter shows it |
| Back to the frame | Resting | Click, G or Escape | Returns to the frame you were on |

### Small frames along the foot, and notes

![Small frames along the foot, and notes](../images/canvas-redesign/CanvasRedoMomentPresentTools-3.png)

| Control or element | State | What causes it | What happens next |
|---|---|---|---|
| Small frames | Switched on | Click it | A strip of the page’s frames; the current one is ringed; click one to show it |
| Small frames | Unavailable | The page has one frame | Nothing to choose |
| Notes | Switched on | Click it | Sticky notes tied to this frame by an arrow are shown beside it |

## Moments · Present, ways of looking (2)

Source: [CanvasRedoMomentPresentTools2.dc.html](../source/CanvasRedoMomentPresentTools2.dc.html). The viewing tools of today’s large view, kept in Present: widths and device outlines, every frame at once, small frames, zoom and focus.

### Zoom and fit width

![Zoom and fit width](../images/canvas-redesign/CanvasRedoMomentPresentTools2-1.png)

| Control or element | State | What causes it | What happens next |
|---|---|---|---|
| + / − | Resting | Click, the + and − keys, or Ctrl and the wheel | Between 10% and 300% |
| The number | Resting | Click it, or 0 | Switches between 100% and fitting the window |
| Fit screen / Fit width | One is on, the zoom beside them | Click | Whole frame in the window, or as wide as the window; neither is on after zooming by hand |
| Next / Previous | Zoom resets | Another frame is shown | Starts fitted; a frame taller than 1.4 times its width starts fitted to width, at the top |
| Wheel over the frame | Scrolls the page | In Present; Ctrl/⌘ + wheel zooms | The page moves under the pointer |

### Focus

![Focus](../images/canvas-redesign/CanvasRedoMomentPresentTools2-2.png)

| Control or element | State | What causes it | What happens next |
|---|---|---|---|
| Focus | On | Click it, or F | The top bar goes away, even when the pointer moves; the viewing tools stay |
| Show bar | Resting | Click, F or Escape | The top bar comes back |

### “Try it” in the editor

![“Try it” in the editor](../images/canvas-redesign/CanvasRedoMomentPresentTools2-3.png)

| Control or element | State | What causes it | What happens next |
|---|---|---|---|
| Try it | Running | “Try it” in the right-click menu or the right panel, or I | The frame reacts to clicks and typing; nothing is saved |
| Wheel over the frame | Scrolls the page | While Try it runs; otherwise the wheel moves or zooms the plane | Ctrl/⌘ + wheel still zooms the plane |
| Stop | Ends it | Stop, Escape or a click on the plane | The frame returns to how it looks when opened |
| In Present | No “Try it” button | Frames there are always live | One button fewer |

## Moments · linking an element to a frame

Source: [CanvasRedoMomentLinks.dc.html](../source/CanvasRedoMomentLinks.dc.html). Inside a frame: select something, choose where a click goes in the right panel, see the link, take it away.

### Choosing the frame

![Choosing the frame](../images/canvas-redesign/CanvasRedoMomentLinks-1.png)

| Control or element | State | What causes it | What happens next |
|---|---|---|---|
| Go to frame | Do nothing | No link set | A click in Present does nothing |
| Go to frame | List open | Click it, or Enter | Frames of all pages; the frame you are in cannot be picked |
| A frame in the list | Pointed at or keyboard focus | Pointer or arrows | Click or Enter links it; one undo step |

### The link shown on the plane (same page)

![The link shown on the plane (same page)](../images/canvas-redesign/CanvasRedoMomentLinks-2.png)

| Control or element | State | What causes it | What happens next |
|---|---|---|---|
| Dashed arrow | Shown | The element is selected | Points to the target frame; it is not one of the canvas arrows and cannot be moved |
| Link mark | “Goes to Trang chủ”, under the frame | Same | Click it to bring the target into view |
| Small toolbar | Above the frame | An element is selected | Never over the frame’s content |
| Other frames | Dimmed | You are inside one frame | “All frames” goes back to them |

### A target on another page

![A target on another page](../images/canvas-redesign/CanvasRedoMomentLinks-3.png)

| Control or element | State | What causes it | What happens next |
|---|---|---|---|
| Link mark | Names the page and frame | The target is on another page | Click it to switch page and select the target; no arrow is drawn |

### A broken link in the editor

![A broken link in the editor](../images/canvas-redesign/CanvasRedoMomentLinks-4.png)

| Control or element | State | What causes it | What happens next |
|---|---|---|---|
| Link mark | Red, with the reason | The target was deleted | Stays until fixed; old canvas arrows are not affected |
| Bring it back | Resting | The target is in Recently deleted | Restores it and the link works again |
| Remove link | Resting | Click | Sets “Do nothing” |
| Delete a linked-to frame | Message adds a sentence | After the delete | “Deleted “Trang chủ”. 1 link to it now goes nowhere.” with Undo |

## Moments · linking an element to a frame (2)

Source: [CanvasRedoMomentLinks2.dc.html](../source/CanvasRedoMomentLinks2.dc.html). Inside a frame: select something, choose where a click goes in the right panel, see the link, take it away.

### Removing the link

![Removing the link](../images/canvas-redesign/CanvasRedoMomentLinks2-1.png)

| Control or element | State | What causes it | What happens next |
|---|---|---|---|
| “Do nothing” | Chosen | Pick it in Go to frame | Arrow and mark go; Undo or Ctrl + Z puts the link back |
| Deleting the element | Link goes with it | Delete | Undo brings back both |
| Duplicating the element or frame | Copy keeps the link | Duplicate | Points to the same target |

### Only one frame, and the quiet mark

![Only one frame, and the quiet mark](../images/canvas-redesign/CanvasRedoMomentLinks2-2.png)

| Control or element | State | What causes it | What happens next |
|---|---|---|---|
| Go to frame | Only “Do nothing” | The canvas has one frame | The sentence says what to add |
| Link mark | Small, on the element | Not selected | Hover shows “Goes to …”; left out of downloaded pictures |

## Present · kept from today's large view

Source: [CanvasRedoParityPresent.dc.html](../source/CanvasRedoParityPresent.dc.html). Everything the large view and Present could do in the current app, in the one Present.

### AI, pages, comments, arrows, keys

![AI, pages, comments, arrows, keys](../images/canvas-redesign/CanvasRedoParityPresent-1.png)

| Control or element | State | What causes it | What happens next |
|---|---|---|---|
| Send N to AI | Hidden | Nothing is waiting, or “Send at once” is on | Switching to “Send at once” sends what waits |
| Page | Resting, open | Click | Shows that page's frames |
| Edge arrow | Hidden | First or last frame | Click goes one frame |
| Top bar | Faded | 3 seconds with no pointer move or key | A move brings it back |
| Zoom number | Resting | Click | 100%, and again the automatic fit |
| A very long page | Fitted to width | Whole would be under half size | Scrolls from its top |

## Editor · kept from today

Source: [CanvasRedoParityEditor.dc.html](../source/CanvasRedoParityEditor.dc.html). Menus and tools of the current app, and where each one is now.

### Menus

![Menus](../images/canvas-redesign/CanvasRedoParityEditor-1.png)

| Control or element | State | What causes it | What happens next |
|---|---|---|---|
| A download | Preparing | Click | A message says the file is being made |

### Panels and the plane

![Panels and the plane](../images/canvas-redesign/CanvasRedoParityEditor-2.png)

| Control or element | State | What causes it | What happens next |
|---|---|---|---|
| Colour, size, font | Applied at once | Click on a running frame | Its movement and buttons keep working |
| Words, move, insert | Asks first | On a running frame | That part stops moving; the old one stays in earlier versions |
| Page name in the top bar | Shown | Left panel folded | Opens the list of pages |
