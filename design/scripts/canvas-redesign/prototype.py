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
.bar .count{font-weight:700}
.menu{overflow-y:auto}
.menu .row{padding:2px 8px}
.cv button.row{width:100%;border:0;background:transparent;text-align:left;cursor:pointer;flex:none}
.cv button.row.on{background:var(--accent-soft)}
.frow{min-height:44px;height:auto;gap:6px;padding:2px 4px}
.cv .menu button.frow{height:auto;padding:2px 4px}
.frow .num{width:16px;flex:none;text-align:right;font-size:11px;font-weight:800;color:var(--text-muted)}
.thumb{position:relative;width:44px;height:34px;flex:none;overflow:hidden;border-radius:4px;background:#ffffff;box-shadow:0 0 0 1px var(--border);color:#1c2620;pointer-events:none}
.thumb>span{position:absolute;display:block;transform-origin:0 0;text-align:left;font-weight:400;line-height:1.4;white-space:normal}
.frow .meta2{flex:1;min-width:0;display:flex;flex-direction:column;line-height:1.3}
.frow .meta2 .name{flex:none}
.frow .size{display:flex;gap:4px;align-items:center;font-size:11px;font-weight:500;color:var(--text-muted)}
.frow .ncom{display:inline-flex;align-items:center;gap:3px;color:var(--comment);font-weight:700;font-size:var(--text-s)}
.frame.byai{outline:2px solid #3f9b5a;outline-offset:2px}
.fname .fnum{flex:none;min-width:16px;text-align:center;border-radius:4px;background:var(--panel);font-size:11px;font-weight:800}
.aichip{flex:none;display:inline-flex;gap:3px;align-items:center;padding:0 7px;border-radius:999px;background:var(--info-soft);color:var(--info-text);font-size:11px;font-weight:800}
.composer{border:1px solid var(--border);border-radius:var(--radius-s);background:var(--panel);flex:none}
.composer:focus-within{border-color:var(--accent)}
.chead{display:flex;align-items:center;gap:2px;padding:3px 6px;border-bottom:1px solid var(--border)}
.cv .composer button.ctab,.cv .composer button.mdb{border:0;background:transparent;border-radius:6px;padding:2px 4px;font-size:11px;cursor:pointer}
.cv .composer button.ctab{color:var(--text-muted);font-weight:600}
.cv .composer button.ctab.on{background:var(--accent-soft);color:var(--text);font-weight:800}
.cv .composer button.mdb:hover{background:var(--panel-2)}
.cv .composer button.attach{display:inline-flex;gap:3px;align-items:center;font-weight:700}
.cv .composer textarea.field{border:0;background:transparent;height:58px;outline:none}
.composer .preview{min-height:58px;padding:8px 10px;font-size:13px;line-height:1.5;overflow-wrap:anywhere}
.cfoot{display:flex;align-items:center;gap:6px;padding:0 6px 6px}
.cfoot span{flex:1;font-size:11px;color:var(--text-muted);white-space:nowrap}
.cv .cfoot .btn{height:28px;padding:0 10px;font-size:12px}
.plane.commenttool{cursor:crosshair}
.frame.live [data-el]{cursor:default}
.edit{outline:2px solid #2e6f40;outline-offset:2px;user-select:text;cursor:text;min-width:20px;display:inline-block}
.framehint{position:absolute;inset:auto 30px;top:200px;text-align:center;font-size:14px;line-height:1.7;color:#3f4b45;border:2px dashed #9aa8a0;border-radius:12px;padding:20px}
.framehint button{margin-top:10px;font:700 13px var(--font);border:1px solid #2e6f40;background:#ffffff;color:#2e6f40;border-radius:10px;padding:8px 14px;cursor:pointer}
input.field{width:100%;min-width:0}
textarea.field{width:100%;resize:none;display:block;padding:8px 10px;white-space:pre-wrap;overflow:auto}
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
