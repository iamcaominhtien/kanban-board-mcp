"""User flows, page map, wireframes and the named values."""

import kit
from kit import Board


def _box(text, kind="", w=190):
    styles = {"": "background:#ffffff;border:1px solid #c9d1cb",
              "start": "background:#2e6f40;color:#ffffff;border:1px solid #2e6f40",
              "ask": "background:#fff3cf;border:1px solid #d9b64a",
              "end": "background:#dff3e4;border:1px solid #2e6f40"}
    return (f'<div style="{styles[kind]};border-radius:10px;padding:10px 12px;width:{w}px;font-size:13px;line-height:1.45;font-weight:600;flex:none">{kit.esc(text)}</div>')


def _flow(steps):
    """steps: (text, kind) left to right, wrapping, with arrows."""
    out = []
    for i, (t, k) in enumerate(steps):
        arrow = f'<span style="color:#525f56">{kit.icon("chevron-right", 20)}</span>' if i < len(steps) - 1 else ""
        out.append(f'<div style="display:flex;align-items:center;gap:6px">{_box(t, k)}{arrow}</div>')
    return f'<div style="display:flex;flex-wrap:wrap;gap:12px 6px;width:2500px">{"".join(out)}</div>'


FLOWS = [
    ("1. Empty canvas", [("Open a new canvas", "start"), ("Empty canvas says what to do: “Add your first frame”", ""), ("Pick Blank or Sign in", "ask"),
                         ("A frame appears, already entered", ""), ("Empty frame shows “Insert” hint", ""), ("Insert something", "end")]),
    ("2. Build a screen by hand", [("Enter the frame (double click)", "start"), ("Insert: heading, inputs, button, image", ""), ("Drag the button under the inputs", ""),
                                   ("Change its colour", ""), ("Undo", ""), ("Escape back to the plane", ""), ("Done", "end")]),
    ("3. Edit an AI-made frame", [("Double click the frame", "start"), ("Click the heading, change the words", ""), ("Does the frame draw this part while running?", "ask"),
                                  ("Yes: one question, “Edit” or “Cancel”. No: change applies", ""), ("Notice “AI changed this frame” if the AI saves after you", ""),
                                  ("“Earlier versions of this frame” brings yours back", "end")]),
    ("4. Comment and review", [("Comment tool (C)", "start"), ("Click a spot on a frame", ""), ("Write, @mention, Ctrl/⌘ + Enter", ""), ("Pin with number; Comments tab", ""),
                               ("Reply", ""), ("Resolve (Reopen if needed)", "end")]),
    ("5. Present", [("Present (top bar)", "start"), ("First frame fills the window; a tall one fills the width", ""), ("Arrow keys step through frames", ""),
                    ("A linked button goes to its frame", ""), ("Missing target: plain message", "ask"), ("Escape returns to the editor", "end")]),
]


def _page_map():
    col = lambda title, items: (f'<div style="display:flex;flex-direction:column;gap:8px">{_box(title, "start", 230)}'
                                + "".join(_box(i, "", 230) for i in items) + "</div>")
    return ('<div style="display:flex;gap:24px;align-items:flex-start">'
            + col("Ticket or text", ["Canvas card (Edit, Download, View full size)", "Move to Docs"])
            + col("Canvas editor", ["Top bar: Undo, Redo, look, History, Present, ⋯, Done", "Left: pages, frames, layers, recently deleted",
                                    "Plane: frames, notes, arrows, labels, comments", "Right, only with something selected or a frame open: Properties, Comments, Shared styles, History",
                                    "Bottom: Insert and tools"])
            + col("Inside a frame", ["Select, type, move, resize", "Insert panel", "Right-click menu", "Small toolbar beside the selection"])
            + col("Over the editor", ["Present", "Earlier versions of this frame", "Code view", "Dialogs and messages", "Keyboard shortcuts"])
            + col("Elsewhere", ["Docs page (same editor, no Done, Share)", "Phone (read only)"]) + "</div>")


