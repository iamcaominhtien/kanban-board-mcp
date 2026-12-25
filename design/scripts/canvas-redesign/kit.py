"""The shared parts of the redesigned Canvas: named values, stylesheet, components and the board builder.

Every board and the clickable prototype are generated from here, so a value or a control is defined once.
`build.py` runs the screen modules (`screens_*.py`), each of which exposes `boards()` returning a list of `Board`.

The two looks differ only in colour. Sizes, spacing, radius and motion are the same in both, so switching
never moves anything.
"""

import re
import html

# ---------------------------------------------------------------- named values

# name: (light, dark, what it is for)
COLOURS = {
    "plane": ("#cfd3c8", "#101613", "The surface the frames sit on"),
    "plane-dot": ("#a9afa0", "#26332c", "Dots of the plane"),
    "panel": ("#ffffff", "#18211c", "Top bar, side panels, tool bar, menus, dialogs"),
    "panel-2": ("#f3f4ef", "#222e27", "Fields, pointed-at rows, quiet areas"),
    "panel-3": ("#e8eae2", "#2c3a32", "Pressed controls"),
    "border": ("#d7dbd1", "#324238", "Dividers and control outlines"),
    "border-strong": ("#7d887e", "#6f8578", "Outline of an input or an unticked box"),
    "text": ("#1c2620", "#e8f0ea", "Main text"),
    "text-muted": ("#4d5a51", "#a3b6a9", "Secondary text"),
    "text-off": ("#8d978f", "#6b7d72", "Unavailable controls"),
    "accent": ("#2e6f40", "#7ee2a0", "Main buttons, active tab, links"),
    "accent-hover": ("#275f37", "#9aeab5", "Main button pointed at"),
    "on-accent": ("#ffffff", "#0c1a11", "Text on a main button"),
    "accent-soft": ("#dff3e4", "#213a2b", "Selected row, active tool"),
    "select": ("#2e6f40", "#7ee2a0", "Selection outline and handles"),
    "select-halo": ("#ffffff", "#0c1a11", "1px ring outside the outline, so it shows on any frame"),
    "guide": ("#c2410c", "#ff9d6b", "Snapping guides and drop mark"),
    "focus": ("#1d5fd1", "#8ab4ff", "Keyboard focus ring"),
    "danger": ("#a93822", "#ff9a85", "Delete and errors"),
    "danger-soft": ("#fbe9e5", "#3d1f19", "Error background"),
    "warn-soft": ("#fff3cf", "#3a3014", "Warning background"),
    "warn-text": ("#5c4300", "#ffe29a", "Warning text"),
    "info-soft": ("#e5eefb", "#182a42", "Notice background"),
    "info-text": ("#1d3f73", "#b8d3ff", "Notice text"),
    "ai": ("#6d3fd1", "#a98bff", "Outline of what AI just changed"),
    "ai-soft": ("#efe8fd", "#2a2140", "AI chip, AI notice"),
    "ai-text": ("#5a2fb8", "#d3c2ff", "Text on ai-soft"),
    "comment": ("#8a6410", "#f0c467", "Comment pins"),
    "on-comment": ("#ffffff", "#231a04", "Number inside a comment pin"),
    "scrim": ("rgba(20,28,23,.45)", "rgba(0,0,0,.6)", "Behind a dialog"),
    "shadow": ("0 8px 24px rgba(28,38,32,.18)", "0 8px 24px rgba(0,0,0,.55)", "Floating bars, menus, dialogs"),
}

# name: (value, what it is for)
SIZES = {
    "bar-h": ("52px", "Top bar height"),
    "left-w": ("232px", "Left panel opened out (window 1600px or wider, or pinned)"),
    "left-rail-w": ("56px", "Left panel as it opens in a window under 1600px"),
    "right-w": ("288px", "Right panel, only while something is selected or asked for"),
    "control-h": ("36px", "Buttons, fields, rows, menu items"),
    "tool-h": ("40px", "Tool bar buttons and Insert: an icon, its name and shortcut in a hint"),
    "tool-w": ("40px", "Tool bar button width"),
    "handle": ("9px", "Resize handle square"),
    "pin": ("28px", "Comment pin"),
    "space-1": ("4px", "Between icon and its small label"),
    "space-2": ("8px", "Between controls in a group"),
    "space-3": ("12px", "Panel padding"),
    "space-4": ("16px", "Between groups"),
    "space-6": ("24px", "Dialog padding"),
    "radius-s": ("8px", "Fields, rows, menu items"),
    "radius-m": ("12px", "Buttons, menus, cards"),
    "radius-l": ("16px", "Tool bar, dialogs"),
    "font": ("'Plus Jakarta Sans', system-ui, sans-serif", "All editor text"),
    "text-xs": ("11px", "Section titles, badges"),
    "text-s": ("12px", "Hints, secondary lines"),
    "text-m": ("14px", "Controls and body"),
    "text-l": ("18px", "Dialog titles"),
}

MOTION = {
    "t-press": ("80ms", "ease-out", "Button goes down"),
    "t-hover": ("120ms", "ease-out", "Background changes under the pointer; menu appears"),
    "t-drop": ("100ms", "linear", "Drop mark moves to its new place"),
    "t-panel": ("180ms", "ease-out", "Panel, tab, dialog appear"),
    "t-look": ("200ms", "ease-in-out", "Switching between the light and dark look"),
    "t-toast": ("200ms", "ease-out", "Message slides in"),
    "t-toast-stay": ("6000ms", "none", "How long a message with Undo stays; it stays while pointed at"),
    "t-zoom": ("250ms", "ease-in-out", "Zooming into or out of a frame"),
    "t-tip-wait": ("500ms", "none", "Pointer rest before a hint shows"),
}

LOOKS = ("light", "dark")
LOOK_NAME = {"light": "Light look (B · Giấy sáng)", "dark": "Dark look (A · Studio đêm)"}
FONT_URL = "https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@400;500;600;700;800&display=swap"


def variables():
    """CSS custom properties for both looks (`.cv.light`, `.cv.dark`) and the shared values (`.cv`)."""
    out = [".cv{" + "".join(f"--{k}:{v[0]};" for k, v in SIZES.items())
           + "".join(f"--{k}:{v[0]};" for k, v in MOTION.items()) + "}"]
    for i, look in enumerate(LOOKS):
        out.append(f".cv.{look}{{" + "".join(f"--{k}:{v[i]};" for k, v in COLOURS.items()) + "}")
    return "\n".join(out)


