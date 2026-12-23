// What today's Canvas can do and prototype.js did not: added on top of it, one block per group.
// prototype.py inlines this file after prototype.js, in the same script.
/* global S, D, act:writable, guard:writable, render, change, toast, button, icon, esc, sec, frameById, elById, selEl, selFrame, frameBody, planeEl,
   presentHtml:writable, topBar:writable, propertiesPane:writable, stylesPane:writable, commentsPane:writable, popMenu:writable, planeHtml:writable,
   dialog:writable, messageHtml:writable, aiBlock, sendToAi, openThread, applyView, fit, rectIn, make, uid, byHand, signInFrame */

const after = (html, mark, extra) => { const i = html.indexOf(mark); return i < 0 ? html : html.slice(0, i + mark.length) + extra + html.slice(i + mark.length); };
const before = (html, mark, extra) => { const i = html.indexOf(mark); return i < 0 ? html : html.slice(0, i) + extra + html.slice(i); };
const mi = (a, label, ic, key = '', danger = false) => `<button type="button" class="mi ${danger ? 'danger' : ''}" data-act="${a}">${icon(ic, 15)}<span>${label}</span><span class="k">${key}</span></button>`;
const ibtn = (a, ic, label, on) => `<button type="button" class="btn ghost icon ${on ? 'on' : ''}" data-act="${a}" title="${label}" aria-label="${label}">${icon(ic, 16)}</button>`;

const SHORTCUTS = [['V H B T N A C', 'Tools'], ['/', 'Insert'], ['Space', 'Move the plane'], ['0 · 1 · 2', 'Fit, 100%, selection'], ['F', 'Focus'], ['M', 'Map'], ['E', 'Code view'],
  ['I', 'Try it'], ['Tab', 'Next frame'], ['P', 'Present'], ['G', 'All frames (Present)'], ['← → Space PgUp PgDn', 'Previous, next (Present)'], ['Ctrl Z · Y', 'Undo, redo'], ['?', 'This list']];

// ---- which running parts survive a hand edit ------------------------------------
// Colour and size keep the movement, as the app does today; words, moving and adding ask first.
let keepMoving = false;
const baseGuard = guard;
guard = function (run, fid) {
  const f = frameById(fid || S.sel?.frame || S.inside);
  if (keepMoving) { run(); byHand(f?.id); render(); return; }
  const before_ = selEl();
  // only a change to the running part itself, or one that rearranges the frame, asks
  if (before_ && !before_.moving && f?.els.some((x) => x.moving) && S.asking === 'words') { run(); byHand(f.id); render(); return; }
  baseGuard(run, fid);
};

