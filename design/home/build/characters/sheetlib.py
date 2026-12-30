import sys,glob
from PIL import Image,ImageDraw,ImageFont
from rec import rec
f=glob.glob('/usr/share/fonts/**/DejaVuSans-Bold.ttf',recursive=True)+glob.glob('/usr/share/fonts/**/LiberationSans-Bold.ttf',recursive=True);F=lambda z:ImageFont.truetype(f[0],z)
R=[('pm','PM'),('ba','BA'),('designer','Designer'),('dev','Dev'),('qa','QA'),('reviewer','Reviewer'),('tester','User tester'),('writer','Technical writer'),('devops','DevOps'),('security','Security'),('data','Data analyst'),('triage','Triage'),('lead','Team lead'),('guest','Your Claude Code')]
