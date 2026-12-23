// What today's Canvas can do and prototype.js did not: added on top of it, one block per group.
// prototype.py inlines this file after prototype.js, in the same script.
/* global down, startDraft, applyView:writable, leftPanel:writable, past:writable, ICONS, aiBlock:writable, S, D, act:writable, guard:writable, render, change, toast, button, icon, esc, sec, frameById, elById, selEl, selFrame, frameBody, planeEl,
   presentHtml:writable, topBar:writable, propertiesPane:writable, stylesPane:writable, commentsPane:writable, popMenu:writable, planeHtml:writable,
   dialog:writable, messageHtml:writable, aiBlock, sendToAi, openThread, applyView, fit, rectIn, make, uid, byHand, signInFrame */

const after = (html, mark, extra) => { const i = html.indexOf(mark); return i < 0 ? html : html.slice(0, i + mark.length) + extra + html.slice(i + mark.length); };
const before = (html, mark, extra) => { const i = html.indexOf(mark); return i < 0 ? html : html.slice(0, i) + extra + html.slice(i); };
const mi = (a, label, ic, key = '', danger = false) => `<button type="button" class="mi ${danger ? 'danger' : ''}" data-act="${a}">${icon(ic, 15)}<span>${label}</span><span class="k">${key}</span></button>`;
const ibtn = (a, ic, label, on) => `<button type="button" class="btn ghost icon ${on ? 'on' : ''}" data-act="${a}" title="${label}" aria-label="${label}">${icon(ic, 16)}</button>`;

const SHORTCUTS = [['V H B T N A C', 'Tools'], ['/', 'Insert'], ['Space', 'Move the plane'], ['0 · 1 · 2', 'Fit, 100%, selection'], ['F', 'Focus'], ['M', 'Map'], ['E', 'Code view'],
  ['I', 'Try it'], ['Tab', 'Next frame'], ['P', 'Present'], ['G', 'All frames (Present)'], ['← → Space PgUp PgDn', 'Previous, next (Present)'], ['Enter', 'Open a frame'], ['Ctrl Z · Ctrl Shift Z · Ctrl Y', 'Undo, redo'], ['Ctrl D · C · V', 'Duplicate, copy, paste'], ['Delete', 'Delete'], ['Shift click', 'Pick several'], ['Arrows (Shift)', 'Move by 1 or 10'], ['Ctrl + − 0', 'Zoom, fit'], ['Shift D', 'Light or dark'], ['Ctrl Enter', 'Send a comment'], ['?', 'This list']];

// ---- which running parts survive a hand edit ------------------------------------
// Colour and size keep the movement, as the app does today; words, moving and adding ask first.
let keepMoving = false;
const baseGuard = guard;
guard = function (run, fid) {
  const f = frameById(fid || S.sel?.frame || S.inside);
  const part = selEl();
  if (keepMoving || !part?.moving) { run(); byHand(f?.id); render(); return; }
  // one step: a single Undo gives the movement back
  S.dialog = { label: 'Edit this frame by hand', text: QUESTION, yes: 'Edit', run: () => {
    change(() => {
      const frame = frameById(f.id);
      D.versions.unshift({ id: uid(), frame: frame.id, label: 'Before you edited by hand', data: JSON.stringify(frame) });
      frame.els.find((e) => e.id === part.id).moving = false;
    });
    const steps = past.length;
    run(); byHand(f.id);
    past.length = steps; // the question and the change are one step
  } };
  render();
};

