"""Round 6: Board and shelf first; widgets are added, moved and resized; the gallery."""
from hb import *
import hb
JSC=open('hc.js').read()
CSSC=css('''.K .ly{display:flex;flex-direction:column;justify-content:flex-start;align-items:flex-start}@keyframes jg{0%,100%{transform:rotate(-.28deg)}50%{transform:rotate(.28deg)}}.K .jg{animation:jg .42s ease-in-out infinite}@media (prefers-reduced-motion:reduce){.K .jg{animation:none}}
.K .wd{position:absolute;transition:left .28s cubic-bezier(.2,.9,.3,1),top .28s cubic-bezier(.2,.9,.3,1)}
.K .ov{position:absolute;inset:0;border:0;border-radius:24px;background:transparent;cursor:grab;touch-action:none;padding:0}.K .ov:active{cursor:grabbing}.K .ov:hover{box-shadow:inset 0 0 0 4px #FFF6DC}
.K .mx{position:absolute;left:-10px;top:-10px;width:36px;height:36px;border-radius:50%;border:3px solid #FFFBEE;background:#0E1A3A;color:#FFFBEE;display:grid;place-items:center;cursor:pointer;padding:0}.K .mx:hover{background:#B5371B}
.K .rz{position:absolute;right:8px;bottom:8px;height:34px;border-radius:17px;display:flex;align-items:center;gap:7px;border:0;background:#0E1A3A;color:#FFFBEE;font-size:14px;font-weight:700;padding:0 13px;cursor:pointer;white-space:nowrap}.K .rz:hover{background:#2F55B0}
.K .fr{position:absolute;width:140px;height:140px;border-radius:24px;border:3px dashed #FFF6DC;background:rgba(14,26,58,.55);color:#FFF6DC;display:grid;place-items:center;cursor:pointer}.K .fr:hover{background:rgba(14,26,58,.8)}
.K .drop{position:absolute;display:none;border-radius:24px;border:3px dashed #F8D04A;background:rgba(248,208,74,.22);z-index:1;pointer-events:none}
.K .zs{min-height:36px;padding:0 10px;border:0;border-radius:11px;background:none;font-size:13.5px;font-weight:700;cursor:pointer;color:#0E1A3A;white-space:nowrap}.K .zs:hover{background:#EFE3BC}.K .zs.on{background:#EFE3BC}
.K .pv{height:140px;display:flex;align-items:center;cursor:grab;touch-action:none;width:100%}.K .pv .g{box-shadow:none;cursor:inherit}
@keyframes up{from{transform:translateY(-24px);opacity:0}}.K .gal{animation:up .26s ease-out}@media (prefers-reduced-motion:reduce){.K .gal{animation:none}}''')
WD={ # id: (columns, rows, html, name)
'turnL':(2,2,yL,'Your turn'),'turnW':(3,1,yW,'Your turn'),'turnS':(1,1,yS,'Your turn'),
'revM':(2,1,revM,'Review'),'revS':(1,1,revS,'Review'),'late':(1,1,lateS,'Overdue'),'next':(2,1,nextM,'Next up'),'close':(2,1,closeM,'Ready to close'),'away':(2,1,awayM,'While you were away'),'stuck':(2,1,stuckM,'Waiting on someone'),
'j1':(2,1,lambda:yt(J1(),J1r()),'Ticket'),'j2':(2,1,J2,'Ticket'),'j3':(2,1,J3,'Ticket'),'sumM':(2,1,sumM,'At work'),'listL':(2,2,listL,'At work'),'checks':(2,1,checksM,'Checks'),'queue':(2,1,queueM,'Waiting to start'),'now':(2,1,nowM,'Just now'),'day':(4,1,dayW,'Day so far'),
'useM':(2,1,useM,'Claude usage'),'useS':(1,1,useS,'Claude usage'),'week':(2,1,weekM,'Tokens this week'),'ctx':(2,1,ctxM,'Context used'),
'col':(2,2,colL,'One column'),'done':(1,1,doneS,'Done today'),'people':(2,1,peopleM,'People'),'ai':(2,1,aiM,'Board AI'),
'appsM':(2,1,appsM,'Apps'),'appsS':(1,1,appsS,'Apps'),'openM':(2,1,lambda:ob(openM()),'Open board'),'openS':(1,1,lambda:ob(openS()),'Open board'),'new':(1,1,lambda:nt(newS()),'New ticket')}
CATS=[('now','For you now'),('you','Needs you'),('work','Work going on'),('cost','What it costs'),('board','The board'),('pc','Computer')]
F=lambda i,cat,desc,ids,why='',one=False: dict(id=i,name=WD[ids[0]][3],cat=cat,desc=desc,why=why,sizes=[dict(s=f'{WD[ids[0]][0]} × {WD[ids[0]][1]}',ids=ids)] if one else [dict(s=f'{WD[x][0]} × {WD[x][1]}',ids=[x]) for x in ids])
FAM=[F('turn','you','The question itself. Answer it here.',['turnL','turnW','turnS']),
F('rev','you','Reviews asked of you.',['revM','revS'],'2 reviews are asked of you.'),F('late','you','Tickets past their date.',['late']),
F('next','you','The next ticket nothing blocks.',['next'],'You have no ticket in progress.'),F('close','you','All ticked, and not Done yet.',['close']),
F('away','you','What changed since you left.',['away'],'You were away for 2 h 10 min.'),F('stuck','you','On whom, and for how long.',['stuck']),
F('job','work','One ticket and its progress.',['j2','j3','j1'],'3 tickets are being worked on.',True),F('sum','work','Everybody who works now.',['sumM','listL']),
F('checks','work','Pull requests and their checks.',['checks'],'The checks of 212 failed.'),F('queue','work','Runs in line, and what they wait for.',['queue']),F('now_','work','The last changes.',['now']),F('day','work','Work and waiting, hour by hour.',['day']),
F('use','cost','What is left of the 5 hours.',['useM','useS'],'62% of the 5 hours is used.'),F('week','cost','One cypress for each day.',['week']),F('ctx','cost','How full each run is.',['ctx'],'One run has filled 84%.'),
F('col','board','Any column of the board.',['col']),F('done','board','One star for each ticket.',['done']),F('people','board','What each person has open.',['people']),F('ai','board','Ask about this board.',['ai']),F('open_','board','Opens the app.',['openM','openS']),F('new_','board','Opens an empty ticket.',['new']),
F('apps','pc','Your desktop icons in one place.',['appsM','appsS'])]
A=lambda s:[dict(id=x.split(':')[0],c=int(x.split(':')[1]),r=int(x.split(':')[2])) for x in s.split()]
LAYS={'1610':dict(
 full=A('turnL:0:0 checks:2:1 close:2:0 stuck:4:1 useM:4:0 revS:6:1 late:7:1 week:6:0 appsS:8:1 new:9:1 openM:8:0'),
 board=A('turnW:0:0 late:3:0 useM:4:0 week:6:0 appsS:8:0 new:9:0'),
 shelf=A('turnL:0:0 j1:2:1 j2:2:0 j3:4:1 useM:4:0 revS:6:1 late:7:1 week:6:0 appsS:8:1 new:9:1 openM:8:0'),
 turn=A('turnL:0:0 revM:2:1 checks:4:1 stuck:6:1 next:8:1 close:2:0 away:4:0 day:6:0'),
 side=A('j1:0:4 j2:0:3 j3:0:2 turnL:0:0 revS:2:4 late:2:3 useS:2:2 appsS:2:1 new:2:0'),
 pic=A('turnS:0:0 revS:1:0 useS:2:0'),
 wish=A('week:0:1 useM:2:1 ctx:4:1 revM:6:1 checks:8:1 day:0:0 turnW:4:0 late:7:0 appsS:8:0 new:9:0')),
'169':dict(full=A('turnL:0:0 checks:2:1 close:2:0 stuck:4:1 useM:4:0 next:6:1 week:6:0 revS:8:1 late:9:1 ctx:8:0 done:10:1 new:11:1 openS:10:0 appsS:11:0')),
'219':dict(full=A('turnL:0:0 checks:2:1 close:2:0 stuck:4:1 useM:4:0 next:6:1 week:6:0 day:8:0 people:8:1 now:10:1 revS:12:1 late:13:1 ctx:12:0 done:14:1 new:15:1 openS:14:0 appsS:15:0')),
'916':dict(full=A('turnL:0:1 checks:2:2 stuck:4:2 close:2:1 useM:4:1 week:0:0 revS:2:0 late:3:0 openM:4:0'))}
def inert(h): return re.sub(r' onClick="[^"]*"','',h).replace('<button','<div').replace('</button>','</div>')
MIN='<svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true"><path d="M2 7H12" stroke="currentColor" stroke-width="3" stroke-linecap="round"></path></svg>'
PLUS='M12 5V19M5 12H19'
def wlayer():
    s=''
    for i,(c,r_,f,n) in WD.items():
        w,h=sz(c),sz(r_)
        ed=f'<button class="ov" aria-label="Move {n}. Arrow keys move it, Delete takes it off." onPointerDown="{{{{ w.{i}.down }}}}" onKeyDown="{{{{ w.{i}.key }}}}"></button>'+iff(f'w.{i}.more',f'<button class="rz" aria-label="Change {n} to {{{{ w.{i}.next }}}}" onClick="{{{{ w.{i}.grow }}}}">{ico("M4 12H20M8 8L4 12L8 16M16 8L20 12L16 16",15,w=3)}{{{{ w.{i}.next }}}}</button>')+f'<button class="mx" aria-label="Take {n} off Home" onClick="{{{{ w.{i}.off }}}}">{MIN}</button>'
        s+=iff('on.'+i,f'<div class="wd" style="left: {{{{ w.{i}.x }}}}px; top: {{{{ w.{i}.y }}}}px; width: {w}px; height: {h}px"><div class="{{{{ jig }}}}">{wire(f())}</div>{iff("edit",ed)}</div>')
    return s