STYLE = """
.cv{font-family:var(--font);font-size:var(--text-m);color:var(--text);line-height:1.4;-webkit-font-smoothing:antialiased}
.cv *{box-sizing:border-box}
:where(.cv button,.cv input,.cv textarea,.cv select){font:inherit;color:inherit}
.cv svg{flex:none}
.win{display:flex;flex-direction:column;background:var(--panel);border:1px solid var(--border);border-radius:var(--radius-m);overflow:hidden;position:relative}
.bar{height:var(--bar-h);flex:none;display:flex;align-items:center;gap:var(--space-2);padding:0 var(--space-3);border-bottom:1px solid var(--border);background:var(--panel);white-space:nowrap}
.bar .title{font-weight:800;font-size:15px;overflow:hidden;text-overflow:ellipsis;max-width:280px}
.bar .sub{color:var(--text-muted);font-size:var(--text-s);overflow:hidden;text-overflow:ellipsis;max-width:220px}
.bar .grow{flex:1}
.body{flex:1;display:flex;min-height:0}
.btn{height:var(--control-h);display:inline-flex;align-items:center;justify-content:center;gap:var(--space-2);padding:0 14px;border:1px solid var(--border);border-radius:var(--radius-m);background:var(--panel);font-weight:600;white-space:nowrap;cursor:pointer}
.btn.icon{width:var(--control-h);padding:0}
.btn.ghost{border-color:transparent;background:transparent}
.btn.primary{background:var(--accent);border-color:var(--accent);color:var(--on-accent)}
.btn.danger{color:var(--danger)}
.btn.hover{background:var(--panel-2)}
.btn.primary.hover{background:var(--accent-hover);border-color:var(--accent-hover)}
.btn.press{background:var(--panel-3);transform:translateY(1px)}
.btn.primary.press{background:var(--accent-hover);border-color:var(--accent-hover)}
.btn.focus,.field.focus,.row.focus,.tool.focus,.tab.focus,.mi.focus{outline:2px solid var(--focus);outline-offset:2px}
.btn.off,.tool.off,.mi.off,.row.off{color:var(--text-off);cursor:default}
.btn.primary.off{background:var(--panel-3);border-color:var(--panel-3);color:var(--text-off)}
.btn.on{background:var(--accent-soft);border-color:var(--accent)}
.left{width:var(--left-w);flex:none;border-right:1px solid var(--border);background:var(--panel);padding:var(--space-2);overflow:hidden;display:flex;flex-direction:column;gap:2px}
.left.rail{width:var(--left-rail-w);align-items:center}
.right{width:var(--right-w);flex:none;border-left:1px solid var(--border);background:var(--panel);display:flex;flex-direction:column;overflow:hidden}
.right .pane{padding:var(--space-3);display:flex;flex-direction:column;gap:var(--space-2);overflow:hidden}
.tabs{display:flex;gap:var(--space-3);padding:0 var(--space-3);border-bottom:1px solid var(--border);flex:none}
.tab{height:40px;display:flex;align-items:center;gap:6px;font-size:var(--text-s);font-weight:700;color:var(--text-muted);border-bottom:2px solid transparent;white-space:nowrap}
.tab.on{color:var(--text);border-bottom-color:var(--accent)}
.tab.hover{color:var(--text)}
.sec{font-size:var(--text-xs);font-weight:700;letter-spacing:.06em;text-transform:uppercase;color:var(--text-muted);padding:var(--space-3) var(--space-2) var(--space-1);display:flex;justify-content:space-between;align-items:center;flex:none}
.row{min-height:var(--control-h);display:flex;align-items:center;gap:var(--space-2);padding:0 var(--space-2);border-radius:var(--radius-s);white-space:nowrap;font-weight:500;flex:none;position:relative}
.row .name{overflow:hidden;text-overflow:ellipsis;flex:1;min-width:0}
.row .meta{color:var(--text-muted);font-size:var(--text-s)}
.row.hover{background:var(--panel-2)}
.row.press{background:var(--panel-3)}
.row.on{background:var(--accent-soft);font-weight:700}
.row.drag{background:var(--panel);box-shadow:var(--shadow);transform:translateX(12px);opacity:.92}
.row.drop-above{box-shadow:0 -2px 0 var(--guide)}
.row.drop-into{outline:2px solid var(--guide);outline-offset:-2px}
.row.hiddenx .name{color:var(--text-off)}
.label{display:flex;flex-direction:column;gap:var(--space-1);font-size:var(--text-s);color:var(--text-muted);flex:1;min-width:0}
.field{height:var(--control-h);display:flex;align-items:center;gap:var(--space-2);padding:0 10px;border:1px solid var(--border);border-radius:var(--radius-s);background:var(--panel-2);color:var(--text);font-size:var(--text-m);white-space:nowrap;overflow:hidden}
.field.hover{border-color:var(--border-strong)}
.field.typing{border-color:var(--accent);background:var(--panel);box-shadow:0 0 0 1px var(--accent)}
.field.mixed{color:var(--text-muted);font-style:italic}
.field.bad{border-color:var(--danger)}
.field.off{color:var(--text-off)}
.caret{width:1.5px;height:18px;background:var(--text);margin-left:-6px}
.hstack{display:flex;gap:var(--space-2);align-items:center}
.vstack{display:flex;flex-direction:column;gap:var(--space-2)}
.hint{font-size:var(--text-s);color:var(--text-muted);line-height:1.5}
.err{font-size:var(--text-s);color:var(--danger);line-height:1.5}
.plane{flex:1;position:relative;overflow:hidden;min-width:0;background-color:var(--plane);background-image:radial-gradient(var(--plane-dot) 1.2px,transparent 1.2px);background-size:20px 20px;container-type:inline-size}
.abs{position:absolute}
.fname{position:absolute;font-size:var(--text-s);font-weight:700;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;color:var(--text);display:flex;gap:6px;align-items:center}
.frame{position:absolute;background:#ffffff;color:#1c2620;overflow:hidden;box-shadow:0 0 0 1px rgba(60,70,62,.35),0 6px 18px rgba(0,0,0,.2)}
.sel{position:absolute;border:2px solid var(--select);box-shadow:0 0 0 1px var(--select-halo);pointer-events:none}
.sel i{position:absolute;width:var(--handle);height:var(--handle);background:#ffffff;border:2px solid var(--select);box-shadow:0 0 0 1px var(--select-halo)}
.sel i.nw{left:-5px;top:-5px}.sel i.n{left:calc(50% - 4px);top:-5px}.sel i.ne{right:-5px;top:-5px}
.sel i.w{left:-5px;top:calc(50% - 4px)}.sel i.e{right:-5px;top:calc(50% - 4px)}
.sel i.sw{left:-5px;bottom:-5px}.sel i.s{left:calc(50% - 4px);bottom:-5px}.sel i.se{right:-5px;bottom:-5px}
.hov{position:absolute;border:1px solid var(--select);box-shadow:0 0 0 1px var(--select-halo);pointer-events:none}
.guide-v{position:absolute;width:1px;background:var(--guide)}
.guide-h{position:absolute;height:1px;background:var(--guide)}
.dropmark{position:absolute;height:3px;border-radius:2px;background:var(--guide)}
.badge{position:absolute;background:var(--text);color:var(--panel);font-size:var(--text-xs);font-weight:700;border-radius:6px;padding:2px 6px;white-space:nowrap}
.float{position:absolute;display:flex;align-items:center;gap:2px;background:var(--panel);border:1px solid var(--border);border-radius:var(--radius-m);box-shadow:var(--shadow);padding:4px;white-space:nowrap}
.tools{position:absolute;left:50%;transform:translateX(-50%);bottom:16px;border-radius:14px;padding:4px}
.tool{width:var(--tool-w);height:var(--tool-h);display:flex;flex-direction:column;align-items:center;justify-content:center;gap:2px;border-radius:var(--radius-m);font-size:var(--text-xs);font-weight:600}
.tool.on{background:var(--accent-soft);color:var(--accent)}
.tool.hover{background:var(--panel-2)}
.tool.press{background:var(--panel-3)}
.tool.insert{margin-right:6px;background:var(--accent);color:var(--on-accent)}
.toolhint{position:absolute;bottom:calc(100% + 12px);left:50%;transform:translateX(-50%);background:var(--text);color:var(--panel);border-radius:6px;padding:4px 8px;font-size:var(--text-s);font-weight:600;white-space:nowrap}
.tool.insert.hover{background:var(--accent-hover)}
.tool.insert.off{background:var(--panel-3);color:var(--text-off)}
.zoom{right:16px;bottom:16px;height:50px}
.right .pane>*{flex:none}
select.field{appearance:none;-webkit-appearance:none;padding-right:30px;background-image:linear-gradient(45deg,transparent 50%,currentColor 50%),linear-gradient(135deg,currentColor 50%,transparent 50%);background-position:calc(100% - 15px) 16px,calc(100% - 10px) 16px;background-size:5px 5px;background-repeat:no-repeat}
.minimap{position:absolute;left:16px;bottom:16px;width:152px;height:96px;background:var(--panel);border:1px solid var(--border);border-radius:14px;box-shadow:var(--shadow)}
.minimap b{position:absolute;background:var(--text-off);border-radius:2px;opacity:.6}
.minimap em{position:absolute;border:2px solid var(--accent);border-radius:3px}
/* A plane too narrow for the corners beside the tool bar lifts them above it. */
@container (max-width:780px){.zoom,.minimap{bottom:80px}}
.menu{position:absolute;min-width:240px;background:var(--panel);border:1px solid var(--border);border-radius:var(--radius-m);box-shadow:var(--shadow);padding:var(--space-1);z-index:5}
.menu.static{position:static}
.mi{height:var(--control-h);display:flex;align-items:center;gap:var(--space-2);padding:0 10px;border-radius:var(--radius-s);white-space:nowrap;font-weight:500}
.mi .k{margin-left:auto;padding-left:24px;color:var(--text-muted);font-size:var(--text-s)}
.mi.hover{background:var(--panel-2)}
.mi.on{background:var(--accent-soft)}
.mi.danger{color:var(--danger)}
.msep{height:1px;background:var(--border);margin:var(--space-1) 0}
.scrim{position:absolute;inset:0;background:var(--scrim);display:flex;align-items:center;justify-content:center;z-index:8}
.dialog{width:440px;background:var(--panel);border-radius:var(--radius-l);box-shadow:var(--shadow);padding:var(--space-6);display:flex;flex-direction:column;gap:var(--space-4);border:1px solid var(--border)}
.dialog h3{margin:0;font-size:var(--text-l);font-weight:800}
.dialog p{margin:0;line-height:1.55}
.dialog .actions{display:flex;justify-content:flex-end;gap:var(--space-2);flex-wrap:wrap}
.toast{position:absolute;left:50%;transform:translateX(-50%);bottom:92px;display:flex;align-items:center;gap:var(--space-3);background:var(--text);color:var(--panel);border-radius:var(--radius-m);box-shadow:var(--shadow);padding:6px 6px 6px 16px;white-space:nowrap;font-weight:600;z-index:6;min-height:48px}
.toast .btn{background:var(--panel);color:var(--text);border-color:var(--panel)}
.banner{display:flex;align-items:center;gap:var(--space-3);padding:8px var(--space-3);border-radius:var(--radius-m);font-weight:600;background:var(--info-soft);color:var(--info-text);white-space:nowrap}
.banner.ai{background:var(--ai-soft);color:var(--ai-text)}
.banner.warn{background:var(--warn-soft);color:var(--warn-text)}
.banner.danger{background:var(--danger-soft);color:var(--danger)}
.banner .btn{height:30px;color:var(--text)}
.pin{position:absolute;width:var(--pin);height:var(--pin);border-radius:50% 50% 50% 4px;background:var(--comment);color:var(--on-comment);border:2px solid #ffffff;display:flex;align-items:center;justify-content:center;font-size:var(--text-s);font-weight:800}
.card{border:1px solid var(--border);border-radius:var(--radius-m);padding:var(--space-3);display:flex;flex-direction:column;gap:var(--space-2);background:var(--panel)}
.card.on{border-color:var(--comment);box-shadow:0 0 0 1px var(--comment)}
.avatar{width:26px;height:26px;border-radius:50%;background:var(--accent-soft);display:inline-flex;align-items:center;justify-content:center;font-size:10px;font-weight:800;flex:none}
.swatch{width:28px;height:28px;border-radius:50%;box-shadow:0 0 0 1px var(--border);flex:none}
.swatch.on{box-shadow:0 0 0 2px var(--panel),0 0 0 4px var(--accent)}
.toggle{width:36px;height:20px;border-radius:10px;background:var(--border-strong);position:relative;flex:none}
.toggle:after{content:"";position:absolute;width:16px;height:16px;border-radius:50%;background:#ffffff;top:2px;left:2px}
.toggle.on{background:var(--accent)}
.toggle.on:after{left:18px;background:var(--on-accent)}
.check{width:16px;height:16px;border-radius:4px;border:1.5px solid var(--border-strong);flex:none;display:inline-flex;align-items:center;justify-content:center}
.check.on{background:var(--accent);border-color:var(--accent);color:var(--on-accent)}
.skel{background:var(--panel-3);border-radius:6px;height:12px}
.spinner{width:16px;height:16px;border-radius:50%;border:2px solid var(--border);border-top-color:var(--accent);flex:none}
.tip{position:absolute;background:var(--text);color:var(--panel);font-size:var(--text-s);font-weight:600;border-radius:var(--radius-s);padding:5px 9px;white-space:nowrap;z-index:7}
.cursor{position:absolute;z-index:9;pointer-events:none}
.empty{position:absolute;left:50%;top:44%;transform:translate(-50%,-50%);display:flex;flex-direction:column;align-items:center;gap:var(--space-3);text-align:center;background:var(--panel);border:1px solid var(--border);border-radius:var(--radius-l);padding:var(--space-6);box-shadow:var(--shadow);width:380px}
/* device bodies: lengths are the device's own, times the zoom --z */
.device{position:relative;display:flex;flex-direction:column;flex:none;--z:1}
.device.iphone{background:#0b0d0c;padding:calc(11px*var(--z));border-radius:calc(66px*var(--z))}
.device.android{background:#0b0d0c;padding:calc(8px*var(--z));border-radius:calc(40px*var(--z))}
.device.se{background:#0b0d0c;padding:calc(96px*var(--z)) calc(14px*var(--z));border-radius:calc(56px*var(--z))}
.device.tablet{background:#0b0d0c;padding:calc(22px*var(--z));border-radius:calc(40px*var(--z))}
.device.iphone,.device.android,.device.se,.device.tablet{box-shadow:0 0 0 max(1.5px,calc(2px*var(--z))) #8d9790,0 0 0 max(2.5px,calc(3.5px*var(--z))) #3a423d,0 30px 60px -20px rgba(20,28,23,.5)}
.dscreen{position:relative;overflow:hidden}
.device.iphone .dscreen{border-radius:calc(55px*var(--z))}
.device.android .dscreen{border-radius:calc(32px*var(--z))}
.device.tablet .dscreen{border-radius:calc(18px*var(--z))}
.device .dscreen .frame{box-shadow:none;border-radius:0}
.device.iphone .dscreen .fbody{padding-top:64px}
.device.android .dscreen .fbody{padding-top:52px}
.device.turned .dscreen .fbody{padding:24px 60px}
.dstatus{position:absolute;left:0;right:0;top:0;height:calc(54px*var(--z));display:flex;align-items:center;justify-content:space-between;padding:0 calc(34px*var(--z)) 0 calc(48px*var(--z));color:#1c2620;font-size:calc(16px*var(--z));pointer-events:none}
.device.android .dstatus{height:calc(40px*var(--z));padding:0 calc(22px*var(--z))}
.dsig{display:flex;align-items:flex-end;gap:calc(2px*var(--z))}
.dsig i{width:calc(3px*var(--z));background:#1c2620;border-radius:1px;height:calc(5px*var(--z))}
.dsig i:nth-child(2){height:calc(7px*var(--z))}.dsig i:nth-child(3){height:calc(9px*var(--z))}.dsig i:nth-child(4){height:calc(11px*var(--z))}
.dsig em{width:calc(24px*var(--z));height:calc(12px*var(--z));margin-left:calc(6px*var(--z));border:max(1px,calc(1px*var(--z))) solid #1c2620;border-radius:calc(4px*var(--z));background:linear-gradient(90deg,#1c2620 72%,transparent 0);background-clip:content-box;padding:calc(1.5px*var(--z))}
.disland{position:absolute;left:50%;top:calc(11px*var(--z));width:calc(124px*var(--z));height:calc(36px*var(--z));margin-left:calc(-62px*var(--z));border-radius:99px;background:#0b0d0c}
.dpunch{position:absolute;left:50%;top:calc(12px*var(--z));width:calc(20px*var(--z));height:calc(20px*var(--z));margin-left:calc(-10px*var(--z));border-radius:50%;background:#0b0d0c}
.dhome{position:absolute;left:50%;bottom:calc(8px*var(--z));width:calc(139px*var(--z));height:max(3px,calc(5px*var(--z)));margin-left:calc(-69.5px*var(--z));border-radius:99px;background:#1c2620;opacity:.85}
.device.android .dhome{width:calc(108px*var(--z));margin-left:calc(-54px*var(--z))}
.device.tablet .dhome{width:calc(220px*var(--z));margin-left:calc(-110px*var(--z))}
.dkey{position:absolute;width:max(2px,calc(4px*var(--z)));background:#4a534d;border-radius:2px}
.dkey.k1,.dkey.k2,.dkey.k3{right:100%;margin-right:max(2px,calc(3px*var(--z)))}
.dkey.k1{top:calc(126px*var(--z));height:calc(32px*var(--z))}.dkey.k2{top:calc(188px*var(--z));height:calc(62px*var(--z))}.dkey.k3{top:calc(264px*var(--z));height:calc(62px*var(--z))}
.dkey.k4{left:100%;margin-left:max(2px,calc(3px*var(--z)));top:calc(208px*var(--z));height:calc(100px*var(--z))}
.device.turned .dkey,.device.turned .dstatus{display:none}
.device.turned .dhome{display:none}
.device.turned .disland{left:calc(11px*var(--z));top:50%;width:calc(36px*var(--z));height:calc(124px*var(--z));margin:calc(-62px*var(--z)) 0 0}
.device.tiny .dstatus{visibility:hidden}
.dlens{position:absolute;left:50%;top:calc(8px*var(--z));width:max(4px,calc(8px*var(--z)));height:max(4px,calc(8px*var(--z)));margin-left:calc(-4px*var(--z));border-radius:50%;background:#1f2a33;box-shadow:inset 0 0 0 1px #33414b}
.dspeaker{position:absolute;left:50%;top:calc(46px*var(--z));width:calc(60px*var(--z));height:calc(6px*var(--z));margin-left:calc(-30px*var(--z));border-radius:99px;background:#2b322e}
.dbutton{position:absolute;left:50%;bottom:calc(19px*var(--z));width:calc(58px*var(--z));height:calc(58px*var(--z));margin-left:calc(-29px*var(--z));border-radius:50%;border:max(1.5px,calc(2px*var(--z))) solid #4a534d}
.device.desktop{border-radius:12px;overflow:hidden;background:#fff;box-shadow:0 0 0 1px rgba(40,50,44,.18),0 30px 60px -20px rgba(20,28,23,.45)}
.device.desktop .frame,.device .dscreen>div{box-shadow:none}
.device .winbar{position:relative;display:flex;align-items:center;justify-content:center;height:40px;background:#f3f4ef;border-bottom:1px solid #e1e4dc}
.cv.dark .device .winbar{background:#222e27;border-color:#33413a}
.winbar .dots{position:absolute;left:14px;display:flex;gap:8px}
.winbar .dots i{width:12px;height:12px;border-radius:50%;background:#ff5f57}.winbar .dots i:nth-child(2){background:#febc2e}.winbar .dots i:nth-child(3){background:#28c840}
.winbar .address{min-width:40%;max-width:60%;height:28px;line-height:28px;padding:0 14px;border-radius:99px;background:var(--panel);color:var(--text-muted);font-size:12px;text-align:center;overflow:hidden;white-space:nowrap;text-overflow:ellipsis}
"""

