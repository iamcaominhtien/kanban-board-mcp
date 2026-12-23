"""Editing on the canvas: selecting, text, moving and resizing, inserting, right-click menus and the things on the plane."""

import kit
from kit import Board, btn, cursor, esc, frame, hover_box, icon, sel_box, tool_bar

NAME = "Sign in"
BAR = ("Colour", "Edit text", "Duplicate", "Delete")
NO_WORDS = ("Colour", "Duplicate", "Delete")  # the toolbar of a picture, a container or several things
FRAME_BAR = ("Open", "Comment", "Duplicate", "Delete")


# ---------------------------------------------------------------- helpers

def crop(caption, content, w=406, h=440):
    """A part of the plane with a caption under it."""
    return (f'<div style="display:flex;flex-direction:column;gap:6px;width:{w}px;flex:none">'
            f'<div class="plane" style="flex:none;width:{w}px;height:{h}px;border-radius:8px">{content}</div>'
            f'<div class="hint" style="font-weight:700">{esc(caption)}</div></div>')


def crops(look, *cells):
    return kit.piece(look, f'<div style="display:flex;flex-wrap:wrap;gap:16px">{"".join(cells)}</div>', w=1280, pad=12)


def screen(x, y, s, content=None, name=NAME, size="360 × 440"):
    """The sample sign-in frame at scale s."""
    return frame(x, y, round(360 * s), round(440 * s), kit.signin() if content is None else content, name, size, s)


def at(x, y, s, key, moved=None):
    """Box of a sign-in element on the plane, for a frame at (x, y) and scale s."""
    ex, ey, w, h = kit.SIGNIN[key]
    if moved:
        ex, ey = moved
    return (round(x + ex * s), round(y + ey * s), round(w * s), round(h * s))


def sel(x, y, s, key, handles=True, moved=None):
    return sel_box(*at(x, y, s, key, moved), handles=handles)


def hov(x, y, s, key):
    return hover_box(*at(x, y, s, key))


def div(x, y, w, h, style="", inner=""):
    return f'<div style="position:absolute;left:{x}px;top:{y}px;width:{w}px;height:{h}px;{style}">{inner}</div>'


def badge(x, y, text):
    return f'<div class="badge" style="left:{x}px;top:{y}px">{esc(text)}</div>'


def tip(x, y, text):
    return f'<div class="tip" style="left:{x}px;top:{y}px">{esc(text)}</div>'


def note_line(x, y, text, w=None):
    """One plain line shown by the editor on the plane."""
    width = f"width:{w}px;white-space:normal;" if w else ""
    return f'<div class="float" style="left:{x}px;top:{y}px;padding:8px 12px;font-size:var(--text-s);font-weight:600;{width}">{esc(text)}</div>'


def small_bar(x, y, labels=BAR, states=None):
    return kit.context_bar(x, y, states, labels)


def inside_chip(x=12, y=12):
    """The way out of a frame."""
    return f'<div class="float" style="left:{x}px;top:{y}px">{btn("All frames", "chevron-left", "ghost")}</div>'


def dimmed(x, y, s, name="Wrong password"):
    """Another frame, still visible while one is open."""
    return f'<div style="opacity:.4">{screen(x, y, s, kit.signin(title="Sai mật khẩu"), name)}</div>'


def button_panel(free=False, at_free="", px="40", py="240"):
    """The right panel of the selected button, short."""
    import screens_panels as panels  # here, not above: it imports NOTE_COLOURS from this module
    place = panels.group("Position", panels.two(panels.num("X", px, "" if free else "off"), panels.num("Y", py, "" if free else "off"))
                         + panels.seg(["In line", "Move freely"], 1 if free else 0, None, {1: at_free} if at_free else None))
    return kit.right_panel(panels.head("Đăng nhập", "Button", "button") + kit.field("Đăng nhập", "", "Words") + place
                           + panels.size() + panels.fill() + panels.radius("8") + kit.link_section("None"))


def composer(value="", tab="write", send="Send", cancel=True, chips=(), placeholder="Write a comment…", focus=True, preview="", width=None):
    """The comment box, as today's: Write and Preview, a small Markdown toolbar, Attach, several lines, Ctrl/⌘ + Enter sends.

    chips: (file name, state) of uploads. preview: the formatted words shown on the Preview tab.
    """
    def tab_(n):
        on = "background:var(--accent-soft);font-weight:800;" if n.lower() == tab else "color:var(--text-muted);font-weight:600;"
        return f'<span style="padding:2px 6px;border-radius:6px;{on}">{n}</span>'

    def tool(inner, title):
        return f'<span title="{title}" style="width:20px;height:22px;display:inline-flex;align-items:center;justify-content:center">{inner}</span>'

    tools = ""
    if tab == "write":
        tools = ('<span style="width:1px;height:14px;background:var(--border)"></span>' + tool("<b>B</b>", "Bold") + tool("<i>I</i>", "Italic")
                 + tool("‹›", "Code words") + tool(icon("list", 13), "Bullet list") + '<span style="flex:1"></span>'
                 + f'<span style="display:inline-flex;gap:3px;align-items:center;font-weight:700">{icon("upload", 13)}Attach</span>')
    if tab == "preview":
        body = preview or f'<span style="color:var(--text-muted)">Nothing to preview yet.</span>'
    elif value:
        body = esc(value).replace("\n", "<br>") + ('<span class="caret" style="display:inline-block;margin:0 0 -4px 1px"></span>' if focus else "")
    else:
        body = f'<span style="color:var(--text-muted)">{esc(placeholder)}</span>'
    border = "var(--accent)" if focus else "var(--border)"
    files = "".join(f'<span style="font-size:11px;padding:2px 6px;border-radius:6px;background:var(--{"danger-soft" if st == "Failed" else "accent-soft"})">{esc(n)} · {st}</span>' for n, st in chips)
    files = f'<div style="display:flex;flex-wrap:wrap;gap:4px;padding:0 8px 6px">{files}</div>' if chips else ""
    busy = any(st == "Uploading…" for _, st in chips)
    size = f"width:{width}px;" if width else ""
    return (f'<div style="{size}flex:none;border:1px solid {border};border-radius:var(--radius-s);background:var(--panel);text-align:left">'
            f'<div style="display:flex;align-items:center;gap:2px;padding:3px 6px;border-bottom:1px solid var(--border);font-size:11px">{tab_("Write")}{tab_("Preview")}{tools}</div>'
            f'<div style="min-height:52px;padding:8px;font-size:13px;line-height:1.5">{body}</div>{files}'
            f'<div style="display:flex;align-items:center;gap:6px;padding:0 6px 6px"><span style="flex:1;font-size:11px;color:var(--text-muted);white-space:nowrap">Ctrl/⌘ + Enter</span>'
            + (btn("Cancel", style="height:28px;padding:0 8px;font-size:12px") if cancel else "")
            + btn(send, variant="primary", state="off" if busy or not (value or preview) else "", style="height:28px;padding:0 10px;font-size:12px")
            + "</div></div>")


def left_panel(pages=(("Sign in", "on"), ("Reset password", "")), frames=(("Sign in", "on"), ("Wrong password", ""), ("Phone", "")), **kw):
    """The pinned left panel, its frame rows as on the Frames board: number, thumbnail, name, kind and size."""
    import screens_panels as panels  # here, not above: it imports from this module
    out = kit.left_panel(pages=pages, frames=frames, **kw)
    for n, (name, state) in enumerate(frames, 1):
        plain = kit.row(name, "frame", 0, state)
        assert plain in out, name
        out = out.replace(plain, panels.frow(name, state, n=n, size="360 × 440"), 1)
    return out


def order_badge(x, y, n):
    """The frame's place in the frames list, beside its top left corner."""
    return (f'<span style="position:absolute;left:{x - 26}px;top:{y}px;z-index:4;width:22px;height:22px;border-radius:50%;background:var(--text);'
            f'color:var(--panel);display:grid;place-items:center;font-size:11px;font-weight:800">{n}</span>')


def ai_frame(x, y, w, h, name, who, content, scale):
    """A frame the AI just changed and you have not opened: a violet outline and the AI's name beside the frame's name."""
    chip = (f'<span style="padding:0 7px;border-radius:999px;background:var(--info-soft);color:var(--info-text);font-size:11px;font-weight:800;'
            f'display:inline-flex;gap:3px;align-items:center">{icon("sparkle", 11)}{esc(who)}</span>')
    return (f'<div class="fname" style="left:{x}px;top:{y - 22}px;max-width:{w + 80}px"><span>{esc(name)}</span>{chip}</div>'
            + frame(x, y, w, h, content, scale=scale)
            + div(x - 2, y - 2, w + 4, h + 4, "border:2px solid var(--ai);pointer-events:none"))


def svg(body, size=16):
    return (f'<svg width="{size}" height="{size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" '
            f'stroke-linecap="round" stroke-linejoin="round">{body}</svg>')


def cross(x, y):
    """The cross pointer of the Frame tool, centred on (x, y)."""
    return (f'<svg class="cursor" style="left:{x - 12}px;top:{y - 12}px" width="24" height="24" viewBox="0 0 24 24">'
            '<path d="M12 2v20M2 12h20" stroke="#ffffff" stroke-width="4" fill="none"/><path d="M12 2v20M2 12h20" stroke="#111111" stroke-width="1.5" fill="none"/></svg>')


def layers(selected=(), extra=()):
    base = [("Whole frame", "frame", 0, ""), ("Heading", "text", 1, ""), ("Email", "input", 1, ""), ("Password", "input", 1, ""),
            ("Sign in button", "button", 1, ""), ("Picture", "image", 1, "")]
    return [(n, i, d, "on" if n in selected else st) for n, i, d, st in base + list(extra)]


def window(look, content, *, selected=(), tools_kw=None, zoom=100, overlay="", h=720, right=None, other=True):
    """A full window inside a frame: layers on the left, a plane, the right panel."""
    kw = dict(inside_frame=True)
    kw.update(tools_kw or {})
    body = (left_panel(frames=(("Sign in", "on"), ("Wrong password", ""), ("Phone", "")), layers=layers(selected))
            + kit.plane((dimmed(600, 92, 1.0) if other else "") + content, zoom=zoom, mini=False, **kw)
            + (right or button_panel()))
    return kit.window(look, body, kit.top_bar(look), h=h, overlay=overlay)


# ---------------------------------------------------------------- 20 · selecting