def _wire(title, blocks, w=600, h=360):
    """blocks: (x, y, w, h, text) grey boxes."""
    inner = "".join(f'<div style="position:absolute;left:{x}px;top:{y}px;width:{bw}px;height:{bh}px;border:1.5px solid #8b938d;background:#e9eae6;'
                    f'border-radius:6px;display:flex;align-items:center;justify-content:center;text-align:center;font-size:12px;font-weight:700;color:#3f4b45;padding:4px">{kit.esc(t)}</div>'
                    for x, y, bw, bh, t in blocks)
    return (f'<div style="display:flex;flex-direction:column;gap:6px"><div style="font-weight:800;font-size:14px">{kit.esc(title)}</div>'
            f'<div style="position:relative;width:{w}px;height:{h}px;background:#ffffff;border:1.5px solid #8b938d;border-radius:10px">{inner}</div></div>')


def _wireframes():
    shell = [(0, 0, 600, 40, "Top bar"), (0, 40, 108, 320, "Pages, frames, deleted"), (464, 40, 136, 320, "Properties / Comments / Shared styles")]
    return ('<div style="display:flex;flex-wrap:wrap;gap:32px;width:2500px">'
            + _wire("Plane, nothing selected", shell[:2] + [(130, 70, 140, 180, "Frame"), (290, 70, 140, 180, "Frame"), (190, 310, 230, 38, "Insert + tools"), (390, 48, 68, 26, "Zoom")])
            + _wire("Inside a frame", shell[:1] + [(0, 40, 108, 320, "Layers"), shell[2], (200, 66, 170, 250, "Frame (live)"), (222, 224, 126, 30, "Selected"), (206, 264, 180, 30, "Small toolbar"), (170, 320, 260, 34, "Insert + tools")])
            + _wire("Insert open", shell + [(128, 150, 190, 160, "Element list"), (330, 70, 110, 180, "Frame"), (190, 314, 230, 36, "Insert + tools")])
            + _wire("Window 1100px", [(0, 0, 520, 40, "Top bar, icons"), (0, 40, 34, 320, "Rail"), (384, 40, 136, 320, "Right panel"), (110, 80, 160, 220, "Frame"), (80, 318, 260, 34, "Insert + tools")], w=520)
            + _wire("Present", [(0, 0, 600, 36, "Name, step 2 of 6, Comments, Close"), (170, 56, 260, 280, "One frame"), (20, 170, 40, 40, "<"), (540, 170, 40, 40, ">")])
            + _wire("History", shell[:2] + [(400, 40, 200, 320, "Versions"), (130, 70, 250, 240, "Preview of a version")])
            + "</div>")


def _values():
    def table(head, rows):
        return ('<table class="states"><thead><tr>' + "".join(f"<th>{h}</th>" for h in head) + "</tr></thead><tbody>"
                + "".join("<tr>" + "".join(f"<td>{c}</td>" for c in r) + "</tr>" for r in rows) + "</tbody></table>")

    chip = lambda v: (f'<span style="display:inline-block;width:14px;height:14px;border-radius:4px;border:1px solid #8b938d;vertical-align:-2px;'
                      f'margin-right:6px;background:{v}"></span>{kit.esc(v)}') if not v.startswith("0 ") else kit.esc(v)
    colours = table(("Name", "Light look", "Dark look", "Used for"), [(f"--{k}", chip(v[0]), chip(v[1]), kit.esc(v[2])) for k, v in kit.COLOURS.items()])
    sizes = table(("Name", "Value (same in both looks)", "Used for"), [(f"--{k}", kit.esc(v[0]), kit.esc(v[1])) for k, v in kit.SIZES.items()])
    motion = table(("Name", "Time", "Curve", "Used for"), [(f"--{k}", v[0], v[1], kit.esc(v[2])) for k, v in kit.MOTION.items()])
    note = '<p class="note">With “reduce motion” switched on in the system, every time above except the two waits is 0.</p>'
    return f'<div style="display:flex;flex-direction:column;gap:24px;width:1600px">{colours}{sizes}{motion}{note}</div>'


def boards():
    f = Board("CanvasRedoFlows", "Flows and page map", "The five journeys and where everything lives.", order=1)
    f.raw("Page map", _page_map())
    for title, steps in FLOWS:
        f.raw(title, _flow(steps), note="Green start, yellow a decision or warning, pale green the end.")
    w = Board("CanvasRedoWire", "Wireframes", "Layout only, before colour and type.", order=2)
    w.raw("Six layouts", _wireframes())
    v = Board("CanvasRedoValues", "Named values", "Every colour, size, spacing and animation time, one value per look. "
              "Build with these names; do not invent new values.", order=3)
    v.raw("Values", _values())
    return [f, w, v]
