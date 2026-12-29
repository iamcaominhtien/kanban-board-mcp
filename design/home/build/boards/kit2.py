"""Second round: a painting as the ground, paper plates on it."""
import kit
from kit import *
U=dict(sunrise='23bcb4aaf83eeb305420dd2b606d59ce',lilies='f6f4e04d6806edcb3bf170f645e350fe',starry='b1534fc9ebac6978704b4187af8202d3',city='ae8020b2b10e5afbd7a4218e1bc3bba5',magpie='b28e523c5e81a04b77886eb9b5df128b',flowers='6a83c53214b75467eb9042723d064963',sunrise_loop='3f20082082af8a767af1af45056b35b3',lilies_loop='7d5e5137bb15965dbf5b73d61eb23e06',starry_loop='723a05ab75cb2b37ccdb5f0a1aeb2593',city_loop='a06bacf4d2e96002d03eb999b4533808',magpie_loop='b284e3477db1fc026fc88150e49387b7',boat_row='554366a2caa66f6f72690811085b7d7a',boat_wait='fc895df1de83a1102acc16e4657e08db',boat_quiet='fbf750863bcba97bd8c1421168a25ed4',sunrise_s='1cb20216a5e34949ae0480e054aebda4',lilies_s='716d412dc96a4f46f54c1f6b38f33606',starry_s='6d978814617410be016c4a62d56917bf',city_s='e3db86a15c951d2ef990ed8206ba8be2',magpie_s='6363ea7554fba0e460bdfcd338509f22',flowers_s='1d9f10926e96be0e6a1f2cf8e721811c')
U={k:'/_blob/'+v for k,v in U.items()}
SCENE=[('sunrise','Impression, Sunrise','after Claude Monet, 1872'),('lilies','Water Lilies','after Claude Monet, 1906'),('starry','The Starry Night','after Vincent van Gogh, 1889'),('city','Snowy city','an original pixel scene'),('magpie','The Magpie','after Claude Monet')]
kit.CSS+='''
.scr{background:#46524A;color:#1E2A22}
.bg{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;display:block}
.pl{background:#FCFCFA;color:#1E2A22;border-radius:12px;box-sizing:border-box;box-shadow:0 0 0 1px rgba(20,32,25,.4),0 3px 8px rgba(8,18,12,.32)}
.pl .sub{color:#53635A}.pl .lab,.day .pl .lab{color:#23552F}
.dk .pl{background:#16241C;color:#F3F8F4}.dk .pl .sub{color:#B7C9BE}.dk .pl .lab{color:#A9DDB7}
.pl .row{background:#EEF4F0;color:#1E2A22}.pl .row:hover{background:#E1ECE5}.pl .row .k{color:#53635A}
.pl .ghost{border-color:#8FA396}.pl .ghost:hover{background:#EEF5F0}.dk .pl .ghost:hover{background:#284232}
.pl .app:hover{background:#EEF4F0}
.pl input.dk{border-color:#8FA396;background:#fff;color:#1E2A22}.pl input.dk::placeholder{color:#5B6B60}
.sysbar{background:rgba(22,36,28,.82);border-color:#B7C9BE;color:#F3F8F4}
.cc{position:relative;padding:15px 28px 24px;display:flex;flex-direction:column;gap:4px;color:#1E2A22!important;background:#FCFCFA!important}
.cc>svg.edge{position:absolute;inset:0;overflow:visible;pointer-events:none}
.cc .t1{font-size:17px;font-weight:700;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.cc .t2{font-size:14px;font-weight:600;line-height:1.35;flex-grow:1}
.av.out{border-radius:10px;background:#fff;color:#1E2A22;border:2px dashed #1E2A22}
.av.out.s{border-radius:7px;border-width:1.5px}
.boat{position:absolute;pointer-events:none}
.tag{display:inline-flex;align-items:center;gap:7px;height:30px;padding:0 11px;font-size:13px;font-weight:700;border-radius:8px;white-space:nowrap}
.tag .mono{font-weight:500}
.lnk{display:flex;align-items:center;gap:10px;min-height:44px;width:100%;border:0;border-top:1px solid #DCE6DF;background:none;color:inherit;font-size:14px;font-weight:600;text-align:left;cursor:pointer;padding:0}
.lnk b{font-size:18px;min-width:22px}.lnk .sub{margin-left:auto;font-weight:500;font-size:13px}
.lnk:hover{color:#2E6F40}.dk .lnk{border-color:#3A5445}
.bar{height:12px;border-radius:6px;background:#DCE6DF;overflow:hidden}.dk .bar{background:#31503D}.bar i{display:block;height:100%;border-radius:6px;background:#2E6F40}
@keyframes sail{from{transform:translateX(0)}to{transform:translateX(26px)}}
.sail{animation:sail 9s ease-in-out infinite alternate}
.still .sail{animation:none}
'''
kit.NAME['CC']='Claude Code, yours'
_av=kit.av
def av(who,s=''):
    if who!='CC': return _av(who,s)
    n=15 if s else 18
    return f'<span class="av out {s}"><svg width="{n}" height="{n}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 7L10 12L5 17M13 17H19"></path></svg></span>'