def select_board():
    b = Board("CanvasRedoEditSelect", "Edit on the canvas · selecting",
              "A frame is entered by double click and then behaves like a design tool: point, click, climb to the parent, "
              "select several, and reach everything from a small toolbar beside the selection.", order=20)

    def enter(l):
        x, y, s = 59, 44, 0.8
        a = (frame(113, 110, 180, 220, kit.signin(), NAME, "", 0.5) + hover_box(113, 110, 180, 220)
             + cursor(215, 230) + tip(132, 344, "Double click to open"))
        mid = (frame(81, 66, 245, 300, kit.signin(), NAME, "", 0.68)
               + div(61, 46, 285, 340, "border:2px dashed var(--select);border-radius:8px") + badge(166, 396, "Zooming in…"))
        c = dimmed(357, 80, s, "") + screen(x, 80, s) + inside_chip(8, 6) + hov(x, 80, s, "button") + cursor(230, 286)
        return crops(l, crop("1 · Pointed at a frame on the plane", a), crop("2 · Zooming in, 250ms", mid),
                     crop("3 · Inside: the page is live, the part under the pointer is outlined", c))

    b.add("Entering and leaving a frame", enter, states=[
        ("Frame on the plane", "Pointed at", "Pointer over it", "1px outline; after 500ms the hint “Double click to open”"),
        ("Frame on the plane", "Entering", "Double click, or “Open” (Enter) on the selected frame", "Zooms in 250ms to fit the frame, to at least 40%; the page is already live, and can now be changed"),
        ("Frame", "Already at 40% or more", "Double click", "No zoom jump if the whole frame is visible; otherwise it pans and zooms so it fits"),
        ("Frame", "Inside", "Entered", "Layers show on the left; Frame, Note and Arrow tools hide; other frames stay visible, dimmed"),
        ("Chip “All frames”", "Resting", "While inside", "The chip, Escape with nothing selected, or a click on the empty plane leaves; changes are kept"),
        ("Zoom", "Changed while inside", "Ctrl/⌘ + wheel, or Ctrl/⌘ − and +", "The frame stays open and live at every zoom; zooming out never leaves it"),
        ("Frame", "Cannot be changed by hand (picture, Sketch, Diagram)", "Double click", "A picture zooms in only; a Sketch or Diagram opens its own editor"),
    ])

    def one(l):
        x, y, s = 200, 92, 1.0
        e = at(x, y, s, "button")
        content = (screen(x, y, s) + inside_chip() + hov(x, y, s, "email") + sel_box(*e)
                   + small_bar(196, 16) + badge(e[0], e[1] + e[3] + 8, "Button · 280 × 46") + cursor(e[0] + 210, e[1] + 24))
        return window(l, content, selected=("Sign in button",))

    b.add("Selected, with the small toolbar", one, note="A click selects the smallest thing under the pointer. Its name and size sit under it; the toolbar sits above the frame, never over what is in it.", states=[
        ("Element", "Pointed at", "Pointer over it inside the frame", "1px outline, no handles; in a list row on the left the same element is outlined"),
        ("Element", "Selected", "Click, or click its row in Layers", "2px outline, 8 handles, name and size badge, toolbar; the right panel shows its settings"),
        ("Toolbar “Edit text”", "Unavailable", "The element holds no text (picture, line, container)", "The button is left out for that element"),
        ("Toolbar", "Hidden", "A drag, a resize or text editing is in progress, or Shift is held", "Comes back in 120ms when it ends"),
        ("Element covered by another", "Not reachable by a click", "Something lies over it", "Ctrl + click steps down through everything under the pointer; Layers also reaches it"),
        ("Element", "Locked", "Lock was used on its layer", "A click passes to what holds it; its Layers row shows the lock"),
    ])

    def levels(l):
        x, y, s = 59, 44, 0.8
        a = screen(x, y, s) + sel(x, y, s, "button") + cursor(230, 250)
        wrap = at(x, y, s, "email")
        bx = at(x, y, s, "button")
        parent = (wrap[0] - 8, wrap[1] - 8, wrap[2] + 16, bx[1] + bx[3] - wrap[1] + 16)
        bb = screen(x, y, s) + sel_box(*parent) + badge(parent[0], parent[1] + parent[3] + 8, "Sign in form · 300 × 250")
        c = screen(x, y, s) + sel_box(x, y, 288, 352, handles=False) + badge(x, y + 360, "Whole frame")
        d = screen(x, 80, s) + inside_chip(8, 6) + cursor(365, 226)
        return crops(l, crop("Button selected", a), crop("Escape once: what holds it", bb), crop("Escape again: the whole frame", c),
                     crop("Escape at the page, or a click on an empty spot: nothing selected", d),
                     crop("Escape with nothing selected: back on the plane, frame selected",
                          screen(x, y, s) + sel_box(x, y, 288, 352) + cursor(365, 190)))

    b.add("Climbing to the parent, deselect, leave", levels, states=[
        ("Selection", "Parent", "Escape on a selected element", "What holds it is selected; repeat up to the page"),
        ("Selection", "Cleared", "Escape on the page, or click an empty part of the plane beside the frame", "Toolbar and badge go; inside a frame the right panel shows the frame’s settings"),
        ("Frame", "Left", "Escape inside a frame with nothing selected", "Back on the plane at the same zoom with the frame selected"),
        ("Escape", "Order", "Several things are open at once", "Cancels a drag, then closes a menu, then ends a rubber band or Try it, then leaves text, then returns to Select, then climbs"),
    ])

    def several(l):
        x, y, s = 165, 72, 0.8
        em, pw, bn = (at(x, y, s, k) for k in ("email", "password", "button"))
        band = (em[0] - 30, em[1] - 18, 280, bn[1] - 6 - (em[1] - 18))  # stops above the button
        a = (screen(x, y, s) + sel_box(*em, handles=False) + sel_box(*pw, handles=False)
             + div(*band, "border:1px dashed var(--select);background:color-mix(in srgb, var(--select) 14%, transparent)")
             + cursor(band[0] + band[2] - 4, band[1] + band[3] - 4) + badge(band[0] + band[2] + 8, band[1] + 40, "2 selected"))
        union = (em[0], em[1], em[2], bn[1] + bn[3] - em[1])
        bb = (screen(x, y, s) + "".join(hover_box(*r) for r in (em, pw, bn)) + sel_box(*union)
              + small_bar(172, 4, NO_WORDS) + badge(union[0] + 70, union[1] + union[3] + 8, "3 selected"))
        return crops(l, crop("Rubber band: drag from an empty spot", a, 619), crop("Several selected: one box around all, one toolbar", bb, 619))

    b.add("Several selected and the rubber band", several, states=[
        ("Rubber band", "Drawing", "Press on an empty spot (page or container background) and drag", "Everything it touches is selected and outlined as you go; release keeps it"),
        ("Rubber band", "Cancelled", "Escape while dragging", "The selection from before comes back"),
        ("Selection", "Added or removed", "Shift + click an element or a Layers row", "It joins or leaves the selection"),
        ("Several selected", "Resting", "Two or more", "No “Edit text”; settings that differ read “Mixed”; drag, Delete and Duplicate act on all"),
        ("Ctrl + A", "Inside a frame", "Pressed", "Selects everything beside the current selection (same holder)"),
    ])

    more = Board("CanvasRedoEditReach", "Edit on the canvas · keyboard, the small toolbar, viewers",
                 "Reaching things without a pointer, where the small toolbar goes, and what a person who can only look gets.", order=20)

    def keyboard(l):
        x, y, s = 165, 40, 0.8
        pw = at(x, y, s, "password")
        ring = div(pw[0] - 6, pw[1] - 6, pw[2] + 12, pw[3] + 12, "border:2px solid var(--focus);border-radius:6px")
        a = screen(x, y, s) + sel(x, y, s, "email", handles=False) + ring + badge(pw[0], pw[1] + pw[3] + 12, "Password · press Enter to select")
        bb = screen(x, y, s) + sel(x, y, s, "password") + ring + badge(pw[0], pw[1] + pw[3] + 12, "Password · selected")
        return crops(l, crop("Tab moves the blue focus ring to the next element", a, 619), crop("Enter selects the focused element", bb, 619))

    more.add("Keyboard focus on an element", keyboard, states=[
        ("Element", "Keyboard focus", "Tab / Shift + Tab inside a frame", "Blue 2px ring moves in page order among things beside each other; the view moves to show it"),
        ("Element", "Selected by keyboard", "Enter on the focused element", "Selected; Enter again goes into a container or starts typing in text"),
        ("Focus", "Back to the toolbar", "Ctrl + F6", "Moves between plane, toolbar, left panel and right panel"),
    ])

    def flips(l):
        def view(cap, fx, fy, s, key, bx, by, name=NAME):
            return crop(cap, screen(fx, fy, s, name=name) + sel(fx, fy, s, key) + small_bar(bx, by), 619, 440)

        return crops(
            l,
            view("Room above the frame: the toolbar sits above it", 165, 80, 0.8, "password", 136, 10),
            view("No room above: just below the frame", 165, 24, 0.8, "password", 136, 386),
            view("Neither (the frame is taller than the view): along the top edge", 130, -40, 1.0, "button", 136, 8, None),
            view("Near the left edge: it slides right, 8px inside", -90, 80, 0.8, "password", 8, 10),
            view("Near the right edge: it slides left, 8px inside", 420, 80, 0.8, "password", 619 - 360, 10),
        )

    more.add("Where the small toolbar goes", flips, note="The toolbar never covers what is in a frame while there is room outside it.", states=[
        ("Toolbar", "Above the frame (usual)", "Room above the frame", "8px above the frame’s name, centred on the selection"),
        ("Toolbar", "Below the frame", "No room above the frame", "8px under the frame"),
        ("Toolbar", "Along the top edge", "No room above or below the frame", "Stays at the top of the plane"),
        ("Toolbar", "Slid sideways", "It would pass the left or right edge of the plane", "Stays 8px inside the plane"),
        ("Toolbar", "Hidden", "Shift is held, or a drag, a resize or typing", "Comes back when it ends"),
    ])

    def rare(l):
        x, y, s = 165, 40, 0.8
        pw = at(x, y, s, "password")
        bb = (screen(x, y, s) + hov(x, y, s, "email") + cursor(pw[0] + 170, pw[1] + 16)
              + tip(pw[0] + 40, pw[1] + 48, "Password is locked. Unlock it in Layers.")
              + f'<div class="float" style="left:12px;top:150px;flex-direction:column;align-items:stretch;width:140px">{kit.row("Password", "input", 0, "", trail=icon("lock", 14))}</div>')
        return crops(l, crop("A locked element: the click goes to what holds it", bb, 619, 420))

    more.add("A locked element", rare, states=[
        ("Locked element", "Pointed at", "Pointer over it", "No outline of its own; after 500ms the hint says it is locked and where to unlock it"),
    ])

    def viewer(l):
        x, y, s = 200, 92, 1.0
        card_ = ('<div class="card on"><div class="hstack"><span class="avatar">HM</span><b>Hoa Mai</b><span class="hint">2 h</span></div>'
                 '<div>Nút này nên to hơn một chút.</div></div>' + composer(send="Reply", cancel=False, focus=False, placeholder="Reply…"))
        right = f'<div class="right">{kit.tabs("Comments", ("Comments",))}<div class="pane">{card_}</div></div>'
        content = (screen(x, y, s) + order_badge(x, y, 1) + hover_box(x, y, 360, 440) + kit.pin(x + 318, y + 232, 1) + cursor(x + 180, y + 205) + tip(x + 110, y + 456, "Double click to present"))
        body = (left_panel(deleted=None) + kit.plane(content, mini=False, readonly=True) + right)
        return kit.window(l, body, kit.top_bar(l, readonly=True, saved="View only"))

    more.add("A person who can only look", viewer, states=[
        ("Insert, handles, small toolbar, Undo, Redo", "Not shown", "The person is a viewer", "Nothing can be changed; right click offers Comment and Copy link"),
        ("Right panel", "Comments tab only", "A viewer clicks a pin", "Reading and replying; closed when nothing is selected"),
        ("History", "Read only", "“History” in the top bar", "Versions can be looked at, not restored"),
        ("Comment tool", "Available", "C", "A viewer can comment"),
    ])

    def viewer_present(l):
        head = (f'<div class="bar"><div class="title">Sign in</div><div class="sub">1 of 3</div><div class="grow"></div>{btn("Close", "close")}</div>')
        stage = f'<div class="plane" style="flex:1">{screen(466, 46, 0.95, name=None)}</div>'
        return f'<div class="cv {l} win" style="width:1280px;height:520px">{head}<div class="body">{stage}</div></div>'

    more.add("A viewer double clicks a frame: Present", viewer_present, states=[
        ("Frame", "Double click", "Viewer", "The frame opens in Present; links work"),
        ("Close", "Resting", "Click, or Escape", "Back to the canvas at the same place"),
    ])
    return [b, more]


# ---------------------------------------------------------------- 21 · text and the first-change question

def typing_screen(x, y, s, html_text, extra_css=""):
    """The sign-in frame with the heading replaced by text being edited."""
    ex, ey, w, h = kit.SIGNIN["heading"]
    head = (f'<div style="position:absolute;left:{ex}px;top:{ey}px;width:{w}px;height:{h}px;font-size:25px;font-weight:800;'
            f'text-align:center;white-space:nowrap;{extra_css}">{html_text}</div>')
    return screen(x, y, s, head + kit.signin(parts=("email", "password", "button", "image")))


CARET = '<span style="display:inline-block;width:2px;height:28px;background:#1c2620;vertical-align:-6px"></span>'
MARK = 'background:#cfe0ff'