BOARD_STYLE = """
body{margin:0}
.board{box-sizing:border-box;padding:40px;background:#f4f4f1;color:#1c2620;font-family:'Plus Jakarta Sans',system-ui,sans-serif;display:flex;flex-direction:column;gap:40px}
.board *{box-sizing:border-box}
.board h1{margin:0;font-size:36px;font-weight:800;letter-spacing:-.02em}
.board h2{margin:0;font-size:22px;font-weight:800}
.board .lead{margin:8px 0 0;font-size:16px;line-height:1.6;max-width:1100px;color:#3f4b45}
.item{display:flex;flex-direction:column;gap:12px}
.note{margin:0;font-size:15px;line-height:1.6;color:#3f4b45;max-width:1200px}
.looks{display:flex;gap:40px;align-items:flex-start}
.looks>div{display:flex;flex-direction:column;gap:6px}
.lookname{font-size:12px;font-weight:800;letter-spacing:.06em;text-transform:uppercase;color:#525f56}
table.states{border-collapse:collapse;background:#ffffff;font-size:13px;line-height:1.5;width:100%}
table.states th,table.states td{border:1px solid #d7dbd1;padding:6px 10px;text-align:left;vertical-align:top}
table.states th{background:#e8eae2;font-weight:700}
"""

# ---------------------------------------------------------------- small parts

