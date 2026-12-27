"""Writes the export of the redesign into design/: `python3 export.py OUT` after build.py and shoot.mjs ran on OUT.

Copies the boards to design/source/, the item pictures (OUT/items/) to design/images/canvas-redesign/, and writes
design/screens/canvas-redesign.md (every item with its state table) and design/foundations/canvas-redesign-values.md.
"""

import json
import pathlib
import shutil
import subprocess
import sys

HERE = pathlib.Path(__file__).resolve().parent
DESIGN = HERE.parents[1]
sys.path.insert(0, str(HERE))
import kit  # noqa: E402


COVERS = (
    ("User flows and page map", ("CanvasRedoFlows",)),
    ("Wireframes", ("CanvasRedoWire",)),
    ("Shell; full window, inside a Docs page, 1100 px window", ("CanvasRedoShell", "CanvasRedoShell2", "CanvasRedoShell3")),
    ("Every control state; named values", ("CanvasRedoControls", "CanvasRedoValues")),
    ("Left panel: pages, frames, layers, recently deleted", ("CanvasRedoPanelPages", "CanvasRedoPanelFrames", "CanvasRedoPanelLayers", "CanvasRedoPanelDeleted")),
    ("Kept from today: releases 5.7.0 to 5.8.0", ("CanvasRedoParityPresent", "CanvasRedoParityEditor")),
    ("Right panel: properties", ("CanvasRedoPanelProps", "CanvasRedoPanelPropsMore", "CanvasRedoPanelPropsContent", "CanvasRedoPanelPropsContent2", "CanvasRedoPanelPropsLists", "CanvasRedoPanelPropsShapes", "CanvasRedoPanelStyle")),
    ("Right panel: comments, design (shared styles), history", ("CanvasRedoPanelComments", "CanvasRedoPanelCommentsMore", "CanvasRedoPanelCommentsMore2", "CanvasRedoPanelCommentsMore3", "CanvasRedoPanelShared", "CanvasRedoPanelHistory", "CanvasRedoPanelHistory2")),
    ("Insert tools and every element type of gh-381", ("CanvasRedoEditInsert", "CanvasRedoEditInsert2", "CanvasRedoEditElements")),
    ("Selecting, typing, moving, resizing, drag with its drop mark", ("CanvasRedoEditSelect", "CanvasRedoEditReach", "CanvasRedoEditReach2", "CanvasRedoEditText", "CanvasRedoEditText2", "CanvasRedoEditMove", "CanvasRedoEditMove2")),
    ("Context menu and shortcuts", ("CanvasRedoEditMenus",)),
    ("Frames, notes, arrows, labels and comments on the plane", ("CanvasRedoEditPlane", "CanvasRedoEditPlane2", "CanvasRedoEditMarks", "CanvasRedoEditMarks2")),
    ("Empty, loading, error states", ("CanvasRedoMomentStates", "CanvasRedoMomentStates2")),
    ("Read-only, saving, offline, limits", ("CanvasRedoMomentAccess",)),
    ("Locked frame, AI changing a frame, “AI changed this frame”", ("CanvasRedoMomentBusy", "CanvasRedoMomentBusy2")),
    ("The question of gh-380 step 5", ("CanvasRedoEditText",)),
    ("“Earlier versions of this frame”", ("CanvasRedoMomentVersions",)),
    ("Two-tab message, “Undo anyway” or “Keep their change”", ("CanvasRedoMomentConflicts", "CanvasRedoMomentConflicts2")),
    ("Delete, Undo and Recently deleted", ("CanvasRedoMomentSafety",)),
    ("Menus, code view, dialogs, Escape order", ("CanvasRedoMomentMenus", "CanvasRedoMomentMenus2", "CanvasRedoMomentDialogs")),
    ("Present and prototype links (gh-384)", ("CanvasRedoMomentPresent", "CanvasRedoMomentPresent2", "CanvasRedoMomentPresent3", "CanvasRedoMomentPresentTools", "CanvasRedoMomentPresentTools2", "CanvasRedoMomentLinks", "CanvasRedoMomentLinks2")),
)


