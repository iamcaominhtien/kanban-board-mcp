"""Round 4: widgets on one grid, in the paint of The Starry Night; then layouts."""
import json,random,math,re,os
from dirs import *
NI,CO,SKY,PALE,MILK,STAR,MOON,CYP,LEAF,RED='#13224A','#2F55B0','#A3C1EA','#D6E3F7','#F7F0D8','#F8D04A','#F4A02C','#1D3B30','#A5CBA0','#D9482B'
INK='#0E1A3A'; U_,GP=140,14
def sz(n): return n*U_+(n-1)*GP
CSSW=css('''.K,.K *{box-sizing:border-box}.K{font-family:'Bricolage Grotesque','Plus Jakarta Sans',sans-serif;color:#0E1A3A}
.K .g{position:relative;border-radius:24px;overflow:hidden;display:block;flex-shrink:0;border:0;padding:0;font:inherit;text-align:left}
.K .g>svg.a{position:absolute;inset:0;pointer-events:none}.K .p{position:relative;padding:15px 18px 14px;height:100%;display:flex;flex-direction:column}
.K .n{font-weight:800;letter-spacing:-.05em;line-height:.84}.K .h{font-size:14px;font-weight:700;line-height:1.15}.K .s{font-size:13.5px;font-weight:500;line-height:1.3}
.K .b{font-weight:700;letter-spacing:-.02em;line-height:1.12}.K .an{border:0;border-radius:14px;font:inherit;font-weight:700;font-size:15px;min-height:44px;cursor:pointer;flex:1}
.K div.an{display:flex;align-items:center;justify-content:center}
.scr .g{box-shadow:0 10px 24px rgba(5,12,34,.42)}
@keyframes tw{50%{transform:scale(1.12)}}.tw{transform-box:fill-box;transform-origin:center;animation:tw 3.2s ease-in-out infinite}@keyframes sp{to{transform:rotate(360deg)}}.sp{transform-box:fill-box;transform-origin:center;animation:sp 60s linear infinite}
@media (prefers-reduced-motion:reduce){.tw,.sp{animation:none}}''')
def rings(cx,cy,R,cols,core=None,step=7,sw=5.4,seed=3,r0=None,op=1,arc=1):
    """Brush strokes round a star, the way the painting does it."""
    r=random.Random(seed);s='';q=r0 or 9;i=0
    while q<=R:
        n=max(5,int(2*math.pi*q/17));L=2*math.pi*q/n
        s+=f'<circle cx="{cx}" cy="{cy}" r="{q}" fill="none" stroke="{cols[i%len(cols)]}" stroke-width="{sw}" stroke-linecap="round" stroke-dasharray="{L-7.5:.1f} 7.5" stroke-dashoffset="{r.random()*L:.1f}"></circle>';q+=step;i+=1
    c=f'<circle class="tw" cx="{cx}" cy="{cy}" r="{(r0 or 9)-3}" fill="{core}"></circle>' if core else ''
    return f'<g opacity="{op}">{s}</g>{c}'
