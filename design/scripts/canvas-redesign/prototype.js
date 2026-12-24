// The clickable prototype of the redesigned Canvas (design only; nothing here is product code).
// `prototype.py` inlines this file and the stylesheet of kit.py into design/prototype/canvas/index.html.
/* global ICONS */
'use strict';

const $root = document.getElementById('app');
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const icon = (n, s = 18) => `<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[n]}</svg>`;
let nextId = 100;
const uid = () => 'n' + nextId++;

const COLOURS = [['Orange', '#e2793d'], ['Green', '#2e6f40'], ['Blue', '#2f6fb0'], ['Violet', '#6d5dd3'], ['Ink', '#1c2620'], ['White', '#ffffff']];
const KINDS = [
  ['Text', 'text'], ['Button', 'button'], ['Input', 'input'], ['Image', 'image'], ['Text area', 'textarea'],
  ['Checkbox', 'checkbox'], ['Dropdown', 'listbox'], ['Link', 'link'], ['List', 'list'], ['Table', 'table'], ['Container', 'container'],
  ['Rectangle', 'box'], ['Ellipse', 'circle'], ['Line', 'line'], ['Icon', 'star'],
];
const DEFAULTS = {
  Heading: { text: 'Heading', h: 36 }, Text: { text: 'A line of text', h: 22 }, Button: { text: 'Button', colour: '#2e6f40', h: 46 },
  Input: { text: 'Type here', h: 44 }, Image: { h: 100 }, 'Text area': { text: 'Write here', h: 80 }, Checkbox: { text: 'Remember me', h: 24 },
  Dropdown: { text: 'Choose one', h: 44 }, Link: { text: 'A link', colour: '#2f6fb0', h: 22 }, List: { text: 'First item', h: 66 },
  Table: { h: 90 }, Container: { h: 80 }, Rectangle: { colour: '#68ba7f', h: 60 }, Ellipse: { colour: '#68ba7f', h: 60 }, Line: { colour: '#1c2620', h: 4 }, Icon: { colour: '#e2793d', h: 40 },
};
const TEXTUAL = ['Card', 'Heading', 'Text', 'Button', 'Input', 'Text area', 'Checkbox', 'Dropdown', 'Link', 'List'];
const make = (type, extra = {}) => ({ id: uid(), type, w: 280, colour: '#1c2620', radius: 8, ...DEFAULTS[type], ...extra });

const BRAND = '#e2793d';
const frameOf = (name, x, y, els, extra = {}) => ({ id: uid(), name, x, y, w: 360, h: 600, els, ...extra });
const head = (text, sub) => make('Heading', { text, sub, h: 74 });
function signInFrame(x, y) {
  return frameOf('Sign in', x, y, [
    head('Chào mừng trở lại', 'Xem việc của nhóm bạn hôm nay.'), make('Input', { text: 'lan.nguyen@soviec.vn', label: 'Email', h: 70 }),
    make('Input', { text: '••••••••', label: 'Mật khẩu', h: 70 }), make('Button', { text: 'Đăng nhập', colour: BRAND, link: null, h: 50, radius: 14 }),
    make('Link', { text: 'Quên mật khẩu?', colour: '#a8481a' }), make('Text', { text: 'Chưa có tài khoản? Đăng ký', colour: '#5f6b63', foot: true })], { mark: true });
}
function aiFrame(x, y) {
  return frameOf('Weekly report', x, y, [
    head('Báo cáo tuần', 'Tuần 52 · nhóm Sản phẩm'), make('Text', { text: '12 việc xong, 3 việc đang làm', colour: '#5f6b63', h: 20 }),
    make('Card', { text: 'Đã xong: 12', sub: 'hơn tuần trước 3 việc', h: 64, pad: 12, radius: 14 }), make('Card', { text: 'Đang làm: 3', sub: 'Lan, Minh, Hà', h: 64, pad: 12, radius: 14 }),
    { id: uid(), type: 'Chart', w: 312, h: 132, colour: BRAND, moving: true },
    make('Button', { text: 'Xem tất cả việc', colour: '#2e6f40', link: null, h: 46, radius: 14 })], { fixed: true, madeByAI: 'Antigravity' });
}
function wrongFrame(x, y) {
  const f = signInFrame(x, y); f.name = 'Wrong password'; f.els[2].error = 'Mật khẩu chưa đúng. Bạn còn 3 lần thử.'; f.els[2].h = 90; return f;
}
function forgotFrame(x, y) {
  return frameOf('Forgot password', x, y, [head('Quên mật khẩu?', 'Nhập email, chúng tôi gửi liên kết đặt lại.'),
    make('Input', { text: 'lan.nguyen@soviec.vn', label: 'Email', h: 70 }), make('Button', { text: 'Gửi liên kết', colour: BRAND, link: null, h: 50, radius: 14 }),
    make('Link', { text: 'Quay lại đăng nhập', colour: '#a8481a' })], { mark: true });
}
function mailFrame(x, y) {
  return frameOf('Check your email', x, y, [make('Icon', { colour: BRAND, h: 96, mail: true }), head('Kiểm tra email', 'Đã gửi tới lan.nguyen@soviec.vn'),
    make('Button', { text: 'Mở hộp thư', colour: BRAND, link: null, h: 50, radius: 14 }), make('Text', { text: 'Gửi lại sau 0:42', colour: '#5f6b63' })]);
}
function todayFrame(x, y) {
  const task = (text, sub, late) => make('Card', { text, sub, late, task: true, h: 62, pad: 12, radius: 14, w: 312 });
  return frameOf('Today', x, y, [head('Hôm nay', 'Thứ Tư, 23 tháng 12'), task('Gửi bản thiết kế', 'Lan · 10:00'), task('Họp nhóm sản phẩm', 'Cả nhóm · 14:00'),
    task('Sửa lỗi đăng nhập', 'Minh · quá hạn hôm qua', true), task('Viết báo cáo tuần', 'Hà · 17:00')]);
}

const START = {
  empty: () => ({ pages: ['Page 1'], frames: [] }),
  build: () => ({ pages: ['Page 1'], frames: [{ id: uid(), name: 'Sign in', x: 60, y: 60, w: 360, h: 600, els: [] }] }),
  ai: () => ({ pages: ['Sign in', 'Reset password'], frames: [aiFrame(60, 60), signInFrame(470, 60)] }),
  review: () => ({ pages: ['Đăng nhập và báo cáo'], frames: [signInFrame(60, 60), aiFrame(470, 60)] }),
  present: () => {
    const a = signInFrame(60, 60); const b = aiFrame(470, 60);
    const c = wrongFrame(880, 60); const d = forgotFrame(1290, 60); const e = mailFrame(1700, 60); const t = todayFrame(2110, 60);
    a.els[3].link = b.id; b.els[5].link = a.id; a.els[4].link = d.id; d.els[2].link = e.id; d.els[3].link = a.id; c.els[3].link = t.id;
    a.notes = ['Nhớ thêm lối “Quên mật khẩu” trước khi giao.'];
    return { pages: ['Đăng nhập và báo cáo'], frames: [a, b, c, d, e, t] };
  },
};

let look = 'light';
try { look = localStorage.getItem('canvas-proto-look') || 'light'; } catch (e) { /* storage may be off */ }
let S; let D; let past; let future;
function reset(flow) {
  const d = (Object.hasOwn(START, flow) ? START[flow] : Object.values(START)[0])();
  D = { frames: d.frames, comments: [], deleted: [], versions: [] };
  past = []; future = [];
  S = { flow, pages: d.pages, page: 0, sel: null, more: [], inside: null, tool: 'Select', insert: false, tab: 'Properties', menu: null,
    dialog: null, toast: null, edit: null, present: null, zoom: 0.75, pan: { x: 0, y: 0 }, notice: null, drag: null, draft: null, saved: 'Saved', converted: {},
    leftPin: null, inflight: new Set(), pq: '', preview: {}, way: 'pin', thread: null, editing: null, files: {}, show: 'open', aiMode: 'together', ticket: 157, pfit: null, showRight: false, noRight: false, replies: {}, fq: '', space: false, reveal: null, outside: null, origin: null };
  render();
  // opened with every frame in sight, never larger than three quarters
  if (D.frames.length) { fit(); if (S.zoom > 0.75) { const p = planeEl(); zoomTo(0.75, p.clientWidth / 2, p.clientHeight / 2); } }
}

// ---- history ------------------------------------------------------------
const snap = () => JSON.stringify(D);
function change(fn) {
  past.push(snap()); future = [];
  fn();
  S.saved = 'Saving…';
  clearTimeout(change.t);
  change.t = setTimeout(() => { S.saved = 'Saved'; if (!S.edit) rerender(); }, 700);
}
function undo() { if (!past.length) return; future.push(snap()); D = JSON.parse(past.pop()); S.page = D.page || 0; settleAi(); fixSelection(); render(); }
function redo() { if (!future.length) return; past.push(snap()); D = JSON.parse(future.pop()); S.page = D.page || 0; settleAi(); fixSelection(); render(); }
// A restored comment is "working" only while its timer is running; otherwise it waits to be sent again.
function settleAi() { D.comments.forEach((c) => { if (S.inflight.has(c.id)) c.ai = 'working'; else if (c.ai === 'working') c.ai = 'waiting'; }); }
function fixSelection() {
  if (S.inside && !frameById(S.inside)) S.inside = null;
  if (S.sel && !(S.sel.el ? elById(S.sel.frame, S.sel.el) : frameById(S.sel.frame))) S.sel = null;
  S.more = []; S.edit = null;
}
const frameById = (id) => D.frames.find((f) => f.id === id);
const elById = (f, id) => frameById(f)?.els.find((e) => e.id === id);
const selEl = () => (S.sel?.el ? elById(S.sel.frame, S.sel.el) : null);
const selFrame = () => (S.sel ? frameById(S.sel.frame) : null);

function toast(text, action, run, keep) {
  S.toast = { text, action, run };
  clearTimeout(toast.t);
  toast.t = setTimeout(() => { S.toast = null; if (!S.edit) rerender(); }, keep || 6000);
}

// ---- the view (zoom and pan of the plane) ----------------------------------
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const planeEl = () => document.getElementById('plane');
// Fit may go below 10% when the content is very large, so zooming by hand may too.
function clampZoom(z) { const f = fitOf(D.frames); return clamp(z, Math.min(0.1, f ? f.zoom : 0.1), 4); }
// The view that shows these frames or boxes whole, clear of the frame names, the tool bar and the zoom box.
function fitOf(rects) {
  const p = planeEl();
  if (!p || !rects.length) return null;
  const x0 = Math.min(...rects.map((r) => r.x)); const y0 = Math.min(...rects.map((r) => r.y));
  const w = Math.max(...rects.map((r) => r.x + r.w)) - x0; const h = Math.max(...rects.map((r) => r.y + r.h)) - y0;
  const side = 40; const top = 104; const bottom = 108;
  const zoom = Math.max(0.002, Math.min(1, (p.clientWidth - side * 2) / w, (p.clientHeight - top - bottom) / h));
  return { zoom, pan: { x: (p.clientWidth - w * zoom) / 2 - x0 * zoom, y: top + (p.clientHeight - top - bottom - h * zoom) / 2 - y0 * zoom } };
}
function fit(rects = D.frames) {
  const v = fitOf(rects);
  S.zoom = v ? v.zoom : 0.75; S.pan = v ? v.pan : { x: 0, y: 0 };
  applyView();
}
// Zooms keeping the plane point under (x, y), pixels of the plane, where it is.
function zoomTo(zoom, x, y) {
  const p = planeEl(); if (!p) return;
  const at = { x: x ?? p.clientWidth / 2, y: y ?? p.clientHeight / 2 };
  const z = clampZoom(zoom);
  S.pan = { x: at.x - (at.x - S.pan.x) * z / S.zoom, y: at.y - (at.y - S.pan.y) * z / S.zoom };
  S.zoom = z; applyView();
}
// The selected things as plane rectangles (for key 2).
function selectionRects() {
  const f = selFrame(); if (!f) return [];
  if (!S.sel.el) return [f];
  return [S.sel.el, ...S.more].map((id) => document.querySelector(`#stage [data-el="${id}"]`)).filter(Boolean)
    .map((n) => { const b = n.closest('.fbody'); return { x: f.x + n.offsetLeft - b.offsetLeft, y: f.y + n.offsetTop - b.offsetTop, w: n.offsetWidth, h: n.offsetHeight }; });
}
// Opens a frame: remember where the plane was, then bring the frame up. Applied after the panels are drawn.
function enter(id) {
  const p = planeEl();
  if (!S.inside && p) { const r = p.getBoundingClientRect(); S.outside = { zoom: S.zoom, x: S.pan.x + r.left, y: S.pan.y + r.top }; }
  S.inside = id; S.reveal = id;
}
function leaveFrame() {
  S.inside = null; S.reveal = null;
  const p = planeEl(); const o = S.outside; S.outside = null;
  if (!o || !p) return;
  const r = p.getBoundingClientRect();
  S.zoom = o.zoom; S.pan = { x: o.x - r.left, y: o.y - r.top };
}
function revealFrame(f) {
  const p = planeEl();
  S.zoom = Math.max(0.002, Math.min(Math.max(0.4, Math.min(1, (p.clientHeight - 260) / f.h)), (p.clientWidth - 32) / f.w));
  S.pan = { x: Math.max(16, (p.clientWidth - f.w * S.zoom) / 2) - f.x * S.zoom, y: 104 - f.y * S.zoom };
}
// Pans (never zooms) so that a frame picked from a list is in sight.
function bringIntoSight(f) {
  const p = planeEl(); if (!p) return;
  const x = f.x * S.zoom + S.pan.x; const y = f.y * S.zoom + S.pan.y; const w = f.w * S.zoom; const h = f.h * S.zoom;
  if (x >= 0 && y >= 0 && x + Math.min(w, p.clientWidth - 40) <= p.clientWidth && y + Math.min(h, p.clientHeight - 100) <= p.clientHeight) return;
  S.pan = { x: Math.max(40, (p.clientWidth - w) / 2) - f.x * S.zoom, y: Math.max(48, (p.clientHeight - h) / 2) - f.y * S.zoom };
}
// Moves and scales what is already drawn: no re-render, so carets, drafts and input composition are left alone.
function applyView() {
  const p = planeEl(); if (!p) return;
  const z = S.zoom;
  D.frames.forEach((f) => {
    const w = p.querySelector(`[data-wrap="${f.id}"]`); if (!w) return;
    w.style.left = f.x * z + S.pan.x + 'px'; w.style.top = f.y * z + S.pan.y + 'px';
    const nm = w.querySelector('.fname'); nm.style.maxWidth = f.w * z + 'px'; nm.classList.toggle('tight', f.w * z < 260);
    const fr = w.querySelector('.frame'); fr.style.width = f.w * z + 'px'; fr.style.height = f.h * z + 'px';
    fr.firstElementChild.style.transform = `scale(${z})`;
  });
  const label = p.querySelector('[data-zoom]'); if (label) label.textContent = Math.round(z * 100) + '%';
  drawMap(p);
  layout();
}

