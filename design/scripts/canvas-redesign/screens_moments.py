"""The moments around editing: canvas states, safety messages, earlier versions, menus, dialogs, Present and links."""

import re

import kit
import screens_panels as panels
from kit import Board, btn, esc, icon
from screens_edit import ai_frame, composer, left_panel, order_badge, paged

# ---------------------------------------------------------------- helpers


def _box(x, y, w=None, extra=""):
    return f"position:absolute;left:{x}px;top:{y}px;" + (f"width:{w}px;" if w else "") + extra


def bar_msg(text, buttons=(), kind="", ic="info", x=12, y=12, w=460):
    """A notice that wraps, placed on the plane. buttons: btn() strings, shown under the sentence."""
    bg, fg = {"": ("info-soft", "info-text"), "warn": ("warn-soft", "warn-text"), "danger": ("danger-soft", "danger")}[kind]
    row = f'<div class="hstack" style="margin-top:8px;color:var(--text);flex-wrap:wrap">{"".join(buttons)}</div>' if buttons else ""
    return (f'<div style="{_box(x, y, w)}z-index:6;display:flex;gap:10px;padding:10px 12px;border-radius:var(--radius-m);background:var(--{bg});'
            f'color:var(--{fg});box-shadow:var(--shadow);font-weight:600;line-height:1.45">{icon(ic, 16)}<div style="min-width:0"><div>{esc(text)}</div>{row}</div></div>')


def toast(text, actions=("Undo",), x=110, bottom=152, w=540):
    """A message near the tool bar that wraps. actions: button labels."""
    a = "".join(btn(t, style="background:var(--panel);color:var(--text);border-color:var(--panel)") for t in actions)
    return (f'<div style="position:absolute;left:{x}px;bottom:{bottom}px;width:{w}px;z-index:6;display:flex;align-items:center;gap:12px;background:var(--text);'
            f'color:var(--panel);border-radius:var(--radius-m);box-shadow:var(--shadow);padding:8px 8px 8px 16px;font-weight:600;line-height:1.45">'
            f'<span style="flex:1">{esc(text)}</span>{a}</div>')


def scr(x, y, name, content=None, w=270, h=330, size="360 × 440"):
    """A sample frame on the plane."""
    return kit.frame(x, y, w, h, kit.signin() if content is None else content, name, size, 0.75)


def two_frames(a="Sign in", b="Wrong password"):
    return scr(40, 80, a) + scr(350, 80, b, kit.signin(title="Sai mật khẩu"))


def left(deleted=2, **kw):
    return left_panel(deleted=deleted, **kw)


def props(text):
    """The right panel holding one line, for a selected frame."""
    return kit.right_panel(f'<div class="hint">{esc(text)}</div>')


def editor(look, plane, bar=None, side=None, right=None, overlay="", h=600, **kw):
    kw.setdefault("mini", False)
    kw.setdefault("zoom", 75)  # scr() draws a 360 × 440 frame at 270 × 330
    # the frames list is open, so each frame on the plane carries its place in it
    for n, (x, y) in enumerate(re.findall(r'class="frame" style="left:(\d+)px;top:(\d+)px;width:270px;height:330px', plane), 1):
        plane += order_badge(int(x), int(y), n)
    body = (side if side is not None else left()) + kit.plane(plane, **kw) + (right or "")
    return kit.window(look, body, bar if bar is not None else kit.top_bar(look), h=h, overlay=overlay)


def holder(x, y, w, h, inner, name=None, dashed=False):
    """A frame-sized place drawn by the editor itself (loading, failed), so it follows the look."""
    label = f'<div class="fname" style="left:{x}px;top:{y - 20}px;max-width:{w}px">{esc(name)}</div>' if name else ""
    line = "1.5px dashed var(--border-strong)" if dashed else "1px solid var(--border)"
    return (f'{label}<div style="{_box(x, y, w)}height:{h}px;background:var(--panel);border:{line};border-radius:8px;display:flex;'
            f'flex-direction:column;align-items:center;justify-content:center;gap:12px;padding:20px;text-align:center">{inner}</div>')


def skel(w, h=12):
    return f'<div class="skel" style="width:{w}px;height:{h}px;flex:none"></div>'


def spinner_line(text):
    return f'<div class="hstack" style="color:var(--text-muted);font-weight:600"><span class="spinner"></span>{esc(text)}</div>'


def centre(inner, w=420):
    return f'<div class="empty" style="width:{w}px">{inner}</div>'


def title(text):
    return f'<div style="font-weight:800;font-size:var(--text-l)">{esc(text)}</div>'


def para(text, style=""):
    return f'<div style="line-height:1.55;{style}">{esc(text)}</div>'


def dlg(heading, body, actions, w=440):
    ps = "".join(b if b.startswith("<") else f"<p>{esc(b)}</p>" for b in body)
    return (f'<div class="dialog" role="dialog" style="width:{w}px"><h3>{esc(heading)}</h3>{ps}'
            f'<div class="actions">{"".join(actions)}</div></div>')


def scrim(inner):
    return f'<div class="scrim">{inner}</div>'


def num(n, x, y):
    return (f'<span style="{_box(x, y)}width:22px;height:22px;border-radius:50%;background:var(--focus);color:var(--panel);font-size:12px;font-weight:800;'
            f'display:flex;align-items:center;justify-content:center;z-index:9">{n}</span>')


def cell(label, inner, w):
    return f'<div style="display:flex;flex-direction:column;gap:6px;width:{w}px"><span class="hint">{esc(label)}</span>{inner}</div>'


def cols(cells, gap=20):
    return f'<div style="display:flex;flex-wrap:wrap;gap:{gap}px;align-items:flex-start">{"".join(cells)}</div>'


def msg(text, *actions):
    """The same message as toast(), standing alone."""
    a = "".join(btn(t, style="background:var(--panel);color:var(--text);border-color:var(--panel)") for t in actions)
    return (f'<div style="display:flex;align-items:center;gap:12px;background:var(--text);color:var(--panel);border-radius:var(--radius-m);'
            f'padding:8px 8px 8px 16px;font-weight:600;line-height:1.45;min-height:50px"><span style="flex:1">{esc(text)}</span>{a}</div>')


def tip(text, control):
    """An unavailable control with the hint that says why."""
    return (f'<div class="vstack" style="align-items:flex-start">{control}<div style="background:var(--text);color:var(--panel);border-radius:8px;'
            f'padding:5px 9px;font-size:12px;font-weight:600">{esc(text)}</div></div>')


def gallery(b, heading, cells, states):
    """An item of small states side by side. cells: (label, html)."""
    b.add(heading, lambda l: kit.piece(l, cols([cell(n, h, 400) for n, h in cells]), w=1280), states=states)


def frame_props(name, more="", buttons=True):
    """The right panel while one frame is selected or open (short)."""
    return kit.right_panel(f'<div style="font-weight:800">{esc(name)}</div>{kit.section("Size")}{kit.select("Phone · 390 × 844")}'
                           + (f'<div class="hstack">{btn("Open", "frame")}{btn("Try it", "play")}</div>' if buttons else "") + more)


_LAYERS = (("Whole frame", "frame", 0), ("Heading", "text", 1), ("Email", "input", 1), ("Password", "input", 1),
           ("Sign in button", "button", 1), ("Picture", "image", 1))


def inside(look, plane, right=None, selected="", overlay="", h=720, zoom=90):
    """A window inside one frame: Layers on the left, the “All frames” chip, no plane-only tools."""
    layers = [(n, i, d, "on" if n == selected else "") for n, i, d in _LAYERS]
    chip = f'<div class="float" style="left:12px;top:12px">{btn("All frames", "chevron-left", variant="ghost")}</div>'
    body = (left_panel(layers=layers, deleted=None) + kit.plane(plane + chip, mini=False, inside_frame=True, zoom=zoom)
            + (right if right is not None else frame_props("Sign in", buttons=False)))
    return kit.window(look, body, kit.top_bar(look), h=h, overlay=overlay)


def dimmed(html_):
    return f'<div style="opacity:.45">{html_}</div>'


def left_deleted(inner):
    """The left panel while Recently deleted replaces its list."""
    head = f'<div class="hstack" style="flex:none">{btn(ic="chevron-left", variant="ghost")}<b style="flex:1">Recently deleted</b></div>'
    return f'<div class="left" style="gap:8px">{head}{inner}</div>'


def deleted_card(name, ic, who, state=""):
    return (f'<div class="card" style="padding:8px 10px;gap:4px;flex:none"><div class="hstack">{icon(ic, 14)}<b style="flex:1;min-width:0;overflow:hidden;'
            f'text-overflow:ellipsis;white-space:nowrap">{esc(name)}</b></div><div class="hint">{esc(who)}</div>{btn("Bring back", state=state)}</div>')


def reply_box():
    return composer(send="Reply", cancel=False, focus=False, placeholder="Reply…")


# ---------------------------------------------------------------- 1. first run, loading, failures