kit.av=av
def pl(b,w,pad=18,extra=''): return f'<div class="pl" style="width: {w}px; padding: {pad}px{extra}">{b}</div>'
def rr2(w,h,r=12): return rr(w,h,r)
MC={'run':('#2E6F40','#23552F'),'wait':('#C08A12','#7A5600'),'quiet':('#8FA396','#53635A'),'failed':('#C4432A','#A33420'),'seen':('#8FA396','#53635A')}
def card(k,title,who,done,total,step,since,mode='run',st='progress',w=376,h=156,name=None,tail=None,extra=''):
    p=(done/total*100) if total else 0; path=rr2(w,h); col,tc=MC[mode]; kit.NCOM[0]+=1; n=kit.NCOM[0]; com=''
    if mode=='run' and p: com=f'<style>@keyframes cm{n}{{0%{{offset-distance:0%;opacity:0}}12%{{opacity:1}}80%{{opacity:1}}100%{{offset-distance:{p}%;opacity:0}}}}</style><span class="comet" style="offset-path: path(\'{path}\'); animation: cm{n} {2.4+n%3*.5:.1f}s cubic-bezier(.4,0,.3,1) infinite"></span>'
    line=f'<path d="{path}" pathLength="100" fill="none" stroke="{col}" stroke-width="4" stroke-linecap="round" stroke-dasharray="{p} 100"></path>' if p else ''
    dash=' stroke-dasharray="7 6"' if mode=='seen' else ''
    b=' class="bob"' if mode=='run' else ''
    right=tail if tail is not None else (f'{done} of {total} · {since}' if total else since)
    return f'''<div class="pl cc" style="width: {w}px; height: {h}px; flex-shrink: 0{extra}"><svg class="edge" width="{w}" height="{h}" aria-hidden="true"><path d="{path}" fill="none" stroke="{'#8FA396' if mode=='seen' else '#CBD8CF'}" stroke-width="{2 if mode=='seen' else 4}"{dash}></path>{line}</svg>{com}<div class="mono" style="display: flex; justify-content: space-between; font-size: 13px; color: #53635A"><span>{k}</span><span style="display: inline-flex; align-items: center; gap: 6px"><span style="width: 9px; height: 9px; border-radius: 3px; background: {SC[st]}"></span>{SN[st]}</span></div><div class="t1">{esc(title)}</div><div class="t2" style="color: {tc}">{esc(step)}{'<span class="caret"></span>' if mode=='run' else ''}</div><div style="display: flex; justify-content: space-between; font-size: 13px; color: #53635A"><span>{name or kit.NAME[who]}</span><span>{right}</span></div><span class="tip" style="offset-path: path('{path}'); offset-distance: {p}%"><span{b} style="display: block">{av(who)}</span></span></div>'''
