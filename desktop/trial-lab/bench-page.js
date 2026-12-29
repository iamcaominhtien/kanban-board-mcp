const q = new URLSearchParams(location.search);
const way = q.get('way'), fps = Number(q.get('fps'));
const COLOURS = ['#d9604c', '#4f86c6', '#6aa84f', '#c79a2e', '#8e6bbf', '#3f9c94'];
const P = 6, W = 72, H = 108;
var frames = 0;
const holder = document.getElementById('c');
if (q.get('paint') === '1') {
  const c = document.getElementById('painting');
  c.width = innerWidth * devicePixelRatio; c.height = innerHeight * devicePixelRatio;
  const b = c.getContext('2d'); b.scale(devicePixelRatio, devicePixelRatio);
  const g = b.createLinearGradient(0, 0, 0, innerHeight); g.addColorStop(0, '#22334a'); g.addColorStop(1, '#f7dca8');
  b.fillStyle = g; b.fillRect(0, 0, innerWidth, innerHeight);
  for (let i = 0; i < 4000; i++) { b.fillStyle = `rgb(255 240 210 / ${Math.random() * 5}%)`; b.fillRect(Math.random() * innerWidth, Math.random() * innerHeight, 40, 3); }
} else document.getElementById('painting').remove();
function character(b, colour, step, ox = 0) {
  const k = (x, y, w, h, f) => { b.fillStyle = f; b.fillRect(ox + x * P, y * P, w * P, h * P); };
  b.clearRect(ox, 0, W, H);
  k(3, 0, 6, 2, '#3b2a20'); k(3, 2, 6, 5, '#f1c9a5'); k(4, 4, 1, 1, '#22201d'); k(7, 4, 1, 1, '#22201d'); k(2, 7, 8, 6, colour);
  k(1, 7 + step, 1, 5, '#f1c9a5'); k(10, 8 - step, 1, 5, '#f1c9a5'); k(3, 13, 2, 5 - step, '#2d3440'); k(7, 13, 2, 4 + step, '#2d3440');
}
const canvas = (w, h) => Object.assign(document.createElement('canvas'), { width: w, height: h });
let move = () => {};
const at = (i, t) => { const w = innerWidth - W, s = (i / 6 * 2 * w + t / 1000 * (40 + i * 9)) % (2 * w); return [s < w ? s : 2 * w - s, innerHeight - H - 12 - (i % 3) * 34, Math.floor(t / 250 + i) % 2]; };
if (way === 'now') {
  const list = COLOURS.map((c) => { const e = canvas(W, H); holder.append(e); return [e, e.getContext('2d'), c]; });
  move = (t) => list.forEach(([e, b, c], i) => { const [x, y, s] = at(i, t); character(b, c, s); e.style.transform = `translate(${x.toFixed(1)}px,${y}px)`; });
} else if (way === 'sprites') { // two pictures drawn once, moved and shown in turn
  const list = COLOURS.map((c) => [0, 1].map((s) => { const e = canvas(W, H); character(e.getContext('2d'), c, s); holder.append(e); return e; }));
  move = (t) => list.forEach((two, i) => { const [x, y, s] = at(i, t); two.forEach((e, n) => { e.style.transform = `translate(${n === s ? Math.round(x) : -200}px,${y}px)`; }); });
} else if (way === 'one') { // one canvas as wide as the screen
  const e = canvas(innerWidth, H + 90); e.style.transform = `translateY(${innerHeight - H - 90}px)`; holder.append(e);
  const b = e.getContext('2d');
  const sprites = COLOURS.map((c) => [0, 1].map((s) => { const p = canvas(W, H); character(p.getContext('2d'), c, s); return p; }));
  move = (t) => { b.clearRect(0, 0, e.width, e.height); sprites.forEach((two, i) => { const [x, y, s] = at(i, t); b.drawImage(two[s], Math.round(x), y - innerHeight + H + 90); }); };
} else if (way === 'dom') { // no layer of its own per character: left/top, painted into the page
  const list = COLOURS.map((c) => { const e = document.createElement('img'); e.style.willChange = 'auto'; holder.append(e); return [e, [0, 1].map((s) => { const p = canvas(W, H); character(p.getContext('2d'), c, s); return p.toDataURL(); })]; });
  move = (t) => list.forEach(([e, two], i) => { const [x, y, s] = at(i, t); if (e.src !== two[s]) e.src = two[s]; e.style.left = `${Math.round(x)}px`; e.style.top = `${y}px`; });
}
// the design's figures: a strip of 16 pictures of 118 px that moves by one picture at a time (design/detail/cast.css)
const strips = (n, animated) => COLOURS.slice(0, n).map((c, i) => {
  const box = document.createElement('div'); box.style.cssText = `width:118px;height:118px;overflow:hidden;left:${60 + i * 150}px;top:${innerHeight - 260}px;will-change:auto`;
  const strip = canvas(16 * 118, 118); const b = strip.getContext('2d');
  for (let k = 0; k < 16; k++) { b.save(); b.translate(k * 118 + 20, 4 + (k % 4)); character(b, c, k % 2); b.restore(); }
  strip.style.cssText = `display:block;will-change:auto;${animated ? 'animation:cast 1440ms steps(16, jump-none) infinite' : ''}`;
  box.append(strip); holder.append(box); return strip;
});
if (/^css/.test(way)) {
  const st = document.createElement('style'); st.textContent = `@keyframes cast{to{transform:translateX(-${15 * 118}px)}}`; document.head.append(st);
  strips(Number(way[3]), true);
} else if (/^clock/.test(way)) { // one clock moves every strip in the same frame
  const list = strips(Number(way[5]), false); let k = 0; const by = Math.round(11 / fps);
  move = () => { k = (k + by) % 16; for (const e of list) e.style.transform = `translateX(${-k * 118}px)`; };
}
const draw = (t) => { frames += 1; move(t); if (fps === 60) requestAnimationFrame(draw); };
if (fps === 60) requestAnimationFrame(draw); else if (fps) setInterval(() => requestAnimationFrame(draw), 1000 / fps);