def b_states():
    b = Board("CanvasRedoMomentStates", "Moments · empty, loading and failed",
              "What a person sees before there is anything, while things arrive, and when something cannot be shown.", order=40)

    def empty(l):
        inner = (title("This canvas is empty") + para("A frame is one screen or page you design.", "color:var(--text-muted)")
                 + btn("Add your first frame", "plus", "primary", "focus")
                 + btn("Start from files", "upload") + '<div class="hint">You can also drop a picture, a page or a ZIP file here.</div>')
        return editor(l, centre(inner), side=left(deleted=None, frames=()), zoom=100)

    def pick(l):
        inner = (title("Add a frame") + cols([
            cell("Keyboard focus", f'<div style="border:1px solid var(--border);border-radius:12px;padding:14px;outline:2px solid var(--focus);outline-offset:2px;font-weight:700;height:110px;display:flex;align-items:center;justify-content:center">Blank</div>', 150),
            cell("Pointed at", '<div style="border:1px solid var(--border-strong);background:var(--panel-2);border-radius:12px;padding:14px;font-weight:700;height:110px;display:flex;align-items:center;justify-content:center">Sign in</div>', 150)])
            + btn("Cancel", variant="ghost"))
        return editor(l, centre(inner, 380), side=left(deleted=None, frames=()), zoom=100)

    b.add("Empty canvas (first run)", empty, states=[
        ("“Add your first frame”", "Has keyboard focus when the canvas opens", "A canvas with no frames opens", "Opens the two choices, Blank and Sign in"),
        ("“Start from files”", "Resting", "Click", "Opens the computer's file chooser; each page or picture becomes a frame"),
        ("Plane", "Files dragged over it", "A file is held over the plane", "A dashed outline and “Drop to add frames”; dropping adds them"),
        ("Empty card", "Gone", "The first frame, note or label exists", "The plane shows it; the card comes back if everything is deleted"),
    ])
    b.add("The obvious second step: choose a frame", pick, states=[
        ("Blank", "Keyboard focus", "The choices open", "Enter adds an empty frame and opens it, with the hint “Press Insert to add something”"),
        ("Sign in", "Pointed at", "Pointer over it", "Click adds a ready sign-in frame and opens it"),
        ("Cancel", "Resting", "Click or Escape", "Back to the empty card"),
    ])

    drop = (f'<div style="height:130px;border:2px dashed var(--select);border-radius:12px;background:var(--plane);display:flex;align-items:center;'
            f'justify-content:center;gap:8px;font-weight:800">{icon("upload")}Drop to add frames</div>')
    gallery(b, "While files are dragged in, and a slow load", [
        ("A file held over the plane", drop),
        ("After 10 seconds of loading", f'<div style="border:1px solid var(--border);border-radius:12px;padding:12px 16px">{spinner_line("Opening the canvas… Still trying")}</div>'),
    ], [("Plane", "Drop target", "A file is held over it", "Release adds the frames; leaving removes the outline"),
        ("Loading line", "Still trying", "10 seconds without an answer", "Becomes the failed screen if the request fails")])

    def loading(l):
        side = (f'<div class="left">{kit.section("Pages")}' + "".join(f'<div style="padding:10px 8px">{skel(w)}</div>' for w in (120, 96))
                + kit.section("Frames") + "".join(f'<div style="padding:10px 8px">{skel(w)}</div>' for w in (150, 110, 132)) + "</div>")
        plane = (holder(40, 80, 270, 330, skel(150, 18) + skel(190, 34) + skel(190, 34)) + holder(350, 80, 270, 330, skel(150, 18) + skel(190, 34))
                 + f'<div style="{_box(280, 420)}background:var(--panel);border:1px solid var(--border);border-radius:12px;padding:10px 16px;box-shadow:var(--shadow)">{spinner_line("Opening the canvas…")}</div>')
        bar = f'<div class="bar">{skel(150, 16)}{skel(90)}<div class="grow"></div>{btn("Present", "play", state="off")}{btn("Close")}</div>'
        return editor(l, plane, bar=bar, side=side, tools=False, zoom=0)

    b.add("Loading the canvas", loading, states=[
        ("Panels and plane", "Grey shapes", "The canvas has not arrived yet", "Replaced by the real content; nothing moves when it does"),
        ("Present", "Unavailable", "Nothing to show yet", "Available once the frames are known"),
        ("Close", "Available", "Always", "Leaves at once; nothing can be lost while loading"),
        ("“Opening the canvas…”", "Shown", "Loading takes more than 300ms", "Read aloud by screen readers; after 10s it adds “Still trying”"),
    ])

    def one_frame(l):
        plane = (holder(40, 80, 270, 330, skel(150, 18) + skel(190, 34) + spinner_line("Loading this frame…"), "Sign in")
                 + holder(350, 80, 270, 330, f'<span style="color:var(--danger)">{icon("warn", 28)}</span>' + title("Could not load this frame")
                          + para("The other frames are fine. Its comments are kept.", "color:var(--text-muted)") + btn("Try again", variant="primary", state="focus")
                          + btn("Earlier versions of this frame"), "Wrong password"))
        return editor(l, plane)

    b.add("One frame loading, one frame failed", one_frame, states=[
        ("Loading frame", "Grey shapes with its name", "Its content has not arrived", "The content fills in; it can already be moved"),
        ("Failed frame", "Message in its place", "Its files are missing or cannot be read", "It can be moved, renamed and deleted; editing inside it is off"),
        ("Try again", "Pressed, then loading", "Click or Enter", "Loads it again; the message returns if it fails"),
        ("Earlier versions of this frame", "Resting", "Click", "Opens the list, so a working version can be brought back"),
    ])

    def whole(l, head, text, buttons):
        bar = f'<div class="bar"><div class="title">{esc("Canvas")}</div><div class="grow"></div>{btn("Close")}</div>'
        inner = f'<span style="color:var(--text-muted)">{icon("warn", 28)}</span>' + title(head) + para(text, "color:var(--text-muted)") + buttons
        body = f'<div class="plane">{centre(inner, 400)}</div>'
        return f'<div class="cv {l} win" style="width:630px;height:420px">{bar}<div class="body">{body}</div></div>'

    def failures(l):
        return cols([whole(l, "Could not load this canvas", "Check the connection, then try again. Nothing was changed or lost.",
                           btn("Try again", variant="primary", state="focus")),
                     whole(l, "Canvas not found", "It was deleted, or you do not have access.", btn("Close", variant="primary"))])

    def in_text(l):
        card = (f'<div style="border:1px dashed var(--border-strong);border-radius:12px;padding:16px;width:600px;display:flex;gap:12px;align-items:center">{icon("warn")}'
                '<div><b>Canvas not found</b><div class="hint">“Login redesign” was deleted, or you do not have access.</div></div></div>')
        card2 = (f'<div style="border:1px solid var(--border);border-radius:12px;padding:16px;width:600px;display:flex;gap:12px;align-items:center">{icon("info")}'
                 '<div><b>Login redesign</b><div class="hint">The frame shown here was deleted. This is the whole canvas instead.</div></div></div>')
        return kit.piece(l, cols([card, card2]), w=1280)

    b.add("The whole canvas could not load, or is not found", failures, states=[
        ("Could not load", "Try again has focus", "The server cannot be reached or answers with a failure", "Try again reloads; Close leaves"),
        ("Canvas not found", "Close has focus", "It was deleted or the person may not see it", "Close returns to where they came from"),
    ])
    b.add("Inside a ticket or a Docs text", in_text, states=[
        ("Canvas card", "Not found", "The canvas is gone", "The card keeps the name written in the text"),
        ("Frame card", "Falls back to the whole canvas", "The frame it showed was deleted", "Opening it shows the canvas; Recently deleted can bring the frame back"),
    ])
    return b


# ---------------------------------------------------------------- 2. view only, phone, saving, limits

def b_access():
    b = Board("CanvasRedoMomentAccess", "Moments · view only, phone, saving and the size limit",
              "Looking without editing, what the save state says, and the one limit: 5 MB for a frame.", order=41)

    def viewer(l):
        side = (f'<div class="left">{kit.section("Pages")}{kit.row("Sign in", "page", 0, "on")}{kit.row("Reset password", "page")}'
                f'{kit.section("Frames", icon("search", 14))}{"".join(panels.frow(f, "on" if i == 1 else "", n=i, size="360 × 440") for i, f in enumerate(("Sign in", "Wrong password", "Phone"), 1))}</div>')
        card = ('<div class="card on"><div class="hstack"><span class="avatar">HM</span><b>Hoa Mai</b><span class="hint">2 h</span></div>'
                '<div>Nút này nên to hơn một chút.</div></div>' + reply_box())
        right = f'<div class="right">{kit.tabs("Comments", ("Comments",))}<div class="pane">{card}</div></div>'
        plane = two_frames() + kit.pin(270, 270, 1) + bar_msg("You can look and comment. You cannot change this canvas.", x=12, y=12, w=490)
        return editor(l, plane, bar=kit.top_bar(l, readonly=True, saved="View only"), side=side, right=right, h=640, readonly=True)

    b.add("Someone who can only view", viewer, states=[
        ("Edit controls", "Not shown", "The person may not change this canvas", "No Undo, Redo, Insert, add page, delete, rename or “Recently deleted”"),
        ("Tool bar", "Select, Hand, Comment", "View only", "Comment is shown only if they may comment"),
        ("Frame", "Double click", "A viewer double clicks", "Opens that frame in Present"),
        ("Right panel", "Comments tab only", "View only", "They can read, reply and add comments"),
        ("History", "Read only", "The top bar button", "Versions can be looked at; there is no Restore"),
        ("⋯ menu", "Short", "View only", "Download, Code view (read only), Keyboard shortcuts"),
    ])

    def phone_shell(l, head, body, foot):
        return (f'<div class="cv {l} win" style="width:390px;height:720px"><div class="bar" style="height:52px">{head}</div>'
                f'<div class="plane" style="flex:1">{body}</div><div style="border-top:1px solid var(--border);padding:8px 12px;display:flex;'
                f'align-items:center;justify-content:space-between;gap:8px;min-height:60px">{foot}</div></div>')

    def phone(l):
        head = f'{btn(ic="chevron-left", variant="ghost")}<div class="title" style="max-width:170px">Sign in flow</div><div class="grow"></div>{btn(ic="chat", variant="ghost")}{btn(ic="more", variant="ghost")}'
        frame = kit.frame(33, 56, 324, 396, kit.signin(), "Sign in", "1 of 3", 0.9)
        hint = f'<div style="{_box(33, 470, 324)}text-align:center;font-weight:600">Read only on a phone. Edit on a computer.</div>'
        foot = btn("Back", "chevron-left", state="off") + btn("Sign in  ·  Pages") + btn("Next", "chevron-right")
        pages = (frame + f'<div style="position:absolute;inset:0;background:var(--scrim)"></div>'
                 + f'<div style="{_box(0, 340, 388, "bottom:0;")}background:var(--panel);border-radius:16px 16px 0 0;padding:12px">{kit.section("Pages")}'
                 + kit.row("Sign in", "page", 0, "on", "3 frames") + kit.row("Reset password", "page", 0, "", "3 frames") + "</div>")
        sheet = (frame + kit.pin(270, 300, 1)
                 + f'<div style="{_box(0, 270, 388, "bottom:0;")}background:var(--panel);border-radius:16px 16px 0 0;border-top:1px solid var(--border);padding:12px" class="vstack">'
                 + '<div class="hstack"><b style="flex:1">Comments</b>' + btn(ic="close", variant="ghost") + "</div>"
                 + '<div class="card on"><div class="hstack"><span class="avatar">HM</span><b>Hoa Mai</b></div><div>Nút này nên to hơn một chút.</div></div>'
                 + reply_box() + "</div>")
        return cols([phone_shell(l, head, frame + hint, foot), phone_shell(l, head, pages, foot), phone_shell(l, head, sheet, foot)], 36)

    b.add("Phone, read only: one frame, page list, comments", phone, states=[
        ("Frame", "One at a time, fitted to the width", "The canvas opens on a phone", "Swipe or Back / Next moves by frame order; links work when tapped"),
        ("Back / Next", "Unavailable at the ends", "First or last frame", "Nothing happens; the count says where you are"),
        ("Page button", "Sheet open", "Tap it", "Pick a page; Escape, the back gesture or a tap outside closes"),
        ("Comments", "Sheet open", "Tap the bubble or a pin", "Read and reply; editing of frames is never offered"),
    ])

    def saving(l):
        def bar(saved, extra=""):
            ic = '<span class="spinner"></span>' if saved.startswith("Saving") or saved.startswith("Back") else icon("check" if saved == "Saved" else "info", 14)
            return (f'<div class="cv {l} win" style="width:620px"><div class="bar"><div class="title">Sign in flow</div><div class="hstack sub" style="max-width:300px">{ic}{esc(saved)}</div>'
                    f'<div class="grow"></div>{btn("Undo", "undo")}{btn("Done", variant="primary")}</div>{extra}</div>')

        def under(text, buttons, kind="warn"):
            return f'<div style="position:relative;height:122px;background:var(--plane)">{bar_msg(text, buttons, kind, "warn" if kind else "check", 12, 12, 594)}</div>'

        return cols([
            cell("Saved", bar("Saved"), 620), cell("Saving", bar("Saving…"), 620),
            cell("Offline", bar("Kept on this computer", under("You are offline. Your changes are kept on this computer and saved when the connection is back.", [btn("Try again")])), 620),
            cell("Back online", bar("Back online. Saving…"), 620),
            cell("Opened again with unsaved changes", bar("Saving…", under("Your last changes were not saved before the canvas closed. They are back.", [btn("Remove them"), btn("Keep them", variant="primary")])), 620),
            cell("This computer cannot keep a copy", bar("Saving…", under("This computer cannot keep a spare copy, so each change is saved at once. Stay connected while you edit.", [])), 620),
        ])

    b.add("Saving, saved, offline, back online", saving, states=[
        ("Save state", "Saved", "The server has every change", "No action needed"),
        ("Save state", "Saving…", "30s after typing stops, at least every 2 minutes, and before Done, Present, download, history, copy and close", "Becomes Saved"),
        ("Save state", "Kept on this computer", "A save could not be sent", "Retries by itself; Try again retries now; closing is safe"),
        ("Save state", "Back online. Saving…", "The connection returns", "Sends what was kept; if someone changed the same frame, the choice about the two versions opens"),
        ("Remove them", "Pressed", "Click", "Unsaved changes are taken off; a message with Undo brings them back"),
        ("Closing the tab", "While offline", "The person closes it", "Nothing asked; the changes come back next time on this computer"),
    ])

    def limits(l):
        def card(head, text, buttons, extra=""):
            return (f'<div class="dialog" style="width:400px;box-shadow:none;height:100%">{title(head)}<p>{esc(text)}</p>{extra}'
                    f'<div class="actions">{"".join(buttons)}</div></div>')

        cells = [
            cell("A frame over 5 MB: adding", card("This frame is too big",
                 "A frame can hold up to 5 MB and this one would be 6.2 MB. Nothing was added. Use smaller pictures, or split it into two frames.", [btn("OK", variant="primary")]), 400),
            cell("A frame over 5 MB: replacing its content", card("The new content is too big",
                 "A frame can hold up to 5 MB and this would be 7.4 MB. The frame is as it was.", [btn("OK", variant="primary")]), 400),
            cell("Some files were not added", card("2 files were left out",
                 "Their type cannot be used in a frame, so a picture or a feature that needs them may be missing. Your own files are not changed.", [btn("OK", variant="primary")],
                 '<div class="hint">notes.psd · setup.exe</div>'), 400),
        ]
        return kit.piece(l, cols(cells), w=1280)

    b.add("The one size limit: 5 MB for a frame", limits, states=[
        ("Add frame from files, picture, Replace content", "Refused", "The frame would pass 5 MB", "Nothing changes; the sentence gives the size"),
        ("New frame, Duplicate, Add page", "Always available", "Any number of frames and pages; any canvas size", "They are added"),
    ])
    return b


