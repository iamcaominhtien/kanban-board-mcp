"""WCAG contrast of letters against the lit board face, first work frame."""
import sys,numpy as np
from PIL import Image
from rec import rec,d
from pack import J
D=sys.argv[1];out=[]
for w,s,t in J:
    if s!='work': continue
    m=rec(f'{D}/{w}_work_00.png' if D=='g' else f'{D}/{w}_work_02.png',w,t);S=m.width;a=np.asarray(m).astype(float)/255
    z=a[int(.70*S):int(.775*S),int(.34*S):int(.64*S)];L=(d(z[...,:3])@[.2126,.7152,.0722]).ravel();hi=np.median(L[L>.6]);lo=np.median(L[L<.35]);out.append(((hi+.05)/(lo+.05),w,t))
out.sort();print('min',out[:4],'max',out[-1])
for t in('fe','be','do','ex'): print(t,'%.1f'%min(o[0] for o in out if o[2]==t))