const baseAct = act;
act = function (a) {
  const [name, ...rest] = a.split(':'); const arg = rest.join(':');
  const done = () => render();
  if (a.startsWith('menu:frames') || a.startsWith('menu:pages')) { S.fq = ''; S.pq = ''; }
  switch (name) {
    case 'tool':
      if (arg === 'Note' || arg === 'Arrow' || (arg === 'Text' && !S.inside)) { S.tool = arg; S.insert = false; return done(); }
      baseAct(a); return;
    case 'pcustomopen': S.vpCustom = true; render(); { const m = document.querySelector('.psizes'); if (m) m.scrollTop = m.scrollHeight; } return;
    case 'pickadd': S.picked = [...new Set([...(S.picked || []), arg])]; return done();
    case 'canvasname': S.dialog = { title: 'Canvas name', label: 'Canvas name', text: '', yes: 'Save', run: () => {} }; render(); document.querySelector('.dialog .actions')?.insertAdjacentHTML('beforebegin', `<input class="field" data-canvasname aria-label="Canvas name" value="${esc(S.title || 'Sign in flow')}">`); return;
    case 'pagerename': { const i = +arg; S.menu = null; S.dialog = { title: 'Page name', label: 'Page name', text: '', yes: 'Done', run: () => {} }; render(); document.querySelector('.dialog .actions')?.insertAdjacentHTML('beforebegin', `<input class="field" data-pagename="${i}" aria-label="Page name" value="${esc(S.pages[i])}">${S.pages.length > 1 ? `<button type="button" class="btn danger" data-act="pagedel:${i}">Delete this page</button>` : ''}`); return; }
    case 'vname': { const v = D.versions.find((y) => y.id === arg); v.label = `Kept: ${v.label}`; toast('This version has a name now'); return done(); }
    case 'vcompare': { const v = D.versions.find((y) => y.id === arg); const now = frameById(v.frame); S.light = `<div class="compare"><figure><figcaption>${esc(v.label)}</figcaption>${mini(JSON.parse(v.data))}</figure><figure><figcaption>Now</figcaption>${now ? mini(now) : ''}</figure></div>`; return done(); }
    case 'sendthread': baseAct('sendai'); return done();
    case 'vis': { keepMoving = true; const [k, v] = arg.split('='); change(() => { elById(S.sel.frame, S.sel.el)[k] = v; }); keepMoving = false; return done(); }
    case 'framemove': { const [id, d] = arg.split(','); const i = D.frames.findIndex((f) => f.id === id); const j = i + +d; if (j >= 0 && j < D.frames.length) change(() => { [D.frames[i], D.frames[j]] = [D.frames[j], D.frames[i]]; }); return done(); }
    case 'tone': { const [id, t] = arg.split(','); change(() => { D.marks.find((m) => m.id === id).tone = t; }); return done(); }
    case 'delmark': change(() => { D.marks = D.marks.filter((m) => m.id !== arg); }); return done();
    case 'colour': case 'style': case 'num': keepMoving = true; baseAct(a); keepMoving = false; return;
    case 'aimode': {
      baseAct(a);
      if (arg === 'once') { const list = D.comments.filter((c) => c.ai === 'waiting' && !c.done); if (list.length) { sendToAi(list); toast(`Sent ${list.length} to AI`); } }
      return done();
    }
    case 'aiconnect': S.aiOff = arg === 'off'; return done();
    case 'keys': S.dialog = { title: 'Keyboard shortcuts', label: 'Keyboard shortcuts', text: '', keys: true, yes: 'Close', run: () => {} }; S.menu = null; return done();
    case 'more': S.menu = S.menu?.kind === 'more' ? null : { kind: 'more' }; return done();
    case 'download': { const one = S.menu?.kind === 'frame'; toast(`Preparing “${one ? selFrame().name : S.title || 'Sign in flow'}.${arg.split(' ').pop().toLowerCase()}” (${one ? 'this frame' : 'all frames'}). The app saves it to your computer.`); S.menu = null; return done(); }
    case 'say': toast(arg); S.menu = null; return done();
    case 'code': S.code = S.code ? null : 'split'; S.menu = null; return done();
    case 'codeview': S.code = arg; return done();
    case 'codesave': { const lines = document.querySelector('.codebody textarea').value.split('\n'); const id = selFrame()?.id || D.frames[0].id; change(() => { frameById(id).els.forEach((e, i) => { const m = lines[i]?.match(/>([^<]*)</); if (m && e.text !== undefined) e.text = m[1]; }); const f2 = frameById(id); lines.slice(f2.els.length).forEach((l) => { const m = l.match(/>([^<]*)</); if (m) f2.els.push(make('Text', { text: m[1] })); }); }); toast('Saved'); return done(); }
    case 'try': S.try = S.try ? null : (S.sel?.frame || S.inside || D.frames[0]?.id); S.menu = null; return done();
    case 'map': S.nomap = !S.nomap; return done();
    case 'framesopen': S.fq = ''; return done();
    case 'draw': S.drawing = S.drawing ? null : S.sel.el; return done();
    case 'framedownload': toast(`Preparing “${selFrame().name}” (this frame): a PNG picture and a ZIP of its files.`); return done();
    case 'rename': S.sel = { frame: S.sel.frame }; S.showRight = true; S.noRight = false; S.tab = 'Properties'; S.menu = null; render(); document.querySelector('[data-fname]')?.select(); return;
    case 'fitheight': { const f = selFrame(); change(() => { f.h = Math.max(200, f.els.reduce((n, e) => n + (e.h || 40) + (f.gap || 14), 68)); }); S.menu = null; return done(); }
    case 'fromfile': if (arg === 'Replaced picture') { change(() => { const f = selFrame(); f.els = [make('Image', { h: 520, w: 312 })]; f.madeByAI = null; }); toast('Replaced the frame’s content'); S.menu = null; return done(); }
      change(() => { const f = signInFrame(Math.max(0, ...D.frames.map((x) => x.x + x.w)) + 50, D.frames[0]?.y ?? 60); f.name = arg;
        if (arg === 'Sketch') f.els = [make('Rectangle', { h: 120, colour: '#d7ddd4' }), make('Line', { h: 3 }), make('Ellipse', { h: 120, w: 120, colour: '#e2793d' }), make('Text', { text: 'Sketch: draw on it' })];
        if (arg === 'Diagram') f.els = [make('Button', { text: 'Đăng nhập', colour: '#2e6f40' }), make('Text', { text: '↓' }), make('Button', { text: 'Hôm nay', colour: '#2f6fb0' }), make('Text', { text: '↓' }), make('Button', { text: 'Báo cáo', colour: '#6d5dd3' })]; D.frames.push(f); }); toast(`Added “${arg}” as a new frame`); S.menu = null; S.insert = false; return done();
    case 'pagemenu': S.pageEdit = S.pageEdit === +arg ? null : +arg; return done();
    case 'pagedel': S.dialog = null; if (S.pages.length > 1) { const all = S.pages.map((_, i) => (i === S.page ? { frames: D.frames, comments: D.comments } : D.parked?.[i] || { frames: [], comments: [] })).filter((_, i) => i !== +arg); S.pages = S.pages.filter((_, i) => i !== +arg); S.page = 0; D.page = 0; D.frames = all[0].frames; D.comments = all[0].comments; D.parked = Object.fromEntries(all.slice(1).map((p, i) => [i + 1, p])); S.sel = null; toast('Page deleted'); } S.pageEdit = null; return done();
    case 'filter': S.filter = arg; return done();
    case 'show': S.filter = 'all'; baseAct(a); return;
    case 'more-thread': S.open = { ...S.open, [arg]: !S.open?.[arg] }; return done();
    case 'lightbox': S.light = arg || null; return done();
    case 'gallery': toast(arg); return done();
    case 'token': change(() => { D.tokens = { ...D.tokens, [arg.split('=')[0]]: arg.split('=')[1] }; }); return done();
    case 'newcomp': change(() => { D.components = [...(D.components || []), { type: 'Container', text: `Component ${(D.components || []).length + 1}`, w: 280, h: 80, colour: '#1c2620', radius: 12 }]; }); return done();
    case 'fmt': { const [k, v] = arg.split('='); keepMoving = true; guard(() => change(() => { elById(S.sel.frame, S.sel.el)[k] = Number.isNaN(+v) ? v : +v; })); keepMoving = false; return; }
    case 'edge': baseAct(arg); return;
    case 'ppage': if (pageCount(+arg)) { gotoPage(+arg); S.present = 0; } else toast('That page has no frames yet.'); return done();
    case 'pzoomfit': S.pz = S.pz === 1 ? null : 1; return done();
    case 'pshow': S.pshow = arg; return done();
    case 'goto-crumb': S.sel = { frame: S.sel.frame }; S.more = []; return done();
    default: baseAct(a);
  }
};

// ---- Present: AI stream, pages, threads, edge arrows, shortcuts --------------------
const basePresent = presentHtml;
presentHtml = function () {
  if (S.grid) return basePresent();
  const f = D.frames[S.present];
  let html = basePresent();
  const pages = `<select class="field ppage" data-ppage aria-label="Page">${S.pages.map((p, i) => `<option value="${i}" ${i === S.page ? 'selected' : ''}>${esc(p)}</option>`).join('')}</select>`;
  html = before(html, '<div class="title">', pages);
  if (S.pc) {
    const resolved = D.comments.filter((c) => c.frame === f.id && c.done);
    const head = `${aiBlock()}<div class="seg"><button type="button" class="${S.pshow !== 'resolved' ? 'on' : ''}" data-act="pshow:open">Open</button><button type="button" class="${S.pshow === 'resolved' ? 'on' : ''}" data-act="pshow:resolved">Resolved</button></div>`;
    html = after(html, '<div class="pcoms">', head + (S.pshow === 'resolved' ? resolved.map((c) => `<div class="card"><div class="msg"><div class="words">${esc(c.msgs[0].text)}</div></div>${button('reopen:' + c.id, 'Reopen')}</div>`).join('') || '<div class="hint">Nothing resolved yet.</div>' : ''));
  }
  html = html.replace(/(<button[^>]*data-act="resolve:([^"]+)")/g, (all, b, id) => `<span class="pthread">${ibtn('copylink:' + id, 'link', 'Copy link to comment')}${ibtn('ticket:' + id, 'ticket', 'Create ticket')}${ibtn('delthread:' + id, 'trash', 'Delete comment')}</span>` + b);
  const edges = `${S.present > 0 ? `<button type="button" class="edgebtn left" data-act="edge:prev" aria-label="Previous">${icon('chevron-left', 22)}</button>` : ''}${S.present < D.frames.length - 1 ? `<button type="button" class="edgebtn right" data-act="edge:next" aria-label="Next">${icon('chevron-right', 22)}</button>` : ''}`;
  html = before(html, '<div class="pdock">', edges);
  html = html.replace(/<span class="pzoom" role="status" aria-label="Zoom">(\d+%)<\/span>/, '<button type="button" class="pzoom" role="status" aria-label="Zoom" data-act="pzoomfit" title="100% or fit (0)">$1</button>');
  html = html.replace(/(data-act="pall"[^>]*>)<svg[\s\S]*?<\/svg>/, `$1${icon('grid', 17)}`).replace(/class="edgebtn (left|right)"/g, (m, side) => `${m} title="${side === 'left' ? 'Previous frame (←)' : 'Next frame (→)'}"`);
  html = html.replace(/(data-act="pmark"[^>]*>)<svg[\s\S]*?<\/svg>/, `$1${icon('pin', 17)}`).replace(/(data-act="pfocus" aria-label="Focus"[^>]*>)<svg[\s\S]*?<\/svg>/, `$1${icon('zen', 17)}`);
  return html.replace(/(<\/div><\/div><\/div>)$/, `<span class="dsep"></span><button type="button" class="dbtn" data-act="keys" aria-label="Keyboard shortcuts">${icon('keyboard', 17)}<span class="toolhint">Shortcuts (?)</span></button>$1`);
};

