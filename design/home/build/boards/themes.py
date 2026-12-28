"""One set of paint and drawings for each painting. The frame, the grid and the meaning of the colours stay."""
import math,random,re
def P(d,f='none',s='none',w=0,x=''): return f'<path d="{d}" fill="{f}" stroke="{s}" stroke-width="{w}" stroke-linecap="round" stroke-linejoin="round" {x}></path>'
def C(x,y,r,f,x_=''): return f'<circle cx="{x:.1f}" cy="{y:.1f}" r="{r:.1f}" fill="{f}" {x_}></circle>'
def R_(x,y,w,h,f,rx=0): return f'<rect x="{x:.1f}" y="{y:.1f}" width="{w:.1f}" height="{h:.1f}" rx="{rx}" fill="{f}"></rect>'
def G(x,y,k,b,r=0,c=''): return f'<g transform="translate({x:.1f} {y:.1f}) scale({k:.3f}) rotate({r:.1f})"><g class="{c}">{b}</g></g>'
def halo(cx,cy,r0,R,cols,step=8,sw=5,seed=1):
    r=random.Random(seed);s='';q=r0;i=0
    while q<=R:
        n=max(5,int(2*math.pi*q/18));L=2*math.pi*q/n
        s+=f'<circle cx="{cx}" cy="{cy}" r="{q}" fill="none" stroke="{cols[i%len(cols)]}" stroke-width="{sw}" stroke-linecap="round" stroke-dasharray="{L*.45:.1f} {L*.55:.1f}" stroke-dashoffset="{r.random()*L:.1f}"></circle>';q+=step;i+=1
    return s
NAMES={'sunrise':'Impression, Sunrise','lilies':'Water Lilies','magpie':'The Magpie','flowers':'Sunflowers','city':'Snowy city','starry':'The Starry Night','garden':'Woman in the Garden'}
# old paint -> new paint. Order: night, deep, work, pale, milk, review, needs you, dark green, green, red, ink, own AI, overdue, apps, next, panel, panel shade, panel shade 2, hover, waits row, queue, dim
KEYS=['#13224A','#2F55B0','#A3C1EA','#D6E3F7','#F7F0D8','#F8D04A','#F4A02C','#1D3B30','#A5CBA0','#D9482B','#0E1A3A','#C9CDF5','#EE7F3B','#1B2E60','#FBE7A1','#FFFBEE','#EFE3BC','#F3E9C8','#1D3268','#C3D6F2','#6F95DB','#20366F','#FFE9BF','#45506B','#B9C9EA','#4A74CF','#FBF0CC','#3A5590','#2A407A','#8AA9E8']
PAINT={
'sunrise':['#17363B','#2C6A73','#A8CFCB','#DBE9E3','#F6EBDC','#F6B765','#F07A48','#2E4B33','#B7D09A','#C93F27','#0F2529','#D3C9DC','#E2937A','#1F464C','#FBD9B4','#FFF8EE','#EBD9C2','#F3E5D2','#235058','#C4DDD8','#7FB0AE','#2A5960','#FFDCC2','#48595A','#BBD3CF','#4C8D94','#FBE6D0','#3E6B70','#2F5F65','#86BDBA'],
'lilies':['#1E2857','#4A55AE','#AFC0F0','#DDE3F8','#F4F2E6','#F7BFCB','#F58E54','#1D4B3D','#A2D096','#D8412C','#121A3C','#D8C8F0','#EC7F92','#283470','#FBDDD6','#FEFBF4','#E6E0EA','#EFEAF2','#2D3A78','#C8D4F6','#8C9BE0','#36427F','#FFDFC9','#4C5070','#C2C9EE','#6A76CC','#FDEBDD','#4A5896','#36437F','#95A6EC'],
'magpie':['#22252E','#4C629C','#B4C4EA','#E0E7F6','#F6F0E9','#F0CB87','#EB9A58','#1F4F58','#A6D0CC','#B4452C','#15171E','#D6D0E4','#D98670','#2E323E','#F6E2C2','#FFFCF8','#E5DFDA','#EEE8E3','#363B4A','#CAD6F1','#8EA3D6','#3A4152','#FBE0C4','#54565F','#C3CADB','#7288C2','#FAEAD6','#565E74','#40475A','#93A8DC'],
'flowers':['#3A2A12','#2F6480','#A9CFDD','#DDEBEC','#FFF8E2','#FFC933','#F0803A','#3B541D','#A8C96A','#B23A12','#241806','#D5CBE6','#E8A07C','#4B3719','#FFE9A0','#FFFCF0','#EEDFB4','#F6EBC8','#55401F','#C4DEE7','#7FB2C6','#5A431E','#FFE0C2','#5E5034','#E2D3AE','#5D93AD','#FBEBC4','#6B5128','#5C4520','#86BACD'],
'city':['#2B2B68','#4756B4','#A8B8F2','#DADFF8','#F6EEE2','#FFD877','#FFAE4A','#1D4F45','#8FD0B2','#D23B36','#11102A','#D6C4F4','#F0786A','#3A3A80','#FFE9B8','#FFFBF4','#E6DDE0','#EFE8EA','#3C3C86','#C6D1F8','#8092E2','#45458C','#FFE3BC','#50506E','#C0C4EA','#6A79D2','#FFEFD2','#50509A','#45458C','#8E9FEE'],
'garden':['#10241E','#4A5AA6','#B7C1EE','#E2E6F7','#F9F3E3','#F4D04F','#F2704C','#35601F','#B4D07C','#B3261C','#0B1712','#DCCBEE','#E9909E','#1B3A2F','#FBE8A6','#FFFDF5','#E6E3D2','#EFECDC','#1F4236','#CED5F5','#8C9AE0','#254B3E','#FFE0CE','#465348','#BCD0C0','#6C7CCB','#FCEFD0','#3F6453','#2F5546','#98A6E6']}
def recolor(h,t):
    m=dict(zip(KEYS,PAINT[t])); m['#A35200']='#843B00'; h=re.sub(r'#[0-9A-Fa-f]{6}\b',lambda q:m.get(q.group(0).upper(),q.group(0)),h)
    if t=='city': # built from pixels: small corners everywhere
        for a,b in((';border-radius:24px',';border-radius:6px'),(';border-radius:18px',';border-radius:6px'),('.K .chip{height:48px;border-radius:24px','.K .chip{height:48px;border-radius:6px'),('border-radius:26px','border-radius:8px'),('border-radius: 28px; overflow','border-radius: 8px; overflow'),('border-radius:14px;font:inherit','border-radius:4px;font:inherit')): h=h.replace(a,b)
    return h
