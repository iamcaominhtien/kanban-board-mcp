"""The editor shell: full window, inside a Docs page, 1100px window, and the top bar and tool bar states."""

import kit
from kit import Board


def scene(left=None, right=None, plane_html=None, **plane_kw):
    frames = (kit.frame(30, 80, 243, 297, kit.signin(), "Sign in", "360 × 440", 0.675)
              + kit.frame(300, 80, 243, 297, kit.signin(title="Sai mật khẩu"), "Wrong password", "360 × 440", 0.675)
              + kit.frame(30, 420, 243, 130, kit.signin(parts=("heading", "email")), "Quên mật khẩu trên điện thoại màn hình rất nhỏ", "360 × 440", 0.675))
    content = plane_html if plane_html is not None else frames
    return ((left if left is not None else kit.left_panel(rail=True)) + kit.plane(content, **plane_kw) + (right or ""))


def boards():
    b = Board("CanvasRedoShell", "Shell · one window, three sizes",
              "The canvas editor: a low top bar, the left panel folded to icons, the plane, and the tool bar at the bottom. "
              "The right panel opens only when something is selected or asked for. "
              "Replaces sections C1 to C4 of Canvas.dc.html.", order=10)
    b.add("Full window, nothing selected", lambda l: kit.window(l, scene(), kit.top_bar(l)), stack=True, states=[
        ("Top bar", "Resting", "The editor opens", "Shows name, where it belongs and the save state"),
        ("Save state", "Saved / Saving… / Kept on this computer", "A change is made, is being sent, or cannot be sent", "Returns to Saved when the server has it"),
        ("Look button", "Moon (“Dark look”) in light, sun (“Light look”) in dark", "Click it, or press Shift + D", "Editor colours change in 200ms; frames do not; the choice is remembered on this computer; first time is light"),
        ("Undo, Redo", "Available / unavailable", "There is or is not a step to undo or redo", "One step is undone; the changed thing is selected"),
        ("Done", "Resting", "Click", "Saves, records a version and closes the editor"),
        ("Comments button", "With the number of open comments", "Click it", "The right panel opens on Comments"),
        ("Left panel", "Folded to icons / opened out", "Window under 1600px / 1600px or wider, or pinned by the person", "The choice is remembered on this computer and wins over the width"),
        ("Right panel", "Closed / open", "Nothing is selected / something is selected, a tab is asked for, or a frame is open", "What is on the plane does not move or change size"),
        ("Zoom and map", "In the corners / above the tool bar", "Plane wider than 780px / narrower", "They never cover the tool bar"),
        ("Tool bar", "Icons only", "Pointer or keyboard focus on a tool", "A hint shows its name and shortcut after 500ms; screen readers get the name"),
    ])
    def chosen(l):
        frames = (kit.frame(120, 80, 360, 440, kit.signin(), "Sign in", "360 × 440", 1.0)
                  + kit.frame(540, 80, 360, 440, kit.signin(title="Sai mật khẩu"), "Wrong password", "360 × 440", 1.0)
                  + kit.sel_box(120, 80, 360, 440))
        right = kit.right_panel('<b>Frame</b>' + kit.field("Sign in", "", "Name")
                                + f'<div class="hstack">{kit.field("360", "", "Width")}{kit.field("440", "", "Height")}</div>'
                                + f'<div class="vstack">{kit.btn("Open", "frame")}{kit.btn("Earlier versions of this frame", "history")}{kit.btn("Delete frame", "trash", "danger")}</div>')
        return kit.window(l, scene(plane_html=frames, right=right), kit.top_bar(l))

    b.add("A frame selected: the right panel opens", chosen, stack=True)

    def big(w, h):
        def draw(l):
            frames = (kit.frame(80, 90, 360, 440, kit.signin(), "Sign in", "360 × 440", 1.0)
                      + kit.frame(500, 90, 360, 440, kit.signin(title="Sai mật khẩu"), "Wrong password", "360 × 440", 1.0)
                      + kit.frame(920, 90, 360, 440, kit.signin(parts=("heading", "email")), "Quên mật khẩu", "360 × 440", 1.0))
            left = kit.left_panel(frames=(("Sign in", ""), ("Wrong password", ""), ("Quên mật khẩu", ""))) if w >= 1600 else None
            return kit.window(l, scene(left=left, plane_html=frames), kit.top_bar(l), w=w, h=h)
        return draw

    z = Board("CanvasRedoShell2", "Shell · other window sizes",
              "The same editor at 1440 × 900, 1920 × 1080, 1100px wide and inside a Docs page.", order=10.5)
    z.add("Window 1440 × 900", big(1440, 900), stack=True)
    z.add("Window 1920 × 1080: the left panel is opened out", big(1920, 1080), stack=True)
    y = Board("CanvasRedoShell3", "Shell · narrow window and inside a Docs page",
              "The editor when there is little room.", order=10.7)
    y.add("Window 1100px wide", lambda l: kit.window(l, scene(left=kit.left_panel(rail=True)), kit.top_bar(l, narrow=True), w=1100, h=660), states=[
        ("Left panel", "Folded to icons", "The window is under 1600px", "Click an icon to open that list over the plane; Escape or a click outside closes it"),
        ("Top bar buttons", "Icons with hints; Present and Done keep their words", "Every width", "The hint shows the name after 500ms"),
    ])

    def hidden(l):
        show = lambda side, text: f'<div class="float" style="{side};top:12px">{kit.btn(text, "panel", "ghost")}</div>'
        both = kit.plane(kit.frame(380, 80, 270, 330, kit.signin(), "Sign in", "360 × 440", 0.75)
                         + show("left:12px", "Show panel") + show("right:240px", "Show panel"))
        return kit.window(l, both, kit.top_bar(l))

    y.add("Both panels hidden", hidden, stack=True, states=[
        ("Panel chevron “Hide panel”", "Resting / pointed at / focus", "Top corner of each panel", "Click: the panel slides out in 180ms and the plane takes its space"),
        ("“Show panel”", "Shown", "A panel is hidden", "Click: the panel returns with the tab it had; the choice is remembered on this computer"),
        ("Escape", "A list or panel opened on demand (History, Comments, Recently deleted, a folded list)", "Nothing earlier in the Escape order applies", "Closes it and shows what was there before; the two standing panels stay"),
    ])

    def focus(l):
        inner = (kit.frame(505, 90, 270, 330, kit.signin(), "Sign in", "360 × 440", 0.75)
                 + f'<div class="float" style="left:12px;top:12px">{kit.btn("Leave focus", "close", "ghost")}<span class="hint" style="padding-right:8px">F</span></div>')
        return f'<div class="cv {l} win" style="width:1280px;height:600px"><div class="body">{kit.plane(inner, mini=False)}</div></div>'

    z.add("Focus mode", focus, stack=True, states=[
        ("Focus mode", "On", "Press F", "Top bar and both panels hide in 180ms; tool bar and zoom stay"),
        ("Focus mode", "Off", "Press F, Escape, or “Leave focus”", "Everything returns as it was"),
    ])
    docs_nav = ('<div style="width:200px;flex:none;border-right:1px solid var(--border);padding:8px">'
                + kit.section("Docs") + kit.row("Overview", "page") + kit.row("Design", "page") + kit.row("Login redesign", "layers", 1, "on")
                + kit.row("Decision log", "page") + "</div>")
    z.add("Inside a Docs page", lambda l: kit.window(
        l, docs_nav + scene(left=kit.left_panel(rail=True)), kit.top_bar(l, "Login redesign", "Docs › Design", docs=True, narrow=True)), states=[
        ("Done", "Not shown", "The canvas is a Docs page", "Changes save as they are made"),
        ("Share", "Resting", "Docs page only", "Opens the page's share panel"),
        ("Left panel", "Folded to icons", "Less than 1100px is left beside the Docs tree", "Same as the narrow window"),
    ])

    s = Board("CanvasRedoControls", "Controls · every state",
              "How a button, a tool, a tab and a field look in each state. The same rules apply everywhere in the editor.", order=11)

    def controls(l):
        more = [("Switch off", '<span class="toggle"></span>'), ("Switch on", '<span class="toggle on"></span>'),
                ("Switch focus", '<span class="toggle" style="outline:2px solid var(--focus);outline-offset:2px"></span>'),
                ("Tick box", '<span class="check"></span>'), ("Ticked", f'<span class="check on">{kit.icon("check", 12)}</span>'),
                ("Colour", '<span class="swatch" style="background:#2e6f40"></span>'), ("Colour chosen", '<span class="swatch on" style="background:#2e6f40"></span>'),
                ("List closed", kit.select("Bold", style="width:120px")), ("List open", kit.menu([("Regular", None), ("Bold", "check", "", "hover")], width=140)),
                ("Two choices", f'<div class="hstack">{kit.btn("In line", state="on")}{kit.btn("Move freely")}</div>')]
        items = [(n, kit.menu([("Duplicate", "copy", "Ctrl D", st)], width=200)) for n, st in (("Menu item", ""), ("Item pointed at", "hover"), ("Item focus", "focus"), ("Item unavailable", "off"), ("Item that removes", "danger"))]
        buttons = [("Resting", kit.btn("Present", "play")), ("Pointed at", kit.btn("Present", "play", state="hover")),
                   ("Pressed", kit.btn("Present", "play", state="press")), ("Keyboard focus", kit.btn("Present", "play", state="focus")),
                   ("Unavailable", kit.btn("Redo", "redo", state="off")), ("Switched on", kit.btn("History", "history", state="on"))]
        primary = [("Main", kit.btn("Done", variant="primary")), ("Pointed at", kit.btn("Done", variant="primary", state="hover")),
                   ("Pressed", kit.btn("Done", variant="primary", state="press")), ("Focus", kit.btn("Done", variant="primary", state="focus")),
                   ("Unavailable", kit.btn("Done", variant="primary", state="off")), ("Delete", kit.btn("Delete", "trash", variant="danger"))]
        tools = "".join(kit.tool_bar(a, st, style="position:static;transform:none;display:inline-flex;margin:0 12px 12px 0")
                        for a, st in [("Select", {"Hand": "hover", "Frame": "press", "Text": "focus", "Note": "off"}), ("Comment", {"Insert": "hover"})])
        fields = [("Resting", kit.field("280", style="width:130px")), ("Pointed at", kit.field("280", "hover", style="width:130px")),
                  ("Keyboard focus", kit.field("280", "focus", style="width:130px")), ("Typing", kit.field("28", "typing", style="width:130px")),
                  ("Several values", kit.field("Mixed", "mixed", style="width:130px")), ("Not accepted", kit.field("abc", "bad", style="width:130px")),
                  ("Unavailable", kit.field("—", "off", style="width:130px"))]
        tab = [("Resting and selected", kit.tabs()), ("Pointed at", kit.tabs(hover="Comments")), ("With unread count", kit.tabs("Comments", badge=5))]
        body = ('<div class="vstack" style="gap:28px">' + kit.state_strip(buttons) + kit.state_strip(primary) + f"<div>{tools}</div>"
                + kit.state_strip(fields) + kit.state_strip(tab) + kit.state_strip(more) + kit.state_strip(items) + "</div>")
        return kit.piece(l, body, w=1280, pad=24)

    s.add("Buttons, tools, fields and tabs", controls, states=[
        ("Any button or tool", "Pointed at", "Pointer over it", "Background changes in 120ms; a hint with its shortcut shows after 500ms"),
        ("Any button or tool", "Pressed", "Mouse or Space/Enter held", "Moves down 1px; acts on release"),
        ("Any control", "Keyboard focus", "Reached with Tab", "2px ring; Enter or Space acts; arrows move inside a group"),
        ("Any control", "Unavailable", "The action cannot be done now", "Cannot be clicked; the hint says why"),
        ("Field", "Typing", "Click or Tab into it and type", "Enter or leaving applies; Escape puts the old value back"),
        ("Field", "Several values", "Selected elements differ", "Typing sets all of them"),
        ("Switch, tick box", "Off / on", "Click or Space", "Applies at once and can be undone"),
        ("List field", "Closed / open", "Click, Enter or Down arrow", "Arrows move, Enter picks, Escape closes without change"),
        ("Colour", "Chosen", "Click or arrows then Enter", "Applies to the selection at once"),
        ("Field", "Not accepted", "The text is not a usable value", "Old value stays; a plain sentence under the field says what to type"),
    ])
    return [b, z, y, s]