# ---------------------------------------------------------------- 3. someone else, AI

def b_busy():
    b = Board("CanvasRedoMomentBusy", "Moments · someone else, and AI",
              "A frame another person or AI is working on, and how a person learns what changed.", order=42)

    def other(l):
        chip = f'<div style="{_box(358, 372)}background:var(--info-soft);color:var(--info-text);border-radius:8px;padding:5px 10px;font-weight:700;display:flex;gap:6px;align-items:center"><span class="avatar">HM</span>Hoa Mai is editing</div>'
        plane = two_frames() + kit.sel_box(350, 80, 270, 330, handles=False) + chip + toast("Hoa Mai is editing “Wrong password”. You can look, move it and comment.", ())
        return editor(l, plane, side=left(frames=(("Sign in", ""), ("Wrong password", "on"), ("Phone", ""))),
                      right=props("Hoa Mai is editing this frame. You can change it when they finish."))  # selected

    b.add("Someone else is editing a frame", other, states=[
        ("Frame chip", "“Hoa Mai is editing”", "Another person has the frame open for changes", "Goes away when they leave it, or after 10 idle minutes"),
        ("Double click on it", "Refused", "Try to edit", "The message above; the frame stays as it is"),
        ("Move, resize, comment", "Available", "Always", "Work as usual; only the inside of the frame waits"),
        ("Delete", "Refused", "Delete a frame someone is editing", "“Someone is editing a frame. Try again when they finish.”"),
    ])

    def idle(l):
        d = dlg("Are you still editing?", ["In one minute this frame opens up to other people. Your changes are saved first, and you can go back into the frame at any time."],
                [btn("I am done"), btn("Keep editing", variant="primary", state="focus")])
        plane = scr(60, 90, "Sign in") + dimmed(scr(400, 90, "Wrong password", kit.signin(title="Sai mật khẩu")))
        return inside(l, plane, overlay=scrim(d), h=640, zoom=75)

    b.add("You have been away (ships today)", idle, states=[
        ("Question", "Shown", "9 minutes with no action inside a frame", "Keep editing restarts the 10 minutes"),
        ("No answer", "Frame left", "10 idle minutes", "Changes are saved, the frame is free; coming back shows “You were away, so your changes were saved.”"),
        ("I am done", "Pressed", "Click", "Saves and leaves the frame"),
    ])

    def big(l):
        cells = "".join(f'<div class="frame" style="left:{20 + (i % 16) * 58}px;top:{40 + (i // 16) * 92}px;width:46px;height:56px">'
                        f'<div style="width:360px;height:440px;transform:scale(.128);transform-origin:0 0;position:relative">{kit.signin()}</div></div>'
                        f'<div class="fname" style="left:{20 + (i % 16) * 58}px;top:{24 + (i // 16) * 92}px;max-width:46px"><span style="overflow:hidden;text-overflow:ellipsis">Màn {i + 1}</span></div>'
                        for i in range(80))
        cells += "".join(f'<span style="position:absolute;left:{14 + (i % 16) * 58}px;top:{40 + (i // 16) * 92 - 2}px;z-index:4;min-width:13px;height:13px;border-radius:7px;background:var(--text);color:var(--panel);font-size:8px;font-weight:800;display:grid;place-items:center">{i + 1}</span>' for i in range(80))
        dots = "".join(f'<b style="left:{8 + 8 * (i % 16)}px;top:{10 + 13 * (i // 16)}px;width:6px;height:9px"></b>' for i in range(80))
        names = tuple((f"Màn {i + 1}: đăng nhập trên điện thoại", "") for i in range(11))
        pages = (("Sign in", "on"), ("Reset password", ""), ("Cài đặt tài khoản", ""), ("Onboarding", ""), ("14 pages in all", ""))
        plane = cells + f'<div class="minimap">{dots}<em style="left:6px;top:8px;width:92px;height:72px"></em></div>'
        return kit.window(l, left_panel(pages=pages, frames=names) + kit.plane(plane, zoom=13, mini=False), kit.top_bar(l))

    b.add("A big canvas: 80 frames on the plane and the map, 14 pages", big, stack=True, states=[
        ("Frames", "Live at every zoom", "Zoomed far out", "Each frame is still the real page; names are cut and shown whole on hover"),
        ("Frames list", "Scrolls", "More frames than fit", "Find a frame by name with the search in the list header"),
        ("Map", "Shows all 80", "Always", "Click or drag it to move the plane"),
    ])

    def ai_busy(l):
        over = (f'<div style="{_box(350, 80, 270)}height:330px;background:var(--scrim)"></div>'
                f'<div style="{_box(366, 194, 238)}background:var(--panel);border:1px solid var(--border);border-radius:12px;box-shadow:var(--shadow);padding:14px" class="vstack">'
                f'<div class="hstack" style="font-weight:800">{icon("sparkle", 16)}AI is changing this frame</div>'
                '<div style="line-height:1.5">Editing is paused. You can look, comment or edit other frames, and try again when AI finishes.</div>'
                f'<div>{spinner_line("Working…")}</div></div>')
        return editor(l, two_frames() + kit.sel_box(350, 80, 270, 330, handles=False) + over, right=props("AI is changing this frame. Editing is paused until it finishes."),
                      side=left(frames=(("Sign in", ""), ("Wrong password", "on"), ("Phone", ""))))

    b.add("AI is changing this frame: editing paused", ai_busy,
          note="Needs a decision: today Canvas cannot tell that an AI is working on a frame, and no later piece builds it.", states=[
        ("Frame", "Dimmed with a card", "An AI run is working on this frame and nobody is editing it", "Card goes away when the change is saved or the run stops"),
        ("Other frames", "Available", "Always", "Edit them as usual"),
        ("A person already editing it", "AI waits", "AI tries to save", "AI is told the frame is being edited; the person sees nothing"),
    ])

    def ai_notice(l):
        note = bar_msg("AI changed this frame", [btn("See the earlier one", state="focus"), btn("Dismiss")], "", "sparkle", 40, 420, 312)
        return editor(l, ai_frame(40, 80, 270, 330, "Sign in", "Antigravity", kit.signin(button="#2e6f40", title="Đăng nhập tài khoản"), 0.75)
                      + scr(350, 80, "Wrong password", kit.signin(title="Sai mật khẩu")) + note,
                      tools=False)

    b.add("The “AI changed this frame” notice", ai_notice, states=[
        ("Green outline and AI name", "On the frame", "An AI saved it last", "Stays until a person saves the frame"),
        ("Notice", "Shown under the frame", "AI saved a frame that a person was the last to save", "Stays until Dismiss, or the person opens the earlier one; one per frame"),
        ("Notice", "Never shown", "AI changes a frame that only AI ever saved", "Nothing to tell"),
        ("Dismiss", "Pressed", "Click", "Notice goes; the earlier one stays in “Earlier versions of this frame”"),
    ])
    gallery(b, "Message after being taken out of a frame", [
        ("Back after 10 idle minutes", msg("You were away, so your changes were saved.", "OK")),
    ], [("Away message", "Shown once", "Returning after being taken out of a frame", "Double click the frame to go on")])

    def compare(l):
        def side(head, content, mark):
            return (f'<div style="width:300px"><div style="font-weight:800;margin-bottom:4px">{esc(head)}</div><div class="hint" style="margin-bottom:8px">{esc(mark)}</div>'
                    f'<div style="position:relative;height:330px;width:270px">{kit.frame(0, 0, 270, 330, content, scale=0.75)}</div></div>')

        d = dlg("See what AI changed", [f'<div class="hstack" style="gap:20px;align-items:flex-start">{side("Your version", kit.signin(), "You, today 10:18")}'
                                       f'{side("Now", kit.signin(button="#2e6f40", title="Đăng nhập tài khoản"), "Changed by AI, today 10:40")}</div>',
                                       "Bringing yours back replaces what AI did in this frame only. AI's version stays in the list, so you can return to it."],
                [btn("All earlier versions", variant="ghost"), btn("Keep what is here now"), btn("Bring back my version", variant="primary", state="focus")], w=668)
        return editor(l, two_frames(), overlay=scrim(d), h=640)

    b.add("Seeing the earlier one", compare, states=[
        ("See the earlier one", "Opens two previews", "Click it in the notice", "Yours on the left, the current one on the right"),
        ("Bring back my version", "Pressed", "Click or Enter", "This frame becomes yours again; message with Undo"),
        ("Keep what is here now", "Pressed", "Click or Escape", "Closes; the notice is gone"),
        ("All earlier versions", "Resting", "Click", "Opens the full list for this frame"),
    ])
    return b


# ---------------------------------------------------------------- 4. delete and conflicts

