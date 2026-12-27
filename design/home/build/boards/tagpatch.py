def sub(f,prs):
    t=open(f).read()
    for a,b in prs:
        n=t.count(a); assert n==1,(f,n,a[:80]); t=t.replace(a,b)
    open(f,'w').write(t)
sub('r8.py',[
("def fig(w,s='work',t='fe',z=200,st='',sh=1,alt=''):","""TC={'fe':'#1B7A45','be':'#4F46C8','do':'#B8327A','ex':'#4A5878'}
TN={'fe':'Frontend team','be':'Backend team','do':'Docs team','ex':'From outside'}
RN=dict(pm='PM',ba='BA',designer='Designer',dev='Dev',qa='QA',reviewer='Reviewer',tester='User tester',writer='Writer',devops='DevOps',security='Security',data='Data analyst',triage='Triage',lead='Team lead',guest='Claude Code')
def tag(w,t,big=0,k=12.5,st=''):
    \"\"\"The name tag: the word is the role, the colour is the team; the big one also writes the team.\"\"\"
    return f'<span style="display: inline-block; box-sizing: border-box; background: {TC[t]}; color: #fff; border-radius: {k*.55:.0f}px; padding: {k*.2:.1f}px {k*.62:.1f}px {k*.26:.1f}px; font-size: {k}px; line-height: 1.2; font-weight: 700; text-align: center; white-space: nowrap; box-shadow: 0 0 0 {max(1.5,k*.13):.1f}px rgba(255,255,255,.9), 0 4px 10px rgba(6,12,32,.3); {st}">{RN[w]}'+(f'<span style="display: block; font-size: {k*.74:.1f}px; font-weight: 600">{TN[t]}</span>' if big else '')+'</span>'
def fig(w,s='work',t='fe',z=200,st='',sh=1,alt='',nm=None,k=None):"""),
("""style="position: relative; display: block"></span>'
def head""","""style="position: relative; display: block">{"" if nm is None else tag(w,t,nm,k or max(12.5,round(z*.05,1)),"position: absolute; left: 44%; top: 89%; transform: translateX(-50%); z-index: 2")}</span>'
def head"""),
('{fig(w,s,tm,118,"position: absolute; right: -4px; top: 23px")}','{fig(w,s,tm,110,"position: absolute; right: -2px; top: 9px",nm=0)}'),
("'Security, ','4 of 6'","'Step ','4 of 6'"),("'Dev, ','2 of 6'","'Step ','2 of 6'"),("'QA, ','4 of 6'","'Step ','4 of 6'"),("'Reviewer, ','round 1'","'Review ','round 1'"),
('width: 118px; line-height: 1.2">PM, Frontend team asks','width: 118px; line-height: 1.2">Frontend team asks'),
('{fig("pm","ask","fe",166,"position: absolute; right: -2px; top: -18px")}','{fig("pm","ask","fe",148,"position: absolute; right: 4px; top: -16px",nm=0,k=13.5)}'),
("fig('lead','rest','do',200))+at(1462,572,f'<span style=\"background: {NI}; color: {CRM}; border-radius: 12px; padding: 6px 12px; font-size: 13.5px; font-weight: 600; white-space: nowrap\">Docs team</span>')","fig('lead','rest','do',156,nm=1,k=14))"),
('at(1276,444,','at(1338,440,'),
('{fig(w,"ask",t,214,"position: absolute; left: -22px; top: -60px")}','{fig(w,"ask",t,204,"position: absolute; left: -16px; top: -76px",nm=0,k=15)}'),
('{fig(w,"work",t,244)}<div style="font-size: 17px; font-weight: 700; margin-top: -8px">{n}</div></div>','{fig(w,"work",t,226,"margin: 0 auto",nm=1,k=17)}<div style="height: 34px"></div></div>'),
("S_('Same role, another team','',sc)","S_('Every character wears a name tag','The word is the role, the colour is the team. The same role in three teams:',sc)"),
('say("The tool and the colour say the role","The same in every team, so a Reviewer is always a Reviewer.")','say("The word is the role","The same in every team, like the tool and the hat.")'),
('say("The lowest card says the team","It takes the colour of the team. The team’s name is always written beside it, so colour never carries it alone.")','say("The colour is the team","The tag and the lowest card share it. A large tag writes the team’s name; on a ticket the card writes it above the title.")'),
('say("A role you add yourself","Starts from a plain body. You pick its colour and its tool in the team’s settings.")','say("Choose what it shows","Settings, Characters: role, role and team, or no tag. A round face has no room, so its tag shows when you point at it.")'),
("(fig('security','ask','be',300),","(fig('security','ask','be',300,nm=1,k=18)+'<i style=\"height: 14px\"></i>',"),
("(fig('security','work','be',160),","(fig('security','work','be',160,nm=0)+'<i style=\"height: 6px\"></i>',"),
("(fig('security','work','be',96),","(fig('security','work','be',96,nm=0)+'<i style=\"height: 10px\"></i>',"),
])
sub('r8b.py',[
('{fig(Q[i][0],"ask",Q[i][1],460)}','{fig(Q[i][0],"ask",Q[i][1],460,nm=1,k=24)}'),
('{fig(Q[i][0],"done",Q[i][1],460)}','{fig(Q[i][0],"done",Q[i][1],460,nm=1,k=24)}'),
('top: 664px; width: 126px"><span style="display: block; margin: 0 0 -10px -25px">{fig(Q[i][0],"rest" if i=="cc" else "ask",Q[i][1],176)}','top: 640px; width: 126px"><span style="display: block; margin: 0 0 14px -15px">{fig(Q[i][0],"rest" if i=="cc" else "ask",Q[i][1],176,nm=0,k=14)}'),
('fig("pm","rest","fe",170,"position: absolute; right: -4px; top: 34px")','fig("pm","rest","fe",160,"position: absolute; right: 2px; top: 30px",nm=0,k=14)'),
('right: -8px; bottom: -26px">{fig("security","ask","be",320)}','right: -8px; bottom: 22px">{fig("security","ask","be",300,nm=1,k=18)}'),
('height: 104px; border-radius: 26px 0 0 26px','height: 118px; border-radius: 26px 0 0 26px'),
('{fig("security","rest","be",118,"position: absolute; left: -9px; top: -14px",0)}','{fig("security","rest","be",112,"position: absolute; left: -3px; top: -10px",0,nm=0)}'),
('{fig(Q[i][0],s,Q[i][1],138,"position: absolute; left: 1px; top: -34px")}','{fig(Q[i][0],s,Q[i][1],134,"position: absolute; left: 11px; top: -40px",nm=0)}'),
('right: 2px; top: 0">{fig(r,s,t,190)}','right: 2px; top: 0">{fig(r,s,t,184,nm=0,k=14)}'),
('{fig(w,"work",t,156)}<div>','{fig(w,"work",t,150,nm=0,k=14)}<div>'),
('{fig("tester","ask","fe",230)}','{fig("tester","ask","fe",220,nm=0,k=16)}'),
('{fig("pm","ask","fe",150)}','{fig("pm","ask","fe",146,nm=0,k=13.5)}'),
('{fig(w,stt,t,180)}','{fig(w,stt,t,172,nm=0,k=14)}'),
('{fig("lead","work","fe",240)}','{fig("lead","work","fe",226,nm=1,k=17)}'),
('{fig("pm","work","fe",196)}','{fig("pm","work","fe",186,nm=0,k=15)}'),
])