def text_board():
    b = Board("CanvasRedoEditText", "Edit on the canvas · text, and before the first hand change",
              "Words are typed where they are. A frame that draws itself while running asks one question before its first hand change.", order=21)

    def editing(l):
        x, y, s = 59, 44, 0.8
        r = at(x, y, s, "heading")
        box = div(r[0] - 4, r[1] - 4, r[2] + 8, r[3] + 8, "border:2px solid var(--select);border-radius:4px")
        a = typing_screen(x, y, s, f'<span style="{MARK}">Chào mừng trở lại</span>') + box + badge(r[0], r[1] + r[3] + 8, "All words selected")
        bb = typing_screen(x, y, s, f"Chào mừng bạn{CARET}") + box + cursor(r[0] + 190, r[1] + 4, "text")
        ime = (typing_screen(x, y, s, f'Chào mừng <span style="text-decoration:underline;text-underline-offset:4px">lại</span>{CARET}') + box
               + note_line(r[0] + 130, r[1] + r[3] + 8, "laij → lại"))
        done = screen(x, y, s, kit.signin(title="Chào mừng bạn")) + sel(x, y, s, "heading") + badge(r[0], r[1] + r[3] + 8, "Heading · 280 × 34")
        return (crops(l, crop("Double click on text: typing starts, all selected", a), crop("Typing", bb),
                      crop("Vietnamese typing: the unfinished word is underlined", ime))
                + '<div style="height:12px"></div>'
                + crops(l, crop("Left the text: the element stays selected", done),
                        crop("All words removed, then left: the box stays",
                             typing_screen(x, y, s, '<span style="font-weight:500;color:#8a948d">Empty text</span>') + sel(x, y, s, "heading"))))

    b.add("Typing in place", editing, stack=False, states=[
        ("Text", "Editing starts", "Double click it, or Enter when it is selected, or “Edit text” in the toolbar", "A 2px box appears, handles and toolbar hide, all words are selected"),
        ("Text", "Typing", "Keys", "Shows at once in the frame’s own font; the box grows with the words; Ctrl + Z undoes typing"),
        ("Text", "Composing (Vietnamese and other input methods)", "Telex or VNI is building a letter", "The unfinished word is underlined; Enter, Escape and one-letter shortcuts belong to the input method until it finishes"),
        ("Enter", "Finish", "Enter in a heading, button or label", "Editing ends; Shift + Enter makes a new line; in a paragraph or text area Enter makes a new line"),
        ("Text", "Left", "Escape, or click outside", "The words are kept as one undo step; the element stays selected"),
        ("Text", "Emptied", "All words removed and left", "A faint “Empty text” is shown in the editor only, so it can still be found or deleted"),
        ("Paste into text", "Plain", "Ctrl + V while typing", "Only the words come in, in the text’s own style"),
        ("Letter shortcuts (V, H, T, C)", "Off", "While typing", "Letters are typed, tools do not change"),
    ])

    question = ("If you edit this frame by hand, it stays as it looks now: its movement and buttons stop working for everyone. "
                "You can bring the old one back from the frame's menu, without the changes you make now.")

    def ask(l):
        x, y, s = 200, 92, 1.0
        d = (f'<div class="scrim"><div class="dialog" role="dialog" aria-label="Edit this frame by hand"><p>{esc(question)}</p>'
             f'<div class="actions">{btn("Cancel", state="focus")}{btn("Edit", variant="primary")}</div></div></div>')
        return window(l, screen(x, y, s) + inside_chip() + sel(x, y, s, "button"), selected=("Sign in button",), overlay=d)

    b.add("The question before the first hand change", ask, states=[
        ("Question", "Shown", "First change by hand (words, move, resize, insert, paste) on a frame that draws itself while running", "The change waits; nothing has changed yet"),
        ("Cancel", "Focused when it opens", "Click, Enter on it, or Escape", "Closes; the frame is exactly as before and keeps running; asked again at the next try"),
        ("Edit", "Resting / working", "Click, or Tab to it and Enter", "The frame is kept as it looks now as a new version, then the change you made is applied; one Undo brings the old one back"),
        ("Edit", "Working", "While the frame is being kept", "Button shows a turning circle and cannot be pressed twice"),
        ("Edit", "Could not be done", "Saving fails", "A message “The frame could not be changed. Nothing was lost. Try again.”; frame as before"),
        ("Frame menu “Earlier versions of this frame”", "Available", "After Edit", "Lists “Before you edited by hand”; restoring it brings movement and buttons back"),
        ("Question", "Not shown again", "The frame was already edited, or draws nothing while running", "The change applies at once"),
    ])

    def working(l):
        x, y, s = 165, 30, 0.8
        a = (screen(x, y, s) + div(x, y, 288, 352, "background:rgba(255,255,255,.55)")
             + f'<div class="float" style="left:232px;top:180px;padding:10px 16px;gap:10px;font-weight:700"><span class="spinner"></span>Getting this frame ready…</div>')
        bb = screen(x, y, s) + kit.toast("This frame now stays as you see it.", "Undo", bottom=16)
        return crops(l, crop("After “Edit”", a, 619), crop("Ready: your change is in", bb, 619))

    b.add("After “Edit”", working, states=[
        ("Message “Getting this frame ready…”", "Shown", "Edit was pressed", "Goes when the frame can be changed; the zoom and the selection stay where they were"),
        ("Message with Undo", "Shown for 6000ms", "The frame is ready", "Stays while pointed at; Undo brings back the running frame and removes your change"),
    ])

    def trouble(l):
        busy = (f'<div class="dialog" style="width:360px"><p>{esc(question)}</p><div class="actions">{btn("Cancel", state="off")}'
                f'<button type="button" class="btn primary" style="gap:8px"><span class="spinner"></span>Edit</button></div></div>')
        a = f'<div style="position:absolute;left:129px;top:60px">{busy}</div>'
        x, y, s = 165, 30, 0.8
        msg = "The frame could not be changed. Nothing was lost. Try again."
        bb = screen(x, y, s) + f'<div class="toast" style="bottom:12px">{esc(msg)}{btn("OK")}</div>'
        return crops(l, crop("“Edit” pressed: working, cannot be pressed twice", a, 619, 420), crop("It could not be done", bb, 619, 420))

    b.add("While “Edit” works, and if it fails", trouble, states=[
        ("Cancel", "Unavailable", "The frame is being kept", "Cannot be pressed until it ends"),
    ])

    def too_big(l):
        x, y, s = 200, 92, 1.0
        msg = "This frame is too big to change by hand, so ask AI to change it instead."
        content = (screen(x, y, s) + inside_chip() + sel(x, y, s, "button", handles=False)
                   + f'<div class="toast" style="bottom:92px">{esc(msg)}{btn("OK")}</div>')
        return window(l, content, selected=("Sign in button",))

    b.add("A frame too big to change", too_big, states=[
        ("Message", "Shown", "The first change on a frame whose kept page would be over 5 MB", "Nothing changes; no question is asked first"),
        ("OK", "Resting", "Click, or Escape", "Message closes; you can still look, select, comment and present"),
    ])
    return b


# ---------------------------------------------------------------- 22 · moving and resizing

def card(y, title, fill="#ffffff", opacity=1.0, x=40, shadow=""):
    return (f'<div style="position:absolute;left:{x}px;top:{y}px;width:280px;height:74px;border:1px solid #c9d1cb;border-radius:10px;background:{fill};'
            f'padding:12px 14px;opacity:{opacity};{shadow}"><b style="font-size:16px">{esc(title)}</b>'
            '<div style="font-size:13px;color:#56655b;margin-top:4px">2 ngày · 3 việc</div></div>')


