import os,sys,glob
from multiprocessing import Pool
from rec import rec
DUR=dict(work=90,ask=65,done=70,rest=230,stuck=170);NF=dict(work=16,ask=16,done=16,rest=8,stuck=8)
FE='pm ba designer dev qa reviewer tester writer devops security data triage lead'.split()
J=[(w,s,t) for t,W in dict(fe=FE,be='dev reviewer qa security devops ba pm lead'.split(),do='writer reviewer lead dev'.split(),ex=['guest']).items() for w in W for s in DUR]
J=[j for j in J if j[0]=='designer']
def one(j):
    w,s,t=j;I=[rec(f'g/{w}_{s}_{k:02d}.png',w,t) for k in range(NF[s])]
    # clean hidden colour under full transparency
    I[0].save(f'w/{w}_{s}_{t}.webp',save_all=True,append_images=I[1:],duration=DUR[s],loop=0,quality=84,method=4,minimize_size=False)
if __name__=='__main__':
    with Pool(4) as p:p.map(one,J,1)
    G=glob.glob('w/*.webp');print(len(J),len(G),sum(map(os.path.getsize,G))/1e6,'MB')
