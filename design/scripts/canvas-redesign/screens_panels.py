"""The side panels: pages, frames, layers, recently deleted, Properties, Comments, Shared styles and History."""

import kit
from kit import Board, btn, esc, field, icon, row, section, select

LONG = "Quên mật khẩu trên điện thoại màn hình rất nhỏ (bản thử lần hai)"


# ---------------------------------------------------------------- local parts

def sheet(look, cells, w=1270, gap=20):
    """cells: (caption, html[, width]). The parts of one look, side by side and wrapping, each with its caption."""
    out = []
    for c in cells:
        cap, body = c[0], c[1]
        width = f"width:{c[2]}px;" if len(c) > 2 else ""
        out.append(f'<div style="display:flex;flex-direction:column;gap:6px;{width}"><div class="hint" style="font-weight:700">{esc(cap)}</div>{body}</div>')
    return kit.piece(look, f'<div style="display:flex;flex-wrap:wrap;gap:{gap}px;align-items:flex-start">{"".join(out)}</div>', w=w, bg="panel-2")


def box(inner, w=None, h=None, style=""):
    size = (f"width:{w}px;" if w else "") + (f"height:{h}px;" if h else "")
    return (f'<div style="{size}position:relative;background:var(--panel);border:1px solid var(--border);border-radius:var(--radius-m);'
            f'overflow:hidden;{style}">{inner}</div>')


def leftp(inner, h=None, w=232, over=""):
    """A left panel shown alone. over: menus, hints and pointers drawn above it."""
    height = f"height:{h}px;" if h else ""
    return (f'<div style="position:relative;width:{w}px"><div class="left" style="width:{w}px;{height}border:1px solid var(--border);'
            f'border-radius:var(--radius-m)"><div style="display:flex;flex-direction:column;gap:2px;flex:none">{inner}</div></div>{over}</div>')


def rightp(inner, active="Properties", h=None, badge=None, over="", head=None):
    """A right panel shown alone. head replaces the tab row (used by History)."""
    height = f"height:{h}px;" if h else ""
    top = head if head is not None else kit.tabs(active, badge=badge)
    return (f'<div style="position:relative;width:288px"><div class="right" style="{height}border:1px solid var(--border);border-radius:var(--radius-m)">'
            f'{top}<div class="pane"><div style="display:flex;flex-direction:column;gap:var(--space-2);flex:none">{inner}</div></div></div>{over}</div>')


def at(inner, x, y, style=""):
    return f'<div style="position:absolute;left:{x}px;top:{y}px;z-index:6;{style}">{inner}</div>'


def tip(text, x, y):
    return f'<div class="tip" style="left:{x}px;top:{y}px">{esc(text)}</div>'


def long_tip(text, x, y, w=216):
    return f'<div class="tip" style="left:{x}px;top:{y}px;width:{w}px;white-space:normal">{esc(text)}</div>'


def small(ic, state="", size=14):
    """A small icon button inside a row. state: '' | on | hover | focus."""
    bg = {"hover": "background:var(--panel-3);", "focus": "outline:2px solid var(--focus);", "on": "color:var(--text);"}.get(state, "color:var(--text-muted);")
    return f'<span style="display:inline-flex;align-items:center;justify-content:center;width:22px;height:22px;border-radius:6px;{bg}">{icon(ic, size)}</span>'


def editing(value, depth=0, ic="page"):
    """A row whose name is being typed."""
    return (f'<div class="row" style="padding-left:{8 + depth * 16}px">{icon(ic, 14)}<div class="field typing" style="height:28px;flex:1;min-width:0;padding:0 8px">'
            f'<span style="overflow:hidden">{esc(value)}</span><span class="caret"></span></div></div>')


def plus_btn(state=""):
    return small("plus", state)


def thumb(kind="signin", w=40, h=28):
    """A tiny picture of a frame. It never changes with the look."""
    bar = lambda x, y, bw, bh, c: f'<i style="position:absolute;left:{x}px;top:{y}px;width:{bw}px;height:{bh}px;background:{c};border-radius:1px"></i>'
    if kind in ("signin", "wrong"):
        c = "#e2793d" if kind == "signin" else "#a93822"
        inner = bar(8, 4, 22, 3, "#1c2620") + bar(7, 10, 24, 3, "#c9d1cb") + bar(7, 15, 24, 3, "#c9d1cb") + bar(7, 20, 24, 4, c)
    elif kind == "picture":
        inner = bar(2, 2, 34, 22, "#c4d3c8") + bar(6, 14, 14, 10, "#8fae99")
    elif kind == "sketch":
        inner = bar(5, 6, 12, 8, "#8a6410") + bar(20, 13, 13, 8, "#2e6f40") + bar(15, 11, 7, 1, "#1c2620")
    elif kind == "diagram":
        inner = bar(4, 10, 9, 8, "#1d5fd1") + bar(24, 4, 10, 7, "#1d5fd1") + bar(24, 17, 10, 7, "#1d5fd1") + bar(13, 13, 11, 1, "#1c2620")
    else:
        inner = ""
    return (f'<span style="position:relative;flex:none;width:{w}px;height:{h}px;background:#ffffff;border-radius:4px;overflow:hidden;'
            f'box-shadow:0 0 0 1px var(--border-strong)">{inner}</span>')


def frow(n, name, kind="signin", state="", comments=0, extra="", pic=True):
    """A frame row: place in the Present order, picture (or icon when the list is long), name, open comments."""
    art = thumb(kind) if pic else f'<span style="color:var(--text-muted)">{icon({"picture": "image", "sketch": "note", "diagram": "layers"}.get(kind, "frame"), 14)}</span>'
    c = (f'<span class="meta" style="display:inline-flex;align-items:center;gap:3px;color:var(--comment);font-weight:700">{icon("chat", 13)}{comments}</span>'
         if comments else "")
    return (f'<div class="{kit._cls("row", state)}" style="min-height:{40 if pic else 36}px">'
            f'<span class="meta" style="width:16px;text-align:right;flex:none">{n}</span>{art}<span class="name">{esc(name)}</span>{c}{extra}</div>')


def scrollbar(top, height):
    return f'<div style="position:absolute;right:2px;top:{top}px;width:5px;height:{height}px;border-radius:3px;background:var(--border-strong);opacity:.7"></div>'


def group(title, inner="", opened=True, trail="", state=""):
    """A group of the Properties panel, open or closed."""
    hi = "background:var(--panel-2);" if state == "hover" else ""
    fo = "outline:2px solid var(--focus);" if state == "focus" else ""
    head = (f'<div style="display:flex;align-items:center;gap:6px;height:30px;border-radius:6px;{hi}{fo}font-weight:700;font-size:var(--text-s)">'
            f'{icon("chevron-down" if opened else "chevron-right", 14)}<span style="flex:1">{esc(title)}</span>{trail}</div>')
    body = f'<div style="display:flex;flex-direction:column;gap:8px;padding-bottom:6px">{inner}</div>' if opened else ""
    return f'<div style="border-top:1px solid var(--border);padding-top:4px;flex:none">{head}{body}</div>'


def two(a, b):
    cell = lambda x: f'<div style="flex:1;min-width:0;display:flex;flex-direction:column">{x}</div>'
    return f'<div class="hstack" style="align-items:flex-end">{cell(a)}{cell(b)}</div>'


def num(label, value, state=""):
    return field(value, state, label)


def seg(options, on, label=None, state=None):
    """A row of choices where one is on. options: text or ('icon', name). state: {index: 'hover'|'focus'|'off'}."""
    state = state or {}
    cells = []
    for i, o in enumerate(options):
        content = icon(o[1], 16) if isinstance(o, tuple) else esc(o)
        st = state.get(i, "")
        css = "background:var(--accent-soft);font-weight:700;" if i == on else ""
        css += {"hover": "background:var(--panel-3);", "focus": "outline:2px solid var(--focus);", "off": "color:var(--text-off);"}.get(st, "")
        cells.append(f'<span style="flex:1;display:flex;align-items:center;justify-content:center;height:28px;border-radius:6px;font-size:var(--text-s);{css}">{content}</span>')
    bar = f'<div style="display:flex;gap:2px;border:1px solid var(--border);border-radius:var(--radius-s);padding:2px">{"".join(cells)}</div>'
    return f'<div class="label">{esc(label)}{bar}</div>' if label else bar


def colour(label, value, name, state=""):
    """A colour field: a chip and the name of the shared colour or the colour number."""
    chip = ('<span style="width:18px;height:18px;border-radius:5px;flex:none;box-shadow:0 0 0 1px var(--border-strong);'
            f'background:{value}"></span>')
    mixed = "font-style:italic;color:var(--text-muted);" if state == "mixed" else ""
    cls = state if state in ("hover", "focus", "typing", "off") else ""
    f = (f'<div class="{kit._cls("field", cls)}">{chip}<span style="flex:1;overflow:hidden;text-overflow:ellipsis;{mixed}">{esc(name)}</span>{icon("chevron-down", 14)}</div>')
    return f'<div class="label">{esc(label)}{f}</div>' if label else f


def head(name, kind, ic="box"):
    return (f'<div style="display:flex;align-items:center;gap:8px;flex:none">{icon(ic, 16)}<strong style="flex:1;min-width:0;overflow:hidden;'
            f'text-overflow:ellipsis;white-space:nowrap">{esc(name)}</strong><span class="hint">{esc(kind)}</span></div>')


def hint(text):
    return f'<div class="hint">{esc(text)}</div>'


def note_box(text, buttons=(), kind="info"):
    """A wrapped notice inside a panel. kind: info | warn | danger."""
    soft = {"info": ("var(--info-soft)", "var(--info-text)"), "warn": ("var(--warn-soft)", "var(--warn-text)"), "danger": ("var(--danger-soft)", "var(--danger)")}[kind]
    bs = f'<div style="display:flex;gap:6px;flex-wrap:wrap;color:var(--text)">{"".join(buttons)}</div>' if buttons else ""
    return (f'<div style="background:{soft[0]};color:{soft[1]};border-radius:var(--radius-s);padding:8px 10px;font-size:var(--text-s);font-weight:600;'
            f'line-height:1.5;display:flex;flex-direction:column;gap:6px;flex:none">{esc(text)}{bs}</div>')


def sbtn(label, ic=None, variant="", state=""):
    return btn(label, ic, variant, state, style="height:30px;padding:0 10px;font-size:var(--text-s)")


def check(label, on=False):
    return f'<div class="hstack"><span class="check {"on" if on else ""}">{icon("check", 12) if on else ""}</span><span>{esc(label)}</span></div>'


def toggle(label, on=False):
    return f'<div class="hstack" style="justify-content:space-between"><span>{esc(label)}</span><span class="toggle {"on" if on else ""}"></span></div>'


def text_area(text, state="", h=72, muted=False):
    border = "var(--accent)" if state == "typing" else "var(--border)"
    bg = "var(--panel)" if state == "typing" else "var(--panel-2)"
    caret = '<span class="caret" style="display:inline-block;margin:0 0 -4px 1px"></span>' if state == "typing" else ""
    col = "color:var(--text-muted);" if muted else ""
    return (f'<div style="min-height:{h}px;border:1px solid {border};border-radius:var(--radius-s);background:{bg};padding:8px 10px;{col}'
            f'line-height:1.5">{esc(text)}{caret}</div>')


# ---------------------------------------------------------------- pages

PAGES = [("Sign in", "on"), ("Reset password", ""), ("Cài đặt tài khoản", "")]
TEN = ["Sign in", "Reset password", "Cài đặt tài khoản", "Onboarding", "Trang chủ", "Giỏ hàng", "Thanh toán", "Đơn hàng", "Profile", "Ý tưởng cũ"]