def move_board():
    b = Board("CanvasRedoEditMove", "Edit on the canvas · moving and resizing",
              "Dragging reorders things that sit in a row or column. “Move freely” takes one out. Handles resize; arrow keys nudge.", order=22)
    x, y, s = 59, 40, 0.8
    cards = lambda order, tops=(40, 130, 220): "".join(card(t, n) for t, n in zip(tops, order))

    def drag(l):
        a = screen(x, y, s, cards(("Thiết kế", "Kiểm thử", "Phát hành"))) + sel_box(x + 32, y + 104, 224, 59) + cursor(x + 160, y + 130, "grab")
        ghost = card(40, "Thiết kế") + card(130, "Kiểm thử", opacity=.3) + card(220, "Phát hành")
        lifted = (div(x + 96, y + 62, 224, 59, "background:#ffffff;color:#1c2620;border-radius:8px;box-shadow:var(--shadow);padding:9px 12px;font-weight:800;font-size:13px", "Kiểm thử"))
        bb = (screen(x, y, s, ghost) + f'<div class="dropmark" style="left:{x + 32}px;top:{y + 26}px;width:224px"></div>'
              + lifted + cursor(x + 250, y + 84, "grab"))
        c = screen(x, y, s, cards(("Kiểm thử", "Thiết kế", "Phát hành"))) + sel_box(x + 32, y + 32, 224, 59)
        return crops(l, crop("1 · Press and drag the second card", a), crop("2 · Drop mark: where it will go", bb), crop("3 · Dropped: the two changed places", c))

    b.add("Dragging to reorder", drag, states=[
        ("Element in a row or column", "Pressed", "Press and move 4px or more", "It lifts; its old place stays faint; toolbar hides"),
        ("Drop mark", "Line between two things", "Pointer between them", "Moves in 100ms; horizontal in a column, vertical in a row"),
        ("Drop mark", "Box around a container", "Pointer over an empty container or its middle", "Dropping puts it inside"),
        ("Drop mark", "None", "Pointer over a place that cannot hold it (itself, a text, outside the frame)", "Releasing puts it back where it was"),
        ("Drag", "Cancelled", "Escape while dragging", "Back to the old place, no undo step"),
        ("Frame", "Taller than the view", "Drag near the top or bottom edge of the plane (40px)", "The view moves slowly; a drag never moves it anywhere else"),
        ("Grid or side-by-side boxes", "Reorder", "Drag across cells", "The mark sits at the cell where it will go; the others move along only after release"),
    ])

    def drop_kinds(l):
        x, y, s = 59, 40, 0.8
        box = div(40, 270, 280, 120, "border:1.5px dashed #8b938d;border-radius:10px;font-size:13px;color:#66736b;padding:10px", "Empty container")
        lifted = lambda lx, ly, t: div(lx, ly, 150, 46, "background:#ffffff;color:#1c2620;border-radius:8px;box-shadow:var(--shadow);padding:12px;font-weight:800;font-size:13px", t)
        inside = (screen(x, y, s, cards(("Thiết kế", "Kiểm thử"), (40, 130)) + box) + div(x + 32, y + 216, 224, 96, "border:3px solid var(--guide);border-radius:8px")
                  + lifted(x + 110, y + 250, "Kiểm thử") + cursor(x + 220, y + 272, "grab"))
        nowhere = screen(x, y, s, cards(("Thiết kế", "Kiểm thử", "Phát hành"))) + lifted(250, 368, "Kiểm thử") + cursor(360, 388, "grab") + tip(96, 408, "Cannot drop here")

        def cell(cx, cy, t, o=1):
            return div(cx, cy, 134, 90, f"border:1px solid #c9d1cb;border-radius:10px;padding:12px;font-weight:700;font-size:15px;opacity:{o}", t)

        grid = (screen(x, y, s, cell(40, 60, "Một") + cell(186, 60, "Hai") + cell(40, 164, "Ba", .3) + cell(186, 164, "Bốn"))
                + f'<div class="dropmark" style="left:{x + 142}px;top:{y + 48}px;width:3px;height:72px"></div>'
                + lifted(x + 160, y + 70, "Ba") + cursor(x + 270, y + 90, "grab"))
        return crops(l, crop("Over an empty container: a box, it goes inside", inside), crop("Where it cannot go: no mark", nowhere),
                     crop("Boxes in a grid: the mark stands between two cells", grid))

    b.add("Dropping inside, nowhere, and in a grid", drop_kinds)

    def freely(l):
        def view(cap, content, panel):
            return (f'<div style="display:flex;flex-direction:column;gap:6px"><div style="display:flex;height:470px;border:1px solid var(--border)">'
                    f'<div class="plane" style="flex:none;width:964px">{content}</div>{panel}</div><div class="hint" style="font-weight:700">{esc(cap)}</div></div>')

        fx, fy = 330, 80
        e = at(fx, fy, 0.8, "button")
        a = (screen(fx, fy, 0.8) + sel(fx, fy, 0.8, "button") + small_bar(300, 10)
             + note_line(fx + 300, e[1], "It stays exactly where you drop it, and the things around it close up.", 220) + cursor(940, e[1] - 20))
        content = kit.signin(moved={"button": (64, 4)})
        r = at(fx, fy, 0.8, "button", (64, 4))
        bb = (screen(fx, fy, 0.8, content) + sel_box(*r) + badge(r[0], r[1] + r[3] + 8, "Moved freely · 280 × 46") + small_bar(300, 10)
              + cursor(r[0] + 180, r[1] + 16, "grab"))
        return kit.piece(l, '<div style="display:flex;flex-direction:column;gap:16px">'
                         + view("“Move freely” in the right panel says what it does before you press it", a, button_panel(False, "hover"))
                         + view("Detached: it goes where you drag it; “In line” puts it back", bb, button_panel(True, px="64", py="4"))
                         + "</div>", w=1280, pad=12)

    b.add("Move freely, and a detached element", freely, states=[
        ("Move freely", "Pointed at / focused", "Pointer or keyboard", "Shows the one line: “It stays exactly where you drop it, and the things around it close up.”"),
        ("Move freely", "Applied", "Click, or Shift + M", "The element stays where it is on screen, then drags anywhere in the frame; one undo step"),
        ("Detached element", "Dragged", "Drag", "Follows the pointer; guides snap it; no drop mark"),
        ("Detached element", "Narrower screen", "The frame is made narrower", "Stays near the left, right or centre, whichever it was nearest to"),
        ("In line", "Resting", "A detached element is selected", "Returns to the row or column at the nearest place"),
        ("Element", "Dragged out past the frame edge", "Release outside the frame", "Kept just inside the edge so it cannot be lost"),
    ])

    def guides(l):
        def v(cx, top, h):
            return f'<div class="guide-v" style="left:{cx}px;top:{top}px;height:{h}px"></div>'

        def hz(left, top, w):
            return f'<div class="guide-h" style="left:{left}px;top:{top}px;width:{w}px"></div>'

        r = at(x, y, s, "image", (110, 312))
        a = screen(x, y, s) + v(x + 144, y, 352) + sel_box(*r) + badge(x + 152, y + 326, "Centre of the page") + cursor(r[0] + 60, r[1] + 30, "grab")
        r2 = at(x, y, s, "image", (40, 312))
        bb = (screen(x, y, s, kit.signin(moved={"image": (40, 312)})) + v(r2[0], y + 80, 260) + sel_box(*r2)
              + badge(r2[0] + 4, r2[1] + r2[3] + 8, "Lines up with Email"))
        r3 = at(x, y, s, "image", (110, 302))
        bt = at(x, y, s, "button")
        c = (screen(x, y, s, kit.signin(moved={"image": (110, 302)})) + hz(x, bt[1] + bt[3], 288) + hz(x, r3[1], 288)
             + sel_box(*r3) + badge(r3[0] + r3[2] + 8, bt[1] + bt[3] - 2, "16"))
        return crops(l, crop("Centre of what holds it", a), crop("Edge of another element", bb), crop("Gap, with the distance", c))

    b.add("Snapping guides", guides, states=[
        ("Guide", "Shown", "A dragged or resized edge or centre comes within 6px on screen of another edge, centre or equal gap", "Snaps and draws the line until you move away or release"),
        ("Snapping", "Off for a moment", "Hold Ctrl while dragging", "Moves 1px at a time, no lines"),
        ("Shift while dragging", "One direction", "Held", "Moves only across or only down"),
    ])

    def handles(l):
        cells = []
        spots = [("Top left", "nw", 0, 0), ("Top", "n", .5, 0), ("Top right", "ne", 1, 0), ("Left", "w", 0, .5),
                 ("Right", "e", 1, .5), ("Bottom left", "sw", 0, 1), ("Bottom", "s", .5, 1), ("Bottom right", "se", 1, 1)]
        for name, key, fx, fy in spots:
            bx, by, bw, bh = 60, 46, 170, 46
            nw, nh = bw + (30 if key in ("nw", "ne", "w", "e", "sw", "se") else 0), bh + (20 if key in ("nw", "ne", "n", "s", "sw", "se") else 0)
            if "w" in key:
                bx -= nw - bw
            if "n" in key:
                by -= nh - bh
            body = div(bx, by, nw, nh, "background:#e2793d;color:#1c1005;border-radius:8px;display:flex;align-items:center;justify-content:center;font-weight:700", "Đăng nhập")
            content = (div(16, 8, 270, 144, "background:#ffffff") + body + sel_box(bx, by, nw, nh)
                       + cursor(bx + round(nw * fx) - 12, by + round(nh * fy) - 12, "resize") + badge(96, 126, f"{nw + 110} × {nh}"))
            cells.append(crop(f"{name} handle", content, 301, 160))
        return crops(l, *cells)

    b.add("Resizing by each handle", handles, note="The badge shows width × height while you drag.", states=[
        ("Corner handle", "Dragging", "Press and drag", "Width and height change; Shift keeps the shape"),
        ("Side handle", "Dragging", "Press and drag", "Only width (left, right) or only height (top, bottom) changes"),
        ("Any handle", "From the centre", "Alt while dragging", "Both sides move together"),
        ("Left or top handle on a thing in a row or column", "Dragging", "Drag", "Its size changes; the row or column decides where it starts"),
        ("Size badge", "Shown", "While resizing", "Follows the element; “Fills the width” when it reaches the holder’s width"),
        ("Double click a side handle", "Back to automatic", "Double click", "The size is decided by what is inside again"),
        ("Resize", "Smallest size / cancelled", "Dragged under 8px, or Escape", "Stops at 8px; Escape brings the old size back"),
    ])

    def filled(l):
        def view(cap, w, label):
            body = div(20, 56, w, 46, "background:#e2793d;color:#1c1005;border-radius:8px;display:flex;align-items:center;justify-content:center;font-weight:700", "Đăng nhập")
            return crop(cap, div(16, 16, 288, 128, "background:#ffffff") + div(16, 16, 0, 0) + f'<div style="position:absolute;left:16px;top:0">{body}</div>'
                        + sel_box(36, 56, w, 46) + badge(120, 116, label), 619, 160)

        return crops(l, view("Reaching the holder’s width", 248, "Fills the width × 46"), view("Side handle double clicked: size from what is inside", 116, "116 × 46"))

    b.add("Filling the width, and back to automatic", filled)

    def nudge(l):
        r = at(165, 40, 0.8, "image", (206, 8))
        moved = kit.signin(moved={"image": (206, 8)})
        a = (screen(165, 40, 0.8, moved) + sel_box(*r) + badge(462, r[1] + 26, "→ 10 · 206 from left"))
        bb = (screen(165, 40, 0.8, cards(("Kiểm thử", "Thiết kế", "Phát hành"))) + sel_box(197, 72, 224, 59)
              + badge(462, 92, "↑ now 1 of 3"))
        return crops(l, crop("Detached element: arrows move it by 1, with Shift by 10", a, 619, 400),
                     crop("In a column: up and down move it one place", bb, 619, 400))

    b.add("Nudging with the arrow keys", nudge, states=[
        ("Arrow key", "Detached element", "Press", "Moves 1px; Shift + arrow 10px; presses within 1 second are one undo step"),
        ("Arrow key", "Element in a row or column", "Up/Down in a column, Left/Right in a row", "Moves one place; the other two arrows do nothing"),
        ("Arrow key", "Frame or note on the plane", "Press with it selected", "Moves 10; Shift + arrow 50 (as today)"),
    ])
    return b


# ---------------------------------------------------------------- 23 · insert panel

ELEMENTS = [
    ("Layout", [("Container", "container"), ("Rectangle", "box"), ("Ellipse", "circle"), ("Line", "line")]),
    ("Content", [("Text", "text"), ("Link", "link"), ("Image", "image"), ("Icon", "star"), ("List", "list"), ("Table", "table")]),
    ("Form", [("Button", "button"), ("Input", "input"), ("Text area", "textarea"), ("Checkbox", "checkbox"), ("Dropdown", "listbox")]),
]


def tile(name, ic, state=""):
    looks = {"": "border:1px solid var(--border)", "hover": "border:1px solid var(--border-strong);background:var(--panel-2)",
             "focus": "border:1px solid var(--border);outline:2px solid var(--focus);outline-offset:1px",
             "press": "border:1px solid var(--border-strong);background:var(--panel-3)"}
    return (f'<div style="width:96px;height:46px;border-radius:8px;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:2px;'
            f'font-size:12px;font-weight:600;{looks[state]}">{icon(ic, 18)}{esc(name)}</div>')


SAVED = ("Sign in button", "Thẻ công việc")


def insert_panel(x, y, query="", states=None, only=None, empty=False, where="Goes into: Whole frame, at the end", saved=SAVED):
    states = states or {}
    out = [kit.field(query or "Search", "typing" if query else "", lead="search", style="height:32px;flex:none")]
    for group, items in ELEMENTS:
        shown = [i for i in items if only is None or i[0] in only]
        if shown and not empty:
            out.append(f'<div class="sec" style="padding:6px 0 0">{esc(group)}</div>')
            out.append('<div style="display:flex;flex-wrap:wrap;gap:6px">' + "".join(tile(n, i, states.get(n, "")) for n, i in shown) + "</div>")
    if not empty and only is None:
        out.append('<div class="sec" style="padding:6px 0 0">Components</div>')
        if saved:
            out.append('<div style="display:flex;flex-wrap:wrap;gap:6px">' + "".join(tile(n, "component", states.get(n, "")) for n in saved) + "</div>")
        else:
            out.append('<div class="hint">No components yet. Select something, right click and choose “Save as component”.</div>')
    if empty:
        out.append(f'<div class="hint">Nothing is called “{esc(query)}”. Try “text”, “button” or “image”.</div>')
    out.append(f'<div class="hint" style="border-top:1px solid var(--border);padding-top:6px">{esc(where)}</div>')
    return (f'<div class="menu" style="left:{x}px;top:{y}px;width:322px;padding:10px;display:flex;flex-direction:column;gap:6px">{"".join(out)}</div>')


