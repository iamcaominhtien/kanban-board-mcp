// The seven general boards of Board AI. `node design/board-ai/boards.mjs` writes them to design/source/.
// Colours, corners and type are those of `.home` in design/detail/tokens.css; the day is design/home/home-snapshot.json.
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const BLOB = {
  work: 'c0ca357ecb1e65cb268408748ee9fd04', ask: 'dc0ec4ae544337cb147c8315d78f306e', done: '2425fbc2f71b457967ff28cd3793c871',
  rest: '1b9d59e300d84d15a23e196befca3194', stuck: '9ececfa8ac0a388a3a1dabb6474a74ea',
  backend: '706dea00f57686b10310bfcf60043c06', frontend: 'fd536e5422d74f0390a171ceb6ab3030', docs: '6cea3c362376f9fca5efe2cbfc234d57',
  guest: '7d776b4a2d81ab787146a2abb5679ce4', aside: '0a405be0e4f16b0e04b2cca23ba978d3',
};
const TEAMS = new Set(['backend', 'frontend', 'docs', 'guest', 'aside']);

/** A character, standing, with its soft shadow. */
const figure = (who, size, extra = '') =>
  `<span class="fig" style="width:${size}px;height:${size}px;${extra}"><img src="/_blob/${BLOB[who]}" width="${size}" height="${size}" alt=""></span>`;

/** The face of a character in a circle: the small form of CastMeet. */
function face(who, size = 40) {
  const wide = Math.round(size * (TEAMS.has(who) ? 2.1 : 2.3));
  const [x, y] = TEAMS.has(who) ? [0.475, 0.4] : [0.49, 0.42];
  const place = `width:${wide}px;height:${wide}px;left:${Math.round(size / 2 - wide * x)}px;top:${Math.round(size / 2 - wide * y)}px`;
  return `<span class="face f-${who}" style="width:${size}px;height:${size}px"><img src="/_blob/${BLOB[who]}" alt="" style="${place}"></span>`;
}

const PATHS = {
  check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>', arrow: '<path d="M5 12h14M13 6l6 6-6 6"/>', down: '<path d="M6 9l6 6 6-6"/>',
  undo: '<path d="M9 7L4 12l5 5"/><path d="M4 12h10a6 6 0 0 1 0 12h-2" transform="translate(0 -4)"/>', x: '<path d="M6 6l12 12M18 6L6 18"/>',
  lock: '<rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>', clock: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>',
  send: '<path d="M4 12l16-7-6 16-3-7z"/>', plus: '<path d="M12 5v14M5 12h14"/>', open: '<path d="M9 6l6 6-6 6"/>', flag: '<path d="M6 21V4M6 5h12l-3 4 3 4H6"/>',
};
const icon = (name, size = 16) =>
  `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${PATHS[name]}</svg>`;

const button = (words, kind = 'plain', extra = '') => `<button type="button" class="b ${kind}"${extra}>${words}</button>`;
const link = (words) => `<a class="ln" href="#">${words}</a>`;
const key = (id) => `<span class="key">${id}</span>`;
const change = (field, from, to) =>
  `<span class="chg"><span class="cf">${field}</span><span class="old">${from}</span>${icon('arrow', 14)}<span class="new">${to}</span></span>`;
const toggle = (on, label) => `<button type="button" class="tg${on ? ' on' : ''}" role="switch" aria-checked="${on}" aria-label="${label}"><span></span></button>`;
const select = (value, label) => `<button type="button" class="sel" aria-label="${label}: ${value}">${value}${icon('down', 14)}</button>`;
const PLAN = '<span class="plan">Uses your Claude plan</span>';