def wind(w,y,cols,n=4,amp=9,seed=1,step=8,sw=5):
    r=random.Random(seed);s=''
    for i in range(n):
        yy=y+i*step;d=f'M{-r.randint(0,40)} {yy}'+''.join(f'q40 {-amp*2 if k%2==0 else amp*2} 80 0' for k in range(w//80+3))
        s+=f'<path d="{d}" fill="none" stroke="{cols[i%len(cols)]}" stroke-width="{sw}" stroke-linecap="round" stroke-dasharray="{r.randint(24,40)} 9 {r.randint(12,22)} 9"></path>'
    return s
def g(c,r,bg,body,art='',fg=INK,tag='div',at='',st=''):
    w,h=sz(c),sz(r)
    return f'<{tag} class="g" {at} style="width: {w}px; height: {h}px; background: {bg}; color: {fg}; {"cursor: pointer; " if tag=="button" else ""}{st}"><svg class="a" width="{w}" height="{h}" viewBox="0 0 {w} {h}" aria-hidden="true">{art}</svg>{body}</{tag}>'
def p(b,st=''): return f'<div class="p" style="{st}">{b}</div>'
def H(t,r=''): return f'<div class="h" style="display: flex; justify-content: space-between; gap: 8px"><span>{t}</span><span style="font-weight: 500">{r}</span></div>'
def num(n,z=58,st=''): return f'<div class="n" style="font-size: {z}px; {st}">{n}</div>'
BOT='margin-top: auto'
def ans(t,on): return f'<button class="an" style="background: {INK if on else "#FFE9BF"}; color: {"#FFF6DC" if on else INK}">{t}</button>'
WARM=['#F8D04A','#FBE08A','#F7B93E']
# ---------- needs you: warm
def turnL(): return g(2,2,MOON,p(H('Frontend team asks')+'<div class="b" style="font-size: 25px; margin-top: 92px; line-height: 1.06">Keep the filter state in the URL, or only in memory?</div>'+f'<div style="display: flex; gap: 8px; {BOT}">{ans("In the URL",1)}{ans("In memory",0)}</div>'),rings(238,58,64,WARM,'#FFF6DC',seed=4,r0=15))
def turnW(): return g(3,1,MOON,p(H('Frontend team asks')+'<div class="b" style="font-size: 17px; margin-top: 5px; max-width: 300px">Keep the filter state in the URL, or only in memory?</div>'+f'<div style="display: flex; gap: 8px; {BOT}; max-width: 300px">{ans("In the URL",1)}{ans("In memory",0)}</div>'),rings(404,66,74,WARM,'#FFF6DC',seed=4,r0=15))
def turnS(): return g(1,1,MOON,p(num(1)+f'<div class="b" style="font-size: 17px; {BOT}">to answer</div>'),rings(112,30,50,WARM,'#FFF6DC',seed=5,r0=11),tag='button')
def sheets(x,y,k=1): return f'<g transform="translate({x} {y}) scale({k})"><g transform="rotate(13)"><rect x="6" y="-4" width="44" height="56" rx="7" fill="#EFA92B"></rect></g><g transform="rotate(-6)"><rect width="44" height="56" rx="7" fill="#FFFBEA"></rect><path d="M9 15h26M9 27h26M9 39h15" stroke="#2F55B0" stroke-width="5" stroke-linecap="round"></path></g></g>'
def revS(): return g(1,1,STAR,p(num(2)+f'<div class="b" style="font-size: 17px; {BOT}">to review</div>'),sheets(74,24),tag='button')
def revM(): return g(2,1,STAR,p(H('To review','2')+f'<div style="{BOT}; display: flex; flex-direction: column; gap: 9px; max-width: 200px"><div><div class="b" style="font-size: 16px">Keyboard reorder</div><div class="s">Tran Vu, 1 day</div></div><div><div class="b" style="font-size: 16px">Files on a test case</div><div class="s">An Nguyen, 3 h</div></div></div>'),sheets(226,56,1.15))
def lateS(): return g(1,1,'#EE7F3B',p(num(1)+f'<div style="{BOT}"><div class="b" style="font-size: 17px">overdue</div><div class="s">since Monday</div></div>'),'<circle cx="104" cy="44" r="25" fill="#FFF1D2"></circle><path d="M104 28V44L114 51" fill="none" stroke="#B5371B" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"></path>',tag='button')
def nextM(): return g(2,1,'#FBE7A1',p(H('Next up')+'<div class="b" style="font-size: 20px; margin-top: 8px; max-width: 200px">Shortcut to jump between columns</div>'+f'<div class="s" style="{BOT}">High, nothing blocks it</div>'),f'<circle cx="246" cy="92" r="30" fill="{INK}"></circle><path d="M236 92H256M248 83L257 92L248 101" fill="none" stroke="#FBE7A1" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"></path>',tag='button')
def closeM(): return g(2,1,LEAF,p(H('Ready to close')+'<div class="b" style="font-size: 20px; margin-top: 8px; max-width: 180px">Keyboard reorder for columns</div>'+f'<div class="s" style="{BOT}">4 of 4 criteria, tests pass</div>'),''.join(f'<path d="M{218+(i%2)*32} {58+(i//2)*32}l8 8l14 -16" fill="none" stroke="{CYP}" stroke-width="6.5" stroke-linecap="round" stroke-linejoin="round"></path>' for i in range(4)),tag='button')
def awayM(): return g(2,1,MILK,p(H('While you were away','2 h 10 min')+f'<div style="display: flex; gap: 24px; {BOT}">'+''.join(f'<div>{num(a,50,"color: "+c)}<div class="s" style="margin-top: 10px">{b}</div></div>' for a,b,c in((3,'moved',CO),(1,'question','#B8620A'),(1,'failed run','#B5371B')))+'</div>'))
def stuckM(): return g(2,1,PALE,p(H('Waiting on someone','2')+f'<div style="{BOT}; display: flex; flex-direction: column; gap: 9px">'+''.join(f'<div style="display: flex; justify-content: space-between; align-items: end; gap: 8px"><div><div class="b" style="font-size: 16px">{a}</div><div class="s">{b}</div></div><span class="n" style="font-size: 26px; white-space: nowrap; color: {CO}">{c}</span></div>' for a,b,c in(('Store listing text','Ha My','3 d'),('Payment test account','Tran Vu','1 d')))+'</div>'))
# ---------- at work: blues; the line travels to its star
def job(t,who,step,d,n,tm,bg=SKY,line=CO,mode='run',c=2):
    w=sz(c);x0,x1=20,w-24;q=x0+(x1-x0)*d/n;y=114
    seg=lambda a,b:'M%.0f %d'%(a,y)+''.join(f'L{x:.0f} {y+6*math.sin((x-x0)/21):.1f}' for x in range(int(a),int(b)+1,4))
    col={'run':line,'wait':'#A35200','quiet':'#5B6F95','failed':'#B5371B','done':CYP}[mode]
    yy=y+6*math.sin((q-x0)/21)
    tip={'run':rings(q,yy,19,['#FFF3C4',STAR],MOON,6,4,seed=int(q),r0=10),'wait':rings(q,yy-3,19,[MOON,STAR],'#FFF6DC',6,4.4,seed=2,r0=11),'quiet':f'<circle cx="{q}" cy="{yy}" r="9" fill="{bg}" stroke="{col}" stroke-width="4"></circle>','failed':f'<circle cx="{q}" cy="{yy}" r="13" fill="{RED}"></circle><path d="M{q-5} {yy-5}l10 10m0 -10l-10 10" stroke="#fff" stroke-width="3.6" stroke-linecap="round"></path>','done':f'<circle cx="{q-4}" cy="{yy}" r="14" fill="{CYP}"></circle><path d="M{q-10} {yy}l4.5 5l8.5 -9" fill="none" stroke="#fff" stroke-width="3.8" stroke-linecap="round" stroke-linejoin="round"></path>'}[mode]
    art=f'<path d="{seg(q,x1)}" fill="none" stroke="{INK}" opacity=".2" stroke-width="5" stroke-linecap="round" stroke-dasharray="1 10"></path><path d="{seg(x0,q)}" fill="none" stroke="{col}" stroke-width="7" stroke-linecap="round" stroke-dasharray="22 9"></path>{tip}'
    return g(c,1,bg,p(H(who,f'{d} of {n}, {tm}' if tm else f'{d} of {n}')+f'<div class="b" style="font-size: 18.5px; margin-top: 6px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis">{t}</div><div class="s" style="margin-top: 4px; {"font-weight: 700; color: "+col if mode in("wait","failed") else ""}">{step}</div>'),art,tag='button')
J1=lambda:job('Filter bar keeps its state','Frontend team','Waits for your answer',3,5,'2 min','#C3D6F2',mode='wait')
J2=lambda:job('Import retries after a drop','Backend team','Running cargo test',2,6,'31 min',SKY)
J3=lambda:job('Guide page for shared filters','Your Claude Code','Editing docs/filters.md',4,5,'4 min','#C9CDF5','#4A48B8')
def sumM():
    a=rings(236,64,64,['#6F95DB','#A3C1EA','#F8D04A'],STAR,seed=8,r0=14)
    return g(2,1,CO,p(num(3,74)+f'<div style="{BOT}"><div class="b" style="font-size: 18px">at work</div><div class="s">1 waits for you</div></div>'),a,'#FFF9E6',tag='button')
def listL():
    s=''
    for t,wh,x,c in(('Filter bar keeps its state','Frontend team','3/5',MOON),('Import retries after a drop','Backend team','2/6',SKY),('Guide page for shared filters','Your Claude Code','4/5','#C9CDF5')): s+=f'<div style="display: flex; gap: 12px; align-items: center"><span class="n" style="font-size: 27px; width: 46px; color: {c}">{x}</span><div style="min-width: 0"><div class="b" style="font-size: 16px">{t}</div><div class="s">{wh}</div></div></div>'
    return g(2,2,CO,p(H('At work','3')+f'<div style="display: flex; flex-direction: column; gap: 20px; {BOT}; margin-bottom: 8px">{s}</div>'),wind(294,56,['#4A74CF','#6F95DB'],3,8,2),'#FFF9E6')
def house(x,k,lit,roof,st):
    return f'<g transform="translate({x} 62) scale({k})"><path d="M4 26L32 4L60 26" fill="none" stroke="{roof}" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"></path><rect x="10" y="26" width="44" height="42" fill="#3A5590"></rect><rect x="22" y="36" width="20" height="20" rx="3" fill="{lit}"></rect>{st}</g>'
def checksM():
    c=lambda d:f'<path d="{d}" fill="none" stroke="{INK}" stroke-width="3.6" stroke-linecap="round" stroke-linejoin="round"></path>'
    a=''.join(house(20+i*92,1,l,r,s) for i,(l,r,s) in enumerate([('#FF9C80',RED,c('M27 41l10 10m0 -10l-10 10')),(STAR,'#8FB0E8',c('M32 40v7h5')),('#B9E3B0',LEAF,c('M26 46l4.5 5l8 -9'))]))
    return g(2,1,NI,p(H('Checks','PR and CI')+f'<div style="display: flex; margin-top: 7px">'+''.join(f'<span class="s" style="width: 92px; font-size: 13px"><b>{x}</b> {y}</span>' for x,y in(('212','failed'),('214','runs'),('209','passed')))+'</div>'),a,'#EAF1FF',tag='button')
def queueM(): return g(2,1,'#6F95DB',p(H('Waiting to start','2')+f'<div style="{BOT}; display: flex; flex-direction: column; gap: 9px">'+''.join(f'<div style="display: flex; gap: 12px; align-items: center"><span class="n" style="font-size: 25px; width: 70px">{a}</span><div><div class="b" style="font-size: 15.5px">{b}</div><div class="s">{c}</div></div></div>' for a,b,c in(('16:40','Export with files','limit opens'),('next','Release notes','after KAN-158')))+'</div>'))
def dayW(c=4):
    w=sz(c);x0=96;L=[('Frontend',[(4,17,0),(22,36,0),(36,45,1),(45,64,0)],SKY),('Backend',[(8,30,0),(34,37,2),(38,64,0)],'#8AA9E8'),('You',[(2,9,0),(30,36,0),(50,64,0)],'#C9CDF5')];s=''
    for i,(n,b,cc) in enumerate(L):
        y=56+i*24;s+=f'<text x="18" y="{y+5}" fill="#EAF1FF" font-size="13.5" font-weight="600">{n}</text>'
        for a,z,m in b: s+=f'<path d="M{x0+(w-x0-24)*a/100+5:.0f} {y}H{x0+(w-x0-24)*z/100-5:.0f}" stroke="{[cc,STAR,"#FF7A5C"][m]}" stroke-width="11" stroke-linecap="round" stroke-dasharray="{"26 14" if (z-a)>10 else "none"}"></path>'
    nx=x0+(w-x0-24)*.66;s+=f'<path d="M{nx} 44V112" stroke="{STAR}" stroke-width="2.5"></path>'+rings(nx,40,12,[STAR],MOON,6,3.6,r0=9)
    s+=''.join(f'<text x="{x0+(w-x0-24)*k/10:.0f}" y="129" fill="#B9C9EA" font-size="13">{8+k}:00</text>' for k in(0,2,4,6,8))
    return g(c,1,NI,p(H('Day so far','<span style="color: #F8D04A">yellow: waited for you</span>')),s,'#EAF1FF')
def nowM(): return g(2,1,MILK,p(H('Just now')+f'<div style="{BOT}; display: flex; flex-direction: column; gap: 7px">'+''.join(f'<div class="s" style="display: flex; gap: 10px; white-space: nowrap"><b style="color: {CO}">{a}</b><span style="overflow: hidden; text-overflow: ellipsis">{b}</span></div>' for a,b in(('14:31','Backend started its tests'),('14:29','An moved 155 to Testing'),('14:20','Your Claude Code took 158')))+'</div>'))
# ---------- cost: night
def moon(cx,cy,r,p_,bg=NI):
    """The lit part is what is left of the limit."""
    left=1-p_; k=2*r*left
    return rings(cx,cy,r+24,['#3D5FA8','#6F95DB','#D9D38D'],None,7,4.6,seed=6,r0=r+8)+f'<clipPath id="mo{cx}{r}"><circle cx="{cx}" cy="{cy}" r="{r}"></circle></clipPath><circle cx="{cx}" cy="{cy}" r="{r}" fill="{MOON}"></circle><circle clip-path="url(#mo{cx}{r})" cx="{cx-k:.0f}" cy="{cy}" r="{r}" fill="#20366F"></circle>'
def useM(): return g(2,1,NI,p(H('Claude, 5 hours')+num('62%',56,'margin-top: 14px')+f'<div class="s" style="{BOT}">opens 16:40, week 41%</div>'),moon(232,72,30,.62),'#FFF6DC',tag='button')
def useS(): return g(1,1,NI,p(H('Claude')+num('62%',42,'margin-top: 40px')+f'<div class="s" style="{BOT}">opens 16:40</div>'),moon(112,31,13,.62),'#FFF6DC',tag='button')
def tree(x,b,w,h,c,c2): return f'<path d="M{x} {b}C{x-w*.1:.1f} {b-h*.35:.1f} {x+w*.2:.1f} {b-h*.55:.1f} {x+w*.5:.1f} {b-h:.1f}C{x+w*.72:.1f} {b-h*.55:.1f} {x+w*1.08:.1f} {b-h*.4:.1f} {x+w} {b}Z" fill="{c}"></path><path d="M{x+w*.34:.1f} {b-4}C{x+w*.3:.1f} {b-h*.3:.1f} {x+w*.5:.1f} {b-h*.45:.1f} {x+w*.52:.1f} {b-h*.7:.1f}M{x+w*.7:.1f} {b-6}C{x+w*.75:.1f} {b-h*.25:.1f} {x+w*.6:.1f} {b-h*.35:.1f} {x+w*.62:.1f} {b-h*.5:.1f}" fill="none" stroke="{c2}" stroke-width="2.6" stroke-linecap="round"></path>'
def weekM():
    D=[62,73,83,100,110,52,55];s=''
    for i,v in enumerate(D): s+=tree(18+i*37.5,118,30,v*.70,'#B5371B' if v==110 else CYP if i<6 else CO,'#F4A02C' if v==110 else '#7FA36F' if i<6 else '#A3C1EA')+f'<text x="{33+i*37.5}" y="133" text-anchor="middle" font-size="13" font-weight="600" fill="{INK}">{"MTWTFSS"[i]}</text>'
    return g(2,1,PALE,p(H('Tokens this week','535k')),s)
def ctxM():
    s=''
    for i,(k,v,c) in enumerate((('145',84,MOON),('140',47,SKY),('158',31,'#C9CDF5'))):
        cx=54+i*93;L=2*math.pi*29;s+=f'<circle cx="{cx}" cy="76" r="29" fill="none" stroke="#2A407A" stroke-width="9"></circle><circle cx="{cx}" cy="76" r="29" fill="none" stroke="{c}" stroke-width="9" stroke-dasharray="{L*v/100:.0f} 999" transform="rotate(-90 {cx} 76)"></circle><text x="{cx}" y="82" text-anchor="middle" font-size="18" font-weight="800" fill="#FFF6DC">{v}</text><text x="{cx}" y="128" text-anchor="middle" font-size="13" font-weight="500" fill="#FFF6DC">{k}</text>'
    return g(2,1,NI,p(H('Context used','%')),s,'#FFF6DC')
# ---------- board and computer
def doneS(): return g(1,1,CYP,p(num(2)+f'<div class="b" style="font-size: 17px; {BOT}">done today</div>'),rings(84,38,18,[STAR,'#FFF3C4'],MOON,6,4,seed=2,r0=9)+rings(114,74,14,[STAR,'#FFF3C4'],MOON,6,3.6,seed=5,r0=8),'#F2F7E6',tag='button')
def peopleM():
    s=''.join(f'<div style="width: 80px"><div style="width: 48px; height: 48px; border-radius: 50%; background: {c}; color: {f}; display: grid; place-items: center; font-weight: 800; font-size: 17px">{a}</div><div class="s" style="font-size: 13px; line-height: 1.2; margin-top: 7px"><b>{n}</b><br>{d}</div></div>' for a,n,d,c,f in(('HM','Ha My','in 152',CO,'#fff'),('AN','An','in 155',CYP,'#fff'),('TV','Vu','since 9:10','#FFFFFF',INK)))
    return g(2,1,SKY,p(f'<div style="display: flex; justify-content: space-between; {BOT}">{s}</div>'.replace('margin-top: auto','margin: auto 0')))
def cols(): return [('Backlog',['Bulk assign','Virtual list'],'#8C96A8'),('To do',['Ghost card','Jump shortcut'],CO),('In progress',['Filter bar','Import retries','Guide page'],MOON),('Review',['Column reorder'],'#6B52C8'),('Testing',['Files on a case'],'#B5531B'),('Done',['Drag offset','Unused styles'],'#3D7F4F')]
def boardXL(c=6):
    s=''.join(f'<div style="flex: 1; min-width: 0"><div style="display: flex; justify-content: space-between; font-size: 14px; font-weight: 700"><span>{n}</span><span>{len(t)}</span></div><div style="height: 5px; border-radius: 3px; background: {k}; margin: 7px 0 9px"></div>'+''.join(f'<div style="background: #fff; border-radius: 11px; padding: 10px 11px; min-height: 54px; font-size: 14.5px; font-weight: 700; line-height: 1.15; margin-bottom: 7px">{x}</div>' for x in t)+'</div>' for n,t,k in cols())
    return g(c,2,MILK,p(f'<div class="b" style="font-size: 19px; margin-bottom: 13px">Kanban Redesign</div><div style="display: flex; gap: 12px">{s}</div>'))
def colL():
    return g(2,2,MILK,p(H('In progress','3')+f'<div style="height: 6px; border-radius: 3px; background: {MOON}; margin: 10px 0 12px"></div>'+''.join(f'<div style="background: #fff; border-radius: 12px; padding: 11px 13px; margin-bottom: 8px"><div class="b" style="font-size: 16px">{a}</div><div class="s">{b}</div></div>' for a,b in(('Filter bar keeps its state','Frontend team'),('Import retries after a drop','Backend team'),('Guide page for filters','Your Claude Code')))))
def aiM(): return g(2,1,CYP,p(H('Board AI')+'<div class="b" style="font-size: 19px; margin-top: 8px; max-width: 215px">KAN-140 is stuck on your answer.</div>'+f'<div style="{BOT}; border-radius: 13px; background: #F2F7E6; color: {INK}; font-size: 14px; font-weight: 500; padding: 10px 13px">Ask about this board</div>'),rings(258,32,36,['#4C7A5B','#7FA36F','#A5CBA0'],LEAF,seed=9,r0=10),'#F2F7E6',tag='button')
def appsS(): return g(1,1,'#1B2E60',f'<div style="position: absolute; inset: 0; display: grid; place-items: center">{apps(34,8,3,7)}</div>',tag='button',at='aria-label="Apps"')
def appsM(): return g(2,1,'#1B2E60',f'<div style="position: absolute; inset: 0; display: grid; place-items: center">{apps(48,8,4,16,8)}</div>',tag='div')
def openM(): return g(2,1,CO,p(f'<div class="b" style="font-size: 27px; {BOT}">Open board</div>'),wind(294,26,['#4A74CF','#6F95DB','#A3C1EA'],4,10,5)+'<path d="M248 113H268M260 105L268 113L260 121" fill="none" stroke="#FFF9E6" stroke-width="4.5" stroke-linecap="round" stroke-linejoin="round"></path>','#FFF9E6',tag='button')
def openS(): return g(1,1,CO,p(f'<div class="b" style="font-size: 20px; {BOT}">Open board</div>'),wind(140,24,['#4A74CF','#6F95DB','#A3C1EA'],4,9,5),'#FFF9E6',tag='button')
def newS(): return g(1,1,MILK,p(f'<div class="b" style="font-size: 17px; {BOT}">New ticket</div>'),f'<path d="M36 24V60M18 42H54" stroke="{CO}" stroke-width="9" stroke-linecap="round"></path>',tag='button')
# ---------- another painting: its own drawings
THEME=os.environ.get('THEME')
if THEME:
    import themes
    themes.hook(THEME,globals())
# ---------- the catalogue
def item(n,s,b,cap=''):
    import re
    w=max(int(re.search(r'width: (\d+)px',b).group(1)),140)
    c=round((w+14)/154); rr2_=2 if 'height: 294px' in b[:200] else 1
    return f'<div style="grid-column: span {c}; grid-row: span {rr2_}; width: {w}px; display: flex; flex-direction: column; gap: 9px"><div style="display: flex; justify-content: space-between; gap: 6px; font-size: 14px; font-weight: 700; color: #EAF1FF; white-space: nowrap"><span>{n}</span><span style="font-weight: 500; color: #A9BCE4">{s}</span></div>{b}<div style="font-size: 13.5px; line-height: 1.4; color: #C4D2F0">{cap}</div></div>'
def sec(t,lead,items): return f'<section style="display: flex; flex-direction: column; gap: 22px"><div><h2 style="margin: 0; font-size: 34px; font-weight: 800; letter-spacing: -.03em; color: #FFF6DC">{t}</h2><p style="margin: 6px 0 0; font-size: 16px; color: #C4D2F0; max-width: 900px; line-height: 1.5">{lead}</p></div><div style="display: grid; grid-template-columns: repeat(10, 140px); grid-auto-flow: dense; gap: 28px 25px; align-items: start">{"".join(items)}</div></section>'
def chip(c,t,d): return f'<div style="grid-column: span 2; width: 290px; display: flex; gap: 14px; align-items: center"><span style="width: 64px; height: 64px; border-radius: 18px; background: {c}; flex-shrink: 0"></span><div style="font-size: 14px; line-height: 1.4; color: #C4D2F0"><b style="font-size: 17px; color: #FFF6DC">{t}</b><br>{d}</div></div>'
cat=f'''<div class="board K" style="width: 1760px; box-sizing: border-box; background: #0B1533; padding: 64px 64px 72px; display: flex; flex-direction: column; gap: 64px">{CSSW}
<header><h1 style="margin: 0; font-size: 72px; font-weight: 800; letter-spacing: -.045em; line-height: .95; color: #FFF6DC">Every widget, before any layout</h1><p style="font-size: 18px; line-height: 1.5; color: #C4D2F0; max-width: 860px; margin: 18px 0 0">Twenty-four widgets, painted like The Starry Night. All of them fit one grid: a square is 140 px, the gap 14 px, so any set closes into a clean block. The number of squares follows the screen, not the painting.</p></header>
{sec('Colour says why it is there','The same four meanings in every painting. Only the paint changes.',[chip(MOON,'Warm','Needs you'),chip(SKY,'Blue','Work going on'),chip('linear-gradient(90deg,'+LEAF+' 50%,'+CYP+' 50%)','Green','Done, ready, or help'),chip('linear-gradient(90deg,#FFF6DC 50%,#20366F 50%)','Cream and night','Facts, cost, computer')])}
{sec('Needs you','What you can answer or start. These come first in the gallery.',[item('Your turn','2 × 2',turnL(),'The question itself, answered on the spot. The longest wait comes first.'),item('Your turn','3 × 1',turnW(),'The same in a strip.'),item('Your turn','1 × 1',turnS(),'Opens the questions.'),item('Review','1 × 1',revS(),'Reviews asked of you.'),item('Overdue','1 × 1',lateS(),'Past its date.'),item('Review','2 × 1',revM(),'With names and how long they wait.'),item('Next up','2 × 1',nextM(),'Not blocked, highest priority, nearest date. One click starts it.'),item('Ready to close','2 × 1',closeM(),'Everything is ticked and it is not Done yet.'),item('While you were away','2 × 1',awayM(),'Shown when you come back.'),item('Waiting on someone','2 × 1',stuckM(),'On whom, and for how long.')])}
{sec('Work going on','The brush line is the ticket. It grows with each sub-task and carries its star along.',[item('Ticket','2 × 1',J2(),'<b>Working.</b> The star shines at the tip.'),item('Ticket','2 × 1',J1(),'<b>Waits for you.</b> The line turns orange.'),item('Ticket','2 × 1',J3(),'<b>Your own Claude Code</b>, with the hooks on.'),item('Ticket','2 × 1',job('Import retries after a drop','Backend team','No step for 25 min',2,6,'56 min',PALE,mode='quiet'),'<b>Quiet.</b> The star goes out.'),item('Ticket','2 × 1',job('Import retries after a drop','Backend team','Tests did not start',2,6,'8 min','#F6D3C6',mode='failed'),'<b>Failed</b>, with the reason.'),item('Ticket','2 × 1',job('Guide page for shared filters','Your Claude Code','Finished, now in Review',5,5,'',LEAF,mode='done'),'<b>Finished.</b> Leaves after a moment.'),item('At work','2 × 1',sumM(),'One number for everybody.'),item('At work','2 × 2',listL(),'All of them in a list.'),item('Checks','2 × 1',checksM(),'One house for each pull request of the board. The window is its state.'),item('Waiting to start','2 × 1',queueM(),'Queued runs, and what they wait for.'),item('Just now','2 × 1',nowM(),'The last changes.'),item('Day so far','4 × 1',dayW(),'One row for each team and for you. Yellow is time spent waiting for you.')])}
{sec('What it costs','Sample numbers. The limit is read when a run of the board reports it.',[item('Claude usage','2 × 1',useM(),'The moon wanes: the lit part is what is left.'),item('Claude usage','1 × 1',useS(),'The same, small.'),item('Tokens this week','2 × 1',weekM(),'A cypress a day. Red is the highest, blue is today.'),item('Context used','2 × 1',ctxM(),'How full each run is. Orange from 80%.')])}
{sec('The board and the computer','',[item('Board','6 × 2',boardXL(),'All six columns. On Home it lies straight on the painting.'),item('One column','2 × 2',colL(),'Any status, or yours.'),item('Done today','1 × 1',doneS(),'A star for each.'),item('People','2 × 1',peopleM(),'What each person has open.'),item('Board AI','2 × 1',aiM(),'Answers about this board.'),item('Apps','2 × 1',appsM(),'Desktop icons in one place.'),item('Apps','1 × 1',appsS(),'Folded.'),item('Open board','2 × 1',openM(),''),item('Open board','1 × 1',openS(),''),item('New ticket','1 × 1',newS(),'')])}
</div>'''
# ---------- layouts: the grid is counted from the screen
SCR={'1610':(1600,1000,'16:10 laptop'),'169':(1920,1080,'16:9 desktop'),'219':(2560,1080,'21:9 wide'),'916':(1080,1920,'9:16 upright')}
B2=json.load(open('sn/blobs.json')) if os.path.exists('sn/blobs.json') else {}
if THEME: B2={'l1610':json.load(open('pt/blobs.json')).get(THEME,'/_blob/pt_'+THEME) if os.path.exists('pt/blobs.json') else '/_blob/pt_'+THEME}
def block(k,cells,where):
    W,H_,_=SCR[k];nc=max(c+round((int(re.search(r'width: (\d+)px',b).group(1))+14)/154) for c,r_,b in cells);nr=max(r_+(2 if 'height: 294px' in b[:200] else 1) for c,r_,b in cells)
    bw,bh=nc*154-14,nr*154-14
    x={'l':round((H_-bh)/2) if where=='l' else 0}.get(where,round((W-bw)/2)); x=min(x,60) if where=='l' else x
    y=round((H_-bh)/2) if where=='l' else H_-86-bh
    if where=='k': y=H_-120-bh
    return ''.join(f'<div style="position: absolute; left: {x+c*154}px; top: {y+r_*154}px">{b}</div>' for c,r_,b in cells)
def dock(k): W,H_,_=SCR[k]; return f'<div class="sysbar" style="left: {(W-420)//2}px; width: 420px">Dock or taskbar</div>'
def clock(k):
    W,H_,_=SCR[k];return f'<div style="position: absolute; left: 0; width: 100%; top: {round(H_*.07)}px; text-align: center; color: #fff; text-shadow: 0 2px 14px rgba(4,10,30,.85)"><div style="font-size: 96px; font-weight: 700; letter-spacing: -.04em; line-height: 1">14:32</div><div style="font-size: 15px; font-weight: 600; margin-top: 8px">Clock, drawn by the system</div></div><div style="position: absolute; left: {(W-320)//2}px; top: {H_-84}px; width: 320px; height: 48px; border: 1.5px dashed rgba(255,255,255,.75); border-radius: 24px; display: flex; align-items: center; justify-content: center; font-size: 14px; background: rgba(12,20,48,.88); color: #fff">Password, drawn by the system</div>'
def screen(k,b,lock=False):
    W,H_,_=SCR[k];u=B2.get('l'+k,'/_blob/l'+k)
    return f'<div class="scr K" style="width: {W}px; height: {H_}px">{CSSW}<img class="bg" src="{u}" alt="">{b}{clock(k) if lock else dock(k)}</div>'
side=[(0,0,turnL()),(2,0,revS()),(2,1,lateS()),(0,2,J1()),(2,2,useS()),(0,3,J2()),(2,3,doneS()),(0,4,J3()),(2,4,appsS()),(0,5,openM()),(2,5,newS())]
quiet=[(0,0,sumM()),(2,0,turnW()),(5,0,useS()),(6,0,appsS()),(7,0,openS())]
shelf={'1610':[(0,0,turnL()),(2,0,J1()),(2,1,J2()),(4,0,J3()),(4,1,useM()),(6,0,revS()),(7,0,lateS()),(6,1,weekM()),(8,0,appsS()),(9,0,newS()),(8,1,openM())],
'169':[(0,0,turnL()),(2,0,J1()),(4,0,J2()),(2,1,J3()),(4,1,useM()),(6,0,revS()),(7,0,lateS()),(6,1,weekM()),(8,0,doneS()),(9,0,newS()),(8,1,checksM()),(10,0,appsM()),(10,1,openM())],
'219':[(0,0,turnL()),(2,0,J1()),(4,0,J2()),(6,0,J3()),(2,1,dayW()),(6,1,checksM()),(8,0,revS()),(9,0,lateS()),(8,1,weekM()),(10,0,nextM()),(10,1,useM()),(12,0,doneS()),(13,0,newS()),(12,1,ctxM()),(14,0,appsM()),(14,1,openM())],
'916':[(0,0,turnL()),(2,0,J1()),(4,0,J2()),(2,1,J3()),(4,1,useM()),(0,2,revS()),(1,2,lateS()),(2,2,weekM()),(4,2,doneS()),(5,2,newS()),(0,3,appsM()),(2,3,nextM()),(4,3,openM())]}
lk=[(0,0,sumM()),(2,0,turnS()),(3,0,revS()),(4,0,doneS())]
IDX.clear()
KH=json.load(open('sn/kh.json')) if os.path.exists('sn/kh.json') else 3600
emit('WidgetKit','Every widget',cat,1760,KH)
L=lambda n,t,k,b,lock=False: emit(n,t,screen(k,b,lock),*SCR[k][:2])
L('LayoutShelf','1. Shelf — widgets on the land, the whole sky open','1610',block('1610',shelf['1610'],'b'))
L('LayoutSide','2. Column — widgets on the left, painting on the right','1610',block('1610',side,'l'))
L('LayoutQuiet','3. One line — mostly the painting','1610',block('1610',quiet,'b'))
L('LayoutLock','Lock screen — view only','1610',block('1610',lk,'k'),True)
L('Shelf169','Shelf on 16:9 — 12 squares wide','169',block('169',shelf['169'],'b'))
L('Shelf219','Shelf on 21:9 — 16 squares wide','219',block('219',shelf['219'],'b'))
L('Shelf916','Shelf on an upright screen — 6 squares wide','916',block('916',shelf['916'],'b'))
json.dump(IDX,open('out/wk.json','w'))