def pages_board():
    b = Board("CanvasRedoPanelPages", "Left panel · pages",
              "Pages sit at the top of the left panel instead of the bottom bar. A canvas has 1 to 10 pages.", order=30)

    def resting(l):
        def p(states, trail="", over="", plus=""):
            rows = section("Pages", plus_btn(plus)) + "".join(row(n, "page", 0, states.get(i, ""), trail=trail if i == 1 else "") for i, (n, _) in enumerate(PAGES))
            return leftp(rows, h=196, over=over)

        return sheet(l, [
            ("Resting, first page open", p({0: "on"})),
            ("Pointed at a page", p({0: "on", 1: "hover"}, small("more"), at(kit.cursor(150, 82), 0, 0))),
            ("Keyboard focus", p({0: "on", 1: "focus"}, small("more"))),
            ("Pointed at “+”", p({0: "on"}, plus="hover", over=tip("Add page", 150, 40))),
            ("Renaming in place", leftp(section("Pages", plus_btn()) + row("Sign in", "page") + editing("Quên mật khẩu") + row("Cài đặt tài khoản", "page", 0, "on"), h=196)),
        ], gap=16)

    b.add("Pages list: resting, pointed at, focus, rename", resting, states=[
        ("Page row", "Selected", "Click it, or Enter on it", "The plane shows that page at the place and zoom you left it"),
        ("Page row", "Pointed at or keyboard focus", "Pointer over it, or arrows from the list", "A “…” button appears; right click or Shift + F10 opens the same menu"),
        ("Page row", "Renaming", "Double click, F2, or “Rename” in its menu", "Enter or leaving keeps the new name; Escape puts the old one back; an empty name keeps the old one"),
        ("“+”", "Resting", "Click", "A page “Page 4” is added at the end, opened, with its name ready to type"),
    ])

    def menus(l):
        def p(items, over_y=118, st=None):
            rows = section("Pages", plus_btn()) + "".join(row(n, "page", 0, "on" if i == 1 else "", trail=small("more", "hover") if i == 1 else "") for i, (n, _) in enumerate(PAGES))
            return leftp(rows, h=360, over=at(kit.menu(items, width=220), 40, over_y))

        only = leftp(section("Pages", plus_btn()) + row("Sign in", "page", 0, "on", trail=small("more", "hover")), h=360,
                     over=at(kit.menu([("Rename", "text", "F2"), ("Move up", "chevron-down", "", "off"), ("Move down", "chevron-down", "", "off"), None, ("Delete page", "trash", "", "off")], width=220), 30, 84)
                     + tip("A canvas needs at least one page", 14, 244))
        return sheet(l, [
            ("Page menu", p([("Rename", "text", "F2", "hover"), ("Move up", "chevron-down"), ("Move down", "chevron-down"), None, ("Delete page", "trash", "", "danger")]), 272),
            ("First page: Move up unavailable", leftp(section("Pages", plus_btn()) + row("Sign in", "page", 0, "on", trail=small("more", "hover")) + row("Reset password", "page"), h=360,
                                                      over=at(kit.menu([("Rename", "text", "F2"), ("Move up", "chevron-down", "", "off"), ("Move down", "chevron-down"), None, ("Delete page", "trash", "", "danger")], width=220), 30, 84)), 272),
            ("The only page", only, 272),
        ], gap=16)

    b.add("Page menu", menus, states=[
        ("Move up, Move down", "Available / unavailable", "The page is or is not at an end", "The page moves one place; the same move by dragging"),
        ("Delete page", "Unavailable", "It is the only page", "The hint says “A canvas needs at least one page”"),
        ("Page menu", "Open", "“…”, right click or Shift + F10", "Arrows move, Enter acts, Escape or a click outside closes it and focus returns to the row"),
    ])

    def drag(l):
        base = section("Pages", plus_btn()) + row("Sign in", "page", 0, "drop-above") + row("Reset password", "page", 0, "on") + row("Cài đặt tài khoản", "page", 0, "drag")
        after = section("Pages", plus_btn()) + row("Cài đặt tài khoản", "page") + row("Sign in", "page") + row("Reset password", "page", 0, "on")
        esc_ = section("Pages", plus_btn()) + "".join(row(n, "page", 0, s) for n, s in PAGES)
        return sheet(l, [
            ("Dragging: line shows where it lands", leftp(base, h=196, over=kit.cursor(190, 122, "grab"))),
            ("Dropped", leftp(after, h=196)),
            ("Escape while dragging", leftp(esc_, h=196)),
        ])

    b.add("Reorder pages by drag", drag, states=[
        ("Page row", "Dragged", "Press and move more than 4px", "The row lifts; an orange line marks the place it will go"),
        ("Page row", "Dropped", "Release over a place", "New order is saved; Undo puts it back"),
        ("Page row", "Cancelled", "Escape, or release outside the list", "Nothing changes"),
    ])

    def delete(l):
        with_frames = kit.dialog("Delete “Reset password”?", ["The page and its 4 frames move to Recently deleted. You can bring them back from there."],
                                 [btn("Cancel"), btn("Delete page", "trash", "danger", "focus")], over=False)
        after = box(kit.toast("Page “Reset password” deleted", "Undo", bottom=16), w=420, h=80, style="background:var(--plane)")
        busy = box(f'<div style="padding:12px">{note_box("Someone is editing a frame on this page. Try again when they finish.", kind="warn")}</div>', w=420)
        return sheet(l, [
            ("A page with frames asks first", with_frames),
            ("After deleting (also for an empty page, which does not ask)", after),
            ("Someone is editing a frame on it", busy),
        ], gap=16)

    b.add("Delete a page", delete, states=[
        ("Delete page", "Page has frames, notes or comments", "Choose “Delete page”", "A dialog says what moves; “Cancel” or Escape keeps the page"),
        ("Delete page", "Empty page", "Choose “Delete page”", "Deleted at once with “Undo” for 6 seconds"),
        ("Message with Undo", "Shown", "A page was deleted", "“Undo” or Ctrl + Z returns the page with its frames, notes, arrows and comments"),
        ("Delete page", "Refused", "A frame on it is being edited by someone else", "Nothing is deleted; the sentence above is shown"),
    ])

    def limit(l):
        rows = section("Pages · 10 of 10", plus_btn("") .replace("color:var(--text-muted)", "color:var(--text-off)")) + "".join(
            row(n, "page", 0, "on" if i == 0 else "") for i, n in enumerate(TEN))
        nine = section("Pages · 9 of 10", plus_btn()) + "".join(row(n, "page", 0, "on" if i == 0 else "") for i, n in enumerate(TEN[:9]))
        long = section("Pages", plus_btn()) + row(LONG, "page", 0, "on") + row(LONG, "page", 0, "hover", trail=small("more")) + row("Sign in", "page")
        return sheet(l, [
            ("9 pages: one more can be added", leftp(nine, h=452)),
            ("10 pages: “+” unavailable", leftp(rows, h=452, over=tip("A canvas can have up to 10 pages", 6, 40))),
            ("Long names are cut; full name in a hint", leftp(long, h=452, over=long_tip(LONG, 8, 130))),
        ])

    b.add("The 10-page limit and long names", limit, states=[
        ("“+”", "Unavailable", "The canvas has 10 pages", "Cannot be clicked; the hint says “A canvas can have up to 10 pages”"),
        ("Page count", "Shown", "8 or more pages", "The title reads “Pages · 9 of 10”"),
        ("Page name", "Cut with “…”", "Longer than the row", "Resting on it for 500ms shows the whole name"),
        ("List", "Loading", "The canvas is opening", "Three grey bars stand in for rows; nothing can be clicked"),
    ])

    def loading(l):
        sk = "".join(f'<div class="row"><div class="skel" style="width:{w}px"></div></div>' for w in (140, 110, 160))
        fail = note_box("The pages could not be loaded.", [sbtn("Try again")], "danger")
        view = section("Pages") + "".join(row(n, "page", 0, s) for n, s in PAGES)
        return sheet(l, [("Loading", leftp(section("Pages") + sk, h=170)), ("Could not load", leftp(section("Pages") + fail, h=170)),
                         ("Read only: no “+”, no menu", leftp(view, h=170))])

    b.add("Loading, failed, read only", loading, states=[
        ("“Try again”", "Shown", "The canvas could not be read", "Reads it again"),
        ("Pages", "Read only", "You may not change this canvas", "Pages can be switched; add, rename, drag and delete are not shown"),
    ])
    return b


# ---------------------------------------------------------------- frames

FRAMES = [("Sign in", "signin", 2), ("Wrong password", "wrong", 0), ("Ảnh chụp màn hình cũ", "picture", 0), ("Sketch: luồng đăng nhập", "sketch", 1),
          ("Account diagram", "diagram", 0), ("Empty frame", "empty", 0)]


def frames_board():
    b = Board("CanvasRedoPanelFrames", "Left panel · frames",
              "The list of frames on the open page. Its order is the order Present steps through. Up to 60 frames in a canvas.", order=31)

    def rows(states=None, pic=True, trail=None):
        states, trail = states or {}, trail or {}
        return "".join(frow(i + 1, n, k, states.get(i, ""), c, trail.get(i, ""), pic) for i, (n, k, c) in enumerate(FRAMES))

    title = lambda s="", extra="": section("Frames", f'<span class="hstack" style="gap:2px">{small("search", s)}{extra}</span>')

    def states_(l):
        return sheet(l, [
            ("Resting: pictures, open comments", leftp(title() + rows({0: "on"}), h=300)),
            ("Pointed at", leftp(title() + rows({0: "on", 1: "hover"}, trail={1: small("more")}), h=300, over=kit.cursor(150, 92))),
            ("Keyboard focus", leftp(title() + rows({0: "on", 1: "focus"}, trail={1: small("more")}), h=300)),
            ("Several selected (Shift or Ctrl click)", leftp(title() + rows({0: "on", 1: "on", 3: "on"}), h=300)),
        ], gap=16)

    b.add("Frame rows", states_, states=[
        ("Frame row", "Selected", "Click it", "The frame is selected and the plane moves to show it; Properties shows it"),
        ("Frame row", "Double click or Enter", "Open the frame", "Zooms to the frame and goes inside it"),
        ("Frame row", "Several selected", "Shift click for a range, Ctrl click for one", "The same frames are selected on the plane"),
        ("Picture", "Picture, Sketch, Diagram, empty", "What the frame holds", "A small picture of it; an empty frame is blank"),
        ("Comment count", "Shown / not shown", "The frame has open comments or not", "Click the number to open Comments for that frame"),
    ])

    def search(l):
        s = lambda v, st="typing": field(v, st, lead="search", trail="close" if v != "Find a frame" else None)
        found = section("Frames · 2 found", small("close")) + s("pass") + frow(2, "Wrong password", "wrong") + frow(11, "Reset password", "signin", "hover", 3)
        none = section("Frames · 0 found", small("close")) + s("hoá đơn") + hint("No frame on this page is named like that.") + sbtn("Search all pages")
        other = section("All pages · 1 found", small("close")) + s("hoá đơn") + '<div class="sec" style="padding-top:8px">Thanh toán</div>' + frow(1, "Hoá đơn điện tử", "signin", "hover")
        return sheet(l, [
            ("Search open, empty", leftp(title("on") + s("Find a frame", "focus") + rows({0: "on"}), h=250)),
            ("Matches", leftp(found, h=250)),
            ("No match on this page", leftp(none, h=250)),
            ("Found on another page", leftp(other, h=250)),
        ], gap=16)

    b.add("Search", search, states=[
        ("Search button", "Open", "Click the magnifier, or Ctrl + F with the panel focused", "A field appears and takes the keyboard"),
        ("Search field", "Typing", "Each letter", "The list keeps matching names; accents and capitals are ignored; rows keep their Present number"),
        ("Search field", "No match", "Nothing on this page matches", "“Search all pages” lists matches under their page; picking one switches page"),
        ("Search field", "Closed", "Escape or the cross", "The full list returns at the same scroll place"),
        ("Drag to reorder", "Unavailable", "A search is on", "Rows cannot be dragged until the search is closed"),
    ])

    def order(l):
        drag = title() + frow(1, "Sign in", "signin", "", 2) + frow(2, "Wrong password", "wrong", "drop-above") + frow(3, "Ảnh chụp màn hình cũ", "picture") + frow(4, "Sketch: luồng đăng nhập", "sketch", "drag", 1)
        done = title() + frow(1, "Sign in", "signin", "", 2) + frow(2, "Sketch: luồng đăng nhập", "sketch", "on", 1) + frow(3, "Wrong password", "wrong") + frow(4, "Ảnh chụp màn hình cũ", "picture")
        menu = [("Rename", "text", "F2"), ("Duplicate", "copy", "Ctrl D"), ("Copy link", "link"), ("Move up", "chevron-down", "Alt ↑"), ("Move down", "chevron-down", "Alt ↓"),
                None, ("More frame actions", "more", "", "hover"), None, ("Delete", "trash", "Del", "danger")]
        return sheet(l, [
            ("Dragging sets the Present order", leftp(drag, h=420, over=kit.cursor(190, 118, "grab"))),
            ("Dropped: numbers follow", leftp(done, h=420)),
            ("Renaming in place", leftp(title() + frow(1, "Sign in", "signin", "", 2) + editing("Sai mật khẩu", ic="frame") + frow(3, "Ảnh chụp màn hình cũ", "picture"), h=420)),
            ("Row menu", leftp(title() + rows({1: "on"}, trail={1: small("more", "hover")}), h=420, over=at(kit.menu(menu, width=220), 16, 96)), 240),
        ], gap=16)

    b.add("Reorder, rename, row menu", order, states=[
        ("Frame row", "Dragged", "Press and move", "Line shows the new place; frames on the plane do not move"),
        ("Present order", "Set by hand", "A drop, or Alt + arrows", "Numbers update; Present follows this list; Undo restores the order"),
        ("Present order", "Not yet set by hand", "Nobody has dragged a row", "Follows the plane, left to right then top to bottom"),
        ("Rename", "Typing", "F2, double click on the name, or the menu", "Enter or leaving saves; Escape cancels"),
        ("More frame actions", "Pointed at", "In the row menu", "Opens the same frame menu as on the plane (size, replace content, download)"),
        ("Delete", "Chosen", "Menu or Del", "The frame moves to Recently deleted; a message with “Undo” shows for 6 seconds"),
    ])

    names = ["Sign in", "Wrong password", LONG, "Trang chủ sau khi đăng nhập lần đầu tiên", "Giỏ hàng trống", "Thanh toán bằng thẻ quốc tế bị từ chối"]

    def many(l):
        def lst(start, count, on=None):
            return "".join(frow(i, names[i % len(names)], "signin", "on" if i == on else "", 12 if i == start + 2 else 0, pic=False) for i in range(start, start + count))

        top = section("Frames · 60 of 60", small("search")) + lst(1, 13, 3)
        mid = section("Frames · 60 of 60", small("search")) + lst(27, 13, 33)
        end = section("Frames · 60 of 60", small("search")) + lst(48, 13)
        full = kit.tool_bar("Select", {"Frame": "off", "Insert": ""}, style="position:static;transform:none;display:inline-flex")
        return (sheet(l, [
            ("Top of the list", leftp(top, h=500, over=scrollbar(44, 90))),
            ("Scrolled: pictures give way to icons", leftp(mid, h=500, over=scrollbar(230, 90) + long_tip(LONG, 8, 244))),
            ("End of the list", leftp(end, h=500, over=scrollbar(402, 90))),
            ("At 60 frames the Frame tool is off", box(f'<div style="padding:12px">{full}<div style="margin-top:10px">{note_box("This canvas has 60 frames, the most it can hold. Delete one to add another.", kind="warn")}</div></div>', w=640)),
        ], gap=16))

    b.add("60 frames with long names", many, note="More than 20 frames on a page: the list shows icons instead of pictures and scrolls on its own; pages above and Recently deleted below stay put.", states=[
        ("Frame list", "Scrolling", "More rows than fit", "Only the list scrolls; selecting a frame on the plane scrolls its row into view"),
        ("Frame name", "Cut", "Longer than the row", "A hint with the whole name after 500ms"),
        ("Rows", "Icon instead of picture", "More than 20 frames on the page", "Rows are shorter, so 13 or more show at once"),
        ("Frame tool, Duplicate, adding by drop", "Unavailable", "The canvas has 60 frames", "The sentence above is shown when tried"),
    ])

    def empty(l):
        e = title() + hint("No frames on this page yet.") + sbtn("New frame", "plus")
        sk = title() + "".join(f'<div class="row" style="min-height:40px"><div class="skel" style="width:40px;height:28px"></div><div class="skel" style="width:{w}px"></div></div>' for w in (120, 90, 140))
        ro = section("Frames", small("search")) + "".join(frow(i + 1, n, k, "on" if i == 0 else "", c) for i, (n, k, c) in enumerate(FRAMES[:3]))
        return sheet(l, [("Empty page", leftp(e, h=190)), ("Loading", leftp(sk, h=190)), ("Read only: no drag, rename or delete", leftp(ro, h=190))])

    b.add("Empty, loading, read only", empty, states=[
        ("“New frame”", "Resting", "The page has no frames", "Adds a blank frame in the middle of the view and selects it"),
        ("Frame rows", "Read only", "You may not change this canvas", "Select, search and open comment counts work; order and names cannot change"),
    ])
    return b


