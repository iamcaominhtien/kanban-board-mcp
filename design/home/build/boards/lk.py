"""Round 6: the lock screen."""
from hc import *
IDX.clear()
LW={'sumM':(2,sumM,'At work'),'turnS':(1,turnS,'To answer'),'revS':(1,revS,'To review'),'late':(1,lateS,'Overdue'),'done':(1,doneS,'Done today'),'useS':(1,useS,'Claude usage'),'useM':(2,useM,'Claude usage'),'checks':(2,checksM,'Checks'),'week':(2,weekM,'Tokens this week'),'ctx':(2,ctxM,'Context used'),'away':(2,awayM,'While you were away'),'day':(4,dayW,'Day so far')}
COLV=inert(COL).replace('cursor:pointer','')
CSSL=css('''.K .lk,.K .lk *{cursor:default!important}.K .lk .hd:hover{background:#13224A}.K .lk .tk:hover{filter:none}
.K .pk{border:3px solid transparent;border-radius:18px;background:none;padding:7px;cursor:pointer;text-align:left;color:#0E1A3A;display:flex;flex-direction:column;gap:7px;font-family:inherit}.K .pk:hover{background:#F3E9C8}.K .pk.on{border-color:#F4A02C;background:#FBF0CC}.K .pk.full{cursor:default}
@keyframes br{0%,100%{box-shadow:0 0 0 0 rgba(244,160,44,.75),0 10px 24px rgba(5,12,34,.42)}60%{box-shadow:0 0 0 16px rgba(244,160,44,0),0 10px 24px rgba(5,12,34,.42)}}.K .ask .g{animation:br 2.8s ease-out infinite}@media (prefers-reduced-motion:reduce){.K .ask .g{animation:none}}''')
CFGL={'1610':(10,5,False,3),'169':(12,5,False,3),'219':(16,5,False,3),'916':(6,5,True,3)}
def geo(k):
    W,H_,_=SCR[k];nc,U,tall,rows=CFGL[k]; x0=round((W-(min(nc,12)*154-14))/2); boardH=(2*(63+77*U)+14) if tall else 63+77*U
    return W,H_,nc,U,tall,x0,H_-120-140-14-boardH
def lockin(k):
    W,H_,nc,U,tall,x0,by=geo(k)
    st=''.join(iff('on.'+i,f'<div class="{"ask" if i=="turnS" else "w_"}" style="position: absolute; left: {{{{ x.{i} }}}}px; top: {{{{ stripY }}}}px">{inert(f())}</div>') for i,(c,f,n) in LW.items())
    big={'1610':104,'169':116,'219':116,'916':136}[k]; ty={'1610':58,'169':64,'219':64,'916':190}[k]
    ck=f'<div style="position: absolute; left: 0; width: 100%; top: {ty}px; text-align: center; color: #fff; text-shadow: 0 2px 16px rgba(4,10,30,.9)"><div style="font-size: {big}px; font-weight: 700; letter-spacing: -.045em; line-height: .9">{{{{ clock }}}}</div><div style="font-size: 20px; font-weight: 700; margin-top: 14px">Tuesday 14 October</div></div>'
    rest=iff('rest',f'<div class="w_" style="position: absolute; left: {(W-602)//2}px; top: {H_-260}px; display: flex; gap: 14px">{inert(g(2,1,NI,p(H("Nobody is working")+"<div class=b style=\'font-size: 21px; margin-top: 9px; max-width: 150px\'>Nothing waits for you</div>"+f"<div class=s style=\'{BOT}\'>next run at 08:00</div>"),moon(236,70,28,.7),"#FFF6DC"))}{inert(g(2,1,CYP,p(num(5)+f"<div class=b style=\'font-size: 18px; {BOT}\'>done today</div>"),"".join(rings(x,y,14,[STAR,"#FFF3C4"],MOON,6,3.8,seed=i,r0=8) for i,(x,y) in enumerate(((104,40),(152,84),(196,38),(238,92),(262,42)))),"#F2F7E6"))}</div>').replace('class=b','class="b"').replace('class=s','class="s"').replace("style='",'style="').replace("px'>",'px">').replace("auto'>",'auto">')
    pw=f'<div style="position: absolute; left: {(W-320)//2}px; top: {H_-92}px; width: 320px; height: 56px; border: 1.5px dashed rgba(255,255,255,.75); border-radius: 28px; display: flex; align-items: center; justify-content: center; font-size: 15px; font-weight: 600; background: rgba(12,20,48,.88); color: #fff">Password, drawn by the system</div>'
    return f'<img class="bg" src="{B2["l"+k]}" alt=""><div class="lk">{iff("board",COLV)}{iff("strip",st,"true")}{rest}</div>{ck}{pw}'
def data(k,**i):
    W,H_,nc,U,tall,x0,by=geo(k)
    init=dict(show='board',names=True,rest=False,strip=['sumM','turnS','revS','late','done','useS'],few=['turnS','revS','late','useM','done']); init.update(i)
    return f'const CFG = {json.dumps(dict(W=W,H=H_,nc=nc,U=U,tall=tall,x0=x0,boardY=by))};\nconst INIT = {json.dumps(init)};\nconst SIZE = {json.dumps({a:v[0] for a,v in LW.items()})};\n'+open('lkdata.js').read()+open('lk.js').read()