_PATHS = {
    "select": '<path d="M5 3l14 7-6 2-2 6z"/>',
    "hand": '<path d="M8 13V6a1.5 1.5 0 013 0v5-6a1.5 1.5 0 013 0v6-4a1.5 1.5 0 013 0v8c0 4-2.5 6-6 6s-5-2-7-6c1-1.5 2.5-1 4 .5"/>',
    "frame": '<path d="M7 3v18M17 3v18M3 7h18M3 17h18"/>',
    "plus": '<path d="M12 5v14M5 12h14"/>',
    "minus": '<path d="M5 12h14"/>',
    "text": '<path d="M5 7V4h14v3M12 4v16M9 20h6"/>',
    "note": '<path d="M5 4h14v10l-6 6H5zM13 20v-6h6"/>',
    "arrow": '<path d="M5 19L19 5M10 5h9v9"/>',
    "chat": '<path d="M4 5h16v11H10l-5 4v-4H4z"/>',
    "undo": '<path d="M9 7L4 12l5 5M4 12h10a6 6 0 016 6"/>',
    "redo": '<path d="M15 7l5 5-5 5M20 12H10a6 6 0 00-6 6"/>',
    "play": '<path d="M7 5l12 7-12 7z"/>',
    "sun": '<circle cx="12" cy="12" r="4"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M19 5l-2 2M7 17l-2 2"/>',
    "moon": '<path d="M20 14.5A8 8 0 019.5 4a8 8 0 1010.5 10.5z"/>',
    "history": '<path d="M4 12a8 8 0 108-8 8 8 0 00-6.5 3.3M4 4v4h4M12 8v4l3 2"/>',
    "trash": '<path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/>',
    "copy": '<path d="M9 9h11v11H9zM5 15H4V4h11v1"/>',
    "more": '<g fill="currentColor" stroke="none"><circle cx="5" cy="12" r="1.8"/><circle cx="12" cy="12" r="1.8"/><circle cx="19" cy="12" r="1.8"/></g>',
    "page": '<path d="M6 3h9l4 4v14H6zM15 3v4h4"/>',
    "layers": '<path d="M12 4l9 5-9 5-9-5zM3 14l9 5 9-5"/>',
    "box": '<path d="M5 5h14v14H5z"/>',
    "pin": '<path d="M12 21s6-5.5 6-11a6 6 0 10-12 0c0 5.5 6 11 6 11zM12 8v4M10 10h4"/>',
    "pencil": '<path d="M4 20l1-4L16 5l3 3L8 19zM14 7l3 3"/>',
    "circle": '<circle cx="12" cy="12" r="8"/>',
    "line": '<path d="M4 20L20 4"/>',
    "link": '<path d="M10 14a4 4 0 006 0l3-3a4 4 0 00-6-6l-1 1M14 10a4 4 0 00-6 0l-3 3a4 4 0 006 6l1-1"/>',
    "image": '<path d="M4 5h16v14H4zM4 16l5-5 4 4 3-3 4 4M15 9h.01"/>',
    "star": '<path d="M12 4l2.5 5 5.5.8-4 3.9 1 5.5-5-2.6-5 2.6 1-5.5-4-3.9 5.5-.8z"/>',
    "button": '<path d="M4 8h16v8H4zM9 12h6"/>',
    "input": '<path d="M3 8h18v8H3zM7 10v4"/>',
    "textarea": '<path d="M3 5h18v14H3zM7 9h7M7 12h10M18 16l1-1"/>',
    "checkbox": '<path d="M5 5h14v14H5zM8 12l3 3 5-6"/>',
    "listbox": '<path d="M4 8h16v8H4zM14 11l2 2 2-2"/>',
    "list": '<path d="M9 6h11M9 12h11M9 18h11M4 6h.01M4 12h.01M4 18h.01"/>',
    "table": '<path d="M4 5h16v14H4zM4 10h16M4 15h16M10 5v14"/>',
    "container": '<path d="M4 4h16v16H4zM4 10h16"/>',
    "eye": '<path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="2.5"/>',
    "eye-off": '<path d="M3 3l18 18M10 5.2A10 10 0 0112 5c6 0 10 7 10 7a17 17 0 01-3 3.6M6 6.6A17 17 0 002 12s4 7 10 7a10 10 0 004-.8"/>',
    "lock": '<path d="M6 11h12v9H6zM8 11V8a4 4 0 018 0v3"/>',
    "unlock": '<path d="M6 11h12v9H6zM8 11V8a4 4 0 017-2.6"/>',
    "check": '<path d="M5 12l5 5 9-10"/>',
    "close": '<path d="M6 6l12 12M18 6L6 18"/>',
    "search": '<circle cx="11" cy="11" r="6"/><path d="M16 16l4 4"/>',
    "chevron-down": '<path d="M6 9l6 6 6-6"/>',
    "chevron-right": '<path d="M9 6l6 6-6 6"/>',
    "chevron-left": '<path d="M15 6l-6 6 6 6"/>',
    "warn": '<path d="M12 4l9 16H3zM12 10v4M12 17h.01"/>',
    "info": '<circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8h.01"/>',
    "sparkle": '<path d="M12 3l2 6 6 2-6 2-2 6-2-6-6-2 6-2z"/>',
    "download": '<path d="M12 4v11M7 10l5 5 5-5M5 20h14"/>',
    "upload": '<path d="M12 16V5M7 10l5-5 5 5M5 20h14"/>',
    "align-left": '<path d="M4 4v16M8 8h10M8 14h6"/>',
    "align-center": '<path d="M12 4v16M6 8h12M8 14h8"/>',
    "align-right": '<path d="M20 4v16M6 8h10M10 14h6"/>',
    "distribute": '<path d="M4 4v16M20 4v16M9 8h6v8H9z"/>',
    "group": '<path d="M4 4h6v6H4zM14 14h6v6h-6zM14 4h6M20 4v6M4 14v6h6"/>',
    "component": '<path d="M12 3l4 4-4 4-4-4zM12 13l4 4-4 4-4-4zM7 8l4 4-4 4-4-4zM17 8l4 4-4 4-4-4z"/>',
    "panel": '<path d="M4 5h16v14H4zM10 5v14"/>',
    "desktop": '<path d="M3 4h18v12H3zM9 20h6M12 16v4"/>',
    "tablet": '<path d="M5 3h14v18H5zM11 18h2"/>',
    "phone": '<path d="M7 3h10v18H7zM11 18h2"/>',
    "rotate": '<path d="M20 11a8 8 0 10-2.3 5.7M20 4v7h-7"/>',
    "outline": '<path d="M3 3h18v18H3zM7 7h10v10H7z"/>',
    "fit-screen": '<path d="M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5"/>',
    "fit-width": '<path d="M3 5v14M21 5v14M7 12h10M10 9l-3 3 3 3M14 9l3 3-3 3"/>',
    "thumbs": '<path d="M3 5h18v8H3zM3 17h5v3H3zM9.5 17h5v3h-5zM16 17h5v3h-5z"/>',
    "focus": '<path d="M4 8V4h4M16 4h4v4M20 16v4h-4M8 20H4v-4M9 12h6"/>',
    "map": '<path d="M9 4L3 6v14l6-2 6 2 6-2V4l-6 2zM9 4v14M15 6v14"/>',
    "grid": '<path d="M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z"/>',
    "ticket": '<path d="M3 8a2 2 0 012-2h14a2 2 0 012 2v2a2 2 0 000 4v2a2 2 0 01-2 2H5a2 2 0 01-2-2v-2a2 2 0 000-4zM14 7v10"/>',
    "bin": '<path d="M4 4h16v5H4zM6 9v11h12V9M9 15l3-3 3 3M12 12v6"/>',
    "zen": '<path d="M15 4h5v5M20 4l-6 6M9 20H4v-5M4 20l6-6"/>',
    "framelist": '<path d="M4 4h5v5H4zM12 6.5h8M4 15h5v5H4zM12 17.5h8"/>',
    "element": '<rect x="3" y="4" width="18" height="10" rx="2"/><path d="M11 10l8 4-3.5 1.2-1.5 4z"/>',
    "keyboard": '<path d="M3 7h18v10H3zM7 11h.01M11 11h.01M15 11h.01M8 14h8"/>',
}