def insert_board():
    b = Board("CanvasRedoEditInsert", "Edit on the canvas · the Insert panel",
              "“Insert” in the tool bar opens every element in three groups and your own components. The panel says where the element will land, and the frame shows it.", order=23)

    def opened(l):
        x, y, s = 392, 92, 1.0
        r = at(x, y, s, "button")
        content = (screen(x, y, s) + sel(x, y, s, "button", handles=False)
                   + f'<div class="dropmark" style="left:{r[0]}px;top:{r[1] + r[3] + 10}px;width:{r[2]}px"></div>'
                   + insert_panel(12, 8, states={"Input": "hover"}, where="Goes after: Sign in button")
                   + tip(342, r[1] + r[3] + 18, "Input goes here") + cursor(168, 352))
        return window(l, content, selected=("Sign in button",), tools_kw={"states": {"Insert": "press"}}, other=False)

    b.add("Panel open, with the landing mark", opened, states=[
        ("Insert button", "Open", "Click it, or press / (slash)", "Panel rises above the tool bar in 180ms; the search field has the focus"),
        ("Element entry", "Pointed at", "Pointer over it", "The drop mark in the frame shows where it will land"),
        ("Element entry", "Chosen", "Click, or Enter", "Inserted at the mark, selected, panel closes; one undo step"),
        ("Element entry", "Dragged into the frame", "Drag it from the panel", "The mark follows the pointer; release inserts there; Escape cancels"),
        ("Panel", "Closed", "Escape, a click outside, or Insert again", "Nothing is inserted"),
        ("Components", "Listed", "Components were saved on this canvas", "Choosing one inserts a copy that follows the component"),
        ("Components", "None yet", "Nothing was saved", "One line says how to save one"),
    ])

    def parts(l):
        def pane(inner, caption):
            return crop(caption, inner, 406, 600)

        return crops(
            l,
            pane(insert_panel(42, 16, "in", {"Input": "focus"}, only=("Input", "Line", "Link")), "Searching “in”; the first result has the focus"),
            pane(insert_panel(42, 16, states={"Text": "hover", "Image": "focus"}) + cursor(78, 250), "Pointed at (Text) and keyboard focus (Image)"),
            pane(insert_panel(42, 16, "chart", empty=True), "Nothing found"),
        )

    b.add("Searching, pointed at and focused", parts, states=[
        ("Search field", "Typing", "Type", "Entries filter by name at once; the first match is ready for Enter"),
        ("Search field", "No match", "A word that names no element", "A plain line with words to try; Enter does nothing"),
        ("Search field", "Has words", "Escape", "First press empties it, second closes the panel"),
        ("Element entry", "Keyboard focus", "Arrow keys or Tab from the field", "Ring moves in the grid; the drop mark follows; Enter inserts"),
    ])

    def press_drag(l):
        x, y, s = 300, 36, 0.8
        bt = at(x, y, s, "button")
        a = insert_panel(150, 16, states={"Button": "press"})
        bb = (screen(x, y, s) + f'<div class="dropmark" style="left:{bt[0]}px;top:{bt[1] - 8}px;width:{bt[2]}px"></div>'
              + f'<div style="position:absolute;left:150px;top:190px;background:var(--panel);border-radius:8px;box-shadow:var(--shadow)">{tile("Checkbox", "checkbox")}</div>'
              + cursor(212, 214, "grab") + tip(x, 404, "Goes before: Sign in button"))
        return crops(l, crop("Entry pressed", a, 619, 600), crop("Entry dragged out of the panel: the mark follows the pointer", bb, 619, 600))

    b.add("Pressing an entry, and dragging it in", press_drag)

    def components(l):
        return crops(l, crop("Components: one pointed at", insert_panel(150, 16, states={"Thẻ công việc": "hover"}) + cursor(300, 500), 619, 600),
                     crop("No components yet", insert_panel(150, 16, saved=()), 619, 600))

    b.add("The Components group", components)

    def landing(l):
        x, y, s = 59, 36, 0.8
        def mark(mx, my, w):
            return f'<div class="dropmark" style="left:{mx}px;top:{my}px;width:{w}px"></div>'

        bt = at(x, y, s, "button")
        a = screen(x, y, s) + sel(x, y, s, "button", handles=False) + mark(bt[0], bt[1] + bt[3] + 4, bt[2]) + tip(x, 398, "Goes after: Sign in button")
        box = (x + 24, y + 80, 240, 156)
        bb = (screen(x, y, s) + sel_box(*box, handles=False) + div(*box, "border:2px solid var(--guide);border-radius:6px")
              + mark(x + 32, y + 228, 224) + tip(x, 398, "Goes inside: Sign in form, at the end"))
        c = screen(x, y, s) + mark(x + 32, y + 340, 224) + tip(x, 398, "Goes into: Whole frame, at the end") + cursor(365, 200)
        return crops(l, crop("Something selected: just after it", a), crop("A container selected: inside it", bb),
                     crop("Nothing selected: at the end of the page", c))

    b.add("Where it will land", landing, states=[
        ("Drop mark", "After the selection", "A thing that holds nothing is selected", "New element is its next neighbour"),
        ("Drop mark", "Inside", "A container is selected", "New element is the last thing inside"),
        ("Drop mark", "End of the page", "Nothing is selected", "The view moves to show the new element"),
        ("Insert on the plane", "No frame entered", "Insert pressed with one frame selected", "That frame is entered first; with none selected the panel says “Open a frame first” and offers “New frame”"),
    ])

    def no_frame(l):
        card_ = (f'<div class="menu" style="left:420px;top:150px;width:322px;padding:16px;display:flex;flex-direction:column;gap:12px">'
                 f'<b>Open a frame first</b><div class="hint">Elements go inside a frame. Double click one, or make a new one.</div>'
                 f'<div>{btn("New frame", "frame", "primary")}</div></div>')
        a = frame(40, 60, 144, 176, kit.signin(), NAME, "", 0.4) + card_.replace("left:420px", "left:250px")
        bb = screen(165, 30, 0.8) + kit.toast("Added a button below what you see.", "Show it", bottom=16)
        return crops(l, crop("Insert on the plane with nothing selected", a, 619, 400),
                     crop("Landed out of view: the view moves to it, or says so", bb, 619, 400))

    b.add("No frame open, or out of view", no_frame, states=[
        ("New frame", "Resting", "Click", "An empty frame is added in the middle of the view and entered"),
        ("Inserted element", "Out of view", "It lands below or beside what is on screen", "The view moves to it in 250ms; if the person has moved the view meanwhile, a message with “Show it” instead"),
        ("Insert", "Frame draws itself while running", "First change to it", "The question before the first hand change is asked first"),
    ])
    return b


# ---------------------------------------------------------------- 24 · elements, pictures, empty frame

def inserted(kind, w=230):
    """The default look of an element, as page content (never changes with the look)."""
    edge = "border:1px solid #b9c2bb;border-radius:8px;padding:0 12px;height:40px;display:flex;align-items:center;color:#66736b;background:#fff"
    cell = "border:1px solid #c9d1cb;padding:4px 8px;text-align:left"
    return {
        "Container": f'<div style="width:{w}px;height:64px;border:1.5px dashed #8b938d;display:flex;align-items:center;justify-content:center;font-size:12px;color:#66736b">Empty. Insert into it.</div>',
        "Rectangle": '<div style="width:120px;height:64px;background:#d5dbd6;border-radius:8px"></div>',
        "Ellipse": '<div style="width:64px;height:64px;background:#d5dbd6;border-radius:50%"></div>',
        "Line": f'<div style="width:{w}px;height:2px;background:#8b938d"></div>',
        "Text": '<div style="font-size:16px">Type something</div>',
        "Link": '<div style="font-size:16px;color:#1d5fd1;text-decoration:underline">Link text</div>',
        "Image": f'<div style="width:{w}px;height:76px;background:#e6eae6;border-radius:8px;display:flex;align-items:center;justify-content:center;gap:8px;color:#56655b;font-size:12px">{icon("image", 22)}Choose a picture</div>',
        "Icon": f'<div style="color:#1c2620">{icon("star", 32)}</div>',
        "List": '<ul style="margin:0;padding-left:20px;font-size:15px;line-height:1.5"><li>First item</li><li>Second item</li><li>Third item</li></ul>',
        "Table": (f'<table style="border-collapse:collapse;width:{w}px;font-size:13px"><tr>' + f'<th style="{cell};background:#eef0ec">Column</th>' * 3 + "</tr>"
                  + ("<tr>" + f'<td style="{cell}">Cell</td>' * 3 + "</tr>") * 2 + "</table>"),
        "Button": '<div style="display:inline-flex;height:42px;align-items:center;padding:0 22px;border-radius:8px;background:#2f3a34;color:#fff;font-weight:700">Button</div>',
        "Input": f'<div style="width:{w}px;{edge}">Type here</div>',
        "Text area": f'<div style="width:{w}px;{edge};height:80px;align-items:flex-start;padding-top:10px">Type here</div>',
        "Checkbox": '<div style="display:flex;gap:8px;align-items:center;font-size:15px"><span style="width:18px;height:18px;border:1.5px solid #66736b;border-radius:4px"></span>Option</div>',
        "Dropdown": f'<div style="width:{w}px;{edge};justify-content:space-between">Choose one{icon("chevron-down", 16)}</div>',
    }[kind]


