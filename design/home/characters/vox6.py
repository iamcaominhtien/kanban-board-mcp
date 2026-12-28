"""Renders the voxel characters of Home: for every frame an `art` picture and a `mask` picture.

    blender -b -t 1 -P vox6.py -- OUT SIZE SAMPLES dev,pm,.. work,ask,.. 0,1,.. [--skip]

`art` is the character, grey where the team colour goes (the board; the helmet badge; all team parts of the lead).
`mask` is white where the team colour goes; its alpha is the share of the colour on each part (PLATE_SHARE, LEAD_SHARE).
pack.py joins the frames into the sheets the app ships; README.md says how to run both.
The names inside (designer, reviewer, ...) are the painter's own; roles.json maps them to file names.
"""
import bpy,bmesh,math,sys,os,itertools
from mathutils import Vector
A=sys.argv[sys.argv.index('--')+1:];OUT,SZ,SM=A[0],int(A[1]),int(A[2]);WHO,ST,FR=A[3].split(','),A[4].split(','),[int(x) for x in A[5].split(',')]
N=16;TAU=math.tau;INK='#15121F';SCALE=24.6;ZC=8.36
COL=dict(dev='#9BD35A',designer='#F07CB4',reviewer='#8B6BE0',tester='#FFC93C',pm='#4C8DF0',ba='#2FB3C4',qa='#FF8F1A',writer='#3F51A3',devops='#8FA0B8',security='#D3263F',data='#4FC3F0',triage='#94663B',lead='#888888',guest='#EDF0F7',plain='#AEB9CF')
PAL=dict(G='#B6FF5C',k='#26243A',w='#FFFDF4',y='#FFD23F',Y='#F2B01E',c='#2FC0D8',v='#6A4BF0',s='#C9D2E3',n='#5A4636',d='#F2D3A0',g='#BFE6FA',h='#56627F',r='#E8505F',b='#2F6FE0',B='#1D4FB0',m='#A9BCE0',t='#B98A4A',u='#7A5527')
NAME=dict(pm='PM',ba='BA',designer='UX',dev='DEV',qa='QA',reviewer='REV',tester='UAT',writer='DOC',devops='OPS',security='SEC',data='DATA',triage='TRI',lead='LEAD',guest='MCP',plain='AI')
SC=.96;BW,BH,LU=13,4.4,.64   # figure scale; board width and height, letter pixel: the same for everybody
FONT=dict(B='kkk. k..k kkk. k..k kkk.',X='k..k k..k .kk. k..k k..k',V='k...k k...k .k.k. .k.k. ..k..',O='.kk. k..k k..k k..k .kk.',Q='.kk. k..k k..k k.kk .kkk',S='.kkk k... .kk. ...k kkk.',E='kkk k.. kk. k.. kkk',C='.kkk k... k... k... .kkk',U='k..k k..k k..k k..k .kk.',R='kkk. k..k kkk. k..k k..k',I='k k k k k',T='kkk .k. .k. .k. .k.',Y='k.k k.k .k. .k. .k.',P='kkk. k..k kkk. k... k...',M='k...k kk.kk k.k.k k...k k...k',D='kkk. k..k k..k k..k kkk.',A='.kk. k..k kkkk k..k k..k',N='k..k kk.k k.kk k..k k..k',L='k.. k.. k.. k.. kkk')
# X stays as first drawn (4 cells wide); the owner refused the other shapes
def fine(c): return 5/len(FONT[c].split())   # size of one drawn cell, in letter cells
def tw(t): return sum(len(FONT[c].split()[0])*fine(c) if c!=' ' else 2 for c in t)+len(t)-1
def key(k=1,w=0,plate=False): return ('key',k,w,plate)
# the grey that stands for the team colour: k = strength, w = white mixed in; the mask says how much the app paints.
# The shares were fitted to the approved characters (the board CastMeet): below 1 a little white stays in, so that
# multiply comes out as bright as there. The feet, head and flag of the lead start from a lighter grey for the same reason.
GREY,GREY_FEET,GREY_LEAD=.7,1.0,.85
PLATE_SHARE=.84
# the lead, by (k, w) of the part: head, flag, hands, their light side, feet
LEAD_SHARE={(1,.05):.65,(1,0):.7,(.75,.25):.42,(.55,.38):.44,(.4,0):.74}
def mix(h,t,q): return '#'+''.join('%02X'%round(int(h[i:i+2],16)*(1-q)+int(t[i:i+2],16)*q) for i in(1,3,5))
lin=lambda h:tuple((x/12.92 if x<=.04045 else ((x+.055)/1.055)**2.4) for x in(int(h[i:i+2],16)/255 for i in(1,3,5)))+(1,)
def mat(h):
    m=bpy.data.materials.new('m');m.use_nodes=True;b=m.node_tree.nodes['Principled BSDF'];b.inputs['Roughness'].default_value=.55
    share=0.
    if isinstance(h,tuple):
        _,q,w,pl=h;v=min(1,(GREY_FEET if q==.4 else GREY_LEAD if ROLE=='lead' and q==1 and not pl else GREY)*q+w);b.inputs['Base Color'].default_value=(v,v,v,1)
        # outside the lead only the board and the badge on the DevOps helmet take the team colour
        share=PLATE_SHARE if pl else LEAD_SHARE[(q,w)] if ROLE=='lead' else .7
    else: b.inputs['Base Color'].default_value=lin(h)
    m['share']=share
    return m
