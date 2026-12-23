"""What releases 5.7.0 to 5.8.0 added to the Canvas, and where each piece lives in the new design."""

import kit
from kit import Board, btn, esc, icon

OFF = "Hidden"


def card(title, body, w=396):
    return (f'<div class="vstack" style="width:{w}px;padding:14px;border:1px solid var(--border);border-radius:14px;background:var(--panel)">'
            f'<b>{esc(title)}</b>{body}</div>')


def grid(look, cards):
    return kit.piece(look, f'<div style="display:flex;flex-wrap:wrap;gap:20px;align-items:flex-start">{"".join(cards)}</div>', w=1280, bg="panel-2")


def rows(*items):
    return "".join(f'<div class="mi">{icon(i, 15)}<span>{esc(t)}</span><span class="k">{k}</span></div>' for t, i, k in items)


def seg(*names, on=0):
    one = lambda i, n: (f'<span style="flex:1;padding:5px 12px;text-align:center;border-radius:9px;font-size:13px;font-weight:600;white-space:nowrap;'
                        f'{"background:var(--panel);box-shadow:0 0 0 1px var(--border),0 1px 3px rgba(0,0,0,.18)" if i == on else ""}">{esc(n)}</span>')
    return ('<div style="display:flex;gap:2px;padding:2px;border:1px solid var(--border);border-radius:12px;background:var(--panel-2)">'
            + "".join(one(i, n) for i, n in enumerate(names)) + "</div>")


def b_present():
    b = Board("CanvasRedoParityPresent", "Present · kept from today\'s large view",
              "Everything the large view and Present could do in the current app, in the one Present.", order=52)
    stream = ('<div class="hstack"><b>Antigravity · Listening</b></div>' + seg("Send together", "Send at once") + btn("Send 2 to AI", "sparkle", variant="primary"))
    head = f'<div class="hstack">{btn("Sign in", "chevron-down")}{btn("", "chevron-left")}<b>1 of 6</b>{btn("", "chevron-right")}</div>'
    threads = seg("Open", "Resolved") + rows(("Copy link to comment", "link", ""), ("Create ticket", "ticket", ""), ("Delete comment", "trash", ""))
    edges = f'<div class="hstack" style="justify-content:space-between">{btn("", "chevron-left")}<span class="hint">on the stage, faint until pointed at</span>{btn("", "chevron-right")}</div>'
    keys = rows(("Previous, next", "keyboard", "← → Space PgUp PgDn"), ("All frames", "grid", "G"), ("Focus: top bar away, tools stay", "zen", "F"), ("Back to the automatic fit", "fit-screen", "0"), ("This list", "keyboard", "?"))
    b.add("AI, pages, comments, arrows, keys", lambda l: grid(l, [card("Send to AI from Present", stream), card("Page and frame", head), card("A thread", threads),
                                                              card("Edge arrows", edges), card("Keys", keys)]), states=[
        ("Send N to AI", OFF, "Nothing is waiting, or “Send at once” is on", "Switching to “Send at once” sends what waits"),
        ("Page", "Resting, open", "Click", "Shows that page\'s frames"),
        ("Edge arrow", OFF, "First or last frame", "Click goes one frame"),
        ("Top bar", "Faded", "3 seconds with no pointer move or key", "A move brings it back"),
        ("Zoom number", "Resting", "Click", "100%, and again the automatic fit"),
        ("A very long page", "Fitted to width", "Whole would be under half size", "Scrolls from its top"),
    ])
    return b


def b_editor():
    b = Board("CanvasRedoParityEditor", "Editor · kept from today",
              "Menus and tools of the current app, and where each one is now.", order=53)
    more = rows(("Download ZIP, PNG, SVG, GIF", "download", ""), ("Overview picture, PDF", "thumbs", ""), ("Save a copy", "copy", ""), ("Copy link", "link", ""),
                ("Move to Docs", "page", ""), ("Open in a new tab or window", "plus", ""), ("Code view", "component", "E"), ("Keyboard shortcuts", "keyboard", "?"))
    frame = rows(("Rename", "pencil", "F2"), ("Try it", "play", "I"), ("Fit height", "fit-screen", ""), ("Replace with a file", "upload", ""),
                 ("Download", "download", ""), ("Copy as picture", "image", ""), ("Copy link", "link", ""))
    add = rows(("Add from a picture or page", "upload", ""), ("Add a sketch", "pencil", ""), ("Add a diagram", "component", ""))
    crumbs = (f'<div class="hstack hint">Sign in {icon("chevron-right", 11)} <b>Button</b></div>' + kit.field("Plus Jakarta Sans", "", "Font") + kit.field("auto", "", "Size")
              + seg("Regular", "Medium", "Bold") + f'<div class="hstack">{btn("", "align-left")}{btn("", "align-center")}{btn("", "align-right")}</div>' + kit.field("14", "", "Gap"))
    code = seg("Split", "Code") + '<div class="field" style="height:72px;font-family:ui-monospace,monospace">&lt;div class="button"&gt;Đăng nhập</div>' + btn("Back to the canvas", "close")
    styles = ('<div class="hstack">' + kit.field("8", "", "Spacing") + kit.field("12", "", "Corners") + "</div>" + kit.field("0 8px 24px", "", "Shadow") + btn("New component", "plus")
              + btn("Collect from frames", "layers") + btn("Use another canvas’s styles", "link") + btn("Show styles as frames", "frame") + '<span class="hint">Advanced › shared code for every frame</span>')
    comments = seg("All", "This frame", "Mine", "By AI") + seg("Open", "Resolved") + rows(("Show more on a long comment", "more", ""), ("Picture opens large", "image", ""), ("Paste or drop a picture", "upload", ""), ("[[ page, # ticket, @ name", "link", "")) + btn("Connect an AI", "sparkle")
    plane = rows(("Drag on empty plane: selection box", "select", ""), ("Space or Hand: move the plane", "hand", "H"), ("Eight resize handles, with snap lines", "frame", ""),
                 ("Arrows move a frame, Tab picks the next", "keyboard", ""), ("Map on or off, click to jump", "map", "M"), ("Note, arrow, text, comment on the plane", "note", ""), ("Page name: double click to rename or delete", "page", ""))
    b.add("Menus", lambda l: grid(l, [card("Top bar ⋯", more), card("Frame menu", frame), card("Plane menu", add)]), states=[
        ("A download", "Preparing", "Click", "A message says the file is being made"),
    ])
    b.add("Panels and the plane", lambda l: grid(l, [card("Something selected", crumbs), card("Code view", code), card("Shared styles", styles),
                                                     card("Comments", comments), card("Plane", plane)]), states=[
        ("Colour, size, font", "Applied at once", "Click on a running frame", "Its movement and buttons keep working"),
        ("Words, move, insert", "Asks first", "On a running frame", "That part stops moving; the old one stays in earlier versions"),
        ("Page name in the top bar", "Shown", "Left panel folded", "Opens the list of pages"),
    ])
    return b


def boards():
    return [b_present(), b_editor()]