# ------------------------------------------------------------------ drawings
def boat(c,lamp='',s=1): # a rower standing, as in the harbour
    return P('M-22 0C-20 8 -14 11 -6 11H9C16 11 21 7 23 -1C12 2 -10 2 -22 0Z',c)+P('M-5 1V-13',s=c,w=6)+C(-5,-19,4.2,c)+P('M9 1V-6',s=c,w=6)+C(9,-11,3.8,c)+P('M-5 -10L-13 -4L-20 13',s=c,w=2.6)+lamp
def sails(x,b,h,c,c2): return P(f'M{x-11} {b-6}H{x+13}L{x+8} {b}H{x-7}Z',c)+P(f'M{x} {b-6}V{b-h:.0f}',s=c,w=3)+P(f'M{x+3} {b-h+3:.0f}C{x+13} {b-h*.6:.0f} {x+13} {b-h*.35:.0f} {x+11} {b-10}H{x+3}Z',c2)+P(f'M{x-3} {b-h+9:.0f}L{x-10} {b-10}H{x-3}Z',c)
class sunrise:
    def big(cx,cy,R,kind):
        if kind=='warm':
            s=halo(cx,cy,R*.5,R,['#FFD9B8','#F9A778','#FFC394'],9,6,4)+C(cx,cy,R*.36,'#FFF3E2','class="tw"')
            return s
        if kind=='work': return ''.join(P(f'M{cx-62+i*5} {cy+26+i*11}q15 -7 30 0t30 0t30 0t30 0',s=c,w=5,x='stroke-dasharray="26 9"') for i,c in enumerate(('#5FA2A6','#8CC4C2','#4F9297')))+C(cx+12,cy-26,15,'#F58A58','class="tw"')+G(cx-26,cy+16,1.05,boat('#0F2A2E'))+G(cx+36,cy+30,.72,boat('#0F2A2E'))
        return ''.join(P(f'M{cx+x} {cy+y}q{-6*k} {-9*k} {-14*k} {-4*k}M{cx+x} {cy+y}q{6*k} {-9*k} {14*k} {-4*k}',s='#EAF3DC',w=3.6*k) for x,y,k in((-16,-4,1.1),(12,-14,.8),(4,16,1),(22,8,.6)))
    def small(cx,cy,R): return halo(cx,cy,R*.86,R,['#FFD2A8'],6,4,2)+C(cx,cy,R*.5,'#F07A48','class="tw"')
    def tip(x,y,wait): return (halo(x,y-10,17,24,['#FFD9B8','#F6B765'],7,4,3) if wait else '')+G(x,y-4,.92,boat('#A33A1C' if wait else '#0F2A2E'))
    def usage(cx,cy,r,p):
        q=r+20;y=cy+q*.25-(1-p)*q*1.0;i=f'su{int(cx)}{int(r)}'
        return f'<clipPath id="{i}">{C(cx,cy,q,"#000")}</clipPath><g clip-path="url(#{i})">'+R_(cx-q,cy-q,2*q,2*q,'#4A7D80')+P(f'M{cx-q} {cy-q*.62}h{q*1.1}M{cx-q*.1} {cy-q*.4}h{q}',s='#D9835C',w=q*.13)+halo(cx,y,r*.72,r*1.05,['#F6A274'],7,4,2)+C(cx,y,r*.52,'#F0603A')+R_(cx-q,cy+q*.25,2*q,q,'#1D474D')+''.join(P(f'M{cx-q*(.42-.08*k)} {cy+q*(.42+k*.17)}h{q*(.84-.16*k)}',s='#F0784C',w=q*.085,x='stroke-dasharray="9 7"') for k in range(4))+'</g>'
    def day(x,b,w,h,hi,now): return sails(x+w/2,b,h,'#8E2E17' if hi else '#1E5660' if now else '#2F4F52','#F07A48' if hi else '#7DB6B8' if now else '#93B5AF')
    def check(lit,roof,st): return P('M14 66L21 34H43L50 66Z','#3E6B70')+P('M17 54H47',s=roof,w=7)+C(32,32,17,'#2A5960')+C(32,32,14.5,lit)+f'<g transform="translate(0 -14)">{st}</g>'+P('M4 66q7 -5 14 0t14 0t14 0t14 0',s='#7FB0AE',w=4)