def icon(name, size=18):
    return (f'<svg width="{size}" height="{size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" '
            f'stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">{_PATHS[name]}</svg>')


def esc(s):
    return html.escape(str(s), quote=True)


def _cls(*parts):
    return " ".join(p for p in parts if p)


def cursor(x, y, kind="arrow"):
    """A drawn mouse pointer at (x, y) of the nearest positioned parent. kind: arrow | hand | grab | text | resize."""
    if kind == "text":
        body = '<path d="M9 4h6M12 4v16M9 20h6" stroke="#111" stroke-width="2" fill="none"/>'
    elif kind == "resize":
        body = '<path d="M5 19L19 5M5 19v-6M5 19h6M19 5h-6M19 5v6" stroke="#111" stroke-width="2" fill="none"/>'
    elif kind in ("hand", "grab"):
        body = f'<g fill="#fff" stroke="#111" stroke-width="1.5">{_PATHS["hand"]}</g>'
    else:
        body = '<path d="M5 3l14 9-6 1.2-3 5.8z" fill="#111" stroke="#fff" stroke-width="1.5"/>'
    return f'<svg class="cursor" style="left:{x}px;top:{y}px" width="24" height="24" viewBox="0 0 24 24" aria-hidden="true">{body}</svg>'


def btn(label="", ic=None, variant="", state="", style=""):
    """variant: '' | primary | ghost | danger. state: '' | hover | press | focus | off | on. Empty label makes an icon button."""
    cls = _cls("btn", variant, state, "icon" if not label else "")
    return (f'<button type="button" class="{cls}" style="{style}">{icon(ic, 16) if ic else ""}{esc(label)}</button>')