// ---- the editor's top bar, panels and menus -----------------------------------------
const baseLeft = leftPanel;
leftPanel = function () { // eslint-disable-line no-func-assign
  return baseLeft().replace(/(data-act="menu:frames"[^>]*>)<svg[\s\S]*?<\/svg>/, `$1${icon('framelist', 16)}`).replace(/(data-act="(?:menu:)?bin"[^>]*>)<svg[\s\S]*?<\/svg>/g, `$1${icon('bin', 14)}`);
};
const baseTop = topBar;
topBar = function () {
  let html = baseTop().replace(/data-act="notyet"(\s+title="More")/, 'data-act="more"$1');
  if (document.querySelector('.left') || window.innerWidth < 1600) html = after(html, 'in KAN-142</div>', `<button type="button" class="btn ghost pagechip" data-act="menu:pages" title="Pages">${icon('page', 14)}${esc(S.pages[S.page])}${icon('chevron-down', 12)}</button>`);
  return S.aiOff ? html : html;
};

const baseRow = frameRow;
frameRow = function (f, tag) { return baseRow(f, tag).replace('class="row frow', 'draggable="true" class="row frow') + (tag ? '' : `<span class="fmove">${ibtn(`framemove:${f.id},-1`, 'chevron-left', 'Move up')}${ibtn(`framemove:${f.id},1`, 'chevron-right', 'Move down')}</span>`); };
const basePageRow = pageRow;
pageRow = function (p, i, tag) { return `<span class="prow">${basePageRow(p, i, tag)}${ibtn('pagerename:' + i, 'pencil', 'Rename or delete page ' + p)}</span>`; };
const baseMenu = popMenu;
popMenu = function () {
  const m = S.menu;
  if (m?.kind === 'more') {
    return `<div class="menu" role="menu" style="position:fixed;right:12px;top:88px"><div class="sec">Download all frames</div>${mi('download:ZIP', 'Download ZIP', 'download')}${mi('download:PNG', 'Download PNG', 'image')}${mi('download:SVG', 'Download SVG', 'download')}${(D.frames.some((f) => f.els.some((e) => e.moving)) ? mi('download:GIF', 'Download GIF', 'play') : '')}${mi('download:overview picture', 'Overview picture', 'thumbs')}${mi('download:PDF', 'Download PDF', 'page')}<div class="msep"></div>${mi('say:Saved a copy', 'Save a copy', 'copy')}${mi('say:Link copied', 'Copy link', 'link')}${mi('say:Moved to Docs', 'Move to Docs', 'page')}${mi('say:Opened in a new tab', 'Open in a new tab', 'plus')}${mi('say:Opened in a new window', 'Open in a new window', 'panel')}<div class="msep"></div>${mi('code', 'Code view', 'component', 'E')}${mi('keys', 'Keyboard shortcuts', 'keyboard', '?')}</div>`;
  }
  let html = baseMenu();
  if (m?.kind === 'frame') html = before(html, '<div class="msep"></div>', mi('rename', 'Rename', 'pencil') + mi('try', 'Try it', 'play', 'I') + mi('fitheight', 'Fit height', 'fit-screen') + mi('fromfile:Replaced picture', 'Replace with a file', 'upload') + mi('download:PNG', 'Download this frame', 'download') + mi('say:Copied as a picture', 'Copy as picture', 'image') + mi('say:Link copied', 'Copy link', 'link'));
  if (m?.kind !== 'el' && m?.kind !== 'frame' && html.includes('data-act="paste"')) html = before(html, '</div>', `<div class="msep"></div>${mi('fromfile:Picture', 'Add from a picture or page', 'upload')}${mi('fromfile:Sketch', 'Add a sketch', 'pencil')}${mi('fromfile:Diagram', 'Add a diagram', 'component')}`);
  return html;
};

const baseDialog = dialog;
dialog = function () {
  let html = baseDialog();
  if (S.dialog?.keys) html = before(html, '<div class="actions">', `<div class="keys">${SHORTCUTS.map(([k, w]) => `<kbd>${k}</kbd><span>${w}</span>`).join('')}</div>`).replace(/<button[^>]*data-act="dlg:no"[^>]*>.*?<\/button>/, '');
  if (S.light) html += `<div class="scrim" style="position:fixed" data-act="lightbox:"><div class="lightbox">${S.light}</div></div>`;
  return html;
};

const baseProps = propertiesPane;
propertiesPane = function () {
  let html = baseProps();
  const e = selEl(); const f = selFrame();
  if (e && !S.more.length) {
    html = `<nav class="crumbs" aria-label="Where this is"><button type="button" data-act="goto-crumb">${esc(f.name)}</button>${icon('chevron-right', 11)}<b>${esc(e.type === 'Heading' ? 'Text' : e.type)}</b></nav>` + html;
    const seg = (k, list) => `<div class="switch">${list.map(([v, l, ic]) => `<button type="button" class="btn ${String(e[k] ?? '') === String(v) ? 'on' : 'ghost'}" data-act="fmt:${k}=${v}" aria-label="${l}" title="${l}">${ic ? icon(ic, 15) : l}</button>`).join('')}</div>`;
    const text = ['Heading', 'Text', 'Button', 'Link', 'Card'].includes(e.type)
      ? `${sec('Type')}<select class="field" data-fmt="font" aria-label="Font"><option>Plus Jakarta Sans</option><option ${e.font === 'serif' ? 'selected' : ''} value="serif">Serif</option><option ${e.font === 'monospace' ? 'selected' : ''} value="monospace">Mono</option></select><div class="hstack"><label class="label">Size<input class="field" inputmode="numeric" data-fmt="fs" value="${e.fs || ''}" placeholder="auto"></label></div>${seg('weight', [[400, 'Regular'], [600, 'Medium'], [800, 'Bold']])}${seg('align', [['left', 'Align left', 'align-left'], ['center', 'Align centre', 'align-center'], ['right', 'Align right', 'align-right']])}` : '';
    const gap = `${sec('Spacing in the frame')}<label class="label">Gap<input class="field" inputmode="numeric" data-gap value="${f.gap || 14}"></label>`;
    html = before(html, '<button type="button" class="btn ghost" data-act="advanced"', text + gap);
  }
  if (e && e.type === 'Image') html = before(html, '<button type="button" class="btn ghost" data-act="advanced"', button('draw', S.drawing === e.id ? 'Stop drawing' : 'Draw on this picture', 'pencil'));
  if (e && !S.more.length) {
    const num = (label, key, ph) => `<label class="label">${label}<input class="field" inputmode="numeric" data-fmt="${key}" value="${e[key] ?? ''}" placeholder="${ph}"></label>`;
    const pick = (label, key) => `<label class="label">${label}<input class="field" type="color" data-fmt="${key}" value="${e[key] || '#1c2620'}"></label>`;
    html = before(html, '<button type="button" class="btn ghost" data-act="advanced"', `<details class="morep"><summary>More</summary><div class="hstack">${pick('Words colour', 'ink')}${pick('Border colour', 'edge')}</div><div class="hstack">${num('Line height', 'lh', 'auto')}${num('Space around', 'mg', '0')}${num('See-through %', 'clear', '0')}</div>${button('vis=' + (e.hide ? '' : 'yes'), e.hide ? 'Show' : 'Hide', e.hide ? 'eye' : 'eye-off').replace('data-act="vis=', 'data-act="vis:hide=')}</details>`);
  }
  if (!e && f && !S.more.length) html = before(html, `<div class="vstack" style="margin-top:8px">`, `<select class="field" data-preset aria-label="Frame size preset"><option value="">Size preset…</option>${[['Phone', 390, 844], ['Small phone', 375, 667], ['Tablet', 820, 1180], ['Desktop', 1280, 800], ['Laptop', 1440, 900], ['Wide', 1920, 1080]].map(([n, w, h]) => `<option value="${w}x${h}">${n} · ${w} × ${h}</option>`).join('')}</select>`);
  if (!e && f && !S.more.length) html = before(html, `${''}<button type="button" class="btn danger`, button('try', S.try ? 'Stop trying' : 'Try it', 'play') + button('framedownload', 'Download this frame', 'download'));
  return html;
};