# ---------------------------------------------------------------- layers

def eye_lock(hidden=False, locked=False, show=True, st_eye="", st_lock=""):
    if not (show or hidden or locked):
        return ""
    e = small("eye-off" if hidden else "eye", st_eye) if (show or hidden) else '<span style="width:22px"></span>'
    k = small("lock" if locked else "unlock", st_lock) if (show or locked) else '<span style="width:22px"></span>'
    return f'<span class="hstack" style="gap:0">{k}{e}</span>'


def tree(states=None, trails=None, closed=False, names=None, edit=None):
    """The layer tree of the sign-in frame. states and trails are keyed by row number."""
    states, trails, names = states or {}, trails or {}, names or {}
    items = [("Screen", "frame", 0, "chevron-down"), ("Chào mừng trở lại", "text", 1, None), ("Form", "container", 1, "chevron-right" if closed else "chevron-down"),
             ("Email", "input", 2, None), ("Mật khẩu", "input", 2, None), ("Đăng nhập", "button", 2, None), ("Picture", "image", 1, None)]
    out = []
    for i, (n, ic, d, chev) in enumerate(items):
        if closed and i in (3, 4, 5):
            continue
        c = f'<span style="width:14px;display:inline-flex">{icon(chev, 14) if chev else ""}</span>'
        st = states.get(i, "")
        if edit and i in edit:
            out.append(f'<div class="row" style="padding-left:{4 + d * 14}px;gap:6px">{c}{icon(ic, 14)}<div class="field typing" style="height:28px;flex:1;min-width:0;padding:0 8px">'
                       f'<span>{esc(edit[i])}</span><span class="caret"></span></div></div>')
            continue
        out.append(f'<div class="{kit._cls("row", st)}" style="padding-left:{4 + d * 14}px;gap:6px">{c}{icon(ic, 14)}<span class="name">{esc(names.get(i, n))}</span>{trails.get(i, "")}</div>')
    return "".join(out)


def layers_board():
    b = Board("CanvasRedoPanelLayers", "Left panel · layers",
              "Inside a frame the left panel lists what is in it, as a tree. Names, order, hidden and locked belong to the design and are saved with the frame.", order=32)
    t = section("Layers")

    def basic(l):
        nothing = t + hint("Select a frame to see what is in it.")
        empty = t + hint("This frame is empty. Use Insert to add something.")
        return sheet(l, [
            ("No frame selected", leftp(nothing, h=324)),
            ("Empty frame", leftp(empty, h=324)),
            ("Open tree", leftp(t + tree(), h=324)),
            ("“Form” closed", leftp(t + tree(closed=True), h=324)),
            ("Selected (with its parent open)", leftp(t + tree({5: "on"}, {5: eye_lock()}), h=324)),
        ], gap=16)

    b.add("Tree: none, empty, open, closed, selected", basic, states=[
        ("Arrow beside a container", "Open / closed", "Click it, or Left and Right arrows", "Children are shown or hidden in the list only"),
        ("Layer row", "Selected", "Click it, or click the element on the frame", "The element is outlined on the frame; parents open and the row scrolls into view"),
        ("Layer row", "Pointed at", "Pointer over it", "The element is outlined thinly on the frame"),
        ("Name", "Given automatically", "Nobody renamed it", "Its words, else its kind: Text, Button, Container, Picture, Input"),
    ])

    def hide_lock(l):
        return sheet(l, [
            ("Pointed at: Lock and Hide appear", leftp(t + tree({5: "hover"}, {5: eye_lock(st_eye="hover")}), h=324, over=tip("Hide", 190, 196))),
            ("Hidden", leftp(t + tree({1: "hiddenx"}, {1: eye_lock(hidden=True, show=False)}), h=324)),
            ("Hidden, pointed at: Show", leftp(t + tree({1: "hover hiddenx"}, {1: eye_lock(hidden=True)}), h=324, over=tip("Show", 190, 84))),
            ("Locked", leftp(t + tree({6: ""}, {6: eye_lock(locked=True, show=False)}), h=324)),
            ("Locked, pointed at: Unlock", leftp(t + tree({6: "hover"}, {6: eye_lock(locked=True, st_lock="hover")}), h=324, over=tip("Unlock", 150, 224))),
        ], gap=16)

    b.add("Hide, show, Lock and unlock", hide_lock, states=[
        ("Eye", "Hide", "Click it, or Ctrl + Shift + H", "The element disappears from the design, also in Present and exports; the row stays, greyed"),
        ("Eye", "Show", "Click the crossed eye", "The element returns where it was"),
        ("Lock", "Locked", "Click the lock, or Ctrl + Shift + L", "The element cannot be selected or moved on the frame; it can still be selected in this list"),
        ("Lock", "Unlocked", "Click the closed lock", "It can be selected on the frame again"),
    ])

    def rename_drag(l):
        above = t + tree({4: "drop-above", 6: "drag"})
        into = t + tree({2: "drop-into", 6: "drag"})
        moved = t + tree({5: "on"}, names={5: "Picture"}).replace("Picture", "Picture", 1)
        moved = (t + row("Screen", "frame", 0) + row("Chào mừng trở lại", "text", 1) + row("Form", "container", 1) + row("Email", "input", 2) + row("Mật khẩu", "input", 2)
                 + row("Đăng nhập", "button", 2) + row("Picture", "image", 2, "on"))
        bad = t + tree({2: "drag", 3: ""})
        return sheet(l, [
            ("Renaming", leftp(t + tree(edit={2: "Login form"}), h=324)),
            ("Drop line: between two rows", leftp(above, h=324, over=kit.cursor(180, 222, "grab"))),
            ("Drop outline: into a container", leftp(into, h=324, over=kit.cursor(180, 118, "grab"))),
            ("Dropped inside “Form”", leftp(moved, h=324)),
            ("Not allowed: into itself", leftp(bad, h=324, over=tip("A container cannot go inside itself", 4, 150) + kit.cursor(170, 122, "grab"))),
        ], gap=16)

    b.add("Rename, reorder, move into a container", rename_drag, states=[
        ("Layer name", "Typing", "Double click, or F2", "Enter or leaving saves the name in the design; Escape cancels; an empty name returns to the automatic one"),
        ("Layer row", "Over a gap", "Drag between two rows", "An orange line shows the new order; the frame shows the same place"),
        ("Layer row", "Over a container", "Drag onto its row", "The container is outlined; resting 500ms opens it; release puts the element inside, last"),
        ("Layer row", "Not allowed", "Over itself, its own children, or something that cannot hold others", "No mark; release changes nothing"),
        ("Layer row", "Cancelled", "Escape while dragging", "Nothing changes"),
    ])

    def multi(l):
        menu = lambda items: at(kit.menu(items, width=230), 20, 190)
        g = [("Copy", "copy", "Ctrl C"), ("Paste", "copy", "Ctrl V"), ("Duplicate", "copy", "Ctrl D"), None, ("Group", "group", "Ctrl G", "hover"),
             ("Ungroup", "group", "Ctrl ⇧ G", "off"), ("Rename", "text", "F2", "off"), None, ("Delete", "trash", "Del", "danger")]
        ug = [("Copy", "copy", "Ctrl C"), ("Duplicate", "copy", "Ctrl D"), None, ("Group", "group", "Ctrl G", "off"), ("Ungroup", "group", "Ctrl ⇧ G", "hover"),
              ("Rename", "text", "F2"), None, ("Delete", "trash", "Del", "danger")]
        grouped = (t + row("Screen", "frame", 0) + row("Chào mừng trở lại", "text", 1) + row("Form", "container", 1) + row("Group", "group", 2, "on")
                   + row("Email", "input", 3) + row("Mật khẩu", "input", 3) + row("Đăng nhập", "button", 2) + row("Picture", "image", 1))
        many_hidden = t + tree({3: "on hiddenx", 4: "on hiddenx"}, {3: eye_lock(hidden=True, show=False), 4: eye_lock(hidden=True, show=False)})
        return sheet(l, [
            ("Several selected", leftp(t + tree({3: "on", 4: "on"}), h=510)),
            ("Right click: Group", leftp(t + tree({3: "on", 4: "on"}), h=510, over=menu(g)), 260),
            ("Grouped", leftp(grouped, h=510)),
            ("Menu on a group: Ungroup", leftp(grouped, h=510, over=menu(ug)), 260),
            ("Several hidden at once", leftp(many_hidden, h=510)),
        ], gap=16)

    b.add("Several selected, group and ungroup", multi, states=[
        ("Layer rows", "Several selected", "Shift click for a range, Ctrl click for one", "All are outlined on the frame; Properties shows shared values"),
        ("Group", "Available / unavailable", "Two or more with the same parent, or not", "They are wrapped in a new “Group” in the same place; looks do not move"),
        ("Ungroup", "Available / unavailable", "A group is selected, or not", "Its contents return to the parent; the group goes away"),
        ("Delete", "Chosen", "Menu or Del", "Removed from the frame; Undo returns it"),
    ])
    return b


# ---------------------------------------------------------------- recently deleted, rail

def del_row(name, kind, who, when, state="", button=""):
    ic = {"Frame": "frame", "Page": "page"}[kind]
    return (f'<div class="card" style="padding:8px 10px;gap:4px;flex:none;{"background:var(--panel-2);" if state == "hover" else ""}">'
            f'<div class="hstack">{icon(ic, 14)}<strong style="flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">{esc(name)}</strong></div>'
            f'<div class="hstack" style="justify-content:space-between"><span class="hint">{esc(who)} · {esc(when)}</span>{button or sbtn("Restore")}</div></div>')