def elements_board():
    b = Board("CanvasRedoEditElements", "Edit on the canvas · elements, pictures, the empty frame",
              "What each element looks like the moment it is inserted, how a picture gets in, and how an empty frame helps you start.", order=24)

    def all_elements(l):
        def column(group, heights):
            y, rows, names = 16, [], []
            for (name, h) in heights:
                rows.append(f'<div style="position:absolute;left:16px;top:{y}px">{inserted(name)}</div>')
                names.append(div(8, 40 + y + h // 2 - 10, 92, 20, "font-size:12px;font-weight:700;text-align:right", esc(name)))
                y += h + 26
            fr = frame(108, 40, 262, 520, "".join(rows), f"{group} elements", "")
            return crop(group, fr + "".join(names), 406, 580)

        return crops(l,
                     column("Layout", [("Container", 64), ("Rectangle", 64), ("Ellipse", 64), ("Line", 20)]),
                     column("Content", [("Text", 24), ("Link", 24), ("Image", 76), ("Icon", 32), ("List", 68), ("Table", 72)]),
                     column("Form", [("Button", 42), ("Input", 40), ("Text area", 80), ("Checkbox", 22), ("Dropdown", 40)]))

    b.add("Every element, as inserted inside a frame", all_elements, states=[
        ("Container", "Empty", "Just inserted", "Dashed outline and line are shown by the editor only; they go when something is inside; new things stack downward"),
        ("Container, line, input, text area, dropdown, table, image", "Width", "Inserted", "Fills the width of what holds it"),
        ("Text, link, button, list, checkbox", "Words", "Inserted", "Sample words; typing starts at once for Text so they can be replaced"),
        ("Icon", "Default star", "Inserted", "Another one is chosen in the right panel"),
        ("Image", "No picture yet", "Inserted from the panel", "The file window opens; closing it leaves the placeholder"),
        ("Any element", "Just inserted", "Insert", "Selected, 16px gap to its neighbours, size badge for 1 second"),
    ])

    def pictures(l):
        x, y, s = 59, 36, 0.8
        r = at(x, y, s, "image")
        bare = kit.signin(parts=("heading", "email", "password", "button"))
        up = (screen(x, y, s) + sel(x, y, s, "image", handles=False)
              + f'<div class="menu" style="left:53px;top:{r[1] - 134}px;width:300px;padding:12px;display:flex;flex-direction:column;gap:8px">'
              f'<b>Add a picture</b><div>{btn("Choose a file", "upload", "primary")}</div><div class="hint">Or drop it on the frame, or paste with Ctrl + V.</div></div>')
        drop = (screen(x, y, s, bare) + div(x, y, 288, 352, "border:2px dashed var(--guide)")
                + f'<div class="dropmark" style="left:{r[0]}px;top:{r[1]}px;width:{r[2]}px"></div>'
                + div(r[0] + 50, r[1] + 8, 80, 56, "background:#c4d3c8;border-radius:6px;box-shadow:var(--shadow);opacity:.9")
                + cursor(r[0] + 100, r[1] + 40) + tip(x + 70, 400, "Drop to add the picture"))
        paste = (screen(x, y, s, bare) + f'<div class="dropmark" style="left:{r[0]}px;top:{r[1]}px;width:{r[2]}px"></div>'
                 + note_line(r[0] - 4, r[1] + 16, "Pasted: ảnh-chụp.png"))
        loading = (screen(x, y, s, bare) + div(*r, "background:#e6eae6;border-radius:8px;color:#1c2620;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:6px;font-size:12px;font-weight:700",
                                                  '<div>Uploading… 60%</div><div style="width:80px;height:4px;background:#c4cbc5;border-radius:2px"><div style="width:48px;height:4px;background:#2e6f40;border-radius:2px"></div></div>')
                   + sel_box(*r, handles=False))
        done = screen(x, y, s) + sel(x, y, s, "image") + badge(r[0], r[1] + r[3] + 8, "Picture · 140 × 90")
        big = (screen(x, y, s, bare)
               + f'<div class="toast" style="bottom:12px;white-space:normal;width:374px;justify-content:space-between">This picture is too big. Use one under 3 MB.{btn("OK")}</div>')
        return (crops(l, crop("Upload: choose a file", up), crop("Drop a file on the frame", drop), crop("Paste", paste))
                + '<div style="height:12px"></div>'
                + crops(l, crop("Uploading", loading), crop("Done", done), crop("Too big: nothing changes", big)))

    b.add("A picture: upload, drop, paste", pictures, states=[
        ("Choose a file", "Resting", "Click", "File window opens for PNG, JPG, GIF, WebP or SVG files"),
        ("File from the computer", "Dragged over a frame", "Drag", "Dashed edge and drop mark; dropped outside a frame it becomes a new picture frame (as today)"),
        ("Paste", "Picture on the clipboard", "Ctrl + V inside a frame", "Lands where Insert would put it; on a selected picture it replaces that picture"),
        ("Picture", "Uploading", "A file was chosen, dropped or pasted", "Placeholder with percent; you can go on working; Delete cancels the upload"),
        ("Message “This picture is too big. Use one under 3 MB.”", "Shown", "The file is bigger than the room left in the frame; the number is that room, rounded down", "Nothing changes; stays until OK or Escape"),
        ("Replace picture…", "Too big", "The new file is bigger than the room left in the frame", "The same message; the old picture stays"),
        ("Upload", "Failed", "No connection or the server refused", "“The picture was not added. Try again.” with “Try again”"),
        ("File that is not a picture", "Refused", "Dropped or pasted", "“This kind of file cannot go inside a frame.”; nothing changes"),
    ])

    def refused(l):
        x, y, s = 59, 30, 0.8
        bare = kit.signin(parts=("heading", "email", "password", "button"))

        def msg(text, *acts):
            return (f'<div class="toast" style="bottom:12px;white-space:normal;width:560px;justify-content:space-between">{esc(text)}'
                    f'<span class="hstack">{"".join(acts)}</span></div>')

        a = screen(165, y, s, bare) + msg("The picture was not added. Try again.", btn("Try again"))
        bb = screen(165, y, s, bare) + msg("This kind of file cannot go inside a frame.", btn("OK"))
        return crops(l, crop("Upload failed", a, 619, 400), crop("Not a picture", bb, 619, 400))

    b.add("A picture that does not get in", refused)

    def empty(l):
        def frame_hint(chosen=""):
            return (f'<div class="empty" style="width:300px;top:46%"><b>This frame is empty</b><div class="hint">Press Insert to add your first element, or start with a layout.</div>'
                    f'<div class="hstack">{btn("Blank", "box", state=chosen)}{btn("Sign in", "input")}</div></div>')

        x, y, s = 59, 40, 0.8
        a = screen(x, y, s, "") + frame_hint() + tool_bar("Select", inside_frame=True, style="bottom:8px")
        bb = screen(x, y, s, "") + frame_hint("hover") + cursor(174, 242)
        layout = screen(x, y, s, kit.signin()) + sel_box(x, y, 288, 352, handles=False) + kit.toast("Added the Sign in layout.", "Undo", bottom=8)
        blank = screen(x, y, s, "") + tip(150, 410, "Press / or Insert to add elements") + tool_bar("Select", inside_frame=True, states={"Insert": "hover"}, style="bottom:56px;display:none")
        return (crops(l, crop("Empty frame, entered", a), crop("Pointed at a starting layout", bb), crop("“Sign in” chosen", layout))
                + '<div style="height:12px"></div>' + crops(l, crop("“Blank” chosen: the card goes, a short hint stays", blank)))

    b.add("Empty frame: hint and starting layouts", empty, states=[
        ("Card “This frame is empty”", "Shown", "The frame has nothing in it, also after Undo back to empty", "Goes as soon as something is inserted"),
        ("Blank", "Resting", "Click", "The card goes for this visit; the Insert button gets one soft pulse"),
        ("Sign in", "Resting", "Click", "Adds heading, two inputs, button and picture as ordinary elements; one Undo removes them all"),
        ("Empty frame", "On the plane", "Not entered", "White frame with its name; double click opens it"),
    ])
    return b


# ---------------------------------------------------------------- 25 · menus and shortcuts

def menu_board():
    b = Board("CanvasRedoEditMenus", "Edit on the canvas · right-click menus and keyboard shortcuts",
              "Every menu lists all its items; what cannot be done now is greyed, not hidden.", order=25)

    element = [("Edit text", "text", "Enter", "hover"), ("Select what holds it", "layers", "Esc"), ("Insert…", "plus", "/"), None,
               ("Cut", None, "Ctrl X"), ("Copy", "copy", "Ctrl C"), ("Paste", None, "Ctrl V", "off"), ("Duplicate", "copy", "Ctrl D"), None,
               ("Group", "group", "Ctrl G", "off"), ("Ungroup", None, "Ctrl Shift G", "off"), ("Save as component", "component", ""), None,
               ("Align  ›", "align-left", ""), ("Move freely", None, "Shift M"), ("Bring to front", None, "]", "off"), ("Send to back", None, "[", "off"), None,
               ("Comment", "chat", "C"), ("Hide", "eye-off", "Ctrl Shift H"), ("Lock", "lock", "Ctrl Shift L"), None,
               ("Delete", "trash", "Del", "danger")]
    many = [("Edit text", "text", "Enter", "off"), ("Select what holds them", "layers", "Esc"), ("Insert…", "plus", "/"), None,
            ("Cut", None, "Ctrl X"), ("Copy", "copy", "Ctrl C"), ("Paste", None, "Ctrl V"), ("Duplicate", "copy", "Ctrl D"), None,
            ("Group", "group", "Ctrl G"), ("Ungroup", None, "Ctrl Shift G", "off"), ("Save as component", "component", "", "off"), None,
            ("Align  ›", "align-left", "", "hover"), ("Move freely", None, "Shift M"), ("Bring to front", None, "]", "off"), ("Send to back", None, "[", "off"), None,
            ("Comment", "chat", "C", "off"), ("Hide", "eye-off", "Ctrl Shift H"), ("Lock", "lock", "Ctrl Shift L"), None,
            ("Delete 3 elements", "trash", "Del", "danger")]
    align = [("Align left", "align-left", "Alt A"), ("Align centre", "align-center", "Alt H"), ("Align right", "align-right", "Alt D"), None,
             ("Align top", None, ""), ("Align middle", None, ""), ("Align bottom", None, ""), None,
             ("Equal gaps across", "distribute", ""), ("Equal gaps down", None, "")]
    plane_ = [("Paste", None, "Ctrl V", "off"), ("Select all", None, "Ctrl A"), None,
              ("New frame", "frame", "B"), ("Add note", "note", "N"), ("Add arrow", "arrow", "A"), ("Add label", "text", "T"), ("Add comment", "chat", "C"), None,
              ("Fit everything", None, "0"), ("Zoom to 100%", None, "1", "off"), ("Show map", "check", "M"), ("Focus on the plane", None, "F"), None,
              ("Present", "play", "P"), ("Keyboard shortcuts", "keyboard", "?")]
    frame_ = kit.frame_menu()

    def menus(l):
        def col(cap, items):
            return (f'<div style="display:flex;flex-direction:column;gap:6px">{kit.menu(items, width=298)}'
                    f'<div class="hint" style="font-weight:700">{esc(cap)}</div></div>')

        return kit.piece(l, '<div style="display:flex;gap:16px;align-items:flex-start">' + col("One element", element)
                         + col("Three elements", many) + col("The empty plane", plane_) + col("A frame on the plane", frame_) + "</div>", w=1280, pad=16)

    b.add("Right-click menus", menus, states=[
        ("Menu", "Open", "Right click, the Menu key, or Shift + F10", "Appears in 120ms at the pointer, flipped to stay in the window; right click on something unselected selects it first"),
        ("Menu item", "Pointed at / focused", "Pointer or arrow keys", "Highlighted; Enter runs it; typing a first letter jumps to it"),
        ("Menu item", "Unavailable", "Nothing copied (Paste); not moved freely (Bring to front, Send to back); no words (Edit text); not a group (Ungroup)", "Greyed and cannot be chosen; a hint says why"),
        ("Menu", "Closed", "Escape, a click outside, or choosing an item", "The selection stays"),
        ("Delete", "Done", "Click, or Del", "Goes at once with a message with “Undo” (6000ms); frames go to Recently deleted"),
        ("Change size ›, Download ›, Align ›", "Submenu", "Point or Right arrow", "Opens beside the menu; Left arrow goes back"),
        ("Align, Equal gaps", "Unavailable", "One element in a row or column; equal gaps need three", "Greyed; a hint says why"),
    ])

    def submenus(l):
        sizes = [(n, i, k, "hover" if n == "Phone" else "") for n, i, k in kit.SIZE_ITEMS]
        downloads = [(n, i, k, {"Files (ZIP)": "focus", "Moving picture (GIF)": "off"}.get(n, "")) for n, i, k in kit.DOWNLOAD_ITEMS]

        def col(cap, inner):
            return f'<div style="display:flex;flex-direction:column;gap:6px;align-items:flex-start">{inner}<div class="hint" style="font-weight:700">{esc(cap)}</div></div>'

        why = (kit.menu([("Paste", None, "Ctrl V", "off")], width=220) + '<div class="tip" style="position:static">Copy something first</div>')
        return kit.piece(l, '<div style="display:flex;gap:24px;align-items:flex-start">' + col("Change size ›", kit.menu(sizes, width=300))
                         + col("Download › (GIF greyed: nothing moves)", kit.menu(downloads, width=250)) + col("Align ›", kit.menu(align, width=250))
                         + col("Unavailable item, pointed at", why) + "</div>", w=1280, pad=20)

    b.add("Submenus and an unavailable item", submenus)

    groups = [
        ("Tools", [("Select", "V"), ("Hand", "H or hold Space"), ("New frame", "B"), ("Text / label", "T"), ("Note", "N"), ("Arrow", "A"), ("Comment", "C"), ("Insert", "/")]),
        ("Selecting", [("Open a frame", "Enter or double click"), ("Select what holds it, then leave", "Esc"), ("Add or remove", "Shift + click"),
                       ("Reach what is underneath", "Ctrl + click"), ("Next / previous", "Tab / Shift Tab"), ("Select all", "Ctrl A"), ("Edit words", "Enter"), ("New line in words", "Shift Enter")]),
        ("Changing", [("Undo / redo", "Ctrl Z / Ctrl Shift Z"), ("Cut, copy, paste", "Ctrl X, C, V"), ("Duplicate", "Ctrl D"), ("Delete", "Del"),
                      ("Nudge", "Arrows, Shift for more"), ("Move freely", "Shift M"), ("Front / back", "] / ["), ("Hide / Lock", "Ctrl Shift H / L"),
                      ("Group / ungroup", "Ctrl G / Ctrl Shift G"), ("Align left, centre, right", "Alt A / H / D"), ("Rename a frame", "F2")]),
        ("View", [("Zoom", "Ctrl + scroll, Ctrl + / −"), ("Pan", "Scroll, Space + drag"), ("Fit everything", "0"), ("100% / selection", "1 / 2"),
                  ("Map", "M"), ("Focus", "F"), ("Present", "P"), ("Try it", "I"), ("Code view", "E"), ("Next part of the editor", "Ctrl F6"), ("Dark or light look", "Shift D")]),
    ]

    def shortcuts(l):
        cols = []
        for title, rows in groups:
            body = "".join(f'<div style="display:flex;justify-content:space-between;gap:8px;min-height:30px;align-items:center;border-bottom:1px solid var(--border);font-size:12px">'
                           f'<span>{esc(n)}</span><b style="text-align:right;white-space:nowrap">{esc(k)}</b></div>' for n, k in rows)
            cols.append(f'<div style="flex:1;min-width:0"><div class="sec" style="padding-left:0">{esc(title)}</div>{body}</div>')
        d = (f'<div class="scrim"><div class="dialog" role="dialog" style="width:1220px;padding:20px"><div class="hstack" style="justify-content:space-between"><h3>Keyboard shortcuts</h3>'
             f'{btn(ic="close", variant="ghost")}</div><div style="display:flex;gap:24px;align-items:flex-start">{"".join(cols)}</div></div></div>')
        return f'<div class="cv {l} win" style="width:1280px;height:580px">{kit.top_bar(l)}<div class="body">{kit.plane("", tools=False, zoom=None, mini=False)}</div>{d}</div>'

    b.add("Keyboard shortcuts list", shortcuts, states=[
        ("List", "Open", "Press ? or choose “Keyboard shortcuts” in a menu", "Dialog in 180ms; focus stays inside it"),
        ("List", "Closed", "Escape, the cross, or a click outside", "Focus returns to where it was"),
        ("Keys", "On a Mac", "The computer is a Mac", "Ctrl reads ⌘ and Alt reads ⌥"),
        ("One-letter keys", "Off", "While typing in a field, note or text, or while Try it runs", "The letter is typed"),
        ("Enter, Escape in any text field", "Composing", "Telex, VNI or another input method is building a word", "They belong to the input method; nothing is sent, applied or closed"),
    ])
    return b


# ---------------------------------------------------------------- 26, 27 · the plane

NOTE_COLOURS = ("#fff0a8", "#ffd6c2", "#f8cfe0", "#d7e3ff", "#d3f0dc", "#e7e4de")


def sticky(x, y, text, color=NOTE_COLOURS[0], w=160, h=100):
    return div(x, y, w, h, f"background:{color};color:#1c2620;border-radius:4px;box-shadow:0 4px 10px rgba(0,0,0,.2);padding:10px 12px;font-size:13px;line-height:1.4",
               f'{text}<div style="position:absolute;right:8px;bottom:6px;font-size:10px;font-weight:800;color:#47544b">HM</div>')


def arrow(x1, y1, x2, y2, label="", selected=False, dashed=False):
    colour = "var(--select)" if selected else "var(--text-muted)"
    w, h = max(x1, x2) + 20, max(y1, y2) + 20
    import math
    ang = math.atan2(y2 - y1, x2 - x1)
    head = " ".join(f"{x2 - 12 * math.cos(ang + d):.1f},{y2 - 12 * math.sin(ang + d):.1f}" for d in (.45, -.45))
    out = (f'<svg style="position:absolute;left:0;top:0;pointer-events:none" width="{w}" height="{h}">'
           f'<line x1="{x1}" y1="{y1}" x2="{x2}" y2="{y2}" style="stroke:{colour};stroke-width:{3 if selected else 2};{"stroke-dasharray:6 5" if dashed else ""}"/>'
           f'<polygon points="{x2},{y2} {head}" style="fill:{colour}"/></svg>')
    if label:
        out += (f'<div class="float" style="left:{(x1 + x2) // 2 - 36}px;top:{(y1 + y2) // 2 - 14}px;padding:3px 10px;font-size:12px;font-weight:700">{esc(label)}</div>')
    return out


def plane_boards():
    b = Board("CanvasRedoEditPlane", "The plane · frames, new frame, hand, zoom and map",
              "What happens outside a frame. Everything that works today stays.", order=26)

    def frames(l):
        small = lambda x, y, n: frame(x, y, 144, 176, kit.signin(), n, "", 0.4)
        a = (small(40, 60, "Sign in") + small(232, 92, "Wrong password") + sel_box(40, 60, 144, 176) + sel_box(232, 92, 144, 176, handles=False)
             + small(232, 92, "Wrong password").replace("", "") )
        a += order_badge(40, 60, 1) + order_badge(232, 92, 2)
        drag = (small(40, 60, "Sign in") + small(222, 60, "Wrong password") + sel_box(222, 60, 144, 176) + order_badge(40, 60, 1) + order_badge(222, 60, 2)
                + '<div class="guide-h" style="left:20px;top:60px;width:366px"></div>' + badge(188, 140, "38") + cursor(290, 140, "grab"))
        resize = (order_badge(70, 60, 1) + frame(70, 60, 240, 240, kit.signin(), "Sign in", "600 × 600", 0.4) + sel_box(70, 60, 240, 240)
                  + badge(150, 310, "600 × 600") + cursor(298, 288, "resize"))
        sel_ = (small(120, 90, "Sign in") + sel_box(120, 90, 144, 176)
                + small_bar(8, 8, FRAME_BAR) + order_badge(120, 90, 1) + cursor(192, 170))
        return crops(l, crop("Selected frame", sel_, 500, 340), crop("Dragging: snaps to other frames", drag, 359, 340),
                     crop("Resizing: width × height", resize, 359, 340))

    b.add("Frames on the plane", frames, states=[
        ("Frame", "Selected", "Click it or its name", "Handles and a small toolbar above it: Open, Comment, Duplicate, Delete. Right click has these and the rest, “Try it” and “Change size” among them"),
        ("Order number", "Beside the frame", "The frames list is open", "The frame’s place in that list"),
        ("Frame", "Dragged", "Drag", "Guides line it up with other frames and notes; no change inside the frame"),
        ("Frame", "Resized", "Drag a handle", "Width is never under 320; the page inside lays itself out again"),
        ("Frame name", "Renaming", "Double click the name, or F2", "A field in place; Enter keeps, Escape cancels; while an input method is composing, both belong to it"),
        ("“Comment” on a frame", "Resting", "Click it in the small toolbar or the right-click menu", "A comment box opens on the middle of the frame"),
        ("Frames, notes, labels", "Several selected", "Shift + click, or drag a rubber band on the empty plane", "Move, duplicate and delete together"),
        ("Try it", "Running", "I, or “Try it” in the right-click menu", "The frame takes clicks and keys; a “Stop” chip; Escape or a click on the plane ends it"),
    ])

    def more_frames(l):
        small = lambda x, y, n: frame(x, y, 144, 176, kit.signin(), n, "", 0.4)
        rename = (small(120, 70, None) + sel_box(120, 70, 144, 176)
                  + f'<div style="position:absolute;left:120px;top:30px;width:180px">{kit.field("Đăng nhập", "typing", style="height:32px")}</div>')
        trying = (small(120, 70, "Sign in") + div(116, 66, 152, 184, "border:3px solid var(--focus);border-radius:4px")
                  + f'<div class="float" style="left:96px;top:268px;padding:4px 4px 4px 12px;gap:8px;font-weight:700">{icon("play", 14)}Trying it{btn("Stop")}</div>' + cursor(190, 165))
        many = "".join(frame(18 + (i % 16) * 37, 24 + (i // 16) * 52, 28, 34, kit.signin(), scale=28 / 360) for i in range(80))
        big = many + note_line(18, 290, "80 frames on this page. New frame and Duplicate still work.")
        heavy = (small(120, 60, "Sign in")
                 + f'<div class="toast" style="bottom:12px;white-space:normal;width:420px">{esc("This frame would be over 5 MB, so nothing was added. Use smaller pictures.")}{btn("OK")}</div>')

        return (crops(l, crop("Renaming", rename, 619, 340), crop("Try it", trying, 619, 340)) + '<div style="height:12px"></div>'
                + crops(l, crop("A big canvas: no limit on frames", big, 619, 340), crop("The one limit: 5 MB for a frame", heavy, 619, 340)))

    b.add("Renaming, Try it, a big canvas", more_frames, states=[
        ("New frame, Duplicate", "Available", "However many frames and pages the canvas has", "The frame is added"),
        ("A picture or file", "Refused", "The frame would be over 5 MB", "Nothing is added; a message says why"),
    ])

    def by_ai(l):
        a = (ai_frame(120, 60, 216, 264, "Sign in", "Antigravity", kit.signin(button="#2e6f40"), 0.6)
             + frame(380, 60, 216, 264, kit.signin(title="Sai mật khẩu"), "Wrong password", "", 0.6))
        c = ai_frame(200, 60, 216, 264, "Sign in", "Antigravity", kit.signin(button="#2e6f40"), 0.6) + sel_box(200, 60, 216, 264) + small_bar(84, 8, FRAME_BAR)
        return crops(l, crop("Just changed by an AI: violet outline and its name", a, 619, 360), crop("Selected: the selection outline, the name stays", c, 619, 360))

    b.add("A frame an AI saved last", by_ai, states=[
        ("Green outline and AI name", "Shown", "An AI saved the frame last", "Stays at every zoom; pointing at the name says “Antigravity changed this frame”"),
        ("Green outline and AI name", "Gone", "A person saves the frame", "The frame looks like any other"),
    ])

    def small_zoom(l):
        def live(x, y, n, title="Chào mừng trở lại"):
            return frame(x, y, 90, 110, kit.signin(title=title), n, "", 0.25)

        content = (live(250, 190, "Sign in") + live(380, 190, "Wrong password", "Sai mật khẩu") + live(510, 190, "Phone") + hover_box(250, 190, 90, 110)
                   + cursor(295, 250) + tip(220, 312, "Double click to open")
                   + "".join(order_badge(x, 190, n) for n, x in enumerate((250, 380, 510), 1)))
        body = left_panel() + kit.plane(content, zoom=25)
        return kit.window(l, body, kit.top_bar(l), h=520)

    b.add("Zoomed far out: frames stay live pages", small_zoom, states=[
        ("Frame", "Live", "Any zoom, 10% to 400%", "The real page is drawn; it is never swapped for a picture or an outline"),
        ("Frame", "Out of view", "It is moved off the screen", "Not drawn until it comes back"),
        ("Frame", "Double click", "Under 40%", "Zooms to 40% or more and opens it"),
        ("Comment pin", "Any zoom", "Always", "Sits at its place on the frame, at its own size"),
    ])

    def new_frame(l):
        pencil = svg('<path d="M4 20l4-1L19 8l-3-3L5 16zM14 7l3 3"/>')
        kinds = [btn("Empty", "frame", "ghost"), btn("From a file…", "upload", "ghost"),
                 f'<button type="button" class="btn ghost">{pencil}Sketch…</button>', btn("Diagram…", "group", "ghost")]
        choices = kit.float_bar(kinds, 84, 244)
        hint = note_line(214, 196, "Drag to draw, or add:")
        a = hint + choices + tool_bar("Frame") + cross(300, 110)
        a_box = (div(140, 60, 240, 190, "border:2px dashed var(--select);background:color-mix(in srgb, var(--select) 10%, transparent)")
                 + badge(230, 260, "480 × 380") + cross(380, 250) + tool_bar("Frame"))
        made = frame(140, 60, 240, 190, "", "Frame 4", "480 × 380") + sel_box(140, 60, 240, 190) + tool_bar("Select")
        return (crops(l, crop("Frame tool on: what else it can add", a, 619, 380), crop("Drawing the box", a_box, 619, 380))
                + '<div style="height:12px"></div>' + crops(l, crop("Released: an empty frame, selected, ready to open", made, 619, 360)))

    b.add("New frame", new_frame, states=[
        ("Frame tool", "On", "Click “Frame” or press B", "Cross pointer; a bar with the other ways to add a frame"),
        ("Box", "Drawing", "Press and drag on the plane", "Size badge follows; Escape cancels"),
        ("Box", "Released", "Mouse up", "Empty frame of that size (never narrower than 320); tool returns to Select"),
        ("Plane", "Click without dragging", "Frame tool on", "A phone frame 390 × 844 is placed there"),
        ("From a file…, Sketch…, Diagram…", "Resting / unavailable", "Click", "Adds that kind of frame as today; Sketch and Diagram are greyed when not offered here"),
    ])

    def hand_zoom(l):
        small = frame(60, 70, 144, 176, kit.signin(), "Sign in", "", 0.4) + frame(240, 70, 144, 176, kit.signin(), "Wrong password", "", 0.4)
        return crops(l, crop("Hand: resting", small + cursor(200, 270, "hand") + tool_bar("Hand", style="display:none"), 619, 300),
                     crop("Hand: dragging the plane (also Space + drag from any tool)", small + cursor(300, 250, "grab") + note_line(220, 260, "Moving the view"), 619, 300))

    b.add("Hand tool", hand_zoom, states=[
        ("Hand", "Resting", "Click “Hand”, press H, or hold Space", "Open hand pointer; nothing can be selected or moved"),
        ("Hand", "Dragging", "Press and drag", "The view follows the pointer; release stops; the middle mouse button does the same"),
        ("Space", "Released", "Let go", "Back to the tool used before"),
    ])

    def zoom_map(l):
        def z(pct, states=None):
            return f'<div style="position:relative;width:232px;height:48px">{kit.zoom_box(pct, states).replace("float zoom", "float")}</div>'

        strip = kit.state_strip([("Resting", z(100)), ("Plus pointed at", z(100, {"in": "hover"})), ("Minus pressed", z(100, {"out": "press"})),
                                 ("Fit focused", z(62, {"fit": "focus"})), ("Smallest: minus unavailable", z(10, {"out": "off"})),
                                 ("Largest: plus unavailable", z(400, {"in": "off"}))])

        def mp(cap, view_css):
            boxes = "".join(f'<b style="left:{x}px;top:{y}px;width:{w}px;height:{h}px"></b>' for x, y, w, h in [(12, 14, 36, 24), (56, 14, 36, 24), (100, 12, 16, 34), (12, 50, 36, 24)])
            return (f'<div style="display:flex;flex-direction:column;gap:6px"><div style="position:relative;width:140px;height:88px">'
                    f'<div class="minimap" style="left:0;top:0;right:auto">{boxes}<em style="{view_css}"></em></div></div><span class="hint">{esc(cap)}</span></div>')

        maps = ('<div style="display:flex;gap:24px;align-items:flex-start">' + mp("Map: the green box is what you see", "left:6px;top:8px;width:92px;height:72px")
                + mp("Zoomed in", "left:14px;top:14px;width:36px;height:26px") + mp("Dragging the box", "left:52px;top:36px;width:56px;height:40px;background:var(--accent-soft);opacity:.7")
                + f'<div style="display:flex;flex-direction:column;gap:6px;align-items:flex-start">{kit.menu([("Show map", "check", "M", "hover")], width=200)}<span class="hint">Hidden: bring it back with M</span></div></div>')
        return kit.piece(l, f'<div style="display:flex;flex-direction:column;gap:24px">{strip}{maps}</div>', w=1280, pad=20)

    b.add("Zoom control and map", zoom_map, states=[
        ("Minus, Plus", "Resting / unavailable at 10% and 400%", "Click, or Ctrl − / Ctrl +", "Steps the zoom around the middle of the view in 250ms"),
        ("Percent", "Resting", "Click it", "Back to 100%"),
        ("Fit", "Resting", "Click, or 0", "Everything on this page tab is shown; 2 fits the selection, 1 shows the selected frame at 100%"),
        ("Map", "Shown / hidden", "M, or the plane menu", "Remembered on this computer"),
        ("Map", "Dragging", "Press and drag the box, or click a spot", "The view moves there"),
        ("Wheel over the plane or over a frame", "Moves the view", "Scroll; Shift + scroll for sideways; also inside an open frame", "The plane moves; the page in the frame does not scroll"),
        ("Ctrl/⌘ + wheel, over a frame too", "Zooms", "Scroll with Ctrl or ⌘ held", "Zooms around the pointer"),
        ("Wheel over a frame", "Scrolls the page (the one exception)", "“Try it” is on, or in Present", "The page scrolls; the view stays"),
    ])

    m = Board("CanvasRedoEditMarks", "The plane · notes, arrows, labels and comments",
              "The things that sit beside frames, each with its tool.", order=27)

    def notes(l):
        swatches = "".join(f'<span class="swatch{" on" if i == 0 else ""}" style="background:{c};width:24px;height:24px"></span>' for i, c in enumerate(NOTE_COLOURS))
        a = sticky(120, 100, "", w=170) + div(132, 112, 1.5, 16, "background:#1c2620") + cursor(250, 170, "text")
        bb = (sticky(120, 100, "Hỏi lại về nút “Đăng nhập”: màu cam có đủ rõ không?", w=170) + sel_box(120, 100, 170, 100)
              + kit.float_bar([swatches, btn("Delete", variant="ghost")], 70, 224))
        c = "".join(sticky(30 + (i % 3) * 120, 50 + (i // 3) * 110, n, col, 106, 90) for i, (n, col) in
                    enumerate(zip(("Vàng", "Cam", "Hồng", "Xanh", "Lá", "Xám"), NOTE_COLOURS)))
        return crops(l, crop("Note tool: click, then type", a, 406, 300), crop("Selected: colour, size handles", bb, 406, 300),
                     crop("The six colours", c, 406, 300))

    m.add("Note", notes, states=[
        ("Note tool", "On", "“Note” or N", "Click the plane to place a note and type; the tool returns to Select"),
        ("Note", "Typing", "Just placed, or double click", "Grows downward with the words; Escape or a click outside keeps them"),
        ("Note", "Selected", "Click", "Colour swatches, Delete, handles; drag moves it; initials show who wrote it"),
        ("Note", "Empty when left", "Nothing typed", "It is removed"),
    ])

    def arrows(l):
        fr = frame(30, 60, 144, 176, kit.signin(), "Sign in", "", 0.4)
        nt = sticky(440, 190, "Sai mật khẩu 3 lần thì sao?", w=150, h=90)
        a = fr + nt + hover_box(30, 60, 144, 176) + arrow(176, 130, 330, 90, dashed=True) + cursor(328, 86)
        bb = fr + nt + arrow(176, 150, 438, 225, dashed=True) + div(436, 186, 158, 98, "border:2px solid var(--guide);border-radius:6px") + cursor(470, 224)
        c = fr + nt + arrow(176, 150, 438, 225, "Sai 3 lần", selected=True) + kit.float_bar([btn("Label", variant="ghost"), btn("Delete", variant="ghost")], 230, 100)
        d = fr + nt + arrow(176, 150, 438, 225, "Sai 3 lần")
        return (crops(l, crop("Press on a frame or note and drag", a, 619, 320), crop("Over a second one: it is outlined", bb, 619, 320))
                + '<div style="height:12px"></div>' + crops(l, crop("Selected, with its words", c, 619, 320), crop("Resting", d, 619, 320)))

    m.add("Arrow", arrows, states=[
        ("Arrow tool", "On", "“Arrow” or A", "Frames and notes outline under the pointer as possible starts"),
        ("Arrow", "Drawing", "Drag from a frame or note", "Dashed line follows; release on a second one joins them, on empty plane cancels"),
        ("Arrow", "Selected", "Click the line", "Label and Delete; it follows when either end moves"),
        ("Arrow label", "Typing", "Double click the line, or Label", "Enter keeps; empty removes the label"),
    ])

    def arrow_words(l):
        fr = frame(30, 60, 144, 176, kit.signin(), "Sign in", "", 0.4)
        nt = sticky(440, 190, "Sai mật khẩu 3 lần thì sao?", w=150, h=90)
        a = fr + nt + arrow(176, 150, 438, 225, selected=True) + f'<div style="position:absolute;left:247px;top:170px;width:130px">{kit.field("Sai 3", "typing", style="height:32px")}</div>'
        empty_draft = (fr + kit.pin(120, 130, "+")
                       + f'<div class="menu" style="left:170px;top:100px;width:300px;padding:8px;display:flex;flex-direction:column">'
                       f'{composer()}</div>')
        return crops(l, crop("Typing the words of an arrow", a, 619, 300), crop("Empty comment: Send is unavailable", empty_draft, 619, 300))

    m.add("Words on an arrow, and an empty comment", arrow_words)

    def discard(l):
        d = kit.dialog("Discard this comment?", ["The words you wrote will be lost."], [btn("Keep writing", state="focus"), btn("Discard", variant="danger")])
        return kit.piece(l, d, w=1280, h=240, bg="plane")

    m.add("Escape on a comment with words", discard, states=[
        ("Keep writing", "Focused when it opens", "Click, Enter or Escape", "Back to the draft, words as they were"),
        ("Discard", "Resting", "Click", "The draft and its pin go"),
    ])

    def labels(l):
        big = lambda extra="": div(70, 90, 270, 34, f"font-size:22px;font-weight:800;color:var(--text);white-space:nowrap;{extra}", "Bước 2: Quên mật khẩu")
        a = div(70, 90, 2, 26, "background:var(--text)") + cursor(80, 100, "text")
        bb = big() + sel_box(62, 84, 286, 46) + kit.float_bar([btn("Small", variant="ghost"), btn("Medium", variant="ghost", state="on"), btn("Large", variant="ghost"), btn("Delete", variant="ghost")], 56, 150)
        return crops(l, crop("Text tool: click, then type", a, 406, 240), crop("Selected: three sizes", bb, 406, 240), crop("Resting", big(), 406, 240))

    m.add("Label (the Text tool on the plane)", labels, states=[
        ("Text tool", "On the plane", "“Text” or T outside a frame", "Click places a label and starts typing"),
        ("Text tool", "Inside a frame", "T while inside", "Click places a Text element where the drop mark shows"),
        ("Label", "Selected", "Click", "Small, Medium, Large; Delete; drag moves it"),
        ("Label", "Empty when left", "Nothing typed", "It is removed"),
    ])

    def comments(l):
        fr = frame(40, 50, 144, 176, kit.signin(), "Sign in", "", 0.4)
        a = fr + cursor(150, 150) + kit.pin(153, 122, "+")
        draft = (fr + kit.pin(120, 130, "+")
                 + f'<div style="position:absolute;left:100px;top:164px">{composer("@Minh nút này nhỏ quá", width=286)}</div>')
        done = fr + kit.pin(120, 130, "3") + tip(154, 134, "HM: @Minh nút này nhỏ quá")
        return crops(l, crop("Comment tool: click a spot", a, 406, 340), crop("Writing", draft, 406, 340), crop("Pin, pointed at", done, 406, 340))

    m.add("Comment", comments, states=[
        ("Comment tool", "On", "“Comment” or C", "Click a frame, an element or the plane"),
        ("Draft", "Open", "A spot was clicked", "The box has focus; @ suggests people; Escape closes an empty draft, and asks “Discard this comment?” if there are words"),
        ("Send", "Unavailable", "The box is empty, or a file is still uploading", "Cannot be pressed"),
        ("Ctrl/⌘ + Enter", "Sends", "There are words or a file", "The comment is sent; Enter alone is a new line"),
        ("Enter, Escape", "Composing", "Telex, VNI or another input method is building a word", "They belong to the input method; nothing is sent or closed"),
        ("Pin", "On an element", "Sent on an element", "Follows the element when it moves or is reordered"),
        ("Pin", "Clicked", "Click", "The thread opens in a card beside the pin; the list stays in the Comments tab"),
    ])

    def near_bottom(l):
        def view(cap, value, tab="write", preview="", chips=()):
            fr = frame(150, 30, 288, 352, kit.signin(), "Sign in", "360 × 440", 0.8)
            box = f'<div style="position:absolute;left:300px;bottom:132px">{composer(value, tab, preview=preview, chips=chips, width=290)}</div>'
            return crop(cap, fr + kit.pin(300, 296, "+") + box + tool_bar("Comment"), 619, 420)

        return crops(l, view("A spot near the bottom edge: the box sits above the pin, clear of the tool bar", "Nút này nên **đậm** hơn.\n- thử màu Primary", chips=(("ảnh.png", "Uploading…"),)),
                     view("Preview shows it formatted", "", "preview", "Nút này nên <b>đậm</b> hơn.<ul style='margin:4px 0;padding-left:18px'><li>thử màu Primary</li></ul>"))

    m.add("The comment box near the bottom edge", near_bottom, states=[
        ("Comment box", "Below the pin (usual)", "There is room above the tool bar", "Opens under the spot"),
        ("Comment box", "Flipped above the pin", "The spot is near the bottom edge", "Stays clear of the tool bar and inside the plane"),
        ("Write / Preview", "One is on", "Click", "Preview shows the words formatted; the toolbar shows on Write only"),
        ("Bold, Italic, Code words, Bullet list", "Resting", "Click", "Marks the selected words"),
        ("Attach", "Resting", "Click, or paste or drop a file on the box", "The file uploads; a chip reads “Uploading…”, then “Attached” or “Failed”"),
    ])
    return [b, m]


def paged(board, *cuts):
    """Cuts a board before the items at `cuts`, so that no page of it is taller than 8000px."""
    pages = []
    for n, (start, end) in enumerate(zip((0, *cuts), (*cuts, None)), 1):
        page = board if n == 1 else Board(f"{board.key}{n}", f"{board.title} ({n})", board.lead, order=board.order)
        pages.append((page, board.items[start:end]))
    for page, items in pages:
        page.items = items
    return [page for page, _ in pages]


def boards():
    select, reach = select_board()
    plane_, marks = plane_boards()
    return [select, *paged(reach, 3), *paged(text_board(), 4), *paged(move_board(), 4), *paged(insert_board(), 4), elements_board(), menu_board(),
            *paged(plane_, 4), *paged(marks, 4)]