def b_safety():
    b = Board("CanvasRedoMomentSafety", "Moments · delete and get back",
              "Nothing is lost without a sentence that says so first, and a way back.", order=43)

    def del_frame(l):
        plane = scr(40, 80, "Sign in") + toast("Deleted “Wrong password”, with its comments and arrows.", ("Undo",))
        return editor(l, plane, side=left(3, frames=(("Sign in", ""), ("Phone", ""))))

    b.add("Delete a frame", del_frame, states=[
        ("Delete (key or menu)", "Done at once, no question", "A frame is selected", "Message with Undo; the frame goes to Recently deleted"),
        ("Undo message", "Stays 6s, or while pointed at or focused", "After a delete", "Undo brings back content, arrows, labels and comments"),
        ("Ctrl + Z", "Same as Undo", "Any time before the canvas is closed", "Brings it back"),
    ])

    def del_page(l):
        d = dlg("Delete the page “Reset password”?", ["Its 3 frames, their notes and comments leave the canvas with it.", "You can bring the whole page back from Recently deleted."],
                [btn("Cancel", state="focus"), btn("Delete page", variant="danger")])
        return editor(l, two_frames(), overlay=scrim(d))

    def del_page_done(l):
        return editor(l, two_frames() + toast("Deleted the page “Reset password” and its 3 frames.", ("Undo",)), side=left(3, pages=(("Sign in", "on"),)))

    b.add("Delete a page: the question", del_page, states=[
        ("Cancel", "Has focus", "The dialog opens", "Enter or Escape keeps the page"),
        ("Delete page", "Resting", "Click", "The page goes; the next page is shown; message with Undo"),
        ("Delete page menu item", "Unavailable", "It is the only page", "Hint: “A canvas needs at least one page.”"),
    ])
    b.add("Delete a page: after", del_page_done, states=[
        ("Undo", "Resting", "Click or Ctrl + Z", "The page returns in its old place with everything in it"),
    ])

    def recently(l):
        cards = (deleted_card("Wrong password", "frame", "You · 2 minutes ago", "focus") + deleted_card("Reset password", "page", "Hoa Mai · yesterday · 3 frames")
                 + deleted_card("Trang chủ cũ", "frame", "AI · 19 Dec") + '<div class="hint">Things deleted before this update are not listed here.</div>')
        return editor(l, two_frames(), side=left_deleted(cards), h=640)

    b.add("Recently deleted (after a reload, too)", recently, states=[
        ("Recently deleted", "Count beside it", "Something was deleted", "The list takes the place of pages and frames in the left panel; the back arrow or Escape returns"),
        ("Bring back", "Pressed, then row gone", "Click", "The frame or page returns where it was, with comments and arrows; message “Brought back”"),
        ("Frame whose page was deleted", "Bring back", "Its page was deleted too", "Its page is brought back with it"),
    ])

    off_menu = tip("A canvas needs at least one page.", kit.menu([("Rename", "text", ""), ("Delete page", "trash", "", "off")], width=240))
    gallery(b, "Smaller delete states", [
        ("Nothing deleted yet", f'<div style="display:flex;height:170px;border:1px solid var(--border);border-radius:12px;overflow:hidden;width:234px">{left_deleted("<div class=hint>Nothing has been deleted. Deleted frames and pages wait here until you bring them back.</div>")}</div>'),
        ("The only page", off_menu),
        ("After Bring back", msg("Brought back “Wrong password”.", "Undo")),
        ("Deleting a frame that links point to", msg("Deleted “Trang chủ”. 1 link to it now goes nowhere.", "Undo")),
    ], [("Recently deleted", "Empty", "Nothing was deleted", "Close"),
        ("Delete page", "Unavailable", "Only one page", "The hint says why"),
        ("Messages", "With Undo", "After the action", "Undo reverses it")])

    c = Board("CanvasRedoMomentConflicts", "Moments · two people, two tabs",
              "When the same thing was changed twice, the person chooses, and can change their mind.", order=44)

    def anyway(l):
        d = dlg("Hoa Mai changed “Wrong password” after your step", ["If you undo anyway, the frame goes back to how it was before your step, and their change to it is replaced. Redo puts their change back."],
                [btn("Keep their change", variant="primary", state="focus"), btn("Undo anyway")], w=480)
        return editor(l, two_frames(), overlay=scrim(d))

    c.add("Undo a step on a frame someone else changed since", anyway, states=[
        ("Keep their change", "Has focus", "Undo reaches a frame changed elsewhere", "That step is skipped; earlier steps stay undoable"),
        ("Undo anyway", "Resting", "Click", "Your step is undone over their change; Redo restores it"),
        ("Escape", "Closes", "Press it", "Nothing is undone; the step stays"),
        ("Undo on other things", "No question", "Only untouched items are affected", "Undone at once"),
    ])

    def tabs2(l):
        def prev(head, content, sub):
            return (f'<div style="width:200px"><b>{esc(head)}</b><div class="hint">{esc(sub)}</div><div style="position:relative;height:244px;margin-top:6px">'
                    f'{kit.frame(0, 0, 200, 244, content, scale=200 / 360)}</div></div>')

        d = dlg("You also changed this in another tab", [f'<div class="hstack" style="gap:24px;align-items:flex-start">{prev("This one", kit.signin(), "Here, 10:42")}{prev("The other", kit.signin(button="#2e6f40"), "Other tab, 10:41")}</div>',
                "The one you do not pick is taken out of “Sign in”. You can still bring it back from “Earlier versions of this frame”."],
                [btn("Keep this one", variant="primary", state="focus"), btn("Use the other")], w=480)
        return editor(l, two_frames(), overlay=scrim(d), h=640)

    c.add("The same frame changed in two tabs", tabs2, states=[
        ("Dialog", "Shown in the tab that saves second", "Both tabs changed the frame", "Nothing is saved over until a choice is made"),
        ("Keep this one", "Has focus", "Click or Enter", "This tab's frame is saved; the other version is listed in Earlier versions"),
        ("Use the other", "Resting", "Click", "The frame reloads with the other one; this one is listed in Earlier versions"),
        ("Escape", "Decide later", "Press it", "Dialog closes, save state reads “Kept on this computer”; clicking it reopens the question"),
    ])

    def busy_restore(l):
        d = dlg("Cannot restore version 4 now", ["Someone is editing a frame. Try again when they finish.", "Nothing was changed. Hoa Mai is editing “Wrong password”."],
                [btn("Close"), btn("Try again", variant="primary", state="focus")])
        return editor(l, two_frames(), overlay=scrim(d))

    c.add("Restore while someone is editing", busy_restore, states=[
        ("Message", "Shown", "A version restore is asked while another person edits any frame", "Nothing is changed"),
        ("Try again", "Refused again or succeeds", "Click", "Succeeds once they have left the frame"),
    ])

    def conflict(l):
        d = dlg("Hoa Mai changed “Sign in” while you were changing it", [
            "Save as copy: theirs stays, and yours becomes a new frame beside it.",
            "Load theirs: your change to this frame is taken off the screen. “Undo” brings it back.",
            "Replace theirs: yours is saved over theirs. Theirs stays in “Earlier versions of this frame”."],
            [btn("Load theirs"), btn("Replace theirs", variant="danger"), btn("Save as copy", variant="primary", state="focus")], w=520)
        return editor(l, two_frames(), overlay=scrim(d), bar=kit.top_bar(l, saved="Kept on this computer"))

    c.add("The same frame or note changed by another person", conflict, states=[
        ("Dialog", "Shown", "Saving finds the same frame or note changed by someone else", "Other changes are already saved and merged"),
        ("Save as copy", "Has focus", "Click or Enter", "“Sign in (your copy)” appears beside theirs and is selected"),
        ("Load theirs", "Resting", "Click", "Theirs is shown; message with Undo"),
        ("Replace theirs", "Red text", "Click", "Yours is saved; theirs is one of the earlier versions"),
        ("A note or label", "Same three choices", "Both changed the same one", "Replace theirs can be taken back with Undo"),
    ])

    def gone(l):
        d = dlg("“Sign in” was deleted while you were changing it", ["Your changes are not lost. Save them as a new frame, or let them go and find the deleted frame in Recently deleted."],
                [btn("Let them go"), btn("Save as a new frame", variant="primary", state="focus")], w=460)
        return editor(l, scr(350, 80, "Wrong password", kit.signin(title="Sai mật khẩu")), overlay=scrim(d), side=left(3, frames=(("Wrong password", ""), ("Phone", ""))))

    c.add("The frame was deleted under you", gone, states=[
        ("Save as a new frame", "Has focus", "Your save finds the frame deleted", "A new frame with your content appears where it was"),
        ("Let them go", "Resting", "Click", "Message with Undo, so the choice can be taken back"),
    ])
    gallery(c, "After the choice", [
        ("Load theirs", msg("Showing Hoa Mai's “Sign in”.", "Undo")),
        ("Let them go", msg("Your changes were set aside.", "Undo")),
        ("Decide later (Escape)", f'<div class="hstack" style="font-weight:600">{icon("info", 14)}Kept on this computer {btn("Choose now", state="focus")}</div>'),
    ], [("Undo", "Available 6s and by Ctrl + Z", "After either choice", "Your version comes back"),
        ("Choose now", "Shown in the top bar", "The two-tab question was put off", "Opens the question again")])
    return [b, c]


# ---------------------------------------------------------------- 5. earlier versions

def _ver_row(head, sub, st="", tag=""):
    mark = f'<span style="color:var(--text-muted)">{icon("sparkle" if tag == "ai" else "history", 15)}</span>'
    return (f'<div class="row {st}" style="min-height:52px;align-items:center">{mark}<div style="flex:1;min-width:0;white-space:normal;line-height:1.35">'
            f'<div style="font-weight:700">{esc(head)}</div><div class="hint">{esc(sub)}</div></div></div>')


def _ver_list(sel=1):
    data = [("Now", "Changed by AI · today 10:40", "ai"), ("Your edits", "Today 10:02 to 10:18 · 14 changes", ""),
            ("Before you edited by hand", "Today 10:02", ""), ("Changed by AI", "Yesterday 16:30", "ai"), ("Hoa Mai's edits", "19 Dec, 09:10 to 09:25", "")]
    return "".join(_ver_row(h, s, "on" if i == sel else ("focus" if i == 9 else ""), t) for i, (h, s, t) in enumerate(data))


def _versions_over(look, preview, listing, foot, h=600):
    return (f'<div class="cv {look} win" style="width:1280px;height:{h}px"><div class="bar"><div class="title" style="max-width:600px">Earlier versions of this frame</div>'
            f'<div class="sub">Sign in</div><div class="grow"></div>{btn("Close", "close")}</div><div class="body">'
            f'<div class="plane">{preview}</div><div class="right" style="width:360px"><div class="pane" style="flex:1">{listing}</div>'
            f'<div class="vstack" style="padding:12px;border-top:1px solid var(--border)">{foot}</div></div></div></div>')


def _preview(content, caption):
    return (f'<div style="{_box(300, 20, 320)}text-align:center;font-weight:700">{esc(caption)}</div>'
            + kit.frame(316, 56, 288, 352, content, scale=0.8)
            + f'<div style="{_box(250, 430, 420)}text-align:center;color:var(--text)" class="hint">A preview. Only this frame changes if you bring it back.</div>')


def b_versions():
    b = Board("CanvasRedoMomentVersions", "Moments · earlier versions of one frame",
              "From the frame menu: a list, a preview, and bringing back one frame only.", order=45)

    def entry(l):
        menu_ = kit.menu(kit.frame_menu({"Earlier versions of this frame": "hover"}), 320, 14, 300)
        return editor(l, two_frames() + kit.sel_box(40, 80, 270, 330) + menu_, right=frame_props("Sign in"), h=720, tools=False, zoom=0)

    b.add("Menu entry", entry, states=[
        ("“Earlier versions of this frame”", "Pointed at", "Frame menu (right click, or ⋯ beside the frame name)", "Opens the list for this frame"),
        ("The same entry", "Not shown", "A picture, Sketch or Diagram frame", "Those keep their own history"),
    ])

    def listing(l):
        foot = (btn("Bring back this version", variant="primary", state="focus") + '<div class="hint">How the frame looks now stays in this list.</div>')
        return _versions_over(l, _preview(kit.signin(button="#2e6f40"), "Your edits · today 10:18"), _ver_list(1), foot)

    b.add("List and preview", listing, states=[
        ("List", "Newest first", "Opened", "Saves close together by one person are one entry"),
        ("Entry", "“Before you edited by hand”", "The version just before the first hand edit", "Has its movement and buttons as they were"),
        ("Entry", "“Changed by AI”", "A save made by AI", "Each AI change is its own entry"),
        ("Entry", "Selected", "Click or arrow keys", "Preview shows it, live; nothing is changed"),
        ("“Now”", "Selected", "Pick the current one", "Bring back is unavailable"),
        ("Escape / Close", "—", "Press it", "Back to the editor; focus returns to the frame"),
    ])

    def done(l):
        plane = two_frames() + toast("Brought back “Before you edited by hand” in “Sign in”. No other frame changed.", ("Undo",))
        return editor(l, plane)

    b.add("Brought back", done, states=[
        ("Message", "With Undo", "A version was brought back", "Undo puts back what was there a moment ago"),
        ("Bringing back", "A new save", "Every time", "Nothing is removed from the list"),
    ])

    def others(l):
        def panel(head, inner, foot):
            return cell(head, f'<div class="cv {l}" style="width:305px;height:430px;border:1px solid var(--border);border-radius:12px;background:var(--panel);display:flex;flex-direction:column;padding:8px;gap:6px">{inner}<div style="flex:1"></div>{foot}</div>', 305)

        sk = "".join(f'<div style="padding:10px 8px" class="vstack">{skel(150)}{skel(100, 10)}</div>' for _ in range(4))
        refused = bar_msg("Someone is editing a frame. Try again when they finish.", [], "warn", "warn", 0, 0, 289)
        return kit.piece(l, cols([
            panel("Loading", sk, btn("Bring back this version", variant="primary", state="off")),
            panel("Empty", '<div style="padding:40px 12px;text-align:center;line-height:1.55">No earlier versions yet.<br>One is kept each time this frame is changed.</div>', btn("Close")),
            panel("Refused", _ver_list(2) + f'<div style="position:relative;height:74px">{refused}</div>', btn("Bring back this version", variant="primary", state="focus")),
            panel("Could not load", '<div style="padding:40px 12px;text-align:center;line-height:1.55">Could not load the earlier versions. Nothing was changed.</div>', btn("Try again", variant="primary", state="focus")),
        ]), w=1280, pad=12)

    gallery(b, "The current one picked, and a frame deleted meanwhile", [
        ("“Now” selected", f'<div class="vstack">{_ver_row("Now", "Changed by AI · today 10:40", "on", "ai")}{btn("Bring back this version", variant="primary", state="off")}</div>'),
        ("Deleted while the list is open", msg("This frame was deleted. Bring it back from Recently deleted first.", "Close")),
    ], [("Bring back", "Unavailable", "The current version is selected", "Pick an earlier one"),
        ("Message", "Shown", "Another person deletes the frame", "Close returns to the editor")])
    b.add("Loading, empty, refused, failed", others, states=[
        ("List", "Loading", "Just opened", "Rows appear; Bring back waits"),
        ("List", "Empty", "The frame was never changed", "Only Close"),
        ("Bring back", "Refused", "Someone else is editing the frame", "Nothing changes; try again later"),
        ("List", "Could not load", "No connection", "Try again reloads the list"),
        ("Frame deleted while the list is open", "Message", "Another person deletes it", "“This frame was deleted. Bring it back from Recently deleted first.”"),
    ])
    return b


# ---------------------------------------------------------------- 6. menus, code view, shortcuts