def petals(n,r0,L,w,cols,rot=0,sharp=1):
    s=''
    for i in range(n):
        a=360*i/n+rot; s+=f'<path transform="rotate({a:.1f})" d="M0 {-r0}C{w} {-r0-L*.25:.1f} {w*.8:.1f} {-r0-L*.7:.1f} 0 {-r0-L}C{-w*.8:.1f} {-r0-L*.7:.1f} {-w} {-r0-L*.25:.1f} 0 {-r0}Z" fill="{cols[i%len(cols)]}"></path>'
    return s
def lily(k=1): # seen from a little above
    s=''
    for i,(a,l) in enumerate(((-78,30),(78,30),(-52,34),(52,34),(-26,36),(26,36),(0,38))): s+=f'<path transform="rotate({a})" d="M0 6C9 -2 9 {-l*.65:.0f} 0 {-l}C-9 {-l*.65:.0f} -9 -2 0 6Z" fill="{"#FFF1EE" if i<2 else "#FBC9D0" if i<4 else "#F39AAA" if i<6 else "#E4708A"}"></path>'
    return s+C(0,1,5,'#FFD877')
def pad(r,c,c2,cut=30): 
    a=math.radians(cut);return P(f'M0 0L{r*math.sin(a/2+.5):.1f} {-r*math.cos(a/2+.5):.1f}A{r} {r} 0 1 1 {r*math.sin(-a/2+.5):.1f} {-r*math.cos(-a/2+.5):.1f}Z',c)+''.join(f'<path transform="rotate({t})" d="M0 {-r*.2:.1f}V{-r*.82:.1f}" stroke="{c2}" stroke-width="{max(1.6,r*.05):.1f}" stroke-linecap="round"></path>' for t in range(75,360,45))
KOI=lambda c,c2:P('M22 0C20 -9 6 -11 -6 -6C-12 -4 -16 -2 -20 0C-16 2 -12 4 -6 6C6 11 20 9 22 0Z',c)+P('M-18 0C-26 -10 -32 -10 -36 -7C-32 -3 -32 3 -36 7C-32 10 -26 10 -18 0Z',c)+P('M6 -8C4 -16 -2 -18 -6 -17C-4 -12 -2 -8 0 -7ZM6 8C4 16 -2 18 -6 17C-4 12 -2 8 0 7Z',c)+P('M13 -6C6 -8 2 -4 3 0C5 4 12 4 15 1ZM-4 -4C-10 -4 -12 0 -9 3C-5 5 -2 2 -4 -4Z',c2)+C(17,-3.4,1.5,'#121A3C')+C(17,3.4,1.5,'#121A3C')
class lilies:
    def big(cx,cy,R,kind):
        k=R/64
        if kind=='warm': return G(cx,cy+7*k,1.4*k,f'<g transform="translate(0 14) scale(1 .45)">{pad(40,"#2F7A55","#7FC08A")}</g>'+lily(),0)
        if kind=='work': return G(cx+22,cy-16,1,pad(34,'#6FB07A','#A2D096'),20)+G(cx-30,cy+26,1,pad(25,'#5C9E73','#93CB95'),200)+G(cx+26,cy-12,.72,lily())+G(cx+16,cy+44,.9,KOI('#F58E54','#FFF1E6'),-14)
        d='#EAF6E4';return G(cx-4,cy-2,1,''.join(f'<ellipse transform="rotate({a})" cx="0" cy="-15" rx="5" ry="15" fill="{d}" opacity=".85"></ellipse>' for a in(62,98,-62,-98))+P('M0 -9V26',s='#7FE0E8',w=5)+C(0,-12,5,'#7FE0E8'),24)
    def small(cx,cy,R): return G(cx,cy,R/19,petals(8,2,16,6.5,['#FFF1EE','#E4708A'])+C(0,0,5,'#FFD877'),0,'tw')
    def tip(x,y,wait): return ''.join(f'<ellipse cx="{x}" cy="{y+2}" rx="{q}" ry="{q*.42:.0f}" fill="none" stroke="#FFFFFF" stroke-width="2.6" opacity=".8"></ellipse>' for q in((22,31) if wait else ()))+G(x,y,.86,KOI('#E0522A' if wait else '#F58E54','#FFF1E6'))
    def usage(cx,cy,r,p):
        a=360*(1-p);t=math.radians(a);q=r+14;e=(cx+q*math.sin(t),cy-q*math.cos(t))
        return ''.join(f'<circle cx="{cx}" cy="{cy}" r="{q+z}" fill="none" stroke="{c}" stroke-width="3.4" stroke-dasharray="34 12"></circle>' for z,c in((8,'#6A76CC'),(15,'#465196')))+C(cx,cy,q,'#33407E')+P(f'M{cx} {cy}V{cy-q}A{q} {q} 0 {1 if a>180 else 0} 1 {e[0]:.1f} {e[1]:.1f}Z','#5DAE74')+''.join(P(f'M{cx+4*math.sin(math.radians(b)):.1f} {cy-4*math.cos(math.radians(b)):.1f}L{cx+q*.82*math.sin(math.radians(b)):.1f} {cy-q*.82*math.cos(math.radians(b)):.1f}',s='#A2D096',w=2.4) for b in range(18,int(a),26))+G(cx,cy+r*.12,r/44,lily())
    def day(x,b,w,h,hi,now):
        m=x+w/2;c='#D8412C' if hi else '#4A55AE' if now else '#7A4A2E';return P(f'M{m} {b}C{m-2} {b-h*.4:.0f} {m+2} {b-h*.6:.0f} {m} {b-h+14:.0f}M{m} {b}C{m-4} {b-h*.3:.0f} {m-11} {b-h*.45:.0f} {m-11} {b-h*.62:.0f}M{m} {b}C{m+5} {b-h*.2:.0f} {m+10} {b-h*.3:.0f} {m+12} {b-h*.48:.0f}',s='#2F7A55',w=3.6)+P(f'M{m} {b-h+20:.0f}V{b-h+5:.0f}',s=c,w=9)+P(f'M{m} {b-h+2:.0f}v-4',s='#2F7A55',w=2.4)
    def check(lit,roof,st): return f'<ellipse cx="32" cy="60" rx="31" ry="8" fill="#36427F"></ellipse>'+G(32,40,1,pad(27,roof,'#FFFFFF33'),0)+C(32,43,15.5,lit)+f'<g transform="translate(0 -3)">{st}</g>'