def field(value, state="", label=None, lead=None, trail=None, style=""):
    """A text/number field. state: '' | hover | typing | mixed | bad | off | focus."""
    inner = (icon(lead, 14) if lead else "") + f'<span style="flex:1;overflow:hidden;text-overflow:ellipsis">{esc(value)}</span>'
    if state == "typing":
        inner = (icon(lead, 14) if lead else "") + f'<span>{esc(value)}</span><span class="caret"></span><span style="flex:1"></span>'
    if trail:
        inner += icon(trail, 14)
    f = f'<div class="{_cls("field", state)}" style="{style}">{inner}</div>'
    return f'<div class="label">{esc(label)}{f}</div>' if label else f


def select(value, state="", label=None, style=""):
    return field(value, state, label, trail="chevron-down", style=style)


def section(title, trail=""):
    return f'<div class="sec"><span>{esc(title)}</span>{trail}</div>'


def row(name, ic="box", depth=0, state="", meta="", trail="", style=""):
    """A list row. state: '' | hover | press | on | focus | drag | drop-above | drop-into | off | hiddenx (hidden layer)."""
    return (f'<div class="{_cls("row", state)}" style="padding-left:{8 + depth * 16}px;{style}">{icon(ic, 14) if ic else ""}'
            f'<span class="name">{esc(name)}</span>{f"<span class=meta>{esc(meta)}</span>" if meta else ""}{trail}</div>')


def tabs(active="Properties", items=("Properties", "Comments", "Shared styles"), badge=None, hover=None):
    out = []
    for n in items:
        extra = f' <span class="meta">{badge}</span>' if badge and n == "Comments" else ""
        out.append(f'<div class="{_cls("tab", "on" if n == active else "", "hover" if n == hover else "")}">{esc(n)}{extra}</div>')
    out.append(f'<div class="tab" style="margin-left:auto" title="Hide panel">{icon("chevron-right", 14)}</div>')
    return f'<div class="tabs">{"".join(out)}</div>'


def menu(items, x=None, y=None, width=None):
    """items: None for a divider, else (label, icon|None, shortcut, state). state: '' | hover | on | off | danger | focus."""
    out = []
    slot = any(it and len(it) > 1 and it[1] for it in items)
    for it in items:
        if it is None:
            out.append('<div class="msep"></div>')
            continue
        label, ic, key, state = (tuple(it) + ("", "", ""))[:4]
        out.append(f'<div class="{_cls("mi", state)}">{icon(ic, 15) if ic else ('<span style="width:15px;flex:none"></span>' if slot else "")}<span>{esc(label)}</span>'
                   f'{f"<span class=k>{esc(key)}</span>" if key else ""}</div>')
    pos = "static" if x is None else ""
    style = "" if x is None else f"left:{x}px;top:{y}px;"
    if width:
        style += f"width:{width}px;"
    return f'<div class="{_cls("menu", pos)}" style="{style}">{"".join(out)}</div>'


def dialog(title, body, actions, over=True):
    """body: list of plain sentences or html strings starting with '<'. actions: list of btn() strings."""
    ps = "".join(b if b.startswith("<") else f"<p>{esc(b)}</p>" for b in body)
    d = f'<div class="dialog" role="dialog"><h3>{esc(title)}</h3>{ps}<div class="actions">{"".join(actions)}</div></div>'
    return f'<div class="scrim">{d}</div>' if over else d


def toast(text, action="Undo", state="", bottom=92):
    a = btn(action, state=state) if action else ""
    return f'<div class="toast" style="bottom:{bottom}px">{esc(text)}{a or "<span></span>"}</div>'


def banner(text, actions=(), kind="", ic="info", style=""):
    """kind: '' (notice) | warn | danger. actions: button labels."""
    return (f'<div class="{_cls("banner", kind)}" style="{style}">{icon(ic, 16)}<span>{esc(text)}</span>'
            f'{"".join(btn(a) for a in actions)}</div>')


def float_bar(items, x, y, style=""):
    """A small bar floating on the plane. items: btn() strings."""
    return f'<div class="float" style="left:{x}px;top:{y}px;{style}">{"".join(items)}</div>'


def context_bar(x, y, states=None, labels=("Colour", "Edit text", "Duplicate", "Delete")):
    """The small toolbar of a selected element. states: {label: state}.

    Rule: it never covers the frame's content. It sits just above the frame, centred on the selection; with no room
    above, just below the frame; with neither, along the top edge of the plane. Hidden while dragging, typing or Shift is held.
    """
    states = states or {}
    return float_bar([btn(l, variant="ghost", state=states.get(l, "")) for l in labels], x, y)


TOOLS = (("Select", "select", "V"), ("Hand", "hand", "H"), ("Frame", "frame", "B"), ("Text", "text", "T"),
         ("Note", "note", "N"), ("Arrow", "arrow", "A"), ("Comment", "pin", "C"))
PLANE_ONLY = ("Frame", "Note", "Arrow")


def tool_bar(active="Select", states=None, inside_frame=False, readonly=False, style=""):
    """The bottom tool bar. Inside a frame the plane-only tools are not shown. A viewer has Select, Hand, Comment."""
    states = states or {}
    def tool(cls, name, ic, key):
        # An icon alone; the name and shortcut show in a hint, drawn here for the one being pointed at.
        state = states.get(name, "")
        hint = f'<span class="toolhint">{name} · {key}</span>' if state == "hover" else ""
        pos = ' style="position:relative"' if hint else ""
        return f'<div class="{_cls(cls, "on" if name == active else "", state)}" title="{name} ({key})" aria-label="{name}"{pos}>{icon(ic, 20)}{hint}</div>'

    out = [] if readonly else [tool("tool insert", "Insert", "plus", "/")]
    for name, ic, key in TOOLS:
        if inside_frame and name in PLANE_ONLY:
            continue
        if readonly and name not in ("Select", "Hand", "Comment"):
            continue
        out.append(tool("tool", name, ic, key))
    return f'<div class="float tools" style="{style}">{"".join(out)}</div>'


