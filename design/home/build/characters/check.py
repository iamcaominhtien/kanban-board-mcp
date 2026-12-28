import os
from PIL import Image
from pack import J,NF
bad=0;foot=[]
for w,s,t in J:
    im=Image.open(f'w/{w}_{s}_{t}.webp');ok=im.n_frames==NF[s] and im.size==(320,320) and im.info.get('loop')==0
    for k in range(im.n_frames):
        im.seek(k);f=im.convert('RGBA');a=f.getchannel('A');b=a.getbbox()
        if im.mode!='RGBA' or a.getextrema()!=(0,255) or b[0]<1 or b[1]<1 or b[2]>319 or b[3]>319: ok=False
        if s=='work' and k==0: foot.append(a.point(lambda v:255*(v>128)).getbbox()[3]/320)
    if not ok: bad+=1;print('BAD',w,s,t,im.n_frames,im.size,im.mode,b)
print('files',len(J),'bad',bad,'foot',min(foot),max(foot))
import glob
a={os.path.basename(x) for x in glob.glob('w/*')};b={os.path.basename(x) for x in glob.glob('../vox3/w/*')};print('same names as vox3:',a==b,len(a),sum(map(os.path.getsize,glob.glob('w/*')))/1e6,'MB')