const CSS = `body{margin:0}a{color:#0E1A3A}a:hover{color:#2F55B0}
.bai{width:1280px;box-sizing:border-box;padding:24px;background:#F6FAF7;color:#0E1A3A;font:500 15px/1.45 'Plus Jakarta Sans',system-ui,sans-serif}
.bai *{box-sizing:border-box}.bai h1,.bai h2,.bai h3,.bai p,.bai ul{margin:0;padding:0}.bai ul{list-style:none}
.bai h1,.bai h2,.bai h3,.bai .hd{font-family:'Bricolage Grotesque','Plus Jakarta Sans',sans-serif;letter-spacing:-.03em;line-height:1.1;font-weight:800}
.bai h2{font-size:22px}.bai h3{font-size:18px}.bai button{font-family:inherit;cursor:pointer}
.bai button:focus-visible,.bai a:focus-visible,.bai input:focus-visible,.bai textarea:focus-visible{outline:2px solid #2F55B0;outline-offset:2px}.bai .head :focus-visible,.bai .dark :focus-visible{outline-color:#F8D04A}
.card{border-radius:34px;overflow:hidden;background:#FFFBEE;position:relative}
.head{background:#13224A;color:#FFF6DC;padding:28px 40px 0;position:relative;overflow:hidden}
.nav{display:flex;align-items:center;gap:20px;position:relative;z-index:2}
.nav a{color:#C4D2F0;font-size:15px;font-weight:600;text-decoration:none;padding:4px 0;border-bottom:2px solid transparent}.nav a.on{color:#FFF6DC;border-color:#FFF6DC;font-weight:700}
.nav .sp{flex:1}
.b{min-height:36px;padding:7px 16px;border-radius:10px;border:1px solid transparent;font-size:14px;font-weight:700;display:inline-flex;align-items:center;justify-content:center;gap:8px;white-space:nowrap}
.b.main{background:#0E1A3A;color:#FFF6DC}.b.plain{background:#FFFBEE;color:#0E1A3A}.b.line{background:transparent;color:#0E1A3A;border-color:#7A7258}.b.night{background:#22366E;color:#FFF6DC;border-color:#5F7FC4}
.b.off{background:#E9E1C2;color:#545A6B}.b.ghost{background:transparent;color:#14361C;padding:7px 10px}.b.ico{padding:7px 9px}
.ln{font-size:14px;font-weight:700;text-underline-offset:3px;color:inherit}
.key{font:400 13px 'JetBrains Mono',monospace;color:#45506B;white-space:nowrap}
.sub{color:#45506B;font-size:14px}.cols{display:grid;grid-template-columns:718px 514px}
.left{padding:32px 32px 36px 40px;display:flex;flex-direction:column;gap:28px}.right{background:#F3E9C8;padding:32px;display:flex;flex-direction:column;gap:28px}
.blk{border-radius:22px;padding:24px}.org{background:#F4A02C}.grn{background:#A5CBA0}.blu{background:#D6E3F7}.wht{background:#FFFFFF}
.top{display:flex;align-items:center;gap:12px}.top h2,.top h3{flex:1}.num{font-family:'Bricolage Grotesque';font-weight:800;font-size:22px}
.row{padding:14px 0;border-top:1px solid rgba(14,26,58,.22);display:flex;gap:12px;align-items:center}.row .grow{flex:1;min-width:0}
.tt{font-weight:700;font-size:15px}.chg{display:inline-flex;align-items:center;gap:8px;font-size:14px;font-weight:600}.cf{font-weight:600}
.old{padding:2px 9px;border-radius:7px;background:rgba(255,251,238,.55)}.new{padding:2px 9px;border-radius:7px;background:#FFFBEE;font-weight:800}
.fig{position:relative;display:inline-block;flex-shrink:0}.fig img{position:relative;display:block}.fig::before{content:'';position:absolute;left:20%;right:20%;bottom:11%;height:7%;border-radius:50%;background:rgba(5,12,34,.32);filter:blur(5px)}
.face{position:relative;display:inline-block;border-radius:50%;overflow:hidden;flex-shrink:0;background:#D6E3F7}.face img{position:absolute;display:block;max-width:none}.f-frontend,.f-aside{background:#CFE4CB}.f-backend{background:#D9D5F8}.f-docs{background:#F9D3E2}.f-guest{background:#FFFFFF;border:1px solid #7A7258}
.tick{width:22px;height:22px;border-radius:50%;background:#1F7A46;color:#fff;display:inline-flex;align-items:center;justify-content:center;flex-shrink:0}
.plan{display:inline-block;font-size:12px;font-weight:700;border-radius:999px;padding:2px 9px;background:#F8D978;color:#0E1A3A;white-space:nowrap}
.sel{min-height:36px;padding:7px 12px 7px 14px;border-radius:10px;border:0;background:#EFE3BC;color:#0E1A3A;font-size:14px;font-weight:700;display:inline-flex;gap:8px;align-items:center;white-space:nowrap}
.tg{width:46px;height:28px;border-radius:14px;border:0;background:#8E8769;padding:3px;display:inline-flex;flex-shrink:0}.tg span{width:22px;height:22px;border-radius:50%;background:#fff}.tg.on{background:#2F55B0;justify-content:flex-end}
.field{display:flex;gap:12px;align-items:center;background:#fff;border:1px solid #7A7258;border-radius:16px;padding:8px 8px 8px 12px}.field input{flex:1;border:0;background:transparent;font:500 16px 'Plus Jakarta Sans',sans-serif;color:#0E1A3A;min-width:0;outline-offset:6px}.field input::placeholder{color:#5B647C;opacity:1}
.mini .old{background:#EDE6CC}.mini .new{background:#CFE4CB}.filters .sel{background:#FFFBEE;border:1px solid #7A7258}.strip{padding:28px 16px 8px;display:grid;gap:16px}.strip>h2{font-size:20px}.cards{display:grid;gap:16px}.mini{background:#FFFBEE;border-radius:22px;padding:20px;display:flex;flex-direction:column;gap:10px;border:1px solid #EADFBC}
.kbd{display:inline-block;min-width:22px;padding:1px 6px;border-radius:6px;background:rgba(255,251,238,.6);font:400 12px 'JetBrains Mono',monospace;text-align:center}
`;

/** The night sky behind the head: the brush strokes of Home around one star, where Board AI stands. */
const sky = (x, y, outer = true, glow = 60, low = 42) => {
  const rings = [[58, 7, '14 10', '#F8D978'], [82, 7, '20 13', '#E9B94A'], [108, 7, '26 15', '#5F7FC4'], [138, 7, '30 18', '#3D5BA3'], [172, 7, '34 21', '#2F4A8C'], [210, 7, '40 24', '#263D78']];
  const circles = rings.slice(0, outer ? 6 : 5).map(([r, w, dash, color]) => `<circle cx="${x}" cy="${y}" r="${r}" stroke="${color}" stroke-width="${w}" stroke-dasharray="${dash}" stroke-linecap="round"/>`).join('');
  return `<svg aria-hidden="true" width="1232" height="420" viewBox="0 0 1232 420" fill="none" style="position:absolute;left:0;top:0">${circles}<circle cx="${x}" cy="${y}" r="42" fill="#F8D978"/><circle cx="${x}" cy="${y + low}" r="${glow}" fill="#4F6FB8"/></svg>`;
};

const nav = (on, right = '') => `<nav class="nav" aria-label="Board AI">${['Today', 'Log', 'Standing requests', 'Settings']
  .map((name) => `<a href="#"${name === on ? ' class="on" aria-current="page"' : ''}>${name}</a>`).join('')}<span class="sp"></span>${right}</nav>`;

/** The head of the pages behind the first one: a title, one sentence and the character. */
const head = (on, title, sentence, who, right = '') => `<header class="head" style="height:212px">${sky(1090, 128)}${nav(on, right)}
<div style="position:relative;z-index:1;padding-top:34px;max-width:800px"><h1 style="font-size:42px">${title}</h1><p style="font-size:17px;color:#C4D2F0;margin-top:12px">${sentence}</p></div>
<span style="position:absolute;right:52px;bottom:-14px;z-index:1">${figure(who, 176)}</span></header>`;