// ---- drawing of frames ----------------------------------------------------
function elHtml(f, e) {
  const free = e.free ? `position:absolute;left:${e.free.x}px;top:${e.free.y}px;margin:0;` : '';
  const editing = S.edit === e.id;
  const txt = (t) => (editing ? `<span class="edit" contenteditable="true" spellcheck="false">${esc(t)}</span>` : esc(t));
  const size = e.fs ? `font-size:${e.fs}px !important;` : '';
  const base = `data-el="${e.id}" data-frame="${f.id}" style="width:${e.w === 280 ? 312 : e.w}px;height:${e.h}px;flex:none;box-sizing:border-box;${free}`;
  const field = 'border:1px solid #d5dad3;border-radius:' + Math.max(e.radius, 12) + 'px;padding:0 14px;height:48px;display:flex;align-items:center;font-size:14px;color:#3f4b44;background:#fff;';
  const second = (t) => (t ? `<span style="display:block;font-size:14px;font-weight:500;line-height:1.45;letter-spacing:0;margin-top:4px;color:#5f6b63">${esc(t)}</span>` : '');
  switch (e.type) {
    case 'Card':
      if (e.task) return `<div ${base}display:flex;gap:12px;align-items:center;padding:0 14px;border:1px solid #e3e6df;border-radius:${e.radius}px;text-align:left"><span style="width:20px;height:20px;flex:none;border:2px solid #9aa59d;border-radius:6px"></span><span style="font-size:15px;font-weight:700;line-height:1.35">${txt(e.text)}<span style="display:block;font-size:12px;font-weight:600;color:${e.late ? '#a93822' : '#5f6b63'}">${esc(e.sub)}</span></span></div>`;
      return `<div ${base}height:auto;min-height:${e.h}px;padding:${e.pad}px 16px;border:1px solid #e3e6df;background:#faf8f4;border-radius:${e.radius}px;font-weight:800;font-size:18px;text-align:left">${txt(e.text)}${e.sub ? `<span style="display:block;font-size:12px;font-weight:500;color:#5f6b63">${esc(e.sub)}</span>` : ''}</div>`;
    case 'Heading': return `<div ${base}font-size:${e.sub ? 28 : 25}px;font-weight:800;letter-spacing:-.02em;text-align:${e.sub ? 'left' : 'center'};color:${e.colour};line-height:${e.sub ? 1.25 : e.h + 'px'};${e.sub ? '' : 'white-space:nowrap;'}${size}">${txt(e.text)}${second(e.sub)}</div>`;
    case 'Text': return `<div ${base}font-size:14px;text-align:${e.foot ? 'center' : 'left'};color:${e.colour};${e.foot ? 'margin-top:auto;' : ''}${size}">${txt(e.text)}</div>`;
    case 'Link': return `<div ${base}font-size:14px;font-weight:700;text-align:right;color:${e.colour}">${txt(e.text)}</div>`;
    case 'Button': return `<div ${base}border-radius:${e.radius}px;background:${e.colour};color:${e.colour === '#e2793d' || e.colour === '#ffffff' ? '#1c1005' : '#ffffff'};display:flex;align-items:center;justify-content:center;font-weight:700;font-size:15px;${size}">${txt(e.text)}</div>`;
    case 'Input':
      if (e.label) return `<div ${base}text-align:left"><span style="display:block;font-size:12px;font-weight:700;line-height:18px;margin-bottom:4px;color:#3f4b44">${esc(e.label)}</span><span style="${field}${e.error ? 'border-color:#c0391b;' : ''}">${txt(e.text)}</span>${e.error ? `<span style="display:block;font-size:12px;font-weight:600;color:#a93822;margin-top:4px">${esc(e.error)}</span>` : ''}</div>`;
      return `<div ${base}${field}">${txt(e.text)}</div>`;
    case 'Text area': return `<div ${base}${field}">${txt(e.text)}</div>`;
    case 'Dropdown': return `<div ${base}${field}display:flex;justify-content:space-between">${txt(e.text)}${icon('chevron-down', 16)}</div>`;
    case 'Checkbox': return `<div ${base}display:flex;gap:8px;align-items:center;font-size:14px"><span style="width:16px;height:16px;border:1.5px solid #56655b;border-radius:4px"></span>${txt(e.text)}</div>`;
    case 'List': return `<div ${base}font-size:14px;line-height:22px">• ${txt(e.text)}<br>• Second item<br>• Third item</div>`;
    case 'Image': return `<div ${base}border-radius:${e.radius}px;background:linear-gradient(#dfe7e1,#c4d3c8);display:flex;align-items:center;justify-content:center;color:#56655b">${icon('image', 28)}</div>`;
    case 'Table': return `<div ${base}display:grid;grid-template-columns:1fr 1fr;border:1px solid #c9d1cb;font-size:13px">${['Name', 'Due', 'Login', 'Mon', 'Reset', 'Tue'].map((c) => `<span style="border:1px solid #e2e7e3;padding:5px 8px">${c}</span>`).join('')}</div>`;
    case 'Container': return `<div ${base}border:1.5px dashed #9aa8a0;border-radius:${e.radius}px"></div>`;
    case 'Rectangle': return `<div ${base}background:${e.colour};border-radius:${e.radius}px"></div>`;
    case 'Ellipse': return `<div ${base}background:${e.colour};border-radius:50%"></div>`;
    case 'Line': return `<div ${base}background:${e.colour}"></div>`;
    case 'Icon': return e.mail ? `<div ${base}display:flex;justify-content:center;align-items:flex-end;color:${e.colour}"><svg width="88" height="72" viewBox="0 0 88 72" fill="none" stroke="currentColor" stroke-width="3" stroke-linejoin="round"><rect x="3" y="9" width="82" height="58" rx="10" fill="#fbeadd"/><path d="M5 14l39 30 39-30"/></svg></div>` : `<div ${base}display:flex;justify-content:center;color:${e.colour}">${icon('star', 36)}</div>`;
    case 'Chart': return `<div ${base}display:flex;align-items:flex-end;gap:10px;padding:12px 12px 8px;border:1px solid #e3e6df;border-radius:14px">${[['T2', 2], ['T3', 3], ['T4', 1], ['T5', 2], ['T6', 4], ['T7', 0], ['CN', 0]].map(([day, v], i) => `<span style="flex:1;height:100%;display:flex;flex-direction:column;justify-content:flex-end;align-items:center;gap:4px;font-size:11px;color:#5f6b63"><i class="${e.moving ? 'grow' : ''}" style="width:100%;height:${Math.max(3, v * 20)}px;background:${v === 4 ? e.colour : '#f0d9c8'};border-radius:5px;animation-delay:${i * 0.06}s"></i>${day}</span>`).join('')}</div>`;
    default: return '';
  }
}
const frameBody = (f) => `<div class="fbody" data-frame="${f.id}" style="${f.gap ? `gap:${f.gap}px` : ''}">${f.mark ? '<span class="logo" aria-hidden="true"></span>' : ''}${f.els.map((e) => elHtml(f, e)).join('')}</div>`;

// ---- editor parts -------------------------------------------------------------
const button = (act, label, ic, variant = '', off = false, title = '') => `<button type="button" class="btn ${variant} ${off ? 'off' : ''} ${label ? '' : 'icon'}" data-act="${act}" ${off ? 'disabled' : ''} title="${esc(title || label)}" aria-label="${esc(title || label)}">${ic ? icon(ic, 16) : ''}${esc(label)}</button>`;
const sec = (t, trail = '') => `<div class="sec"><span>${esc(t)}</span>${trail}</div>`;
const openComments = () => D.comments.filter((c) => !c.done).length;
const leftWide = () => (S.leftPin ? S.leftPin === 'open' : window.innerWidth >= 1600);
// The right panel is closed while nothing on the plane is selected; a comment being written keeps it open.
const rightWanted = () => Boolean(S.sel || S.inside || S.showRight);
const rightOpen = () => !S.focusMode && !S.noRight && rightWanted();

function aiStatus() {
  if (S.flow !== 'ai' && !D.comments.length) return '';
  const working = D.comments.filter((c) => c.ai === 'working').length;
  const waiting = D.comments.filter((c) => c.ai === 'waiting' && !c.done).length;
  return `<div class="aistatus" role="status">${working ? '<span class="spinner"></span>' + AI + ' is working' : icon('sparkle', 14) + 'AI is listening' + (waiting ? ` · ${waiting} waiting` : '')}</div>`;
}
function topBar() {
  const open = openComments();
  return `<div class="bar"><div class="title">Sign in flow</div><div class="sub">in KAN-142</div><div class="hstack sub">${S.saved === 'Saved' ? icon('check', 14) : '<span class="spinner"></span>'}${S.saved}</div><div class="grow"></div>
  ${button('undo', '', 'undo', 'ghost', !past.length, 'Undo')}${button('redo', '', 'redo', 'ghost', !future.length, 'Redo')}${aiStatus()}
  ${button('look', '', look === 'light' ? 'moon' : 'sun', 'ghost', false, look === 'light' ? 'Dark look' : 'Light look')}
  ${button('tab:History', '', 'history', `ghost ${rightOpen() && S.tab === 'History' ? 'on' : ''}`, false, 'History')}
  <button type="button" class="btn ghost ${rightOpen() && S.tab === 'Comments' ? 'on' : ''}" data-act="comments" title="Comments (${open})" aria-label="Comments (${open})">${icon('chat', 16)}${open ? `<span class="count">${open}</span>` : ''}</button>
  ${button('present', 'Present', 'play', '', !D.frames.length)}${button('notyet', '', 'more', 'ghost', false, 'More')}${button('done', 'Done', '', 'primary')}</div>`;
}

const deletedRows = () => D.deleted.map((d, i) => `<div class="row">${icon('frame', 14)}<span class="name">${esc(d.name)}</span>${button('restore:' + i, 'Bring back')}</div>`).join('') || '<div class="hint" style="padding:4px 8px">Nothing here.</div>';
const small = (act, label, ic) => `<button class="btn icon ghost" style="height:24px;width:24px" data-act="${act}" title="${label}" aria-label="${label}">${icon(ic, 14)}</button>`;
const shownBy = (name, q = S.fq) => (name.toLowerCase().includes(q) ? '' : 'display:none');
// A small live picture of a frame (the top of a tall one): its real content scaled down, without the handles the plane looks elements up by.
function thumb(f) {
  const shown = Math.min(f.h, f.w * 1.2); const k = Math.min(44 / f.w, 34 / shown); const editing = S.edit; S.edit = null;
  const body = frameBody(f).replace(/ data-(el|frame)="[^"]*"/g, ''); S.edit = editing;
  return `<span class="thumb" aria-hidden="true"><span style="left:${(44 - f.w * k) / 2}px;top:${(34 - shown * k) / 2}px;width:${f.w}px;height:${f.h}px;transform:scale(${k})">${body}</span></span>`;
}
// A frame row: order number, live picture, name, size and open comments. `tag` is 'button' in a fly-out menu.
function frameRow(f, tag = 'div') {
  const n = D.comments.filter((c) => c.frame === f.id && !c.done).length;
  return `<${tag} ${tag === 'button' ? 'type="button"' : ''} class="row frow ${tag === 'button' ? 'mi' : ''} ${S.sel?.frame === f.id && !S.sel.el ? 'on' : ''}" data-act="pick:${f.id}" data-name="${esc(f.name)}" style="${tag === 'button' || S.fsearch ? shownBy(f.name) : ''}"><span class="num">${D.frames.indexOf(f) + 1}</span>${thumb(f)}<span class="meta2"><span class="name">${esc(f.name)}</span><span class="size">${icon('page', 12)}${f.w} × ${f.h}</span></span>${n ? `<span class="ncom" data-act="comments:pin" title="Open comments">${icon('chat', 13)}${n}</span>` : ''}</${tag}>`;
}
const pageCount = (i) => (i === S.page ? D.frames.length : D.parked?.[i]?.frames.length || 0);
// D holds the page on screen; the other pages wait in D.parked with their frames and comments.
function gotoPage(i) {
  if (i === S.page || !(i >= 0 && i < S.pages.length)) return;
  D.parked = { ...D.parked, [S.page]: { frames: D.frames, comments: D.comments } };
  const p = D.parked[i] || { frames: [], comments: [] };
  delete D.parked[i];
  Object.assign(D, { frames: p.frames, comments: p.comments, page: i });
  Object.assign(S, { page: i, sel: null, more: [], inside: null, insert: false, draft: null, fq: '' });
}
// Frames of other pages that the frame search can reach; shown only while something is typed.
const elsewhere = (tag) => Object.entries(D.parked || {}).map(([i, p]) => p.frames.map((f) => `<${tag} ${tag === 'button' ? 'type="button"' : ''} class="row ${tag === 'button' ? 'mi' : ''}" data-act="pfind:${i}:${f.id}" data-name="${esc(f.name)}" style="${S.fq ? shownBy(f.name) : 'display:none'}">${icon('page', 14)}<span class="name">${esc(f.name)}</span><span class="meta">on ${esc(S.pages[i])}</span></${tag}>`).join('')).join('');
const pageSearch = () => (S.pages.length >= 6 ? `<input class="field" data-psearch placeholder="Find a page" aria-label="Find a page" value="${esc(S.pq)}">` : '');
function pageRow(p, i, tag = 'div') {
  return `<${tag} ${tag === 'button' ? 'type="button"' : ''} class="row ${tag === 'button' ? 'mi' : ''} ${i === S.page ? 'on' : ''}" data-act="page:${i}" data-name="${esc(p)}" style="${S.pages.length >= 6 ? shownBy(p, S.pq) : ''}">${icon('page', 14)}<span class="name">${esc(p)}</span><span class="meta" title="Frames on this page">${pageCount(i)}</span></${tag}>`;
}

function leftPanel() {
  if (S.focusMode) return '';
  if (!leftWide()) return `<div class="left rail">${button('menu:pages', '', 'page', 'ghost', false, 'Pages')}${button('menu:frames', '', 'frame', 'ghost', false, 'Frames')}${button('menu:layers', '', 'layers', 'ghost', false, 'Layers')}${button('menu:bin', '', 'trash', 'ghost', false, 'Recently deleted')}<div style="flex:1"></div>${button('showleft', '', 'chevron-right', 'ghost', false, 'Show panel')}</div>`;
  if (S.bin) return `<div class="left">${sec('Recently deleted', button('binclose', '', 'close', 'ghost', false, 'Close recently deleted'))}${deletedRows()}</div>`;
  const pages = pageSearch() + S.pages.map((p, i) => pageRow(p, i)).join('');
  const frames = D.frames.map((f) => frameRow(f)).join('') || '<div class="hint" style="padding:4px 8px">No frames yet.</div>';
  const f = S.inside && frameById(S.inside);
  const layers = f ? sec('Layers') + (f.els.map((e) => `<div class="row ${S.sel?.el === e.id ? 'on' : ''}" data-act="layer:${f.id}:${e.id}" style="padding-left:24px">${icon(KINDS.find((k) => k[0] === (e.type === 'Heading' ? 'Text' : e.type))?.[1] || 'box', 14)}<span class="name">${esc(e.type === 'Heading' ? 'Text' : e.type)}${e.text ? ' · ' + esc(e.text) : ''}</span></div>`).join('') || '<div class="hint" style="padding:4px 8px">Nothing inside yet.</div>') : '';
  return `<div class="left">${sec('Pages', `<span class="hstack">${small('addpage', 'Add page', 'plus')}${small('hideleft', 'Hide left panel', 'chevron-left')}</span>`)}${pages}${sec('Frames', `<span class="hstack">${small('fsearch', 'Find a frame', 'search')}${small('newframe', 'New frame', 'plus')}</span>`)}${S.fsearch ? `<input class="field" data-fsearch placeholder="Find a frame" aria-label="Find a frame" value="${esc(S.fq)}">` : ''}${frames}${S.fsearch ? elsewhere('div') : ''}${layers}<div style="flex:1"></div>
  <div class="row" data-act="bin">${icon('trash', 14)}<span class="name">Recently deleted</span><span class="meta">${D.deleted.length || ''}</span></div></div>`;
}

function swatches(current, act) {
  return `<div class="hstack" style="flex-wrap:wrap">${COLOURS.map(([n, c]) => `<button type="button" class="swatch ${current === c ? 'on' : ''}" style="background:${c};border:0;cursor:pointer" data-act="${act}:${c}" title="${n}" aria-label="${n}"></button>`).join('')}</div>`;
}
const numberField = (label, key, value) => `<label class="label">${label}<input class="field" data-field="${key}" value="${value}" inputmode="numeric"></label>`;

const posField = (label, key, e) => `<label class="label">${label}<input class="field ${e.free ? '' : 'off'}" data-pos="${key}" ${e.free ? '' : 'disabled title="Choose Move freely to set it"'} value="${e.free ? e.free[key] : 'auto'}"></label>`;

function propertiesPane() {
  const e = selEl(); const f = selFrame();
  if (S.more.length) return `<b>${S.more.length + 1} things selected</b>${sec('Arrange')}<div class="hstack">${button('align', '', 'align-center', '', false, 'Align centre')}${button('dist', '', 'distribute', '', false, 'Same gaps')}</div>${sec('Colour')}<div class="field mixed">Mixed</div>${swatches('', 'colour')}`;
  if (e) {
    const link = e.type === 'Button' || e.type === 'Link' || e.type === 'Image';
    return `<b>${esc(e.type === 'Heading' ? 'Text' : e.type)}</b>${TEXTUAL.includes(e.type) ? `<label class="label">Words<input class="field" data-words value="${esc(e.text)}"></label>` : ''}${e.type === 'Heading' || e.type === 'Text' ? sec('Text style') + `<div class="hstack">${button('style:Heading', 'Heading', '', e.type === 'Heading' ? 'on' : '')}${button('style:Text', 'Body', '', e.type === 'Text' ? 'on' : '')}</div>` : ''}${sec('Size')}<div class="hstack">${numberField('Width', 'w', e.w)}${numberField('Height', 'h', e.h)}</div>
    ${sec('Position')}<div class="switch">${button('flow', 'In line', '', e.free ? 'ghost' : 'on')}${button('free', 'Move freely', '', e.free ? 'on' : 'ghost')}</div>
    ${e.free ? `<div class="hstack">${posField('X', 'x', e)}${posField('Y', 'y', e)}</div>` : ''}
    ${e.type === 'Card' ? sec('Spacing') + numberField('Padding', 'pad', e.pad) : ''}
    <div class="hint">${e.free ? 'It stays where you put it. The others no longer make room for it.' : 'It sits in order with the others. Drag to change the order.'}</div>
    ${sec('Colour') + swatches(e.colour, 'colour')}
    ${['Button', 'Input', 'Image', 'Rectangle', 'Container', 'Text area', 'Dropdown'].includes(e.type) ? '<div style="margin-top:8px">' + numberField('Corner radius', 'radius', e.radius) + '</div>' : ''}
    ${link ? sec('When clicked') + `<div class="hint">Go to frame</div><select class="field" data-link aria-label="Go to frame"><option value="">Do nothing</option>${D.frames.filter((x) => x.id !== S.sel.frame).map((x) => `<option value="${x.id}" ${e.link === x.id ? 'selected' : ''}>Go to ${esc(x.name)}</option>`).join('')}${e.link && !frameById(e.link) ? '<option selected>Frame was deleted</option>' : ''}</select>` : ''}
    <button type="button" class="btn ghost" data-act="advanced" style="flex:none;justify-content:flex-start;border-radius:0;border-top:1px solid var(--border)">Advanced ${icon(S.advanced ? 'chevron-down' : 'chevron-right', 14)}</button>${S.advanced ? '<label class="label">Name in the code<input class="field off" disabled value="' + esc(e.type.toLowerCase()) + '"></label>' : ''}`;
  }
  if (f) return `<b>Frame</b><label class="label">Name<input class="field" data-fname value="${esc(f.name)}"></label>${sec('Size')}<div class="hstack">${numberField('Width', 'fw', f.w)}${numberField('Height', 'fh', f.h)}</div>
    <div class="vstack" style="margin-top:8px">${button('enter', 'Open', 'select')}${button('versions', 'Earlier versions of this frame', 'history')}${button('delframe', 'Delete frame', 'trash', 'danger')}</div>`;
  return `<b>Nothing selected</b><div class="hint">Click a frame or something inside it to change it.</div>${button('notyet', 'Keyboard shortcuts', 'keyboard')}`;
}