TODAY = (
    ("Header: Comments / History / Present / Done / Share", "Top bar: Comments button with its count, History, Present, Done; Share in a Docs page"),
    ("Header: Download (all frames, this frame, image, SVG, GIF, page picture, PDF)", "Top bar ⋯ › Download, and the frame menu"),
    ("Header: Save a copy, copy link, Move to Docs", "Top bar ⋯"),
    ("Header: open in a Workspace tab, open in its own window", "Top bar ⋯"),
    ("Header: Design System", "Right panel tab “Shared styles”"),
    ("Header: keys list (?)", "Top bar ⋯ › Keyboard shortcuts, or ?"),
    ("Page tabs under the header", "Left panel › Pages"),
    ("Side panel “Boards”", "Left panel › Frames"),
    ("Tools Select, Hand, Frame, Note, Arrow, Label, Comment", "Bottom tool bar (Label is called Text on the plane)"),
    ("Comment modes Pin, Element, Box, Draw", "Comment tool, see the Comments board"),
    ("AI stream control (batch or realtime, send to AI)", "Comments tab"),
    ("Zoom, Fit, map, snapping, multi-select", "Plane, as before"),
    ("Frame menu: Open, Try it, rename, size, duplicate, replace, download, copy link, delete", "Frame menu (right click, or ⋯ on the frame)"),
    ("Source editor", "“Code view” (E); its visual mode is replaced by editing on the canvas (gh-380)"),
    ("Large view and “Open”: width switch, rotate, device outline, all frames, filmstrip, zoom, fit width, focus", "Present"),
    ("Focus mode (F)", "Shell board, focus mode"),
    ("Phone: read only", "Access board"),
)


def cell(s):
    return str(s).replace("\\", "\\\\").replace("|", "\\|")


def copy_picture(src, dst):
    """Copies a picture, reduced to 256 colours when ffmpeg is at hand (about a third of the size)."""
    ffmpeg = shutil.which("ffmpeg")
    if ffmpeg:
        subprocess.run([ffmpeg, "-y", "-loglevel", "error", "-i", str(src), "-vf",
                        "split[a][b];[a]palettegen=max_colors=256[p];[b][p]paletteuse=dither=none", str(dst)], check=True)
    else:
        shutil.copy(src, dst)


KEEP = [
    ("No limit on frames, pages or canvas size; only 5 MB per frame", "Every board; no board shows such a limit"),
    ("Frame width has no 1920 cap (minimum 320)", "Edit on the canvas, Side panels, prototype"),
    ("Frames stay live pages at every zoom", "Edit on the canvas"),
    ("Ctrl or ⌘ + Enter sends a comment; Enter is a new line; comments are Markdown with Write, Preview and upload", "Comments boards, prototype"),
    ("Input methods (Vietnamese Telex, VNI) own Enter and Escape in every field while composing", "Comments and Edit boards, prototype"),
    ("A very long page opens in Present fitted to width, from the top (a screen-sized frame opens whole)", "Present boards, prototype"),
    ("The address keeps the open canvas and page, so a reload or a link returns there", "Not drawn: check in code"),
    ("No white bands while scrolling a tall frame: the editor behind Present is not painted", "Not drawn: check in code"),
    ("A frame that draws itself while running is not blank in the preview", "Not drawn: check in code"),
    ("Frames list with live thumbnails, order, size and kind; page search; frame count per page", "Side panels"),
    ("A frame an AI saved last is marked with its name", "Side panels, Moments"),
    ("The pin box flips above and stays clear of the tool bar", "Comments boards"),
    ("The wheel moves the plane, Ctrl or ⌘ + wheel zooms, also over a frame (except Try it and Present)", "Edit on the canvas, prototype"),
    ("Dark plane was the 5.7.0 look; this design has both looks and opens light the first time (chosen 2026-12-22)", "Shell; ask before changing"),
]