def deleted_board():
    b = Board("CanvasRedoPanelDeleted", "Left panel · recently deleted and the folded rail",
              "Deleted frames and pages, with who deleted them and when. In a window 1100px or narrower the left panel folds to icons and opens over the plane.", order=33)
    back = f'<div class="hstack" style="height:36px;flex:none">{small("chevron-left")}<strong style="flex:1">Recently deleted</strong>{small("close")}</div>'

    def closed(l):
        foot = lambda n, st: leftp('<div style="height:40px"></div>' + row("Recently deleted", "trash", 0, st, meta=n))
        return sheet(l, [("Resting", foot("2", "")), ("Pointed at", foot("2", "hover")), ("Keyboard focus", foot("2", "focus")), ("Nothing deleted", foot("", ""))])

    b.add("The row at the foot of the panel", closed, states=[
        ("“Recently deleted”", "With a number", "Something on this canvas was deleted", "Opens the list in the left panel"),
        ("“Recently deleted”", "No number", "Nothing is deleted", "Still opens, showing the empty state"),
    ])

    def lists(l):
        items = (del_row("Wrong password (bản cũ)", "Frame", "Minh Tiến", "5 minutes ago", "hover", sbtn("Restore", state="hover"))
                 + del_row("Reset password", "Page", "Lan", "yesterday") + hint("The page comes back with its 4 frames.")
                 + del_row(LONG, "Frame", "Nhóm thiết kế (AI)", "3 days ago"))
        busy = del_row("Wrong password (bản cũ)", "Frame", "Minh Tiến", "5 minutes ago", button=sbtn('Restoring…', state="off")) + del_row("Reset password", "Page", "Lan", "yesterday", button=sbtn("Restore", state="off"))
        empty = hint("Nothing has been deleted. Deleted frames and pages wait here until you bring them back.")
        fail = note_box("Could not restore. Your connection may be down.", [sbtn("Try again")], "danger") + del_row("Reset password", "Page", "Lan", "yesterday")
        return sheet(l, [
            ("List", leftp(back + items, h=380)),
            ("Restoring", leftp(back + busy, h=380)),
            ("Empty", leftp(back + empty, h=380)),
            ("Could not restore", leftp(back + fail, h=380)),
        ], gap=16)

    b.add("The list", lists, states=[
        ("Restore", "Resting", "Click it", "The frame or page returns to its old place with its content, notes, arrows and comments, and is selected"),
        ("Restore", "Old place taken", "Something now sits where it was", "It is put in the nearest free space"),
        ("Restore", "Frame whose page is deleted", "Its page is also in this list", "Its page is brought back with it"),
        ("Restore", "Working", "The request is running", "All Restore buttons are off until it ends"),
        ("Back arrow or cross", "Resting", "Click, or Escape", "Returns to pages and frames"),
    ])

    def full(l):
        items = (note_box("This canvas already has 60 frames. Delete one, then restore this one.", kind="warn")
                 + del_row("Wrong password (bản cũ)", "Frame", "Minh Tiến", "5 minutes ago", button=sbtn("Restore", state="off"))
                 + del_row("Reset password", "Page", "Lan", "yesterday", button=sbtn("Restore", state="off")) + hint("This page holds 4 frames: it needs 4 free places."))
        pages = (note_box("This canvas already has 10 pages. Delete one, then restore this one.", kind="warn")
                 + del_row("Reset password", "Page", "Lan", "yesterday", button=sbtn("Restore", state="off")))
        toast = box(kit.toast("“Wrong password (bản cũ)” is back", "Show it", bottom=16), w=420, h=80, style="background:var(--plane)")
        return sheet(l, [("Canvas already has 60 frames", leftp(back + items, h=340)), ("Canvas already has 10 pages", leftp(back + pages, h=340)), ("Restored", toast)])

    b.add("Restore when the canvas is full", full, states=[
        ("Restore", "Unavailable: frames", "60 frames, or a page with more frames than the free places", "The sentence says what to do; nothing changes"),
        ("Restore", "Unavailable: pages", "10 pages", "The same, for pages"),
        ("Message", "Restored", "A restore worked", "“Show it” moves the plane to it"),
    ])

    def rail(l):
        def railcol(on="", st="on"):
            return '<div class="left rail" style="border-right:1px solid var(--border)">' + "".join(
                btn(ic=i, variant="ghost", state=(st if i == on else "")) for i in ("page", "frame", "layers", "trash")) + "</div>"

        def win(on, fly, over="", st="on"):
            planeh = ('<div class="plane">' + kit.frame(204, 46, 190, 260, kit.signin(), "Sign in", "390 × 844", 0.5) + "</div>")
            f = (f'<div style="position:absolute;left:62px;top:8px;width:232px;height:324px;box-shadow:var(--shadow);border-radius:var(--radius-m);z-index:5">'
                 f'<div class="left" style="height:324px;width:232px;border:1px solid var(--border);border-radius:var(--radius-m)">{fly}</div></div>') if fly else ""
            return box(f'<div style="display:flex;height:340px">{railcol(on, st)}{planeh}</div>{f}{over}', w=470)

        fr = section("Frames", small("search")) + "".join(frow(i + 1, n, k, "on" if i == 0 else "", c) for i, (n, k, c) in enumerate(FRAMES[:5]))
        pg = section("Pages", plus_btn()) + "".join(row(n, "page", 0, s) for n, s in PAGES)
        ly = section("Layers") + tree({5: "on"})
        dl = f'<div class="hstack" style="height:36px"><strong style="flex:1">Recently deleted</strong>{small("close")}</div>' + del_row("Wrong password (bản cũ)", "Frame", "Minh Tiến", "5 min ago")
        return sheet(l, [
            ("Folded, pointed at an icon", win("frame", "", tip("Frames", 56, 52) + kit.cursor(30, 58), "hover")),
            ("Keyboard focus", win("page", "", tip("Pages", 56, 14), "focus")),
            ("Pages open", win("page", pg)), ("Frames open", win("frame", fr)),
            ("Layers open", win("layers", ly)), ("Recently deleted open", win("trash", dl)),
        ], w=1000, gap=20)

    b.add("Folded rail and its fly-out panel", rail, states=[
        ("Rail icon", "Pointed at or focus", "Pointer or Tab", "The name shows after 500ms"),
        ("Fly-out", "Open", "Click an icon, or Enter on it", "The list opens over the plane; the plane does not resize; focus goes into the list"),
        ("Fly-out", "Closed", "Escape, a click outside, or the same icon again", "Focus returns to the icon"),
        ("Fly-out", "Switched", "Click another icon", "It shows that list"),
        ("Fly-out", "While dragging a row", "A drag started inside it", "Stays open until the drag ends"),
    ])
    return b


# ---------------------------------------------------------------- properties

def position(x="40", y="240", free=False, mixed=False):
    m = "mixed" if mixed else ""
    return group("Position", two(num("X", x, m), num("Y", y, m)) + toggle("Move freely", free)
                 + (hint("It stays near the left, centre or right as the screen gets narrower.") if free else ""))


def size(w="280", h="46", wm="Fill", hm="Fixed", m=""):
    return group("Size", two(num("Width", w, m), num("Height", h, m)) + two(select(wm, m, "Width is"), select(hm, m, "Height is")))


def spacing(inner="12", outer="0", m=""):
    return group("Spacing", two(num("Inside, sides", inner, m), num("Inside, top", inner, m)) + two(num("Outside, sides", outer, m), num("Outside, top", outer, m)))


def align_pad(on=4):
    cells = "".join(f'<span style="width:22px;height:18px;display:flex;align-items:center;justify-content:center;border-radius:4px;{"background:var(--accent-soft);" if i == on else ""}">'
                    f'<i style="width:{10 if i == on else 4}px;height:{6 if i == on else 4}px;border-radius:2px;background:var(--{"accent" if i == on else "text-muted"})"></i></span>' for i in range(9))
    pad = f'<div style="display:grid;grid-template-columns:repeat(3,22px);gap:2px;border:1px solid var(--border);border-radius:var(--radius-s);padding:4px;width:80px">{cells}</div>'
    return f'<div class="label">Alignment{pad}</div>'


def auto_layout(direction=0, gap="12", pad="16", on=True):
    if not on:
        return group("Auto layout", toggle("Arrange the contents", False) + hint("Contents stay where they are."))
    return group("Auto layout", toggle("Arrange the contents", True) + seg(["Down", "Across", "Wrap"], direction, "Direction")
                 + two(num("Gap", gap), num("Padding", pad)) + align_pad())


def fill(value="#e2793d", name="Accent"):
    return group("Fill", colour(None, value, name))


def border(on=True, m=""):
    if not on:
        return group("Border", "", False, small("plus"))
    return group("Border", colour("Colour", "#c9d1cb", "Line", m) + two(num("Width", "1", m), select("Solid", m, "Style")))


def radius(v="8", m=""):
    return group("Corner radius", two(num("All corners", v, m), sbtn("Each corner")))


def shadow(v="None"):
    return group("Shadow", select(v, "", None))


def text_group(sizev="15", weight="Bold", style="Button label", col=("#1c2620", "Text"), align=1, m=""):
    return group("Text", select(style, "mixed" if style == "Mixed" else m, "Text style") + select("Plus Jakarta Sans", m, "Font") + two(num("Size", sizev, "mixed" if sizev == "Mixed" else m), select(weight, m, "Weight"))
                 + two(num("Line height", "1.4", m), num("Letter spacing", "0", m)) + colour("Colour", col[0], col[1], m)
                 + seg([("i", "align-left"), ("i", "align-center"), ("i", "align-right")], align, "Align"))


def link_row(value="Nothing", state=""):
    return group("When clicked", select(value, state, "Go to frame"))


def advanced(opened=False, state=""):
    inner = (field("kb-login-button", "", "Element name in the code") + select("button", "", "Kind of element")
             + field("letter-spacing: .02em", "", "Extra CSS") + sbtn("Open code view", "frame")) if opened else ""
    return group("Advanced", inner, opened, state=state)


def props_nothing():
    return (head("Nothing selected", "", "select") + hint("Click a frame or something inside it to change it.")
            + group("This page", colour("Plane colour follows the look", "#cfd3c8", "Automatic", "off")
                    + sbtn("Keyboard shortcuts", "keyboard")))


def props_frame(menu_open=False):
    return (head("Sign in", "Frame", "frame") + field("Sign in", "", "Name") + group("Position", two(num("X", "40"), num("Y", "44")))
            + group("Size", select("Phone · 390 × 844", "focus" if menu_open else "", "Screen size") + two(num("Width", "390"), num("Height", "844")) + sbtn("Fit height to content"))
            + auto_layout(0, "12", "40") + fill("#ffffff", "Surface") + text_group("14", "Regular", "Body", ("#1c2620", "Text"), 0)
            + group("Frame", sbtn("Earlier versions of this frame", "history") + sbtn("Replace content…", "upload")) + advanced())


def props_text():
    return (head("Chào mừng trở lại", "Text", "text") + position("40", "52") + size("280", "34", "Fill", "Fit content") + spacing("0", "0")
            + fill("transparent", "No fill") + border(False) + radius("0") + shadow() + text_group("25", "Extra bold", "Heading", ("#1c2620", "Text"), 1) + link_row() + advanced())


def props_button(opened=False):
    return (head("Đăng nhập", "Button", "button") + field("Đăng nhập", "", "Words") + position() + size() + spacing() + fill() + border(False) + radius("8")
            + shadow() + text_group() + link_row("Trang chủ") + advanced(opened))


def props_container():
    return (head("Form", "Container", "container") + position("40", "112") + size("280", "174", "Fill", "Fit content") + spacing("16", "0") + auto_layout()
            + fill("#ffffff", "Surface") + border() + radius("12") + shadow("Soft") + advanced())


def props_image():
    prev = ('<div style="height:96px;border-radius:8px;background:linear-gradient(#dfe7e1,#c4d3c8);display:flex;align-items:center;justify-content:center;color:#3f4b45">'
            + icon("image", 28) + "</div>")
    return (head("Picture", "Image", "image") + prev + sbtn("Replace picture…", "upload") + field("Logo của cửa hàng", "", "Description (read aloud)")
            + select("Cover", "", "Fit") + position("110", "312") + size("140", "90", "Fixed", "Fixed") + spacing("0", "0") + border(False) + radius("10") + shadow() + link_row() + advanced())


def props_input():
    return (head("Email", "Input", "input") + field("Email", "", "Label") + field("ban@example.com", "", "Hint inside the box") + select("Email", "", "Kind of answer")
            + toggle("Must be filled in", True) + seg(["Ready", "Pointed at", "Error", "Off"], 0, "Show state")
            + position("40", "112") + size("280", "44") + spacing("12", "0") + fill("#ffffff", "Surface") + border() + radius("8") + text_group("14", "Regular", "Body", ("#56655b", "Muted"), 0) + advanced())