const SEND_KEYS = /Mac|iP(hone|ad)/.test(navigator.platform) ? '⌘ + Enter' : 'Ctrl + Enter';
const PEOPLE = [['Lan', 'person'], ['Hoa Mai', 'person'], ['Antigravity', 'AI'], ['Nhóm thiết kế', 'AI team']];
const AI = 'Antigravity';
// The few Markdown marks the Preview tab shows: **bold**, *italic*, `code`, "- " lists and @names.
const markdown = (t) => PEOPLE.reduce((h, [n]) => h.split('@' + n).join(`<b class="at">@${n}</b>`), esc(t)).replace(/`([^`\n]+)`/g, '<code>$1</code>').replace(/\*\*([^*\n]+)\*\*/g, '<b>$1</b>').replace(/\*([^*\n]+)\*/g, '<i>$1</i>').replace(/^- (.*)$/gm, '• $1').replace(/\n/g, '<br>');
// The sample picture an attachment shows as.
const PICTURE = '<svg viewBox="0 0 64 44" aria-hidden="true"><rect width="64" height="44" fill="#cfe0d4"/><circle cx="17" cy="14" r="6" fill="#fff"/><path d="M0 44l22-20 13 12 10-9 19 17z" fill="#6f9a7f"/></svg>';
const filesOf = (key) => S.files[key] || [];
const uploading = (key) => filesOf(key).some((f) => f.busy);
// The comment box: Write and Preview, a small Markdown toolbar, Attach. `key` is 'draft' or the id of the thread replied to.
function composer(key, value) {
  const isDraft = key === 'draft'; const preview = S.preview[key]; const busy = uploading(key);
  const tab = (name, on) => `<button type="button" class="ctab ${on ? 'on' : ''}" data-act="ctab:${name}:${key}" aria-pressed="${on}">${name}</button>`;
  const tool = (kind, label, face) => `<button type="button" class="mdb" data-act="md:${kind}:${key}" title="${label}" aria-label="${label}">${face}</button>`;
  const tools = preview ? '<span style="flex:1"></span>' : `${tool('bold', 'Bold', '<b>B</b>')}${tool('italic', 'Italic', '<i>I</i>')}${tool('code', 'Code words', '‹›')}${tool('list', 'Bullet list', icon('list', 13))}<span style="flex:1"></span><button type="button" class="mdb attach" data-act="attach:${key}" title="Attach" aria-label="Attach">${icon('upload', 15)}</button>`;
  const body = preview ? `<div class="preview">${value.trim() ? markdown(value) : '<span class="hint">Nothing to preview yet.</span>'}</div>`
    : `<textarea class="field" ${isDraft ? 'data-draft' : `data-reply="${key}"`} rows="${isDraft ? 3 : 2}" placeholder="${isDraft ? 'Write a comment, @ to mention' : 'Write a reply…'}" aria-label="${isDraft ? 'New comment' : 'Reply'}">${esc(value)}</textarea>`;
  const files = filesOf(key).map((f, i) => `<span class="chip">${f.busy ? '<span class="spinner"></span>' : PICTURE}<span>${esc(f.name)}${f.busy ? ' · Uploading…' : ''}</span><button type="button" class="mdb" data-act="unattach:${key}:${i}" aria-label="Remove ${esc(f.name)}">${icon('close', 11)}</button></span>`).join('');
  const send = `${SEND_KEYS} sends. Enter starts a new line.`;
  return `<div class="composer"><div class="chead">${tab('Write', !preview)}${tab('Preview', preview)}</div>${body}${files ? `<div class="chips">${files}</div>` : ''}<div class="cfoot">${tools}${isDraft ? button('nodraft', 'Cancel', '', 'ghost') + button('send', 'Send', '', 'primary', busy).replace('title="Send"', `title="${send}"`) : button('reply:' + key, 'Reply', '', 'primary', busy).replace('title="Reply"', `title="${send}"`)}</div></div>`;
}
const numberOf = (c) => D.comments.indexOf(c) + 1;
const threadOf = () => D.comments.find((c) => c.id === S.thread);
const avatar = (by) => `<span class="avatar ${by === AI ? 'ai' : ''}">${by === AI ? 'AI' : by === 'You' ? 'ME' : by[0]}</span>`;
function messageHtml(c, m, i) {
  const editing = S.editing && S.editing.id === c.id && S.editing.i === i;
  const body = editing ? `<textarea class="field editmsg" data-editmsg rows="3" aria-label="Edit comment">${esc(S.editing.text)}</textarea><div class="hstack" style="justify-content:flex-end">${button('noedit', 'Cancel')}${button('saveedit', 'Save', '', 'primary')}</div>`
    : `<div class="words">${markdown(m.text)}</div>${(m.pics || []).map((n) => `<span class="pic" title="${esc(n)}">${PICTURE}</span>`).join('')}${m.by === 'You' ? `<button type="button" class="link" data-act="editmsg:${c.id}:${i}">Edit</button>` : ''}`;
  return `<div class="msg">${avatar(m.by)}<div class="mbody"><div class="who"><b>${esc(m.by)}</b>${m.by === AI ? '<span class="aichip">AI</span>' : ''}<span>just now${m.edited ? ' (edited)' : ''}</span></div>${body}</div></div>`;
}
const aiState = (c) => (c.ai === 'working' ? `<div class="aiwork" role="status"><span class="spinner"></span>${AI} is working on it…</div>` : c.ai === 'waiting' && !c.done ? '<div class="hint">Waiting to be sent to AI</div>' : '');
// What floats on the plane: the comment being written, or the open thread.
function commentBox() {
  const c = threadOf();
  if (c) {
    return `<div class="cpop thread" role="group" aria-label="Comment ${numberOf(c)}"><div class="thead"><span class="pin" style="position:static">${numberOf(c)}</span><b>${esc(c.frame === 'plane' ? 'On the canvas' : frameById(c.frame)?.name || 'Deleted frame')}</b><span class="hint">${wayName(c.kind)}</span><span style="flex:1"></span>${c.done ? '' : button('resolve:' + c.id, '', 'check', 'ghost', false, 'Resolve')}${button('copylink:' + c.id, '', 'link', 'ghost', false, 'Copy link to comment')}${button('delthread:' + c.id, '', 'trash', 'ghost', false, 'Delete comment')}${button('closethread', '', 'close', 'ghost', false, 'Close thread')}</div>
      <div class="tbody">${c.msgs.map((m, i) => messageHtml(c, m, i)).join('')}${aiState(c)}</div>
      ${c.done ? `<div class="hstack">${icon('check', 14)}<span>Resolved</span><span style="flex:1"></span>${button('reopen:' + c.id, 'Reopen')}</div>` : `${composer(c.id, S.replies[c.id] || '')}<div class="hstack">${c.ticket ? `<span class="ticket">${esc(c.ticket)}</span>` : button('ticket:' + c.id, 'Create ticket', 'plus')}</div>`}</div>`;
  }
  if (!S.draft) return '';
  const on = S.draft.el ? elById(S.draft.frame, S.draft.el)?.text : null;
  return `<div class="cpop draftbox" role="group" aria-label="New comment"><div class="dhead"><span class="avatar">ME</span><span>Comment on <b>${esc(on || frameById(S.draft.frame)?.name || 'this frame')}</b></span></div>${composer('draft', S.draft.text || '')}</div>`;
}
function aiBlock() {
  const waiting = D.comments.filter((c) => c.ai === 'waiting' && !c.done).length;
  const working = D.comments.some((c) => c.ai === 'working');
  const mode = (k, n) => `<button type="button" class="${S.aiMode === k ? 'on' : ''}" data-act="aimode:${k}" aria-pressed="${S.aiMode === k}">${n}</button>`;
  return `<div class="card aicard"><b><span class="dot ${working ? 'busy' : ''}"></span>${AI} · ${working ? 'Working' : 'Listening'}</b><div class="seg">${mode('together', 'Send together')}${mode('once', 'Send at once')}</div>${waiting && S.aiMode === 'together' ? button('sendai', `Send ${waiting} to AI`, 'sparkle', 'primary') : ''}</div>`;
}
function commentsPane() {
  const resolved = S.show === 'resolved';
  const list = D.comments.filter((c) => c.done === resolved).reverse();
  const seg = (k, n) => `<button type="button" class="${S.show === k ? 'on' : ''}" data-act="show:${k}" aria-pressed="${S.show === k}">${n}</button>`;
  const card = (c) => `<div class="card thcard ${S.thread === c.id ? 'on' : ''}" data-act="goto:${c.id}" tabindex="0" role="button" aria-label="Comment ${numberOf(c)}: ${esc(c.msgs[0].text)}"><div class="hstack"><span class="pin" style="position:static">${numberOf(c)}</span><b>${esc(c.frame === 'plane' ? 'On the canvas' : frameById(c.frame)?.name || 'Deleted frame')}</b><span style="flex:1"></span><span class="hint">${wayName(c.kind)}</span></div>
    <div class="msg">${avatar(c.msgs[0].by)}<div class="words clip">${markdown(c.msgs[0].text)}</div></div>${c.msgs.length > 1 ? `<div class="hint">${c.msgs.length - 1} ${c.msgs.length === 2 ? 'reply' : 'replies'}</div>` : ''}${aiState(c)}${c.done ? button('reopen:' + c.id, 'Reopen') : ''}</div>`;
  const empty = resolved ? '<div class="hint">Nothing resolved yet.</div>' : `<div class="hint">No open comments.</div>${button('tool:Comment', 'Add a comment', 'pin')}`;
  return `${aiBlock()}<div class="seg">${seg('open', 'Open')}${seg('resolved', 'Resolved')}</div>${list.map(card).join('') || empty}`;
}

function historyPane() {
  const fr = S.sel ? selFrame() : null;
  const list = D.versions.filter((v) => !fr || v.frame === fr.id);
  return `<b>${fr ? 'Earlier versions of this frame' : 'History'}</b>` + (list.map((v) => `<div class="card"><b>${esc(v.label)}</b><span class="hint">${esc(frameById(v.frame)?.name || '')} · just now</span>${button('bring:' + v.id, 'Bring back')}</div>`).join('')
    || '<div class="hint">Nothing earlier yet. A version appears after you press Done, or before the AI changes a frame.</div>');
}

function stylesPane() {
  return `${sec('Colours')}${swatches(selEl()?.colour, 'colour')}${sec('Text styles')}<div class="row">${icon('text', 14)}<span class="name">Heading · 25 bold</span></div><div class="row">${icon('text', 14)}<span class="name">Body · 14</span></div>
  ${sec('Components')}${(D.components || []).map((c, i) => `<div class="row" data-act="usecomp:${i}">${icon('component', 14)}<span class="name">${esc(c.type)} · ${esc(c.text || '')}</span><span class="meta">Insert</span></div>`).join('') || '<div class="hint">None yet.</div>'}
  ${button('savecomp', 'Save selection as component', 'component', '', !selEl())}`;
}

function rightPanel() {
  const tabs = ['Properties', 'Comments', 'Shared styles'].map((t) => `<button type="button" class="tab ${S.tab === t ? 'on' : ''}" style="background:none;border-width:0 0 2px;cursor:pointer" data-act="tab:${t}">${t}${t === 'Comments' && D.comments.filter((c) => !c.done).length ? ` <span class="meta">${D.comments.filter((c) => !c.done).length}</span>` : ''}</button>`).join('');
  if (!rightOpen()) return '';
  const pane = { Properties: propertiesPane, Comments: commentsPane, History: historyPane, 'Shared styles': stylesPane }[S.tab]();
  return `<div class="right"><div class="tabs">${tabs}<button type="button" class="tab" style="background:none;border:0;margin-left:auto;cursor:pointer" data-act="hideright" title="Hide panel" aria-label="Hide panel">${icon('chevron-right', 14)}</button></div><div class="pane" style="overflow:auto">${pane}</div></div>`;
}

const hint = (words) => `<span class="toolhint" aria-hidden="true">${words}</span>`;
function toolBar() {
  const lit = S.draft ? 'Comment' : S.tool;
  const tools = [['Select', 'select', 'V'], ['Hand', 'hand', 'H'], ['Frame', 'frame', 'B'], ['Text', 'text', 'T'], ['Note', 'note', 'N'], ['Arrow', 'arrow', 'A'], ['Comment', 'pin', 'C']].filter((t) => !(S.inside && ['Frame', 'Note', 'Arrow'].includes(t[0])));
  return `<div class="float tools"><button type="button" class="tool insert" style="border:0;cursor:pointer" data-act="insert" aria-label="Insert">${icon('plus', 22)}${hint('Insert (/)')}</button>${tools.map(([n, ic, k]) => `<button type="button" class="tool ${lit === n ? 'on' : ''}" style="background-color:${lit === n ? 'var(--accent-soft)' : 'transparent'};border:0;cursor:pointer" data-act="tool:${n}" aria-label="${n}" aria-pressed="${lit === n}">${icon(ic, 20)}${hint(`${n} (${k})`)}</button>`).join('')}</div>`;
}
const WAYS = [['pin', 'Pin', 'pin', 'Click a spot'], ['element', 'Element', 'element', 'Click an element; the pin follows it'], ['box', 'Box', 'box', 'Drag a box around an area'], ['draw', 'Draw', 'pencil', 'Draw on the frame']];
const wayName = (k) => WAYS.find((w) => w[0] === k)?.[1] || 'Pin';
const wayBar = (presenting) => (presenting || S.tool === 'Comment' || S.draft ? `<div class="float ways" role="toolbar" aria-label="How to comment">${WAYS.map(([k, n, ic, tip]) => `<button type="button" class="way ${S.way === k ? 'on' : ''}" data-act="way:${k}" aria-label="${n}" aria-description="${tip}" aria-pressed="${S.way === k}">${icon(ic, 18)}${hint(n)}</button>`).join('')}</div>` : '');

function insertPanel() {
  if (!S.insert) return '';
  return `<div class="menu" style="left:50%;transform:translateX(-50%);bottom:92px;width:420px" role="dialog" aria-label="Insert"><div class="sec"><span>Insert</span></div><input class="field" data-search placeholder="Search" aria-label="Search what to insert" style="margin-bottom:6px"><div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:4px">${KINDS.map(([n, ic]) => `<button type="button" class="mi" style="border:0;background:transparent;cursor:pointer" data-act="add:${n}">${icon(ic, 16)}<span>${n}</span></button>`).join('')}</div><div class="hint" data-nomatch hidden>Nothing to insert has that name.</div></div>`;
}

function popMenu() {
  const m = S.menu; if (!m) return '';
  const item = (act, label, ic, key = '', off = false) => `<button type="button" class="mi ${off ? 'off' : ''} ${label === 'Delete' ? 'danger' : ''}" style="width:100%;border:0;background:transparent;cursor:pointer;text-align:left" data-act="${act}" ${off ? 'disabled' : ''}>${icon(ic, 15)}<span>${label}</span><span class="k">${key}</span></button>`;
  let body = '';
  if (m.kind === 'pages') body = pageSearch() + S.pages.map((p, i) => pageRow(p, i, 'button')).join('') + '<div class="msep"></div>' + item('addpage', 'Add page', 'plus');
  else if (m.kind === 'layers') { const f = frameById(S.inside); body = f ? f.els.map((e) => item(`layer:${f.id}:${e.id}`, esc(e.text || e.type), 'box')).join('') || '<div class="mi off">Nothing inside yet.</div>' : '<div class="mi off">Open a frame to see its layers.</div>'; }
  else if (m.kind === 'frames') body = `<input class="field" data-fsearch placeholder="Find a frame" aria-label="Find a frame" value="${esc(S.fq)}">${D.frames.map((f) => frameRow(f, 'button')).join('') || '<div class="mi off">No frames yet.</div>'}${elsewhere('button')}<div class="msep"></div>${item('newframe', 'New frame', 'plus', 'B')}`;
  else if (m.kind === 'bin') body = `<div class="sec"><span>Recently deleted</span></div>${deletedRows()}`;
  else if (m.kind === 'colour') body = `<div style="padding:8px">${swatches(selEl()?.colour, 'colour')}</div>`;
  else if (m.kind === 'el') body = item('dup', 'Duplicate', 'copy', 'Ctrl D') + item('copy', 'Copy', 'copy', 'Ctrl C') + item('paste', 'Paste', 'copy', 'Ctrl V', !S.clip) + item('savecomp', 'Save as component', 'component') + '<div class="msep"></div>' + item('delete', 'Delete', 'trash', 'Del');
  else if (m.kind === 'frame') body = item('enter', 'Open', 'select', 'Enter') + item('comment', 'Comment', 'pin') + item('dup', 'Duplicate', 'copy', 'Ctrl D') + item('fsize', 'Size', 'fit-screen') + item('versions', 'Earlier versions of this frame', 'history') + '<div class="msep"></div>' + item('delframe', 'Delete', 'trash', 'Del');
  else body = item('newframe', 'New frame', 'frame', 'B') + item('paste', 'Paste', 'copy', 'Ctrl V', true);
  const top = Math.max(8, Math.min(m.y, window.innerHeight - 280));
  const style = m.x == null ? 'left:64px;bottom:24px' : `left:${Math.min(m.x, window.innerWidth - 280)}px;top:${top}px;max-height:${window.innerHeight - top - 12}px`;
  return `<div class="menu" style="position:fixed;${style}">${body}</div>`;
}