const baseAct = act;
act = function (a) {
  const [name, ...rest] = a.split(':'); const arg = rest.join(':');
  const done = () => render();
  switch (name) {
    case 'tool':
      if (arg === 'Note' || arg === 'Arrow') { S.tool = arg; S.insert = false; return done(); }
      baseAct(a); return;
    case 'colour': case 'style': case 'num': keepMoving = true; baseAct(a); keepMoving = false; return;
    case 'aimode': {
      baseAct(a);
      if (arg === 'once') { const list = D.comments.filter((c) => c.ai === 'waiting' && !c.done); if (list.length) { sendToAi(list); toast(`Sent ${list.length} to AI`); } }
      return done();
    }
    case 'aiconnect': S.aiOff = arg === 'off'; return done();
    case 'keys': S.dialog = { title: 'Keyboard shortcuts', label: 'Keyboard shortcuts', text: '', keys: true, yes: 'Close', run: () => {} }; S.menu = null; return done();
    case 'more': S.menu = S.menu?.kind === 'more' ? null : { kind: 'more' }; return done();
    case 'download': toast(`Preparing the ${arg} file. The app saves it to your computer.`); S.menu = null; return done();
    case 'say': toast(arg); S.menu = null; return done();
    case 'code': S.code = S.code ? null : 'split'; S.menu = null; return done();
    case 'codeview': S.code = arg; return done();
    case 'try': S.try = S.try ? null : (S.sel?.frame || S.inside || D.frames[0]?.id); S.menu = null; return done();
    case 'map': S.nomap = !S.nomap; return done();
    case 'rename': S.sel = { frame: S.sel.frame }; S.showRight = true; S.noRight = false; S.tab = 'Properties'; S.menu = null; render(); document.querySelector('[data-fname]')?.select(); return;
    case 'fitheight': { const f = selFrame(); change(() => { f.h = Math.max(200, f.els.reduce((n, e) => n + (e.h || 40) + (f.gap || 14), 68)); }); S.menu = null; return done(); }
    case 'fromfile': change(() => { const f = signInFrame(Math.max(0, ...D.frames.map((x) => x.x + x.w)) + 50, D.frames[0]?.y ?? 60); f.name = arg; D.frames.push(f); }); toast(`Added “${arg}” as a new frame`); S.menu = null; S.insert = false; return done();
    case 'pagemenu': S.pageEdit = S.pageEdit === +arg ? null : +arg; return done();
    case 'pagedel': if (S.pages.length > 1) { S.pages = S.pages.filter((_, i) => i !== +arg); S.page = 0; toast('Page deleted'); } S.pageEdit = null; return done();
    case 'filter': S.filter = arg; return done();
    case 'show': S.filter = 'all'; baseAct(a); return;
    case 'more-thread': S.open = { ...S.open, [arg]: !S.open?.[arg] }; return done();
    case 'lightbox': S.light = arg || null; return done();
    case 'gallery': toast(arg); return done();
    case 'token': change(() => { D.tokens = { ...D.tokens, [arg.split('=')[0]]: arg.split('=')[1] }; }); return done();
    case 'newcomp': change(() => { D.components = [...(D.components || []), { type: 'Container', text: `Component ${(D.components || []).length + 1}`, w: 280, h: 80, colour: '#1c2620', radius: 12 }]; }); return done();
    case 'fmt': { const [k, v] = arg.split('='); keepMoving = true; guard(() => change(() => { elById(S.sel.frame, S.sel.el)[k] = Number.isNaN(+v) ? v : +v; })); keepMoving = false; return; }
    case 'edge': baseAct(arg); return;
    case 'ppage': S.page = +arg; if (+arg) toast('The prototype shows frames on the first page only.'); return done();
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
  html = before(html, '<div class="stepper">', pages);
  if (S.pc) {
    const resolved = D.comments.filter((c) => c.frame === f.id && c.done);
    const head = `${aiBlock()}<div class="seg"><button type="button" class="${S.pshow !== 'resolved' ? 'on' : ''}" data-act="pshow:open">Open</button><button type="button" class="${S.pshow === 'resolved' ? 'on' : ''}" data-act="pshow:resolved">Resolved</button></div>`;
    html = after(html, '<div class="pcoms">', head + (S.pshow === 'resolved' ? resolved.map((c) => `<div class="card"><div class="msg"><div class="words">${esc(c.msgs[0].text)}</div></div>${button('reopen:' + c.id, 'Reopen')}</div>`).join('') || '<div class="hint">Nothing resolved yet.</div>' : ''));
  }
  const edges = `${S.present > 0 ? `<button type="button" class="edgebtn left" data-act="edge:prev" aria-label="Previous">${icon('chevron-left', 22)}</button>` : ''}${S.present < D.frames.length - 1 ? `<button type="button" class="edgebtn right" data-act="edge:next" aria-label="Next">${icon('chevron-right', 22)}</button>` : ''}`;
  html = before(html, '<div class="pdock">', edges);
  html = html.replace(/<span class="pzoom" role="status" aria-label="Zoom">(\d+%)<\/span>/, '<button type="button" class="pzoom" role="status" aria-label="Zoom" data-act="pzoomfit" title="100% or fit (0)">$1</button>');
  // with no size chosen, the kind the frame's width belongs to is lit, as today
  if (!f.fixed && !S.vp?.id) { const kind = f.w < 600 ? 'phone' : f.w < 1100 ? 'tablet' : 'desktop'; html = html.replace(`class="dbtn " data-act="pkind:${kind}"`, `class="dbtn on" data-act="pkind:${kind}"`); }
  return html.replace(/(<\/div><\/div><\/div>)$/, `<span class="dsep"></span><button type="button" class="dbtn" data-act="keys" aria-label="Keyboard shortcuts">${icon('keyboard', 17)}<span class="toolhint">Shortcuts (?)</span></button>$1`);
};

// ---- the editor's top bar, panels and menus -----------------------------------------
const baseTop = topBar;
topBar = function () {
  let html = baseTop().replace(/data-act="notyet"(\s+title="More")/, 'data-act="more"$1');
  if (document.querySelector('.left') || window.innerWidth < 1600) html = after(html, 'in KAN-142</div>', `<button type="button" class="btn ghost pagechip" data-act="menu:pages" title="Pages">${icon('page', 14)}${esc(S.pages[S.page])}${icon('chevron-down', 12)}</button>`);
  return S.aiOff ? html : html;
};

const baseMenu = popMenu;
popMenu = function () {
  const m = S.menu;
  if (m?.kind === 'more') {
    return `<div class="menu" role="menu" style="position:fixed;right:12px;top:88px">${mi('download:ZIP', 'Download ZIP', 'download')}${mi('download:PNG', 'Download PNG', 'image')}${mi('download:SVG', 'Download SVG', 'download')}${mi('download:GIF', 'Download GIF', 'play')}${mi('download:overview picture', 'Overview picture', 'thumbs')}${mi('download:PDF', 'Download PDF', 'page')}<div class="msep"></div>${mi('say:Saved a copy', 'Save a copy', 'copy')}${mi('say:Link copied', 'Copy link', 'link')}${mi('say:Moved to Docs', 'Move to Docs', 'page')}${mi('say:Opened in a new tab', 'Open in a new tab', 'plus')}${mi('say:Opened in a new window', 'Open in a new window', 'panel')}<div class="msep"></div>${mi('code', 'Code view', 'component', 'E')}${mi('keys', 'Keyboard shortcuts', 'keyboard', '?')}</div>`;
  }
  let html = baseMenu();
  if (m?.kind === 'frame') html = before(html, '<div class="msep"></div>', mi('rename', 'Rename', 'pencil') + mi('try', 'Try it', 'play', 'I') + mi('fitheight', 'Fit height', 'fit-screen') + mi('fromfile:Replaced picture', 'Replace with a file', 'upload') + mi('download:PNG', 'Download', 'download') + mi('say:Copied as a picture', 'Copy as picture', 'image') + mi('say:Link copied', 'Copy link', 'link'));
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
  if (!e && f && !S.more.length) html = before(html, `${''}<button type="button" class="btn danger`, button('try', S.try ? 'Stop trying' : 'Try it', 'play'));
  return html;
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
  const ai = S.aiOff ? `<div class="card aicard"><b><span class="dot off"></span>No AI is connected</b>${button('aiconnect:on', 'Connect an AI', 'sparkle')}</div>` : '';
  if (S.aiOff) html = html.replace(/<div class="card aicard">.*?<\/div><\/div>/, ai);
  else html = html.replace('<div class="card aicard"><b>', '<div class="card aicard"><button type="button" class="aiclose" data-act="aiconnect:off" aria-label="Disconnect the AI" title="Disconnect">×</button><b>');
  return before(html, '<div class="seg"><button type="button" class="' + (S.show === 'open' ? 'on' : ''), `<div class="fchips">${chips}</div>`);
};

const baseMessage = messageHtml;
messageHtml = function (c, m, i) {
  let html = baseMessage(c, m, i);
  const long = m.text.length > 220 || m.text.split('\n').length > 6;
  const key = `${c.id}-${i}`;
  if (long) html = html.replace('class="words', `class="words ${S.open?.[key] ? '' : 'long'}`) + `<button type="button" class="link" data-act="more-thread:${key}">${S.open?.[key] ? 'Show less' : 'Show more'}</button>`;
  return html.replace(/<span class="pic">(<svg[\s\S]*?<\/svg>)/g, (all, svg) => `<span class="pic" role="button" tabindex="0" aria-label="Open the picture" data-act="lightbox:${esc(svg)}">${svg}`);
};

// ---- the plane: code view, try it, map switch, marks, box selection, resizing a frame ---
const basePlane = planeHtml;
planeHtml = function () {
  if (S.code) {
    const f = selFrame() || D.frames[0];
    const src = f ? f.els.map((e) => `<div class="${e.type.toLowerCase()}">${esc(e.text || '')}</div>`).join('\n') : '';
    const seg = (k, l) => `<button type="button" class="btn ${S.code === k ? 'on' : 'ghost'}" data-act="codeview:${k}">${l}</button>`;
    return `<div class="plane codeview"><div class="codebar"><b>${esc(f?.name || '')}</b><div class="switch">${seg('split', 'Split')}${seg('code', 'Code')}</div><span style="flex:1"></span>${button('code', 'Back to the canvas', 'close')}</div><div class="codebody"><textarea class="field" spellcheck="false" aria-label="Code">${esc(src)}</textarea>${S.code === 'split' && f ? `<div class="codeprev"><div class="frame" style="position:relative;width:${f.w}px;height:${f.h}px;zoom:.72">${frameBody(f)}</div></div>` : ''}</div></div>`;
  }
  let html = basePlane();
  html = html.replace(/(<button[^>]*data-act="fit"[\s\S]*?<\/button>)/, `$1${ibtn('map', 'layers', 'Map (M)', !S.nomap)}`);
  if (S.nomap) html = html.replace('class="minimap', 'hidden class="minimap');
  const marks = (D.marks || []).map((m) => `<div class="mark ${m.kind}" style="left:${m.x * S.zoom + S.pan.x}px;top:${m.y * S.zoom + S.pan.y}px" ${m.kind === 'arrow' ? '' : `contenteditable="true" data-mark-id="${m.id}" data-empty="${m.kind === 'comment' ? 'Write a comment…' : m.kind === 'note' ? 'Note' : 'Text'}"`}>${m.kind === 'arrow' ? icon('arrow', 56) : esc(m.text || '')}</div>`).join('');
  html = before(html, '<div id="overlay">', `<div id="marks">${marks}</div>`);
  if (S.try) html = after(html, 'id="plane">', `<div class="float trying">${icon('play', 14)}<span>Trying “${esc(frameById(S.try)?.name || '')}”</span>${button('try', 'Stop', '', 'ghost')}</div>`);
  return html;
};

let drag = null;
document.addEventListener('pointerdown', (ev) => {
  const p = planeEl(); if (!p || S.present != null || S.code || ev.button !== 0) return;
  const local = () => { const r = p.getBoundingClientRect(); return { x: ev.clientX - r.left, y: ev.clientY - r.top }; };
  const grip = ev.target.closest('.fgrip');
  if (grip) { ev.stopImmediatePropagation(); ev.preventDefault(); const f = selFrame(); drag = { kind: 'size', f, x: ev.clientX, y: ev.clientY, w: f.w, h: f.h }; return; }
  const bare = ev.target === p || ev.target.id === 'stage';
  if (!bare || !p.contains(ev.target)) return;
  const at = local(); const world = { x: (at.x - S.pan.x) / S.zoom, y: (at.y - S.pan.y) / S.zoom };
  if (['Note', 'Arrow', 'Text'].includes(S.tool)) { ev.stopImmediatePropagation(); change(() => { D.marks = [...(D.marks || []), { id: uid(), kind: S.tool.toLowerCase(), ...world }]; }); S.tool = 'Select'; render(); return; }
  if (S.tool === 'Comment') { ev.stopImmediatePropagation(); ev.preventDefault(); const id = uid(); change(() => { D.marks = [...(D.marks || []), { id, kind: 'comment', ...world }]; }); S.tool = 'Select'; render(); const focus = () => document.querySelector(`[data-mark-id="${id}"]`)?.focus(); document.addEventListener('pointerup', () => setTimeout(focus, 30), { once: true }); return; }
  if (S.tool === 'Select' && !S.space && !S.inside && D.frames.length) { ev.stopImmediatePropagation(); ev.preventDefault(); const m = document.createElement('div'); m.className = 'marquee'; p.appendChild(m); drag = { kind: 'box', p, m, a: at, b: at }; }
}, true);
document.addEventListener('pointermove', (ev) => {
  if (!drag) return;
  if (drag.kind === 'size') { drag.f.w = Math.max(200, Math.round(drag.w + (ev.clientX - drag.x) / S.zoom)); drag.f.h = Math.max(200, Math.round(drag.h + (ev.clientY - drag.y) / S.zoom)); applyView(); return; }
  const r = drag.p.getBoundingClientRect(); drag.b = { x: ev.clientX - r.left, y: ev.clientY - r.top };
  Object.assign(drag.m.style, { left: Math.min(drag.a.x, drag.b.x) + 'px', top: Math.min(drag.a.y, drag.b.y) + 'px', width: Math.abs(drag.b.x - drag.a.x) + 'px', height: Math.abs(drag.b.y - drag.a.y) + 'px' });
});
document.addEventListener('pointerup', () => {
  if (!drag) return;
  const d = drag; drag = null;
  if (d.kind === 'size') { render(); return; }
  d.m.remove();
  const x1 = Math.min(d.a.x, d.b.x); const x2 = Math.max(d.a.x, d.b.x); const y1 = Math.min(d.a.y, d.b.y); const y2 = Math.max(d.a.y, d.b.y);
  const hit = D.frames.filter((f) => { const x = f.x * S.zoom + S.pan.x; const y = f.y * S.zoom + S.pan.y; return x < x2 && x + f.w * S.zoom > x1 && y < y2 && y + f.h * S.zoom > y1; });
  S.sel = x2 - x1 > 4 && hit.length ? { frame: hit[0].id } : null; S.more = []; S.picked = hit.map((f) => f.id);
  if (hit.length > 1) toast(`${hit.length} frames selected`);
  render();
});
// what is typed in a mark on the plane stays
document.addEventListener('input', (ev) => { const m = (D.marks || []).find((x) => x.id === ev.target.dataset?.markId); if (m) m.text = ev.target.textContent; });
// a click on the map brings that spot to the middle
document.addEventListener('click', (ev) => {
  const map = ev.target.closest('.minimap'); if (!map || !D.frames.length) return;
  const r = map.getBoundingClientRect(); const p = planeEl();
  const x0 = Math.min(...D.frames.map((f) => f.x)); const x1 = Math.max(...D.frames.map((f) => f.x + f.w));
  const y0 = Math.min(...D.frames.map((f) => f.y)); const y1 = Math.max(...D.frames.map((f) => f.y + f.h));
  const wx = x0 + (ev.clientX - r.left) / r.width * (x1 - x0); const wy = y0 + (ev.clientY - r.top) / r.height * (y1 - y0);
  S.pan = { x: p.clientWidth / 2 - wx * S.zoom, y: p.clientHeight / 2 - wy * S.zoom }; applyView();
});

// ---- fields, files, suggestions ----------------------------------------------------------
document.addEventListener('change', (ev) => {
  const t = ev.target; const d = t.dataset;
  if (d.ppage !== undefined) act('ppage:' + t.value);
  else if (d.fmt) { keepMoving = true; act(`fmt:${d.fmt}=${t.value}`); keepMoving = false; }
  else if (d.gap !== undefined) { change(() => { selFrame().gap = Math.max(0, Math.min(64, +t.value || 14)); }); render(); }
  else if (d.token) act(`token:${d.token}=${t.value}`);
  else if (d.pagename !== undefined) { if (t.value.trim()) S.pages = S.pages.map((p, i) => (i === +d.pagename ? t.value.trim() : p)); S.pageEdit = null; render(); }
});
document.addEventListener('dblclick', (ev) => {
  const row = ev.target.closest('[data-act^="page:"]'); if (!row) return;
  const i = +row.dataset.act.split(':')[1];
  S.dialog = { title: 'Page name', label: 'Page name', text: '', page: i, yes: 'Delete page', no: 'Close', run: () => act('pagedel:' + i) };
  render();
  const actions = document.querySelector('.dialog .actions');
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

// ---- keys ------------------------------------------------------------------------------
// typing in a mark on the plane is typing: no shortcut takes its letters or spaces
document.addEventListener('keydown', (ev) => {
  if (!ev.target.closest?.('.mark[contenteditable]')) return;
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
  if (ev.key === '?') { stop(); act('keys'); return; }
  if (S.present != null) {
    if ((ev.key === ' ' && !ev.target.closest('button')) || ev.key === 'PageDown' || ev.key === 'ArrowDown') { stop(); act('next'); render(); } else if (ev.key === 'PageUp' || ev.key === 'ArrowUp') { stop(); act('prev'); render(); } else if (k === 'g') { stop(); act('pall'); render(); } else if (k === '0') { stop(); S.pz = null; S.pfit = null; render(); }
    return;
  }
  if (k === 'm') { stop(); act('map'); return; }
  if (k === 'e' && D.frames.length) { stop(); act('code'); return; }
  if (k === 'i' && D.frames.length) { stop(); act('try'); return; }
  if (ev.key === 'Tab' && S.sel && !S.sel.el && D.frames.length > 1) { stop(); const i = D.frames.findIndex((f) => f.id === S.sel.frame); act('pick:' + D.frames[(i + (ev.shiftKey ? D.frames.length - 1 : 1)) % D.frames.length].id); render(); return; }
  if (ev.key.startsWith('Arrow') && S.sel && !S.sel.el && !S.inside) {
    stop(); const step = ev.shiftKey ? 10 : 1;
    change(() => { const f = selFrame(); if (ev.key === 'ArrowLeft') f.x -= step; if (ev.key === 'ArrowRight') f.x += step; if (ev.key === 'ArrowUp') f.y -= step; if (ev.key === 'ArrowDown') f.y += step; });
    applyView();
  }
}, true);

// while presenting, the top bar fades after three quiet seconds; the pointer brings it back
let quiet;
const wake = () => { document.querySelector('.presentwrap')?.classList.remove('idle'); clearTimeout(quiet); quiet = setTimeout(() => document.querySelector('.presentwrap')?.classList.add('idle'), 3000); };
document.addEventListener('pointermove', wake); document.addEventListener('keydown', wake);

// the frame that is selected gets a handle at its corner; the elements drawn on it take the size picked
const baseRender = render;
render = function () { // eslint-disable-line no-func-assign
  const writing = document.activeElement?.dataset?.markId;
  baseRender();
  const again = writing && document.querySelector(`[data-mark-id="${writing}"]`);
  if (again) { again.focus(); const sel = window.getSelection(); sel.selectAllChildren(again); sel.collapseToEnd(); }
  D?.frames.forEach((f) => f.els.forEach((e) => {
    if (!e.weight && !e.align && !e.font) return;
    document.querySelectorAll(`[data-el="${e.id}"]`).forEach((n) => { if (e.weight) n.style.fontWeight = e.weight; if (e.align) n.style.textAlign = e.align; if (e.font) n.style.fontFamily = e.font; });
  }));
  const fr = S.sel && !S.sel.el && !S.inside && document.querySelector(`#stage [data-fr="${S.sel.frame}"]`);
  if (fr) fr.insertAdjacentHTML('beforeend', '<i class="fgrip" title="Drag to resize the frame" aria-label="Resize frame"></i>');
  if (S.try) document.querySelector(`#stage [data-wrap="${S.try}"]`)?.classList.add('running');
};
render();
