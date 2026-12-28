import glob,sys
from PIL import Image
D=sys.argv[1];n=0
import collections
W=collections.defaultdict(lambda:[1,1,0,0])
for p in glob.glob(D+'/*.png'):
    m=Image.open(p);b=m.getchannel('A').point(lambda v:255*(v>4)).getbbox();k='_'.join(p.split('/')[-1].split('_')[:2]);S=m.width
    w=W[k];W[k]=[min(w[0],b[0]/S),min(w[1],b[1]/S),max(w[2],b[2]/S),max(w[3],b[3]/S)]
for k,w in sorted(W.items()):
    if w[0]<.015 or w[1]<.015 or w[2]>.985 or w[3]>.985: print('EDGE',k,[round(x,3) for x in w])
    if 'work' in k: print(k,'foot',round(w[3],3),end='; ')