const mini = (f) => `<span class="vthumb"><span style="display:block;width:${f.w}px;height:${f.h}px;transform:scale(${120 / f.w});transform-origin:0 0">${frameBody(f).replace(/ data-(el|frame)="[^"]*"/g, '')}</span></span>`;
const baseHistory = historyPane;
historyPane = function () {
  let html = baseHistory();
  D.versions.forEach((v) => { html = html.replace(`data-act="bring:${v.id}"`, `data-act="bring:${v.id}"`).replace(new RegExp(`(<button[^>]*data-act="bring:${v.id}"[^>]*>[\\s\\S]*?</button>)`), `${mini(JSON.parse(v.data))}<div class="hstack">$1${button('vcompare:' + v.id, 'Compare')}${ibtn('vname:' + v.id, 'pencil', 'Name this version')}${ibtn('download:ZIP', 'download', 'Download ZIP')}</div>`); });
  return html;
};
// bringing one back keeps the one it replaces in the list
const bringAct = act;
act = function (a) {
  if (a.startsWith('bring:')) { const v = D.versions.find((y) => y.id === a.slice(6)); const now = v && frameById(v.frame); if (now) D.versions.unshift({ id: uid(), frame: now.id, label: 'Before you brought back an earlier one', data: JSON.stringify(now) }); }
  bringAct(a);
};

const baseStyles = stylesPane;
stylesPane = function () {
  const t = D.tokens || {};
  const tok = (k, label, v) => `<label class="label">${label}<input class="field" data-token="${k}" value="${esc(t[k] ?? v)}"></label>`;
  return `${baseStyles()}<div class="hstack">${button('newcomp', 'New component', 'plus')}</div>${sec('Spacing, corners, shadow')}<div class="hstack">${tok('space', 'Spacing', '8')}${tok('radius', 'Corners', '12')}</div>${tok('shadow', 'Shadow', '0 8px 24px #0002')}
  ${sec('Keep in step')}<div class="vstack">${button('gallery:Collected 4 colours and 2 text styles from the frames', 'Collect from frames', 'layers')}${button('gallery:Now following the styles of “Marketing site”', 'Use another canvas’s styles', 'link')}${button('gallery:Added a page of swatches and text styles', 'Show styles as frames', 'frame')}</div>
  <details><summary>Advanced</summary><label class="label">Shared code for every frame<textarea class="field" rows="4" data-css>:root { --brand: #e2793d; }</textarea></label></details>`;
};

const baseComments = commentsPane;
commentsPane = function () {
  let html = baseComments();
  const f = S.filter || 'all';
  const fid = S.sel?.frame || S.inside;
  const chips = [['all', 'All'], ['frame', 'This frame'], ['mine', 'Mine'], ['ai', 'By AI']].map(([k, l]) => `<button type="button" class="fchip ${f === k ? 'on' : ''}" data-act="filter:${k}" aria-pressed="${f === k}">${l}</button>`).join('');
  if (D.comments.length) html = after(html, '</div>', '');
  if (f !== 'all') {
    const keep = (c) => (f === 'frame' ? c.frame === fid : f === 'mine' ? c.msgs[0].by !== 'Antigravity' : c.msgs.some((m) => m.by === 'Antigravity'));
    D.comments.filter((c) => !keep(c)).forEach((c) => { html = html.replace(new RegExp(`<div class="card thcard[^>]*data-act="goto:${c.id}"`), (m) => m.replace('class="card', 'hidden class="card')); });
  }
  const at = html.indexOf('data-act="show:open"'); const seg = html.lastIndexOf('<div class="seg">', at);
  return seg < 0 ? html : html.slice(0, seg) + `<div class="fchips">${chips}</div>` + html.slice(seg);
};

const baseAi = aiBlock;
aiBlock = function () {
  if (S.aiOff) return `<div class="card aicard"><b><span class="dot off"></span>No AI is connected</b><div class="hint">Tell your AI this:</div><div class="hstack"><code class="cmd">Subscribe to the comments of canvas ${esc(S.title || 'Sign in flow')}</code>${ibtn('say:Copied', 'copy', 'Copy')}</div>${button('aiconnect:on', 'Connect an AI', 'sparkle')}</div>`;
  const team = D.comments.some((c) => !c.done && c.msgs.some((m) => m.text.includes('@Nhóm thiết kế')));
  return baseAi().replace('<div class="card aicard"><b>', '<div class="card aicard"><button type="button" class="aiclose" data-act="aiconnect:off" aria-label="Disconnect the AI" title="Disconnect">×</button><b>').replace('<div class="seg">', `${team ? '<div class="hint">Nhóm thiết kế: not sent yet. It goes with “Send to AI”.</div>' : ''}<div class="seg">`);
};
const baseMessage = messageHtml;
messageHtml = function (c, m, i) {
  let html = baseMessage(c, m, i);
  const long = m.text.length > 220 || m.text.split('\n').length > 6;
  const key = `${c.id}-${i}`;
  if (long) html = html.replace('class="words', `class="words ${S.open?.[key] ? '' : 'long'}`) + `<button type="button" class="link" data-act="more-thread:${key}">${S.open?.[key] ? 'Show less' : 'Show more'}</button>`;
  return html.replace(/<span class="pic"[^>]*>(<svg[\s\S]*?<\/svg>)/g, (all, svg) => `<span class="pic" role="button" tabindex="0" aria-label="Open the picture" data-act="lightbox:${esc(svg)}">${svg}`);
};