C1=('KAN-140','Filter bar keeps its state','FE',3,5,'Asks: in the URL, or only in memory?','2 min','wait')
C1R=('KAN-140','Filter bar keeps its state','FE',3,5,'Writing the test for the URL params','12 min','run')
C2=('KAN-145','Import retries after a dropped connection','BE',2,6,'Running cargo test -p kb-files','31 min','run')
C3=('KAN-158','Guide page for shared filters','CC',4,5,'Editing docs/filters.md','4 min','run')
CARDS=[C1,C2,C3]
def strip(cs=CARDS,extra=''): return f'<div style="display: flex; gap: 16px">{"".join(card(*c) if isinstance(c,tuple) else c for c in cs)}{extra}</div>'
def boat(x,y,s,mode,tag='',who=None,flip=False,word=None,sail=True):
    """x, y: the middle of the hull on the 1600 x 1000 screen."""
    w,h=420*s,330*s; src=U[{'run':'boat_row','wait':'boat_wait','quiet':'boat_quiet'}[mode]]
    dim='; opacity: .8' if s<.6 else ''
    img=f'<img src="{src}" alt="" style="position: absolute; left: 0; top: 0; width: {w:.0f}px; height: {h:.0f}px{"; transform: scaleX(-1)" if flip else ""}{dim}">'
    wd={'run':'','wait':'asks you','quiet':'quiet'}[mode] if word is None else word
    dot={'run':'#2E6F40','wait':'#C08A12','quiet':'#8FA396'}[mode]
    t=f'<span class="pl tag" style="position: absolute; left: {w*.51:.0f}px; top: {h*.72:.0f}px; transform: translateX(-50%)">{av(who,"s") if who else ""}<span class="mono">{tag}</span>{f"<span style=&quot;display: inline-flex; align-items: center; gap: 6px&quot;><span style=&quot;width: 8px; height: 8px; border-radius: 50%; background: {dot}&quot;></span>{wd}</span>".replace("&quot;",chr(34)) if wd else ""}</span>' if tag else ''
    return f'<div class="boat{" sail" if mode=="run" and sail else ""}" style="left: {x-w*.51:.0f}px; top: {y-h*.55:.0f}px; width: {w:.0f}px; height: {h:.0f}px">{img}{t}</div>'
B3=lambda: boat(860,430,.55,'run','KAN-158','CC',True)+boat(700,585,.78,'wait','KAN-140','FE')+boat(230,560,.92,'run','KAN-145','BE')
def bgimg(s='sunrise',loop=False): return f'<img class="bg" src="{U[s+("_loop" if loop else "")]}" alt="">'
def status(head='3 at work',sub='1 waits for your answer, 2 to review',w=456):
    return pl(f'<div style="font-size: 40px; font-weight: 800; letter-spacing: -.03em; line-height: 1.05">{head}</div><div class="sub" style="font-size: 16px; margin-top: 7px">{sub}</div>',w,20)
def lnk(n,t,s): return f'<button class="lnk">{f'<b>{n}</b>' if n!='' else ''}{t}<span class="sub">{s}</span></button>'
Q=f'<div style="display: flex; gap: 10px; align-items: center; margin-top: 14px">{av("FE")}<div><div style="font-size: 14px; font-weight: 700">Frontend team asks</div><div class="sub" style="font-size: 13px">KAN-140 · waiting 2 min</div></div></div><div style="font-size: 15px; line-height: 1.4; font-weight: 600; margin: 10px 0">Keep the filter state in the URL, or only in memory?</div><div style="display: flex; flex-direction: column; gap: 7px"><button class="opt on"><i></i>In the URL</button><button class="opt"><i></i>Only in memory</button></div><button class="btn" style="width: 100%; margin-top: 9px">Answer and resume</button>'
def head(t,r=''): return f'<div style="display: flex; justify-content: space-between; align-items: baseline"><span class="lab" style="font-size: 14px">{t}</span><span class="sub" style="font-size: 13px">{r}</span></div>'
def turn(w=328,q=True,n=4): return pl(head('Your turn',str(n))+(Q if q else '')+'<div style="height: 12px"></div>'+lnk(2,'to review','KAN-156, KAN-155')+lnk(1,'overdue','KAN-160, since Monday'),w,18,'; padding-bottom: 6px')
def usage(w=328,p=62,t='opens again 16:40',warn=False):
    c='#C08A12' if warn else '#2E6F40'
    return pl(head('Claude usage','read 4 min ago')+f'<div style="display: flex; align-items: baseline; gap: 8px; margin: 8px 0 8px"><span style="font-size: 40px; font-weight: 800; letter-spacing: -.03em; line-height: 1">{p}%</span><span class="sub" style="font-size: 14px">of 5 hours, {t}</span></div><div class="bar"><i style="width: {p}%; background: {c}"></i></div><div style="display: flex; justify-content: space-between; font-size: 14px; margin-top: 12px"><span>This week</span><span style="font-weight: 700">41%</span></div><div class="bar" style="height: 6px; margin-top: 5px"><i style="width: 41%"></i></div>',w)
