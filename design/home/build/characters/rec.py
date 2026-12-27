import numpy as np
from PIL import Image
T=dict(fe='#2FA866',be='#6A63E8',do='#E0569A',ex='#8796BD');P=dict(fe='#1B7A45',be='#4F46C8',do='#B8327A',ex='#4A5878')
MAGP=('dev','lead','devops')
d=lambda x:np.where(x<=.04045,x/12.92,((x+.055)/1.055)**2.4)
e=lambda x:np.where(x<=.0031308,x*12.92,1.055*np.clip(x,0,1)**(1/2.4)-.055)
hx=lambda h:d(np.array([int(h[i:i+2],16) for i in(1,3,5)],float)/255)
def rec(p,role,t):
    """Swap the board key and the team key for the board shade and the team colour, in linear light."""
    a=np.asarray(Image.open(p).convert('RGBA')).astype(float)/255;c=d(a[...,:3]);r,g,b=c[...,0],c[...,1],c[...,2];o=c
    if role in MAGP:
        # warm and cool lights make the red and blue of the key differ a little: take both out, not only their minimum
        n=np.minimum(r,b)-g;x=np.clip(n,0,None);w=np.clip((x/np.maximum(np.maximum(r,b)-g,1e-6)-.45)/.2,0,1);R=x+(np.clip(r-g,0,None)-x)*w;B=x+(np.clip(b-g,0,None)-x)*w
        o=o-np.dstack([R,0*R,B])+hx(P[t])*((R+B)/2)[...,None]/.45
    if role!='dev': x=np.clip(g-np.maximum(r,b),0,None)[...,None];o=o-x*[0,1,0]+hx((T if role in MAGP else P)[t])*x/.45
    return Image.fromarray((np.dstack([np.clip(e(o),0,1),a[...,3]])*255).round().astype('uint8'),'RGBA')