BIRD=lambda c='#15171E',t='#2E7C88':P('M-9 3L-33 13L-30 17L-5 9Z',c)+P('M-12 2C-10 -9 3 -14 12 -11C19 -9 19 0 13 5C6 11 -8 11 -12 2Z',c)+P('M-6 6C0 11 8 9 12 4C6 3 0 2 -6 6Z','#FFFFFF')+P('M-9 1C-6 -7 2 -9 7 -7C5 -1 -1 3 -9 1Z',t)+C(15,-12,6.6,c)+P('M20 -13L28 -11L20 -9Z',c)+C(16.6,-13.4,1.4,'#FFFFFF')+P('M2 9V15M7 8V14',s=c,w=1.8)
def flake(r,c,w): return ''.join(f'<g transform="rotate({a})">'+P(f'M0 0V{-r}M0 {-r*.62:.1f}L{-r*.28:.1f} {-r*.88:.1f}M0 {-r*.62:.1f}L{r*.28:.1f} {-r*.88:.1f}',s=c,w=w)+'</g>' for a in range(0,360,60))
def bare(x,b,h,c,sn,k=1): 
    y=lambda q:b-h*q
    return P(f'M{x} {b}C{x-2} {y(.4):.0f} {x+2} {y(.6):.0f} {x} {y(1):.0f}M{x} {y(.3):.0f}L{x-10*k} {y(.62):.0f}M{x} {y(.42):.0f}L{x+11*k} {y(.76):.0f}M{x} {y(.62):.0f}L{x-7*k} {y(.88):.0f}M{x+5*k} {y(.58):.0f}L{x+13*k} {y(.6):.0f}',s=c,w=3.4*k)+''.join(C(x+dx*k,y(q),3.6*k,sn) for dx,q in((-10,.64),(11,.78),(-7,.9),(0,1),(13,.61),(-5,.5),(6,.62)))