function dialog() {
  const d = S.dialog; if (!d) return '';
  return `<div class="scrim" style="position:fixed"><div class="dialog" role="dialog" aria-label="${esc(d.label || d.title)}">${d.title ? `<h3>${esc(d.title)}</h3>` : ''}<p>${esc(d.text)}</p><div class="actions">${button('dlg:no', d.no || 'Cancel')}${button('dlg:yes', d.yes, '', 'primary')}</div></div></div>`;
}

// The map shows every frame and the part of the plane in view, scaled to fit.
function mapScale(view) {
  const all = view ? [...D.frames, view] : D.frames;
  const x0 = Math.min(...all.map((f) => f.x)); const y0 = Math.min(...all.map((f) => f.y));
  const w = Math.max(...all.map((f) => f.x + f.w)) - x0; const h = Math.max(...all.map((f) => f.y + f.h)) - y0;
  const k = Math.min(124 / w, 72 / h);
  return { k, x: (v) => 8 + (v - x0) * k, y: (v) => 8 + (v - y0) * k };
}
const minimap = () => `<div class="minimap" aria-hidden="true" style="overflow:hidden">${D.frames.map((f) => `<b data-map="${f.id}"></b>`).join('')}<em></em></div>`;
function drawMap(p) {
  if (!p.querySelector('.minimap')) return;
  const z = S.zoom;
  const view = { x: -S.pan.x / z, y: -S.pan.y / z, w: p.clientWidth / z, h: p.clientHeight / z };
  const m = mapScale(view);
  const put = (n, r) => n && Object.assign(n.style, { left: m.x(r.x) + 'px', top: m.y(r.y) + 'px', width: Math.max(2, r.w * m.k) + 'px', height: Math.max(2, r.h * m.k) + 'px' });
  D.frames.forEach((f) => put(p.querySelector(`[data-map="${f.id}"]`), f));
  put(p.querySelector('.minimap em'), view);
}

function planeHtml() {
  const z = S.zoom;
  const frames = D.frames;
  const html = frames.map((f) => `<div class="fwrap ${S.inside && S.inside !== f.id ? 'dim' : ''}" data-wrap="${f.id}" style="position:absolute;left:${f.x * z + S.pan.x}px;top:${f.y * z + S.pan.y}px;">
    <div class="fname ${f.w * z < 260 ? 'tight' : ''}" style="left:0;top:-24px;max-width:${f.w * z}px" data-title="${f.id}" title="${esc(f.name)}"><span class="fnum">${D.frames.indexOf(f) + 1}</span><span class="nm">${esc(f.name)}</span>${f.madeByAI ? `<span class="aichip" title="Made by ${esc(f.madeByAI)}">${icon('sparkle', 11)}${esc(f.madeByAI)}</span>` : ''}<span class="fsize" style="font-weight:500">${f.w} × ${f.h}</span></div>
    <div class="frame ${S.inside === f.id ? 'live' : ''} ${S.notice === f.id ? 'aichanged' : ''}" data-fr="${f.id}" style="position:relative;width:${f.w * z}px;height:${f.h * z}px"><div style="width:${f.w}px;height:${f.h}px;transform:scale(${z});transform-origin:0 0;position:relative">${frameBody(f)}
    ${S.inside === f.id && !f.els.length && S.blank !== f.id ? '<div class="framehint"><b>This frame is empty</b><br>Press Insert to add your first element, or start with a layout.<br><button type="button" data-act="hidehint">Blank</button> <button type="button" data-act="layout">Sign in</button></div>' : ''}</div></div></div>`).join('');
  const art = '<svg width="180" height="96" viewBox="0 0 180 96" fill="none" aria-hidden="true"><g stroke="var(--border-strong)" stroke-width="1.5" fill="var(--panel)"><rect x="24" y="14" width="56" height="78" rx="7"/><rect x="100" y="14" width="56" height="78" rx="7"/><rect x="62" y="4" width="56" height="88" rx="7"/></g><g fill="var(--border)"><rect x="72" y="18" width="36" height="6" rx="3"/><rect x="72" y="30" width="28" height="6" rx="3"/><rect x="72" y="66" width="36" height="12" rx="4"/></g><circle cx="118" cy="80" r="12" fill="var(--accent)"/><path d="M118 74v12M112 80h12" stroke="var(--on-accent)" stroke-width="2.4" stroke-linecap="round"/></svg>';
  const tile = (act, ic, name, note, main) => `<button type="button" class="tile ${main ? 'main' : ''}" data-act="${act}">${icon(ic, 22)}<b>${name}</b><small>${note}</small></button>`;
  const empty = !D.frames.length ? `<div class="empty">${art}<b class="etitle">This canvas is empty</b><div class="hint">A frame is one screen or page you design.</div><div class="tiles">${tile('newframe', 'plus', 'Blank frame', 'Draw it yourself', true)}${tile('newsignin', 'input', 'Sign in', 'A ready screen')}${tile('fromfile:Picture', 'upload', 'From files', 'Picture, page, ZIP')}</div><div class="hint">You can also drop a file here.</div></div>` : '';
  const notice = S.notice && frameById(S.notice) ? `<div class="banner ai" id="notice" style="position:absolute;left:12px;top:12px;z-index:4">${icon('sparkle', 16)}<span>AI changed this frame</span>${button('seeversions', 'See the earlier one')}${button('nonotice', '', 'close', 'ghost', false, 'Dismiss')}</div>` : '';
  const t = S.toast ? `<div class="toast">${esc(S.toast.text)}${S.toast.action ? button('toast', S.toast.action) : '<span style="width:4px"></span>'}</div>` : '';
  const crumb = S.inside ? `<div class="float" style="left:12px;top:12px">${button('leave', 'All frames', 'chevron-left', 'ghost')}</div>` : '';
  const zoomUi = `<div class="float zoom">${button('zoomout', '', 'minus', 'ghost', false, 'Zoom out')}<span data-zoom style="width:52px;text-align:center;font-weight:700">${Math.round(z * 100)}%</span>${button('zoomin', '', 'plus', 'ghost', false, 'Zoom in')}${button('fit', 'Fit', '', 'ghost', false, 'Fit everything (0)')}</div>`;
  return `<div class="plane ${S.tool === 'Hand' || S.space ? 'handtool' : ''} ${S.tool === 'Comment' ? 'commenttool' : ''}" id="plane"><div id="stage" style="position:absolute;left:0;top:0">${html}</div>${empty}<div id="overlay"></div>${crumb}${notice}${t}${zoomUi}${S.focusMode ? `<div class="float" style="left:12px;top:12px">${button('leavefocus', 'Leave focus', 'close', 'ghost')}<span class="hint" style="padding-right:8px">F</span></div>` : S.noRight && rightWanted() ? `<div class="float" style="right:12px;top:12px">${button('showright', 'Show panel', 'panel', 'ghost')}</div>` : ''}${S.inside || !D.frames.length ? '' : minimap()}${toolBar()}${wayBar()}${commentBox()}${insertPanel()}</div>`;
}

// A comment while presenting: who wrote what, a reply box and Resolve, as on the Present boards.
const presentThread = (c) => `<div class="card thread" role="group" aria-label="Comment ${numberOf(c)}"><div class="hstack"><span class="pin" style="position:static">${numberOf(c)}</span><span class="hint">${wayName(c.kind)}</span></div>${c.msgs.map((m, i) => messageHtml(c, m, i)).join('')}${aiState(c)}${composer(c.id, S.replies[c.id] || '')}<div class="hstack">${button('resolve:' + c.id, 'Resolve', 'check')}</div></div>`;
// The sizes of today's large view (ViewportControls.tsx), by kind; w 0 is the whole stage.
const SIZES = [['desktop-1440', 'desktop', 'Desktop', 1440, 900], ['desktop-1280', 'desktop', 'Laptop', 1280, 800], ['desktop-1920', 'desktop', 'Full HD', 1920, 1080], ['desktop-full', 'desktop', 'Full (100%)', 0, 0],
  ['tablet-mini', 'tablet', 'iPad Mini', 768, 1024], ['tablet-air', 'tablet', 'iPad Air', 820, 1180], ['tablet-pro', 'tablet', 'iPad Pro', 1024, 1366],
  ['phone-android', 'phone', 'Android', 360, 800], ['phone-se', 'phone', 'iPhone SE', 375, 667], ['phone-15', 'phone', 'iPhone', 390, 844], ['phone-max', 'phone', 'iPhone Pro Max', 430, 932]];
const KIND_SIZE = { desktop: 'desktop-1280', tablet: 'tablet-air', phone: 'phone-15' };
// The size the frame is shown at: its own until a device is picked.
function viewSize(f) {
  const v = S.vp || {};
  if (v.id === 'custom') return { kind: 'custom', name: 'Custom', w: v.w, h: v.h };
  const preset = SIZES.find((x) => x[0] === (v.id || (f.w <= 480 ? 'phone-15' : f.w <= 920 ? 'tablet-air' : 'desktop-1280')));
  if (!preset) return { kind: 'frame', name: 'Frame size', w: f.w, h: f.h };
  const [, kind, name] = preset; let [, , , w, h] = preset;
  if (!w) { w = window.innerWidth - 80 - (S.pc && window.innerWidth >= 600 ? 324 : 0); h = window.innerHeight - 230; }
  return v.rot && kind !== 'desktop' ? { kind, name, w: h, h: w } : { kind, name, w, h };
}
function sizeMenu(f) {
  const v = S.vp || {};
  const row = (id, name, size) => `<button type="button" class="mi ${(v.id || (f.w <= 480 ? 'phone-15' : f.w <= 920 ? 'tablet-air' : 'desktop-1280')) === id ? 'on' : ''}" data-act="psize:${id}"><span>${name}</span><span class="k">${size}</span></button>`;
  return `<div class="menu psizes" role="menu" aria-label="Screen size">${row('frame', 'Frame size', `${f.w} × ${f.h}`)}<div class="msep"></div>${SIZES.map(([id, , name, w, h]) => row(id, name, w ? `${w} × ${h}` : '')).join('')}<div class="msep"></div>
    ${S.vpCustom || S.vpError ? `<div class="pcustom"><b>Custom size</b><div class="hstack"><label>Width <input class="field" data-cw inputmode="numeric" value="${v.w || 1280}"></label><label>Height <input class="field" data-ch inputmode="numeric" value="${v.h || 800}"></label></div>${S.vpError ? '<div class="err">Use a width and height between 200 and 3840.</div>' : ''}${button('pcustom', 'Apply', '', 'primary')}</div>` : `<button type="button" class="mi" data-act="pcustomopen"><span>Custom…</span><span class="k"></span></button>`}</div>`;
}
// Comments on the frame being presented: their pins, boxes and drawings, placed as fractions of the frame.
function presentMarks(f) {
  const list = D.comments.filter((c) => c.frame === f.id && !c.done);
  const draft = S.draft?.frame === f.id ? [{ ...S.draft, draft: true }] : [];
  return [...list, ...draft].map((c) => {
    const n = c.draft ? '+' : numberOf(c);
    const box = c.kind === 'box' ? `<div class="cmark" style="left:${c.box.x * 100}%;top:${c.box.y * 100}%;width:${c.box.w * 100}%;height:${c.box.h * 100}%"></div>` : '';
    const line = c.kind === 'draw' ? `<svg class="pdraw" viewBox="0 0 1 1" preserveAspectRatio="none"><polyline points="${c.path.map((q) => q.join(',')).join(' ')}"/></svg>` : '';
    return `${box}${line}<span class="pin ppin" style="left:${c.x * 100}%;top:${c.y * 100}%">${n}</span>`;
  }).join('');
}
// Every frame at once, each whole, in place of the stage.
function frameGrid() {
  const tall = window.innerHeight >= 860 ? 300 : 220;
  return `<div class="presentwrap"><div class="bar"><div class="title">All frames</div><div class="sub">${D.frames.length} frames</div><div class="grow"></div>${button('pall', 'Back to the frame', 'close')}</div><div class="pgrid">${D.frames.map((x, i) => {
    const k = Math.min(tall / x.h, 420 / x.w); const n = D.comments.filter((c) => c.frame === x.id && !c.done).length;
    return `<button type="button" class="gcard ${i === S.present ? 'on' : ''}" data-act="pgo:${i}" aria-label="${esc(x.name)}" aria-current="${i === S.present}"><span class="gbox" style="width:${Math.round(x.w * k)}px;height:${Math.round(x.h * k)}px"><span style="display:block;width:${x.w}px;height:${x.h}px;transform:scale(${k});transform-origin:0 0">${frameBody(x)}</span></span><span class="gname" style="width:${Math.round(x.w * k)}px"><span class="gtop"><em>${i + 1}</em><b>${esc(x.name)}</b></span><small>${x.w} × ${x.h}${n ? ` · ${n} comment${n > 1 ? 's' : ''}` : ''}</small></span></button>`;
  }).join('')}</div></div>`;
}
// A thumbnail of each frame along the foot; the one shown is ringed.
const smallFrames = () => `<div class="pstrip" role="toolbar" aria-label="Small frames">${D.frames.map((x, i) => `<button type="button" class="pthumb ${i === S.present ? 'on' : ''}" data-act="pgo:${i}" aria-label="${esc(x.name)}" aria-current="${i === S.present}"><span class="tbox" style="height:${Math.round(x.h * 64 / x.w) > 80 ? 80 : Math.round(x.h * 64 / x.w)}px"><span style="display:block;width:${x.w}px;height:${x.h}px;transform:scale(${64 / x.w});transform-origin:0 0">${frameBody(x)}</span></span><span>${esc(x.name)}</span></button>`).join('')}</div>`;
// Which body a chosen size gets.
const bodyOf = (v) => (v.kind === 'phone' ? (v.name === 'iPhone SE' ? 'se' : v.name === 'Android' ? 'android' : 'iphone') : v.kind === 'tablet' ? 'tablet' : 'window');
function deviceShell(v, z, f, screen) {
  const body = bodyOf(v); const turned = v.w > v.h && body !== 'window' && body !== 'tablet';
  const status = `<span class="dstatus"><b>9:41</b><span class="dsig"><i></i><i></i><i></i><i></i><em></em></span></span>`;
  const extras = body === 'iphone' ? '<span class="disland"></span><span class="dhome"></span>' : body === 'android' ? '<span class="dpunch"></span><span class="dhome"></span>' : body === 'tablet' ? '<span class="dhome"></span>' : '';
  const keys = body === 'iphone' || body === 'android' ? '<i class="dkey k1"></i><i class="dkey k2"></i><i class="dkey k3"></i><i class="dkey k4"></i>' : '';
  if (body === 'window') return `<div class="device desktop" data-device="${v.kind}"><div class="winbar"><span class="dots"><i></i><i></i><i></i></span><span class="address">${esc(f.name)}</span></div>${screen}</div>`;
  const lens = body === 'tablet' ? '<span class="dlens"></span>' : body === 'se' ? '<span class="dspeaker"></span><span class="dbutton"></span>' : '';
  return `<div class="device ${v.kind} ${body} ${turned ? 'turned' : ''} ${z < 0.45 ? 'tiny' : ''}" data-device="${v.kind}" style="--z:${z}">${keys}${lens}<div class="dscreen">${screen}${body === 'iphone' || body === 'android' ? status : ''}${extras}</div></div>`;
}
function presentHtml() {
  const f = D.frames[S.present];
  const v = f.fixed ? { kind: 'frame', name: 'Frame size', w: f.w, h: f.h } : viewSize(f); const outline = S.vp?.outline && v.kind !== 'frame';
  const open = D.comments.filter((c) => c.frame === f.id && !c.done);
  const h = window.innerHeight - (S.pstrip ? 310 : 200) - (S.pmark ? 56 : 0);
  const room = window.innerWidth - 80 - (S.pc && window.innerWidth >= 600 ? 324 : 0);
    // whole first; a page so long that whole would shrink it under half opens fitted to width, as today's large view does
  const pad = !outline ? 0 : bodyOf(v) === 'window' ? 40 : bodyOf(v) === 'se' ? 210 : bodyOf(v) === 'tablet' ? 48 : 26;
  const mode = S.pfit || (!outline && h / (v.h + pad) < 0.5 ? 'width' : 'whole');
  const z = S.pz || (mode === 'width' ? Math.min(1.25, (room - (outline ? 32 : 0)) / v.w) : Math.min(1.2, h / (v.h + pad), room / (v.w + (outline ? 32 : 0))));
  S.pzShown = z; S.pfitShown = mode;
  const screen = `<div class="frame" style="position:relative;flex:none;width:${v.w * z}px;height:${v.h * z}px"><div style="width:${v.w}px;height:${v.h}px;transform:scale(${z});transform-origin:0 0;position:relative;overflow:auto">${frameBody(f)}</div>${S.pc || S.pmark ? presentMarks(f) : ''}</div>`;
  const writing = S.draft?.frame === f.id ? `<div class="pcompose card" role="group" aria-label="New comment">${composer('draft', S.draft.text || '')}</div>` : '';
  const notes = S.pnotes ? `<div class="pnotes">${(f.notes || []).map((t) => `<div class="pnote">${icon('note', 14)}<span>${esc(t)}</span></div>`).join('') || '<div class="card"><div class="hint">No notes tied to this frame.</div></div>'}</div>` : '';
  const shown = outline ? deviceShell(v, z, f, screen) : screen;
  const turns = v.kind === 'tablet' || v.kind === 'phone';
  // one row of icons; the words are in the hint that shows on hover or focus
  const tool = (act, ic, label, on, off) => `<button type="button" class="dbtn ${on ? 'on' : ''}" data-act="${act}" aria-label="${label}" ${off ? 'disabled' : ''}>${icon(ic, 17)}<span class="toolhint">${label}</span></button>`;
  const kind = (k, label) => tool('pkind:' + k, k, label, v.kind === k);
  const fit = (m, ic, label) => tool('pfit:' + m, ic, label, !S.pz && mode === m);
  const sizes = f.fixed
    ? `<span class="dfixed" title="Fixed-width frame">Fixed width · ${f.w} × ${f.h}</span>`
    : `${kind('desktop', 'Desktop')}${kind('tablet', 'Tablet')}${kind('phone', 'Phone')}<button type="button" class="dsize" data-act="psizes" aria-haspopup="menu" aria-expanded="${!!S.vpMenu}" aria-label="Screen size" title="${v.name}">${Math.round(v.w)} × ${Math.round(v.h)} ${icon('chevron-down', 14)}</button>${tool('protate', 'rotate', 'Rotate', S.vp?.rot && turns, !turns)}${tool('poutline', 'outline', 'Device outline', outline, v.kind === 'frame')}`;
  const sep = '<span class="dsep"></span>';
  if (S.grid) return frameGrid();
  return `<div class="presentwrap ${S.pfocus ? 'pfocus' : ''} ${S.pmark ? 'marking' : ''}"><div class="bar pbar"><div class="title">${esc(f.name)}</div><div class="stepper">${button('prev', '', 'chevron-left', 'ghost', S.present === 0, 'Previous frame')}<span class="sub">${S.present + 1} of ${D.frames.length}</span>${button('next', '', 'chevron-right', 'ghost', S.present === D.frames.length - 1, 'Next frame')}</div><div class="grow"></div>${S.trail?.length ? button('back', 'Back', 'undo') : ''}${button('pcomments', `Comments ${open.length || ''}`, 'chat', S.pc ? 'on' : '')}${button('close', '', 'close', '', false, 'Close')}</div>
  ${S.toast ? `<div class="toast ptoast">${esc(S.toast.text)}</div>` : ''}<div class="pbody">${notes}${shown}
  ${S.pc ? `<div class="pcoms">${open.map(presentThread).join('') || '<div class="card"><div class="hint">No open comments on this frame.</div></div>'}</div>` : ''}</div>
  ${writing}${S.pfocus ? `<div class="float pshowbar">${button('pfocus', 'Show bar', '', 'ghost')}</div>` : ''}${S.pstrip ? smallFrames() : ''}${S.pmark ? wayBar(true) : ''}
  <div class="pdock">${S.vpMenu && !f.fixed ? sizeMenu(f) : ''}<div class="dock" role="toolbar" aria-label="Viewing tools">${sizes}${sep}${tool('pzoom:-1', 'minus', 'Zoom out')}<span class="pzoom" role="status" aria-label="Zoom">${Math.round(z * 100)}%</span>${tool('pzoom:1', 'plus', 'Zoom in')}${fit('whole', 'fit-screen', 'Fit screen')}${fit('width', 'fit-width', 'Fit width')}${sep}${tool('pall', 'frame', 'All frames', S.grid)}${tool('pstrip', 'thumbs', 'Small frames', S.pstrip, D.frames.length < 2)}${tool('pmark', 'chat', 'Comment', S.pmark)}${tool('pnotes', 'note', 'Notes', S.pnotes)}${tool('pfocus', 'focus', 'Focus')}</div></div></div>`;
}