// ---------------------------------------------------------------- a. The desk
const ask = (title, about, why, detail, extra, yes = 'Yes') => `<li class="row" style="align-items:flex-start;padding:18px 0"><div class="grow"><h3>${title}</h3><p style="margin-top:4px;font-size:14px;font-weight:600">${about}</p><p style="margin-top:4px">${why} ${link('Why?')}</p>
<div style="margin-top:10px;display:flex;align-items:center;gap:16px;flex-wrap:wrap">${detail}${extra}</div></div>
<div style="display:flex;gap:8px;padding-top:2px">${button(yes, 'main')}${button('No')}</div></li>`;
const done = (what, id, why) => `<li class="row"><span class="tick">${icon('check', 14)}</span><div class="grow"><p class="tt">${what}</p><p style="font-size:14px">${key(id).replace('key"', 'key" style="color:#14361C;margin-right:6px"')} ${why}</p></div>${button(`${icon('undo', 15)}Undo`, 'plain')}</li>`;
const finding = (id, title, why) => `<li class="row" style="border-color:#EADFBC"><div class="grow"><p>${key(id)} <span class="tt" style="margin-left:8px">${title}</span></p><p class="sub">${why}</p></div>
${button(`${icon('clock', 15)}Snooze`, 'line')}${button('Dismiss', 'line')}</li>`;
const onlyAsk = `<span style="display:inline-flex;gap:6px;align-items:center;font-size:14px;font-weight:600">${icon('lock', 14)}Always asks you</span>`;

const desk = `<div class="bai"><main class="card"><header class="head" style="height:330px">${sky(1036, 178, false, 92, 70)}${nav('Today', button('Check the board now', 'night', ' title="A full round: it may tidy, and uses your Claude plan"'))}
<div style="position:relative;z-index:1;padding-top:38px"><p style="color:#C4D2F0;font-size:15px">Kanban Redesign, Wednesday 14 October, 08:12. Next look at 09:00, next round tomorrow at 08:00.</p>
<h1 style="font-size:42px;line-height:1.24;margin-top:12px">Good morning. 2 tickets are stuck, 1 is late.<br><span style="color:#A5CBA0">I tidied 4 things this morning.</span><br><span style="color:#F4A02C">3 things need your yes.</span></h1></div>
<span style="position:absolute;right:72px;bottom:-22px;z-index:1">${figure('ask', 264)}</span></header>
<div class="cols"><section class="left">
<div class="blk org"><div class="top"><h2>Needs your yes</h2><span class="num">3</span></div><p style="margin:4px 0 14px;font-size:14px">Nothing here has happened yet.</p><ul>
${ask('Give KAN-162 a higher priority?', 'Export with files', 'It is due on Friday and two tickets wait for it.', change('Priority', 'Medium', 'High'), link('Yes, and always do this'))}
${ask('Move KAN-120 to Friday?', 'Print a board on one page', 'It was due on Monday and nobody has started it.', change('Due', '12 Oct', '16 Oct'), onlyAsk)}
${ask('Add 3 criteria to KAN-149?', 'Bulk assign tickets from the list view', 'It has none, so nobody can say when it is done.', change('Criteria', 'None', '3'), onlyAsk, 'Read them')}
</ul><p style="border-top:1px solid rgba(14,26,58,.22);padding-top:14px;font-size:13px"><span class="kbd">↑</span> <span class="kbd">↓</span> move, <span class="kbd">Y</span> yes, <span class="kbd">N</span> no</p></div>
<div><div class="top" style="margin-bottom:12px"><h2>What I found</h2><span class="num">4</span></div><ul>
${finding('KAN-128', 'Keep the width of a column', 'Ha My has it. Nothing happened for 5 days.')}
${finding('KAN-133', 'Dark colours for the timeline', 'Tran Vu has it. Nothing happened for 4 days.')}
${finding('KAN-120', 'Print a board on one page', 'Due on Monday, not started. I ask above.')}
${finding('KAN-162', 'Export with files', 'Due on Friday, not started. I ask above.')}
</ul></div></section>
<aside class="right"><div class="blk grn"><div class="top"><h2>Done for you</h2><span class="num">4</span></div><p style="margin:4px 0 14px;font-size:14px">Since you were here yesterday at 17:40.</p><ul>
${done('Added the tag “filters”', 'KAN-158', 'Three similar tickets have this tag.')}
${done('Added the tag “import”', 'KAN-145', 'Its title says import.')}
${done('Linked to KAN-158', 'KAN-163', 'Its text names KAN-158.')}
${done('Asked for criteria in a comment', 'KAN-172', 'The Docs team has it, and it has none.')}
</ul><div style="border-top:1px solid rgba(14,26,58,.22);padding-top:14px;display:flex;justify-content:space-between">${link('See all in the log')}<span style="font-size:13px"><span class="kbd">U</span> undo</span></div></div>
<div class="blk blu"><div class="top" style="margin-bottom:14px"><h2>What the teams say</h2></div><div style="display:flex;gap:14px">${face('frontend', 48)}<div><p class="tt">Frontend team, 07:02, ${key('KAN-140')}</p><p style="margin-top:4px">“Filters are kept in the address. Next: the share link. The tests run now.”</p></div></div></div></aside></div>
<div style="background:#F3E9C8;border-top:1px solid #EADFBC;padding:24px 40px 28px"><label for="ask" class="hd" style="font-size:18px;display:block;margin-bottom:10px">Ask Board AI</label><div class="field">${face('work', 40)}<input id="ask" type="text" placeholder="What should I do first today?">${button(`${icon('send', 15)}Ask`, 'main')}</div></div></main>
<section class="strip"><h2>On a day with nothing to say</h2><div class="card dark" style="background:#13224A;color:#FFF6DC;border-radius:22px;height:150px;display:flex;align-items:center;gap:22px;padding:0 32px"><span style="background:radial-gradient(circle,#4F6FB8 0 46%,transparent 47%)">${figure('rest', 150)}</span><div style="flex:1"><p class="hd" style="font-size:27px">All quiet. Next look at 10:00.</p><p style="color:#C4D2F0;margin-top:8px">Nothing is stuck or late, and nothing waits for you.</p></div>${button('Check the board now', 'night')}</div></section></div>`;