def props_multi():
    al = seg([("i", "align-left"), ("i", "align-center"), ("i", "align-right")], -1, "Align left, centre, right")
    al2 = seg(["Top", "Middle", "Bottom"], -1, "Align up and down")
    dist = two(sbtn("Space across", "distribute"), sbtn("Space down", "distribute"))
    return (head("3 elements", "Several", "group") + group("Arrange", al + al2 + '<div class="label">Make the gaps equal</div>' + dist + two(sbtn("Group", "group"), sbtn("Duplicate", "copy")))
            + position("Mixed", "240", mixed=False).replace('class="field"', 'class="field mixed"', 1) + size("Mixed", "46", "Mixed", "Fixed", "").replace(">Mixed<", "><i>Mixed</i><")
            + spacing("12", "0") + fill_mixed() + border(True, "") + radius("8") + text_group("Mixed", "Bold", "Mixed", ("#1c2620", "Text"), -1) + advanced())


def fill_mixed():
    return group("Fill", colour(None, "conic-gradient(#e2793d 0 33%,#2e6f40 0 66%,#c9d1cb 0)", "Mixed", "mixed"))


def props_board_a():
    b = Board("CanvasRedoPanelProps", "Right panel · Properties (nothing, frame, text, button, container)",
              "What the Properties tab shows for each kind of selection. Panels are drawn at full length; in the window the tab row stays and the groups scroll. "
              "Every change shows on the frame at once and can be undone.", order=34)

    def a(l):
        return sheet(l, [("Nothing selected", rightp(props_nothing())), ("A frame selected", rightp(props_frame())), ("A text selected", rightp(props_text()))], w=940, gap=16)

    b.add("Nothing, a frame, a text", a, states=[
        ("Properties tab", "Nothing selected", "Click empty plane, or Escape", "Shows the hint and settings of the page"),
        ("Properties tab", "Frame selected", "Click a frame or its row", "Name, place, size and the frame's own settings"),
        ("Screen size", "Menu open", "Click it", "Desktop, Laptop, Wide, Tablet, Phone, Custom; the frame takes that size at once"),
        ("Width, Height of a frame", "Out of range", "A width under 320 or over 1920", "The nearest allowed value is used and shown"),
        ("Text selected", "Resting", "Click a text once", "Double click edits the words on the frame"),
        ("Number field", "Arrows", "Up or Down in the field; with Shift", "Changes by 1; by 10"),
    ])

    def c(l):
        return sheet(l, [("A button selected", rightp(props_button())), ("A container selected", rightp(props_container()))], w=640, gap=16)

    b.add("A button, a container", c, states=[
        ("Words", "Typing", "Type in the field", "The button's words change as you type; one undo step"),
        ("Move freely", "Off / on", "Click the switch", "Off: it follows its container. On: X and Y place it anywhere"),
        ("Width is, Height is", "Fixed, Fill, Fit content", "Choose in the list", "Fill takes the room of the container; Fit content follows what is inside"),
        ("Arrange the contents", "Off / on", "Click the switch on a container or frame", "On: contents line up with the direction, gap, padding and alignment below"),
        ("Alignment", "One of nine", "Click a dot, or arrows", "Contents move to that side or the middle"),
        ("Each corner", "Open", "Click it", "Four fields, one per corner"),
        ("Value that does not apply", "Not shown", "The element cannot use it", "The group is left out, so no control does nothing"),
    ])
    return b


def props_board_b():
    b = Board("CanvasRedoPanelPropsMore", "Right panel · Properties (image, input, several)",
              "A picture, an input box, and several things at once.", order=35)

    def a(l):
        return sheet(l, [("An image selected", rightp(props_image())), ("An input selected", rightp(props_input())), ("3 elements selected", rightp(props_multi()))], w=940, gap=16)

    b.add("Image, input, several elements", a, states=[
        ("Replace picture…", "Resting", "Click", "A file window; the new picture takes the same place and size"),
        ("Replace picture…", "Too big", "The file is over the limit", "“This picture is too big. Use one under 5 MB.” and nothing changes"),
        ("Show state", "Ready, Pointed at, Error, Off", "Choose one", "The frame shows the input that way while it is selected"),
        ("Field", "Mixed", "The selected elements differ", "Typing or choosing sets all of them in one undo step"),
        ("Align buttons", "Resting", "Click one", "The elements line up within 1px; one undo step"),
        ("Space across, Space down", "Available", "3 or more selected", "Gaps become equal within 1px; the first and last stay"),
        ("Space across, Space down", "Unavailable", "Fewer than 3 selected", "Greyed; the hint says “Select 3 or more”"),
        ("Words, Description", "Not shown", "Several selected", "One-element fields are left out"),
    ])

    def groups(l):
        cell = lambda inner, h=None: rightp(inner, h=h)
        closed = "".join(group(n, "", False) for n in ("Position", "Size", "Spacing", "Auto layout", "Fill", "Border", "Corner radius", "Shadow", "Text")) + advanced()
        hov = group("Position", "", False, state="hover") + group("Size", "", False, state="focus") + size().replace("Size", "Spacing", 1)
        fields = group("Size", two(num("Width", "280", "hover"), num("Height", "46", "focus")) + two(num("Width", "32", "typing"), num("Height", "abc", "bad"))
                       + '<div class="err">Type a number, such as 46.</div>' + two(num("Width", "—", "off"), num("Height", "Mixed", "mixed")))
        return sheet(l, [
            ("All groups closed", cell(closed, 530)),
            ("Group heading: pointed at, focus", cell(hov, 530)),
            ("Field states", cell(fields, 530)),
            ("“Advanced” open", cell(advanced(True), 530)),
        ], w=1240, gap=16)

    b.add("Groups and fields: closed, open, focus, errors", groups, states=[
        ("Group heading", "Open / closed", "Click, Enter or Space", "The choice is remembered for that group on this computer"),
        ("“Advanced”", "Closed (first time)", "Nobody opened it", "Technical settings are hidden"),
        ("“Advanced”", "Open", "Click its heading", "Shows the name in the code, kind of element, extra CSS and the code view"),
        ("Field", "Not accepted", "Text that is not a usable value", "Old value stays; the sentence under it says what to type"),
        ("Field", "Unavailable", "The value is set by the container", "The hint says why, for example “Set by auto layout”"),
    ])
    return b


# ---------------------------------------------------------------- colour, shared values, overrides, links

SWATCHES = [("#e2793d", "Accent"), ("#2e6f40", "Primary"), ("#1c2620", "Text"), ("#56655b", "Muted"), ("#ffffff", "Surface"), ("#c9d1cb", "Line")]


def picker(state="shared"):
    sw = "".join(f'<span class="swatch {"on" if state == "shared" and n == "Accent" else ""}" style="background:{c}"></span>' for c, n in SWATCHES)
    hue = "#e2793d" if state != "custom" else "#7a3db8"
    square = (f'<div style="position:relative;height:110px;border-radius:8px;background:linear-gradient(to top,#000000,rgba(0,0,0,0)),linear-gradient(to right,#ffffff,{hue})">'
              '<i style="position:absolute;left:170px;top:20px;width:12px;height:12px;border-radius:50%;border:2px solid #ffffff;box-shadow:0 0 0 1px #000000"></i></div>')
    slider = lambda bg, x: (f'<div style="position:relative;height:10px;border-radius:5px;background:{bg}"><i style="position:absolute;left:{x}px;top:-2px;width:14px;height:14px;'
                            f'border-radius:50%;background:#ffffff;border:2px solid #1c2620"></i></div>')
    value = {"shared": "#E2793D", "custom": "#7A3DB8", "bad": "#12G", "none": "No fill"}[state]
    inner = ('<div class="label">Shared colours</div>' + f'<div style="display:flex;gap:10px;flex-wrap:wrap;padding:4px">{sw}</div>'
             + hint({"shared": "Accent · used 6 times", "custom": "Your own colour", "bad": "Your own colour", "none": "Nothing is painted"}[state])
             + square + slider("linear-gradient(to right,red,#ff0,#0f0,#0ff,#00f,#f0f,red)", 40 if state != "custom" else 190)
             + slider(f"linear-gradient(to right,rgba(0,0,0,0),{hue})", 220)
             + two(field(value, "bad" if state == "bad" else ("typing" if state == "custom" else ""), "Colour number"), field("100%", "", "Opacity"))
             + ('<div class="err">Use a colour number such as #E2793D.</div>' if state == "bad" else "")
             + two(sbtn("No fill", state="on" if state == "none" else ""), sbtn("Add to shared", "plus", state="off" if state in ("shared", "none", "bad") else "")))
    return f'<div class="card" style="width:264px;box-shadow:var(--shadow)">{inner}</div>'


BTNS = [(30, 56), (190, 56), (350, 56), (30, 128), (190, 128), (350, 128)]


def six(highlight, colour_="#e2793d", chosen=0):
    out = []
    for i, (x, y) in enumerate(BTNS):
        c = colour_ if (highlight == "changed" or (highlight == "one" and i == chosen)) else "#e2793d"
        out.append(f'<div style="position:absolute;left:{x}px;top:{y}px;width:130px;height:38px;border-radius:8px;background:{c};color:{"#1c1005" if c == "#e2793d" else "#ffffff"};display:flex;align-items:center;'
                   f'justify-content:center;font-weight:700;font-size:13px">{["Đăng nhập", "Đăng ký", "Gửi lại", "Tiếp tục", "Lưu", "Mua ngay"][i]}</div>')
    frame = kit.frame(16, 30, 512, 210, "".join(out), "Buttons", "820 × 340")
    marks = ""
    for i, (x, y) in enumerate(BTNS):
        x, y = x + 16, y + 30
        if highlight == "all":
            marks += f'<div style="position:absolute;left:{x - 4}px;top:{y - 4}px;width:138px;height:46px;border:2px dashed var(--select);box-shadow:0 0 0 2px var(--select-halo);border-radius:10px"></div>'
        if i == chosen:
            marks += kit.sel_box(x, y, 130, 38)
    return f'<div class="plane" style="width:544px;height:260px;border-radius:var(--radius-m);flex:none">{frame}{marks}</div>'