def zoom_box(pct=100, states=None):
    states = states or {}
    return (f'<div class="float zoom">{btn(ic="minus", variant="ghost", state=states.get("out", ""))}'
            f'<span style="width:52px;text-align:center;font-weight:700">{pct}%</span>'
            f'{btn(ic="plus", variant="ghost", state=states.get("in", ""))}{btn("Fit", variant="ghost", state=states.get("fit", ""))}</div>')


def minimap(full=False):
    """full: a canvas of 60 frames, drawn as ten across and six down."""
    boxes = "".join(f'<b style="left:{x}px;top:{y}px;width:{w}px;height:{h}px"></b>'
                    for x, y, w, h in [(12, 14, 36, 24), (56, 14, 36, 24), (100, 12, 16, 34), (12, 50, 36, 24)])
    if full:
        boxes = "".join(f'<b style="left:{8 + 14 * (i % 10)}px;top:{10 + 12 * (i // 10)}px;width:10px;height:9px"></b>' for i in range(60))
    return f'<div class="minimap">{boxes}<em style="left:6px;top:8px;width:92px;height:72px"></em></div>'


def top_bar(look, name="Sign in flow", where="in KAN-142", saved="Saved", states=None, readonly=False, docs=False, narrow=False, dirty=False,
            comments=2, ai=""):
    """The editor's top bar. saved: text of the save state. states: {button label: state}.

    comments: open comments shown on the Comments button (0 hides the number). ai: what an AI is doing here, "" when none.
    """
    states = states or {}
    st = lambda k: states.get(k, "")
    other = "Dark look" if look == "light" else "Light look"
    other_ic = "moon" if look == "light" else "sun"
    saved_ic = '<span class="spinner"></span>' if saved.startswith("Saving") else icon("check" if saved == "Saved" else "info", 14)
    parts = [f'<div class="title">{esc(name)}</div><div class="sub">{esc(where)}</div>',
             f'<div class="hstack sub" style="color:var(--text-muted)">{saved_ic}{esc(saved)}</div>' if saved else "",
             '<div class="grow"></div>']
    if not readonly:
        parts.append(btn(ic="undo", variant="ghost", state=st("Undo")) + btn(ic="redo", variant="ghost", state=st("Redo")))
    if ai:
        parts.append(f'<div class="hstack sub" style="color:var(--text-muted)"><span class="spinner"></span>{esc(ai)}</div>')
    parts.append(btn(ic=other_ic, variant="ghost", state=st("Look")))
    parts.append(btn(ic="history", variant="ghost", state=st("History")))
    parts.append(btn(str(comments) if comments else "", "chat", variant="ghost", state=st("Comments")))
    parts.append(btn("Present", "play", state=st("Present")))
    parts.append(btn(ic="more", state=st("More")))
    if docs:
        parts.append(btn("Share", "link", state=st("Share")))
    elif not readonly:
        parts.append(btn("Done", variant="primary", state=st("Done")))
    else:
        parts.append(btn("Close", state=st("Close")))
    return f'<div class="bar">{"".join(parts)}</div>'


def left_panel(pages=(("Sign in", "on"), ("Reset password", "")), frames=(("Sign in", "on"), ("Wrong password", ""), ("Phone", "")),
               layers=None, deleted=2, extra="", rail=False):
    """pages/frames: (name, state). layers: (name, icon, depth, state[, trail]) or None to hide the section."""
    if rail:
        return ('<div class="left rail">' + "".join(btn(ic=i, variant="ghost") for i in ("page", "frame", "layers", "trash")) + "</div>")
    out = [section("Pages", f'<span class="hstack">{icon("plus", 14)}<span title="Hide panel">{icon("chevron-left", 14)}</span></span>')] + [row(n, "page", 0, s) for n, s in pages]
    out += [section("Frames", icon("search", 14))] + [row(n, "frame", 0, s) for n, s in frames]
    if layers is not None:
        out += [section("Layers")]
        for l in layers:
            name, ic, depth, state = l[:4]
            out.append(row(name, ic, depth, state, trail=l[4] if len(l) > 4 else ""))
    if deleted is not None:
        out.append('<div style="flex:1"></div>' + row("Recently deleted", "trash", 0, "", meta=str(deleted) if deleted else ""))
    return f'<div class="left">{"".join(out)}{extra}</div>'


def right_panel(content, active="Properties", badge=None, hover=None):
    return f'<div class="right">{tabs(active, badge=badge, hover=hover)}<div class="pane">{content}</div></div>'


def plane(content, tools=True, zoom=100, mini=True, **tool_kw):
    """The plane. content: absolutely positioned html (frames, selection, menus, toasts)."""
    return (f'<div class="plane">{content}{minimap(mini == "full") if mini else ""}{tool_bar(**tool_kw) if tools else ""}'
            f'{zoom_box(zoom) if zoom else ""}</div>')


def window(look, body, bar=None, w=1280, h=720, overlay=""):
    """A whole editor window. body: left panel + plane + right panel. overlay: dialog() or anything above the window."""
    return f'<div class="cv {look} win" style="width:{w}px;height:{h}px">{bar if bar is not None else top_bar(look)}<div class="body">{body}</div>{overlay}</div>'


def piece(look, content, w=None, h=None, pad=16, bg="panel"):
    """A part of the editor shown alone (a menu, a panel, a row of control states)."""
    size = (f"width:{w}px;" if w else "") + (f"height:{h}px;" if h else "")
    return (f'<div class="cv {look}" style="{size}padding:{pad}px;background:var(--{bg});border-radius:12px;border:1px solid var(--border);position:relative">{content}</div>')


def state_strip(cells):
    """cells: (state name, html). Shows one control in each of its states, labelled."""
    return ('<div style="display:flex;flex-wrap:wrap;gap:20px;align-items:flex-start">'
            + "".join(f'<div style="display:flex;flex-direction:column;gap:6px;align-items:flex-start">{h}<span class="hint">{esc(n)}</span></div>'
                      for n, h in cells) + "</div>")


# ---------------------------------------------------------------- one definition for what appears on several boards

def frame_menu(states=None):
    """The menu of one frame (right click on the plane, or its ⋯). states: {label: state}."""
    states = states or {}
    rows = [("Open", "frame", "Enter"), ("Try it", "play", "I"), ("Comment", "pin", "C"), ("Rename", "text", "F2"), ("Change size  ›", "panel", ""), None,
            ("Cut", None, "Ctrl X"), ("Copy", "copy", "Ctrl C"), ("Duplicate", "copy", "Ctrl D"), ("Replace content…", "upload", ""), None,
            ("Download  ›", "download", ""), ("Copy as picture", "image", ""), ("Copy link to frame", "link", ""), None,
            ("Present from here", "play", ""), ("Earlier versions of this frame", "history", ""), ("Code view", "page", "E"), None,
            ("Delete frame", "trash", "Del", "danger")]
    return [r if r is None else (r[0], r[1], r[2], states.get(r[0], r[3] if len(r) > 3 else "")) for r in rows]


SIZE_ITEMS = [("Desktop", None, "1280 × 800"), ("Laptop", None, "1440 × 900"), ("Wide", None, "1920 × 1080"), ("Tablet", None, "820 × 1180"),
              ("Phone", "check", "390 × 844"), ("Fit the height to what is inside", None, ""), ("Custom…", None, "")]
