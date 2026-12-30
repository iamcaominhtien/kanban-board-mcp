"""Home, lock screen and the kit row of one painting: THEME=lilies OUTDIR=... python3 pt.py ; with no THEME: the overview."""
import os,json,sys
THM=os.environ.get('THEME')
os.environ.setdefault('OUTDIR','out/tmp_'+(THM or 'starry')); os.makedirs(os.environ['OUTDIR'],exist_ok=True)
from lk import *
THM=os.environ.get('THEME')
import lk,themes
DST='out/project/'; N=themes.NAMES[THM or 'starry']
def paint(h): return themes.recolor(h,THM) if THM else h
def dark_clock(h): return h.replace('color: #fff; text-shadow: 0 2px 16px rgba(4,10,30,.9)','color: #1B1408; text-shadow: 0 0 22px rgba(255,250,225,.95), 0 0 6px rgba(255,250,225,.8)') if THM in('magpie','flowers') else h
def write(n,t,b,W,H,js):
    h=kit.page(t,b,W,H,js).replace('<helmet>','<helmet>\n'+FONT,1).replace('The Starry Night',N)
    open(DST+n+'.dc.html','w').write(dark_clock(paint(h)))
S=lambda f: inert(f())
def row():
    L=[('Your turn',turnL),('Ticket, working',J2),('Ticket, waits',J1),('Claude usage',useM),('Tokens this week',weekM),('Checks',checksM),('At work',sumM),('Done today',doneS),('Review',revS)]
    cells=''.join(f'<div style="grid-column: {c}; grid-row: {r}">{S(f)}</div>' for c,r,f in (('1 / span 2','1 / span 2',turnL),('3 / span 2','1',J2),('3 / span 2','2',J1),('5 / span 2','1',useM),('5 / span 2','2',weekM),('7 / span 2','1',checksM),('7 / span 2','2',sumM),('9','1',doneS),('9','2',revS),('10','1',turnS),('10','2',lateS)))
    c=dict(zip(themes.KEYS,themes.PAINT[THM])) if THM else {k:k for k in themes.KEYS}
    sw=''.join(f'<span style="width: 34px; height: 34px; border-radius: {4 if THM=="city" else 10}px; background: {c[k]}; border: 1px solid rgba(255,255,255,.25)"></span>' for k in('#F4A02C','#F8D04A','#A3C1EA','#2F55B0','#A5CBA0','#1D3B30','#F7F0D8','#13224A'))
    return f'<section class="{"px" if THM=="city" else "sm"}" style="display: flex; flex-direction: column; gap: 20px"><div style="display: flex; justify-content: space-between; align-items: center"><h2 style="margin: 0; font-size: 34px; font-weight: 800; letter-spacing: -.03em; color: #FFF6DC">{N}</h2><div style="display: flex; gap: 8px">{sw}</div></div><div style="display: grid; grid-template-columns: repeat(10, 140px); grid-template-rows: 140px 140px; gap: 14px">{paint(cells)}</div></section>'
json.dump(row(),open(f'out/row_{THM or "starry"}.json','w'))
P_=dict(sunrise='Su',lilies='Li',magpie='Mg',flowers='Fl',city='Ci',garden='Ga')
if THM:
    k=P_[THM]
    b,W,H_,js=mk2('1610',inter=True); write(f'Pt{k}Home',f'{N}, Home',b,W,H_,js)
    write(f'Pt{k}Lock',f'{N}, lock screen',f'<div class="scr K" style="width: 1600px; height: 1000px">{CSSW}{CSSB}{CSSL}{lockin("1610")}</div>',1600,1000,data('1610',show='board'))
    write(f'Pt{k}Nums',f'{N}, lock screen with numbers',f'<div class="scr K" style="width: 1600px; height: 1000px">{CSSW}{CSSB}{CSSL}{lockin("1610")}</div>',1600,1000,data('1610',show='nums'))
elif len(sys.argv)>1:
    say={'starry':'Stars, a waning moon, cypresses, village houses.','sunrise':'The rowing boat carries the ticket. The sun stands as high as the limit that is left. Sails for the days, harbour buoys for the checks.','lilies':'A koi swims to the next step. The lily pad loses a slice as the limit is used. Bulrushes for the days, pads for the checks.','magpie':'The magpie flies the ticket along. Snow covers the sun as the limit is used. Frosted trees for the days, bird houses for the checks.','flowers':'A sunflower drops a petal for each part of the limit. Stalks for the days, jugs for the checks.','city':'Everything is pixels, with square corners. The tram carries the ticket, the moon wanes, fir trees for the days, lit houses for the checks.','garden':'The woman with the parasol walks the ticket along. The rose tree sheds its roses as the limit is used. Rose trees for the days, parasols for the checks.'}
    rows=''.join(json.load(open(f'out/row_{t}.json')).replace('</h2>',f'</h2>',1).replace('<div style="display: grid;',f'<p style="margin: -10px 0 0; font-size: 16px; line-height: 1.5; color: #C4D2F0">{say[t]}</p><div style="display: grid;',1) for t in say)
    h=kit.page('The same widgets in seven paintings',f'<div class="board K" style="width: 1654px; box-sizing: border-box; background: #0B1533; padding: 64px 64px 72px; display: flex; flex-direction: column; gap: 60px">{CSSW}{css(".K .px .g{border-radius:6px}")}<header><h1 style="margin: 0; font-size: 72px; font-weight: 800; letter-spacing: -.045em; line-height: .95; color: #FFF6DC">The same widgets in seven paintings</h1><p style="font-size: 18px; line-height: 1.5; color: #C4D2F0; max-width: 900px; margin: 18px 0 0">Sizes, places and words stay. The paint and the drawings come from the painting. Warm still means it needs you, blue is work, green is done.</p></header>{rows}</div>',1654,3240).replace('<helmet>','<helmet>\n'+FONT,1)
    open(DST+'PtKit.dc.html','w').write(h)