def gallery():
    cards=''
    for f in FAM:
        k='f.'+f['id']; pv=''
        for n,z in enumerate(f['sizes']):
            c,r_,fn,_=WD[z['ids'][0]]; w,h=sz(c),sz(r_); q=min(1,288/w,140/h)
            pv+=iff(f'{k}.s{n}',f'<div style="width: {w*q:.0f}px; height: {h*q:.0f}px; flex-shrink: 0"><div style="width: {w}px; height: {h}px; transform: scale({q:.4f}); transform-origin: 0 0">{inert(fn())}</div></div>')
        zs=''.join(f'<button class="{{{{ {k}.c{n} }}}}" onClick="{{{{ {k}.g{n} }}}}">{z["s"]}</button>' for n,z in enumerate(f['sizes']))
        cards+=iff(k+'.show',f'<div style="width: 288px; display: flex; flex-direction: column"><div class="pv" onPointerDown="{{{{ {k}.down }}}}">{pv}</div><div style="font-size: 17px; font-weight: 700; letter-spacing: -.01em; margin-top: 10px">{f["name"]}</div><div style="font-size: 14px; line-height: 1.35; color: #45506B; margin-top: 1px">{{{{ {k}.text }}}}</div><div style="display: flex; justify-content: space-between; align-items: center; margin-top: 9px"><div style="display: flex; gap: 2px; margin-left: -10px">{zs}</div><button class="{{{{ {k}.cls }}}}" aria-label="{{{{ {k}.btn }}}} {f["name"]}" style="min-height: 38px; padding: 0 17px" onClick="{{{{ {k}.go }}}}">{{{{ {k}.btn }}}}</button></div></div>')
    nav=f'<div style="width: 232px; flex-shrink: 0; padding: 22px 16px 18px 20px; box-sizing: border-box; display: flex; flex-direction: column; background: #F3E9C8"><div style="font-size: 27px; font-weight: 800; letter-spacing: -.035em; margin: 2px 0 14px 4px">Widgets</div><input aria-label="Find a widget" placeholder="Find a widget" value="{{{{ q }}}}" onChange="{{{{ typeQ }}}}" style="min-height: 44px; width: 100%; box-sizing: border-box; border: 2px solid {INK}; border-radius: 14px; background: #fff; padding: 0 13px; font: inherit; font-size: 15px; color: {INK}; margin-bottom: 10px; flex-shrink: 0">'+each('cats','x','<button class="{{ x.cls }}" style="min-height: 42px; flex-shrink: 0" onClick="{{ x.go }}"><span>{{ x.name }}</span><span style="font-weight: 500">{{ x.n }}</span></button>',6)+'</div>'
    head='<div style="display: flex; justify-content: space-between; align-items: center; padding: 18px 26px 12px 28px; flex-shrink: 0"><div><b style="font-size: 21px; letter-spacing: -.02em">{{ catT }}</b><span style="font-size: 14px; color: #45506B; margin-left: 14px">Drag one down to its place, or press Add.</span></div><div style="display: flex; gap: 8px"><button class="bt l" style="min-height: 42px" onClick="{{ closeGal }}">Arrange</button><button class="bt" style="min-height: 42px" onClick="{{ done }}">Done</button></div></div>'
    no=iff('nofind','<div style="padding: 40px 0; width: 100%"><b style="font-size: 20px">No widget matches “{{ q }}”</b><div style="font-size: 15px; margin: 4px 0 16px">Try a word such as review, tokens or people.</div><button class="bt" onClick="{{ clearQ }}">Show all again</button></div>')
    return iff('gal',f'<div class="gal" role="dialog" aria-label="Add widgets" style="position: absolute; left: {{{{ galX }}}}px; top: 44px; width: {{{{ galW }}}}px; height: {{{{ galH }}}}px; background: #FFFBEE; color: {INK}; border-radius: 28px; overflow: hidden; display: flex; box-shadow: 0 20px 50px rgba(5,12,34,.6); z-index: 9">{nav}<div style="flex: 1; min-width: 0; display: flex; flex-direction: column">{head}<div style="flex: 1; overflow-y: auto; padding: 6px 20px 26px 28px; display: flex; flex-wrap: wrap; gap: 26px 26px; align-content: flex-start">{cards}{no}</div></div></div>')