def style_board():
    b = Board("CanvasRedoPanelStyle", "Right panel · colours, shared values, overrides and links",
              "Picking a colour, changing one thing or all that share a value, a value the frame overrides, and linking to another frame.", order=36)

    def pick(l):
        closed = rightp(fill("#e2793d", "Accent") + group("Fill", colour(None, "#e2793d", "Accent", "hover")) + group("Fill", colour(None, "#e2793d", "Accent", "focus")), h=480)
        return sheet(l, [("Field: resting, pointed at, focus", closed), ("Shared colour chosen", picker("shared")), ("Your own colour", picker("custom")),
                         ("Not a colour", picker("bad")), ("No fill", picker("none"))], w=1210, gap=16)

    b.add("Colour picker with shared colours", pick, states=[
        ("Colour field", "Open", "Click it, or Enter", "The picker opens beside the panel; Escape or a click outside closes it"),
        ("Shared colour", "Chosen", "Click a circle", "The element follows that shared colour from now on"),
        ("Own colour", "Picking", "Drag in the square or sliders", "The frame changes while dragging; release is one undo step"),
        ("Colour number", "Not a colour", "Letters outside 0 to F", "Old colour stays and the sentence is shown"),
        ("“Add to shared”", "Available", "Your own colour", "Asks for a name, then adds it to Shared styles"),
        ("Circle", "Pointed at", "Pointer over it", "Its name shows after 500ms"),
    ])

    def all_(l):
        card = lambda st: note_box("This colour comes from the shared colour “Accent”. 6 elements use it.",
                                   [sbtn("Change all 6 like this", state=st)])
        base = lambda c, n, extra: rightp(head("Đăng nhập", "Button", "button") + group("Fill", colour(None, c, n) + extra) + radius("8"), h=300)
        pair = lambda hl, panel, over="", col="#e2793d": f'<div style="display:flex;gap:12px;position:relative">{six(hl, col)}{panel}{over}</div>'
        return sheet(l, [
            ("1 · You change the colour: only this button changes", pair("one", base("#2e6f40", "Primary", card("")), col="#2e6f40")),
            ("2 · Pointed at “Change all 6 like this”: the 6 are marked first", pair("all", base("#2e6f40", "Primary", card("hover")), kit.cursor(660, 216), "#e2793d")),
            ("3 · Clicked: all 6 change", pair("changed", base("#2e6f40", "Primary", hint("6 elements changed.") + sbtn("Undo", "undo")), col="#2e6f40")),
        ], w=900, gap=16)

    b.add("“Change all 6 like this”", all_, note="Default: a change touches the selected element only. In picture 2 the other five show as they are now; the dashed outlines mark what the button would change.", states=[
        ("Card", "Shown", "The value you changed comes from a shared style used by 2 or more elements", "Offers the real count"),
        ("“Change all 6 like this”", "Pointed at or focus", "Pointer or Tab", "All 6 are marked, including those on other frames, which the card names (“and 2 on other frames”)"),
        ("“Change all 6 like this”", "Clicked", "Click", "The shared value changes; all 6 follow; one Undo restores all"),
        ("Card", "Gone", "You select something else", "Only the one element keeps your change"),
    ])

    def override(l):
        warn = group("Fill", colour(None, "#2e6f40", "Primary") + note_box("This frame's own style overrides this.", [sbtn("Use my value")], "warn"))
        hov = group("Fill", colour(None, "#2e6f40", "Primary") + note_box("This frame's own style overrides this.", [sbtn("Use my value", state="focus")], "warn"))
        used = group("Fill", colour(None, "#2e6f40", "Primary") + hint("Your value is used.") + sbtn("Undo", "undo"))
        fail = group("Fill", colour(None, "#2e6f40", "Primary") + note_box("Your value cannot be used here. Change it in the code view, under “Advanced”.", kind="danger"))
        return sheet(l, [("The frame wins", rightp(warn, h=250)), ("Button focused", rightp(hov, h=250)), ("After “Use my value”", rightp(used, h=250)), ("It still cannot win", rightp(fail, h=250))], w=1240, gap=16)

    b.add("A value the frame overrides", override, states=[
        ("Notice", "Shown", "You set a value and the frame still shows another", "Says why nothing changed"),
        ("“Use my value”", "Clicked", "Click or Enter", "Your value is applied to this element so that it wins; Undo restores"),
        ("Notice", "Cannot be applied", "The frame forces its own value", "A plain sentence; nothing else changes"),
    ])

    def links(l):
        opts = [("Nothing", None, "", ""), None, ("Trang chủ", "frame", "", "on"), ("Wrong password", "frame", "", "hover"), ("Sign in (this frame)", "frame", "", "off"),
                ("Reset password › Nhập email", "frame")]
        lost = group("When clicked", select("Deleted frame", "bad", "Go to frame") + '<div class="err">That frame was deleted. Pick another, or restore it.</div>' + sbtn("Restore it", "undo"))
        return sheet(l, [
            ("No link", rightp(link_row(), h=300)),
            ("Choosing", rightp(link_row("Trang chủ", "focus"), h=300, over=at(kit.menu(opts, width=264), 12, 144))),
            ("Linked", rightp(link_row("Trang chủ") + sbtn("Show that frame", "arrow"), h=300)),
            ("Target deleted", rightp(lost, h=300)),
        ], w=1240, gap=16)

    b.add("Link to a frame", links, states=[
        ("Go to frame", "Nothing", "No link set", "A click in Present does nothing"),
        ("Go to frame", "List open", "Click it", "Frames of all pages, grouped by page; the frame you are in cannot be picked"),
        ("Go to frame", "Chosen", "Pick a frame", "In Present a click goes there; one undo step"),
        ("Go to frame", "Target deleted", "The linked frame is in Recently deleted", "The link is kept; in Present a plain message says the frame is gone"),
    ])
    return b


# ---------------------------------------------------------------- comments

def person(name, ai=False):
    ini = "AI" if ai else "".join(w[0] for w in name.split()[:2]).upper()
    st = "background:var(--info-soft);color:var(--info-text);" if ai else ""
    return f'<span class="avatar" style="{st}">{ini}</span>'


def pin_dot(n, state="", ai=False):
    bg = "var(--text-muted)" if state == "resolved" else "var(--comment)"
    fg = "var(--panel)" if state == "resolved" else "var(--on-comment)"
    return f'<span class="pin" style="position:static;flex:none;width:24px;height:24px;background:{bg};color:{fg}">{icon("check", 12) if state == "resolved" else n}</span>'


def msg(name, when, text, ai=False, mine=False, extra=""):
    tools = f'<div class="hstack" style="gap:2px">{sbtn("Edit", variant="ghost")}{sbtn("Delete", variant="ghost")}</div>' if mine else ""
    chip = '<span style="font-size:10px;font-weight:800;border-radius:4px;padding:0 5px;background:var(--info-soft);color:var(--info-text)">AI</span>' if ai else ""
    return (f'<div style="display:flex;gap:8px">{person(name, ai)}<div style="flex:1;min-width:0;display:flex;flex-direction:column;gap:2px">'
            f'<div class="hstack" style="gap:6px"><strong style="font-size:var(--text-s)">{esc(name)}</strong>{chip}<span class="hint">{esc(when)}</span></div>'
            f'<div style="font-size:13px;line-height:1.5">{text}</div>{extra}{tools}</div></div>')


def thread(n, frame, body, state="", where="Pin"):
    cls = "card on" if state == "on" else "card"
    extra = "background:var(--panel-2);" if state == "hover" else ""
    if state == "focus":
        extra = "outline:2px solid var(--focus);outline-offset:2px;"
    res = '<span class="hint" style="font-weight:700">Resolved</span>' if state == "resolved" else ""
    return (f'<div class="{cls}" style="flex:none;{extra}"><div class="hstack">{pin_dot(n, "resolved" if state == "resolved" else "")}'
            f'<span style="flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-weight:700;font-size:var(--text-s)">{esc(frame)}</span>'
            f'<span class="hint">{esc(where)}</span>{res}</div>{body}</div>')


def chips(on=("Open",), hover=""):
    out = []
    for n in ("Open", "Resolved", "This frame", "Mine", "Written by AI"):
        css = "background:var(--accent-soft);border-color:var(--accent);font-weight:700;" if n in on else ("background:var(--panel-2);" if n == hover else "")
        out.append(f'<span style="border:1px solid var(--border);border-radius:999px;padding:3px 10px;font-size:var(--text-s);{css}">{n}</span>')
    return f'<div style="display:flex;flex-wrap:wrap;gap:6px;flex:none">{"".join(out)}</div>'


T1 = msg("Lan", "2 hours ago", "Nút “Đăng nhập” nên đậm hơn một chút.") + '<div class="hint">2 replies</div>'
T2 = msg("Nhóm thiết kế", "yesterday", "The error message has no contrast on phones.", ai=True)


def comments_board():
    b = Board("CanvasRedoPanelComments", "Right panel · Comments",
              "Threads of the whole canvas, newest first. A thread is tied to a spot on a frame or on the plane, shown by a numbered pin.", order=37)

    def lists(l):
        base = chips() + thread(3, "Sign in", T1) + thread(2, "Wrong password", T2, where="Frame")
        hov = chips(hover="Mine") + thread(3, "Sign in", T1, "hover") + thread(2, "Wrong password", T2, "focus", "Frame")
        filt = chips(("Open", "This frame")) + hint("1 comment on “Sign in”.") + thread(3, "Sign in", T1)
        res = chips(("Resolved",)) + thread(1, "Sign in", msg("Minh Tiến", "3 days ago", "Đổi tiêu đề cho ngắn hơn."), "resolved") + sbtn("Reopen")
        return sheet(l, [("Open comments", rightp(base, "Comments", 440, 2)), ("Pointed at, keyboard focus", rightp(hov, "Comments", 440, 2)),
                         ("Filtered: this frame", rightp(filt, "Comments", 440, 2)), ("Filter: resolved, with Reopen", rightp(res, "Comments", 440, 2))], w=1240, gap=16)

    b.add("List and filters", lists, states=[
        ("Comments tab", "With a number", "There are open comments", "The number is the open ones on this page"),
        ("Thread card", "Clicked", "Click or Enter", "Opens the thread; the plane moves to its pin, switching page if needed"),
        ("Open, Resolved", "One is always on", "Click the other", "The list swaps"),
        ("This frame, Mine, Written by AI", "On / off", "Click", "Narrows the list further; several can be on"),
        ("This frame", "Unavailable", "No frame is selected", "Greyed; the hint says “Select a frame”"),
        ("Reopen", "Resting", "On a resolved thread", "It is open again and its pin returns"),
    ])

    def opened(l):
        back = lambda: f'<div class="hstack" style="flex:none">{sbtn("All comments", "chevron-left", "ghost")}<span style="flex:1"></span>{small("more")}</div>'
        msgs = (msg("Lan", "2 hours ago", "Nút “Đăng nhập” nên đậm hơn một chút.")
                + msg("Minh Tiến", "1 hour ago (edited)", "Đồng ý. Mình thử màu Primary.", mine=True)
                + msg("Nhóm thiết kế", "40 minutes ago", "I made a darker version on a new frame.", ai=True))
        o = back() + thread(3, "Sign in", msgs, "on") + field("Write a reply…", "") + two(sbtn("Resolve", "check"), sbtn("Create ticket", "plus")) + sbtn("Copy link", "link")
        longtext = ("Mình xem trên điện thoại cũ thì tiêu đề bị xuống hai dòng, ô mật khẩu sát mép, ảnh bị cắt mất một nửa… " * 2
                    + '<div style="margin-top:6px;height:56px;border-radius:8px;background:linear-gradient(#dfe7e1,#c4d3c8);display:flex;align-items:center;justify-content:center;color:#3f4b45">' + icon("image", 22) + "</div>")
        lo = back() + thread(3, "Sign in", msg("Lan", "2 hours ago", longtext, extra=sbtn("Show more", variant="ghost")), "on") + field("Write a reply…", "focus")
        wait = back() + thread(3, "Sign in", msg("Minh Tiến", "just now", "<b>@Nhóm thiết kế</b> thử màu đậm hơn nhé.", mine=True)
                               + '<div class="hint">Sent to Nhóm thiết kế</div><div class="hstack"><span class="spinner"></span><span class="hint">Nhóm thiết kế received it · waiting for a reply…</span></div>', "on") + field("Write a reply…")
        nosend = back() + thread(3, "Sign in", msg("Minh Tiến", "just now", "<b>@Nhóm kiểm thử</b> xem giúp.", mine=True)
                                 + '<div class="err">Not sent to Nhóm kiểm thử: the team is paused.</div>', "on") + field("Write a reply…")
        return sheet(l, [("Open thread", rightp(o, "Comments", 600)), ("Long comment with a picture", rightp(lo, "Comments", 600)),
                         ("An AI team was mentioned", rightp(wait, "Comments", 600)), ("It could not be sent", rightp(nosend, "Comments", 600))], w=1240, gap=16)

    b.add("An open thread", opened, states=[
        ("“All comments” or Escape", "Resting", "Click", "Back to the list at the same scroll place"),
        ("Edit, Delete", "Shown", "Your own comment; Delete only on the first one", "Edit turns the text into a field; Delete removes the thread after “Delete this thread?” with “Delete” and “Cancel”"),
        ("Show more", "Shown", "Over 8 lines", "The whole comment shows; a picture opens large and Escape closes it"),
        ("Create ticket", "Resting", "Click", "A ticket with the comment and a link to the frame; message “Ticket created”"),
        ("Copy link", "Resting", "Click", "Link to the frame copied; message “Link copied”"),
        ("AI team line", "Waiting", "A mentioned team has the comment", "Replaced by its reply under its own name; an AI never resolves a person's thread"),
    ])

    def writing(l):
        base = thread(3, "Sign in", msg("Lan", "2 hours ago", "Nút “Đăng nhập” nên đậm hơn."), "on")
        comp = lambda text, st, send, muted=False: text_area(text, st, muted=muted) + f'<div class="hstack" style="justify-content:flex-end">{sbtn("Cancel")}{send}</div>'
        empty = base + comp("Write a reply…", "typing", sbtn("Reply", variant="primary", state="off"), True)
        typing = base + comp("Đồng ý, mình thử ngay.", "typing", sbtn("Reply", variant="primary"))
        at_ = base + comp("Hỏi thử @nh", "typing", sbtn("Reply", variant="primary"))
        mlist = (f'<div class="menu static" style="min-width:0;flex:none"><div class="mi on">{person("AI", True)}<span>Nhóm thiết kế</span><span class="k">AI team</span></div>'
                 f'<div class="mi">{person("AI", True)}<span>Nhóm kiểm thử</span><span class="k">AI team</span></div>'
                 f'<div class="mi">{person("Nhật Hạ")}<span>Nhật Hạ</span></div></div>')
        links = hint("Type [[ for a Docs page, # for a ticket. Paste a picture to attach it.")
        failed = base + comp("Đồng ý, mình thử ngay.", "", sbtn("Reply", variant="primary")) + note_box("Your reply was not sent. It is kept here.", [sbtn("Try again")], "danger")
        return sheet(l, [("Reply box, empty", rightp(empty + links, "Comments", 450)), ("Typing", rightp(typing, "Comments", 450)),
                         ("Mention list", rightp(at_ + mlist, "Comments", 450)), ("Not sent", rightp(failed, "Comments", 450))], w=1240, gap=16)

    b.add("Writing a reply and mentions", writing, states=[
        ("Reply", "Unavailable", "The box is empty", "Cannot be sent"),
        ("Reply", "Available", "There is text or a picture", "Enter sends; Shift + Enter makes a new line"),
        ("Mention list", "Open", "Type @", "Arrows move, Enter or Tab inserts, Escape closes only the list"),
        ("Cancel or Escape", "Resting", "With the list closed", "The box closes; the text is kept until the canvas closes"),
        ("Reply", "Sending / failed", "No connection", "A spinner; on failure the text stays with “Try again”"),
    ])

    def other(l):
        none = chips() + hint("No comments yet. Press C, then click a spot on a frame.") + sbtn("Add a comment", "chat")
        nomatch = chips(("Open", "Mine")) + hint("No comments match these filters.") + sbtn("Show all open comments")
        allres = chips() + hint("Everything is resolved.") + sbtn("Show resolved")
        resolved = chips() + thread(2, "Wrong password", T2, where="Frame")
        sk = chips() + "".join('<div class="card"><div class="skel" style="width:150px"></div><div class="skel" style="width:220px"></div><div class="skel" style="width:90px"></div></div>' for _ in range(2))
        toast = at(f'<div class="toast" style="position:static;transform:none;gap:8px">Comment resolved{btn("Undo")}</div>', 24, 270)
        return sheet(l, [("No comments at all", rightp(none, "Comments", 340)), ("Filters match nothing", rightp(nomatch, "Comments", 340)),
                         ("All resolved", rightp(allres, "Comments", 340)), ("Just resolved", rightp(resolved, "Comments", 340, 1, toast)),
                         ("Loading", rightp(sk, "Comments", 340))], w=1240, gap=16)

    b.add("Empty, resolved just now, loading", other, states=[
        ("Resolve", "Clicked", "Resolve a thread", "It leaves the open list, its pin goes, and “Undo” shows for 6 seconds"),
        ("“Add a comment”", "Resting", "No comments", "Switches to the Comment tool"),
        ("Comments", "Read only", "You may only view this canvas", "You can read and add comments; editing tools are not shown"),
    ])

    def pins(l):
        fr = kit.frame(20, 40, 270, 330, kit.signin(), "Sign in", "390 × 844", 0.75)
        preview = ('<div class="card" style="position:absolute;left:298px;top:150px;width:230px;box-shadow:var(--shadow)">'
                   + msg("Lan", "2 hours ago", "Nút “Đăng nhập” nên đậm hơn.") + '<div class="hint">2 replies</div></div>')
        new = ('<div class="card" style="position:absolute;left:298px;top:236px;width:240px;box-shadow:var(--shadow)">'
               + text_area("Thêm dòng “Quên mật khẩu?”", "typing", 56) + f'<div class="hstack" style="justify-content:flex-end">{sbtn("Cancel")}{sbtn("Comment", variant="primary")}</div></div>')

        def pl(content, pinhtml):
            return f'<div class="plane" style="flex:none;width:552px;height:392px;border-radius:var(--radius-m)">{fr}{pinhtml}{content}</div>'

        ai = f'<div class="pin" style="left:232px;top:96px;background:var(--info-text);color:var(--info-soft)">{icon("sparkle", 14)}</div>'
        res = f'<div class="pin" style="left:36px;top:300px;background:var(--text-muted);color:var(--panel)">{icon("check", 14)}</div>'
        sel = kit.pin(248, 222, 3).replace('class="pin" style="', 'class="pin" style="outline:3px solid var(--select);outline-offset:2px;')
        crowd = kit.pin(130, 190, "+2")
        return sheet(l, [
            ("Resting: person, AI, resolved (shown with that filter), crowded", pl("", kit.pin(248, 222, 3) + ai + res + crowd)),
            ("Pointed at: a preview", pl(preview + kit.cursor(262, 236), kit.pin(248, 222, 3) + ai)),
            ("Selected: its thread is open in the panel", pl("", sel + ai)),
            ("Placing a new comment", pl(new, kit.pin(248, 222, 3) + kit.pin(266, 296, "+"))),
        ], w=1150, gap=16)

    b.add("Pins on the plane", pins, states=[
        ("Pin", "Pointed at", "Pointer over it", "A preview of the first comment and the number of replies"),
        ("Pin", "Clicked", "Click or Enter", "Opens the Comments tab on that thread"),
        ("Pin", "Follows its element", "The frame changes width or the element moves", "Stays on the element; if it is gone, stays at the same spot of the frame"),
        ("Pins close together", "Grouped", "Under 20px apart", "“+2” opens a short list to choose from"),
        ("New comment", "Writing", "Comment tool, click a spot", "Enter sends; Escape discards an empty box and asks “Discard this comment?” if there is text"),
    ])
    return b