// ---------------------------------------------------------------- b. One suggestion open
const ticket = (id, title, line, style = '') => `<div style="background:#FFFBEE;border-radius:14px;padding:12px 14px;${style}">${key(id)}<p class="tt" style="margin-top:2px">${title}</p><p style="font-size:13px;color:#45506B;margin-top:4px">${line}</p></div>`;
const kind = (title, field, from, to, line, extra = '') => `<div class="mini"><h3>${title}</h3>${change(field, from, to).replace('class="chg"', 'class="chg" style="flex-wrap:wrap"')}<p class="sub">${line}</p>${extra}</div>`;
const closed = (title, why) => `<li class="row" style="border-color:rgba(14,26,58,.22)"><div class="grow"><p class="tt">${title}</p><p style="font-size:14px">${why}</p></div>${button('Open', 'plain')}</li>`;

const suggestion = `<div class="bai"><main class="card">${head('Today', '3 things need your yes', 'Open one to see why, and what exactly changes.', 'ask')}
<div class="cols"><section class="left"><div class="blk org" style="padding:28px">
<div class="top" style="align-items:flex-start"><h2 style="font-size:27px">Give KAN-162 a higher priority?</h2>${button('Close', 'plain')}</div>
<h3 style="margin:22px 0 10px">Why</h3><p>It is due on Friday and two tickets wait for it.</p>
<div style="display:grid;grid-template-columns:1fr 34px 1fr;align-items:center;margin-top:12px">${ticket('KAN-162', 'Export with files', 'Due Friday 16 Oct, not started')}
<svg width="34" height="150" viewBox="0 0 34 150" fill="none" stroke="#0E1A3A" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M8 69l-6 6 6 6M2 75h12M32 36H22a8 8 0 0 0-8 8v62a8 8 0 0 0 8 8h10"/></svg>
<div style="display:grid;gap:10px">${ticket('KAN-170', 'Share an export by link', 'Waits for KAN-162')}${ticket('KAN-171', 'Export test cases', 'Waits for KAN-162')}</div></div>
<h3 style="margin:26px 0 4px">What changes</h3><p class="sub" style="margin-bottom:10px">Nothing has changed yet.</p><div style="background:#FFFBEE;border-radius:14px;padding:16px 18px;display:flex;align-items:center;gap:18px"><span style="font-weight:600">Priority of KAN-162</span><span style="font-size:20px;font-weight:600;color:#45506B">Medium</span>${icon('arrow', 22)}<span class="hd" style="font-size:27px">High</span><span style="flex:1"></span><span class="sub">Nothing else</span></div>
<div style="display:flex;gap:10px;margin-top:22px">${button('Yes, make it high', 'main')}${button('No')}</div>
<ul style="margin-top:20px;font-size:14px;display:grid;gap:8px"><li><b>Yes:</b> it changes at once and you can undo it. The activity of the ticket says you did it, suggested by Board AI.</li><li><b>No:</b> I do not ask this about KAN-162 again for 30 days.</li></ul>
<div style="border-top:1px solid rgba(14,26,58,.22);margin-top:20px;padding-top:16px;display:flex;gap:16px;align-items:center"><p style="flex:1;font-size:14px"><b>Yes, and always do this:</b> when the board’s own count shows that a priority is wrong, I change it and show it under “Done for you”. Turn it off in Settings.</p>${button('Always do this', 'plain')}</div></div></section>
<aside class="right"><div class="blk org"><div class="top" style="margin-bottom:12px"><h2>Also waiting</h2><span class="num">2</span></div><ul>${closed('Move KAN-120 to Friday?', 'It was due on Monday.')}${closed('Add 3 criteria to KAN-149?', 'It has none.')}</ul></div>
<div><h2 style="margin-bottom:12px">Where this comes from</h2><p>The board counted this one itself at 08:00, without AI: the date and the two links.</p></div>
<div><h2 style="margin-bottom:12px">Never, not even with your yes</h2><p>Delete or merge tickets. Move one to Review or Done. Change a goal or a criterion that is there. Touch a release you approved or that is running.</p></div></aside></div></main>
<section class="strip"><h2>Other suggestions open the same way</h2><div class="cards" style="grid-template-columns:repeat(4,1fr)">
${kind('Give KAN-173 to Ha My?', 'Person', 'Nobody', 'Ha My', 'Ha My wrote the two tickets it builds on.')}
${kind('Close KAN-164 as a duplicate?', 'Status', 'Backlog', 'Won’t do', 'KAN-144 asks for the same. Both get a link to the other.')}
${kind('Add 3 criteria?', 'Criteria', 'None', '3', 'You read all three before you say yes.')}
${kind('Start the Frontend team on KAN-174?', 'Team', 'Nobody', 'Frontend', 'Asks once more before it runs.', `<p>${PLAN}</p>`)}</div></section></div>`;

// ---------------------------------------------------------------- c. A team was asked
const bubble = (who, name, time, words, color) => `<li style="display:flex;gap:16px;align-items:flex-start">${face(who, 56)}<div style="flex:1"><p style="font-size:14px"><b>${name}</b> <span class="sub" style="margin-left:6px">${time}</span></p><div style="background:${color};border-radius:4px 22px 22px 22px;padding:16px 20px;margin-top:6px;font-size:17px;line-height:1.5">${words}</div></div></li>`;
const ending = (who, title, line, more = '') => `<div class="mini" style="flex-direction:row;align-items:flex-start;gap:14px">${face(who, 48)}<div style="flex:1"><h3>${title}</h3><p class="sub" style="margin-top:4px">${line}</p>${more}</div></div>`;
const rule = (words) => `<li style="padding:10px 0;border-top:1px solid #D9CB9C">${words}</li>`;
const know = (label, value) => `<li style="display:grid;grid-template-columns:150px 1fr;gap:12px;padding:9px 0;border-top:1px solid #EADFBC"><span class="sub">${label}</span><b>${value}</b></li>`;