def outl(n,t,body,k,W,H_,**i):
    h=kit.page(t,f'<div class="scr K" style="width: {W}px; height: {H_}px">{CSSW}{CSSB}{CSSL}{body}</div>',W,H_,data(k,**i)).replace('<helmet>','<helmet>\n'+FONT,1)
    open(f'{OUT}/{n}.dc.html','w').write(h); IDX[n]=dict(title=t,w=W,h=H_)
def lock(n,t,k='1610',**i): outl(n,t,lockin(k),k,*SCR[k][:2],**i)
seg=lambda L:'<div style="display: flex; background: #EFE3BC; border-radius: 14px; padding: 4px">'+''.join(f'<button class="{{{{ t.{a} }}}}" onClick="{{{{ go.{a} }}}}">{b}</button>' for a,b in L)+'</div>'
def pick(i):
    c,f,n=LW[i]; w=sz(c); q=.5 if c<4 else .355
    return f'<button class="{{{{ pk.{i}.cls }}}}" aria-pressed="{{{{ pk.{i}.pressed }}}}" onClick="{{{{ pk.{i}.go }}}}"><span style="width: {max(84,w*q):.0f}px; height: 70px; display: flex; align-items: center"><span style="display: block; width: {w*q:.0f}px; height: {140*q:.0f}px"><span style="display: block; width: {w}px; height: 140px; transform: scale({q}); transform-origin: 0 0">{inert(f()).replace("<div","<span").replace("</div>","</span>") if 0 else inert(f())}</span></span></span><span style="font-size: 13.5px; font-weight: 700; line-height: 1.2; white-space: nowrap">{n}<br><span style="font-weight: 500; color: #45506B">{{{{ pk.{i}.word }}}}</span></span></button>'
HINT=lambda t:f'<div style="font-size: 14.5px; line-height: 1.45; color: #45506B; margin-top: 9px">{t}</div>'
LAB=lambda t:f'<div style="font-size: 18px; font-weight: 800; letter-spacing: -.02em; margin: 0 0 9px 2px">{t}</div>'
edit=f'''<img class="bg" src="{B2["l1610"]}" alt=""><div style="position: absolute; inset: 0; background: rgba(8,14,36,.55)"></div>
<div role="dialog" aria-label="Lock screen" style="position: absolute; left: 60px; top: 40px; width: 1480px; height: 920px; box-sizing: border-box; background: #FFFBEE; color: {INK}; border-radius: 32px; padding: 28px 32px; box-shadow: 0 20px 50px rgba(5,12,34,.6)">
<div style="font-size: 30px; font-weight: 800; letter-spacing: -.035em; height: 46px; display: flex; justify-content: space-between; align-items: center">Lock screen<button class="bt" onClick="{{{{ done }}}}">{{{{ doneT }}}}</button></div>
<div style="display: flex; gap: 32px; margin-top: 12px"><div style="width: 800px; height: 500px; border-radius: 22px; overflow: hidden; position: relative; flex-shrink: 0"><div class="scr" style="position: absolute; left: 0; top: 0; width: 1600px; height: 1000px; transform: scale(.5); transform-origin: 0 0">{lockin("1610")}</div></div>
<div style="flex: 1; display: flex; flex-direction: column; gap: 30px"><div>{LAB("What it shows")}{seg([("nums","Numbers"),("board","Board"),("pic","Picture")])}{iff("isBoard",HINT("The columns of the project shown on Home, for the same period."))}{iff("isPic",HINT("Only the painting and the clock."))}</div>
{iff("isBoard",f'<div>{LAB("Ticket titles")}{seg([("off","Hidden"),("onn","Shown")])}'+iff("hidden",HINT("Cards keep the ticket number, who works on it and how far it is."))+iff("names",HINT("Anyone who passes your screen can read them."))+'</div>')}
<div>{LAB("On this screen")}<div style="font-size: 15px; line-height: 1.55">You can look, but not click. To answer a question, unlock first: Home opens on it.</div></div></div></div>
{iff("notPic",f'<div style="display: flex; align-items: baseline; gap: 16px; margin: 16px 0 4px 2px"><b style="font-size: 18px; letter-spacing: -.02em">Widgets</b><span style="font-size: 14.5px; color: #45506B">Tap to show or hide. {{{{ room }}}}.</span></div><div style="display: flex; flex-wrap: wrap; gap: 0 6px; margin-left: -8px">'+"".join(pick(i) for i in LW)+'</div>',"true")}
</div>'''
if __name__=='__main__':
    outl('LkEdit','Choose what the lock screen shows — try it',edit,'1610',1600,1000,show='board')
    lock('LkNums','Numbers only',show='nums'); lock('LkBoard','Board, titles hidden',show='board',names=False); lock('LkNames','Board with ticket titles, the default',show='board',names=True)
    lock('LkRest','Nobody is working',rest=True)
    lock('Lk169','16:9','169',show='board',few=['turnS','revS','late','useM','checks','done','day']); lock('Lk219','21:9','219',few=['turnS','revS','late','useM','day','done'],strip=['sumM','turnS','revS','late','day','useM','done']); lock('Lk916','Upright','916',show='board',few=['turnS','revS','late','useM','done'])
    json.dump(IDX,open('out/lk.json','w'))