# ---------------------------------------------------------------- shared styles

def sub(on):
    return seg(["Colours", "Text styles", "Components"], on)


def colour_tile(c, n, state=""):
    ring = {"hover": "background:var(--panel-2);", "focus": "outline:2px solid var(--focus);", "on": "background:var(--accent-soft);"}.get(state, "")
    return (f'<div style="display:flex;align-items:center;gap:8px;padding:4px;border-radius:8px;border:1px solid var(--border);{ring}">'
            f'<span style="width:28px;height:28px;border-radius:6px;background:{c};box-shadow:0 0 0 1px var(--border-strong);flex:none"></span>'
            f'<span style="display:flex;flex-direction:column;min-width:0"><strong style="font-size:var(--text-s)">{esc(n)}</strong><span class="hint" style="font-size:11px">{c.upper()}</span></span></div>')


def tiles(states=None):
    states = states or {}
    return '<div style="display:grid;grid-template-columns:1fr 1fr;gap:6px">' + "".join(colour_tile(c, n, states.get(i, "")) for i, (c, n) in enumerate(SWATCHES)) + "</div>"


def tstyle(name, size_, weight, spec, state=""):
    bg = {"hover": "background:var(--panel-2);", "on": "background:var(--accent-soft);"}.get(state, "")
    return (f'<div class="card" style="padding:8px 10px;gap:2px;{bg}flex:none"><span style="font-size:{size_}px;font-weight:{weight};line-height:1.3">{esc(name)}</span>'
            f'<span class="hint">{esc(spec)}</span></div>')


def comp(name, uses, kind="button", state=""):
    art = {"button": '<span style="background:#e2793d;color:#1c1005;border-radius:6px;padding:5px 12px;font-size:12px;font-weight:700">Đăng nhập</span>',
           "input": '<span style="border:1px solid #7d887e;border-radius:6px;padding:4px 30px 4px 8px;font-size:12px;color:#56655b">Email</span>',
           "card": '<span style="border:1px solid #c9d1cb;border-radius:8px;padding:6px 14px;font-size:11px;font-weight:700;color:#1c2620">Áo thun · 120.000đ</span>'}[kind]
    ring = "background:var(--panel-2);" if state == "hover" else ("border-color:var(--comment);box-shadow:0 0 0 1px var(--comment);" if state == "on" else "")
    buttons = two(sbtn("Insert", "plus"), sbtn("Update copies", state="" if state == "stale" else "off"))
    return (f'<div class="card" style="padding:8px;gap:6px;flex:none;{ring}"><div style="height:48px;background:#ffffff;border-radius:6px;display:flex;align-items:center;justify-content:center">{art}</div>'
            f'<div class="hstack"><strong style="flex:1">{esc(name)}</strong><span class="hint">{esc(uses)}</span>{small("more")}</div>{buttons}</div>')


def shared_board():
    b = Board("CanvasRedoPanelShared", "Right panel · Shared styles",
              "Today's design system: colours, text styles and components used by every frame of the canvas.", order=38)

    def main(l):
        colours = sub(0) + tiles({1: "hover"}) + sbtn("Add colour", "plus") + sbtn("Collect from frames", "search")
        texts = (sub(1) + tstyle("Heading", 22, 800, "Plus Jakarta Sans · 25 · Extra bold") + tstyle("Body", 14, 400, "Plus Jakarta Sans · 14 · Regular", "hover")
                 + tstyle("Button label", 14, 700, "Plus Jakarta Sans · 15 · Bold") + sbtn("Add text style", "plus"))
        comps = sub(2) + comp("Primary button", "6 copies", "button", "stale") + comp("Email field", "2 copies", "input")
        more = (sub(0) + group("Use styles from another canvas", select("None", "", None) + hint("Colours, text styles and components come from the canvas you pick."))
                + sbtn("Show styles as frames", "frame") + hint("Makes a page of frames that show every style, to review and comment on.")
                + group("Advanced", field("--color-accent: #E2793D", "", "Names in the code") + field(".ds-card", "", "Shared CSS") + field("<ds-button>", "", "Component tag") + sbtn("Copy", "copy")))
        return sheet(l, [("Colours", rightp(colours, "Shared styles", 640)), ("Text styles", rightp(texts, "Shared styles", 640)),
                         ("Components", rightp(comps, "Shared styles", 640)), ("Lower part, “Advanced” open", rightp(more, "Shared styles", 640))], w=1240, gap=16)

    b.add("Colours, text styles, components", main, states=[
        ("Colour tile", "Clicked", "Click it", "Opens the colour picker with its name; a change updates every use and can be undone"),
        ("“Collect from frames”", "Resting", "Click", "Adds colours and fonts found on the frames; if none, “No new colours found”"),
        ("Text style", "Clicked", "Click it", "Edit its font, size, weight and line height; every use follows"),
        ("“Use styles from another canvas”", "Picked", "Choose a canvas of the project", "Its shared styles apply here; editing them is done there"),
        ("“Show styles as frames”", "Resting", "Click", "Creates a page “Design System” of frames, or opens it if it exists"),
    ])

    def save(l):
        sel_panel = rightp(sub(2) + note_box("1 element selected: “Đăng nhập”.", [sbtn("Save as component", "component", state="hover")])
                           + comp("Email field", "2 copies", "input"), "Shared styles", 330)
        dlg = lambda body, ok: kit.dialog("Save as component", body, [btn("Cancel"), ok], over=False)
        prev = '<div style="background:#ffffff;border:1px solid var(--border);border-radius:8px;height:80px;display:flex;align-items:center;justify-content:center"><span style="background:#e2793d;color:#1c1005;border-radius:8px;padding:10px 24px;font-weight:700">Đăng nhập</span></div>'
        good = dlg([prev, field("Primary button", "typing", "Name")], btn("Save", variant="primary"))
        taken = dlg([prev, field("Email field", "bad", "Name"), '<div class="err">There is already a component with this name.</div>'], btn("Save", variant="primary", state="off"))
        return sheet(l, [("Something is selected", sel_panel), ("Name it", good), ("Name already used", taken)], w=1220, gap=16)

    b.add("Save a selection as a component", save, states=[
        ("“Save as component”", "Shown", "One element or group is selected", "Also in the right-click menu"),
        ("“Save as component”", "Unavailable", "Several separate elements", "The hint says “Group them first”"),
        ("Name", "Empty or used", "No name, or one already taken", "“Save” is off"),
        ("Save", "Done", "Click or Enter", "The component looks exactly like the selection and appears in the list; the selection becomes its first copy"),
    ])

    def insert(l):
        planeh = lambda inner, cur="": (f'<div class="plane" style="flex:none;width:300px;height:330px;border-radius:var(--radius-m)">' + kit.frame(30, 36, 240, 270, kit.signin(parts=("heading", "email", "password")), "Wrong password", "390 × 844", 0.66)
                                         + inner + cur + "</div>")
        ghost = '<div style="position:absolute;left:60px;top:200px;width:180px;height:32px;border-radius:6px;background:#e2793d;color:#1c1005;opacity:.6;display:flex;align-items:center;justify-content:center;font-weight:700">Đăng nhập</div>'
        line = '<div class="dropmark" style="left:56px;top:194px;width:190px"></div>'
        placed = ghost.replace("opacity:.6;", "") + kit.sel_box(60, 200, 180, 32)
        ask = kit.dialog("Update all 6 copies?", ["The 6 copies of “Primary button” take the look of the one you selected. Words you changed on a copy stay."],
                         [btn("Cancel"), btn("Update 6 copies", variant="primary", state="focus")], over=False)
        done = box(kit.toast("6 copies updated", "Undo", bottom=16), w=300, h=80, style="background:var(--plane)")
        return sheet(l, [("Dragging from the list onto a frame", planeh(line + ghost, kit.cursor(200, 214, "grab"))), ("Inserted and selected", planeh(placed)),
                         ("“Update copies” asks first", ask), ("Done", done)], w=1100, gap=16)

    b.add("Insert a component, update all copies", insert, states=[
        ("Insert", "Click", "A frame is open", "A copy is added inside the selected container, or at the end of the frame"),
        ("Insert", "Drag", "Drag the card onto a frame", "A line shows where it lands; Escape cancels"),
        ("Insert", "Unavailable", "No frame is selected", "The hint says “Select a frame first”"),
        ("“Update copies”", "Unavailable", "Every copy already matches", "Greyed"),
        ("“Update copies”", "Confirmed", "“Update 6 copies”", "All copies on all pages change, including frames not in view; one Undo restores them"),
        ("Update", "A frame is being edited by someone else", "Held by another person", "Nothing changes: “Someone is editing a frame. Try again when they finish.”"),
        ("Component menu", "“…”", "Click", "Rename, Delete; deleting keeps the copies as ordinary elements"),
    ])

    def states_(l):
        empty = sub(2) + hint("No components yet. Select something on a frame, then save it here to use it again.") + sbtn("Save as component", "component", state="off")
        emptyc = sub(0) + hint("No shared colours yet.") + sbtn("Add colour", "plus") + sbtn("Collect from frames", "search")
        saving = sub(0) + f'<div class="hstack"><span class="spinner"></span><span class="hint">Saving…</span></div>' + tiles()
        saved = sub(0) + f'<div class="hstack">{icon("check", 14)}<span class="hint">Saved</span></div>' + tiles()
        failed = sub(0) + note_box("Could not save. Your changes are still here.", [sbtn("Try again")], "danger") + tiles()
        return sheet(l, [("No components", rightp(empty, "Shared styles", 300)), ("No colours", rightp(emptyc, "Shared styles", 300)), ("Saving", rightp(saving, "Shared styles", 300)),
                         ("Saved", rightp(saved, "Shared styles", 300))], w=1240, gap=16) + '<div style="height:12px"></div>' + sheet(l, [
                             ("Could not save", rightp(failed, "Shared styles", 410)),
                             ("Someone else saved first", kit.dialog("Someone changed this while you were editing", ["An AI team changed the shared styles. Your change is not saved yet.",
                                                                     "“Keep mine” saves yours over theirs. “Use theirs” drops your change and shows theirs."],
                                                                     [btn("Use theirs"), btn("Keep mine", variant="primary", state="focus")], over=False))], w=1240, gap=16)

    b.add("Empty, saving, failed, changed by someone else", states_, states=[
        ("Shared styles", "Saving / Saved", "A change is being sent, then stored", "Saved changes show on every frame"),
        ("Shared styles", "Failed", "No connection", "Changes stay on screen with “Try again”"),
        ("Dialog", "Shown", "Another person or AI saved after you opened this", "Nothing is overwritten until you choose; Escape means “not yet”, the dialog returns at the next save"),
        ("“Keep mine” / “Use theirs”", "Chosen", "Click", "Yours is saved over theirs, or theirs replaces yours"),
    ])
    return b