const teams = `<div class="bai"><main class="card">${head('Today', 'I asked, so you don’t have to', 'Wednesday 14 October, 15:02. I look first, ask second, and come to you only when you are needed.', 'work')}
<div class="cols"><section class="left"><div class="top"><div style="flex:1"><p>${key('KAN-145')}</p><h2 style="margin-top:4px">Import retries after a dropped connection</h2></div>${button('Open the ticket', 'line')}</div>
<div><h3>1. What the board knew at 15:00</h3><ul style="margin-top:10px">${know('Last step', 'Changed the retry code, 14:33')}${know('Quiet for', '27 minutes')}${know('Command running', 'None')}${know('Sub-tasks', '2 of 6 ticked')}${know('The run', 'Still going, no question open')}</ul><p style="margin-top:10px">That did not explain it, so I asked.</p></div>
<div><h3 style="margin-bottom:14px">2. The question and the answer</h3><ul style="display:grid;gap:18px">
${bubble('work', 'Board AI', '15:00', 'What is done, what is next, does anything stop you?', '#D6E3F7')}
${bubble('backend', 'Backend team', '15:02', 'Retries work after a dropped connection. Next: stop after five tries. Nothing stops us.', '#D9D5F8')}</ul></div>
<div class="blk grn" style="display:flex;gap:16px;align-items:center"><span class="tick" style="width:32px;height:32px">${icon('check', 18)}</span><div style="flex:1"><h3>Nothing for you to do</h3><p style="margin-top:4px">The answer is on the ticket. The team went on with its work.</p></div></div></section>
<aside class="right"><div class="blk blu"><h2 style="margin-bottom:14px">Asked earlier today</h2><div style="display:flex;gap:14px">${face('frontend', 48)}<div><p class="tt">Frontend team, 07:02, ${key('KAN-140')}</p><p style="margin-top:4px">“Filters are kept in the address. Next: the share link. The tests run now.”</p></div></div></div>
<div><h2 style="margin-bottom:12px">When I ask</h2><ul>${rule('A team is quiet for 25 minutes and nothing explains it.')}${rule('Once for each run in 2 hours, and at most 3 teams in one look.')}${rule('Never when your 5-hour limit is reached.')}${rule('Never the AI in your own window. I only show when it last did something.')}</ul><p style="margin-top:14px;font-size:14px">Each question is one more turn for the team. ${PLAN}</p></div></aside></div></main>
<section class="strip"><h2>Other ways it can end</h2><div class="cards" style="grid-template-columns:repeat(2,1fr)">
${ending('docs', 'The Docs team cannot go on', 'KAN-172, answered at 14:01', `<p style="font-weight:600;margin-top:8px">“We need to know which tickets are in 5.12 before we can write the notes.”</p><div style="display:flex;gap:8px;margin-top:12px">${button('Answer on the ticket', 'main')}${button('No', 'line')}</div>`)}
${ending('aside', 'No answer for 15 minutes', 'Frontend team, KAN-174', `<p style="font-weight:600;margin-top:8px">Stop it and go on in the same conversation?</p><p style="font-size:14px;margin-top:4px">With No I leave this run alone for 2 hours.</p><div style="display:flex;gap:8px;margin-top:12px">${button('Yes', 'main')}${button('No', 'line')}</div>`)}
${ending('backend', 'I did not have to ask', 'Backend team, KAN-145. A build has been running for 40 minutes. That is work, not quiet.')}
${ending('guest', 'Your Claude Code cannot be asked', 'KAN-158. It works in your own window. Last sign of life 4 minutes ago.')}</div></section></div>`;

// ---------------------------------------------------------------- d. The log
const entry = (time, who, name, words, result, more = '') => `<li class="row" style="border-color:#EADFBC"><span class="key" style="width:44px">${time}</span>${face(who, 32)}<p class="grow"><b>${name}</b> ${words}</p>${more}<span class="sub">${result}</span><span style="color:#45506B">${icon('open', 16)}</span></li>`;
const fact = (label, value) => `<li style="display:grid;grid-template-columns:120px 1fr;gap:12px;padding:8px 0"><span style="color:#45506B;font-size:14px">${label}</span><span>${value}</span></li>`;
const trail = (time, words, here = false) => `<li style="display:flex;gap:12px;align-items:center;padding:5px 0;${here ? 'font-weight:800' : ''}"><span class="key" style="width:44px">${time}</span><span style="width:10px;height:10px;border-radius:50%;background:${here ? '#F4A02C' : '#8FB0EA'}"></span>${words}</li>`;
const checkLine = (dot, title, line, action = '', bad = false) => `<div class="mini" style="flex-direction:row;align-items:center;gap:14px;${bad ? 'background:#F6D5CD;border-color:#B3341C;color:#7D1F10' : ''}"><span style="width:14px;height:14px;border-radius:50%;background:${dot};flex-shrink:0"></span><div style="flex:1"><h3>${title}</h3><p class="sub" style="margin-top:4px;${bad ? 'color:#7D1F10' : ''}">${line}</p></div>${action}</div>`;