// ---- the plane: code view, try it, map switch, marks, box selection, resizing a frame ---
const basePlane = planeHtml;
planeHtml = function () {
  if (S.code) {
    const f = selFrame() || D.frames[0];
    const src = f ? f.els.map((e) => `<div class="${e.type.toLowerCase()}">${esc(e.text || '')}</div>`).join('\n') : '';
    const seg = (k, l) => `<button type="button" class="btn ${S.code === k ? 'on' : 'ghost'}" data-act="codeview:${k}">${l}</button>`;
    return `<div class="plane codeview"><div class="codebar"><b>${esc(f?.name || '')}</b><div class="switch">${seg('split', 'Split')}${seg('code', 'Code')}</div><span style="flex:1"></span>${button('codesave', 'Save', 'check', 'primary')}${button('code', 'Back to the canvas', 'close')}</div><div class="codebody"><textarea class="field" spellcheck="false" aria-label="Code">${esc(src)}</textarea>${S.code === 'split' && f ? `<div class="codeprev"><div class="frame" style="position:relative;width:${f.w}px;height:${f.h}px;zoom:.72">${frameBody(f)}</div></div>` : ''}</div></div>`;
  }
  let html = basePlane();
  // only while a comment sits on the plane, and after the frames so it is never taken for one
  if (S.draft?.frame === 'plane' || D.comments.some((c) => c.frame === 'plane')) html = before(html, '</div><div id="overlay">', `<div data-fr="plane" style="position:absolute;left:${S.pan.x}px;top:${S.pan.y}px;width:${1000 * S.zoom}px;height:${1000 * S.zoom}px;pointer-events:none"></div>`);
  html = html.replace(/(<button[^>]*data-act="fit"[\s\S]*?<\/button>)/, `$1${ibtn('map', 'map', 'Map (M)', !S.nomap)}`);
  if (S.nomap) html = html.replace('class="minimap', 'hidden class="minimap');
  const marks = (D.marks || []).map((m) => `<span class="markbar" style="left:${m.x * S.zoom + S.pan.x}px;top:${m.y * S.zoom + S.pan.y - 24}px">${m.kind === 'note' ? ['', 'green', 'blue', 'pink', 'purple', 'grey'].map((t, i) => `<button type="button" class="tone t${i}" data-act="tone:${m.id},${t}" aria-label="Note colour ${i + 1}"></button>`).join('') : ''}<button type="button" data-act="delmark:${m.id}" aria-label="Delete ${m.kind}">×</button></span>`).join('') + (D.marks || []).map((m) => `<div class="mark ${m.kind} ${m.tone || ''}" data-mk="${m.id}" style="left:${m.x * S.zoom + S.pan.x}px;top:${m.y * S.zoom + S.pan.y}px" ${m.kind === 'arrow' ? '' : `contenteditable="true" data-mark-id="${m.id}" data-empty="${m.kind === 'comment' ? 'Write a comment…' : m.kind === 'note' ? 'Note' : 'Text'}"`}>${m.kind === 'arrow' ? `${icon('arrow', 56)}<span class="alabel" contenteditable="true" data-mark-id="${m.id}" data-empty="Label">${esc(m.text || '')}</span>` : esc(m.text || '')}</div>`).join('');
  html = before(html, '<div id="overlay">', `<div id="marks">${marks}</div>`);
  if (S.try) html = after(html, 'id="plane">', `<div class="float trying">${icon('play', 14)}<span>Trying “${esc(frameById(S.try)?.name || '')}”</span>${button('try', 'Stop', '', 'ghost')}</div>`);
  return html;
};