def flat(share):
    """A material that shows `share` as plain light, for the mask pass."""
    name=f'mask{int(share*100)}'
    if name in bpy.data.materials: return bpy.data.materials[name]
    m=bpy.data.materials.new(name);m.use_nodes=True;nt=m.node_tree;nt.nodes.clear()
    out=nt.nodes.new('ShaderNodeOutputMaterial');em=nt.nodes.new('ShaderNodeEmission')
    em.inputs['Color'].default_value=(share,share,share,1);nt.links.new(em.outputs[0],out.inputs['Surface']);return m
def mesh(cells,par,h,e=.05):
    """Chamfered boxes: (cx,cy,cz,sx,sy,sz)."""
    V=[];F=[]
    for cx,cy,cz,sx,sy,sz in cells:
        idx={};d=(sx/2,sy/2,sz/2);c=(cx,cy,cz)
        for s in itertools.product((-1,1),repeat=3):
            for ax in range(3): idx[(*s,ax)]=len(V);V.append(tuple(c[i]+s[i]*(d[i]-(e if i!=ax else 0)) for i in range(3)))
        for ax in range(3):
            o=[i for i in range(3) if i!=ax]
            def K(a,u,v): k=[0,0,0];k[ax]=a;k[o[0]]=u;k[o[1]]=v;return k
            for s in(-1,1): F.append([idx[(*K(s,u,v),ax)] for u,v in((-1,-1),(1,-1),(1,1),(-1,1))])
            for u,v in((-1,-1),(-1,1),(1,-1),(1,1)):
                p,q=K(-1,u,v),K(1,u,v);F.append([idx[(*p,o[0])],idx[(*q,o[0])],idx[(*q,o[1])],idx[(*p,o[1])]])
        for k in itertools.product((-1,1),repeat=3): F.append([idx[(*k,i)] for i in range(3)])
    m=bpy.data.meshes.new('m');m.from_pydata(V,[],F);bm=bmesh.new();bm.from_mesh(m);bmesh.ops.recalc_face_normals(bm,faces=bm.faces);bm.to_mesh(m);bm.free()
    m.materials.append(mat(h));ob=bpy.data.objects.new('o',m);bpy.context.scene.collection.objects.link(ob);ob.parent=par;return ob