LYC=[LY[1],LY[0]]+LY[2:]
def mk2(k,layout='full',proj=0,menu='',inter=False,wish=False,edit=False,gal=False,cat='now',own=None,q='',tools=False):
    b,W,H_,js=hb.mk(k,layout,proj,menu,inter,wish)
    nc={'1610':10,'169':12,'219':16,'916':6}[k];x0=round((W-(nc*154-14))/2)
    # the old static widget layers go; one movable layer takes their place
    st=''.join(x for x in[hb_layers(k,layout,x0,H_)]); assert st in b; b=b.replace(st,wlayer()+f'<div class="drop"></div>'+each('free','x',f'<button class="fr" aria-label="Add a widget here" style="left: {{{{ x.x }}}}px; top: {{{{ x.y }}}}px" onClick="{{{{ openGal }}}}">{ico(PLUS,40,w=2.6)}</button>',2))
    b=b.replace(CSSB,CSSB+CSSC,1).replace('<img class="bg"','<img class="bg" draggable="false" onContextMenu="{{ menuGal }}" onPointerDown="{{ hold }}" onPointerUp="{{ unhold }}" onPointerLeave="{{ unhold }}"',1)
    b=b.replace(iff('full_',COL,'true'),iff('full_','<div style="opacity: {{ boardO }}; pointer-events: {{ boardP }}">'+COL+'</div>','true'),1)
    a=b.index('<div style="position: absolute; left: '+str(x0)+'px; top: {{ chipY }}px'); z=b.index('<sc-if value="{{ open.proj }}"'); b=b[:a]+iff('chipOn',b[a:z],'true')+b[z:]
    a=b.index(f'<div style="position: absolute; right: {x0}px; top: 48px'); z=b.index('</button></div>',a)+15
    pill=b[a:z].replace('10px">',f'10px"><button class="chip" onClick="{{{{ openGal }}}}">{ico(PLUS,20,STAR,3)}Widgets</button>',1); b=b[:a]+iff('live',pill,'true')+b[z:]
    bar=iff('arr',f'<div style="position: absolute; left: {(W-min(W-80,820))//2}px; top: 44px; width: {min(W-80,820)}px; box-sizing: border-box; background: #FFFBEE; color: {INK}; border-radius: 24px; box-shadow: 0 20px 50px rgba(5,12,34,.6); padding: 14px 16px 14px 24px; display: flex; align-items: center; gap: 10px; z-index: 9"><div style="flex: 1; font-size: 15px; line-height: 1.35"><b style="font-size: 18px">Arrange widgets</b><br>Drag to move. Drop on another to swap.</div><button class="bt l" onClick="{{{{ back }}}}">Put back</button><button class="bt l" onClick="{{{{ openGal }}}}">Add widgets</button><button class="bt" onClick="{{{{ done }}}}">Done</button></div>')
    b=b.replace(dock(k),gallery()+bar+dock(k),1).replace('top: 48px; background: #FFFBEE; border-radius: 24px; min-height: 48px','top: {{ toastY }}px; background: #FFFBEE; color: #0E1A3A; border-radius: 24px; min-height: 48px',1)
    if k=='1610':
        g0=b.index('gap: 6px; margin-top: 12px">')+28; g1=b.index('</div><label for="wish"')
        b=b[:g0]+''.join(f'<button class="{{{{ lc.{n} }}}}" onClick="{{{{ go.{n} }}}}">{m}<div style="font-size: 15.5px; font-weight: 700; margin-top: 7px">{t}</div><div style="font-size: 13px; line-height: 1.25; color: #45506B">{d}</div></button>' for n,t,d,m in LYC)+b[g1:]
        b=b.replace('>Move widgets</button>','>Arrange widgets</button>')
    b=b.replace('Each layout keeps its own changes.</div></div>'+SL('Board'),'Each layout keeps its own changes.</div></div>'+SL('Board and shelf')) if inter else b
    tall=k=='916'
    cfg=dict(W=W,H=H_,x0=x0,nc=nc,k=k,tall=tall,total=5,board=3 if k=='1610' else 4,maxR=4 if tall else 3)
    init=dict(layout=layout,proj=proj,days=7,menu=menu,asking=True,preview=wish,edit=edit,gal=gal,cat=cat)
    if own: init['own']={layout:own}
    js=f'const CFG = {json.dumps(cfg)};\nconst INIT = {json.dumps(init)};\nconst SIZE = {json.dumps({i:v[:2] for i,v in WD.items()})};\nconst LABEL = {json.dumps({i:v[3] for i,v in WD.items()})};\nconst CATS = {json.dumps(CATS)};\nconst FAM = {json.dumps(FAM,ensure_ascii=False)};\nconst LAYS = {json.dumps(LAYS[k])};\n'+JSC
    if q: js=js.replace("q: '', cat: 'now'",f"q: '{q}', cat: 'now'",1)
    js=js.replace("', cat: 'now', snap","', snap")
    return b,W,H_,js
