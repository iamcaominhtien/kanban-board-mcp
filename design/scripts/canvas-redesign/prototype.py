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
@container (max-width:780px){.plane .zoom,.plane .minimap{bottom:80px}}
.cv button.tool{position:relative;width:40px;height:40px;padding:0}
.cv button.way{position:relative}
.cv button.tool .toolhint,.cv button.way .toolhint{display:none;pointer-events:none;z-index:9}
.cv button.tool:hover .toolhint,.cv button.tool:focus-visible .toolhint,.cv button.way:hover .toolhint,.cv button.way:focus-visible .toolhint{display:block}
.ways{left:50%;transform:translateX(-50%);bottom:80px}
.cv button.way{display:flex;align-items:center;justify-content:center;width:36px;height:36px;padding:0;border:1px solid transparent;border-radius:8px;background:transparent;font-size:var(--text-s);font-weight:600;cursor:pointer}
.cv button.way.on{background:var(--accent-soft);border-color:var(--accent)}
.plane.commenttool .toast{bottom:136px}
/* a message must not cover the open comment box */
.plane:has(.cpop) .toast{bottom:auto;top:12px;left:12px;transform:none}
.cpop{position:absolute;z-index:5;width:300px;text-align:left;cursor:auto;user-select:text}
.cpop.thread{display:flex;flex-direction:column;gap:8px;padding:10px;background:var(--panel);border:1px solid var(--border);border-radius:var(--radius-m);box-shadow:var(--shadow)}
.cpop.draftbox .composer{box-shadow:var(--shadow)}
.thead{display:flex;align-items:center;gap:8px}
.tbody{display:flex;flex-direction:column;gap:10px;overflow-y:auto;min-height:40px;flex:0 1 auto}
.cpop.thread>*{flex-shrink:0}
.cpop.thread>.tbody{flex-shrink:1}
.msg{display:flex;gap:8px;align-items:flex-start}
.msg .mbody{flex:1;min-width:0;display:flex;flex-direction:column;gap:3px}
.msg .who{display:flex;gap:6px;align-items:center;font-size:var(--text-s)}
.msg .who span:last-child{color:var(--text-muted)}
.msg .words{min-width:0;overflow-wrap:anywhere;font-size:13px;line-height:1.5}
.msg .words.clip{display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
.at{color:var(--accent)}
.avatar.ai{background:var(--info-soft);color:var(--info-text)}
.cv button.link{align-self:flex-start;border:0;background:transparent;padding:0;font-size:var(--text-s);font-weight:700;color:var(--text-muted);cursor:pointer}
.pic svg,.chip>svg{display:block;border-radius:6px}
.pic svg{width:128px;height:88px}
.chip>svg{width:36px;height:25px}
.chips{display:flex;flex-wrap:wrap;gap:4px;padding:0 8px 6px}
.chip{display:inline-flex;align-items:center;gap:6px;padding:3px;border-radius:8px;background:var(--accent-soft);font-size:11px}
.ticket{font-size:var(--text-s);font-weight:800;padding:3px 8px;border-radius:999px;background:var(--accent-soft)}
.aiwork{display:flex;align-items:center;gap:8px;font-size:var(--text-s);font-weight:700;color:var(--info-text)}
.spinner{display:inline-block;animation:spin .8s linear infinite;flex:none}
@keyframes spin{to{transform:rotate(360deg)}}
.aicard b{display:flex;align-items:center;gap:6px;font-size:var(--text-s)}
.dot{width:8px;height:8px;border-radius:50%;background:var(--accent)}
.dot.busy{background:var(--comment)}
.seg{display:flex;gap:2px;padding:2px;border:1px solid var(--border);border-radius:var(--radius-s);flex:none}
.cv .seg button{flex:1;border:0;background:transparent;border-radius:6px;padding:4px;font-size:var(--text-s);cursor:pointer}
.cv .seg button.on{background:var(--accent-soft);font-weight:800}
.thcard{cursor:pointer;flex:none}
.mentions{margin:0 6px 6px;border:1px solid var(--border);border-radius:var(--radius-s);background:var(--panel);box-shadow:var(--shadow);padding:2px}
.cv .mentions button{display:flex;align-items:center;gap:8px;width:100%;border:0;background:transparent;border-radius:6px;padding:4px 6px;text-align:left;cursor:pointer}
.cv .mentions button.on{background:var(--accent-soft)}
.mentions em{margin-left:auto;font-style:normal;font-size:11px;color:var(--text-muted)}
.cmark{position:absolute;border:2px solid var(--comment);border-radius:6px;pointer-events:none}
.cmark.dashed{border-style:dashed}
.cdraw{position:absolute;left:0;top:0;width:100%;height:100%;overflow:visible;pointer-events:none}
.cdraw polyline{fill:none;stroke:var(--comment);stroke-width:3;stroke-linecap:round;stroke-linejoin:round}
.newpin{position:absolute;width:var(--pin);height:var(--pin);border-radius:50% 50% 50% 4px;background:var(--comment);color:var(--on-comment);border:2px solid #ffffff;display:flex;align-items:center;justify-content:center;font-size:var(--text-s);font-weight:800}
.pin.open{outline:3px solid var(--select);outline-offset:1px}
.chover{outline:2px dashed var(--accent) !important;outline-offset:3px;cursor:pointer !important}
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
.pcoms{width:300px;flex:none;align-self:stretch;overflow:auto;display:flex;flex-direction:column;gap:8px;text-align:left}
.pdock{position:relative;display:flex;justify-content:center;padding:8px 12px 12px}
.dock{display:flex;flex-wrap:wrap;justify-content:center;align-items:center;gap:2px;padding:4px;max-width:100%;background:var(--panel);border:1px solid var(--border);border-radius:14px;box-shadow:0 8px 24px rgba(0,0,0,.16)}
.cv .dbtn,.cv .dsize{position:relative;display:flex;align-items:center;justify-content:center;gap:4px;height:34px;min-width:34px;border:0;border-radius:9px;background:transparent;color:var(--text);cursor:pointer;font:inherit;font-weight:600}
.cv .dsize{padding:0 8px;font-variant-numeric:tabular-nums}
.cv .dbtn:hover:not(:disabled),.cv .dsize:hover{background:var(--panel-2)}
.cv .dbtn.on{background:var(--accent-soft);color:var(--text)}
.cv .dbtn:disabled{color:var(--text-off);cursor:default}
.cv .dbtn .toolhint{display:none;pointer-events:none;z-index:9}
.cv .dbtn:hover .toolhint,.cv .dbtn:focus-visible .toolhint{display:block}
.dsep{width:1px;height:20px;margin:0 6px;background:var(--border)}
.dfixed{padding:0 8px;color:var(--text-muted);font-size:12px;font-weight:600}
.pzoom{min-width:44px;text-align:center;font-weight:700;font-size:12px;font-variant-numeric:tabular-nums}
.menu.psizes{position:absolute;bottom:100%;left:50%;transform:translateX(-50%);width:300px;max-height:calc(100vh - 190px);overflow:auto;z-index:9}
.menu.psizes .mi{width:100%;border:0;background:transparent;text-align:left;cursor:pointer}
.menu.psizes .mi.on{background:var(--accent-soft)}
.pcustom{display:flex;flex-direction:column;gap:8px;padding:8px}
.pcustom label{display:flex;flex-direction:column;font-size:var(--text-s)}
.pcustom .field{width:120px}
.device{display:flex;flex-direction:column;flex:none;background:#222824;border:2px solid #3b463f;padding:16px 12px;border-radius:36px}
.device.tablet{border-radius:24px}
.device.desktop,.device.custom{padding:0;border-radius:10px;overflow:hidden}
.device .winbar{display:flex;align-items:center;gap:6px;padding:8px 10px;color:#e8ede9;font-size:12px}
.device .winbar i{width:9px;height:9px;border-radius:50%;background:#6c786f}
.presentwrap .frame .ppin{position:absolute;transform:translate(0,-100%);z-index:2}
.presentwrap .frame .cmark{position:absolute}
.pdraw{position:absolute;inset:0;width:100%;height:100%;fill:none;stroke:var(--comment);pointer-events:none}
.pdraw polyline{vector-effect:non-scaling-stroke;stroke-width:3}
.presentwrap.marking .frame{cursor:crosshair}
.presentwrap .float.ways{position:static;transform:none;align-self:center}
.pcompose{position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);width:320px;z-index:8;box-shadow:var(--shadow);background:var(--panel)}
.pstrip{display:flex;gap:8px;justify-content:center;padding:6px;overflow-x:auto;flex:none}
.pthumb{display:flex;flex-direction:column;align-items:center;gap:4px;border:2px solid transparent;border-radius:8px;background:transparent;padding:4px;cursor:pointer;font-size:var(--text-s)}
.pthumb.on{border-color:var(--accent)}
.tbox{display:block;width:64px;overflow:hidden;background:#fff;color:#1c2620;text-align:left;pointer-events:none}
.pnotes{display:flex;flex-direction:column;gap:8px;width:200px;flex:none}
.pnote{display:flex;gap:6px;background:#fff1a8;color:#4a3b00;border-radius:8px;padding:10px;font-size:var(--text-s);text-align:left}
.presentwrap.pfocus .bar,.presentwrap.pfocus .pdock{display:none}
.pshowbar{position:absolute;right:12px;bottom:12px;z-index:6}
.presentwrap.pfocus .pshowbar{position:absolute}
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