def emp(p=None,l=(0,0,0)): o=bpy.data.objects.new('e',None);bpy.context.scene.collection.objects.link(o);o.parent=p;o.location=l;return o
def setup(who):
    CX=0
    bpy.ops.wm.read_factory_settings(use_empty=True);s=bpy.context.scene;s.render.engine='CYCLES';s.cycles.samples=SM;s.cycles.use_denoising=True;s.cycles.max_bounces=3;s.render.use_persistent_data=True
    s.render.film_transparent=True;s.render.resolution_x=s.render.resolution_y=SZ;s.view_settings.view_transform='Standard';s.render.image_settings.color_mode='RGBA'
    w=bpy.data.worlds.new('w');s.world=w;w.use_nodes=True;b=w.node_tree.nodes['Background'];b.inputs[0].default_value=(.8,.87,1,1);b.inputs[1].default_value=.6
    for l,e,z,c in(((-14,-24,26),9000,12,(1,.95,.86)),((18,-10,10),1500,12,(.75,.85,1)),((6,20,22),5000,10,(1,.95,.9))):
        d=bpy.data.lights.new('l','AREA');d.energy=e;d.size=z;d.color=c;o=bpy.data.objects.new('l',d);s.collection.objects.link(o);o.location=l;o.rotation_euler=(Vector((0,0,5))-Vector(l)).to_track_quat('-Z','Y').to_euler()
    c=bpy.data.cameras.new('c');c.type='ORTHO';c.ortho_scale=SCALE;o=bpy.data.objects.new('c',c);s.collection.objects.link(o);o.location=(CX,-40,ZC+12);o.rotation_euler=(Vector((CX,0,ZC))-Vector(o.location)).to_track_quat('-Z','Y').to_euler();s.camera=o