DOWNLOAD_ITEMS = [("Files (ZIP)", "download", ""), ("Picture (PNG)", "image", ""), ("Drawing (SVG)", "line", ""), ("Moving picture (GIF)", "play", ""),
                  ("Document (PDF)", "page", "")]



def link_section(target="None", broken=False, state=""):
    """The right panel's section for linking the selected element to a frame. target: the frame's name or "None"."""
    if broken:
        return (section("When clicked") + select("Frame was deleted", "bad", "Go to frame")
                + '<div class="err">The frame this went to was deleted. In Present, clicking says so.</div>'
                + '<div class="hstack">' + btn("Bring it back") + btn("Remove link") + "</div>")
    value = "Do nothing" if target == "None" else target
    return section("When clicked") + select(value, state, "Go to frame") + '<div class="hint">Works in Present.</div>'


# ---------------------------------------------------------------- frame content (never changes with the look)

def frame(x, y, w, h, content="", name=None, size="", scale=1.0, state_icon=None):
    """A frame on the plane with its name above. content is laid out at w/scale x h/scale and scaled down."""
    label = ""
    if name:
        label = (f'<div class="fname" style="left:{x}px;top:{y - 20}px;max-width:{w}px">{icon(state_icon, 13) if state_icon else ""}'
                 f'<span style="overflow:hidden;text-overflow:ellipsis">{esc(name)}</span><span style="font-weight:500;opacity:.8">{esc(size)}</span></div>')
    inner = (f'<div style="width:{w / scale}px;height:{h / scale}px;transform:scale({scale});transform-origin:0 0;position:relative">{content}</div>')
    return f'{label}<div class="frame" style="left:{x}px;top:{y}px;width:{w}px;height:{h}px">{inner}</div>'


def sel_box(x, y, w, h, handles=True, label=None):
    hs = "".join(f'<i class="{p}"></i>' for p in ("nw", "n", "ne", "w", "e", "sw", "s", "se")) if handles else ""
    tag = f'<div class="badge" style="left:{x}px;top:{y + h + 8}px">{esc(label)}</div>' if label else ""
    return f'<div class="sel" style="left:{x}px;top:{y}px;width:{w}px;height:{h}px">{hs}</div>{tag}'


def hover_box(x, y, w, h):
    return f'<div class="hov" style="left:{x}px;top:{y}px;width:{w}px;height:{h}px"></div>'


def pin(x, y, n):
    return f'<div class="pin" style="left:{x}px;top:{y}px">{n}</div>'


# The sign-in screen used across boards: element boxes inside a 360x440 frame, (x, y, w, h).
SIGNIN = {"heading": (40, 52, 280, 34), "email": (40, 120, 280, 44), "password": (40, 184, 280, 44),
          "button": (40, 240, 280, 46), "image": (110, 312, 140, 90)}
SIGNIN_SIZE = (360, 440)


def signin(button="#e2793d", title="Chào mừng trở lại", parts=("heading", "email", "password", "button", "image"), moved=None):
    """Content of the sample sign-in frame. parts: which elements exist. moved: {part: (x, y)} overrides."""
    moved = moved or {}

    def box(k, css, text=""):
        x, y, w, h = SIGNIN[k]
        x, y = moved.get(k, (x, y))
        return f'<div style="position:absolute;left:{x}px;top:{y}px;width:{w}px;height:{h}px;box-sizing:border-box;{css}">{text}</div>'

    out = []
    if "heading" in parts:
        out.append(box("heading", "font-size:25px;font-weight:800;letter-spacing:-.02em;white-space:nowrap", esc(title)))
        out.append('<div style="position:absolute;left:40px;top:86px;width:300px;font-size:12px;color:#5f6b63">Xem việc của nhóm bạn hôm nay.</div>')
    for k, label, t in (("email", "Email", "lan.nguyen@soviec.vn"), ("password", "Mật khẩu", "••••••••")):
        if k in parts:
            x, y, w, h = SIGNIN[k]
            x, y = moved.get(k, (x, y))
            out.append(f'<div style="position:absolute;left:{x}px;top:{y - 11}px;font-size:10px;font-weight:700;line-height:11px;color:#3f4b44">{label}</div>')
            out.append(box(k, "border:1px solid #d5dad3;border-radius:12px;padding:11px 12px;font-size:14px;color:#3f4b44", t))
    if "button" in parts:
        out.append(box("button", f"border-radius:14px;background:{button};color:{'#1c1005' if button == '#e2793d' else '#ffffff'};"
                                 "display:flex;align-items:center;justify-content:center;font-weight:700;font-size:15px", "Đăng nhập"))
    if "image" in parts:
        out.append(box("image", "text-align:center;font-size:11px;line-height:2.6;color:#5f6b63;white-space:nowrap", '<b style="color:#a8481a">Quên mật khẩu?</b><br>Chưa có tài khoản? Đăng ký'))
    return "".join(out)


# ---------------------------------------------------------------- boards

class Board:
    """One artboard: a title, a lead paragraph and items. Each item is drawn once per look, then its state table.

    Anything as wide as a window is stacked, so a picture of the board shows it at a readable size.
    """

    def __init__(self, key, title, lead, order=0):
        """key: file stem, letters and digits only, unique, starting 'CanvasRedo'. order: position on the design page."""
        self.key, self.title, self.lead, self.order = key, title, lead, order
        self.items = []

    def add(self, heading, draw, states=(), note="", looks=LOOKS, stack=False):
        """draw(look) -> html. states: rows (control, state, what causes it, what happens next). stack: looks one above the other."""
        self.items.append(dict(heading=heading, draw=draw, states=list(states), note=note, looks=tuple(looks), stack=stack))
        return self

    def raw(self, heading, content, note=""):
        """An item with no looks: a diagram, a table."""
        self.items.append(dict(heading=heading, draw=None, content=content, states=[], note=note, looks=(), stack=False))
        return self

    def body(self):
        out = [f'<header><h1>{esc(self.title)}</h1><p class="lead">{esc(self.lead)}</p></header>']
        for it in self.items:
            parts = [f'<h2>{esc(it["heading"])}</h2>']
            if it["note"]:
                parts.append(f'<p class="note">{esc(it["note"])}</p>')
            if it["draw"] is None:
                parts.append(it["content"])
            else:
                drawn = [(l, it["draw"](l)) for l in it["looks"]]
                stack = it["stack"] or any(re.search(r"width:1[0-9]{3}px", h) for _, h in drawn)
                cols = "".join(f'<div><div class="lookname">{LOOK_NAME[l]}</div>{h}</div>' for l, h in drawn)
                parts.append(f'<div class="looks" style="{"flex-direction:column" if stack else ""}">{cols}</div>')
            if it["states"]:
                parts.append(states_table(it["states"]))
            out.append(f'<section class="item">{"".join(parts)}</section>')
        return "".join(out)


def states_table(rows):
    head = "".join(f"<th>{h}</th>" for h in ("Control or element", "State", "What causes it", "What happens next"))
    body = "".join("<tr>" + "".join(f"<td>{esc(c)}</td>" for c in r) + "</tr>" for r in rows)
    return f'<table class="states"><thead><tr>{head}</tr></thead><tbody>{body}</tbody></table>'


def stylesheet():
    return BOARD_STYLE + variables() + STYLE