const PROTO_FLOWS = [['empty', '1 · Empty canvas'], ['build', '2 · Build by hand'], ['ai', '3 · AI-made frame'], ['review', '4 · Comment'], ['present', '5 · Present']];

// A render that nobody asked for (a timer, a window resize): what is being typed stays as typed.
function rerender() {
  if (composing) { pending = true; return; }
  const a = document.activeElement;
  const attr = a?.matches?.('input,textarea') && [...a.attributes].find((x) => x.name.startsWith('data-'));
  const value = attr && a.value;
  render();
  if (!attr) return;
  const n = $root.querySelector(`[${attr.name}="${attr.value}"]`);
  if (n) n.value = value;
}
function render() {
  const guide = `<div class="guidebar"><b>Try a flow:</b>${PROTO_FLOWS.map(([k, n]) => `<button type="button" data-act="flow:${k}" class="${S.flow === k ? 'on' : ''}">${n}</button>`).join('')}${S.flow === 'ai' ? '<button type="button" data-act="aiupdate" class="pretend">Pretend the AI updates this frame</button>' : ''}</div>`;
  const a = document.activeElement;
  const attr = a?.matches?.('input,textarea') && [...a.attributes].find((x) => ['data-draft', 'data-reply', 'data-editmsg', 'data-fsearch', 'data-psearch'].includes(x.name));
  const caret = attr && [a.selectionStart, a.selectionEnd];
  const scrolls = ['.left', '.right .pane', '.pbody', '.menu', '.tbody'].map((q) => [q, $root.querySelector(q)?.scrollTop || 0]);
  const shownFrame = $root.dataset.present;
  const toolHeld = a?.matches?.('.tool:focus-visible,.way:focus-visible') && a.dataset.act;
  $root.className = `cv ${look}`;
  // another frame in Present starts fitted again
  if (S.present != null && $root.dataset.present !== String(S.present)) { S.pz = null; S.pfit = null; }
  $root.innerHTML = guide + (S.present != null ? presentHtml() + dialog() : `<div class="win" style="flex:1;border-radius:0">${S.focusMode ? '' : topBar()}<div class="body">${leftPanel()}${planeHtml()}${rightPanel()}</div></div>${popMenu()}${dialog()}`);
  $root.dataset.present = S.present ?? '';
  scrolls.forEach(([q, top]) => { const n = $root.querySelector(q); if (n && (q !== '.pbody' || shownFrame === $root.dataset.present)) n.scrollTop = top; });
  const p = planeEl();
  if (p) {
    // A panel that opens or closes moves the plane's corner; what is on the plane stays where it was on screen.
    const r = p.getBoundingClientRect();
    if (S.origin) S.pan = { x: S.pan.x + S.origin.left - r.left, y: S.pan.y + S.origin.top - r.top };
    S.origin = { left: r.left, top: r.top };
    if (S.reveal && frameById(S.reveal)) revealFrame(frameById(S.reveal));
    S.reveal = null;
    if (S.sight && frameById(S.sight)) bringIntoSight(frameById(S.sight));
    S.sight = null;
    // a thread picked from the list: pan until its pin is comfortably in sight
    const c = S.sightPin && D.comments.find((x) => x.id === S.sightPin); const f = c && frameById(c.frame);
    if (f) {
      const x = (f.x + c.x * f.w) * S.zoom + S.pan.x; const y = (f.y + c.y * f.h) * S.zoom + S.pan.y;
      if (x < 40 || x > p.clientWidth - 60 || y < 60 || y > p.clientHeight - 140) S.pan = { x: S.pan.x + p.clientWidth * 0.35 - x, y: S.pan.y + p.clientHeight * 0.3 - y };
    }
    S.sightPin = null;
    applyView();
  }
  const ed = $root.querySelector('.edit');
  if (ed) {
    ed.focus();
    const r = document.createRange(); r.selectNodeContents(ed);
    const s = window.getSelection(); s.removeAllRanges(); s.addRange(r);
    ed.addEventListener('blur', commitText);
  }
  if (attr) { const n = $root.querySelector(`[${attr.name}="${attr.value}"]`); if (n) { n.focus({ preventScroll: true }); n.setSelectionRange(...caret); } }
  if (toolHeld) $root.querySelector(`[data-act="${toolHeld}"]`)?.focus({ preventScroll: true });
  if (S.focusDraft) { $root.querySelector('[data-draft]')?.focus({ preventScroll: true }); S.focusDraft = false; }
}

const rectIn = (node, base) => { const a = node.getBoundingClientRect(); const b = base.getBoundingClientRect(); return { x: a.left - b.left, y: a.top - b.top, w: a.width, h: a.height }; };

// The comment box or thread opens beside its pin: below it, else above, and always clear of the tool bar.
function placeBox(plane, at) {
  const box = plane.querySelector('.cpop');
  if (!box) return;
  if (!at) { box.style.left = '12px'; box.style.top = '12px'; return; }
  const floor = plane.clientHeight - (S.tool === 'Comment' || S.draft ? 136 : 84);
  box.style.maxHeight = floor - 8 + 'px';
  const w = box.offsetWidth; const h = box.offsetHeight;
  // beside the frame, so what is being talked about stays in sight
  const c = threadOf() || S.draft; const fr = c && plane.querySelector(`[data-fr="${c.frame}"]`);
  if (fr) {
    const r = rectIn(fr, plane);
    const side = r.x + r.w + 12 + w <= plane.clientWidth - 4 ? r.x + r.w + 12 : r.x - w - 12 >= 4 ? r.x - w - 12 : null;
    if (side != null) { box.style.left = side + 'px'; box.style.top = clamp(at.y - 40, 8, Math.max(8, floor - h)) + 'px'; return; }
  }
  let x = at.x; let y = at.y + 8;
  if (y + h > floor) y = at.y - 36 - h;
  if (y < 8) { y = clamp(at.y - h / 2, 8, Math.max(8, floor - h)); x = at.x + 36 + w < plane.clientWidth ? at.x + 36 : at.x - w - 12; }
  box.style.left = clamp(x, 8, Math.max(8, plane.clientWidth - w - 8)) + 'px';
  box.style.top = y + 'px';
}

// Positions the stage and draws what depends on measured boxes: selection, small toolbar, pins.
function layout() {
  const plane = document.getElementById('plane'); if (!plane) return;
  const over = document.getElementById('overlay');
  let out = '';
  const marks = [...D.comments.map((c, i) => [c, i + 1]).filter(([c]) => !c.done), ...(S.draft ? [[S.draft, '+']] : [])];
  const spots = {};
  marks.forEach(([c, n]) => {
    const fr = plane.querySelector(`[data-fr="${c.frame}"]`);
    if (!fr) return;
    const r = rectIn(fr, plane);
    const on = (p) => ({ x: r.x + p[0] * r.w, y: r.y + p[1] * r.h });
    let at = on([c.x, c.y]);
    const node = c.kind === 'element' && plane.querySelector(`#stage [data-el="${c.el}"]`);
    if (node) { const e = rectIn(node, plane); at = { x: e.x + e.w, y: e.y }; out += `<div class="cmark elmark" data-mark="element" style="left:${e.x - 3}px;top:${e.y - 3}px;width:${e.w + 6}px;height:${e.h + 6}px"></div>`; }
    if (c.kind === 'box') { const a = on([c.box.x, c.box.y]); out += `<div class="cmark" data-mark="box" style="left:${a.x}px;top:${a.y}px;width:${c.box.w * r.w}px;height:${c.box.h * r.h}px"></div>`; }
    if (c.kind === 'draw') out += `<svg class="cdraw" data-mark="draw"><polyline points="${c.path.map((p) => { const q = on(p); return `${q.x},${q.y}`; }).join(' ')}"/></svg>`;
    const c_ = c === S.draft ? 'draft' : c.id; spots[c_] = at;
    const words = c === S.draft ? 'New comment' : c.msgs[0].text;
    out += `<div class="${c === S.draft ? 'newpin' : 'pin'} ${S.thread === c.id && c.id ? 'open' : ''}" ${c === S.draft ? 'data-act="closethread"' : `data-act="thread:${c.id}" tabindex="0" role="button"`} title="${esc(words)}" aria-label="${c === S.draft ? 'New comment' : `Comment ${n}: ${esc(words)}`}" style="left:${at.x}px;top:${at.y - 28}px;cursor:pointer">${n}</div>`;
  });
  placeBox(plane, spots[S.thread || 'draft']);
  const boxes = [];
  if (S.sel?.el) [S.sel.el, ...S.more].forEach((id) => { const n = plane.querySelector(`#stage [data-el="${id}"]`); if (n) boxes.push(rectIn(n, plane)); });
  else if (S.sel) { const n = plane.querySelector(`[data-fr="${S.sel.frame}"]`); if (n) boxes.push(rectIn(n, plane)); }
  (S.edit ? [] : boxes).forEach((r, i) => {
    const handles = S.sel.el && !S.more.length && !S.edit && i === 0;
    out += `<div class="sel" style="left:${r.x}px;top:${r.y}px;width:${r.w}px;height:${r.h}px">${handles ? ['nw', 'n', 'ne', 'w', 'e', 'sw', 's', 'se'].map((p) => `<i class="${p}" data-resize="${p}" style="pointer-events:auto"></i>`).join('') : ''}</div>`;
  });
  const inView = (r) => r.x < plane.clientWidth && r.y < plane.clientHeight && r.x + r.w > 0 && r.y + r.h > 0;
  if (boxes.length && !S.try && !S.draft && !S.thread && S.tool !== 'Comment' && inView(boxes[0]) && !S.drag && !S.edit && !S.shift && (S.sel.el || !S.inside)) {
    const r = boxes[0];
    const acts = S.sel.el
      ? [['menu:colour', 'Colour'], ...(TEXTUAL.includes(selEl().type) ? [['text', 'Edit text']] : []), ['dup', 'Duplicate'], ['delete', 'Delete']]
      : [['enter', 'Open'], ['comment', 'Comment'], ['dup', 'Duplicate'], ['delframe', 'Delete']];
    const w = acts.length * 96;
    const x = Math.max(8, Math.min(r.x + r.w / 2 - w / 2, plane.clientWidth - w - 8));
    const fr = rectIn(plane.querySelector(`[data-fr="${S.sel.frame}"]`), plane);
    let y = fr.y - 80; let left = x; let column = '';
    if (y < 8) y = fr.y + fr.h + 12;
    // No room above or below: stand beside the frame, never over it.
    if (y > plane.clientHeight - 124) { y = 60; column = ';flex-direction:column;align-items:stretch'; left = fr.x + fr.w + 132 < plane.clientWidth ? fr.x + fr.w + 12 : Math.max(8, fr.x - 140); }
    // low on the plane it stands to the right of the map, which has that corner
    const map = plane.querySelector('.minimap');
    if (map && !column) { const m = rectIn(map, plane); if (y + 46 > m.y && left < m.x + m.w + 8) left = m.x + m.w + 8; }
    out += `<div class="float" style="left:${left}px;top:${y}px${column}">${acts.map(([a, l]) => button(a, l, '', 'ghost')).join('')}</div>`;
  }
  over.innerHTML = out;
  const note = document.getElementById('notice');
  const under = note && plane.querySelector(`[data-fr="${S.notice}"]`);
  if (under) {
    const r = rectIn(under, plane);
    note.style.left = Math.max(8, Math.min(r.x + r.w / 2 - note.offsetWidth / 2, plane.clientWidth - note.offsetWidth - 8)) + 'px';
    note.style.top = Math.min(r.y + r.h + 8, plane.clientHeight - 132) + 'px';
  }
}

// ---- actions ----------------------------------------------------------------------
function addElement(type, extra, agreed) {
  const f = frameById(S.inside || S.sel?.frame) || D.frames[0];
  if (!f) { toast('Add a frame first.'); return; }
  if (!agreed && f.els.some((x) => x.moving)) { S.insert = false; S.sel = S.sel || { frame: f.id }; guard(() => addElement(type, extra, true), f.id); return; }
  const e = make(type, extra);
  change(() => {
    const at = S.sel?.el ? f.els.findIndex((x) => x.id === S.sel.el) + 1 : f.els.length;
    frameById(f.id).els.splice(at, 0, e);
  });
  if (S.inside !== f.id) enter(f.id);
  S.sel = { frame: f.id, el: e.id }; S.insert = false; S.tab = 'Properties';
}
function newFrame(signin) {
  const n = D.frames.length;
  const x = n ? Math.max(...D.frames.map((f) => f.x + f.w)) + 50 : 60;
  const f = signin ? signInFrame(x, 60) : { id: uid(), name: `Frame ${n + 1}`, x, y: 60, w: 360, h: 600, els: [] };
  change(() => D.frames.push(f));
  S.sel = { frame: f.id }; enter(f.id); S.menu = null; S.choose = false;
}
function deleteSelection() {
  if (S.sel?.el) {
    const ids = [S.sel.el, ...S.more];
    change(() => { const f = frameById(S.sel.frame); f.els = f.els.filter((e) => !ids.includes(e.id)); });
    S.sel = null; S.more = [];
    toast('Deleted', 'Undo', undo);
  } else if (S.sel) {
    const f = selFrame();
    change(() => { D.frames = D.frames.filter((x) => x.id !== f.id); D.deleted.unshift(f); });
    S.sel = null; if (S.inside) leaveFrame();
    toast(`“${f.name}” deleted`, 'Undo', undo);
  }
}
const QUESTION = 'If you edit this part by hand, it stays as it looks now and stops moving. You can bring the old one back from the frame’s menu.';
// Any change by hand to a frame that still moves (made by AI) is asked about first.
// The AI mark says who saved last, so a change by hand takes it away (Undo brings it back).
const byHand = (fid) => { const f = frameById(fid); if (f?.madeByAI) f.handEdited = true; };