def b_menus():
    b = Board("CanvasRedoMomentMenus", "Moments · menus, code view and keys",
              "The ⋯ menu in the top bar, the frame menu, the code view, shortcuts and Move to Docs.", order=46)
    more = [("Save a copy", "copy", ""), ("Download", "download", "›", "hover"), ("Code view", "page", ""), ("Keyboard shortcuts", "keyboard", "?"), None, ("Copy link to canvas", "link", ""), ("Open in a Workspace tab", "panel", ""), ("Open in its own window", "frame", ""), ("Move to Docs", "upload", "")]
    kinds = [(a, i_, k, {"Files (ZIP)": "focus", "Moving picture (GIF)": "off"}.get(a, "")) for a, i_, k in kit.DOWNLOAD_ITEMS] + [("This page as one picture (PNG)", "image", "")]

    def top(l):
        note = (f'<div style="{_box(150, 318, 290)}background:var(--panel);border:1px solid var(--border);border-radius:8px;padding:8px 10px;box-shadow:var(--shadow)" class="hint">'
                "A picture or document shows one moment: movement and buttons do not work in it. Files (ZIP) keeps everything.<br><br>GIF is off: nothing in this frame moves.</div>")
        plane = two_frames() + kit.menu(more, 502, 6, 260) + kit.menu(kinds, 244, 6, 250) + note
        return editor(l, plane, bar=kit.top_bar(l, states={"More": "on"}))

    b.add("Top bar ⋯ menu and download kinds", top, states=[
        ("⋯", "Switched on", "Click or Enter", "Menu opens with focus on the first item; arrows move; Escape closes"),
        ("Save a copy", "Resting", "Click", "A new canvas with the same pages and frames; message with “Open the copy”"),
        ("Download", "Submenu open", "Point, click or Right arrow", "With a frame selected it downloads that frame, otherwise every frame (ZIP or PDF)"),
        ("Download", "Working", "A kind is picked", "Message “Making the picture…”, then the file; on failure “Could not make the file. Try Files (ZIP).”"),
        ("Moving picture (GIF)", "Unavailable", "Nothing in the frame moves", "The sentence says why"),
        ("Code view", "Unavailable", "No frame selected", "Hint: “Select a frame first.”"),
        ("Move to Docs", "Not shown", "The canvas is already a Docs page, or view only", "—"),
        ("Copy link to canvas", "Resting", "Click", "The link goes to the clipboard; message “Link copied. Paste it in a ticket or a Docs page.”"),
        ("Open in a Workspace tab / its own window", "Resting", "Click", "Saves, then opens this canvas there; Escape never closes a Workspace tab"),
        ("This page as one picture (PNG)", "Resting", "Click", "Downloads a picture of every frame on the open page, laid out as on the plane"),
    ])

    def frame_menu(l):
        items = kit.menu(kit.frame_menu({"Change size  ›": "on"}), 150, 24, 286)
        sizes = kit.menu([(a, i_, k, "on" if i_ else "") for a, i_, k in kit.SIZE_ITEMS], 442, 118, 300)
        return editor(l, two_frames() + kit.sel_box(40, 80, 270, 330) + items + sizes, right=frame_props("Sign in"), h=720, tools=False, zoom=0)

    b.add("Frame menu", frame_menu, states=[
        ("Frame menu", "Open", "Right click a frame, its ⋯, or Shift + F10", "Acts on that frame"),
        ("Open", "Resting", "Click, Enter or double click", "Goes into the frame; E opens the code view instead"),
        ("Comment", "Resting", "Click", "A comment box opens on the middle of the frame"),
        ("Cut, Copy, Duplicate", "Resting", "Click or the keys shown", "Cut and Copy wait for Paste; Duplicate adds a copy beside it"),
        ("Replace content…", "Resting", "Click", "Choose files; the old content stays in “Earlier versions of this frame”"),
        ("Copy link to frame", "Done", "Click", "Message “Link copied. Paste it in a ticket or a Docs page.”"),
        ("Change size", "Current one marked", "Open the submenu", "Picks a size; comment pins move with what they point at"),
        ("Delete frame", "Red", "Click or Del", "Deletes at once, with Undo"),
        ("Editing rows", "Not shown", "View only", "The shorter menu below"),
    ])

    viewer_rows = [r for r in kit.frame_menu() if r and r[0] in ("Comment", "Copy as picture", "Copy link to frame", "Download  ›", "Present from here", "Code view")]
    gallery(b, "Frame menu for someone who can only view", [("View only", kit.menu(viewer_rows, width=300))],
            [("Short menu", "Open", "Right click a frame while view only", "Nothing in it changes the frame; Code view is read only")])

    def code(l, other=False):
        lines = ['<!doctype html>', '<html lang="vi">', '<body>', '  <h1>Chào mừng trở lại</h1>', '  <input type="email" placeholder="Email">',
                 '  <input type="password" placeholder="Mật khẩu">', '  <button data-kb-link="b_7f21">Đăng nhập</button>', '</body>', '</html>']
        src = "".join(f'<div style="display:flex;gap:14px"><span style="color:var(--text-muted);width:22px;text-align:right">{i}</span><span style="white-space:pre">{esc(t)}</span></div>' for i, t in enumerate(lines, 1))
        files = kit.section("Files") + kit.row("index.html", "page", 0, "on") + kit.row("style.css", "page") + kit.row("anh-bia.png", "image", 0, "off")
        foot = (btn("Cancel") + btn("Save", variant="primary", state="off" if other else ""))
        warn = bar_msg("Hoa Mai is editing this frame. You can read it here but not change it.", [], "warn", "warn", 12, 250, 420) if other else ""
        body = (f'<div class="left">{files}</div><div style="flex:1;position:relative;background:var(--panel-2);padding:14px;font-family:monospace;font-size:13px;line-height:1.9;min-width:0">{src}{warn}</div>'
                f'<div class="plane" style="flex:none;width:352px">{kit.frame(32, 40, 288, 352, kit.signin(), scale=0.8)}</div>')
        bar = f'<div class="bar"><div class="title">Code view</div><div class="sub">Sign in</div><div class="grow"></div>{btn("Copy", "copy")}{foot}</div>'
        return f'<div class="cv {l} win" style="width:1280px;height:520px">{bar}<div class="body">{body}</div></div>'

    b.add("Code view (technical words are allowed here)", code, states=[
        ("Code view", "Open", "From either menu, or E on the selected frame", "Text on the left of a live preview; the preview follows typing"),
        ("Save", "Unavailable", "Nothing changed, or someone else is editing", "Saving makes a new earlier version"),
        ("Cancel / Escape", "With changes", "Press it", "Closes; message “Your typing was set aside.” with Undo, which reopens with it"),
        ("Tab key", "Indents in the text", "Focus is in the code", "Escape then Tab leaves the text, said in a hint under it"),
    ])
    def lost(l, holder_name, copied=False):
        lines = ['<!doctype html>', '<html lang="vi">', '<body>', '  <h1>Chào mừng bạn quay lại</h1>', '</body>', '</html>']
        src = "".join(f'<div style="white-space:pre">{esc(t)}</div>' for t in lines)
        who = f"{holder_name} is editing it now. " if holder_name else ""
        note = (f'<div style="background:var(--warn-soft);color:var(--warn-text);padding:12px 16px;border-bottom:1px solid var(--border)">'
                f'<b>You no longer have “Sign in” to yourself</b><div style="line-height:1.5">{esc(who)}What you typed is kept on this computer. Nothing is lost.</div>'
                f'<div class="hstack" style="margin-top:8px;color:var(--text)">{btn("Save as a new frame", variant="primary", state="focus")}'
                f'{btn("Copied" if copied else "Copy my code", "check" if copied else "copy")}</div></div>')
        bar = f'<div class="bar"><div class="title">Code view</div><div class="sub">Sign in</div><div class="grow"></div>{btn("Cancel")}{btn("Save", variant="primary", state="off")}</div>'
        return (f'<div class="cv {l} win" style="width:630px;height:400px">{bar}{note}<div style="flex:1;background:var(--panel-2);padding:14px;'
                f'font-family:monospace;font-size:13px;line-height:1.9">{src}</div></div>')

    b.add("The code view loses hold of the frame", lambda l: cols([lost(l, "Hoa Mai"), lost(l, "", True)]), states=[
        ("Notice", "Shown, Save unavailable", "Idle too long, or someone else took the frame while you were away", "Your typing stays on screen and on this computer"),
        ("Save as a new frame", "Has focus", "Click or Enter", "A new frame holds your version beside “Sign in”, which is left as it is"),
        ("Copy my code", "“Copied”", "Click", "All the files are on the clipboard"),
    ])
    b.add("Code view while someone else is editing", lambda l: code(l, True), states=[
        ("Text", "Read only", "Another person has the frame", "Copy still works"),
    ])

    # The keyboard shortcuts list is drawn once, on the "right-click menus and keyboard shortcuts" board (screens_edit.py).

    gallery(b, "Messages and short menus", [
        ("Download working", f'<div style="border:1px solid var(--border);border-radius:12px;padding:12px 16px">{spinner_line("Making the picture…")}</div>'),
        ("Download failed", msg("Could not make the file. Try Files (ZIP).", "Close")),
        ("Save a copy done", msg("Saved a copy.", "Open the copy")),
        ("Copy link done", msg("Link copied. Paste it in a ticket or a Docs page.")),
        ("Code view closed with typing", msg("Your typing was set aside.", "Undo")),
        ("Move to Docs failed", msg("Could not move it. It is still here.", "Try again")),
        ("Code view with no frame selected", tip("Select a frame first.", kit.menu([("Code view", "page", "", "off")], width=240))),
        ("⋯ for someone who can only view", kit.menu([("Download  ›", "download", ""), ("Code view", "page", ""), ("Keyboard shortcuts", "keyboard", "?")], width=250)),
    ], [("Messages", "Stay 6s, or while pointed at", "The action ends", "Read aloud; the button acts"),
        ("Code view item", "Unavailable", "No frame selected", "Hint says why")])

    def move(l):
        d = dlg("Move to Docs?", ["This canvas becomes a page in Docs. Texts that show it keep showing it.", "It cannot be moved back. To keep one here as well, save a copy first."],
                [btn("Cancel", state="focus"), btn("Save a copy"), btn("Move to Docs", variant="primary")], w=480)
        return editor(l, two_frames(), overlay=scrim(d))

    b.add("Move to Docs", move, states=[
        ("Cancel", "Has focus", "Dialog opens", "Nothing happens"),
        ("Move to Docs", "Working", "Click", "Saves first, then the Docs page opens; on failure “Could not move it. It is still here.”"),
    ])
    return b


# ---------------------------------------------------------------- 7. dialogs, focus, Escape

_ESCAPE = [
    ("An input method is composing a word, in any text field", "Ends the word only; nothing closes"),
    ("A drag or resize is in progress", "Cancels it"), ("A menu, dialog or keys list is open", "Closes it"),
    ("“Try it” is running, or a comment draft or selection box exists", "Ends it"), ("Text is being edited", "Leaves text editing"),
    ("A tool other than Select is active", "Returns to Select"), ("An element is selected", "Selects what holds it; from the outermost one, clears the selection"),
    ("Inside a frame with nothing selected", "Leaves the frame"), ("A fly-out from the folded rail is open", "Closes it"), ("Focus mode is on", "Ends it"),
    ("Frames are selected on the plane", "Clears the selection"), ("Nothing of the above, full-window editor", "Closes the editor (not inside Docs or a Workspace tab)"),
]