FH=1.6
def build(w):
    global ROLE
    ROLE=w;PLATE=key(1,0,True);lead=w=='lead';small=w=='tester';col=COL[w]
    BODY=key(1,.05) if lead else col;dark=key(.4) if lead else mix(col,'#1B1740',.38);lite=key(.55,.38) if lead else mix(col,'#FFFFFF',.45);mit=key(.75,.25) if lead else mix(col,'#FFFFFF',.42)
    if w=='guest': dark,lite,mit='#9AA8C8','#FFFFFF','#FFFFFF'
    if w=='writer': lite=mix(col,'#FFFFFF',.55)
    k=dict(root=emp(),eyes=[],role=w,bars=[]);k['root'].scale=(SC,)*3;k['turn']=emp(k['root']);k['up']=emp(k['turn'],(0,0,FH));up=k['head']=emp(k['up'])   # up: board and hands; head: everything above it
    P=dict(PAL,T=key(),L=lite,O=BODY,D=dark)
    def slab(cells,h,front,out=.14,par=None): return mesh([(x,front-out/2+.05,z,sx,out+.1,sz) for x,z,sx,sz in cells],par or up,h,.03)
    def top(pat,x,z,ys,u=1,par=None,skip=()):
        """ASCII top part; x = centre, z = bottom, ys = layers in depth."""
        R=pat.split();W=max(map(len,R));lay={}
        for r,row in enumerate(R):
            for c,ch in enumerate(row):
                if ch!='.': lay.setdefault(ch,[]).extend((x+(c-(W-1)/2)*u,y,z+(len(R)-r-.5)*u,u,1 if len(ys)>1 else ys_d,u) for y in ys)
        for ch,v in lay.items(): mesh(v,par or up,P[ch])
    ys_d=1.4;Y4=(-1.5,-.5,.5,1.5);Y2=(-.5,.5);Y1=(0,)
    def eye(cx,cz,n,front):
        if w=='guest': slab([(cx,cz,n+1.7,n+1.7)],'#A9B6D6',front,.1);front-=.06
        slab([(cx,cz,n+1,n+1)],PAL['w'],front,.16);front-=.14;p=emp(up)
        op=[slab([(cx+i-(n-1)/2,cz+j-(n-1)/2,1,1) for i in range(n) for j in range(n)],INK,front,.18,p),slab([(cx-n/2+.52,cz+n/2-.52,.8,.8)],'#FFFFFF',front,.24,p)]
        cl=[slab([(cx,cz-.25,n+.3,.5)],INK,front,.18)]
        hp=[slab([(cx-.95,cz-.35,.65,.65),(cx-.45,cz+.2,.65,.65),(cx,cz+.5,.65,.65),(cx+.45,cz+.2,.65,.65),(cx+.95,cz-.35,.65,.65)],INK,front,.18)]
        k['eyes'].append((p,op,cl,hp))
    def text(lines,par,zmid,front,u,h,gap=1.3,d=.34):
        """Raised voxel letters, lines centred on x=0 and on zmid."""
        tot=len(lines)*5+(len(lines)-1)*gap;cs=[]
        for n,t in enumerate(lines):
            x=-tw(t)/2;zt=tot/2-n*(5+gap)
            for c in t:
                if c==' ': x+=3;continue
                R=FONT[c].split();q1=fine(c)
                for q,row in enumerate(R):
                    for m,ch in enumerate(row):
                        if ch=='k': cs.append(((x+(m+.5)*q1)*u,front-d/2+.02,zmid+(zt-(q+.5)*q1)*u,u*q1*1.002,d+.04,u*q1*1.002))
                x+=len(R[0])*q1+1
        mesh(cs,par,h,.0005)
    def board(W,H,y0,y1,z0,par,body,face,ink,lines,u,rim=.5):
        """Voxel block with clipped corners, a smooth face plate and raised letters."""
        nx=round(W);nz=max(3,round(H));ny=max(1,round(y1-y0));sx,sz,sy=W/nx,H/nz,(y1-y0)/ny
        mesh([((a-(nx-1)/2)*sx,y0+(b+.5)*sy,z0+(c+.5)*sz,sx,sy,sz) for a in range(nx) for b in range(ny) for c in range(nz) if not(a in(0,nx-1) and c in(0,nz-1))],par,body)
        f=.16;w1,h1=W-2*rim,H-2*rim;zc=z0+H/2
        mesh([(0,y0-f/2+.05,zc,w1,f+.1,h1-.7),(0,y0-f/2+.05,zc,w1-.7,f+.099,h1)],par,face,.004)
        text(lines,par,zc,y0-f,u,ink)
    board(BW,BH,-2.6,2.0,0,k['up'],PLATE,PLATE,'#FFFFFF',[NAME[w]],LU)
    L=(8,6,5,-.2) if small else (10,6,5,-.4);k['W']=L[0];mesh([(-.2,0,BH+.2,9.6,4.7,.5)] if lead else [(0,0,BH+.2,5.5,3,.5)],up,PAL['y' if lead else 'k']);z=BH+.4;L=[None,L]
    for n,(q_,h) in enumerate(zip(L,(0,BODY))):
        if q_ is None: continue
        W,H,Q,o=q_
        mesh([(c-(W-1)/2+o,y-(Q-1)/2,z+r+.5,1,1,1) for c in range(W) for r in range(H) for y in range(Q) if not(c in(0,W-1) and r in(0,H-1))],up,h)
        if n: fz,fo,ff=z,o,-Q/2
        z+=H;mesh([(o*.3,0,z+.2,5.5,3,.5)],up,PAL['k']);z+=.4
    k['mk']=board;k['H']=z;kids=len(up.children);ex=2.1 if small else 2.6
    eye(-ex,fz+3.7,2,ff);eye(ex,fz+3.7,2,ff);cz=fz+1.1;u=.62;f=ff
    k['smile']=slab([(-u*1.5,cz+u*.8,u,u),(-u*.5,cz,u,u),(u*.5,cz,u,u),(u*1.5,cz+u*.8,u,u)],INK,f)
    k['open']=slab([(0,cz+.1,1.9,1.5)],INK,f);k['tongue']=slab([(0,cz-.35,1.2,.5)],'#E8553F',f,.2);k['tiny']=slab([(0,cz+.1,1.0,.5)],INK,f)
    k['wavy']=slab([(-u*1.5,cz,u,u),(-u*.5,cz+u*.7,u,u),(u*.5,cz,u,u),(u*1.5,cz+u*.7,u,u)],INK,f)
    for ob in list(up.children)[kids:]: ob.location.x=fo
    X=.6
    # top cards: one silhouette per role
    if w=='dev':
        top('LLLLLLLLL',-.4,z,Y4);top('hhhhhhhhhhhhh hkkkkkkkkkkkh hkkkkkkkkkkkh hkkkkkkkkkkkh hkkkkkkkkkkkh hkkkkkkkkkkkh hkkkkkkkkkkkh hkkkkkkkkkkkh hhhhhhhhhhhhh',-.4,z+1,Y1,.68)
        top('gg...... .gg..... ..gg.... .gg..... gg..wwww'.replace('g','G'),-.4,z+1+2*.68,(-.35,),.68)
    elif w=='designer': top('.LLLLL. LLLLLLL',X,z,Y4);top('...yy.... ...yy.vv. ccyyyyvvv ccc.yy.vv',X,z+2,(-1,0,1),.85);slab([(X-2.4,z+1.2,1.3,1.6),(X,z+1.5,1.2,1.0),(X+2.2,z+.9,1.2,2.0)][:1],PAL['c'],-2,.2);slab([(X,z+1.4,1.2,1.2)],PAL['y'],-2,.2);slab([(X+2.2,z+1.1,1.2,1.8)],PAL['v'],-2,.2)
    elif w=='reviewer':
        top('LLLLLL LLLLLL',X,z,Y4);mesh([(X+a,b,z+2.5,1,1,1) for a in[i-5 for i in range(11)] for b in[j-3 for j in range(7)]],up,PAL['k']);mesh([(X,0,z+3.3,1.4,1.4,.7)],up,PAL['y']);mesh([(X-5.3,-3.3,z+2.4-i*.8,.8,.8,.8) for i in range(4)]+[(X-5.3,-3.3,z-1,1.3,1.3,1.2)],up,PAL['y'])
    elif w=='tester': top('.LLL. LLLLL',X-.4,z,Y4);top('.k.',X-.4,z+2,Y1,.8);k['prop']=emp(up,(X-.4,0,z+3.2));mesh([(a,0,0,1,1.3,.7) for a in(-3,-2,-1)],k['prop'],PAL['c']);mesh([(a,0,0,1,1.3,.7) for a in(1,2,3)],k['prop'],PAL['v']);mesh([(0,0,0,1,1,.9)],k['prop'],PAL['k'])
    elif w=='pm': top('LLLLLLL LLLLLLL',X,z,Y4);top('kyyyyy. kyyyyyy kyyyyy. k...... k......',X+1,z+2,Y1,.85)
    elif w=='ba':
        top('.LLLL. LLLLLL',-.4,z,Y4)
        for sg in(-1,1): top('.OOO. OOOOO OOOOO OOOOO .OOO.',-.4+sg*5.2,z-1.2,(-.5,.5));mesh([(-.4+sg*5.2+a,-1.05,z+1.3+b,1,.3,1) for a in(-1,0,1) for b in(-1,0,1)],up,'#BDF0F2')
    elif w=='qa': top('.kkkkk. kkkkkkk',X-.6,z,Y4);top('rr.......rr rr.......rr .k.......k. ..k.....k.. ...k...k...'.replace('r','k'),X-.6,z+2,Y1,.9);slab([(X-2.2,z+1,1,1),(X+1,z+1,1,1)],PAL['y'],-2,.2)
    elif w=='writer': top('LLLLLLL',X,z,Y4);top('...h... ..hkh.. ..mkm.. .mmkmm. mmmkmmm mmkkkmm .mmmmm. ..yyy..',X,z+1,Y2,.68)
    elif w=='devops':
        top('..yyyyy.. .yyyyyyy. .yyyyyyy.',-.4,z+1,(-2,-1,0,1,2));top('yyy',-.4,z+4,(-2,-1,0,1,2),.8);mesh([(-.4+a,b,z+.5,1,1,1) for a in range(-5,6) for b in range(-3,4)],up,PAL['Y']);slab([(-.4,z+2.3,2.2,1.6)],key(),-2.5,.2)
    elif w=='security': top('.yyyyyy. yyyyyyyy yyyyyyyy',X-.6,z,Y4);top('.hhhh. hh..hh h....h',X-.6,z+3,Y2,1);slab([(X-.6,z+1.8,1.2,1.0),(X-.6,z+.9,.7,1.2)],PAL['k'],-2,.2)
    elif w=='data':
        top('LLLLLLLLL',X-.4,z,Y4)
        for n,(hh,c) in enumerate(((1.6,'w'),(3,'y'),(2.2,'b'),(4.6,'B'))): e=emp(up,(X-.4-3.2+n*2.15,0,z+1));mesh([(a,b,(q+.5)*hh/max(1,round(hh)),.95,1,hh/max(1,round(hh))) for a in(-.48,.48) for b in(-1,0,1) for q in range(max(1,round(hh)))],e,PAL[c]);k['bars'].append(e)
    elif w=='triage':
        top('LLLLLLLLLLL',-.4,z,Y4);top('LLLLLLLLLLL',-.4,z+1,(-1.5,1.5));top('L.........L',-.4,z+1,Y2)
        top('kwwwwwwwwwk wkwwwwwwwkw wwkwwwwwkww wwwkkwkkwww wwwwwrwwwww wwwwwwwwwww wwwwwwwwwww',-.4,z+1,Y1,.7)
    elif w=='lead': top('y....y....y yy..yyy..yy yyyyyyyyyyy yyyyyyyyyyy yyyyyyyyyyy',-.2,z,(-1.8,-.6,.6,1.8),.9);slab([(-.2-2.7,z+1.4,1.1,1.1),(-.2+2.7,z+1.4,1.1,1.1)],PAL['c'],-2.3,.2);slab([(-.2,z+1.4,1.1,1.1)],PAL['w'],-2.3,.2)
    elif w=='guest': top('.mmmmm. mmmmmmm',X-.6,z,Y4);top('hh..hh hh..hh hh..hh hh..hh',X-.6,z+2,Y1,.95)
    elif w=='plain': top('.LLLLL. LLLLLLL',X-.6,z,Y4)
    W=k['W'];fx=2.1 if small else 2.5;k['feet']=[];k['hand']=[]
    for s in(-1,1):
        o=emp(k['turn'],(s*3.2,0,0));mesh([(a,b,.8,1,1,1.6) for a in(-1,0,1) for b in(-2.6,-1.6,-.6,.4,1.4)],o,dark);k['feet'].append(o)
        o=emp(k['up']);mesh([(a,b,c,1,1,1) for a in(-.5,.5) for b in(-.5,.5) for c in(-.5,.5)],o,mit);k['hand'].append(o)
    TG='#E8553F';k['drop']=mesh([(0,0,0,1.1,1,1.1),(0,0,.9,.6,.6,.7)],up,PAL['c']);k['drop'].location=(W/2+1.0,-2.2,k['H']+.2)
    r=k['hand'][1]
    G=dict(
     dev=('kkkkh kkkkh ..n.. ..n.. ..n.. ..n.. ..n..',(2,5.6),.88,dict(k=2.2,h=2.2,n=1.1),0),
     designer=('.c. ccc ccc .s. .n. .n. .n. .n. .n. .n.',(1,8.4),.72,dict(c=2,s=1.6,n=1),0),
     reviewer=('.kkk. kwggk kgggk kgggk .kkk. ..n.. ..n.. ..n..',(2,7),.92,dict(k=1.1,g=.5,w=.7,n=1.1),0),
     tester=('kkkkk kccck kwwck kccck kwcck kyyyk kkkkk',(1.6,5.6),.85,dict(k=1.1,c=1.2,w=1.3,y=1.4),.2),
     pm=('kkkkkkkk kcwyywvk kcwyywvk kwwyywwk kcwwwwvk kkkkkkkk',(2.3,5.2),.74,dict(w=.9,c=1.4,y=1.4,v=1.4),.3),
     ba=('..hhh.. uuhhhuu uwwwwwu ukwkkku uwwwwwu ukwkkku uwwwwwu uuuuuuu',(1.2,6.9),.74,dict(h=1.8,k=1.2),.2),
     qa=('kkkkkkk kgmgmgk .kmgmk. ..kgk.. ...k...',(2.8,8.5),.66,dict(k=1.2,g=1,m=1),0),
     writer=('wwwww.. wkkkww. wwwwwww wkkkkkw wwwwwww wkkkkkw wwwwwww wkkkwww wwwwwww',(1.6,7.8),.7,dict(k=1.25),.3),
     devops=('hh.hh hh.hh hhhhh .hhh. ..h.. ..h.. ..h.. ..h.. .hhh.',(2,7.6),.8,dict(h=1.3),0),
     security=('hhhhhhh hsssssh hsyyysh hsyyysh hhsysshh'.replace('hhsysshh','hssyssh')+' .hsssh. ..hsh.. ...h...',(1.9,6.6),.76,dict(y=1.4),-1.5),
     data=('.vvyy. vvvyyy vvvyyy cccyyy ccccvv .cccv.'.replace('ccccvv','ccccyy').replace('.cccv.','.cccy.'),(2,6.4),.86,dict(v=1.1,c=1.1,y=1.1),.2),
     triage=('kwwwwwk wkwwwkw wwkwkww wwwrwww wwwwwww',(2.3,4.1),.78,dict(k=1.2,r=1.3),-1.4),
     lead=('nTTTTT nTyyT. nTyyT. nTTTT. nTTTTT n..... n..... n..... n.....',(1,8),.75,dict(y=1.5),0),
     guest=('.uuuu. u....u uttttu tttttt ttyytt tttttt tttttt',(1.3,6.2),.8,dict(t=1.8,y=2.1),0),
     plain=('.',(0,0),.8,{},0))  # a role the user made: no tool
    pat,grip,un,dep,y=G[w]
    if w=='qa': pat=' '.join('n'+q for q in pat.split())+' n....... n....... n....... n....... n.......'
    if w=='pm': pass
    lay={}
    for rr,row in enumerate(pat.split()):
        for c,ch in enumerate(row):
            if ch!='.': lay.setdefault(ch,[]).append(((c-grip[0])*un,y,(grip[1]-rr)*un,un,dep.get(ch,1)*un,un))
    for ch,v in lay.items(): mesh(v,r,P[ch])
    return k