const log = `<div class="bai"><main class="card">${head('Log', 'What every AI did', 'Teams, Board AI and your own Claude Code. What people do is in the activity of each ticket.', 'work')}
<div style="padding:20px 40px;background:#F3E9C8;border-bottom:1px solid #D9CB9C"><div class="filters" style="display:flex;gap:10px;align-items:center;flex-wrap:wrap">${select('Everybody', 'Who')}${select('Everything', 'What')}${select('Ended any way', 'Ended how')}${select('All days', 'Days')}<label class="sub" for="tk" style="margin-left:6px">Ticket</label><input id="tk" type="text" placeholder="Type a key" style="width:120px;height:36px;border-radius:10px;border:1px solid #7A7258;background:#fff;padding:0 12px;font:400 13px 'JetBrains Mono',monospace;color:#0E1A3A"><span style="flex:1"></span><b>1,204 entries</b><span class="sub">1,197 done, 6 refused, 1 at work</span></div></div>
<div class="cols"><section class="left" style="gap:22px"><div><h2 style="margin-bottom:10px">Today</h2><ul>
${entry('08:14', 'work', 'Board AI', 'raised the priority of KAN-162 after your yes', 'Done')}
<li style="background:#FFFFFF;border-radius:22px;padding:20px 24px;border:1px solid #EADFBC;margin:4px 0 12px"><div class="top"><span class="key" style="width:44px">08:00</span>${face('work', 40)}<h3>Board AI linked KAN-163 to KAN-158</h3>${button(`${icon('undo', 15)}Undo`, 'line')}</div>
<ul style="margin-top:12px">${fact('Why', 'The text of KAN-163 names KAN-158.')}${fact('What changed', change('Links', 'None', 'KAN-158').replace('class="old"', 'class="old" style="background:#EDE6CC"').replace('class="new"', 'class="new" style="background:#CFE4CB"'))}${fact('Who decided', 'By itself. You allow links in <a href="#" style="font-weight:700">Settings</a>.')}${fact('How', 'AI found it in the round at 08:00, and the board checked it.')}</ul>
<p style="font-weight:700;margin:14px 0 4px">Around it</p><ul style="font-size:14px">${trail('21:47', 'Yesterday, your Claude Code wrote KAN-158 into the text of KAN-163')}${trail('08:00', 'Board AI linked them', true)}${trail('08:00', 'Board AI added the tag “filters” to KAN-158')}</ul></li>
${entry('08:00', 'work', 'Board AI', 'added the tag “filters” to KAN-158', 'Done')}
${entry('08:00', 'work', 'Board AI', 'added the tag “import” to KAN-145', 'Done')}
${entry('08:00', 'work', 'Board AI', 'asked for criteria in a comment on KAN-172', 'Done')}
${entry('07:02', 'frontend', 'Frontend team', 'told Board AI how KAN-140 goes', 'Done')}</ul></div>
<div><h2 style="margin-bottom:10px">Yesterday</h2><ul>${entry('23:52', 'frontend', 'Frontend team', 'finished a run on KAN-140', 'Done')}${entry('22:10', 'backend', 'Backend team', 'wanted to push to main', 'Refused by the board', '')}${entry('21:47', 'guest', 'Your Claude Code', 'changed the text of KAN-163', 'Done')}</ul><div style="margin-top:14px">${button('Show older', 'line')}</div></div></section>
<aside class="right"><div><h2>Can you trust this log?</h2><div style="display:flex;gap:14px;align-items:flex-start;margin-top:14px"><span class="tick" style="width:32px;height:32px">${icon('check', 18)}</span><div><p class="tt">Checked today at 08:00</p><p>4,812 entries in all projects, all in order.</p></div></div><div style="margin-top:14px">${button('Check the log now', 'line')}</div></div>
<div class="blk" style="background:#F8D978"><h2>Nothing is deleted.</h2><h2 style="margin-top:4px">Keep for 90 days?</h2><p style="margin-top:12px;font-size:14px">If you say yes, the text of an entry is emptied for good after 90 days. Who, what and when stay. Refusals keep their text for 365 days. Until you answer, everything stays.</p><div style="display:flex;gap:8px;margin-top:16px">${button('Empty after 90 days', 'main')}${select('90 days', 'Days to keep').replace('class="sel"', 'class="sel" style="background:#FFFBEE;border:1px solid #7A7258"')}</div></div>
<div><h2 style="margin-bottom:10px">What is not here</h2><p>What an AI only read. What people did by hand. Secrets are hidden before an entry is written.</p></div></aside></div></main>
<section class="strip"><h2>The line about the check, on other days</h2><div class="cards" style="grid-template-columns:repeat(2,1fr)">${checkLine('#A89C72', 'Never checked', 'The first check runs tomorrow at 08:00.', button('Check the log now', 'line'))}${checkLine('#B3341C', 'One entry was changed', 'Entry 4,310 of 2 October, 02:11 was changed after it was written. Board AI does not repair it.', button('Show it', 'main'), true)}</div></section></div>`;

// ---------------------------------------------------------------- e. Standing requests
const request = (on, title, words, last, extra = '', who = 'You') => `<li class="row" style="border-color:#EADFBC;align-items:flex-start;padding:20px 0;gap:18px">${toggle(on, title)}<div class="grow"><h3${on ? '' : ' style="color:#545A6B"'}>${title}</h3><p class="sub" style="margin-top:4px">${who} wrote: “${words}”</p>${last}${extra}</div>${button('Change', 'line')}${button('Delete', 'line')}</li>`;
const result = (label, words) => `<div style="background:#F3E9C8;border-radius:14px;padding:12px 16px;margin-top:12px"><p class="sub">${label}</p><p style="font-weight:600;margin-top:2px">${words}</p></div>`;

const requests = `<div class="bai"><main class="card">${head('Standing requests', 'Tell Board AI once, it does it every time', 'In your own words. You see what it understood before anything is saved.', 'done')}
<div class="cols"><section class="left"><div class="top"><h2>On this board</h2><span class="sub">2 of 10 on</span></div><ul>
${request(true, 'Mỗi thứ Sáu: liệt kê các ticket trễ hạn trong tuần', 'Mỗi thứ Sáu liệt kê ticket trễ hạn trong tuần', result('Friday 9 October', 'Trễ hạn: KAN-166 (2 ngày), KAN-165 (1 ngày).'))}
${request(true, 'Every Monday: name the questions nobody answered for 2 days', 'every monday tell me which questions nobody answered', result('Monday 12 October', 'None. All questions were answered.'), '', 'An Nguyen')}
${request(false, 'Every weekday: write what the Docs team finished', 'daily docs summary', '<p style="margin-top:10px;font-weight:600;color:#7D1F10">It turned itself off: it failed 3 times in a row.</p>', `<p style="margin-top:4px">${link('Why it failed')}</p>`)}</ul></section>
<aside class="right"><div><h2 style="margin-bottom:12px"><label for="wish">New request</label></h2><textarea id="wish" rows="3" style="width:100%;border:1px solid #7A7258;border-radius:14px;background:#fff;padding:14px 16px;font:500 16px/1.45 'Plus Jakarta Sans',sans-serif;color:#0E1A3A;resize:none">Mỗi sáng thứ Hai cho tôi biết ticket nào chưa có ai làm</textarea><div style="display:flex;align-items:center;gap:12px;margin-top:10px">${button('Show what it understood', 'main')}${PLAN}</div></div>
<div class="blk blu"><div style="display:flex;gap:14px;align-items:center">${face('work', 44)}<p class="tt">Board AI understood:</p></div><h2 style="margin:14px 0 16px;font-size:24px;line-height:1.2">Mỗi sáng thứ Hai: liệt kê các ticket đang mở chưa có ai làm.</h2>
<ul style="font-size:14px"><li class="row" style="padding:9px 0"><span class="grow">Runs</span><b>Mondays, with the round at 08:00</b></li><li class="row" style="padding:9px 0"><span class="grow">Reads</span><b>All open tickets</b></li><li class="row" style="padding:9px 0"><span class="grow">Changes</span><b>Nothing by itself</b></li></ul>
<div style="display:flex;gap:8px;margin-top:14px">${button('Save', 'main')}${button('Change')}${button('Cancel')}</div><p style="font-size:14px;margin-top:14px">Not saved yet.</p></div>
<div><h2 style="margin-bottom:8px">What it may do</h2><p>It writes here, for everybody in this project, and in your note on Home. If it wants to change a ticket, that comes under “Needs your yes”.</p></div></aside></div></main>
<section class="strip"><h2>When a wish goes too far</h2><div class="mini" style="flex-direction:row;align-items:center;gap:20px">${figure('stuck', 110)}<div style="flex:1"><p class="sub">You wrote: “Delete every ticket older than a month”</p><h3 style="margin-top:8px;font-size:20px">I never delete tickets. I can list them every Monday. Shall I?</h3></div>${button('Yes, list them', 'main')}${button('No', 'line')}</div></section></div>`;