function guard(run, fid = S.sel?.frame || S.inside) {
  if (!frameById(fid)?.els.some((x) => x.moving)) { run(); byHand(fid); render(); return; }
  S.dialog = { label: 'Edit this frame by hand', text: QUESTION, yes: 'Edit', run: () => {
    change(() => {
      const f = frameById(fid);
      D.versions.unshift({ id: uid(), frame: f.id, label: 'Before you edited by hand', data: JSON.stringify(f) });
      f.els.forEach((x) => { if (x.moving) x.moving = false; });
    });
    run();
    byHand(fid);
  } };
  render();
}
function commitText() {
  const ed = $root.querySelector('.edit');
  if (!ed || !S.edit) return;
  const id = S.edit; const value = ed.textContent.trim();
  S.edit = null;
  const e = elById(S.sel.frame, id);
  const changed = e && value && value !== e.text;
  setTimeout(() => (changed ? guard(() => change(() => { elById(S.sel.frame, id).text = value; })) : render()), 0);
}
function setLook() {
  look = look === 'light' ? 'dark' : 'light';
  try { localStorage.setItem('canvas-proto-look', look); } catch (e) { /* storage may be off */ }
}

// Starts a comment on a frame. at: {x, y} of the pin as fractions of the frame, and the mark: {el, box, path}.
// Words already written move with it.
function startDraft(frame, at) {
  S.draft = { frame, kind: 'pin', ...at, text: S.draft?.text || '' };
  S.thread = null; S.tool = 'Select'; S.focusDraft = true;
}
function sendToAi(list) {
  if (!list.length) return;
  list.forEach((c) => { c.ai = 'working'; c.sent = c.msgs.length; S.inflight.add(c.id); });
  const state = S;
  setTimeout(() => answer(state, list.map((c) => c.id)), 3200);
}
// The pretend AI: changes the frame as the words ask, then says what it did.
function answer(state, ids) {
  if (S !== state) return; // the flow was started again
  if (S.edit || composing || down) { setTimeout(() => answer(state, ids), 500); return; }
  ids.forEach((id) => S.inflight.delete(id));
  const todo = D.comments.filter((c) => ids.includes(c.id) && c.ai === 'working');
  if (!todo.length) return;
  change(() => todo.forEach((c) => {
    const live = D.comments.find((x) => x.id === c.id); const f = frameById(live.frame);
    live.ai = live.more ? 'waiting' : null;
    if (!f) return;
    D.versions.unshift({ id: uid(), frame: f.id, label: 'Changed by AI', data: JSON.stringify(f) });
    live.msgs.push({ by: AI, text: applyAsk(f, live) });
    f.madeByAI = AI;
  }));
  // replies written while it worked are the next job
  const more = D.comments.filter((c) => c.more);
  more.forEach((c) => { delete c.more; });
  if (S.aiMode === 'once') sendToAi(more.filter((c) => !c.done));
  rerender();
}
// The element a comment is about: the one it is pinned to, else the one nearest its pin.
function targetOf(f, c) {
  const own = f.els.find((e) => e.id === c.el);
  if (own) return own;
  const y = c.y * f.h;
  const near = f.els.map((e) => { const n = document.querySelector(`#stage [data-el="${e.id}"]`); return { e, d: n ? Math.abs(n.offsetTop + n.offsetHeight / 2 - y) : Infinity }; }).sort((a, b) => a.d - b.d);
  return near[0]?.e;
}
function applyAsk(f, c) {
  // what was sent and not yet read; a reply written while the AI was working waits for the next pass
  const words = c.msgs.slice(c.read || 0, c.sent).filter((m) => m.by !== AI).map((m) => m.text).join(' ').toLowerCase();
  c.read = c.sent;
  const about = /tiêu đề|title|heading/.test(words) ? f.els.find((e) => e.type === 'Heading') : /nút|button/.test(words) ? f.els.find((e) => e.type === 'Button') : null;
  const e = (c.el && targetOf(f, c)) || about || targetOf(f, c);
  if (!e) return 'Mình đã xem, frame này chưa có gì để sửa.';
  const name = e.type === 'Heading' ? 'tiêu đề' : e.type === 'Button' ? 'nút' : 'phần này';
  const colour = [[/xanh lá|green/, '#2e6f40', 'xanh lá'], [/xanh dương|blue/, '#2f6fb0', 'xanh dương'], [/tím|violet|purple/, '#6d5dd3', 'tím'], [/màu cam|orange/, '#e2793d', 'cam']].find(([re]) => re.test(words));
  if (colour) { e.colour = colour[1]; return `Xong. Mình đã đổi ${name} sang màu ${colour[2]}.`; }
  if (/sát|chật|giãn|thưa|spacing/.test(words)) { f.gap = Math.min(40, (f.gap || 16) + 12); return 'Xong. Mình đã giãn các phần ra cho thoáng.'; }
  if (/trống|empty/.test(words)) { if (!f.els.some((x) => x.text === 'Quên mật khẩu?')) f.els.push(make('Link', { text: 'Quên mật khẩu?' })); return 'Xong. Mình đã thêm dòng “Quên mật khẩu?” vào chỗ trống.'; }
  if (/(^|\s)(to|lớn)(\s|$|[.,!])|bigger|larger/.test(words)) {
    if (e.type === 'Button') { e.h = Math.min(64, e.h + 10); e.fs = Math.min(19, (e.fs || 15) + 2); } else { e.fs = e.type === 'Heading' ? 29 : 18; e.h = Math.max(e.h, e.type === 'Heading' ? 42 : 26); }
    return `Xong. Mình đã làm ${name} to hơn.`;
  }
  return 'Mình đã xem. Bạn muốn đổi gì: màu, cỡ chữ hay khoảng cách?';
}
function sendComment() {
  const t = (S.draft?.text || '').trim(); const pics = filesOf('draft').map((f) => f.name);
  if ((!t && !pics.length) || uploading('draft')) return;
  const { text, ...at } = S.draft;
  change(() => D.comments.push({ id: uid(), ...at, msgs: [{ by: 'You', text: t, pics }], done: false, ai: 'waiting' }));
  S.draft = null; delete S.preview.draft; delete S.files.draft;
  if (S.present != null) { S.pmark = false; S.pc = true; }
  if (S.aiMode === 'once') sendToAi([D.comments[D.comments.length - 1]]);
}
function reply(id) {
  const v = (S.replies[id] || '').trim(); const pics = filesOf(id).map((f) => f.name);
  if ((!v && !pics.length) || uploading(id)) return;
  change(() => {
    const c = D.comments.find((x) => x.id === id);
    c.msgs.push({ by: 'You', text: v, pics });
    if (S.inflight.has(id)) c.more = true; else c.ai = 'waiting';
  });
  delete S.replies[id]; delete S.preview[id]; delete S.files[id];
  const c = D.comments.find((x) => x.id === id);
  if (S.aiMode === 'once' && c.ai === 'waiting') sendToAi([c]);
}
function saveEdit() {
  const ed = S.editing; if (!ed || !ed.text.trim()) return;
  change(() => Object.assign(D.comments.find((c) => c.id === ed.id).msgs[ed.i], { text: ed.text.trim(), edited: true }));
  S.editing = null;
}
const editDirty = () => { const ed = S.editing; return Boolean(ed) && ed.text !== D.comments.find((c) => c.id === ed.id)?.msgs[ed.i]?.text; };
function dropEdit(then = () => {}) {
  const drop = () => { S.editing = null; then(); };
  if (!editDirty()) drop();
  else S.dialog = { label: 'Discard your changes?', text: 'The comment stays as it was.', yes: 'Discard', run: drop };
}
function openThread(id) {
  const c = D.comments.find((x) => x.id === id); if (!c) return;
  S.thread = id; S.menu = null; S.tab = 'Comments'; S.showRight = true; S.noRight = false; S.sightPin = id;
}
// Drops the new comment; words already written are asked about first.
function discardDraft() {
  const drop = () => { S.draft = null; delete S.preview.draft; delete S.files.draft; };
  if (!(S.draft.text || '').trim() && !filesOf('draft').length) drop();
  else S.dialog = { label: 'Discard this comment?', text: 'The words you wrote will be lost.', yes: 'Discard', run: drop };
}
const boxOf = (key) => document.querySelector(key === 'draft' ? '[data-draft]' : `[data-reply="${key}"]`);
const focusBox = (key) => boxOf(key)?.focus({ preventScroll: true });
function markUp(kind, key) {
  const t = boxOf(key); if (!t) return;
  let [from, to] = [t.selectionStart, t.selectionEnd];
  const mark = { bold: '**', italic: '*', code: '`' }[kind];
  if (mark) {
    const words = t.value.slice(from, to);
    const put = words ? words.split('\n').map((l) => l.replace(/^(- )?(.*)$/, (m, list = '', rest) => list + (rest ? mark + rest + mark : ''))).join('\n') : mark + mark;
    t.setRangeText(put, from, to, 'end');
    const lead = words.startsWith('- ') ? 2 : 0;
    t.setSelectionRange(from + lead + mark.length, from + put.length - mark.length);
  } else {
    if (to > from && t.value[to - 1] === '\n') to -= 1;
    from = t.value.slice(0, from).lastIndexOf('\n') + 1;
    const end = t.value.indexOf('\n', to); to = end < 0 ? t.value.length : end;
    t.setRangeText(t.value.slice(from, to).split('\n').map((l) => (l.startsWith('- ') ? l : '- ' + l)).join('\n'), from, to, 'end');
  }
  t.dispatchEvent(new Event('input', { bubbles: true })); t.focus();
}
// A copy of a whole frame, placed after the rightmost one.
function duplicateFrame(f) {
  const c = JSON.parse(JSON.stringify(f));
  Object.assign(c, { id: uid(), name: `${f.name} copy`, x: Math.max(...D.frames.map((x) => x.x + x.w)) + 50 });
  c.els.forEach((x) => { x.id = uid(); });
  change(() => D.frames.push(c));
  if (S.inside) leaveFrame();
  S.sel = { frame: c.id }; S.more = []; S.sight = c.id;
}
// Present: zoom by hand from what is shown, between 10% and 300%.
function presentZoom(z) { S.pz = clamp(z, 0.1, 3); render(); }
function act(a) {
  const [name, ...rest] = a.split(':'); const arg = rest.join(':');
  const keepMenu = name === 'menu' || name === 'addpage';
  const e = selEl();
  switch (name) {
    case 'flow': reset(arg); return;
    case 'undo': undo(); return;
    case 'fsearch': S.fsearch = !S.fsearch; S.fq = ''; render(); $root.querySelector('[data-fsearch]')?.focus(); return;
    case 'pkind': S.vp = { ...S.vp, id: KIND_SIZE[arg], rot: false, outline: arg !== 'desktop' || S.vp?.outline }; S.pz = null; S.pfit = null; S.vpMenu = false; break;
    case 'psizes': S.vpMenu = !S.vpMenu; S.vpError = false; break;
    case 'psize': S.vp = { ...S.vp, id: arg, rot: false }; S.pz = null; S.pfit = null; S.vpMenu = false; break;
    case 'pcustom': { const w = Number($root.querySelector('[data-cw]').value); const hh = Number($root.querySelector('[data-ch]').value);
      if (!(w >= 200 && w <= 3840 && hh >= 200 && hh <= 3840)) { S.vpError = true; break; }
      S.vp = { ...S.vp, id: 'custom', w: Math.round(w), h: Math.round(hh), rot: false }; S.vpError = false; S.vpMenu = false; S.pz = null; S.pfit = null; break; }
    case 'protate': S.vp = { ...S.vp, rot: !S.vp?.rot }; S.pz = null; break;
    case 'poutline': S.vp = { ...S.vp, outline: !S.vp?.outline }; break;
    case 'pzoom': presentZoom(S.pzShown * (arg === '1' ? 1.25 : 0.8)); return;
    case 'pfit': S.pfit = arg; S.pz = null; break;
    case 'pall': S.menu = null; S.grid = !S.grid; break;
    case 'pgo': S.present = +arg; S.grid = false; break;
    case 'goto': { const c = D.comments.find((x) => x.id === arg); if (c && (c.frame === 'plane' || frameById(c.frame))) { if (S.inside) leaveFrame(); openThread(arg); } break; }
    case 'choose': S.choose = true; break;
    case 'nochoose': S.choose = false; break;
    case 'hidehint': S.blank = S.inside; break;
    case 'advanced': S.advanced = !S.advanced; break;
    case 'back': S.present = S.trail.pop(); break;
    case 'hideright': if (S.sel || S.inside) S.noRight = true; S.showRight = false; break;
    case 'showright': S.noRight = false; break;
    case 'hideleft': S.leftPin = 'fold'; break;
    case 'showleft': S.leftPin = 'open'; break;
    case 'leavefocus': S.focusMode = false; break;
    case 'way': S.way = arg; break;
    case 'pstrip': S.pstrip = !S.pstrip; break;
    case 'pnotes': S.pnotes = !S.pnotes; break;
    case 'pfocus': S.pfocus = !S.pfocus; S.vpMenu = false; S.grid = false; break;
    case 'pmark': S.pmark = !S.pmark; break;
    case 'show': S.show = arg; break;
    case 'aimode': S.aiMode = arg; break;
    case 'sendai': { const list = D.comments.filter((c) => c.ai === 'waiting' && !c.done); sendToAi(list); toast(`Sent ${list.length} ${list.length === 1 ? 'comment' : 'comments'} to AI`); break; }
    case 'thread': if (arg) openThread(arg); else S.thread = null; break;
    case 'closethread': S.thread = null; break;
    case 'editmsg': {
      const [id, i] = arg.split(':');
      const start = () => { S.editing = { id, i: +i, text: D.comments.find((c) => c.id === id).msgs[+i].text }; };
      if (S.editing?.id === id && S.editing.i === +i) break;
      dropEdit(start); render();
      const t = !S.dialog && document.querySelector('[data-editmsg]'); if (t) { t.focus({ preventScroll: true }); t.setSelectionRange(t.value.length, t.value.length); }
      return;
    }
    case 'saveedit': saveEdit(); break;
    case 'noedit': dropEdit(); break;
    case 'attach': {
      const list = [...filesOf(arg), { name: filesOf(arg).length ? `ảnh-${filesOf(arg).length + 1}.png` : 'ảnh-mẫu.png', busy: true }];
      S.files[arg] = list;
      const state = S;
      setTimeout(() => { if (S !== state) return; list.forEach((f) => { f.busy = false; }); rerender(); }, 900);
      render(); focusBox(arg); return;
    }
    case 'unattach': { const [key, i] = arg.split(':'); S.files[key].splice(+i, 1); render(); focusBox(key); return; }
    case 'ticket': { S.ticket += 1; const key = `KAN-${S.ticket}`; change(() => { D.comments.find((c) => c.id === arg).ticket = key; }); toast(`Ticket ${key} created`); break; }
    case 'comments':
      if (!arg && rightOpen() && S.tab === 'Comments') { S.showRight = false; S.tab = 'Properties'; S.thread = null; }
      else { S.tab = 'Comments'; S.showRight = true; S.noRight = false; }
      break;
    case 'comment': {
      const at = S.menu?.kind === 'frame' && S.menu.at;
      startDraft(S.sel.frame, at || { x: 0.5, y: 0.5 });
      break;
    }
    case 'style': if (e) guard(() => change(() => { const x = elById(S.sel.frame, S.sel.el); x.type = arg; x.h = arg === 'Heading' ? 36 : 22; })); return;
    case 'bin': S.bin = true; break;
    case 'binclose': S.bin = false; break;
    case 'notyet': toast('This is drawn on the design boards; the prototype does not do it.'); break;
    case 'redo': redo(); return;
    case 'look': setLook(); break;
    case 'tab':
      if (arg === 'History' && rightOpen() && S.tab === 'History') { S.tab = 'Properties'; S.showRight = false; }
      else { S.tab = arg; S.showRight = true; S.noRight = false; }
      break;
    case 'addpage': { let n = S.pages.length + 1; while (S.pages.includes(`Page ${n}`)) n += 1; S.pages = [...S.pages, `Page ${n}`]; S.pq = ''; break; }
    case 'page': gotoPage(+arg); break;
    case 'pfind': gotoPage(+rest[0]); S.sel = { frame: rest[1] }; S.tab = 'Properties'; S.sight = rest[1]; break;
    case 'menu': S.menu = S.menu?.kind === arg ? null : { kind: arg, x: S.anchor?.right + 8, y: S.anchor?.top }; if (arg === 'colour') S.menu = { kind: 'colour', x: window.innerWidth / 2, y: window.innerHeight / 2 }; break;
    case 'pick': S.sel = { frame: arg }; S.more = []; if (S.inside) leaveFrame(); S.tab = 'Properties'; S.sight = arg; break;
    case 'layer': { const [f, id] = arg.split(':'); S.sel = { frame: f, el: id }; S.more = []; break; }
    case 'fsize': S.sel = { frame: S.sel?.frame }; S.menu = null; S.tab = 'Properties'; render(); $root.querySelector('[data-preset]')?.focus(); return;
    case 'newframe': newFrame(false); break;
    case 'newsignin': newFrame(true); break;
    case 'layout': change(() => { frameById(S.inside).els = signInFrame(0, 0).els; }); break;
    case 'enter': enter(S.sel.frame); break;
    case 'leave': leaveFrame(); S.sel = S.sel ? { frame: S.sel.frame } : null; break;
    case 'insert': S.insert = !S.insert; if (S.insert && !S.inside && D.frames.length) { enter(S.sel?.frame || D.frames[0].id); S.sel = { frame: S.inside }; } break;
    case 'add': addElement(arg); break;
    case 'tool': if (arg === 'Note' || arg === 'Arrow') { toast('This is drawn on the design boards; the prototype does not do it.'); break; } S.tool = arg; S.insert = false; if (arg === 'Frame') { newFrame(false); S.tool = 'Select'; } if (arg === 'Text') { if (S.inside) addElement('Text'); S.tool = 'Select'; } break;
    case 'colour': if (e) guard(() => change(() => { [S.sel.el, ...S.more].forEach((id) => { elById(S.sel.frame, id).colour = arg; }); })); S.menu = null; if (S.dialog) return; break;
    case 'text': S.edit = S.sel.el; break;
    case 'dup': if (!e && selFrame()) { duplicateFrame(selFrame()); break; } if (e) { guard(() => { const c = { ...e, id: uid() }; change(() => { const f = frameById(S.sel.frame); f.els.splice(f.els.findIndex((x) => x.id === e.id) + 1, 0, c); }); S.sel = { frame: S.sel.frame, el: c.id }; }); return; } break;
    case 'copy': if (e) { S.clip = { ...e }; toast('Copied'); } break;
    case 'paste': if (S.clip) addElement(S.clip.type, { ...S.clip, id: uid() }); break;
    case 'delete': guard(deleteSelection); return;
    case 'delframe': S.sel = { frame: S.sel.frame }; deleteSelection(); break;
    case 'flow_in_line': break;
    case 'free': guard(() => { if (!e.free) { const n = document.querySelector(`#stage [data-el="${e.id}"]`); const body = n.closest('.fbody'); change(() => { elById(S.sel.frame, e.id).free = { x: n.offsetLeft - body.offsetLeft, y: n.offsetTop - body.offsetTop }; }); } }); return;
    case 'align': guard(() => { change(() => [S.sel.el, ...S.more].forEach((id) => { const x = elById(S.sel.frame, id); if (x.free) x.free.x = Math.round((selFrame().w - x.w) / 2); })); toast('Centred'); }); return;
    case 'dist': toast('Already the same gaps'); break;
    case 'savecomp': if (e) { change(() => { D.components = [...(D.components || []), { ...e }]; }); S.tab = 'Shared styles'; S.showRight = true; toast('Saved as a component'); } break;
    case 'usecomp': addElement(D.components[+arg].type, { ...D.components[+arg], id: uid() }); break;
    case 'restore': { const f = D.deleted[+arg]; change(() => { D.frames.push(f); D.deleted.splice(+arg, 1); }); S.sel = { frame: f.id }; S.bin = false; S.toast = null; break; }
    case 'versions': case 'seeversions': if (name === 'seeversions') S.sel = { frame: S.notice }; S.tab = 'History'; S.noRight = false; S.notice = null; break;
    case 'nonotice': S.notice = null; break;
    case 'bring': { const v = D.versions.find((x) => x.id === arg); change(() => { const i = D.frames.findIndex((f) => f.id === v.frame); const back = JSON.parse(v.data); if (i < 0) D.frames.push(back); else D.frames[i] = back; }); S.sel = { frame: v.frame }; toast('Brought back', 'Undo', undo); break; }
    case 'aiupdate': {
      const f = D.frames.find((x) => x.madeByAI); if (!f) break;
      change(() => { D.versions.unshift({ id: uid(), frame: f.id, label: 'Changed by AI', data: JSON.stringify(f) }); delete f.handEdited; const h = f.els.find((x) => x.type === 'Heading'); if (h) h.text = 'Báo cáo tuần này (AI)'; });
      S.notice = f.id; break;
    }
    case 'send': sendComment(); break;
    case 'nodraft': discardDraft(); break;
    case 'reply': reply(arg); break;
    case 'ctab': { const [name_, key] = arg.split(':'); S.preview[key] = name_ === 'Preview'; render(); document.querySelector(key === 'draft' ? '[data-draft]' : `[data-reply="${key}"]`)?.focus(); return; }
    case 'md': { const [kind, key] = arg.split(':'); markUp(kind, key); return; }
    case 'copylink': toast('Link copied'); break;
    case 'delthread': change(() => { D.comments = D.comments.filter((c) => c.id !== arg); }); S.thread = null; toast('Comment deleted', 'Undo', undo); break;
    case 'resolve': change(() => { D.comments.find((c) => c.id === arg).done = true; }); if (S.thread === arg) S.thread = null; toast('Resolved', 'Undo', undo); break;
    case 'reopen': change(() => { D.comments.find((c) => c.id === arg).done = false; }); S.show = 'open'; break;
    case 'present': S.grid = false; S.present = Math.max(0, D.frames.findIndex((f) => f.id === S.sel?.frame)); S.pc = false; S.menu = null; break;
    case 'close': S.present = null; S.pfocus = false; S.pmark = false; S.vpMenu = false; S.toast = null; S.trail = []; S.grid = false; S.pz = null; break;
    case 'prev': S.present = Math.max(0, S.present - 1); break;
    case 'next': S.present = Math.min(D.frames.length - 1, S.present + 1); break;
    case 'pcomments': S.pc = !S.pc; break;
    case 'done': if (S.inside) leaveFrame(); S.sel = null; S.showRight = false; D.frames.forEach((f) => D.versions.unshift({ id: uid(), frame: f.id, label: 'When you pressed Done', data: JSON.stringify(f) })); toast('Saved. In the app the editor closes here.'); break;
    case 'zoomin': zoomTo(S.zoom * 1.25); return;
    case 'zoomout': zoomTo(S.zoom * 0.8); return;
    case 'fit': fit(); return;
    case 'toast': { const run = S.toast?.run; S.toast = null; if (run) { run(); return; } break; }
    case 'dlg': { const d = S.dialog; S.dialog = null; if (arg === 'yes') d.run(); break; }
    default: break;
  }
  if (!keepMenu && name !== 'colour') S.menu = null;
  if (name === 'free') return;
  if (name === 'flow') return;
  render();
}