def show(o,v): o.hide_render=not v
def pose(k,st,t):
    u,hd,r,T=k['up'],k['head'],k['root'],k['turn'];w,W,H=k['role'],k['W'],k['H'];l,h=k['hand'];S=lambda n=1,p=0:math.sin(TAU*(t*n+p))
    u.location=(0,0,FH);u.scale=(1,1,1);u.rotation_euler=(0,0,0);r.location=(0,0,0);T.rotation_euler=(0,0,math.radians(5));hd.rotation_euler=(0,0,math.radians(12));hd.location=(0,0,0)
    for f in k['feet']: f.location.y=0;f.rotation_euler=(0,0,0);f.scale=(1,1,1)
    Z=BH+.85;HX=6.5;l.location=(-HX,-1.6,Z);h.location=(HX,-1.6,Z);l.rotation_euler=(0,0,0);h.rotation_euler=(0,.1,0);eyes='open';look=(0,0)
    for b in k['bars']: b.scale=(1,1,1)
    if 'prop' in k: k['prop'].rotation_euler=(0,0,0)
    if st=='work':
        if .5<=t<.6: eyes='shut'
        b=abs(S(1));u.scale=(1+.01*b,1+.01*b,1-.02*b);look=(.2,-.15);R=h.rotation_euler;X=h.location;hd.rotation_euler.y=.035*S(1);up2=(1+S(2))/2
        tap=lambda n:(4.9 if w!='tester' else 4.6,-4.3,Z+.25+.55*abs(S(n)))
        l.location.z=Z+.35*(1+S(2,.25))/2
        if w=='dev': X.x+=.25;X.z=Z+.2*up2;R.y=.3-.14*S(2)
        elif w=='designer': X.x+=.2+.4*S(2);X.z=Z+.9*(1+S(4))/2;R.y=.24+.16*S(2)
        elif w=='reviewer': X.x+=.3+.3*S(1);X.z=Z+.9*up2;R.y=.2+.08*S(1)
        elif w=='tester': l.location=tap(1.5)
        elif w=='pm': X.x+=.2;R.y=.1;l.location=(4.3+.7*S(1),-4.3,Z+.25+.4*abs(S(2)))
        elif w in('ba','writer'): X.x+=.2;R.y=.1;l.location=(4.6+.7*S(2),-4.3,Z+.3+.3*abs(S(2,.25)))
        elif w=='qa': X.x+=.2;X.z=Z+.9*(1+S(1))/2;R.y=.24+.14*S(2)
        elif w=='devops': X.x+=.1;X.z=Z+.2*up2;R.y=.16+.26*S(2)
        elif w=='security': X.x+=.2;X.y=-2.2-.7*S(2);X.z=Z+.7+.5*up2;R.y=.05
        elif w=='data':
            X.z=Z+.1;R.y=.1+.18*S(1)
            for n,q in enumerate(k['bars']): q.scale=(1,1,1+.16*S(1,n*.25))
        elif w=='triage': X.x+=.2;X.z=Z+.3+2.0*(1+S(1))/2;R.y=.1+.12*S(2)
        elif w=='lead': X.z=Z+.6*up2;R.y=.12+.18*S(1)
        elif w=='guest': X.x+=.1;X.z=Z+.7*up2;R.y=.05+.1*S(1)
        if 'prop' in k: k['prop'].rotation_euler.z=math.pi*2*t
    if st in('ask','done'):
        q=abs(S(1));r.location.z=1.35*q;s=.07*(1-q)**4;u.scale=(1+s,1+s,1-s*1.4);T.rotation_euler=(0,0,.05*S(1));hd.rotation_euler=(0,0,.07*S(1))
        for f in k['feet']: f.rotation_euler.x=.22*q
        if 'prop' in k: k['prop'].rotation_euler.z=math.pi*4*t
        far=2.9 if w=='ba' else 1.6 if w in('reviewer','devops','triage') else .4
        if st=='ask': l.location=(-(W/2+1.5+far+.45*S(2)),-2.6,H-.4);l.rotation_euler.y=-.15+.4*S(2);h.rotation_euler.y=.13
        else: eyes='happy';l.location=(-(W/2+1.5+far+.25*S(2)),-2.6,H-.9+.4*q);h.location=(6.9,-2.6,H-(4.4 if w in('dev','reviewer','ba','data','triage','security','guest') else 3.0)+.4*q);l.rotation_euler.y=-.2;h.rotation_euler.y=.12+.08*S(2)
        if w=='dev': h.rotation_euler.y=.18+(.06*S(2) if st=='done' else 0)
    if st in('rest','stuck'):
        # sits behind its own flattened feet, low enough that they never reach the letters
        b=S(1);u.location.z=.5;u.scale=(1+.01*b,1+.01*b,1-.02*b)
        for s,f in zip((-1,1),k['feet']): f.location.y=-2.0;f.rotation_euler.z=s*.12;f.scale=(1,1,.55)
        h.rotation_euler.y=.18 if w=='dev' else .1
        if st=='rest': eyes='shut';hd.rotation_euler.x=.05
        else:
            a=.13+.02*S(1);hd.rotation_euler.y=a;hd.location=(-math.sin(a)*BH*.8,0,.1);look=(-.4,.42);l.location=(-(W/2-1.0)+.6*S(2),-3.9,H+1.0+.3*S(2,.25));l.rotation_euler.y=.3+.15*S(2);h.location.x+=.4
    if w=='security' and st!='work': h.location.z+=.5
    for p,op,cl,hp in k['eyes']:
        if p.get('bx') is None: p['bx']=p.location.x
        p.location=(p['bx']+look[0],0,look[1])
        for o in op: show(o,eyes=='open')
        for o in cl: show(o,eyes=='shut')
        for o in hp: show(o,eyes=='happy')
    d=k['drop'];show(d,st=='stuck');d.location.z=H+.6-.9*(t%1)
    show(k['open'],st in('ask','done'));show(k['tongue'],st in('ask','done'));show(k['smile'],st=='work');show(k['tiny'],st=='rest');show(k['wavy'],st=='stuck')
NF=dict(work=16,ask=16,done=16,rest=8,stuck=8)
def shoot(path):
    bpy.context.scene.render.filepath=path;bpy.ops.render.render(write_still=True)
def shoot_mask(path):
    """The same picture with every surface showing only its share of the team colour."""
    s=bpy.context.scene;obs=[o for o in s.collection.objects if o.type=='MESH'];own=[o.data.materials[0] for o in obs]
    for o,m in zip(obs,own): o.data.materials[0]=flat(m['share'])
    samples=s.cycles.samples;s.cycles.samples=16;s.cycles.use_denoising=False
    shoot(path)
    s.cycles.samples=samples;s.cycles.use_denoising=True
    for o,m in zip(obs,own): o.data.materials[0]=m
for w in WHO:
    setup(w);k=build(w)
    for st in ST:
        for f in FR:
            p=f'{OUT}/{w}_{st}_{f:02d}'
            if f>=NF[st] or ('--skip' in A and os.path.exists(p+'_mask.png')): continue
            pose(k,st,f/NF[st]);shoot(p+'_art.png');shoot_mask(p+'_mask.png')