def b_dialogs():
    b = Board("CanvasRedoMomentDialogs", "Moments · app dialogs, keyboard order and Escape",
              "The app's own dialogs replace the browser's boxes. Focus stays inside them, and Escape has one fixed order.", order=47)

    def rename(l):
        def one(head, value, st, hint, ok="", kind="hint"):
            d = dlg("Rename frame", [f'<div class="vstack">{kit.field(value, st, "Name")}<div class="{kind}">{esc(hint)}</div></div>'],
                    [btn("Cancel"), btn("Rename", variant="primary", state=ok)], w=390)
            return cell(head, d, 390)

        return kit.piece(l, cols([
            one("Opens with the name selected", "Sign in", "typing", "Enter renames. Escape cancels."),
            one("Empty name", "", "bad", "Type a name for the frame.", "off", "err"),
            one("Name already long", "Đăng nhập cho người dùng mới trên điện thoại", "focus", "Long names are cut in lists and shown in full when pointed at."),
        ]), w=1280, pad=24)

    b.add("Rename (frame, page or canvas)", rename, states=[
        ("Name field", "Selected text, focus", "Dialog opens", "Typing replaces it"),
        ("Rename", "Unavailable", "The name is empty", "A sentence under the field says what to type"),
        ("Enter, Escape", "Composing", "Telex, VNI or another input method is building a word", "They belong to the input method; the dialog stays"),
        ("Rename", "Working, then closed", "Enter or click", "The new name shows; Ctrl + Z puts the old one back"),
    ])

    def restore(l):
        d = dlg("Restore version 4?", ["Every page and frame goes back to how it looked on 21 Dec, 17:40.", "How it looks now is saved first as a new version in History, so you can return to it."],
                [btn("Cancel", state="focus"), btn("Restore", variant="primary")], w=480)
        return editor(l, two_frames(), overlay=scrim(d))

    b.add("Restore a version of the whole canvas", restore, states=[
        ("Cancel", "Has focus", "Dialog opens", "Nothing changes"),
        ("Restore", "Working", "Click", "Saves and leaves your open frame, saves the current state as a version, then restores"),
        ("Restore", "Refused", "Someone is editing a frame", "“Someone is editing a frame. Try again when they finish.”"),
    ])

    def order(l):
        d = (f'<div style="position:relative;width:480px;margin:0 auto">'
             + dlg("Delete the page “Reset password”?", ["Its 3 frames, their notes and comments leave the canvas with it.", "You can bring the whole page back from Recently deleted."],
                   [btn("Cancel", state="focus"), btn("Delete page", variant="danger")], w=480)
             + num(1, 246, 164) + num(2, 334, 164) + "</div>")
        return kit.piece(l, f'<div style="padding:24px">{d}</div>', w=1280, bg="plane")

    b.add("Keyboard order inside a dialog", order, states=[
        ("1. Safe choice", "Focus on open", "Any dialog that can lose something", "In a rename dialog the field gets focus first instead"),
        ("2. Tab / Shift + Tab", "Cycle", "Press it", "Order 1, 2 then 1 again; focus never reaches the page behind"),
        ("Enter", "Acts on the focused control", "Press it", "In a one-line field it presses the main button; in a comment box it is a new line and Ctrl/⌘ + Enter sends"),
        ("Escape", "Same as Cancel", "Press it", "Closes; focus returns to the control that opened the dialog, or the next row if that is gone"),
        ("Screen reader", "Says title and sentences", "Dialog opens", "Messages with Undo are read out without taking focus; Ctrl + F6 moves to them"),
    ])

    def ladder(l):
        def item(i, cond, does):
            return (f'<div class="hstack" style="padding:6px 10px;border:1px solid var(--border);border-radius:8px;align-items:center;min-height:40px">'
                    f'<span style="width:24px;height:24px;border-radius:50%;background:var(--accent-soft);display:flex;align-items:center;justify-content:center;font-weight:800;font-size:12px;flex:none">{i}</span>'
                    f'<span style="width:520px;font-weight:700">{esc(cond)}</span>{icon("chevron-right", 16)}<span style="flex:1">{esc(does)}</span></div>')

        rows = "".join(item(i, c, d) for i, (c, d) in enumerate(_ESCAPE, 1))
        head = '<div class="hstack" style="margin-bottom:4px"><span style="font-weight:800;border:1px solid var(--border-strong);border-radius:8px;padding:4px 12px">Esc</span><span>does the first of these that applies</span></div>'
        return kit.piece(l, f'<div class="vstack" style="gap:6px">{head}{rows}</div>', w=1280, pad=20)

    b.add("Escape order", ladder, states=[("Escape", f"{i}. {c}", "Press Escape once", d) for i, (c, d) in enumerate(_ESCAPE, 1)])

    def fields(l):
        names = ("Frame, page and canvas names", "Layer names", "Words typed in a frame", "Notes, labels and arrow words", "Comments and replies",
                 "Search boxes", "Number, size and colour fields", "Code view")
        return kit.piece(l, cols([f'<div style="width:292px;border:1px solid var(--border);border-radius:8px;padding:10px;font-weight:700">{esc(n)}</div>' for n in names], 12), w=1280, pad=20)

    b.add("Every text field while an input method is composing", fields, states=[
        ("Enter, Escape in every field above", "Composing", "Telex, VNI or another input method is building a word", "They belong to the input method; nothing is sent, applied or closed"),
        ("Enter, Escape", "Word finished", "Press again", "Do what the field says"),
    ])
    return b


# ---------------------------------------------------------------- 8. Present

_STAGE_DOCK = 66  # height the row of viewing tools takes at the foot of the stage


def _sep():
    return '<span style="width:1px;height:24px;background:var(--border);flex:none;margin:0 4px"></span>'


def dock(states=None, width="390 × 844", zoom=89, max_w=900, bottom=12):
    """The viewing tools under the frame, one row of icons. states: {label: state}."""
    st = (states or {}).get

    def b(label, ic):
        state = st(label, "")
        hint = f'<span class="toolhint">{label}</span>' if state == "hover" else ""
        look = {"on": "background:var(--accent-soft);", "hover": "background:var(--panel-2);", "off": "color:var(--text-off);",
                "focus": "outline:2px solid var(--focus);", "press": "background:var(--panel-3);"}.get(state, "")
        return f'<span style="position:relative;display:flex;align-items:center;justify-content:center;width:34px;height:34px;border-radius:9px;{look}" aria-label="{label}">{kit.icon(ic, 17)}{hint}</span>'

    sep = '<span style="width:1px;height:20px;margin:0 6px;background:var(--border)"></span>'
    size = f'<span style="display:flex;align-items:center;gap:4px;height:34px;padding:0 8px;font-weight:600;{"background:var(--panel-2);border-radius:9px;" if st("Size", "") else ""}">{width}{kit.icon("chevron-down", 14)}</span>'
    inner = (b("Desktop", "desktop") + b("Tablet", "tablet") + b("Phone", "phone") + size + b("Rotate", "rotate") + b("Device outline", "outline") + sep
             + b("Zoom out", "minus") + f'<span style="width:44px;text-align:center;font-weight:700;font-size:12px">{zoom}%</span>' + b("Zoom in", "plus")
             + b("Fit screen", "fit-screen") + b("Fit width", "fit-width") + sep
             + b("All frames", "frame") + b("Small frames", "thumbs") + b("Comment", "chat") + b("Notes", "note") + b("Focus", "focus"))
    return (f'<div style="position:absolute;left:0;right:0;bottom:{bottom}px;display:flex;justify-content:center;z-index:5">'
            f'<div class="float" style="position:static;display:flex;align-items:center;gap:2px">{inner}</div></div>')


def _present_at(h, side=False):
    """Left and top of the 320 × 392 frame on the Present stage."""
    return ((1280 - (288 if side else 0)) - 320) // 2, (h - 56 - 392 - _STAGE_DOCK) // 2


def _present(look, content, name="Sign in", pos="1 of 6", chrome=True, extra="", side="", prev="off", nxt="", h=700, comments=False, tools=None, opened_from=False):
    fx, top = _present_at(h, bool(side))
    bar = ""
    if chrome:
        step = (f'<div style="position:absolute;left:50%;transform:translateX(-50%);display:flex;align-items:center;gap:4px;border:1px solid var(--border);border-radius:var(--radius-m)">'
                f'{btn(ic="chevron-left", variant="ghost", state=prev)}<b style="min-width:56px;text-align:center">{esc(pos)}</b>{btn(ic="chevron-right", variant="ghost", state=nxt)}</div>')
        bar = (f'<div class="bar" style="position:relative">{btn("Sign in", "chevron-down")}<div class="title">{esc(name)}</div>{step}<div class="grow"></div>'
               f'{btn("Comments", "chat", state="on" if comments else "")}{btn("Open canvas") if opened_from else ""}{btn(ic="close")}</div>')
    else:
        top = (h - 392) // 2
    foot = (tools if tools is not None else dock()) if chrome else ""
    stage = f'<div class="plane" style="background-image:none">{kit.frame(fx, top, 320, 392, content, scale=320 / 360)}{extra}{foot}</div>'
    return f'<div class="cv {look} win" style="width:1280px;height:{h}px">{bar}<div class="body">{stage}{side}</div></div>'


def device(kind, content, rotated=False, outline=True):
    """One frame at a phone, tablet or desktop width, with or without its device outline, on a small stage."""
    w, h, s = {"phone": (130, 280, 130 / 360), "tablet": (200, 280, 200 / 360), "desktop": (330, 206, 0.5)}[kind]
    if rotated:
        w, h, s = h, w, h / 440 if kind == "phone" else w / 440
    inner = round(360 * s) if kind == "desktop" else w
    screen = f'<div style="position:relative;width:{w}px;height:{h}px;overflow:hidden;background:#ffffff">{kit.frame((w - inner) // 2, 0, inner, h, content, scale=s)}</div>'
    if not outline:
        return screen
    z = {"phone": 0.36, "tablet": 0.3, "desktop": 1}[kind]
    if kind == "desktop":
        return (f'<div class="device desktop"><div class="winbar"><span class="dots"><i></i><i></i><i></i></span>'
                f'<span class="address">Sign in</span></div>{screen}</div>')
    turned = rotated and kind == "phone"
    status = ('<span class="dstatus"><b>9:41</b><span class="dsig"><i></i><i></i><i></i><i></i><em></em></span></span>' if kind == "phone" else "")
    extras = ('<span class="disland"></span><span class="dhome"></span>' if kind == "phone" else '<span class="dhome"></span>')
    keys = '<i class="dkey k1"></i><i class="dkey k2"></i><i class="dkey k3"></i><i class="dkey k4"></i>' if kind == "phone" else ""
    lens = '<span class="dlens"></span>' if kind == "tablet" else ""
    body = "iphone" if kind == "phone" else "tablet"
    return (f'<div class="device {kind} {body}{" turned" if turned else ""}" style="--z:{z}">{keys}{lens}'
            f'<div class="dscreen">{screen}{status}{extras}</div></div>')