class magpie:
    def big(cx,cy,R,kind):
        if kind=='warm': return C(cx,cy,R*.92,'#F3B27A')+C(cx,cy,R*.66,'#F9CB9C')+C(cx,cy,R*.4,'#FFF3E0','class="tw"')+P(f'M{cx+R} {cy+R*.5:.0f}C{cx+R*.4:.0f} {cy+R*.3:.0f} {cx} {cy+R*.42:.0f} {cx-R*.8:.0f} {cy+R*.1:.0f}M{cx+R*.35:.0f} {cy+R*.32:.0f}L{cx+R*.1:.0f} {cy-R*.25:.0f}M{cx-R*.2:.0f} {cy+R*.33:.0f}L{cx-R*.45:.0f} {cy-R*.12:.0f}',s='#4A3626',w=R*.075)+P(f'M{cx+R*.9:.0f} {cy+R*.4:.0f}C{cx+R*.4:.0f} {cy+R*.23:.0f} {cx+R*.1:.0f} {cy+R*.33:.0f} {cx-R*.3:.0f} {cy+R*.22:.0f}',s='#FFFFFF',w=R*.075)+(G(cx-R*.02,cy+R*.16,R/62,BIRD()) if R>55 else '')
        if kind=='work': return ''.join(G(cx+x,cy+y,1,flake(r,c,w),t,'sp') for x,y,r,c,w,t in((4,-6,38,'#DCE6FF',5,10),(44,36,17,'#A9BCEC',3.6,0),(-46,34,15,'#A9BCEC',3.4,20)))
        return G(cx-6,cy+4,1,P('M-14 26C-10 0 6 -22 26 -26C26 -6 10 18 -14 26Z','#E6F2F0')+P('M-20 32C-8 10 6 -6 20 -20',s='#1F4F58',w=2.6)+P('M-2 14C6 12 14 4 20 -6C10 -2 2 4 -2 14Z','#5FA7AE'))
    def small(cx,cy,R): return G(cx,cy,1,flake(R*.95,'#FFFFFF',max(2.4,R*.17)),12,'sp')
    def tip(x,y,wait): return (C(x,y-10,22,'#EB9A58')+C(x,y-10,15,'#FBD9AF') if wait else '')+G(x,y-13,.92,BIRD())
    def usage(cx,cy,r,p):
        q=r+20;i=f'mg{int(cx)}{int(r)}';top=cy+q-(2*q)*p
        return f'<clipPath id="{i}">{C(cx,cy,q,"#000")}</clipPath><g clip-path="url(#{i})">'+R_(cx-q,cy-q,2*q,2*q,'#5C74AE')+C(cx,cy-q*.12,q*.56,'#F3B27A')+C(cx,cy-q*.12,q*.38,'#FFE9CC')+P(f'M{cx-q} {top+4:.0f}q{q*.5:.0f} {-q*.24:.0f} {q} 0t{q} 0V{cy+q}H{cx-q}Z','#F4F2F6')+P(f'M{cx-q} {top+q*.4:.0f}q{q*.5:.0f} {-q*.2:.0f} {q} 0t{q} 0V{cy+q}H{cx-q}Z','#CCD6EF')+'</g>'
    def day(x,b,w,h,hi,now): return bare(x+w/2,b,h-3,'#A03A22' if hi else '#4C629C' if now else '#4A3B30','#F2B8A4' if hi else '#8EA3D6' if now else '#FFFFFF')
    def check(lit,roof,st): return R_(12,24,40,42,'#6B5442',4)+C(32,45,14.5,lit)+f'<g transform="translate(0 -1)">{st}</g>'+P('M4 28L32 5L60 28',s=roof,w=8)+P('M9 20L32 1L55 20',s='#FFFFFF',w=6)
def sun(r,n=16,cols=('#FFC933','#F2A516'),mid='#7A4A0C',dim=None,left=None):
    s=''
    for i in range(n):
        on=left is None or i<round(n*left); s+=f'<path transform="rotate({360*(i+.5)/n:.1f})" d="M0 {-r*.4:.1f}C{r*.2:.1f} {-r*.55:.1f} {r*.17:.1f} {-r*.8:.1f} 0 {-r}C{-r*.17:.1f} {-r*.8:.1f} {-r*.2:.1f} {-r*.55:.1f} 0 {-r*.4:.1f}Z" fill="{cols[i%2] if on else dim}"></path>'
    s+=C(0,0,r*.5,mid)
    if r>24:
        for i in range(int(r*1.1)):
            a=i*2.39996;q=r*.46*math.sqrt(i/(r*1.1));s+=C(q*math.cos(a),q*math.sin(a),r*.032,'#C98A1E' if i%3 else '#3A2206')
    else: s+=C(0,0,r*.24,'#C98A1E')
    return s
def stalk(x,b,h,r,c1,c2,mid): return P(f'M{x} {b}V{b-h+r:.0f}M{x} {b-h*.3:.0f}q9 -2 11 -10',s='#4F7A22',w=3.6)+G(x,b-h+r,1,sun(r,10,(c1,c2),mid))
class flowers:
    def big(cx,cy,R,kind):
        if kind=='warm': return G(cx,cy,1,sun(R*1.02,18,('#FFD54A','#FFB91F'),'#6E3D08'),0,'sp')
        if kind=='work': return P(f'M{cx+14} {cy-14}C{cx+4} {cy+30} {cx-6} {cy+50} {cx-8} {cy+80}M{cx-34} {cy+22}C{cx-30} {cy+44} {cx-24} {cy+60} {cx-20} {cy+80}M{cx+46} {cy+34}C{cx+34} {cy+50} {cx+20} {cy+66} {cx+16} {cy+80}',s='#8FB85A',w=6)+G(cx+14,cy-18,1,sun(37,16))+G(cx-34,cy+20,1,sun(24,13,('#FFE07A','#FFC933')))+G(cx+48,cy+32,1,sun(21,12,('#F7A63A','#E8871C')))
        return P(f'M{cx-20} {cy+22}C{cx-6} {cy+6} {cx+4} {cy-8} {cx+14} {cy-24}',s='#CBE39A',w=4)+''.join(f'<path transform="translate({cx+x} {cy+y}) rotate({a})" d="M0 0C10 -6 20 -5 27 2C18 8 8 8 0 0Z" fill="{c}"></path>' for x,y,a,c in((-10,11,-4,'#8FB85A'),(-6,7,-128,'#A8C96A'),(4,-7,-14,'#CBE39A'),(6,-10,-122,'#8FB85A')))
    def small(cx,cy,R): return G(cx,cy,1,sun(R*1.08,11),0,'tw')
    def tip(x,y,wait): return G(x,y,1,sun(24 if wait else 21,12,('#F0803A','#D95B1A') if wait else ('#FFC933','#F2A516'),'#5A3208'),0,'tw')
    def usage(cx,cy,r,p): return G(cx,cy,1,sun(r+22,20,('#FFC933','#F2A516'),'#8A5A14','#5F4722',1-p))
    def day(x,b,w,h,hi,now): return stalk(x+w/2,b,h,14,*(('#D9481C','#B23A12','#5A1E08') if hi else ('#4A8FB0','#2F6480','#173A4C') if now else ('#F2A516','#E08E0C','#6E3D08')))
    def check(lit,roof,st): return P('M16 26H48C46 32 58 40 56 52C55 62 46 67 32 67S9 62 8 52C6 40 18 32 16 26Z','#C99A3A')+P('M8 50C16 46 48 46 56 50C56 62 46 67 32 67S9 62 8 50Z','#F0E2B4')+C(32,46,14,lit)+st+''.join(G(x,y,1,sun(11,9,(roof,roof),'#5A3208')) for x,y in((20,16),(44,16),(32,9)))