const guide = (axis, at) => { const g = document.createElement('div'); g.className = `snapline ${axis}`; g.style[axis === 'v' ? 'left' : 'top'] = (at * S.zoom + (axis === 'v' ? S.pan.x : S.pan.y)) + 'px'; planeEl().appendChild(g); };
function snapTo(f, size) {
  document.querySelectorAll('.snapline').forEach((n) => n.remove());
  const near = 6 / S.zoom; const others = D.frames.filter((o) => o !== f && !(S.picked || []).includes(o.id));
  const axis = (start, len, key, dim, from, to, name) => {
    for (const o of others) for (const line of [o[key], o[key] + o[dim], o[key] + o[dim] / 2]) {
      if (size) {
        if (size[from] && Math.abs(f[key] - line) < near) { f[dim] += f[key] - line; f[key] = line; return guide(name, line); }
        if (size[to] && Math.abs(f[key] + f[dim] - line) < near) { f[dim] = line - f[key]; return guide(name, line); }
      } else for (const off of [0, f[dim] / 2, f[dim]]) if (Math.abs(f[key] + off - line) < near) { f[key] = Math.round(line - off); return guide(name, line); }
    }
  };
  axis(f.x, f.w, 'x', 'w', 'left', 'right', 'v'); axis(f.y, f.h, 'y', 'h', 'top', 'bottom', 'h');
}
document.addEventListener('pointermove', () => { if (down?.kind === 'frame' && down.moved) { const f = frameById(down.frame); if (f) { snapTo(f); applyView(); } } });
document.addEventListener('pointerup', () => document.querySelectorAll('.snapline').forEach((n) => n.remove()));
let drag = null;
document.addEventListener('pointerdown', (ev) => {
  const p = planeEl(); if (!p || S.present != null || S.code || ev.button !== 0) return;
  const local = () => { const r = p.getBoundingClientRect(); return { x: ev.clientX - r.left, y: ev.clientY - r.top }; };
  const grip = ev.target.closest('.fgrip');
  if (grip) { ev.stopImmediatePropagation(); ev.preventDefault(); const f = selFrame(); past.push(JSON.stringify(D)); drag = { kind: 'size', f, d: grip.dataset.grip, x: ev.clientX, y: ev.clientY, w: f.w, h: f.h, fx: f.x, fy: f.y }; return; }
  const on = ev.target.closest('[data-fr]');
  if (ev.shiftKey && on && !S.inside) { ev.stopImmediatePropagation(); ev.preventDefault(); const id = on.dataset.fr; const set = new Set([...(S.picked || []), ...(S.sel && !S.sel.el ? [S.sel.frame] : [])]); if (set.has(id)) set.delete(id); else set.add(id); S.picked = [...set]; S.sel = set.size ? { frame: [...set][0] } : null; render(); return; }
  if (on && !(S.picked || []).includes(on.dataset.fr)) S.picked = [];
  if (on && (S.picked || []).length > 1 && S.tool === 'Select' && !S.inside && !S.space) { ev.stopImmediatePropagation(); ev.preventDefault(); drag = { kind: 'many', x: ev.clientX, y: ev.clientY, at: S.picked.map((id) => { const f = frameById(id); return { f, x: f.x, y: f.y }; }) }; past.push(JSON.stringify(D)); return; }
  const bare = ev.target === p || ev.target.id === 'stage';
  if (!bare || !p.contains(ev.target)) return;
  // the click ends any typing on the plane
  if (document.activeElement?.closest?.('.mark')) document.activeElement.blur();
  const at = local(); const world = { x: (at.x - S.pan.x) / S.zoom, y: (at.y - S.pan.y) / S.zoom };
  if (['Note', 'Arrow', 'Text'].includes(S.tool)) { ev.stopImmediatePropagation(); ev.preventDefault(); const id = uid(); const kind = S.tool.toLowerCase(); change(() => { D.marks = [...(D.marks || []), { id, kind, ...world }]; }); S.tool = 'Select'; render(); if (kind !== 'arrow') document.addEventListener('pointerup', () => setTimeout(() => document.querySelector(`[data-mark-id="${id}"]`)?.focus(), 30), { once: true }); return; }
  if (S.tool === 'Comment') { ev.stopImmediatePropagation(); ev.preventDefault(); startDraft('plane', { x: world.x / 1000, y: world.y / 1000 }); render(); return; }
  if (S.tool === 'Select' && !S.space && !S.inside && D.frames.length) { ev.stopImmediatePropagation(); ev.preventDefault(); const m = document.createElement('div'); m.className = 'marquee'; p.appendChild(m); drag = { kind: 'box', p, m, a: at, b: at }; }
}, true);
document.addEventListener('pointermove', (ev) => {
  if (!drag) return;
  if (drag.kind === 'many') { drag.at.forEach((o) => { o.f.x = Math.round(o.x + (ev.clientX - drag.x) / S.zoom); o.f.y = Math.round(o.y + (ev.clientY - drag.y) / S.zoom); }); applyView(); return; }
  if (drag.kind === 'size') {
    const { f, d } = drag; const dx = Math.round((ev.clientX - drag.x) / S.zoom); const dy = Math.round((ev.clientY - drag.y) / S.zoom);
    if (d.includes('e')) f.w = Math.max(200, drag.w + dx);
    if (d.includes('w')) { f.w = Math.max(200, drag.w - dx); f.x = drag.fx + drag.w - f.w; }
    if (d.includes('s')) f.h = Math.max(200, drag.h + dy);
    if (d.includes('n')) { f.h = Math.max(200, drag.h - dy); f.y = drag.fy + drag.h - f.h; }
    snapTo(f, { left: d.includes('w'), right: d.includes('e'), top: d.includes('n'), bottom: d.includes('s') });
    applyView(); return;
  }
  const r = drag.p.getBoundingClientRect(); drag.b = { x: ev.clientX - r.left, y: ev.clientY - r.top };
  Object.assign(drag.m.style, { left: Math.min(drag.a.x, drag.b.x) + 'px', top: Math.min(drag.a.y, drag.b.y) + 'px', width: Math.abs(drag.b.x - drag.a.x) + 'px', height: Math.abs(drag.b.y - drag.a.y) + 'px' });
});
document.addEventListener('pointerup', () => {
  if (!drag) return;
  const d = drag; drag = null;
  if (d.kind === 'size' || d.kind === 'many') { render(); return; }
  d.m.remove();
  // a plain click on the empty plane closes what is open, as before
  if (Math.abs(d.b.x - d.a.x) + Math.abs(d.b.y - d.a.y) < 5) { S.thread = null; S.menu = null; S.insert = false; S.sel = null; S.more = []; S.picked = []; S.showRight = false; S.tab = 'Properties'; render(); return; }
  const x1 = Math.min(d.a.x, d.b.x); const x2 = Math.max(d.a.x, d.b.x); const y1 = Math.min(d.a.y, d.b.y); const y2 = Math.max(d.a.y, d.b.y);
  const hit = D.frames.filter((f) => { const x = f.x * S.zoom + S.pan.x; const y = f.y * S.zoom + S.pan.y; return x < x2 && x + f.w * S.zoom > x1 && y < y2 && y + f.h * S.zoom > y1; });
  S.sel = x2 - x1 > 4 && hit.length ? { frame: hit[0].id } : null; S.more = []; S.picked = hit.map((f) => f.id);
  if (hit.length > 1) toast(`${hit.length} frames selected`);
  render();
});
// what is typed in a mark on the plane stays
document.addEventListener('input', (ev) => { const m = (D.marks || []).find((x) => x.id === ev.target.dataset?.markId); if (m) m.text = ev.target.textContent; });
// the map takes its own clicks, so the plane does not start a drag under it
document.addEventListener('pointerdown', (ev) => { if (ev.target.closest?.('.minimap')) ev.stopImmediatePropagation(); }, true);
// a click on the map brings that spot to the middle
document.addEventListener('click', (ev) => {
  const map = ev.target.closest('.minimap'); if (!map || !D.frames.length) return;
  const r = map.getBoundingClientRect(); const p = planeEl();
  const x0 = Math.min(...D.frames.map((f) => f.x)); const x1 = Math.max(...D.frames.map((f) => f.x + f.w));
  const y0 = Math.min(...D.frames.map((f) => f.y)); const y1 = Math.max(...D.frames.map((f) => f.y + f.h));
  const wx = x0 + (ev.clientX - r.left) / r.width * (x1 - x0); const wy = y0 + (ev.clientY - r.top) / r.height * (y1 - y0);
  S.pan = { x: p.clientWidth / 2 - wx * S.zoom, y: p.clientHeight / 2 - wy * S.zoom }; applyView();
});

document.addEventListener('input', (ev) => {
  if (!ev.target.matches?.('.codebody textarea')) return;
  const prev = document.querySelector('.codeprev'); if (!prev) return;
  const lines = ev.target.value.split('\n'); const f = JSON.parse(JSON.stringify(selFrame() || D.frames[0]));
  f.els.forEach((e, i) => { const m = lines[i]?.match(/>([^<]*)</); if (m && e.text !== undefined) e.text = m[1]; });
  prev.querySelector('.frame').innerHTML = frameBody(f);
});

// changing a size keeps a running part moving, by drag or by number
document.addEventListener('pointerdown', (ev) => { if (ev.target.dataset?.resize) keepMoving = true; }, true);
window.addEventListener('pointerup', () => { if (keepMoving) setTimeout(() => { keepMoving = false; }, 0); });
document.addEventListener('change', (ev) => { if (['w', 'h', 'fw', 'fh'].includes(ev.target.dataset?.field)) { keepMoving = true; setTimeout(() => { keepMoving = false; }, 0); } }, true);

