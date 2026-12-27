s=open('hb.js').read()
def r(a,b,n=1):
    global s
    assert s.count(a)>=1,a[:60]
    s=s.replace(a,b) if n==0 else s.replace(a,b,n)
r("const NAMES","const ZH = 154;\nconst NAMES")
r("this.state = { ...INIT, toast: '', prev: '',","this.state = { ...INIT, toast: '', prev: null, own: INIT.own || {}, sel: {}, q: '', cat: 'now', snap: INIT.edit ? { layout: INIT.layout, own: INIT.own || {} } : null,")
r("toast: t, prev: prev || ''","toast: t, prev: prev || null"); r("toast: '', prev: '' }), 5000","toast: '', prev: null }), 5000")
# --- arranging
r("say(t, prev) {","""// ---- widgets on the grid: c counts from the left, r from the bottom row
name() { return this.state.preview ? 'wish' : this.state.layout; }
items(st) { const s = st || this.state, n = s.preview ? 'wish' : s.layout; return s.own[n] || LAYS[n]; }
hasBoard() { const n = this.name(); return n === 'full' || n === 'board'; }
maxRows() { return this.hasBoard() ? CFG.maxR : CFG.tall ? 9 : 5; }
rows(l) { return Math.max(1, ...l.map((i) => i.r + SIZE[i.id][1])); }
hit(l, id, c, r) { const [w, h] = SIZE[id]; return l.filter((i) => i.id !== id && i.c < c + w && c < i.c + SIZE[i.id][0] && i.r < r + h && r < i.r + SIZE[i.id][1]); }
spot(l, id) { const [w, h] = SIZE[id]; for (let r = 0; r + h <= this.maxRows(); r++) for (let c = 0; c + w <= CFG.nc; c++) if (!this.hit(l, id, c, r).length) return { id: id, c: c, r: r }; return null; }
put(l, id, c, r) { // others in the way take its old place, or the first free one
  const [w, h] = SIZE[id], was = l.find((i) => i.id === id); c = Math.max(0, Math.min(CFG.nc - w, c)); r = Math.max(0, Math.min(this.maxRows() - h, r));
  const away = this.hit(l, id, c, r); let o = l.filter((i) => i.id !== id && !away.includes(i)).concat({ id: id, c: c, r: r }); let dx = 0;
  for (const a of away) { const [aw, ah] = SIZE[a.id]; let p = null; if (was && was.c + dx + aw <= CFG.nc && was.r + ah <= this.maxRows() && !this.hit(o, a.id, was.c + dx, was.r).length) { p = { id: a.id, c: was.c + dx, r: was.r }; dx += aw; } p = p || this.spot(o, a.id); if (!p) return null; o.push(p); }
  return o;
}
save(l) { this.setState({ own: { ...this.state.own, [this.name()]: l } }); }
full(id) { this.say('No room left for ' + SIZE[id].join(' × ') + ' squares. Take a widget off first.'); }
add(id, at) { const l = this.items(), had = this.rows(l), p = at ? this.put(l, id, at.c, at.r) : (this.spot(l, id) && l.concat(this.spot(l, id))); if (!p) return this.full(id); this.save(p); this.say(LABEL[id] + (this.hasBoard() && this.rows(p) > had ? ' is on Home. The board gave it a row.' : ' is on Home')); }
drop(id) { this.save(this.items().filter((i) => i.id !== id)); this.say(LABEL[id] + ' is off Home. Its data stays on the board.'); }
size(from, to) { const l = this.items(), was = l.find((i) => i.id === from), o = l.filter((i) => i.id !== from), p = this.put(o, to, was.c, was.r); if (!p) return this.say('No room for that size'); this.save(p); }
step(id, c, r) { const p = this.put(this.items(), id, c, r); if (p) this.save(p); else this.say('No room there'); }
drag(e, id, fresh) {
  if (e.button) return; e.preventDefault(); const el = fresh ? e.currentTarget : e.currentTarget.parentElement, scr = el.closest('.scr'), box = scr.getBoundingClientRect(), k = box.width / CFG.W, sx = e.clientX, sy = e.clientY;
  const [w, h] = SIZE[id], W = w * ZH - 14, H = h * ZH - 14, mark = scr.querySelector('.drop'); let node = el, x, y, moved = false, at = null; const it = this.items().find((i) => i.id === id);
  if (fresh) { x = (sx - box.left) / k - W / 2; y = (sy - box.top) / k - H / 2; } else { x = CFG.x0 + it.c * ZH; y = CFG.H - 86 - it.r * ZH - H; }
  const move = (m) => { const dx = (m.clientX - sx) / k, dy = (m.clientY - sy) / k; if (!moved && Math.hypot(dx, dy) < 6) return;
    if (!moved) { moved = true; if (fresh) { node = document.createElement('div'); node.append(el.firstElementChild.firstElementChild.cloneNode(true)); node.style.cssText = 'position:absolute;pointer-events:none;left:' + x + 'px;top:' + y + 'px'; scr.append(node); } node.style.zIndex = 20; node.style.transition = 'none'; }
    node.style.transform = 'translate(' + dx + 'px,' + dy + 'px) scale(1.03)'; const c = Math.max(0, Math.min(CFG.nc - w, Math.round((x + dx - CFG.x0) / ZH))), r = Math.round((CFG.H - 86 - H - y - dy) / ZH);
    at = r > -2 && r + h <= this.maxRows() ? { c: c, r: Math.max(0, r) } : null; mark.style.display = at ? 'block' : 'none'; if (at) mark.style.cssText += ';left:' + (CFG.x0 + at.c * ZH) + 'px;top:' + (CFG.H - 86 - at.r * ZH - H) + 'px;width:' + W + 'px;height:' + H + 'px'; };
  const end = () => { removeEventListener('pointermove', move); removeEventListener('pointerup', end); removeEventListener('pointercancel', end); mark.style.display = 'none'; if (!moved) return; if (fresh) node.remove(); else { node.style.transform = ''; node.style.zIndex = ''; node.style.transition = ''; } if (at) { if (fresh && !it) this.add(id, at); else this.step(id, at.c, at.r); } };
  addEventListener('pointermove', move); addEventListener('pointerup', end); addEventListener('pointercancel', end);
}
edit(gal) { this.setState({ edit: true, gal: gal, menu: '', toast: '', snap: this.state.edit ? this.state.snap : { layout: this.state.layout, own: this.state.own } }); }
say(t, prev) {""")
r("tall = CFG.k === '916'","tall = CFG.tall")
r("const hasBoard = !s.preview && (n === 'board' || n === 'full'), rows = CFG.k === '169' || CFG.k === '219' ? 4 : 3, U = rows * 2 - 1;",
"""const hasBoard = this.hasBoard(), list = this.items(), shelf = this.rows(list), rows = Math.min(CFG.board, (tall ? CFG.maxR + 2 : CFG.total) - shelf), U = tall ? Math.max(3, 5 - Math.max(0, shelf - 3)) : rows * 2 - 1;""")
r("boardY = tall ? 616 : top(n === 'full' ? 5 : rows + 1);","boardY = tall ? top(shelf) - 2 * (63 + 77 * U) - 14 * 2 : top(shelf + rows);")
r("(tall && i > 2 ? 462 : 0)","(tall && i > 2 ? 77 * (U + 1) : 0)")
r("this.say({ board","this.say({ board"); r("const was = s.layout; set({ layout: id","const was = { layout: s.layout, own: s.own }; set({ layout: id")
r("const was = s.layout; set({ preview: false","const was = { layout: s.layout, own: s.own }; set({ preview: false")
r("move: () => this.say('Widgets can be moved now, see Arrange')","move: () => this.edit(false)")
r("reset: () => { set({ layout: 'board', preview: false }); this.say('Board layout is as it came'); }","reset: () => { const was = { layout: s.layout, own: s.own }; set({ layout: 'full', own: {}, preview: false }); this.say('Every layout is as it came', was); }")
r("undoGo: () => set({ layout: s.prev, toast: '', prev: '' })","undoGo: () => set({ ...s.prev, toast: '', prev: null })")
r("  return { is: is,","""  const on = {}, w = {}, f = {}; Object.keys(SIZE).forEach((id) => { const i = list.find((x) => x.id === id), h = SIZE[id][1], fam = FAM.find((x) => x.sizes.some((z) => z.ids.includes(id))), z = fam.sizes.findIndex((x) => x.ids.includes(id)), nx = fam.sizes[(z + 1) % fam.sizes.length];
    on[id] = !!i; w[id] = { x: i ? CFG.x0 + i.c * ZH : 0, y: i ? CFG.H - 86 - i.r * ZH - (h * ZH - 14) : 0, down: (e) => this.drag(e, id), off: () => this.drop(id), more: fam.sizes.length > 1, next: nx.s, grow: () => this.size(id, nx.ids[0]),
      key: (e) => { const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] }[e.key]; if (d) { e.preventDefault(); this.step(id, i.c + d[0], i.r + d[1]); } else if (e.key === 'Delete' || e.key === 'Backspace') this.drop(id); } }; });
  const q = s.q.trim().toLowerCase(); let shown = 0;
  FAM.forEach((x) => { const have = x.sizes.flatMap((z) => z.ids).filter((id) => on[id]), many = x.sizes[0].ids.length, all_ = have.length >= many, cur = have.length && many === 1 ? x.sizes.findIndex((z) => z.ids.includes(have[0])) : s.sel[x.id] || 0;
    const show = q ? (x.name + ' ' + x.desc).toLowerCase().includes(q) : s.cat === 'now' ? !!x.why : x.cat === s.cat; if (show) shown++; const id = x.sizes[cur].ids.find((y) => !on[y]) || x.sizes[cur].ids[0];
    const o = { show: show, text: !q && s.cat === 'now' ? x.why : x.desc, btn: all_ ? 'Take off' : many > 1 && have.length ? 'Add another' : 'Add', cls: all_ ? 'bt l' : 'bt', go: () => all_ ? this.drop(have[0]) : this.add(id), down: (e) => this.drag(e, id, true), on: all_ };
    x.sizes.forEach((z, i) => { o['s' + i] = i === cur; o['c' + i] = i === cur ? 'zs on' : 'zs'; o['g' + i] = () => have.length ? (i !== cur && this.size(have[0], z.ids[0])) : set({ sel: { ...s.sel, [x.id]: i } }); }); f[x.id] = o; });
  const free = []; if (s.edit) for (let r = 0; r < shelf; r++) for (let c = 0; c < CFG.nc; c++) if (!list.some((i) => i.c <= c && c < i.c + SIZE[i.id][0] && i.r <= r && r < i.r + SIZE[i.id][1])) free.push({ x: CFG.x0 + c * ZH, y: top(r + 1) });
  const gal = !!(s.edit && s.gal), side = n === 'side', cats = CATS.map((x) => ({ name: x[1], n: x[0] === 'now' ? FAM.filter((y) => y.why).length : FAM.filter((y) => y.cat === x[0]).length, cls: !q && s.cat === x[0] ? 'mi on' : 'mi', go: () => set({ cat: x[0], q: '' }) }));
  return { on: on, w: w, f: f, free: free, edit: !!s.edit, gal: gal, arr: !!s.edit && !s.gal, live: !s.edit, chipOn: hasBoard && !s.edit, jig: s.edit ? 'jg' : 'no', boardO: s.edit ? .4 : 1, boardP: s.edit ? 'none' : 'auto', cats: cats, catT: q ? 'Found ' + shown : CATS.find((x) => x[0] === s.cat)[1], nofind: shown === 0, q: s.q, typeQ: (e) => set({ q: e.target.value }), clearQ: () => set({ q: '' }),
    galX: side ? CFG.x0 + 3 * ZH : CFG.x0, galW: side ? CFG.W - 2 * CFG.x0 - 3 * ZH : CFG.W - 2 * CFG.x0, galH: side ? CFG.H - 86 - 44 : top(Math.min(3, Math.max(2, shelf))) - 18 - 44, toastY: s.edit ? CFG.H - 66 : 48,
    openGal: () => this.edit(true), menuGal: (e) => { e.preventDefault(); this.edit(false); }, hold: () => { clearTimeout(this.lp); this.lp = setTimeout(() => this.edit(false), 550); }, unhold: () => clearTimeout(this.lp), closeGal: () => set({ gal: false }), done: () => { const was = s.snap; set({ edit: false, gal: false }); this.say('Saved', was); }, back: () => set({ ...s.snap, toast: '' }),
    is: is,""")
r("'Backlog.', elsewhere","'Backlog.', elsewhere") if "'Backlog.', elsewhere" in s else None
open('hc.js','w').write(s)