// ---- pointer and keys ----------------------------------------------------------------
let down = null; let lastClick = { key: '', at: 0 };

document.addEventListener('pointerdown', (ev) => {
  const t = ev.target;
  const panning = S.present == null && (S.space || S.tool === 'Hand' || ev.button === 1) && t.closest('#plane') && !t.closest('.float,.toast,.banner,.empty,.cpop');
  if (panning) {
    if (S.edit) commitText();
    down = { kind: 'pan', hand: true, x: ev.clientX, y: ev.clientY, pan: { ...S.pan } };
    ev.preventDefault(); return;
  }
  if (t.closest('.edit')) return;
  if (t.dataset.resize) { down = { kind: 'resize', dir: t.dataset.resize, x: ev.clientX, y: ev.clientY, w: selEl().w, h: selEl().h, saved: snap() }; ev.preventDefault(); return; }
  if (t.closest('[data-act]') || t.closest('input,select,textarea,.menu,.dialog,.alabel,.pfill')) return;
  if (S.edit) { commitText(); return; }
  const el = t.closest('[data-el]'); const fr = t.closest('[data-fr]') || t.closest('[data-title]');
  const frameId = fr?.dataset.fr || fr?.dataset.title;
  if (S.present != null) {
    if (S.pmark) return;
    const e = el && elById(el.dataset.frame, el.dataset.el);
    if (e?.link) {
      const i = D.frames.findIndex((f) => f.id === e.link);
      if (i >= 0) { S.trail = [...(S.trail || []), S.present]; S.present = i; } else toast('This goes to a frame that was deleted.');
      render();
    }
    return;
  }
  if (!t.closest('#plane') || t.closest('.float,.toast,.banner,.empty,.cpop')) return;
  // the browser's own focus change is cancelled below, so leave a text field or a button by hand (Space pans again)
  if (document.activeElement?.matches('input,textarea,select,button')) document.activeElement.blur();
  S.menu = null; S.insert = false;
  if (ev.button === 2) return;
  if (S.tool === 'Comment' && !frameId) { toast('Click on a frame to comment.'); render(); return; }
  if (S.tool === 'Comment' && frameId) {
    ev.preventDefault();
    const fr_ = document.querySelector(`[data-fr="${frameId}"]`).getBoundingClientRect();
    const frac = (x, y) => [clamp((x - fr_.left) / fr_.width, 0, 1), clamp((y - fr_.top) / fr_.height, 0, 1)];
    if (S.way === 'element') {
      if (!el) { toast('Click an element of a frame.'); render(); return; }
      const r = el.getBoundingClientRect(); const [x, y] = frac(r.right, r.top);
      startDraft(frameId, { kind: 'element', el: el.dataset.el, x, y }); render(); return;
    }
    const [x, y] = frac(ev.clientX, ev.clientY);
    if (S.way === 'pin') { startDraft(frameId, { x, y }); render(); return; }
    down = { kind: 'mark', way: S.way, x: ev.clientX, y: ev.clientY, frame: frameId, frac, from: [x, y], path: [[x, y]] };
    return;
  }
  down = { x: ev.clientX, y: ev.clientY, el: el?.dataset.el, frame: frameId, shift: ev.shiftKey, pan: { ...S.pan } };
  if (!frameId) down.kind = 'pan';
  else if (el && S.inside === frameId) { down.kind = 'el'; const n = el; down.ox = n.offsetLeft; down.oy = n.offsetTop; }
  else if (!S.inside) { down.kind = 'frame'; const f = frameById(frameId); down.fx = f.x; down.fy = f.y; }
  else down.kind = 'blank';
  ev.preventDefault();
});

document.addEventListener('pointermove', (ev) => {
  document.querySelector('.chover')?.classList.remove('chover');
  if (S.tool === 'Comment' && S.way === 'element' && !down) ev.target.closest?.('#stage [data-el]')?.classList.add('chover');
  if (!down) return;
  const dx = ev.clientX - down.x; const dy = ev.clientY - down.y;
  if (!down.moved && Math.hypot(dx, dy) < 4) return;
  down.moved = true;
  const z = S.zoom;
  if (down.kind === 'mark') {
    down.to = down.frac(ev.clientX, ev.clientY); down.path.push(down.to);
    const p = planeEl(); const r = rectIn(p.querySelector(`[data-fr="${down.frame}"]`), p);
    p.querySelector('.drawing')?.remove();
    const live = down.way === 'box'
      ? `<div class="cmark drawing dashed" style="left:${r.x + Math.min(down.from[0], down.to[0]) * r.w}px;top:${r.y + Math.min(down.from[1], down.to[1]) * r.h}px;width:${Math.abs(down.to[0] - down.from[0]) * r.w}px;height:${Math.abs(down.to[1] - down.from[1]) * r.h}px"></div>`
      : `<svg class="cdraw drawing"><polyline points="${down.path.map(([a, b]) => `${r.x + a * r.w},${r.y + b * r.h}`).join(' ')}"/></svg>`;
    document.getElementById('overlay').insertAdjacentHTML('beforeend', live);
    return;
  }
  if (down.kind === 'resize') {
    const e = selEl();
    if (/[ew]/.test(down.dir)) e.w = Math.max(16, Math.min(selFrame().w, Math.round(down.w + (down.dir.includes('w') ? -dx : dx) / z * 2)));
    if (/[ns]/.test(down.dir)) e.h = Math.max(4, Math.min(selFrame().h - 40, Math.round(down.h + (down.dir.includes('n') ? -dy : dy) / z)));
    const n = document.querySelector(`#stage [data-el="${e.id}"]`); n.style.width = e.w + 'px'; n.style.height = e.h + 'px';
    S.drag = true; layout();
    document.getElementById('overlay').insertAdjacentHTML('beforeend', `<div class="badge" style="left:${ev.clientX - document.getElementById('plane').getBoundingClientRect().left + 12}px;top:${ev.clientY - document.getElementById('plane').getBoundingClientRect().top + 12}px">${e.w} × ${e.h}</div>`);
  } else if (down.kind === 'pan') {
    S.pan = { x: down.pan.x + dx, y: down.pan.y + dy }; applyView();
  } else if (down.kind === 'frame') {
    const f = frameById(down.frame); f.x = down.fx + dx / z; f.y = down.fy + dy / z;
    const w = document.querySelector(`[data-wrap="${f.id}"]`); w.style.left = f.x * z + S.pan.x + 'px'; w.style.top = f.y * z + S.pan.y + 'px';
    S.drag = true; layout();
  } else if (down.kind === 'el') {
    const e = elById(down.frame, down.el);
    if (S.sel?.el !== e.id) { S.sel = { frame: down.frame, el: e.id }; S.more = []; S.tab = 'Properties'; render(); }
    const n = document.querySelector(`#stage [data-el="${e.id}"]`);
    S.drag = true;
    if (e.free) {
      const fr = frameById(down.frame); let x = Math.max(0, Math.min(fr.w - e.w, down.ox + dx / z)); const y = Math.max(0, Math.min(fr.h - e.h, down.oy + dy / z));
      const centre = (fr.w - e.w) / 2; const snapped = Math.abs(x - centre) < 6; if (snapped) x = centre;
      down.to = { x: Math.round(x), y: Math.round(y) };
      n.style.left = down.to.x + 'px'; n.style.top = down.to.y + 'px'; layout();
      if (snapped) { const p = document.getElementById('plane'); const r = rectIn(n, p); document.getElementById('overlay').insertAdjacentHTML('beforeend', `<div class="guide-v" style="left:${r.x + r.w / 2}px;top:0;height:${p.clientHeight}px"></div>`); }
    } else {
      n.style.transform = `translate(${dx / z}px,${dy / z}px)`; n.style.opacity = '.8'; n.style.zIndex = 3;
      const others = [...document.querySelectorAll(`#stage [data-el][data-frame="${down.frame}"]`)].filter((x) => x !== n && !elById(down.frame, x.dataset.el).free);
      let before = others.find((o) => ev.clientY < o.getBoundingClientRect().top + o.getBoundingClientRect().height / 2);
      down.before = before ? before.dataset.el : null;
      layout();
      const p = document.getElementById('plane'); const last = others[others.length - 1];
      if (before || last) { const r = rectIn(before || last, p); document.getElementById('overlay').insertAdjacentHTML('beforeend', `<div class="dropmark" style="left:${r.x}px;top:${before ? r.y - 9 : r.y + r.h + 6}px;width:${r.w}px"></div>`); }
    }
  }
});

document.addEventListener('pointerup', (ev) => {
  const d = down; down = null;
  if (!d) return;
  S.drag = null;
  // a drag between two clicks is not a double click
  if (d.moved || d.hand) lastClick = { key: '', at: 0 };
  if (d.kind === 'mark') {
    if (!d.moved) startDraft(d.frame, { x: d.from[0], y: d.from[1] });
    else {
      const xs = d.path.map((p) => p[0]); const ys = d.path.map((p) => p[1]);
      const box = { x: Math.min(...xs), y: Math.min(...ys), w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys) };
      if (d.way === 'box') { const b = { x: Math.min(d.from[0], d.to[0]), y: Math.min(d.from[1], d.to[1]), w: Math.abs(d.to[0] - d.from[0]), h: Math.abs(d.to[1] - d.from[1]) }; startDraft(d.frame, { kind: 'box', box: b, x: b.x + b.w, y: b.y }); }
      else startDraft(d.frame, { kind: 'draw', path: d.path, x: box.x + box.w, y: box.y });
    }
    render(); return;
  }
  if (d.kind === 'resize') {
    const now = snap();
    if (now === d.saved) { render(); return; }
    const x = selEl(); const size = { w: x.w, h: x.h };
    D = JSON.parse(d.saved);
    guard(() => change(() => Object.assign(selEl(), size)));
    return;
  }
  if (d.moved) {
    if (d.kind === 'frame') { const f = frameById(d.frame); const to = { x: f.x, y: f.y }; f.x = d.fx; f.y = d.fy; change(() => Object.assign(frameById(d.frame), to)); S.sel = { frame: d.frame }; }
    else if (d.kind === 'el') {
      const e = elById(d.frame, d.el);
      const apply = () => {
        if (e.free && d.to) change(() => { elById(d.frame, d.el).free = d.to; });
        else if (!e.free) {
          const f = frameById(d.frame); const ids = f.els.map((x) => x.id).filter((i) => i !== e.id);
          ids.splice(d.before ? ids.indexOf(d.before) : ids.length, 0, e.id);
          if (ids.join() !== f.els.map((x) => x.id).join()) change(() => { const fr = frameById(d.frame); fr.els = ids.map((i) => fr.els.find((x) => x.id === i)); });
        }
      };
      guard(apply, d.frame); return;
    }
    render(); return;
  }
  // a click without movement
  if (d.hand) return;
  const key = `${d.frame || ''}/${d.el || ''}`; const now = Date.now();
  const double = lastClick.key === key && now - lastClick.at < 450;
  lastClick = { key, at: now };
  if (S.thread) S.thread = null;
  if (!d.frame) { S.sel = null; S.more = []; S.showRight = false; if (!S.draft) S.tab = 'Properties'; if (S.inside) leaveFrame(); }
  else if (S.inside !== d.frame) {
    if (double) { enter(d.frame); S.sel = { frame: d.frame }; } else { if (S.inside) leaveFrame(); S.sel = { frame: d.frame }; S.more = []; }
  } else if (d.el) {
    if (double && TEXTUAL.includes(elById(d.frame, d.el).type)) { S.sel = { frame: d.frame, el: d.el }; S.more = []; S.edit = d.el; }
    else if (d.shift && S.sel?.el && S.sel.el !== d.el) S.more = [...new Set([...S.more, d.el])];
    else { S.sel = { frame: d.frame, el: d.el }; S.more = []; }
    S.tab = S.tab === 'History' ? 'Properties' : S.tab;
    if (S.tab !== 'Comments') S.tab = 'Properties';
  } else { S.sel = { frame: d.frame }; S.more = []; }
  render();
});