// ---- fields, files, suggestions ----------------------------------------------------------
document.addEventListener('change', (ev) => {
  const t = ev.target; const d = t.dataset;
  if (d.ppage !== undefined) act('ppage:' + t.value);
  else if (d.fmt) { keepMoving = true; act(`fmt:${d.fmt}=${t.value}`); keepMoving = false; }
  else if (d.gap !== undefined) { change(() => { selFrame().gap = Math.max(0, Math.min(64, +t.value || 14)); }); render(); }
  else if (d.token) act(`token:${d.token}=${t.value}`);
  else if (d.canvasname !== undefined) { if (t.value.trim()) S.title = t.value.trim(); }
  else if (d.preset !== undefined) { const [w, h] = t.value.split('x').map(Number); if (w) { change(() => { Object.assign(selFrame(), { w, h }); }); render(); } }
  else if (d.pagename !== undefined) { if (t.value.trim()) S.pages = S.pages.map((p, i) => (i === +d.pagename ? t.value.trim() : p)); S.pageEdit = null; render(); }
});
document.addEventListener('dblclick', (ev) => {
  const row = ev.target.closest('[data-act^="page:"]'); if (!row) return;
  const i = +row.dataset.act.split(':')[1];
  S.dialog = { title: 'Page name', label: 'Page name', text: '', page: i, yes: 'Delete page', no: 'Close', run: () => act('pagedel:' + i) };
  render();
  const actions = document.querySelector('.dialog .actions');
  if (actions && S.pages.length === 1) { actions.querySelectorAll('button').forEach((b) => { if (b.textContent.includes('Delete page')) b.disabled = true; }); actions.insertAdjacentHTML('beforebegin', '<div class="hint">A canvas keeps at least one page.</div>'); }
  if (actions) actions.insertAdjacentHTML('beforebegin', `<input class="field" data-pagename="${i}" aria-label="Page name" value="${esc(S.pages[i])}">`);
});
const addPicture = (ta, name) => { const key = ta.dataset.reply || 'draft'; S.files[key] = [...(S.files[key] || []), { name }]; render(); };
document.addEventListener('paste', (ev) => { const ta = ev.target.closest?.('textarea[data-draft],textarea[data-reply]'); const f = ev.clipboardData?.files?.[0]; if (ta && f) { ev.preventDefault(); addPicture(ta, f.name || 'picture.png'); } });
document.addEventListener('dragover', (ev) => ev.preventDefault());
document.addEventListener('drop', (ev) => {
  ev.preventDefault(); const f = ev.dataTransfer?.files?.[0]; if (!f) return;
  const ta = ev.target.closest?.('textarea[data-draft],textarea[data-reply]');
  if (ta) addPicture(ta, f.name); else if (ev.target.closest('#plane')) act('fromfile:' + f.name);
});
const LINKS = { '[[': ['Product brief', 'Design notes'], '#': ['KAN-142 Sign in flow', 'KAN-157 Weekly report'] };
document.addEventListener('input', (ev) => {
  const t = ev.target; if (!t.matches?.('textarea[data-draft],textarea[data-reply]')) return;
  t.parentElement.querySelector('.links')?.remove();
  const m = t.value.slice(0, t.selectionStart).match(/(\[\[|#)([^\s\]#[]*)$/); if (!m) return;
  const list = LINKS[m[1]].filter((x) => x.toLowerCase().includes(m[2].toLowerCase())); if (!list.length) return;
  const box = document.createElement('div'); box.className = 'mentions links';
  box.innerHTML = list.map((x) => `<button type="button">${x}</button>`).join('');
  box.addEventListener('pointerdown', (e) => { e.preventDefault(); const b = e.target.closest('button'); if (!b) return; const at = t.selectionStart - m[0].length; const put = m[1] === '[[' ? `[[${b.textContent}]] ` : `#${b.textContent.split(' ')[0]} `; t.value = t.value.slice(0, at) + put + t.value.slice(t.selectionStart); box.remove(); t.dispatchEvent(new Event('input', { bubbles: true })); });
  t.after(box);
});

document.addEventListener('input', (ev) => {
  if (ev.target.dataset?.fsearch === undefined) return;
  const menu = ev.target.closest('.menu') || ev.target.parentElement;
  menu.querySelector('.nomatch')?.remove();
  if (![...menu.querySelectorAll('.frow')].some((r) => r.offsetParent)) ev.target.insertAdjacentHTML('afterend', '<div class="mi nomatch">No frame has that name.</div>');
});
// the frame search takes the keys as soon as it opens
new MutationObserver(() => { const m = document.querySelector('#app .menu'); if (m) { const r = m.getBoundingClientRect(); if (r.bottom > window.innerHeight - 8 && m.style.position === 'fixed') { m.style.maxHeight = window.innerHeight - 16 + 'px'; m.style.top = Math.max(8, window.innerHeight - 8 - m.offsetHeight) + 'px'; } } const f = document.querySelector('.menu [data-fsearch]'); if (f && !f.dataset.seen) { f.dataset.seen = '1'; f.focus(); } }).observe(document.getElementById('app'), { childList: true, subtree: true });
document.addEventListener('click', (ev) => {
  const el = S.present != null && !S.pmark && ev.target.closest('.presentwrap [data-el]'); if (!el) return;
  const e = D.frames[S.present].els.find((y) => y.id === el.dataset.el);
  if (e?.link && !frameById(e.link)) { toast('The frame this pointed to was deleted'); render(); }
});

let dragRow = null;
document.addEventListener('dragstart', (ev) => { const r = ev.target.closest?.('.frow'); if (!r) return; dragRow = r.dataset.act.split(':')[1]; ev.dataTransfer.setData('text/plain', dragRow); });
document.addEventListener('drop', (ev) => {
  const r = ev.target.closest?.('.frow'); if (!r || !dragRow) return;
  const to = r.dataset.act.split(':')[1]; const from = D.frames.findIndex((f) => f.id === dragRow); const at = D.frames.findIndex((f) => f.id === to); dragRow = null;
  if (from >= 0 && at >= 0 && from !== at) { change(() => { const [f] = D.frames.splice(from, 1); D.frames.splice(at, 0, f); }); render(); }
});

// ---- draw on a picture --------------------------------------------------------------
let stroke = null;
const fracOf = (n, ev) => { const r = n.getBoundingClientRect(); return [(ev.clientX - r.left) / r.width, (ev.clientY - r.top) / r.height].map((v) => Math.round(Math.max(0, Math.min(1, v)) * 1000) / 1000); };
document.addEventListener('pointerdown', (ev) => {
  const n = S.drawing && ev.target.closest?.(`#stage [data-el="${S.drawing}"]`); if (!n) return;
  ev.stopImmediatePropagation(); ev.preventDefault(); stroke = { n, pts: [fracOf(n, ev)] };
}, true);
document.addEventListener('pointermove', (ev) => { if (stroke) stroke.pts.push(fracOf(stroke.n, ev)); });
document.addEventListener('pointerup', () => {
  if (!stroke) return;
  const s_ = stroke; stroke = null;
  change(() => { const e = D.frames.flatMap((f) => f.els).find((y) => y.id === S.drawing); e.strokes = [...(e.strokes || []), s_.pts]; }); render();
});

// ---- keys ------------------------------------------------------------------------------
// typing in a mark on the plane is typing: no shortcut takes its letters or spaces
document.addEventListener('keydown', (ev) => {
  if (!ev.target.closest?.('.mark[contenteditable], .alabel, .pfill')) return;
  if (ev.key === 'Escape') ev.target.blur();
  ev.stopImmediatePropagation();
}, true);
document.addEventListener('keydown', (ev) => {
  if (ev.isComposing || ev.target.closest('input,textarea,select,.edit,[contenteditable="true"]') || ev.ctrlKey || ev.metaKey || ev.altKey) return;
  const k = ev.key.toLowerCase(); const stop = () => { ev.preventDefault(); ev.stopImmediatePropagation(); };
  if (S.light && ev.key === 'Escape') { stop(); S.light = null; render(); return; }
  if (S.try && ev.key === 'Escape') { stop(); S.try = null; render(); return; }
  if (S.code && ev.key === 'Escape') { stop(); S.code = null; render(); return; }
  if (S.dialog) return;
  // a narrow window only reads: Escape closes the comments and never opens the editor
  if (window.innerWidth < 600 && ev.key === 'Escape' && S.present != null && !S.draft) { stop(); S.pc = false; render(); return; }
  if (ev.key === '?') { stop(); act('keys'); return; }
  if (S.present != null) {
    if ((ev.key === ' ' && !ev.target.closest('button')) || ev.key === 'PageDown' || ev.key === 'ArrowDown') { stop(); act('next'); render(); } else if (ev.key === 'PageUp' || ev.key === 'ArrowUp') { stop(); act('prev'); render(); } else if (k === 'g') { stop(); act('pall'); render(); } else if (k === '0') { stop(); S.pz = null; S.pfit = null; render(); }
    return;
  }
  if (k === 'm') { stop(); act('map'); return; }
  if (k === 'e' && D.frames.length) { stop(); act('code'); return; }
  if (k === 'i' && D.frames.length) { stop(); act('try'); return; }
  if (ev.key === 'Tab' && S.sel && !S.sel.el && D.frames.length > 1) { stop(); const i = D.frames.findIndex((f) => f.id === S.sel.frame); act('pick:' + D.frames[(i + (ev.shiftKey ? D.frames.length - 1 : 1)) % D.frames.length].id); render(); return; }
  if ((ev.key === 'Delete' || ev.key === 'Backspace') && (S.picked || []).length > 1 && !S.inside) {
    stop(); const gone = S.picked; change(() => { D.deleted.unshift(...D.frames.filter((f) => gone.includes(f.id))); D.frames = D.frames.filter((f) => !gone.includes(f.id)); }); S.picked = []; S.sel = null; toast(`${gone.length} frames deleted`); render(); return;
  }
  if (ev.key.startsWith('Arrow') && S.sel && !S.sel.el && !S.inside) {
    stop(); const step = ev.shiftKey ? 10 : 1;
    change(() => { const ids = (S.picked || []).length > 1 ? S.picked : [S.sel.frame]; ids.map(frameById).forEach((f) => { if (ev.key === 'ArrowLeft') f.x -= step; if (ev.key === 'ArrowRight') f.x += step; if (ev.key === 'ArrowUp') f.y -= step; if (ev.key === 'ArrowDown') f.y += step; }); });
    applyView();
  }
}, true);

// while presenting, the top bar fades after three quiet seconds; the pointer brings it back
let quiet;
const wake = () => { document.querySelector('.presentwrap')?.classList.remove('idle'); clearTimeout(quiet); quiet = setTimeout(() => document.querySelector('.presentwrap')?.classList.add('idle'), 3000); };
document.addEventListener('pointermove', wake); document.addEventListener('keydown', wake);

function narrow() { document.getElementById('app').classList.toggle('phoneview', window.innerWidth < 600); }
window.addEventListener('resize', narrow); narrow();
if (window.innerWidth < 600 && D.frames.length) act('present');
// nothing to read yet: say so, and offer no editor
const emptyNarrow = () => { const app = document.getElementById('app'); if (window.innerWidth < 600 && !D.frames.length) app.innerHTML = '<div class="nothing"><b>This canvas is empty</b><span>Open it on a computer to add frames.</span></div>'; };
const shown = render;
render = function () { shown(); emptyNarrow(); }; // eslint-disable-line no-func-assign

// the frame that is selected gets a handle at its corner; the elements drawn on it take the size picked
const baseApply = applyView;
applyView = function () { // eslint-disable-line no-func-assign
  const patch = document.querySelector('#stage [data-fr="plane"]');
  if (patch) Object.assign(patch.style, { left: S.pan.x + 'px', top: S.pan.y + 'px', width: 1000 * S.zoom + 'px', height: 1000 * S.zoom + 'px' });
  baseApply();
};
const baseRender = render;
render = function () { // eslint-disable-line no-func-assign
  const writing = document.activeElement?.dataset?.markId;
  baseRender();
  const again = writing && document.querySelector(`[data-mark-id="${writing}"]`);
  if (again) { again.focus(); const sel = window.getSelection(); sel.selectAllChildren(again); sel.collapseToEnd(); }
  D?.frames.forEach((f) => f.els.forEach((e) => {
    if (!e.weight && !e.align && !e.font && !e.ink && !e.edge && !e.lh && !e.mg && !e.clear && !e.hide) return;
    document.querySelectorAll(`[data-el="${e.id}"]`).forEach((n) => { if (e.weight) n.style.fontWeight = e.weight; if (e.align) n.style.textAlign = e.align; if (e.font) n.style.fontFamily = e.font; if (e.ink) n.style.color = e.ink; if (e.edge) n.style.border = `1.5px solid ${e.edge}`; if (e.lh) n.style.lineHeight = e.lh + 'px'; if (e.mg) n.style.margin = e.mg + 'px'; if (e.clear) n.style.opacity = 1 - e.clear / 100; if (e.hide === 'yes') n.style.opacity = 0.15; });
  }));
  const fr = S.sel && !S.sel.el && !S.inside && document.querySelector(`#stage [data-fr="${S.sel.frame}"]`);
  if (fr) fr.insertAdjacentHTML('beforeend', ['nw', 'n', 'ne', 'w', 'e', 'sw', 's', 'se'].map((d) => `<i class="fgrip ${d}" data-grip="${d}" title="Drag to resize the frame" aria-label="Resize frame ${d}"></i>`).join(''));
  if (S.try) document.querySelector(`#stage [data-wrap="${S.try}"]`)?.classList.add('running');
  // a frame being tried takes typing, as its page would
  if (S.try) document.querySelectorAll(`#stage [data-wrap="${S.try}"] [data-el] span[style*="height:48px"]`).forEach((n) => { n.contentEditable = 'true'; n.classList.add('pfill'); n.setAttribute('aria-label', 'Type here'); });
  narrow();
  D?.frames.forEach((f) => f.els.forEach((e) => { if (!e.strokes) return; document.querySelectorAll(`[data-el="${e.id}"]`).forEach((n) => { n.style.position = n.style.position || 'relative'; n.insertAdjacentHTML('beforeend', `<svg class="pdraw" viewBox="0 0 1 1" preserveAspectRatio="none">${e.strokes.map((p) => `<polyline points="${p.map((q) => q.join(',')).join(' ')}"/>`).join('')}</svg>`); }); }));
  if (S.present != null && !S.pmark) document.querySelectorAll('.presentwrap [data-el] span[style*="height:48px"]').forEach((n) => { n.contentEditable = 'true'; n.classList.add('pfill'); n.setAttribute('aria-label', 'Type here'); });
  (S.picked || []).forEach((id) => document.querySelector(`#stage [data-fr="${id}"]`)?.classList.add('picked'));
  const title = document.querySelector('.bar .title');
  if (title && S.present == null) { title.textContent = S.title || 'Sign in flow'; title.dataset.act = 'canvasname'; title.setAttribute('role', 'button'); title.setAttribute('title', 'Rename the canvas'); }
};
render();

// Rename a frame where its name is: double click the label, or F2.
const renameFrame = (id) => { if (!frameById(id)) return; S.sel = { frame: id }; S.tab = 'Properties'; render(); const i = document.querySelector('[data-fname]'); i?.focus(); i?.select(); };
// The first press redraws the label, so two quick presses are counted here instead of waiting for dblclick.
let named = { id: null, at: 0 };
document.addEventListener('pointerdown', (ev) => {
  const id = ev.target.closest?.('[data-title]')?.dataset.title; if (!id || ev.button !== 0) return;
  if (named.id === id && ev.timeStamp - named.at < 450) document.addEventListener('pointerup', () => setTimeout(() => renameFrame(id), 0), { once: true });
  named = { id, at: ev.timeStamp };
}, true);
document.addEventListener('keydown', (ev) => { if (ev.key === 'F2' && S.present == null && S.sel?.frame) { ev.preventDefault(); renameFrame(S.sel.frame); } });
// The hover hint of Undo and Redo says their keys; the accessible name stays the plain word.
const topBarBare = topBar;
topBar = (...a) => topBarBare(...a).replace('title="Undo"', 'title="Undo · Ctrl Z"').replace('title="Redo"', 'title="Redo · Ctrl Shift Z"');