// ---------------------------------------------------------------- f. Settings
const setting = (title, line, control) => `<li class="row" style="border-color:#EADFBC;padding:13px 0"><div class="grow"><p class="tt">${title}</p><p class="sub">${line}</p></div>${control}</li>`;
const MAY = ['Does it', 'Asks me', 'Leaves it'];
function may(title, line, value, askOnly = false) {
  const options = MAY.map((name) => {
    if (askOnly && name === 'Does it') return `<span class="opt no">${icon('lock', 13)}</span>`;
    return `<button type="button" role="radio" aria-checked="${name === value}" class="opt${name === value ? ' on' : ''}">${name}</button>`;
  }).join('');
  return `<li class="row" style="border-color:#D9CB9C;padding:9px 0"><div class="grow"><p class="tt">${title}</p>${line ? `<p class="sub" style="font-size:13px">${line}</p>` : ''}</div><div class="seg" role="radiogroup" aria-label="${title}">${options}</div></li>`;
}
const SEG = `<style>.seg{display:grid;grid-template-columns:72px 76px 80px;background:#E6D9AE;border-radius:10px;padding:3px;flex-shrink:0}.opt{border:0;background:transparent;min-height:30px;border-radius:8px;font-size:13px;font-weight:600;color:#25304F;display:inline-flex;align-items:center;justify-content:center;padding:0}.opt.on{background:#0E1A3A;color:#FFF6DC;font-weight:700}.opt.no{color:#5A5338}</style>`;

const settings = `<div class="bai"><main class="card">${head('Settings', 'Board AI', 'Settings › AI › Board AI, for the project Kanban Redesign', 'work')}
<div style="display:flex;align-items:center;gap:24px;padding:20px 40px;background:#F3E9C8;border-bottom:1px solid #D9CB9C"><div style="flex:1"><h2>On this board</h2><p class="sub" style="margin-top:4px">It does small things you can undo, and asks for the rest. “Not here” stops it. What it did stays, with Undo.</p></div><div class="seg" role="radiogroup" aria-label="On this board" style="grid-template-columns:repeat(3,124px)">${['Only tell me', 'Help me', 'Not here'].map((name) => `<button type="button" role="radio" aria-checked="${name === 'Help me'}" class="opt${name === 'Help me' ? ' on' : ''}" style="min-height:38px;font-size:14px">${name}</button>`).join('')}</div></div>
<div style="display:grid;grid-template-columns:592px 640px"><section class="left" style="padding-right:36px;gap:32px">
<div><h2 style="margin-bottom:12px">How often</h2><ul>
${setting('Look at the board', 'Counts only. Free, and changes nothing.', select('Every hour', 'Look at the board'))}
${setting('Full round', 'Tidies, at most 10 changes, and writes your three lines.', select('Weekdays at 08:00', 'Full round'))}
${setting('On weekends too', 'Saturday and Sunday.', toggle(false, 'On weekends too'))}
${setting('Let AI help with the round', `Once a day, and when you press “Check the board now”.<br>${PLAN}`, toggle(true, 'Let AI help with the round'))}
${setting('Model', 'A small one is enough here.', select('Small, low effort', 'Model'))}</ul><p class="sub" style="padding-top:12px;border-top:1px solid #EADFBC">Next look today at 09:00. Next round tomorrow at 08:00.</p></div>
<div><h2 style="margin-bottom:12px">What it looks for</h2><ul>${setting('Nothing happened for', 'In progress, without a step or a comment.', select('3 days', 'Nothing happened for'))}${setting('Too much at once', 'Tickets in progress for one person or team.', select('More than 3', 'Too much at once'))}</ul></div>
<div><h2 style="margin-bottom:12px">Teams</h2><ul>${setting('Ask teams that are quiet', `After 25 minutes, one question.<br>${PLAN}`, toggle(true, 'Ask teams that are quiet'))}</ul></div>
<div><h2 style="margin-bottom:12px">The log</h2><ul>${setting('Keep the text of entries for', 'Nothing is deleted yet. After your yes, older text is gone for good.', `${select('90 days', 'Days to keep')}${button('Empty after 90 days', 'main')}`)}${setting('Checked today at 08:00', '4,812 entries in all projects, all in order.', button('Check the log now', 'line'))}</ul></div></section>
<aside class="right"><div><h2>How much it may do</h2><p style="margin:6px 0 12px;font-size:14px">This is about its rounds. In the chat it does what you ask it to, with your rights.</p>
<p style="font-size:14px;margin-bottom:10px;display:flex;gap:8px;align-items:center">${icon('lock', 15)}It can ask you, but never does it by itself.</p><ul>
${may('Add a tag', 'One the project already uses', 'Does it')}${may('Link two tickets', 'When one names the other', 'Does it')}${may('Comment on what is missing', 'Once in 7 days for a ticket', 'Does it')}${may('Change a priority', '', 'Asks me')}
${may('Set or move a date', '', 'Asks me', true)}${may('Give it to a person or team', 'Can start a team', 'Asks me', true)}${may('Move to To do, In progress or Backlog', '', 'Asks me', true)}${may('Write missing criteria', '', 'Asks me', true)}${may('Close one of two equal tickets', '', 'Asks me', true)}${may('Start a team', 'Asks once more before it runs', 'Asks me', true)}${may('Stop a team that does not answer, and let it go on', '', 'Asks me', true)}</ul></div>
<div class="blk" style="background:#13224A;color:#FFF6DC"><h2>Never, not even with your yes</h2><p style="margin-top:10px;color:#C4D2F0">Delete or merge tickets. Move one to Review or Done. Change a goal or a criterion that is there. Touch a release you approved or that is running.</p></div></aside></div></main></div>`.replace('<main', `${SEG}<main`);

