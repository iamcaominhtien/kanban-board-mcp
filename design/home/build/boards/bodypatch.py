def sub(f,prs):
    t=open(f).read()
    for a,b in prs:
        n=t.count(a); assert n==1,(f,n,a[:80]); t=t.replace(a,b)
    open(f,'w').write(t)
sub('r8.py',[
("'Security, ','4 of 6'","'Step ','4 of 6'"),("'Dev, ','2 of 6'","'Step ','2 of 6'"),("'QA, ','4 of 6'","'Step ','4 of 6'"),("'Reviewer, ','round 1'","'Review ','round 1'"),
('margin-top: -8px">{n}</div></div>','margin-top: -8px">{n}</div></div>'),
("S_('Same role, another team','',sc)","S_('The name is part of the body','Each one carries its short name on its chest. The same role in three teams:',sc)"),
('say("The tool and the colour say the role","The same in every team, so a Reviewer is always a Reviewer.")','say("The name is the role","Two to four letters, the same in every team. Point at a character to read the full role and team.")'),
('say("The lowest card says the team","It takes the colour of the team. The team’s name is always written beside it, so colour never carries it alone.")','say("The colour of the board is the team","The team’s name is always written near it, so colour never carries it alone.")'),
('You pick its colour and its tool in the team’s settings.','You pick its colour, its tool and its letters in the team’s settings.'),
])
