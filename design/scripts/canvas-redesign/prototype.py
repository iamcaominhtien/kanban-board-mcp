"""Writes the clickable prototype as one self-contained page: `python3 prototype.py [out.html]`.

Default output: design/prototype/canvas/index.html. It takes the stylesheet and icons from kit.py and the
behaviour from prototype.js, so it shares every named value with the boards.
"""

import json
import pathlib
import sys

HERE = pathlib.Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import kit  # noqa: E402

EXTRA = """
html,body{margin:0;height:100%;overflow:hidden}
#app{height:100%;display:flex;flex-direction:column;background:var(--panel)}
.guidebar{display:flex;align-items:center;gap:6px;padding:4px 10px;background:#1f1f2b;color:#ffffff;font-size:12px;white-space:nowrap;overflow-x:auto;flex:none}
.guidebar button{font:600 12px var(--font);color:#ffffff;background:transparent;border:1px solid #6b6b85;border-radius:999px;padding:3px 10px;cursor:pointer}
.guidebar button.on{background:#ffffff;color:#1f1f2b}
.guidebar button.pretend{margin-left:auto;border-style:dashed;border-color:#ffd56b;color:#ffd56b}
.fbody{position:relative;width:100%;height:100%;display:flex;flex-direction:column;align-items:center;gap:16px;padding:48px 24px;box-sizing:border-box}
.fwrap .fname{position:absolute}
.left{overflow-y:auto}
.left>*{flex-shrink:0}
.plane{touch-action:none;user-select:none;container-type:inline-size}
.plane.handtool,.plane.handtool .frame [data-el]{cursor:grab}
/* a narrow plane: the zoom box and the map stand above the tool bar instead of beside it */
@container (max-width:900px){.plane .zoom,.plane .minimap{bottom:96px}}
.cv button.tool{font-size:var(--text-xs);font-weight:600}
.cv button.tool.insert{font-size:var(--text-m);font-weight:700}
.aistatus{display:flex;align-items:center;gap:6px;font-size:var(--text-s);font-weight:700;border-radius:999px;padding:3px 10px;background:var(--info-soft);color:var(--info-text)}
.bar .count{min-width:18px;border-radius:9px;padding:0 5px;background:var(--comment);color:var(--on-comment);font-size:var(--text-xs);font-weight:800;line-height:18px;text-align:center}
.menu{overflow-y:auto}
.menu .row{padding:2px 8px}
.plane.commenttool{cursor:crosshair}
.frame.live [data-el]{cursor:default}
.edit{outline:2px solid #2e6f40;outline-offset:2px;user-select:text;cursor:text;min-width:20px;display:inline-block}
.framehint{position:absolute;inset:auto 30px;top:200px;text-align:center;font-size:14px;line-height:1.7;color:#3f4b45;border:2px dashed #9aa8a0;border-radius:12px;padding:20px}
.framehint button{margin-top:10px;font:700 13px var(--font);border:1px solid #2e6f40;background:#ffffff;color:#2e6f40;border-radius:10px;padding:8px 14px;cursor:pointer}
input.field{width:100%;min-width:0}
textarea.field{width:100%;resize:none;display:block;padding:8px 10px;white-space:pre-wrap;overflow:auto}
textarea.field[data-reply]{height:54px;flex:none}
select.field{width:100%}
.presentwrap{flex:1;display:flex;flex-direction:column;min-height:0;position:relative;background:var(--plane)}
.pbody{flex:1;min-height:0;overflow:auto;display:flex;align-items:safe center;justify-content:safe center;gap:24px;padding:16px}
@keyframes grow{0%,100%{transform:scaleY(.45)}50%{transform:scaleY(1)}}
.grow{animation:grow 1.8s ease-in-out infinite;transform-origin:bottom}
.menu,.dialog,.toast,.banner,.win,.tool,.btn,.row{transition:background-color var(--t-hover) ease-out,color var(--t-look),border-color var(--t-look)}
.btn:hover:not(:disabled):not(.primary),.mi:hover:not(:disabled),.row[data-act]:hover:not(.on),.tool:hover:not(.on):not(.insert){background-color:var(--panel-2)}
.btn.primary:hover{background:var(--accent-hover)}
button:focus-visible,[data-act]:focus-visible{outline:2px solid var(--focus);outline-offset:2px}
.row[data-act],.pin{cursor:pointer}
.tabs .tab{padding:0;font:700 12px var(--font);color:var(--text-muted)}
.tabs .tab.on{color:var(--text)}
@media (prefers-reduced-motion:reduce){*{animation:none !important;transition:none !important}}
"""


def page():
    js = (HERE / "prototype.js").read_text(encoding="utf-8")
    return f'''<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Canvas redesign · clickable prototype</title>
<link rel="stylesheet" href="{kit.FONT_URL.replace("&", "&amp;")}">
<style>
{kit.variables()}{kit.STYLE}{EXTRA}
</style>
</head>
<body>
<div id="app" class="cv light"></div>
<script>
const ICONS = {json.dumps(kit._PATHS)};
{js}
</script>
</body>
</html>
'''


if __name__ == "__main__":
    out = pathlib.Path(sys.argv[1]) if len(sys.argv) > 1 else HERE.parents[1] / "prototype" / "canvas" / "index.html"
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(page(), encoding="utf-8")
    print(out)