// ---------------------------------------------------------------- g. The first look
const li = (words) => `<li style="padding:10px 0;border-top:1px solid rgba(14,26,58,.22)">${words}</li>`;
const choice = (color, who, title, line, items, plan, action) => `<section style="background:${color};color:#0E1A3A;border-radius:24px;padding:24px;display:flex;flex-direction:column;position:relative"><span style="position:absolute;right:20px;top:-116px">${figure(who, 130)}</span><h2 style="font-size:27px">${title}</h2><p style="margin:10px 0 16px;min-height:44px">${line}</p><ul style="flex:1">${items.map(li).join('')}</ul><p style="min-height:62px;padding:12px 0">${plan}</p>${action}</section>`;
const SUGGESTED = '<span class="plan" style="background:#0E1A3A;color:#FFF6DC;font-family:\'Plus Jakarta Sans\';letter-spacing:0;vertical-align:5px;margin-left:6px">Suggested</span>';
const wide = ' style="min-height:44px;font-size:15px"';

const first = `<div class="bai"><main class="card dark" style="background:#0B1533;color:#FFF6DC;padding:44px 40px 40px">${sky(1040, 150)}<div style="position:relative">
<div style="display:flex;align-items:center;min-height:210px"><div style="flex:1"><p style="color:#C4D2F0">Kanban Redesign</p><h1 style="font-size:56px;margin-top:10px;max-width:760px;text-wrap:balance">Board AI can look after this board</h1><p style="color:#C4D2F0;font-size:17px;margin-top:16px;max-width:640px">It finds what is stuck, late or missing. You choose how much it may do. Until you choose, it changes nothing.</p></div><span style="margin-right:36px">${figure('ask', 256)}</span></div>
<div style="display:grid;grid-template-columns:repeat(3,1fr);gap:20px;margin-top:112px">
${choice('#D6E3F7', 'work', 'Only tell me', 'It looks and suggests. Nothing happens without you.', ['Tells you what is stuck and late', 'Suggests changes, you say yes or no', 'Changes nothing by itself', 'Asks no team'], 'Free. No AI is used.', button('Only tell me', 'plain', wide))}
${choice('#A5CBA0', 'done', `Help me ${SUGGESTED}`, 'It does small things you can undo, and asks for the rest.', ['Looks every hour, tidies once a day at 08:00', 'Adds tags, links tickets, comments on what is missing', 'Asks you before anything else', 'Each change has Undo', 'Asks a team that is quiet how it goes'], PLAN + ' once a day, and when you press “Check the board now”. The same for each question to a team.', button('Help me', 'main', wide))}
${choice('#F3E9C8', 'rest', 'Not here', 'It leaves this board alone.', ['Does not look at this board by itself', 'Sends no message in the morning', 'You can still press “Check the board now”'], 'Free.', button('Not here', 'line', wide))}</div>
<p style="text-align:center;color:#C4D2F0;margin-top:28px">It never deletes, merges or changes a goal, whatever you choose. You can change this at any time in Settings › AI › Board AI.<br>With the first two, the first round is tomorrow at 08:00.</p></div></main></div>`;

/** name, title on the canvas, height at 1280 px, page */
export const BOARDS = [
  ['BoardAiDesk', 'a. The desk of Board AI', desk],
  ['BoardAiSuggestion', 'b. One suggestion open', suggestion],
  ['BoardAiTeams', 'c. A team was asked, and answered', teams],
  ['BoardAiLog', 'd. The log', log],
  ['BoardAiRequests', 'e. Standing requests', requests],
  ['BoardAiSettings', 'f. Settings › AI › Board AI', settings],
  ['BoardAiFirst', 'g. The first look', first],
];

const page = (title, body, height) => `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>${title}</title>
<script src="./support.js"></script>
</head>
<body>
<x-dc>
<helmet>
<link href="https://fonts.googleapis.com/css2?family=Bricolage+Grotesque:opsz,wght@12..96,500;12..96,700;12..96,800&amp;family=Plus+Jakarta+Sans:wght@400;500;600;700;800&amp;family=JetBrains+Mono:wght@400;500&amp;display=swap" rel="stylesheet">
<style>
${CSS}</style>
</helmet>
${body}
</x-dc>
<script type="text/x-dc" data-dc-script data-props='{"$preview":{"width":1280,"height":${height}}}'>
class Component extends DCLogic {
  renderVals() { return {}; }
}
</script>
</body>
</html>
`;

/** Writes the sources; `heights` holds the measured height of each board. */
export function write(heights = {}) {
  for (const [name, title, body] of BOARDS) {
    writeFileSync(fileURLToPath(new URL(`../source/${name}.dc.html`, import.meta.url)), page(title, body, heights[name] ?? 1000));
  }
}
if (process.argv[1] === fileURLToPath(import.meta.url)) write();