def px(rows,u,cols,ox=0,oy=0): 
    s=''
    for j,row in enumerate(rows):
        i=0
        while i<len(row):
            k=row[i];n=1
            while i+n<len(row) and row[i+n]==k: n+=1
            if k in cols: s+=R_(ox+i*u,oy+j*u,n*u+.3,u+.3,cols[k])
            i+=n
    return s
def disc(r,f): return [''.join(f(x,y) if (x-r+.5)**2+(y-r+.5)**2<r*r+.3 else '.' for x in range(2*r)) for y in range(2*r)]
STARP=['..a..','.aba.','abcba','.aba.','..a..']
TRAM=['......k........','......k........','.rrrrrrrrrrrrr.','rrrrrrrrrrrrrrr','ryyryyryyryyryr','ryyryyryyryyryr','rrrrrrrrrrrrrrr','rrrrrrrrrrrrrrl','.kk..kk..kk.kk.']
def pine(x,b,h,c,sn,st):
    u=3;n=max(3,round(h/9));s=R_(x-1.5,b-4,3,4,'#5A3A2E')
    for i in range(n):
        w=(n-i)*(26/n)+3;w=round(w/6)*6+3;y=b-4-(i+1)*((h-10)/n);H=(h-10)/n+.4;s+=R_(x-w/2,y,w,H,c)+R_(x-w/2+3,y,max(3,w-9),2.4,sn)
    return s+R_(x-1.5,b-h+1,3,6,st)+R_(x-4.5,b-h+3,9,2,st)
