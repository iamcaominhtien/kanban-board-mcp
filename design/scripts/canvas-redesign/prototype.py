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
.fbody{position:relative;width:100%;height:100%;display:flex;flex-direction:column;align-items:center;gap:14px;padding:40px 24px 28px;box-sizing:border-box;line-height:1.4}
.logo{width:44px;height:44px;flex:none;align-self:flex-start;border-radius:13px;background:#e2793d;box-shadow:inset 0 0 0 11px #e2793d,inset 0 0 0 22px #fbeadd}
.fwrap .fname{position:absolute}
.left{overflow-y:auto}
.left>*{flex-shrink:0}
.plane{touch-action:none;user-select:none;container-type:inline-size}
.plane.handtool,.plane.handtool .frame [data-el]{cursor:grab}
/* a narrow plane: the zoom box and the map stand above the tool bar instead of beside it */
@container (max-width:780px){.plane .zoom,.plane .minimap{bottom:80px}}
.fname{background:var(--plane);padding:1px 5px;margin-left:-5px;border-radius:5px}
.fname .nm{flex:0 1 auto;min-width:0;overflow:hidden;text-overflow:ellipsis}
.fname.tight .fsize{display:none}
.fname.tight .aichip{font-size:0;gap:0;padding:2px 3px}
.fwrap.dim{pointer-events:none}
.fwrap.dim .frame::after{content:"";position:absolute;inset:0;background:color-mix(in srgb,var(--plane) 62%,transparent)}
.cv.dark .float{border-color:#4a5f53}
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
.cpop{position:absolute;z-index:5;width:320px;text-align:left;cursor:auto;user-select:text}
.cpop.thread{display:flex;flex-direction:column;gap:8px;padding:10px;background:var(--panel);border:1px solid var(--border);border-radius:var(--radius-m);box-shadow:var(--shadow)}
.cpop.draftbox{display:flex;flex-direction:column;gap:10px;padding:12px;background:var(--panel);border:1px solid var(--border);border-radius:14px;box-shadow:var(--shadow)}
.cpop.thread{border-radius:14px;padding:12px}
.dhead{display:flex;align-items:center;gap:8px;font-size:13px;white-space:nowrap;overflow:hidden}
.switch{display:flex;gap:2px;padding:2px;border:1px solid var(--border);border-radius:var(--radius-m);background:var(--panel-2)}
.cv .switch .btn{flex:1;height:30px;border:0;font-size:13px}
.cv .switch .btn.on{background:var(--panel);box-shadow:0 1px 3px rgba(0,0,0,.14)}
.right .pane .sec{padding:14px 0 4px}
.empty{width:460px;max-width:calc(100% - 32px);padding:28px 32px 22px;border-radius:20px}
.etitle{font-size:22px;font-weight:800}
.tiles{display:grid;grid-template-columns:repeat(3,1fr);gap:12px;width:100%;margin:6px 0}
.cv .tile{display:flex;flex-direction:column;align-items:center;gap:6px;padding:16px 8px;border:1px solid var(--border);border-radius:12px;background:var(--panel);cursor:pointer}
.cv .tile:hover{background:var(--panel-2)}
.cv .tile.main{border:1.5px solid var(--accent);background:var(--accent-soft)}
.tile b{font-size:14px}.tile small{font-size:12px;color:var(--text-muted)}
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
.avatar.ai{background:var(--ai-soft);color:var(--ai-text)}
.cv button.link{align-self:flex-start;border:0;background:transparent;padding:0;font-size:var(--text-s);font-weight:700;color:var(--text-muted);cursor:pointer}
.pic svg,.chip>svg{display:block;border-radius:6px}
.pic svg{width:128px;height:88px}
.chip>svg{width:36px;height:25px}
.chips{display:flex;flex-wrap:wrap;gap:4px;padding:0 8px 6px}
.chip{display:inline-flex;align-items:center;gap:6px;padding:3px;border-radius:8px;background:var(--accent-soft);font-size:11px}
.ticket{font-size:var(--text-s);font-weight:800;padding:3px 8px;border-radius:999px;background:var(--accent-soft)}
.aiwork{display:flex;align-items:center;gap:8px;font-size:var(--text-s);font-weight:700;color:var(--ai-text)}
.spinner{display:inline-block;animation:spin .8s linear infinite;flex:none}
@keyframes spin{to{transform:rotate(360deg)}}
.aicard b{display:flex;align-items:center;gap:6px;font-size:var(--text-s)}
.dot{width:8px;height:8px;border-radius:50%;background:var(--accent)}
.dot.busy{background:var(--comment)}
.seg{display:flex;gap:2px;padding:2px;border:1px solid var(--border);border-radius:var(--radius-s);flex:none}
.cv .seg button{flex:1;border:0;background:transparent;border-radius:6px;padding:4px;font-size:var(--text-s);cursor:pointer}
.cv .seg button.on{background:var(--accent-soft);font-weight:800}
.thcard{cursor:pointer;flex:none}
.cv .composer .chip button.mdb{padding:2px}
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
.aistatus{display:flex;align-items:center;gap:6px;font-size:var(--text-s);font-weight:700;border-radius:999px;padding:3px 10px;background:var(--ai-soft);color:var(--ai-text)}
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
/* green means selected; violet means AI changed it and you have not looked yet */
.frame.aichanged{outline:2px solid var(--ai);outline-offset:3px;box-shadow:0 0 0 7px color-mix(in srgb,var(--ai) 18%,transparent)}
.fname .fnum{flex:none;min-width:16px;text-align:center;border-radius:4px;background:var(--panel);font-size:11px;font-weight:800}
.aichip{flex:none;display:inline-flex;gap:3px;align-items:center;padding:0 7px;border-radius:999px;background:var(--ai-soft);color:var(--ai-text);font-size:11px;font-weight:800}
.composer{border:1px solid var(--border);border-radius:var(--radius-s);background:var(--panel);flex:none}
.composer:focus-within{border-color:var(--accent)}
.chead{display:flex;align-items:center;gap:2px;padding:3px 6px;border-bottom:1px solid var(--border)}
.cv .composer button.ctab,.cv .composer button.mdb{border:0;background:transparent;border-radius:6px;padding:3px 8px;font-size:12px;cursor:pointer}
.cv .composer button.ctab{color:var(--text-muted);font-weight:600}
.cv .composer button.ctab.on{background:var(--accent-soft);color:var(--text);font-weight:800}
.cv .composer button.mdb:hover{background:var(--panel-2)}
.cv .composer button.attach{display:inline-flex;gap:3px;align-items:center;font-weight:700}
.cv .composer textarea.field{border:0;background:transparent;height:68px;outline:none;font-size:14px;line-height:1.5}
.composer .preview{min-height:58px;padding:8px 10px;font-size:13px;line-height:1.5;overflow-wrap:anywhere}
.cfoot{display:flex;align-items:center;gap:2px;padding:4px 6px 6px}
.cv .composer .cfoot button.mdb{width:28px;height:28px;display:inline-flex;align-items:center;justify-content:center;font-size:13px}
.cfoot span{flex:1;font-size:11px;color:var(--text-muted);white-space:nowrap}
.cv .cfoot .btn{height:32px;padding:0 12px;font-size:13px}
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
.device.turned .disland{left:calc(11px*var(--z));top:50%;width:calc(36px*var(--z));height:calc(124px*var(--z));margin:calc(-62px*var(--z)) 0 0}
.device.tiny .dstatus{visibility:hidden}
.dlens{position:absolute;left:50%;top:calc(8px*var(--z));width:max(4px,calc(8px*var(--z)));height:max(4px,calc(8px*var(--z)));margin-left:calc(-4px*var(--z));border-radius:50%;background:#1f2a33;box-shadow:inset 0 0 0 1px #33414b}
.dspeaker{position:absolute;left:50%;top:calc(46px*var(--z));width:calc(60px*var(--z));height:calc(6px*var(--z));margin-left:calc(-30px*var(--z));border-radius:99px;background:#2b322e}
.dbutton{position:absolute;left:50%;bottom:calc(19px*var(--z));width:calc(58px*var(--z));height:calc(58px*var(--z));margin-left:calc(-29px*var(--z));border-radius:50%;border:max(1.5px,calc(2px*var(--z))) solid #4a534d}
.device.desktop{border-radius:12px;overflow:hidden;background:#fff;box-shadow:0 0 0 1px rgba(40,50,44,.18),0 30px 60px -20px rgba(20,28,23,.45)}
.device.desktop .frame{box-shadow:none}
.device .winbar{position:relative;display:flex;align-items:center;justify-content:center;height:40px;background:#f3f4ef;border-bottom:1px solid #e1e4dc}
.cv.dark .device .winbar{background:#222e27;border-color:#33413a}
.winbar .dots{position:absolute;left:14px;display:flex;gap:8px}
.winbar .dots i{width:12px;height:12px;border-radius:50%;background:#ff5f57}.winbar .dots i:nth-child(2){background:#febc2e}.winbar .dots i:nth-child(3){background:#28c840}
.winbar .address{min-width:40%;max-width:60%;height:28px;line-height:28px;padding:0 14px;border-radius:99px;background:var(--panel);color:var(--text-muted);font-size:12px;text-align:center;overflow:hidden;white-space:nowrap;text-overflow:ellipsis}
/* the stage gives a frame depth and room */
.presentwrap .pbody>.frame{border-radius:12px;box-shadow:0 1px 2px rgba(28,38,32,.1),0 24px 48px -12px rgba(28,38,32,.28)}
.cv.dark .presentwrap .pbody>.frame{box-shadow:0 0 0 1px rgba(255,255,255,.08),0 24px 60px rgba(0,0,0,.6)}
.pbar{position:relative}
.stepper{position:absolute;left:50%;transform:translateX(-50%);display:flex;align-items:center;border:1px solid var(--border);border-radius:var(--radius-m)}
.stepper .btn{height:34px;border:0}
.bar .stepper .sub{min-width:56px;text-align:center;font-weight:700;font-variant-numeric:tabular-nums;color:var(--text)}
.pgrid{flex:1;min-height:0;overflow:auto;display:flex;flex-wrap:wrap;align-content:safe center;justify-content:center;gap:28px 28px;padding:32px}
.cv .gcard{display:flex;flex-direction:column;align-items:center;gap:10px;border:0;background:transparent;padding:0;cursor:pointer}
.gbox{display:block;overflow:hidden;border-radius:10px;background:#fff;color:#1c2620;text-align:left;pointer-events:none;box-shadow:0 0 0 1px rgba(40,50,44,.14),var(--shadow);transition:transform var(--t-hover) ease-out}
.cv .gcard:hover .gbox{transform:translateY(-2px)}
.cv .gcard.on .gbox{outline:2px solid var(--select);outline-offset:4px}
.gname{display:flex;gap:6px;align-items:baseline;font-size:13px}
.gname em{font-style:normal;font-size:11px;font-weight:800;color:var(--text-muted)}
.gname small{color:var(--text-muted);font-size:11px}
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
.presentwrap.pfocus .bar{display:none}
.presentwrap .bar{transition:opacity .25s}
.presentwrap.idle .bar{opacity:0}
.presentwrap.idle .bar:hover,.presentwrap.idle .bar:focus-within{opacity:1}
.ppage{width:auto;min-width:96px;height:34px}
.edgebtn{position:absolute;top:50%;z-index:4;width:40px;height:40px;border-radius:50%;border:1px solid var(--border);background:var(--panel);color:var(--text);display:flex;align-items:center;justify-content:center;opacity:.55;cursor:pointer;box-shadow:var(--shadow)}
.edgebtn:hover,.edgebtn:focus-visible{opacity:1}
.edgebtn.left{left:12px}.edgebtn.right{right:12px}
.cv button.pzoom{border:0;background:transparent;height:34px;cursor:pointer;color:var(--text)}
.crumbs{display:flex;align-items:center;gap:4px;font-size:12px;color:var(--text-muted);white-space:nowrap;overflow:hidden}
.cv .crumbs button{border:0;background:transparent;padding:0;color:var(--text-muted);cursor:pointer}
.pagechip{font-size:13px}
.fchips{display:flex;gap:4px;flex-wrap:wrap}
.cv .fchip{border:1px solid var(--border);border-radius:99px;background:transparent;padding:3px 10px;font-size:12px;cursor:pointer}
.cv .fchip.on{background:var(--accent-soft);border-color:var(--accent);font-weight:700}
.thcard[hidden],.minimap[hidden]{display:none}
.aicard{position:relative}
.cv .aiclose{position:absolute;right:6px;top:6px;border:0;background:transparent;cursor:pointer;color:var(--text-muted)}
.dot.off{background:var(--border-strong)}
.words.long{display:-webkit-box;-webkit-line-clamp:4;-webkit-box-orient:vertical;overflow:hidden}
.pic[role=button]{cursor:zoom-in}
.lightbox svg{width:min(720px,80vw);height:auto;border-radius:12px}
.keys{display:grid;grid-template-columns:auto 1fr;gap:6px 14px;font-size:13px;max-height:52vh;overflow:auto}
.keys kbd{font:600 12px var(--font);background:var(--panel-2);border:1px solid var(--border);border-radius:6px;padding:1px 7px;justify-self:start}
.codeview{display:flex;flex-direction:column;background-image:none}
.codebar{display:flex;align-items:center;gap:12px;padding:10px 16px;background:var(--panel);border-bottom:1px solid var(--border)}
.codebar .switch{width:160px}
.codebody{flex:1;display:flex;gap:16px;padding:16px;min-height:0}
.codebody textarea.field{flex:1;height:100%;font:13px/1.6 ui-monospace,monospace}
.codeprev{flex:1;overflow:auto;display:flex;justify-content:center}
.trying{left:50%;transform:translateX(-50%);top:12px;z-index:6;gap:8px;padding:4px 4px 4px 12px}
.fwrap.running .frame{outline:2px solid var(--accent);outline-offset:3px}
.marquee{position:absolute;border:1.5px solid var(--select);background:color-mix(in srgb,var(--select) 10%,transparent);pointer-events:none;z-index:4}
.fgrip{position:absolute;right:-6px;bottom:-6px;width:12px;height:12px;background:#fff;border:2px solid var(--select);border-radius:3px;cursor:nwse-resize}
.mark{position:absolute;z-index:2;font-size:13px}
.mark.note{background:#fff1a8;color:#4a3b00;border-radius:6px;padding:10px 14px;box-shadow:0 4px 12px rgba(0,0,0,.15);min-width:96px}
.mark.text{color:var(--text);font-weight:700}
.mark.arrow{color:var(--text)}
.mark.comment{width:220px;background:var(--panel);color:var(--text);border:1.5px solid var(--comment);border-radius:12px 12px 12px 3px;padding:10px 12px;box-shadow:var(--shadow);cursor:text}
.mark[contenteditable]:empty::before{content:attr(data-empty);color:var(--text-muted)}
.mark.note[contenteditable]:empty::before{color:#7a6a20}
.pshowbar{position:absolute;right:12px;bottom:12px;z-index:6}
.presentwrap.pfocus .pshowbar{position:absolute}
.presentwrap{flex:1;display:flex;flex-direction:column;min-height:0;position:relative;background:var(--plane)}
.pbody{flex:1;min-height:0;overflow:auto;display:flex;align-items:safe center;justify-content:safe center;gap:24px;padding:16px 24px}
@keyframes grow{from{transform:scaleY(0)}to{transform:scaleY(1)}}
.grow{animation:grow .7s cubic-bezier(.2,.8,.2,1) both;transform-origin:bottom}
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
    js = (HERE / "prototype.js").read_text(encoding="utf-8") + (HERE / "parity.js").read_text(encoding="utf-8")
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