def appsq(z=156): return f'<button class="pl" aria-label="Open apps" style="width: {z}px; height: {z}px; border: 0; padding: 0; cursor: pointer; display: grid; grid-template-columns: repeat(3, 36px); gap: 8px; align-content: center; justify-content: center">'+''.join(app(i,True).replace('width: 30px; height: 30px','width: 36px; height: 36px') for i in range(9))+'</button>'
def btns(): return '<div style="width: 156px; display: flex; flex-direction: column; gap: 8px">'+''.join(f'<button class="{"btn" if i==0 else "btn2"}" style="min-height: 47px; width: 156px; {"" if i==0 else "border-color: #6F8577"}">{t}</button>' for i,t in enumerate(['Open board','New ticket','Arrange']))+'</div>'
def corner(): return put(1240,752,btns())+put(1412,752,appsq())
def plaque(i=0): return f'<div class="pl" style="height: 48px; padding: 0 6px 0 16px; display: flex; align-items: center; gap: 12px; font-size: 13px"><span><b>{SCENE[i][1]}</b> <span class="sub">{SCENE[i][2]}</span></span><button class="ghost" style="min-height: 38px; padding: 0 12px; font-size: 13px; border: 0">Change</button></div>'
def scr(inner,cls=''): return f'<div class="scr {cls}">{inner}</div>'
def home(scene='sunrise',cards=CARDS,boats=None,st=None,rail=None,cls='',loop=False,mid='',cor=True,plq=True,extra=''):
    i=[s[0] for s in SCENE].index(scene) if scene in [s[0] for s in SCENE] else 0
    s=bgimg(scene,loop)+(boats if boats is not None else (B3() if scene=='sunrise' else ''))
    s+=put(48,48,st or status())+mid+put(48,752,strip(cards) if isinstance(cards,list) else cards)
    s+=put(1240,48,rail if rail is not None else turn()+'<div style="height: 16px"></div>'+usage())
    if cor: s+=corner()
    if plq: s+=put(48,936,plaque(i))
    return scr(s+'<div class="sysbar" style="left: 620px; width: 420px">Dock or taskbar</div>'+extra,cls)
def fact(n,t): return f'<div style="min-width: 104px"><div style="font-size: 44px; font-weight: 800; letter-spacing: -.03em; line-height: 1">{n}</div><div class="sub" style="font-size: 15px; margin-top: 6px">{t}</div></div>'
def lock(scene='sunrise',boats=None,head_='3 at work',sub='One waits for you since 14:30',facts=((1,'to answer'),(2,'to review'),(2,'done today')),names=False,cls='',sys=True,loop=False,cards=CARDS,w=1000,extra=''):
    s=bgimg(scene,loop)+(boats if boats is not None else (B3() if scene=='sunrise' else ''))
    if sys: s+='<div class="w" style="left: 560px; top: 56px; width: 480px; height: 150px; border: 1.5px dashed rgba(255,255,255,.75); border-radius: 16px; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 6px; background: rgba(22,36,28,.82); color: #F3F8F4"><span style="font-size: 64px; font-weight: 700; letter-spacing: -.03em; line-height: 1">14:32</span><span style="font-size: 14px">Clock, drawn by the system</span></div><div class="w" style="left: 640px; top: 908px; width: 320px; height: 52px; border: 1.5px dashed rgba(255,255,255,.75); border-radius: 26px; display: flex; align-items: center; justify-content: center; font-size: 14px; background: rgba(22,36,28,.82); color: #F3F8F4">Password, drawn by the system</div>'
    if names: s+=put(220,706,strip(cards))
    else: s+=put((1600-w)//2,728,pl(f'<div style="display: flex; align-items: center; justify-content: space-between; gap: 28px"><div><div style="font-size: 44px; font-weight: 800; letter-spacing: -.03em; line-height: 1.05">{head_}</div><div class="sub" style="font-size: 17px; margin-top: 8px">{sub}</div></div><div style="display: flex; gap: 26px">{"".join(fact(*f) for f in facts)}</div></div>',w,28))
    return scr(s+extra,cls)