def SL(t): 
    CAR='<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" aria-hidden="true"><path d="M6 9L12 15L18 9"></path></svg>'
    return f'<span style="display: inline-flex; align-items: center; gap: 9px; min-height: 42px; padding: 0 15px; border-radius: 12px; background: #EFE3BC; font-size: 15px; font-weight: 700; white-space: nowrap">{t} {CAR}</span>'
def hb_layers(k,layout,x0,H_):
    top=lambda rb,sp=1:H_-86-154*rb-(154*sp-14); b=''
    for n,cells in layouts(k).items():
        inner=''.join(f'<div style="position: absolute; left: {x0+c[0]*154}px; top: {top(c[1],c[3] if len(c)>3 else 1)}px">{wire(c[2])}</div>' for c in cells); b+=iff('is.'+n,inner,'true' if n==layout else 'false')
    return b
IDX.clear()
def out2(n,t,*a,**k):
    b,W,H_,js=mk2(*a,**k); h=kit.page(t,b,W,H_,js).replace('<helmet>','<helmet>\n'+FONT,1)
    open(f'{OUT}/{n}.dc.html','w').write(h); IDX[n]=dict(title=t,w=W,h=H_)
FULL=LAYS['1610']['full']
if __name__=='__main__':
    out2('HomeActive','Home, Board and shelf — try it','1610',inter=True)
    out2('HaFull','1. Board and shelf, the default','1610'); out2('HaBoard','2. Board','1610','board')
    out2('HaTurn','4. Your turn','1610','turn'); out2('HaSide','5. Side','1610','side'); out2('HaPic','6. Picture','1610','pic'); out2('HaShelf','3. Shelf','1610','shelf')
    out2('Ha60','A busy project: 60 tickets, 23 shown','1610',proj=1); out2('HaMenu','The Layouts menu','1610',menu='lay'); out2('HaWish','A wish to AI, as a preview','1610',wish=True); out2('HaEmpty','Nothing changed in the period','1610',proj=2)
    out2('Ha169','16:9, 60 tickets','169',proj=1); out2('Ha219','21:9','219'); out2('Ha916','Upright','916')
    out2('HaSet','Settings, from the gear','1610',menu='set',inter=True)
    out2('WgTry','The widget gallery — try it','1610',edit=True,gal=True,inter=True)
    out2('WgAll','A category','1610',edit=True,gal=True,cat='work')
    out2('WgFree','Arrange: a widget was taken off','1610',edit=True,own=[x for x in FULL if x['id'] not in('stuck','late')])
    out2('WgRow','A third row: the board makes room','1610',own=FULL+A('ctx:0:2 people:2:2 j2:4:2 j3:6:2 next:8:2'))
    out2('WgNone','Nothing found','1610',edit=True,gal=True,q='calendar')
    json.dump(IDX,open('out/hc.json','w'))