class city:
    def big(cx,cy,R,kind):
        if kind=='warm':
            u=R/15;f=lambda x,y:('k' if (x-12.5)**2+(y-12.5)**2>121 else 'w' if (x-12.5)**2+(y-12.5)**2<64 else 'y');d=[list(q) for q in disc(13,f)]
            for y in range(6,14): d[y][13]=d[y][12]='i'
            for x in range(13,19): d[13][x]=d[12][x]='i'
            for x,y in((12,3),(13,3),(12,22),(13,22),(3,12),(3,13),(22,12),(22,13)): d[y][x]='i'
            return px([''.join(q) for q in d],u,{'k':'#8A4B14','w':'#FFF6E0','y':'#FFE9B0','i':'#2A1B3A'},cx-13*u,cy-13*u)
        if kind=='work':
            s=''
            for bx,w,h,c in((-66,40,74,'#7A2F3A'),(-22,46,104,'#2C3A72'),(28,44,86,'#7A5330')):
                X=cx+bx;Y=cy+78-h;s+=R_(X,Y,w,h,c)+R_(X-3,Y-5,w+6,6,'#DCE4FF')
                for j in range(int(h//21)):
                    for i in range(int(w//14)): s+=R_(X+5+i*13,Y+9+j*20,8,11,'#FFD877' if (i*3+j*5+int(w))%4 else '#1B1F4A')
            return s
        return pine(cx,cy+34,66,'#2E8A70','#DCE4FF','#FFD877')
    def small(cx,cy,R): u=max(3,round(R/3.2));return f'<g class="tw">{px(STARP,u,{"a":"#FFAE4A","b":"#FFD877","c":"#FFFFFF"},cx-2.5*u,cy-2.5*u)}</g>'
    def tip(x,y,wait): return px(TRAM,3,{'k':'#1B1A3C','r':'#B5371B' if wait else '#A8323E','y':'#FFE08A','l':'#FFFFFF'},x-23,y-22)+(px(['a','a','a','.','a'],3.4,{'a':'#8A2A0C'},x+27,y-22) if wait else '')
    def usage(cx,cy,r,p):
        n=11;u=(r+16)/n;q=lambda x,y:('d' if x>=2*n*(1-p) else 'c' if (x,y) in((7,6),(8,6),(7,7),(12,4),(5,13),(6,13),(5,14),(3,9)) else 'm');return ''.join(R_(cx+a,cy+b,3,3,'#DADFF8') for a,b in((-r-26,-r-6),(r+16,-r-12),(r+22,r*.6),(-r-20,r+4)))+px(disc(n,q),u,{'m':'#F4F1FF','c':'#C4C8E8','d':'#4A4A92'},cx-n*u,cy-n*u)
    def day(x,b,w,h,hi,now): return pine(x+w/2,b,h,'#B5342E' if hi else '#4756B4' if now else '#1F5F52','#FFD0B8' if hi else '#C6D1F8' if now else '#EAF1FF','#FFAE4A')
    def check(lit,roof,st): return R_(10,28,44,40,'#6A6ABC')+R_(20,34,24,24,'#1B1A3C')+R_(22,36,20,20,lit)+f'{st}'+''.join(R_(6+i*5,24-i*5,52-i*10,5.4,roof) for i in range(5))+R_(3,28,58,4,'#EAF1FF')
def fan(r,n,cols,rib): # a parasol from above: n cloth panels between ribs, the edge hangs in a curve between two ribs
    s='';q=lambda a,k: f'{k*math.sin(math.radians(a)):.1f} {-k*math.cos(math.radians(a)):.1f}'
    for i in range(n):
        a=360*i/n;b=360*(i+1)/n; s+=P(f'M0 0L{q(a,r)}Q{q((a+b)/2,r*.9)} {q(b,r)}Z',cols[i%len(cols)])
    s+=''.join(P(f'M0 0L{q(360*i/n,r)}',s=rib,w=max(1.4,r*.03)) for i in range(n))+''.join(C(r*math.sin(math.radians(360*i/n)),-r*math.cos(math.radians(360*i/n)),max(1.6,r*.04),rib) for i in range(n))
    return s+C(0,0,r*.1,rib)
def rose(r,c=('#F3B9BE','#FBE3DF','#FFF8EE','#E68F9A')):
    s=''.join(C(r*.5*math.cos(i*1.2566-1.57),r*.5*math.sin(i*1.2566-1.57),r*.52,c[i%2]) for i in range(5))
    return s+C(0,0,r*.5,c[2])+P(f'M{-r*.24:.1f} {r*.04:.1f}A{r*.24:.1f} {r*.24:.1f} 0 1 1 {r*.1:.1f} {r*.22:.1f}',s=c[3],w=max(1.3,r*.13))
def canopy(x,y,w,c,c2,rib): # a parasol from the side
    h=w*.5;L=x-w/2;R=x+w/2
    return P(f'M{L:.1f} {y}C{L:.1f} {y-h*.72:.1f} {x-w*.24:.1f} {y-h:.1f} {x} {y-h:.1f}C{x+w*.24:.1f} {y-h:.1f} {R:.1f} {y-h*.72:.1f} {R:.1f} {y}Q{x+w*.33:.1f} {y-h*.2:.1f} {x+w*.17:.1f} {y}Q{x} {y-h*.22:.1f} {x-w*.17:.1f} {y}Q{x-w*.33:.1f} {y-h*.2:.1f} {L:.1f} {y}Z',c)+P(f'M{x} {y-h:.1f}C{x+w*.1:.1f} {y-h*.7:.1f} {x+w*.16:.1f} {y-h*.4:.1f} {x+w*.17:.1f} {y}Q{x+w*.33:.1f} {y-h*.2:.1f} {R:.1f} {y}C{R:.1f} {y-h*.72:.1f} {x+w*.24:.1f} {y-h:.1f} {x} {y-h:.1f}Z',c2)+P(f'M{x} {y-h:.1f}v{-w*.07:.1f}',s=rib,w=max(2,w*.05))
def lady(par='#FFF4D6',par2='#EBD7A4',dress='#8D86CF',light='#C9C2F0',hair='#2A1B14'): # seen from behind, walking right; 0 0 is the middle of the figure
    return P('M-2 -8L10 -30',s=hair,w=1.8)+P('M-6 -11C-8 -6 -8 -1 -7 3C-12 10 -16 18 -18 27C-10 30 8 30 15 27C13 17 9 9 5 3C6 -2 6 -7 4 -11Z',dress)+P('M-1 -11C-4 -5 -4 0 -3 4C-6 12 -7 21 -7 28.7C-1 29.6 6 29.2 9 28.6C8 18 5 9 2 3C2 -2 3 -7 2 -11Z',light)+P('M3 -8C8 -5 9 -2 6 1',s=dress,w=3.4)+P('M-1 -11V-15',s='#E9B99A',w=4)+C(0,-16,4.3,'#E9B99A')+C(-1.6,-17,4.6,hair)+C(-5.4,-16.4,2.3,hair)+f'<g transform="rotate(12 3 -18)">{canopy(3,-20.5,31,par,par2,hair)}</g>'
def rosetree(cx,b,R,left=1,n=19,cols=('#F3B9BE','#FFF1E6'),leaf=('#4F7F33','#6E9C45'),seed=4): # a rose grown as a small tree
    r=random.Random(seed);top=b-R*2.45;cy=top+R
    s=P(f'M{cx} {b}V{cy+R*.4:.1f}',s='#A79A86',w=max(2.6,R*.13))+''.join(C(cx+R*.62*math.cos(i*1.047),cy+R*.5*math.sin(i*1.047),R*.46,leaf[i%2]) for i in range(6))+C(cx,cy,R*.6,leaf[0])
    pts=[(cx+R*.96*math.sqrt((i+.5)/n)*math.cos(i*2.39996),cy+R*.84*math.sqrt((i+.5)/n)*math.sin(i*2.39996)) for i in range(n)]
    keep=round(n*left)
    for i,(x,y) in enumerate(sorted(pts,key=lambda p:-p[1])):
        if i<n-keep: s+=f'<ellipse cx="{cx+R*1.15*(2*((i*7)%max(1,n-keep)+.5)/max(1,n-keep)-1):.1f}" cy="{b+R*.05+(i%3)*R*.09:.1f}" rx="{R*.1:.1f}" ry="{R*.055:.1f}" fill="{cols[i%2]}"></ellipse>'
        else: s+=C(x,y,R*.145,cols[i%2])+C(x,y,R*.06,'#E68F9A')
    return s
class garden:
    def big(cx,cy,R,kind):
        if kind=='warm': return G(cx,cy,1,fan(R*1.02,10,('#FFF6DC','#FBE3AE'),'#9A4A22'),9,'sp')
        if kind=='work':
            r=random.Random(9);bed=lambda x:cy+56-26*math.exp(-((x-cx-20)/46)**2)
            s=P(f'M{cx-104} {cy+90}C{cx-74} {cy+54} {cx-36} {cy+30} {cx+20} {cy+30}S{cx+80} {cy+52} {cx+100} {cy+56}V{cy+90}Z','#3E7A3A')
            for i in range(46):
                x=cx-58+i*3.4;y=bed(x)+4+r.random()*(cy+78-bed(x)); s+=C(x,y,4.3,('#F2542F','#FF7A52','#D93A22')[i%3])
            return s+G(cx-28,cy+20,1.62,lady('#FFF4D6','#EBD7A4','#A59EE0','#E4DFFA','#1A1420'))+rosetree(cx+38,cy+40,27,1,17)
        return P(f'M{cx-20} {cy+24}C{cx-10} {cy+8} {cx-4} {cy-2} {cx+2} {cy-8}',s='#B4D07C',w=4)+''.join(f'<path transform="translate({cx+x} {cy+y}) rotate({a})" d="M0 0C6 -9 16 -9 22 -2C16 6 6 7 0 0Z" fill="{c}"></path>' for x,y,a,c in((-14,14,-10,'#8DB455'),(-10,8,-165,'#B4D07C')))+G(cx+6,cy-13,1,rose(15))
    def small(cx,cy,R): return G(cx,cy,1,rose(R*.98),0,'tw')
    def tip(x,y,wait): return (halo(x,y-3,20,27,['#F2704C','#F9B08E'],7,4,3) if wait else '')+G(x,y-3,.7,lady('#C8391F','#A32A16','#4A5AA6','#7C88CC') if wait else lady('#FFFAEA','#F0DDAE','#4A5AA6','#7C88CC'))
    def usage(cx,cy,r,p): return f'<ellipse cx="{cx}" cy="{cy+r+15}" rx="{r+20}" ry="{r*.24:.1f}" fill="#35601F"></ellipse>'+rosetree(cx,cy+r+13,(r+13)*.86,1-p,26)
    def day(x,b,w,h,hi,now):
        m=x+w/2;R=13;c,l=(('#FFD9CF','#FFFFFF'),('#B3261C','#D2452E')) if hi else (('#FFFFFF','#DCE1FA'),('#4A5AA6','#6C7CCB')) if now else (('#F3A9B3','#FFF1E6'),('#4F7F33','#6E9C45'))
        return P(f'M{m} {b}V{b-h+R:.0f}',s='#7D7060',w=3.4)+''.join(C(m+7*math.cos(i*1.2566-1.57),b-h+R+1+7*math.sin(i*1.2566-1.57),7.2,l[i%2]) for i in range(5))+C(m,b-h+R+1,8,l[0])+''.join(C(m+dx,b-h+R+dy,2.3,c[i%2]) for i,(dx,dy) in enumerate(((-7,-3),(0,-8),(8,-2),(-3,2),(4,6),(-8,6),(3,-2))))
    def check(lit,roof,st): return P('M32 20V67',s='#8FA898',w=3.6)+canopy(32,31,62,roof,roof,'#F9F3E3')+P('M32 0V25M32 0C24 8 21 16 21.5 26M32 0C40 8 43 16 42.5 26',s='#FFFFFF55',w=1.8)+C(32,46,14.5,lit)+st
def hook(t,ns):
    """Put the drawings of one painting in the place of the star, the moon, the cypress and the house."""
    T=globals()[t]
    def rings(cx,cy,R,cols,core=None,step=7,sw=5.4,seed=3,r0=None,op=1,arc=1):
        if R==19: return T.tip(cx,cy,core=='#FFF6DC')
        if R<30: return T.small(cx,cy,R)
        return T.big(cx,cy,R,'warm' if core=='#FFF6DC' else 'work' if core==ns['STAR'] else 'help')
    ns['rings']=rings; ns['moon']=lambda cx,cy,r,p_,bg=None: T.usage(cx,cy,r,p_)
    ns['tree']=lambda x,b,w,h,c,c2: T.day(x,b,w,h,c=='#B5371B',c==ns['CO'])
    ns['house']=lambda x,k,lit,roof,st: f'<g transform="translate({x} 62) scale({k})">{T.check(lit,roof,st)}</g>'