# ---------------------------------------------------------------- history

def hist_head():
    return (f'<div class="hstack" style="height:41px;padding:0 var(--space-3);border-bottom:1px solid var(--border);flex:none">{icon("history", 16)}'
            f'<strong style="flex:1">History</strong>{small("close")}</div>')


def vrow(n, when, who, what, name="", state=""):
    css = {"on": "border-color:var(--accent);background:var(--accent-soft);", "hover": "background:var(--panel-2);", "focus": "outline:2px solid var(--focus);outline-offset:2px;"}.get(state, "")
    chip = f'<span style="font-size:11px;font-weight:700;border-radius:4px;padding:0 6px;border:1px solid var(--accent)">{esc(name)}</span>' if name else ""
    return (f'<div class="card" style="padding:8px 10px;gap:2px;flex:none;{css}"><div class="hstack"><strong>Version {n}</strong>{chip}</div>'
            f'<span class="hint">{esc(when)} · {esc(who)}</span><span style="font-size:var(--text-s)">{esc(what)}</span></div>')


def versions(states=None, names=None):
    states, names = states or {}, names or {}
    data = [(8, "5 minutes ago", "Minh Tiến", "Done"), (7, "1 hour ago", "Lan", "Saved in Docs"), (6, "yesterday", "Minh Tiến", "Restored version 4"),
            (5, "yesterday", "Lan", "Before a restore"), (4, "Monday", "Minh Tiến", "Done"), (1, "last week", "Minh Tiến", "Created")]
    return "".join(vrow(n, w, a, t, names.get(n, "Bản gửi khách" if n == 4 else ""), states.get(n, "")) for n, w, a, t in data)


def version_actions(latest=False, restoring=False):
    r = sbtn("This is the current version", state="off") if latest else sbtn("Restoring…" if restoring else "Restore this version", variant="primary", state="off" if restoring else "")
    return r + two(sbtn("Name…", "text"), sbtn("Compare", "copy")) + sbtn("Download ZIP", "download") + hint("Restoring makes a new version. Nothing is lost.")


def mini(kind, label, tag=""):
    art = {"a": kit.signin(), "b": kit.signin(button="#2e6f40", title="Đăng nhập")}[kind]
    return (f'<div style="display:flex;flex-direction:column;gap:6px"><div class="hstack"><strong>{esc(label)}</strong>{tag}</div>'
            f'<div style="position:relative;width:216px;height:264px;overflow:hidden;background:#ffffff;border-radius:6px;box-shadow:0 0 0 1px var(--border-strong)">'
            f'<div style="width:360px;height:440px;transform:scale(.6);transform-origin:0 0;position:relative;color:#1c2620">{art}</div></div></div>')


def history_board():
    b = Board("CanvasRedoPanelHistory", "Right panel · History",
              "Opened from “History” in the top bar; it takes the place of the right panel. A version is made by Done, by a restore, and every 10 minutes of change in a Docs page.", order=39)

    def lists(l):
        intro = hint("Versions of the whole canvas.")
        naming = (intro + vrow(8, "5 minutes ago", "Minh Tiến", "Done")
                  + '<div class="card on" style="flex:none">' + field("Trước khi đổi màu", "typing", "Name of version 7") + two(sbtn("Cancel"), sbtn("Save name", variant="primary")) + "</div>"
                  + vrow(6, "yesterday", "Minh Tiến", "Restored version 4"))
        sk = intro + "".join('<div class="card"><div class="skel" style="width:90px"></div><div class="skel" style="width:180px"></div></div>' for _ in range(3))
        empty = hint("No versions yet. One is made when you press Done.")
        fail = note_box("History could not be loaded.", [sbtn("Try again")], "danger")
        r = lambda c, h=620: rightp(c, head=hist_head(), h=h)
        return (sheet(l, [("Versions: one selected, one pointed at, one focused", r(intro + versions({8: "on", 7: "hover", 6: "focus"}))),
                          ("Naming a version, in place", r(naming)), ("Name saved", r(intro + versions({7: "on"}, {7: "Trước khi đổi màu"}))),
                          ("Selected older version: actions", r(intro + vrow(4, "Monday", "Minh Tiến", "Done", "Bản gửi khách", "on") + version_actions()))], w=1240, gap=16)
                + '<div style="height:12px"></div>' + sheet(l, [("Empty", r(empty, 240)), ("Loading", r(sk, 240)), ("Could not load", r(fail, 240))], w=1240, gap=16))

    b.add("Versions, naming, empty", lists, states=[
        ("“History” in the top bar", "Switched on", "Click it", "The right panel shows versions, newest first; click again, the cross or Escape returns to the tab you had"),
        ("Version row", "Selected", "Click or arrows", "Its preview shows on the plane and its actions under it"),
        ("“Name…”", "Typing", "Click it", "A field in place of a browser box; Enter saves, Escape cancels, empty removes the name"),
        ("“Restore this version”", "Unavailable", "The newest version is selected", "Reads “This is the current version”"),
        ("Restore, Name", "Not shown", "Read only", "Preview, compare and download stay"),
    ])

    def preview(l):
        def win(toolbar):
            left = kit.left_panel(deleted=None, layers=None)
            frames = (kit.frame(30, 90, 250, 300, kit.signin(button="#2e6f40"), "Sign in", "", 0.68)
                      + kit.frame(310, 90, 250, 300, kit.signin(title="Sai mật khẩu"), "Wrong password", "", 0.68))
            ban = f'<div style="position:absolute;left:12px;top:12px">{kit.banner("You are looking at version 4. Nothing is changed.", ["Back to now"])}</div>'
            planeh = kit.plane(frames + ban, tools=False, zoom=0, mini=False)
            rp = (f'<div class="right">{hist_head()}<div class="pane">' + vrow(8, "5 minutes ago", "Minh Tiến", "Done")
                  + vrow(4, "Monday", "Minh Tiến", "Done", "Bản gửi khách", "on") + version_actions() + "</div></div>")
            return kit.window(l, left + planeh + rp, kit.top_bar(l, states={"History": "on", "Undo": "off", "Redo": "off"}), w=1270, h=620)

        return win(None)

    b.add("Preview a version", preview, states=[
        ("Preview", "Shown", "An older version is selected", "The plane shows that version; nothing can be moved or edited; Undo and Redo are off"),
        ("“Back to now”", "Resting", "Click, or Escape", "The plane shows the canvas as it is; History stays open"),
        ("“Download ZIP”", "Resting", "Click", "Downloads the files of that version"),
    ])

    def compare(l):
        chg = lambda t, c: f'<span style="font-size:11px;font-weight:800;border-radius:4px;padding:1px 6px;background:var(--{c}-soft)">{t}</span>'
        lst = ('<div style="width:240px;display:flex;flex-direction:column;gap:4px">' + section("Frames that differ")
               + row("Sign in", "frame", 0, "on", meta="Changed") + row("Wrong password", "frame", 0, "hover", meta="Added") + row("Splash cũ", "frame", 0, "", meta="Removed") + "</div>")
        body = lambda right: (f'<div style="display:flex;gap:20px;padding:16px">{lst}{right}</div>')
        headbar = f'<div class="hstack" style="padding:10px 16px;border-bottom:1px solid var(--border)"><strong style="flex:1;font-size:var(--text-l)">Version 4 compared with version 3</strong>{btn("Open code view")}{btn(ic="close")}</div>'
        a = box(headbar + body(mini("a", "Before") + mini("b", "After", chg("Changed", "warn"))), w=760)
        same = box(headbar + f'<div style="padding:32px 16px">{hint("Nothing on the frames differs between these two versions.")}</div>', w=420)
        return sheet(l, [("Changed, added, removed", a), ("No difference", same)], w=1240, gap=16)

    b.add("Compare", compare, states=[
        ("“Compare”", "Unavailable", "The first version is selected", "Greyed; there is nothing before it"),
        ("Frame in the list", "Selected", "Click it", "Before and after side by side; an added frame has an empty “Before”, a removed one an empty “After”"),
        ("“Open code view”", "Resting", "Click", "Shows the changed lines (the code view is the technical area)"),
        ("Cross or Escape", "Resting", "Click", "Closes compare; History stays open"),
    ])

    def restore(l):
        dlg = kit.dialog("Restore version 4?", ["The canvas goes back to how it was on Monday. Today's canvas is saved as a version first, so you can return to it."],
                         [btn("Cancel"), btn("Restore", "history", "primary", "focus")], over=False)
        r = lambda c: rightp(c, head=hist_head(), h=360)
        row4 = vrow(4, "Monday", "Minh Tiến", "Done", "Bản gửi khách", "on")
        done = box(kit.toast("Version 4 is restored", "Undo", bottom=16), w=380, h=80, style="background:var(--plane)")
        busy = r(row4 + note_box("Someone is editing a frame. Try again when they finish.", kind="warn") + version_actions())
        fail = r(row4 + note_box("Could not restore. Nothing was changed.", [sbtn("Try again")], "danger") + version_actions())
        return (sheet(l, [("Confirmation", dlg), ("Restoring", r(row4 + version_actions(restoring=True))), ("Restored", done)], w=1240, gap=16)
                + '<div style="height:12px"></div>' + sheet(l, [("Someone is editing a frame", busy), ("It failed", fail)], w=1240, gap=16))

    b.add("Restore", restore, states=[
        ("“Restore this version”", "Clicked", "Click", "The dialog asks first; unsaved edits of yours are saved before anything"),
        ("Dialog", "Cancel", "“Cancel” or Escape", "Nothing changes"),
        ("Restore", "Done", "“Restore”", "A version is saved of today's canvas, the old one returns as a new version, History shows it on top"),
        ("Restore", "Refused", "Someone else is editing a frame", "The sentence is shown; nothing changes"),
        ("Message “Undo”", "Resting", "Click within 6 seconds", "Returns to the canvas saved just before the restore"),
    ])
    return b


def boards():
    return [pages_board(), frames_board(), layers_board(), deleted_board(), props_board_a(), props_board_b(), style_board(),
            comments_board(), shared_board(), history_board()]
