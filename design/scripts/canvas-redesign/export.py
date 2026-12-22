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
    ("Shell; full window, inside a Docs page, 1100 px window", ("CanvasRedoShell",)),
    ("Every control state; named values", ("CanvasRedoControls", "CanvasRedoValues")),
    ("Left panel: pages, frames, layers, recently deleted", ("CanvasRedoPanelPages", "CanvasRedoPanelFrames", "CanvasRedoPanelLayers", "CanvasRedoPanelDeleted")),
    ("Right panel: properties", ("CanvasRedoPanelProps", "CanvasRedoPanelPropsMore", "CanvasRedoPanelStyle")),
    ("Right panel: comments, design (shared styles), history", ("CanvasRedoPanelComments", "CanvasRedoPanelShared", "CanvasRedoPanelHistory")),
    ("Insert tools and every element type of gh-381", ("CanvasRedoEditInsert", "CanvasRedoEditElements")),
    ("Selecting, typing, moving, resizing, drag with its drop mark", ("CanvasRedoEditSelect", "CanvasRedoEditText", "CanvasRedoEditMove")),
    ("Context menu and shortcuts", ("CanvasRedoEditMenus",)),
    ("Frames, notes, arrows, labels and comments on the plane", ("CanvasRedoEditPlane", "CanvasRedoEditMarks")),
    ("Empty, loading, error states", ("CanvasRedoMomentStates",)),
    ("Read-only, saving, offline, limits", ("CanvasRedoMomentAccess",)),
    ("Locked frame, AI changing a frame, “AI changed this frame”", ("CanvasRedoMomentBusy",)),
    ("The question of gh-380 step 5", ("CanvasRedoEditText",)),
    ("“Earlier versions of this frame”", ("CanvasRedoMomentVersions",)),
    ("Two-tab message, “Undo anyway” or “Keep their change”", ("CanvasRedoMomentConflicts",)),
    ("Delete, Undo and Recently deleted", ("CanvasRedoMomentSafety",)),
    ("Menus, code view, dialogs, Escape order", ("CanvasRedoMomentMenus", "CanvasRedoMomentDialogs")),
    ("Present and prototype links (gh-384)", ("CanvasRedoMomentPresent", "CanvasRedoMomentLinks")),
)


def cell(s):
    return str(s).replace("|", "\\|")


def copy_picture(src, dst):
    """Copies a picture, reduced to 256 colours when ffmpeg is at hand (about a third of the size)."""
    ffmpeg = shutil.which("ffmpeg")
    if ffmpeg:
        subprocess.run([ffmpeg, "-y", "-loglevel", "error", "-i", str(src), "-vf",
                        "split[a][b];[a]palettegen=max_colors=256[p];[b][p]paletteuse=dither=none", str(dst)], check=True)
    else:
        shutil.copy(src, dst)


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