def main():
    out = pathlib.Path(sys.argv[1])
    boards = json.loads((out / "states.json").read_text(encoding="utf-8"))
    images = DESIGN / "images" / "canvas-redesign"
    if images.exists():
        shutil.rmtree(images)
    images.mkdir(parents=True)
    for stale in (DESIGN / "source").glob("CanvasRedo*.dc.html"):
        stale.unlink()

    md = ["# Canvas, redesigned: every screen and state", "",
          "> Screens · proposal for gh-376, waiting for approval. Replaces sections C (editor), E (changing a frame), "
          "F (comments), H (looking at it large), I (moving around), J (history), K (sharing and files) and L (states) of "
          "[`Canvas.dc.html`](../source/Canvas.dc.html); sections A, B, D, G and M of the [old design](canvas.md) still hold.", "",
          "## Research behind the direction", "",
          "- Figma first floated its side panels, then fixed them again because floating ones slowed people down "
          "([Figma](https://www.figma.com/blog/our-approach-to-designing-ui3/)): here both panels are fixed and the tool bar floats.",
          "- Penpot keeps pages and layers on the left and properties on the right ([guide](https://help.penpot.app/user-guide/the-interface/)).",
          "- tldraw puts a small toolbar beside the selection and shows “mixed” for differing values "
          "([toolbar](https://tldraw.dev/examples/ui/context-toolbar), [panels](https://tldraw.dev/sdk-features/ui-components)).",
          "- For Canva and Framer no reliable source on their layout was found, so nothing rests on them.", "",
          "## Which board shows what", "", "| Step 3 of gh-376 | Boards (`design/source/`) |", "|---|---|",
          *[f"| {what} | {', '.join('`' + k + '`' for k in keys)} |" for what, keys in COVERS], "",
          "## Where each of today's actions went", "", "| Today | In the new design |", "|---|---|",
          *[f"| {cell(a)} | {cell(b)} |" for a, b in TODAY], "",
          "## What earlier fixes must keep working", "",
          "These shipped in 5.7.0 and 5.8.0. The redesign keeps them; a build that loses one is wrong.", "",
          "| Keep | Where |", "|---|---|",
          *[f"| {cell(a)} | {cell(b)} |" for a, b in KEEP], "",
          "Removed on purpose: the separate “Open” and “Try it” buttons in the large view, because Present is always live (gh-384); "
          "the visual mode of the source editor (gh-380).", "",
          "Two looks, light and dark, switchable on the Canvas; the switch changes the editor around the frames, never the frames. "
          "Values: [named values](../foundations/canvas-redesign-values.md). Clickable prototype: "
          "[`prototype/canvas/index.html`](../prototype/canvas/index.html).", ""]
    missing = {k for _, keys in COVERS for k in keys} ^ {b["key"] for b in boards}
    assert not missing, f"the checklist and the boards differ: {missing}"
    for b in boards:
        shutil.copy(out / "project" / f"{b['key']}.dc.html", DESIGN / "source")
        md += [f"## {b['title']}", "", f"Source: [{b['key']}.dc.html](../source/{b['key']}.dc.html). {b['lead']}", ""]
        for n, item in enumerate(b["items"], 1):
            md += [f"### {item['heading']}", ""]
            if item["note"]:
                md += [item["note"], ""]
            shot = out / "items" / f"{b['key']}-{n}.png"
            copy_picture(shot, images / shot.name)
            md += [f"![{item['heading']}](../images/canvas-redesign/{shot.name})", ""]
            if item["states"]:
                md += ["| Control or element | State | What causes it | What happens next |", "|---|---|---|---|"]
                md += ["| " + " | ".join(cell(c) for c in row) + " |" for row in item["states"]]
                md += [""]
    (DESIGN / "screens" / "canvas-redesign.md").write_text("\n".join(md), encoding="utf-8")

    v = ["# Canvas redesign: named values", "", "Build with these names. The source is `design/scripts/canvas-redesign/kit.py`.", "",
         "## Colours", "", "| Name | Light look | Dark look | Used for |", "|---|---|---|---|"]
    v += [f"| `--{k}` | `{a}` | `{d}` | {u} |" for k, (a, d, u) in kit.COLOURS.items()]
    v += ["", "## Sizes and type (same in both looks)", "", "| Name | Value | Used for |", "|---|---|---|"]
    v += [f"| `--{k}` | `{a}` | {u} |" for k, (a, u) in kit.SIZES.items()]
    v += ["", "## Times", "", "| Name | Time | Curve | Used for |", "|---|---|---|---|"]
    v += [f"| `--{k}` | {t} | {c} | {u} |" for k, (t, c, u) in kit.MOTION.items()]
    v += ["", "With “reduce motion” on in the system, every time above except `--t-tip-wait` and `--t-toast-stay` is 0."]
    (DESIGN / "foundations" / "canvas-redesign-values.md").write_text("\n".join(v) + "\n", encoding="utf-8")
    print(len(boards), "boards exported")


if __name__ == "__main__":
    main()