def b_present():
    b = Board("CanvasRedoMomentPresent", "Moments · Present",
              "One view for showing frames: step by order, follow links, read comments. It replaces Open, the large view and Present as separate buttons.", order=48)

    b.add("The view, with its bar", lambda l: _present(l, kit.signin(), extra=kit.cursor(690, 280, "hand")), states=[
        ("Present", "Opens", "Top bar button or “Present from here”", "Saves first; starts on the selected frame, else the first by frame order"),
        ("Next / Previous", "Unavailable at the ends", "First or last frame", "→ ← , Space and Page Down / Up do the same; order runs through every page"),
        ("The frame", "Live", "Always", "Buttons, fields and links in it work, as with “Try it”; nothing typed here is saved"),
        ("Keys while typing in the frame", "Go to the frame", "A field in the frame has focus", "Arrows and Space stay there; Escape still leaves Present"),
        ("Escape", "One thing at a time", "Press it", "A comment being written, then the comment tool, an open menu, “All frames”, “Focus”, the comments panel; then leaves"),
        ("Close", "Resting", "Click", "Returns to where Present was opened from: the editor on the same page and zoom, or the ticket or Docs text"),
        ("Open canvas", "Shown when opened from a ticket or Docs text", "The person may edit", "Opens the editor on this frame"),
    ])
    b.add("Bar hidden", lambda l: _present(l, kit.signin(), chrome=False), states=[
        ("Bar", "Hidden", "3 seconds with no pointer move or key", "Moving the pointer, tapping or pressing Tab brings it back"),
        ("Bar", "Stays", "Pointer or keyboard focus is on it, comments are open, or a message shows", "Hides again only after these end"),
        ("Screen readers", "Bar always present", "Hidden only to the eye", "It can be reached with Tab at any time"),
    ])

    def linked(l):
        msg = toast("Went to “New password” on the page Reset password.", ("Back",), x=340, bottom=128, w=600)
        return _present(l, kit.signin(title="Mật khẩu mới", parts=("heading", "password", "button")), "New password", "4 of 6", prev="", extra=msg)

    b.add("Followed a link to a frame on another page", linked, states=[
        ("Linked element", "Pointed at or focused", "Pointer or Tab reaches it", "Hand cursor and a ring; click or Enter goes to the frame"),
        ("Back", "In the message and as Backspace", "After following a link", "Returns to the frame you came from"),
        ("Previous / Next", "From the new frame", "After a link", "Follow the order around the frame you are on"),
        ("Circular links", "Allowed", "A links to B and B to A", "Each step goes into the back list; Escape still leaves at once"),
        ("Link to the same frame", "Nothing moves", "Click", "Message “You are already on this frame.”"),
    ])

    def broken(l):
        fx, top = _present_at(700)
        ring = f'<div class="sel" style="left:{fx + 35}px;top:{top + 213}px;width:250px;height:41px"></div>'
        msg_ = bar_msg("This link goes nowhere: the frame “Dashboard” was deleted by Hoa Mai yesterday. You can bring it back from Recently deleted.", [btn("OK", state="focus")], "warn", "warn", 360, 418, 560)
        return _present(l, kit.signin(), extra=ring + msg_)

    b.add("A broken link", broken, states=[
        ("Click on a broken link", "Message with the reason", "The linked frame was deleted", "Stays on the frame; OK or Escape closes the message"),
        ("Reason", "Deleted", "In Recently deleted", "Says who and when"),
        ("Reason", "Not found", "No longer anywhere (for example a copy from another canvas)", "“This link goes nowhere: its frame is not on this canvas.”"),
    ])

    def thread_panel(reply):
        return ('<div class="right">' + kit.tabs("Comments", ("Comments",)) + '<div class="pane">'
                + '<div class="hint">On this frame · 1 of 2</div><div class="card on"><div class="hstack"><span class="avatar">HM</span><b>Hoa Mai</b><span class="hint">2 h</span></div>'
                + '<div>Nút này nên to hơn một chút.</div><div class="hstack">' + btn("Resolve") + "</div></div>" + reply
                + '<div class="card"><div class="hstack"><span class="avatar">TN</span><b>Tuấn</b><span class="hint">1 d</span></div><div>Thêm “Quên mật khẩu?”.</div></div>'
                + '<div class="hstack">' + btn("Previous", "chevron-left") + btn("Next", "chevron-right") + "</div></div></div>")

    def tall(l):
        def block(y, h, text):
            return f'<div style="position:absolute;left:80px;top:{y}px;width:1120px;height:{h}px;border-radius:12px;background:#eef0ec;font-size:34px;font-weight:800;padding:32px">{text}</div>'

        content = block(60, 360, "Trang chủ") + block(460, 420, "Sản phẩm nổi bật") + block(920, 420, "Đánh giá của khách") + block(1380, 420, "Liên hệ")
        page = kit.frame(32, 0, 1216, 1900, content, scale=0.95)
        bar_ = f'<div style="position:absolute;right:6px;top:8px;width:8px;height:190px;border-radius:4px;background:var(--border-strong)"></div>'
        stage = f'<div class="plane" style="background-image:none">{page}{bar_}{dock(width="1280 × 2000", zoom=95)}</div>'
        bar = (f'<div class="bar"><div class="title">Trang chủ</div><div class="sub">2 of 6</div><div class="grow"></div>{btn("Previous", "chevron-left")}{btn("Next", "chevron-right")}'
               f'{btn("Comments", "chat")}{btn("Close", "close")}</div>')
        return f'<div class="cv {l} win" style="width:1280px;height:700px">{bar}<div class="body">{stage}</div></div>'

    b.add("A tall frame opens fitted to width", tall, states=[
        ("Frame", "Fitted to width, from the top", "Its height is more than 1.4 times its width", "Scroll or the wheel moves down the page; never enlarged past 125%"),
        ("Frame", "Whole frame in the window", "Any other shape", "Nothing to scroll"),
        ("Fit screen", "Resting", "Click it", "The whole tall frame in the window"),
    ])

    def comments(l):
        fx, top = _present_at(700, True)
        return _present(l, kit.signin(), side=thread_panel(reply_box()), comments=True, extra=kit.pin(fx + 292, top + 232, 1) + kit.pin(fx + 250, top + 320, 2))

    b.add("Comments from Present", comments, states=[
        ("Reply box", "Write / Preview", "Under a thread", "Several lines of Markdown, Attach; Ctrl/⌘ + Enter sends, Enter is a new line"),
        ("Comments", "Switched on", "Click, or C", "Panel opens beside the frame; pins appear"),
        ("Previous / Next under the comments", "Moves across frames", "Click", "Shows the next open comment and its frame, in frame order"),
        ("Pin", "Clicked", "Click it", "Its thread is highlighted in the panel"),
        ("Reply / Resolve", "Available", "The person may comment", "A viewer who may not comment sees the threads only"),
        ("No comments", "Empty", "None on the canvas", "“No comments yet.”"),
    ])

    def draft(l):
        fx, top = _present_at(700)
        modes = kit.menu([("Pin on a spot", "chat", "", ""), ("On an element", "select", "", "on"), ("Draw a box", "box", "", ""), ("Draw freehand", "line", "", "")], 790, 370, 220)
        new_box = (f'<div class="card" style="{_box(40, 150, 360)}box-shadow:var(--shadow)"><b>New comment on “Sign in”</b>{composer("Nút này nên có màu đậm hơn")}</div>')
        ring = f'<div class="sel" style="left:{fx + 35}px;top:{top + 213}px;width:250px;height:41px"></div>'
        return _present(l, kit.signin(), extra=ring + new_box + modes, tools=dock({"Comment": "on"}))

    b.add("Writing a comment from Present", draft, states=[
        ("Comment", "Switched on", "Click, or C", "Offers Pin on a spot, On an element, Draw a box and Draw freehand; the last used one is marked"),
        ("Comment tool", "Active", "A way was picked", "The next click or drag marks the frame instead of using it"),
        ("Send", "Unavailable while empty", "Type, then Send or Ctrl/⌘ + Enter", "A pin appears and the comments panel opens on it; Enter alone is a new line"),
        ("Enter, Escape", "Composing", "An input method is building a word", "They belong to the input method; nothing is sent or closed"),
        ("Escape, empty box", "Closes", "Press it", "Nothing to lose"),
        ("Escape, with words", "Asks", "Press it", "“Discard this comment?”"),
        ("Comment", "Not shown", "The person may not comment", "—"),
    ])

    def discard(l):
        d = dlg("Discard this comment?", ["What you wrote will be gone. Choose “Keep writing” to go on with it."],
                [btn("Keep writing", variant="primary", state="focus"), btn("Discard", variant="danger")], w=420)
        return _present(l, kit.signin(), extra=scrim(d))

    b.add("Discard a comment", discard, states=[
        ("Keep writing", "Has focus", "Enter or Escape", "Back to the box with the words in it"),
        ("Discard", "Red text", "Click", "The box closes"),
    ])

    gallery(b, "Small states in Present", [
        ("Linked element reached with Tab", '<div style="background:#ffffff;border-radius:8px;padding:16px;position:relative;height:80px"><div style="outline:2px solid var(--focus);outline-offset:3px;background:#e2793d;color:#1c1005;border-radius:8px;height:46px;display:flex;align-items:center;justify-content:center;font-weight:700">Đăng nhập</div>' + kit.cursor(230, 40, "hand") + "</div>"),
        ("Link to the frame you are on", msg("You are already on this frame.", "OK")),
        ("Link to a frame that is nowhere", msg("This link goes nowhere: its frame is not on this canvas.", "OK")),
        ("Comments panel, none yet", '<div style="border:1px solid var(--border);border-radius:12px;padding:32px;text-align:center">No comments yet.</div>'),
        ("Opened from a ticket or a Docs card", f'<div class="hstack" style="justify-content:flex-end;border:1px solid var(--border);border-radius:12px;padding:8px">{btn("Comments", "chat")}{btn("Open canvas", state="focus")}{btn("Close", "close")}</div>'),
        ("A page with no frames", '<div style="border:1px solid var(--border);border-radius:12px;padding:32px;text-align:center">This page has no frames yet.</div>'),
    ], [("Linked element", "Focus ring", "Tab reaches it", "Enter follows the link"),
        ("Messages", "Shown", "The click has nowhere to go", "OK or Escape closes")])

    return b