document.addEventListener('click', (ev) => {
  const a = ev.target.closest('[data-act]');
  if (!a || a.disabled) return;
  if (a.dataset.act === 'flow') return;
  S.anchor = a.getBoundingClientRect();
  act(a.dataset.act);
});
document.addEventListener('contextmenu', (ev) => {
  if (!ev.target.closest('#plane') || ev.target.closest('.cpop') || S.present != null) return;
  ev.preventDefault();
  const el = ev.target.closest('[data-el]'); const fr = ev.target.closest('[data-fr]');
  if (el && S.inside) { S.sel = { frame: el.dataset.frame, el: el.dataset.el }; S.menu = { kind: 'el', x: ev.clientX, y: ev.clientY }; }
  else if (fr) { const r = fr.getBoundingClientRect(); S.sel = { frame: fr.dataset.fr }; S.more = []; S.menu = { kind: 'frame', x: ev.clientX, y: ev.clientY, at: { x: (ev.clientX - r.left) / r.width, y: (ev.clientY - r.top) / r.height } }; }
  else S.menu = { kind: 'plane', x: ev.clientX, y: ev.clientY };
  render();
});

// Presenting with the comment tool: a click or a drag marks the frame instead of using it.
let pdown = null;
const fracIn = (node, ev) => { const r = node.getBoundingClientRect(); return [clamp((ev.clientX - r.left) / r.width, 0, 1), clamp((ev.clientY - r.top) / r.height, 0, 1)]; };
document.addEventListener('pointerdown', (ev) => {
  const fr = S.present != null && S.pmark && ev.target.closest('.presentwrap .frame');
  if (!fr) return;
  ev.preventDefault();
  pdown = { fr, from: fracIn(fr, ev), path: [fracIn(fr, ev)], el: ev.target.closest('[data-el]')?.dataset.el };
});
document.addEventListener('pointermove', (ev) => { if (pdown) pdown.path.push(fracIn(pdown.fr, ev)); });
document.addEventListener('pointerup', (ev) => {
  if (!pdown) return;
  const d = pdown; pdown = null;
  const to = fracIn(d.fr, ev); const id = D.frames[S.present].id;
  const moved = Math.abs(to[0] - d.from[0]) + Math.abs(to[1] - d.from[1]) > 0.02;
  if (S.way === 'box' && moved) { const b = { x: Math.min(d.from[0], to[0]), y: Math.min(d.from[1], to[1]), w: Math.abs(to[0] - d.from[0]), h: Math.abs(to[1] - d.from[1]) }; startDraft(id, { kind: 'box', box: b, x: b.x + b.w, y: b.y }); }
  else if (S.way === 'draw' && moved) { const xs = d.path.map((q) => q[0]); const ys = d.path.map((q) => q[1]); startDraft(id, { kind: 'draw', path: d.path, x: Math.max(...xs), y: Math.min(...ys) }); }
  else if (S.way === 'element' && d.el) startDraft(id, { kind: 'element', el: d.el, x: to[0], y: to[1] });
  else startDraft(id, { x: to[0], y: to[1] });
  render();
});
// while marking, a click on the frame must not follow its link
document.addEventListener('click', (ev) => { if (S.present != null && S.pmark && ev.target.closest('.presentwrap .frame')) { ev.stopPropagation(); ev.preventDefault(); } }, true);

// The wheel moves the plane; Ctrl or ⌘ + wheel (and a trackpad pinch) zooms at the pointer.
document.addEventListener('wheel', (ev) => {
  if (S.present != null && (ev.ctrlKey || ev.metaKey) && ev.target.closest('.presentwrap')) {
    ev.preventDefault(); presentZoom(S.pzShown * Math.exp(-ev.deltaY * (ev.deltaMode === 1 ? 16 : 1) * 0.0022)); return;
  }
  const p = ev.target.closest('#plane');
  if (!p || ev.target.closest('.menu') || (ev.target.closest('.cpop') && !ev.ctrlKey && !ev.metaKey)) return;
  ev.preventDefault();
  const unit = ev.deltaMode === 1 ? 16 : ev.deltaMode === 2 ? p.clientHeight : 1;
  const dx = ev.deltaX * unit; const dy = ev.deltaY * unit;
  if (ev.ctrlKey || ev.metaKey) { const r = p.getBoundingClientRect(); zoomTo(S.zoom * Math.exp(-dy * 0.0022), ev.clientX - r.left, ev.clientY - r.top); return; }
  const side = ev.shiftKey && !dx;
  S.pan = { x: S.pan.x - (side ? dy : dx), y: S.pan.y - (side ? 0 : dy) };
  applyView();
}, { passive: false });

// Input methods (Vietnamese, Japanese…): nothing redraws or acts on a key while a word is being composed.
let composing = false; let pending = false;
document.addEventListener('compositionstart', () => { composing = true; });
document.addEventListener('compositionend', () => { composing = false; if (pending) { pending = false; setTimeout(rerender, 0); } });

// "@" in a comment offers people and AIs. Drawn into the box itself: typing never redraws the page.
let mention = null;
function closeMention() { mention?.list.remove(); mention = null; }
function drawMention() {
  mention.list.innerHTML = mention.items.map(([n, k], i) => `<button type="button" role="option" aria-selected="${i === mention.i}" class="${i === mention.i ? 'on' : ''}" data-mention="${i}">${avatar(n)}<span>${esc(n)}</span><em>${k}</em></button>`).join('');
}
function offerMention(t) {
  closeMention();
  const before = t.value.slice(0, t.selectionStart);
  const m = before.match(/(^|\s)@([^@\n]{0,20})$/);
  if (!m) return;
  const q = m[2].toLowerCase();
  const items = PEOPLE.filter(([n]) => n.toLowerCase().startsWith(q));
  if (!items.length) return;
  const list = document.createElement('div'); list.className = 'mentions'; list.setAttribute('role', 'listbox'); list.setAttribute('aria-label', 'Mention');
  t.after(list);
  mention = { t, items, i: 0, from: before.length - q.length - 1, list }; drawMention();
}
function pickMention(i) {
  const { t, items, from } = mention;
  t.setRangeText(`@${items[i][0]} `, from, t.selectionStart, 'end');
  closeMention();
  t.dispatchEvent(new Event('input', { bubbles: true })); t.focus({ preventScroll: true });
}
document.addEventListener('pointerdown', (ev) => {
  const m = ev.target.closest('[data-mention]');
  if (m && mention) { ev.preventDefault(); pickMention(+m.dataset.mention); }
});

document.addEventListener('input', (ev) => {
  if (ev.target.dataset.editmsg !== undefined) { if (S.editing) S.editing.text = ev.target.value; return; }
  if (ev.target.dataset.draft !== undefined) { if (S.draft) S.draft.text = ev.target.value; offerMention(ev.target); return; }
  if (ev.target.dataset.reply) { S.replies[ev.target.dataset.reply] = ev.target.value; offerMention(ev.target); return; }
  if (ev.target.dataset.fsearch !== undefined || ev.target.dataset.psearch !== undefined) {
    const frames = ev.target.dataset.fsearch !== undefined; const q = ev.target.value.trim().toLowerCase();
    if (frames) S.fq = q; else S.pq = q;
    document.querySelectorAll(`[data-act^="${frames ? 'pick:' : 'page:'}"][data-name]`).forEach((r) => { r.style.display = r.dataset.name.toLowerCase().includes(q) ? '' : 'none'; });
    if (frames) document.querySelectorAll('[data-act^="pfind:"]').forEach((r) => { r.style.display = q && r.dataset.name.toLowerCase().includes(q) ? '' : 'none'; });
    return;
  }
  if (ev.target.dataset.search === undefined) return;
  const q = ev.target.value.trim().toLowerCase();
  ev.target.parentElement.querySelectorAll('[data-act^="add:"]').forEach((b) => { b.style.display = b.textContent.toLowerCase().includes(q) ? '' : 'none'; });
  const none = ev.target.parentElement.querySelector('[data-nomatch]'); if (none) none.hidden = [...ev.target.parentElement.querySelectorAll('[data-act^="add:"]')].some((b) => b.style.display !== 'none');
});
document.addEventListener('change', (ev) => {
  const t = ev.target;
  if (t.dataset.field) {
    const v = Number(t.value); const k = t.dataset.field;
    if (!Number.isFinite(v) || v < 0 || t.value.trim() === '') { toast('Type a number, for example 280.'); render(); return; }
    if (k === 'fw' || k === 'fh') guard(() => change(() => { selFrame()[k[1]] = clamp(Math.round(v), k === 'fw' ? 320 : 120, 50000); }));
    else guard(() => change(() => { selEl()[k] = v; }));
  } else if (t.dataset.words !== undefined) { guard(() => change(() => { selEl().text = t.value || selEl().text; })); }
  else if (t.dataset.pos) { const v = Number(t.value); const f = selFrame(); const x = selEl(); if (!Number.isFinite(v)) { toast('Type a number, for example 40.'); render(); return; } guard(() => change(() => { const el = selEl(); el.free = { ...el.free, [t.dataset.pos]: Math.max(0, Math.min(t.dataset.pos === 'x' ? f.w - x.w : f.h - x.h, v)) }; })); }
  else if (t.dataset.fname !== undefined) { change(() => { selFrame().name = t.value || 'Frame'; }); render(); }
  else if (t.dataset.link !== undefined) { guard(() => change(() => { selEl().link = t.value || null; })); }
});

function holdSpace(on) {
  S.space = on;
  planeEl()?.classList.toggle('handtool', on || S.tool === 'Hand');
}
document.addEventListener('keyup', (ev) => {
  if (ev.key === ' ') holdSpace(false);
  if (ev.key === 'Shift') { S.shift = false; layout(); }
});
window.addEventListener('blur', () => holdSpace(false));
document.addEventListener('keydown', (ev) => {
  // Enter and Escape belong to the input method while it is composing a word.
  if (ev.isComposing || ev.keyCode === 229) return;
  const mod = ev.ctrlKey || ev.metaKey;
  if (ev.key === 'Shift' && !ev.target.closest('input,textarea,.edit')) { S.shift = true; layout(); }
  const typing = ev.target.closest('input,textarea,select,.edit');
  if (mention && mention.t === ev.target && !mod) {
    const n = mention.items.length;
    if (ev.key === 'ArrowDown' || ev.key === 'ArrowUp') { ev.preventDefault(); mention.i = (mention.i + (ev.key === 'ArrowDown' ? 1 : n - 1)) % n; drawMention(); return; }
    if (ev.key === 'Enter' || ev.key === 'Tab') { ev.preventDefault(); pickMention(mention.i); return; }
    if (ev.key === 'Escape') { ev.preventDefault(); closeMention(); return; }
  }
  if (ev.key === 'Enter' && mod && ev.target.dataset.editmsg !== undefined) { ev.preventDefault(); saveEdit(); render(); return; }
  if (ev.key === 'Enter' && (ev.target.matches?.('.pin[data-act],.thcard'))) { ev.preventDefault(); act(ev.target.dataset.act); return; }
  if (ev.key === 'Enter' && mod && (ev.target.dataset.reply || ev.target.dataset.draft !== undefined)) {
    ev.preventDefault();
    if (ev.target.dataset.reply) reply(ev.target.dataset.reply); else sendComment();
    render(); return;
  }
  if (ev.key === 'Enter' && ev.target.classList?.contains('edit')) { ev.preventDefault(); commitText(); return; }
  if (ev.key === 'Escape') {
    // Presenting, Escape leaves the reply box first; the words stay.
    if (S.present != null && ev.target.dataset?.reply !== undefined) { ev.preventDefault(); ev.target.blur(); return; }
    if (S.present != null && S.vpMenu) { ev.preventDefault(); S.vpMenu = false; render(); return; }
    // A search field comes first: Escape empties the page search and closes the frame search.
    if (ev.target.dataset?.psearch !== undefined) { ev.preventDefault(); S.pq = ''; render(); return; }
    if (ev.target.dataset?.fsearch !== undefined) { ev.preventDefault(); S.fq = ''; S.fsearch = false; S.menu = null; render(); return; }
    ev.preventDefault();
    if (down?.moved) { const d = down; down = null; S.drag = null; if (d.kind === 'frame') Object.assign(frameById(d.frame), { x: d.fx, y: d.fy }); if (d.kind === 'resize') D = JSON.parse(d.saved); }
    else if (S.menu || S.dialog || S.insert) { S.menu = null; S.dialog = null; S.insert = false; }
    else if (S.editing && S.editing.id === S.thread) dropEdit();
    else if (S.draft && !S.thread) discardDraft();
    else if (S.thread) S.thread = null; else if (S.present != null) { if (S.pmark) S.pmark = false; else if (S.grid) S.grid = false; else if (S.pfocus) S.pfocus = false; else if (S.pc) S.pc = false; else S.present = null; }
    else if (S.edit) { commitText(); return; }
    else if (S.tool !== 'Select') S.tool = 'Select';
    else if (S.sel?.el) { S.sel = { frame: S.sel.frame }; S.more = []; }
    else if (S.inside && S.sel) S.sel = null;
    else if (S.inside) leaveFrame();
    else if (S.bin) S.bin = false;
    else if (S.focusMode) S.focusMode = false;
    else if (S.sel) S.sel = null;
    else if (S.showRight) { S.showRight = false; S.tab = 'Properties'; }
    render(); return;
  }
  if (typing || S.dialog) return;
  const k = ev.key.toLowerCase();
  if (ev.key === ' ' && S.present == null) {
    // a button reached with the keyboard keeps Space for itself
    if (ev.target.closest('button:focus-visible')) return;
    ev.preventDefault(); holdSpace(true); return;
  }
  if ((ev.key === 'Enter') && ev.target.closest('button')) return;
  if (S.present == null && mod && (k === '=' || k === '+')) { ev.preventDefault(); zoomTo(S.zoom * 1.25); return; }
  if (S.present == null && mod && k === '-') { ev.preventDefault(); zoomTo(S.zoom * 0.8); return; }
  if (S.present == null && mod && k === '0') { ev.preventDefault(); fit(); return; }
  if ((ev.ctrlKey || ev.metaKey) && k === 'z') { ev.preventDefault(); if (ev.shiftKey) redo(); else undo(); return; }
  if ((ev.ctrlKey || ev.metaKey) && k === 'y') { ev.preventDefault(); redo(); return; }
  if ((ev.ctrlKey || ev.metaKey) && k === 'd') { ev.preventDefault(); act('dup'); return; }
  if ((ev.ctrlKey || ev.metaKey) && k === 'c') { act('copy'); return; }
  if ((ev.ctrlKey || ev.metaKey) && k === 'v') { act('paste'); return; }
  if (S.present != null && (k === '+' || k === '=')) { ev.preventDefault(); act('pzoom:1'); return; }
  if (S.present != null && k === '-') { ev.preventDefault(); act('pzoom:-1'); return; }
  if (S.present != null && k === '0') { ev.preventDefault(); if (S.pz === 1) { S.pz = null; render(); } else presentZoom(1); return; }
  if (S.present != null && k === 'f') { act('pfocus'); return; }
  if (S.present != null && k === 'c') { act('pmark'); return; }
  if (S.present != null) { if (ev.key === 'ArrowRight') act('next'); if (ev.key === 'ArrowLeft') act('prev'); return; }
  if (mod) return;
  if (k === '0') { fit(); return; }
  if (k === '1') { const r = selectionRects()[0]; if (r) { const p = planeEl(); S.zoom = 1; S.pan = { x: Math.max(16, (p.clientWidth - r.w) / 2) - r.x, y: Math.max(48, (p.clientHeight - r.h) / 2) - r.y }; applyView(); } else zoomTo(1); return; }
  if (k === '2') { const r = selectionRects(); if (r.length) fit(r); return; }
  if (ev.shiftKey && k === 'd') { act('look'); return; }
  if (k === 'f') { S.focusMode = !S.focusMode; render(); return; }
  if ((ev.key === 'Delete' || ev.key === 'Backspace') && S.sel) { ev.preventDefault(); if (S.sel.el) guard(deleteSelection); else { deleteSelection(); render(); } return; }
  const tools = { v: 'Select', h: 'Hand', b: 'Frame', t: 'Text', n: 'Note', a: 'Arrow', c: 'Comment' };
  if (ev.key === '?') { act('notyet'); return; }
  if (tools[k]) { act('tool:' + tools[k]); return; }
  if (k === '/') { ev.preventDefault(); act('insert'); return; }
  if (k === 'p' && D.frames.length) { act('present'); return; }
  if (ev.key === 'Enter' && S.sel && !S.sel.el) { act('enter'); return; }
  if (ev.key.startsWith('Arrow') && selEl()?.free) {
    ev.preventDefault();
    const step = ev.shiftKey ? 10 : 1; const dx = ev.key === 'ArrowLeft' ? -step : ev.key === 'ArrowRight' ? step : 0; const dy = ev.key === 'ArrowUp' ? -step : ev.key === 'ArrowDown' ? step : 0;
    guard(() => change(() => { const e = selEl(); const f = selFrame(); e.free = { x: Math.max(0, Math.min(f.w - e.w, e.free.x + dx)), y: Math.max(0, Math.min(f.h - e.h, e.free.y + dy)) }; }));
  }
});

// "In line" button: put a freely placed element back in order.
document.addEventListener('click', (ev) => {
  if (ev.target.closest('[data-act="flow"]') && selEl()?.free) guard(() => change(() => { delete elById(S.sel.frame, S.sel.el).free; }));
});
window.addEventListener('resize', () => rerender());

const wanted = new URLSearchParams(location.search).get('flow');
reset(START[wanted] ? wanted : 'empty');