def b_present_tools():
    b = Board("CanvasRedoMomentPresentTools", "Moments · Present, ways of looking",
              "The viewing tools of today’s large view, kept in Present: widths and device outlines, every frame at once, small frames, zoom and focus.", order=48)

    def widths(l):
        def stage(inner, h=350):
            return f'<div style="height:{h}px;display:flex;align-items:center;justify-content:center;background:var(--plane);border-radius:12px">{inner}</div>'

        # every size of today's large view (ViewportControls.tsx)
        sizes = kit.menu([("Frame size", None, "360 × 440", ""), None, ("Desktop", None, "1440 × 900", ""), ("Laptop", None, "1280 × 800", ""), ("Full HD", None, "1920 × 1080", ""),
                          ("Full (100%)", None, "", ""), ("iPad Mini", None, "768 × 1024", ""), ("iPad Air", None, "820 × 1180", ""), ("iPad Pro", None, "1024 × 1366", ""),
                          ("Android", None, "360 × 800", ""), ("iPhone SE", None, "375 × 667", ""), ("iPhone", "check", "390 × 844", "on"), ("iPhone Pro Max", None, "430 × 932", ""),
                          None, ("Custom…", None, "", "")], width=300)
        custom = (f'<div class="menu static" style="padding:10px;width:300px"><b>Custom size</b><div class="hstack" style="margin-top:8px">{kit.field("100", "bad", "Width")}{kit.field("800", "", "Height")}</div>'
                  f'<div class="err" style="margin-top:6px">Use a width and height between 200 and 3840.</div><div style="margin-top:8px">{btn("Apply", variant="primary", state="off")}</div></div>')
        fixed = (f'<div class="vstack" style="align-items:center"><div style="position:relative;width:104px;height:225px">{kit.frame(0, 0, 104, 225, kit.signin(), scale=104 / 360)}</div><div class="float" style="position:static">'
                 f'<span style="padding:0 8px;font-size:12px;font-weight:600;color:var(--text-muted)">Fixed width · 360 × 600</span></div></div>')
        cells = [("Desktop, with device outline", stage(device("desktop", kit.signin()))), ("Tablet", stage(device("tablet", kit.signin()))),
                 ("Phone", stage(device("phone", kit.signin()))), ("Phone, rotated", stage(device("phone", kit.signin(), rotated=True))),
                 ("Phone, device outline off", stage(device("phone", kit.signin(), outline=False))), ("A frame made for one width", stage(fixed)),
                 ("Size menu", sizes), ("Custom size, not accepted", custom)]
        return kit.piece(l, cols([cell(n, h, 400) for n, h in cells]), w=1280)

    b.add("Desktop, tablet, phone, rotate and device outline", widths, states=[
        ("Desktop / Tablet / Phone", "One is on", "Click", "The frame is drawn at that width; comment pins move with what they point at"),
        ("Desktop / Tablet / Phone", "Hidden", "The frame does not change with width", "'Fixed width' and its own size take their place"),
        ("Rotate", "Only on tablet and phone", "Click", "Swaps width and height"),
        ("Device outline", "On / off", "Click", "Draws or removes the device around the frame"),
        ("Custom…", "Not accepted", "A number outside 200 to 3840", "The sentence says the range"),
    ])

    def grid(l):
        def thumb(name, content, on=""):
            ring = "outline:2px solid var(--focus);outline-offset:3px;" if on == "focus" else ("outline:2px solid var(--select);outline-offset:3px;" if on == "on" else "")
            return (f'<div style="width:190px"><div style="position:relative;width:190px;height:150px;overflow:hidden;border-radius:6px;{ring}">{kit.frame(0, 0, 190, 150, content, scale=190 / 360)}</div>'
                    f'<div style="margin-top:8px;font-weight:700">{esc(name)}</div></div>')

        first = cols([thumb("Sign in", kit.signin(), "on"), thumb("Wrong password", kit.signin(title="Sai mật khẩu"), "focus"),
                      thumb("Phone", kit.signin(parts=("heading", "button")))], 28)
        second = cols([thumb("Check your email", kit.signin(title="Kiểm tra email", parts=("heading", "image"))),
                       thumb("New password", kit.signin(title="Mật khẩu mới", parts=("heading", "password", "button")))], 28)
        bar = f'<div class="bar"><div class="title">All frames</div><div class="grow"></div>{btn("Back to the frame", "close")}</div>'
        body = f'<div class="plane" style="background-image:none;padding:0 24px">{kit.section("Sign in")}<div style="padding-top:8px">{first}</div>{kit.section("Reset password")}<div style="padding-top:8px">{second}</div></div>'
        return f'<div class="cv {l} win" style="width:1280px;height:600px">{bar}<div class="body">{body}</div></div>'

    b.add("All frames (G)", grid, states=[
        ("All frames", "Open", "Click it, or G", "Every frame, grouped by page; the current one is ringed"),
        ("A frame", "Keyboard focus", "Arrow keys", "Enter shows it"),
        ("Back to the frame", "Resting", "Click, G or Escape", "Returns to the frame you were on"),
    ])

    def strip(l):
        def film(name, content, on=False):
            ring = "outline:2px solid var(--select);outline-offset:2px;" if on else ""
            return (f'<div style="width:88px;text-align:center"><div style="position:relative;width:88px;height:58px;overflow:hidden;border-radius:4px;{ring}">{kit.frame(0, 0, 88, 58, content, scale=88 / 360)}</div>'
                    f'<div style="font-size:11px;margin-top:4px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-weight:{800 if on else 500}">{esc(name)}</div></div>')

        items = [film("Sign in", kit.signin(), True), film("Wrong password", kit.signin(title="Sai mật khẩu")), film("Phone", kit.signin(parts=("heading", "button"))),
                 film("Check your email", kit.signin(parts=("heading", "image"))), film("New password", kit.signin(parts=("heading", "password")))]
        bar_ = f'<div style="position:absolute;left:0;right:0;bottom:128px;display:flex;justify-content:center"><div class="float" style="position:static;gap:14px;padding:10px">{"".join(items)}</div></div>'
        note = (f'<div style="{_box(48, 60, 200)}background:#fff3b0;color:#3a2e0a;padding:12px;border-radius:4px;box-shadow:var(--shadow);font-weight:600">'
                'Hỏi lại: có cần “Ghi nhớ tôi” không?</div>')
        fx, _ = _present_at(760)
        return _present(l, kit.signin(), h=760, extra=note + bar_, tools=dock({"Small frames": "on", "Notes": "on"}))

    b.add("Small frames along the foot, and notes", strip, states=[
        ("Small frames", "Switched on", "Click it", "A strip of the page’s frames; the current one is ringed; click one to show it"),
        ("Small frames", "Unavailable", "The page has one frame", "Nothing to choose"),
        ("Notes", "Switched on", "Click it", "Sticky notes tied to this frame by an arrow are shown beside it"),
    ])

    def zoomed(l):
        def win(head, zoom, fit, w, scale, st):
            frame_ = kit.frame((620 - w) // 2, 16, w, 400, kit.signin(), scale=scale)
            foot = (f'<div style="position:absolute;left:0;right:0;bottom:12px;display:flex;justify-content:center"><div class="float" style="position:static">{btn(ic="minus", variant="ghost")}'
                    f'<span style="width:48px;text-align:center;font-weight:700">{zoom}%</span>{btn(ic="plus", variant="ghost", state=st)}{btn(fit, variant="ghost")}</div></div>')
            return cell(head, f'<div class="cv {l} win" style="width:620px;height:460px"><div class="plane" style="background-image:none">{frame_}{foot}</div></div>', 620)

        return cols([win("Zoomed in: scroll to see the rest", 150, "Fit", 540, 1.5, "hover"), win("Fit width: a tall frame, never past 125%", 125, "Fit", 450, 1.25, "")])

    b.add("Zoom and fit width", zoomed, states=[
        ("+ / −", "Resting", "Click, the + and − keys, or Ctrl and the wheel", "Between 10% and 300%"),
        ("The number", "Resting", "Click it, or 0", "Switches between 100% and fitting the window"),
        ("Fit screen / Fit width", "One is on, the zoom beside them", "Click", "Whole frame in the window, or as wide as the window; neither is on after zooming by hand"),
        ("Next / Previous", "Zoom resets", "Another frame is shown", "Starts fitted; a frame taller than 1.4 times its width starts fitted to width, at the top"),
        ("Wheel over the frame", "Scrolls the page", "In Present; Ctrl/⌘ + wheel zooms", "The page moves under the pointer"),
    ])

    def focus(l):
        fx, _ = _present_at(700)
        back = f'<div class="float" style="right:12px;bottom:12px">{btn("Show bar", variant="ghost", state="focus")}</div>'
        return _present(l, kit.signin(), chrome=False, extra=dock({"Focus": "on"}) + back)

    b.add("Focus", focus, states=[
        ("Focus", "On", "Click it, or F", "The top bar goes away, even when the pointer moves; the viewing tools stay"),
        ("Show bar", "Resting", "Click, F or Escape", "The top bar comes back"),
    ])
    def tryit(l):
        chipb = (f'<div style="{_box(60, 426)}background:var(--text);color:var(--panel);border-radius:12px;padding:6px 6px 6px 14px;display:flex;gap:12px;align-items:center;font-weight:700">'
                 f'Trying it. Clicks go to the frame.{btn("Stop", style="background:var(--panel);color:var(--text)")}</div>')
        return editor(l, two_frames() + f'<div class="sel" style="left:40px;top:80px;width:270px;height:330px"></div>' + chipb + kit.cursor(180, 270, "hand"), right=frame_props("Sign in"), h=640)

    b.add("“Try it” in the editor", tryit, states=[
        ("Try it", "Running", "“Try it” in the right-click menu or the right panel, or I", "The frame reacts to clicks and typing; nothing is saved"),
        ("Wheel over the frame", "Scrolls the page", "While Try it runs; otherwise the wheel moves or zooms the plane", "Ctrl/⌘ + wheel still zooms the plane"),
        ("Stop", "Ends it", "Stop, Escape or a click on the plane", "The frame returns to how it looks when opened"),
        ("In Present", "No “Try it” button", "Frames there are always live", "One button fewer"),
    ])
    return b


# ---------------------------------------------------------------- 9. linking

def _dashed(x1, y1, x2, y2, color="var(--select)"):
    return (f'<svg style="position:absolute;left:0;top:0;overflow:visible;pointer-events:none" width="10" height="10"><path d="M{x1} {y1} C{x1 + 60} {y1} {x2 - 60} {y2} {x2} {y2}" '
            f'fill="none" stroke="{color}" stroke-width="2" stroke-dasharray="6 5"/><path d="M{x2 - 9} {y2 - 6}L{x2} {y2}L{x2 - 9} {y2 + 6}" fill="none" stroke="{color}" stroke-width="2"/></svg>')


def _tag(x, y, text, bad=False):
    c = "var(--danger-soft)" if bad else "var(--accent-soft)"
    fg = "var(--danger)" if bad else "var(--text)"
    return f'<div style="{_box(x, y)}background:{c};color:{fg};border:1px solid {fg if bad else "var(--select)"};border-radius:8px;padding:3px 8px;font-weight:700;font-size:12px;display:flex;gap:6px;align-items:center;white-space:nowrap;z-index:4">{icon("warn" if bad else "link", 13)}{esc(text)}</div>'


# the sign-in frame you are inside is at (60, 130) drawn at 0.9, its button at this box
_BTN = (96, 346, 252, 41)


def b_link():
    b = Board("CanvasRedoMomentLinks", "Moments · linking an element to a frame",
              "Inside a frame: select something, choose where a click goes in the right panel, see the link, take it away.", order=49)
    bar_ = kit.context_bar(46, 78)
    sel = kit.sel_box(*_BTN) + bar_
    here = kit.frame(60, 130, 324, 396, kit.signin(), "Sign in", "390 × 844", 0.9)
    there = dimmed(scr(450, 130, "Trang chủ", kit.signin(title="Trang chủ", parts=("heading", "image"))))

    def side(section_html):
        return kit.right_panel(f'<div style="font-weight:800">Sign in button</div>{kit.field("Đăng nhập", "", "Words")}{section_html}')

    def view(l, plane, section_html, **kw):
        return inside(l, plane, right=side(section_html), selected="Sign in button", **kw)

    def picker(l):
        opts = [("Do nothing", None, "", "on"), None, ("Trang chủ", "frame", "", "hover"), ("Wrong password", "frame", ""), ("Sign in (this frame)", "frame", "", "off"),
                None, ("Reset password › New password", "frame", ""), ("Reset password › Check your email", "frame", "")]
        return view(l, here + there + sel + kit.menu(opts, 462, 190, 290), kit.link_section(state="focus"))

    b.add("Choosing the frame", picker, states=[
        ("Go to frame", "Do nothing", "No link set", "A click in Present does nothing"),
        ("Go to frame", "List open", "Click it, or Enter", "Frames of all pages; the frame you are in cannot be picked"),
        ("A frame in the list", "Pointed at or keyboard focus", "Pointer or arrows", "Click or Enter links it; one undo step"),
    ])

    def shown(l):
        return view(l, here + there + _dashed(348, 366, 450, 250) + sel + _tag(120, 540, "Goes to Trang chủ"), kit.link_section("Trang chủ"))

    b.add("The link shown on the plane (same page)", shown, states=[
        ("Dashed arrow", "Shown", "The element is selected", "Points to the target frame; it is not one of the canvas arrows and cannot be moved"),
        ("Link mark", "“Goes to Trang chủ”, under the frame", "Same", "Click it to bring the target into view"),
        ("Small toolbar", "Above the frame", "An element is selected", "Never over the frame’s content"),
        ("Other frames", "Dimmed", "You are inside one frame", "“All frames” goes back to them"),
    ])

    def other_page(l):
        return view(l, here + sel + _tag(120, 540, "Goes to Reset password › New password"), kit.link_section("Reset password › New password"))

    b.add("A target on another page", other_page, states=[
        ("Link mark", "Names the page and frame", "The target is on another page", "Click it to switch page and select the target; no arrow is drawn"),
    ])

    def broken(l):
        return view(l, here + sel + _tag(120, 540, "Link broken: “Trang chủ” was deleted", True), kit.link_section(broken=True))

    b.add("A broken link in the editor", broken, states=[
        ("Link mark", "Red, with the reason", "The target was deleted", "Stays until fixed; old canvas arrows are not affected"),
        ("Bring it back", "Resting", "The target is in Recently deleted", "Restores it and the link works again"),
        ("Remove link", "Resting", "Click", "Sets “Do nothing”"),
        ("Delete a linked-to frame", "Message adds a sentence", "After the delete", "“Deleted “Trang chủ”. 1 link to it now goes nowhere.” with Undo"),
    ])

    def removed(l):
        return view(l, here + there + sel + toast("Removed the link from “Đăng nhập”.", ("Undo",), bottom=92, x=150, w=440), kit.link_section())

    b.add("Removing the link", removed, states=[
        ("“Do nothing”", "Chosen", "Pick it in Go to frame", "Arrow and mark go; Undo or Ctrl + Z puts the link back"),
        ("Deleting the element", "Link goes with it", "Delete", "Undo brings back both"),
        ("Duplicating the element or frame", "Copy keeps the link", "Duplicate", "Points to the same target"),
    ])

    gallery(b, "Only one frame, and the quiet mark", [
        ("Nothing to link to yet", f'<div class="vstack">{kit.menu([("Do nothing", None, "", "on")], width=300)}<div class="hint">Add another frame to link to it.</div></div>'),
        ("Linked element, nothing selected", f'<div style="position:relative;background:#ffffff;border-radius:8px;padding:16px;height:80px"><div style="background:#e2793d;color:#1c1005;border-radius:8px;height:46px;display:flex;align-items:center;justify-content:center;font-weight:700">Đăng nhập</div><span style="position:absolute;right:8px;top:6px;width:24px;height:24px;border-radius:50%;background:var(--accent);color:var(--on-accent);display:flex;align-items:center;justify-content:center">{icon("link", 14)}</span></div>'),
    ], [("Go to frame", "Only “Do nothing”", "The canvas has one frame", "The sentence says what to add"),
        ("Link mark", "Small, on the element", "Not selected", "Hover shows “Goes to …”; left out of downloaded pictures")])
    return b


def boards():
    safety, conflicts = b_safety()
    return [*paged(b_states(), 4), b_access(), *paged(b_busy(), 4), safety, *paged(conflicts, 4), b_versions(), *paged(b_menus(), 5), b_dialogs(),
            *paged(b_present(), 3, 6), *paged(b_present_tools(), 3), *paged(b_link(), 4)]
