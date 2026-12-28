// Claude Monet, Woman in the Garden (1867). build.py took the scan apart into its touches of paint; here a wind moves them.
// The wind is one list of gusts that crosses the garden from left to right. Everything answers it the way its size does:
// a tree leans slowly and swings back, a twig follows faster, a leaf flutters only while the gust is on it. The wind is a
// sum of whole cycles per loop, so each answer is too, and the last frame runs into the first.
"use strict";
const TAU = Math.PI * 2, SECONDS = 16, FPS = 24;
const VIEW = [6, 5, 1394, 1125];                 // the part of the painting shown, in units (the scan is 1400 wide)
const OUT = [1800, 1452], BIG = [2700, 2178];    // painted big, then brought down, so moving paint stays sharp
const SPEED = 4200;                              // units a gust travels in one loop
const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const smooth = (a, b, v) => { const k = clamp((v - a) / (b - a)); return k * k * (3 - 2 * k); };
function mulberry(a) { return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a);
  t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
const rnd = mulberry(1867), R = (a, b) => a + (b - a) * rnd();

// ---- the wind, and what answers it
const N = 1024, WIND = new Float64Array(N);
for (const [at, strength, rise, fall] of [[.07, 1, .055, .11], [.33, .62, .045, .08], [.52, .9, .05, .10], [.78, .5, .06, .09]])
  for (let i = 0; i < N; i++) { let d = i / N - at; d -= Math.round(d); WIND[i] += strength * Math.exp(-((d / (d < 0 ? rise : fall)) ** 2)); }
for (let k = 5; k < 26; k++) { const a = .16 / Math.sqrt(k), p = R(0, TAU); for (let i = 0; i < N; i++) WIND[i] += a * Math.cos(TAU * k * i / N + p) * (.35 + WIND[i]) ; }

// the steady answer of a branch with its own frequency (Hz) and damping, scaled so that it moves about -1..1
function answer(hertz, damping) {
  const out = new Float64Array(N), own = hertz * SECONDS;
  for (let k = 1; k < 90; k++) {
    let re = 0, im = 0;
    for (let i = 0; i < N; i++) { re += WIND[i] * Math.cos(TAU * k * i / N); im -= WIND[i] * Math.sin(TAU * k * i / N); }
    const q = k / own, a = 1 - q * q, b = 2 * damping * q, d = a * a + b * b, hr = a / d, hi = -b / d;
    const xr = re * hr - im * hi, xi = re * hi + im * hr;
    for (let i = 0; i < N; i++) out[i] += xr * Math.cos(TAU * k * i / N) - xi * Math.sin(TAU * k * i / N);
  }
  const most = out.reduce((m, v) => Math.max(m, Math.abs(v)), 0);
  return out.map(v => v / most);
}
const TREE = answer(.42, .16), BRANCH = answer(.7, .2), TWIG = answer(1.05, .18), SKIRT = answer(.55, .3), SLOW = answer(.2, .7);
const FORCE = (() => { const lo = Math.min(...SLOW); return answer(.6, .9).map(v => clamp((v + .55) / 1.5)); })();
const read = (table, tau) => { const u = (tau - Math.floor(tau)) * N, i = Math.floor(u), f = u - i; return table[i % N] * (1 - f) + table[(i + 1) % N] * f; };

// ---- WebGL
const canvas = document.getElementById("c"); [canvas.width, canvas.height] = OUT;
const gl = canvas.getContext("webgl2", { antialias: false, alpha: false, preserveDrawingBuffer: true });
gl.getExtension("EXT_color_buffer_float");
const HEAD = "#version 300 es\nprecision highp float;precision highp int;\n";
function program(vertex, fragment) {
  const p = gl.createProgram();
  for (const [kind, text] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]]) {
    const s = gl.createShader(kind); gl.shaderSource(s, HEAD + text); gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
    gl.attachShader(p, s);
  }
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
  return p;
}
const PLACE = `uniform vec4 view; vec4 place(vec2 p){ vec2 q=(p-view.xy)/(view.zw-view.xy); return vec4(q.x*2.-1., 1.-q.y*2., 0., 1.); }\n`;
const meshProgram = program(PLACE + `layout(location=0) in vec2 rest; layout(location=1) in vec2 now; out vec2 uv; uniform vec2 size;
  void main(){ uv=rest/size; gl_Position=place(now); }`,
  `in vec2 uv; out vec4 o; uniform sampler2D picture; void main(){ vec4 c=texture(picture,uv); o=vec4(c.rgb*c.a,c.a); }`);
const touchProgram = program(PLACE + `layout(location=0) in vec2 corner; layout(location=1) in vec2 at; layout(location=2) in vec4 axes;
  layout(location=3) in vec4 cut; layout(location=4) in vec2 light; out vec2 uv; out vec2 lit; uniform float atlas;
  void main(){ uv=(cut.xy+corner*cut.zw)/atlas; lit=light; gl_Position=place(at+corner.x*axes.xy+corner.y*axes.zw); }`,
  `in vec2 uv; in vec2 lit; out vec4 o; uniform sampler2D picture; void main(){ vec4 c=texture(picture,uv); float a=c.a*lit.y; o=vec4(min(c.rgb*lit.x,1.)*a,a); }`);
const lawnProgram = program(PLACE + `layout(location=0) in vec2 rest; out vec2 p; void main(){ p=rest; gl_Position=place(rest); }`, `
  in vec2 p; out vec4 o; uniform sampler2D picture, shade, winds, daisies; uniform vec2 size; uniform float t; uniform vec2 crown, bush;
  float wind(int row, float tau){ float u=fract(tau)*1024.; int i=int(u); float f=u-float(i);
    return mix(texelFetch(winds,ivec2(i&1023,row),0).r, texelFetch(winds,ivec2((i+1)&1023,row),0).r, f); }
  float n1(vec2 q){ return .5*sin(q.x+1.7*sin(q.y*.9+1.))+.5*sin(q.y*1.3+1.4*sin(q.x*.7+2.)); }
  void main(){
    float tau=t-p.x/4200.;
    float near=smoothstep(880.,1110.,p.y), calm=1.-smoothstep(10.,0.,max(max(28.-p.x,p.x-206.),max(1078.-p.y,p.y-1126.)));
    float a=n1(p/46.), b=n1(p.yx/15.+4.);
    vec2 d=vec2((.8+5.8*near)*(.7*wind(1,tau+.02*a)+.55*wind(2,tau+.03*b)), (.2+1.5*near)*wind(2,tau+.03*a+.02))*calm;
    vec4 c=texture(picture,(p-d)/size);
    vec2 s=mix(bush,crown,step(885.,p.y))+vec2(2.2*wind(1,tau+.03*a),.9*wind(2,tau+.03*b));
    vec3 sh=texture(shade,(p-s)/size).rgb;
    float wave=wind(3,t-(p.x+.5*p.y)/2400.+.012*a+.006*b);
    vec4 w=texture(daisies,(p-d)/size); c.rgb=mix(c.rgb*sh,w.rgb,w.a)*(1.+.24*(wave-.4)*(.75+.25*b));
    o=vec4(min(c.rgb,1.)*c.a,c.a); }`);
const lastProgram = program(`out vec2 uv; void main(){ vec2 q=vec2((gl_VertexID<<1)&2,gl_VertexID&2); uv=q; gl_Position=vec4(q*2.-1.,0.,1.); }`, `
  in vec2 uv; out vec4 o; uniform sampler2D picture; uniform vec2 big, small; uniform vec4 view; uniform sampler2D winds; uniform float t;
  float l(float x){ x=abs(x); if(x<1e-4) return 1.; if(x>=2.) return 0.; float a=3.14159265*x; return 2.*sin(a)*sin(a*.5)/(a*a); }
  void main(){ vec2 r=big/small, c=uv*big; vec2 f=floor(c-r*2.+.5)+.5; vec4 all=vec4(0.); float w=0.;
    for(int j=0;j<7;j++) for(int i=0;i<7;i++){ vec2 q=f+vec2(i,j); vec2 k=(q-c)/r; float a=l(k.x)*l(k.y);
      all+=a*texelFetch(picture,clamp(ivec2(q),ivec2(0),ivec2(big)-1),0); w+=a; }
    all=clamp(all/w,0.,1.); vec3 s=all.rgb;
    vec2 p=view.xy+vec2(uv.x,1.-uv.y)*(view.zw-view.xy);
    // a thin cloud crosses once in the loop; the sky itself does not change, so it comes back to its first frame exactly
    float e=fract(t-.62-p.x/5200.-p.y/9000.+.5)-.5; float cloud=exp(-e*e/.0072);
    float sky=1.-all.a;           // alpha says how much of the sky is covered
    vec3 warm=pow(s,vec3(.90))*1.03;                    // the scan is a little dark: open the shade
    o=vec4(warm*(1.-cloud*(1.-sky)*vec3(.20,.18,.13)),1.); }`);

const uniform = (p, name) => gl.getUniformLocation(p, name);
function texture(source, unit) {
  const t = gl.createTexture(); gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, t);
  if (source) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, source);
  for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]])
    gl.texParameteri(gl.TEXTURE_2D, k, v);
  return t;
}
const FOLDER = new URLSearchParams(location.search).get("work") || "work";
async function picture(name) {
  const blob = await (await fetch(`${FOLDER}/${name}.png`)).blob();
  return texture(await createImageBitmap(blob, { premultiplyAlpha: "none", colorSpaceConversion: "none" }), 0);
}

// ---- a layer that bends: a grid whose corners are moved by a function of (x, y)
function sheet(x0, y0, step, nx, ny) {
  const rest = new Float32Array(nx * ny * 2), index = [];
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    rest[(j * nx + i) * 2] = x0 + i * step; rest[(j * nx + i) * 2 + 1] = y0 + j * step;
    if (i && j) { const d = j * nx + i, c = d - 1, b = d - nx, a = b - 1; index.push(a, b, c, b, d, c); }
  }
  const vao = gl.createVertexArray(), now = new Float32Array(rest), live = gl.createBuffer();
  gl.bindVertexArray(vao);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, rest, gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  gl.bindBuffer(gl.ARRAY_BUFFER, live); gl.bufferData(gl.ARRAY_BUFFER, now, gl.DYNAMIC_DRAW);
  gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 2, gl.FLOAT, false, 0, 0);
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint32Array(index), gl.STATIC_DRAW);
  gl.bindVertexArray(null);
  return { count: index.length, draw(move) {
    if (move) { for (let v = 0; v < nx * ny; v++) { const x = rest[v * 2], y = rest[v * 2 + 1], d = move(x, y, v); now[v * 2] = x + d[0]; now[v * 2 + 1] = y + d[1]; }
      gl.bindBuffer(gl.ARRAY_BUFFER, live); gl.bufferSubData(gl.ARRAY_BUFFER, 0, now); }
    gl.bindVertexArray(vao); gl.drawElements(gl.TRIANGLES, index.length, gl.UNSIGNED_INT, 0);
  } };
}

window.FRAMES = SECONDS * FPS; window.OUT = OUT; window.FPS = FPS;
window.ready = (async () => {
  const scene = await (await fetch(`${FOLDER}/scene.json`)).json(), K = scene.unit, SIZE = scene.size.map(v => v / K);
  const names = ["sky", "back", "lawn", "shadow", "daisies", "crown", "yellow", "bed", "parasol", "body", "atlas"], T = {};
  for (const n of names) T[n] = await picture(n);
  const winds = texture(null, 1);
  { const rows = [TREE, BRANCH, TWIG, FORCE], data = new Float32Array(N * rows.length); rows.forEach((r, i) => data.set(r, i * N));
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R32F, N, rows.length, 0, gl.RED, gl.FLOAT, data);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST); }
  const big = texture(null, 0); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, ...BIG, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
  const target = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, target);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, big, 0);

  // ---- how a plant moves
  const PLANTS = scene.plants.map(([name, x, y, h, lean, sway]) => ({ name, x, y, h, lean, sway }));
  const plantNo = name => PLANTS.findIndex(p => p.name === name);
  // the whole plant bends from its foot, all of it at the same moment
  function lean(p, x, y, t) {
    if (!p.lean) return [0, 0, 0];
    const s = p.lean * read(TREE, t - p.x / SPEED), u = clamp((p.y - y) / p.h, 0, 1.25), angle = 1.5 * s * Math.sqrt(u) / p.h;
    return [s * u ** 1.5, angle * (x - p.x) * .8, angle];
  }
  // a twig answers for itself: a moment earlier or later than its neighbours, and further or less far
  function twig(sway, phase, gain, x, t) {
    const tau = t - x / SPEED + .022 * phase, a = sway * (1 + .55 * gain);
    return [a * (.75 * read(BRANCH, tau) + .42 * read(TWIG, tau + .008 * gain)), a * (.4 * read(BRANCH, tau - .02) + .3 * read(TWIG, tau + .02)) * (gain > 0 ? 1 : -.8)];
  }
  // nothing slides in over the edge of the canvas
  const inside = (x, y) => [smooth(0, 60, x) * smooth(1400, 1340, x), smooth(0, 60, y)];
  const { step, nx, ny, fields } = scene.grid;
  const everywhere = sheet(0, 0, step, nx, ny);
  const layerMove = (t, only) => (x, y, v) => {
    const f = fields[v]; let dx = 0, dy = 0, sway = 0, total = 0;
    if (only !== undefined) { [dx, dy] = lean(PLANTS[only], x, y, t); sway = PLANTS[only].sway; }
    else { PLANTS.forEach((p, i) => { const w = f[2 + i]; if (w < .02 || p.name === "crown" || p.name === "yellow" || p.name === "bed") return;
      const l = lean(p, x, y, t); dx += w * l[0]; dy += w * l[1]; sway += w * p.sway; total += w; }); if (total > .1) { dx /= total; dy /= total; sway /= total; } }
    const hold = only === undefined ? 1 : PLANTS[only].name === "bed" ? smooth(975, 900, y) : 1 - smooth(560, 640, y) * smooth(44, 18, Math.abs(x - PLANTS[only].x));
    const w = twig(sway, f[0], f[1], x, t);
    const e = inside(x, y);
    return [(dx + w[0] * hold) * e[0], (dy + w[1] * hold) * e[1]];
  };

  // ---- the touches
  const TOUCHES = scene.touches.map(([x0, y0, w, h, ax, ay, cx, cy, tx, ty, plant, kind, phase, gain, ripple, peak]) => {
    const p = PLANTS[plant];
    // a twig turns about its inner end, a leaf about the end that points to the heart of the plant; flowers of the bed about their stems
    const hx = p.x, hy = p.y - p.h * .5, far = Math.hypot(tx - hx, ty - hy) || 1, inward = p.name === "bed" ? [0, 1] : [(hx - tx) / far, (hy - ty) / far];
    const size = Math.min(w, h) / K;
    return { w: w / K, h: h / K, ax, ay, sw: w, sh: h, ox: x0 / K, oy: y0 / K, cx, cy, tx, ty, plant, p, kind, phase, gain, peak, bed: p.name === "bed",
      px: tx + inward[0] * 26, py: ty + inward[1] * 26, lx: cx + inward[0] * size * .45, ly: cy + inward[1] * size * .45,
      beat: 17 + Math.round(5 * (.5 + .5 * gain) + 2 * phase), start: 5.5 * ripple + R(-.7, .7), loose: R(.55, 1.3) };
  });
  const PER = 14;
  const corner = new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]);
  function instances(most) {
    const data = new Float32Array(most * PER), vao = gl.createVertexArray(), buffer = gl.createBuffer();
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, corner, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer); gl.bufferData(gl.ARRAY_BUFFER, data, gl.DYNAMIC_DRAW);
    for (const [slot, size, from] of [[1, 2, 0], [2, 4, 2], [3, 4, 6], [4, 2, 10]]) {
      gl.enableVertexAttribArray(slot); gl.vertexAttribPointer(slot, size, gl.FLOAT, false, PER * 4, from * 4); gl.vertexAttribDivisor(slot, 1); }
    gl.bindVertexArray(null);
    return { data, draw(n) { gl.bindBuffer(gl.ARRAY_BUFFER, buffer); gl.bufferSubData(gl.ARRAY_BUFFER, 0, data.subarray(0, n * PER));
      gl.bindVertexArray(vao); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, n); } };
  }
  // put one: its corner, its two sides, its place in the atlas, its light and how solid it is
  function put(data, n, x, y, ux, uy, vx, vy, s, light, solid) { data.set([x, y, ux, uy, vx, vy, s.ax, s.ay, s.sw, s.sh, light, solid], n * PER); }

  function place(s, t) {
    const L = lean(s.p, s.tx, s.ty, t), W = twig(s.p.sway, s.phase, s.gain, s.tx, t), tau = t - s.cx / SPEED;
    const force = .12 + .88 * read(FORCE, tau + .01 * s.phase);
    const low = s.bed ? smooth(975, 900, s.cy) : 1;
    // the twig turns about its inner end
    const bend = L[2] + .020 * s.p.sway * read(BRANCH, tau + .022 * s.phase) * (1 + .4 * s.gain) * low;
    // the leaf flutters while the gust is on it
    const beat = TAU * s.beat * t + s.start, amount = force * s.loose * (s.kind === 1 ? 0 : s.kind === 3 ? .55 : s.bed ? .6 : 1) * (s.p.name === "wood" ? .5 : 1);
    const turn = amount * .26 * Math.sin(beat), face = 1 - amount * .16 * (1 + Math.sin(beat + 1.1));
    // corner -> about the leaf's own hinge -> about the twig's -> moved with twig and tree
    const cs = Math.cos(turn), sn = Math.sin(turn), cb = Math.cos(bend), sb = Math.sin(bend);
    const e = inside(s.tx, s.ty), mx = (L[0] + W[0] * low) * e[0], my = (L[1] + W[1] * low) * e[1];
    const at = (x, y) => { let dx = x - s.lx, dy = (y - s.ly) * face; [dx, dy] = [s.lx + dx * cs - dy * sn - s.px, s.ly + dx * sn + dy * cs - s.py];
      return [s.px + dx * cb - dy * sb + mx, s.py + dx * sb + dy * cb + my]; };
    const a = at(s.ox, s.oy), b = at(s.ox + s.w, s.oy), c = at(s.ox, s.oy + s.h);
    const light = 1 + (s.kind === 1 ? .22 * read(TWIG, tau + .03 * s.phase) : amount * .20 * Math.sin(beat + 1.1) * smooth(50, 130, s.peak));
    return [a[0], a[1], b[0] - a[0], b[1] - a[1], c[0] - a[0], c[1] - a[1], light];
  }
  const groups = ["back", "crown", "yellow", "bed"].map(g => {
    const list = TOUCHES.filter(s => g === "back" ? !["crown", "yellow", "bed"].includes(s.p.name) : s.p.name === g);
    return { list, buffer: instances(list.length) };
  });

  // ---- the petals: cut from the paint of the pale blossoms, let go by the gusts, turning over as they fall
  const blossoms = TOUCHES.filter(s => s.kind === 3), dt = 1 / (SECONDS * FPS);
  const PETALS = Array.from({ length: 48 }, (_, i) => {
    const s = blossoms[Math.floor(rnd() * blossoms.length)], gustAt = [.10, .13, .36, .55, .58, .82][i % 6] + R(-.035, .07) + s.cx / SPEED;
    const path = [], ground = R(812, 1010), sway = R(20, 46), hz = R(.75, 1.25), turn = R(0, TAU), weight = R(62, 88), size = R(7.5, 12.5), cut = scene.petals[i % scene.petals.length];
    let x = s.cx, y = s.cy, vx = 0, vy = 0, spin = R(0, TAU);
    for (let k = 0; y < ground && k < 260; k++) {
      const age = k / FPS, w = read(FORCE, gustAt + k * dt - x / SPEED), swing = Math.sin(TAU * hz * age + turn);
      vx += ((70 * w + 14) + sway * swing * Math.min(1, age * 1.5) - vx) * .10; vy += (weight * (1 + .35 * Math.cos(2 * (TAU * hz * age + turn))) - 24 * w - vy) * .10;
      x += vx / FPS; y += vy / FPS; spin += (.9 + 1.6 * w) / FPS;
      path.push([x, y, spin + .9 * swing, .5 + .5 * Math.abs(Math.cos(TAU * hz * .5 * age + turn))]);
    }
    return { s: { ax: cut[0], ay: cut[1], sw: cut[2], sh: cut[3] }, w: size, h: size * cut[3] / cut[2], start: gustAt, path, lie: R(-.5, .5) + Math.round(spin / Math.PI) * Math.PI,
      // one that comes down on the flowers slips in between them; one that comes down on the grass lies there for a while
      rest: y < 965 && Math.abs(x - 690) < 390 ? 9 : R(2, 3.6) * FPS };
  });
  const petalBuffer = instances(PETALS.length);
  function petals(t) {
    let n = 0;
    for (const p of PETALS) {
      const k = (((t - p.start) % 1 + 1) % 1) / dt, last = p.path.length - 1;
      if (k > last + p.rest) continue;
      const i = Math.min(Math.floor(k), last), j = Math.min(i + 1, last), f = k < last ? k - i : 0, mix = q => p.path[i][q] * (1 - f) + p.path[j][q] * f;
      const x = mix(0), y = mix(1), a = mix(2), down = smooth(last - 5, last, k), face = mix(3) * (1 - down) + .5 * down;
      const solid = smooth(0, 5, k) * (1 - smooth(last + Math.max(0, p.rest - 26), last + p.rest, k));
      const turned = a * (1 - down) + p.lie * down, ca = Math.cos(turned), sa = Math.sin(turned), w = p.w, h = p.h * face;
      put(petalBuffer.data, n++, x - (w * ca - h * sa) / 2, y - (w * sa + h * ca) / 2, w * ca, w * sa, -h * sa, h * ca, p.s, 1 - .3 * (1 - face) - .1 * down, solid);
    }
    return n;
  }

  // ---- the lady stands and looks; the wind takes her skirt, the points of her cape and, a little, the parasol
  const ladySheet = sheet(18, 570, 4, 58, 108);
  const skirt = t => (x, y) => {
    const tau = t - x / SPEED, k = smooth(770, 985, y) ** 1.3 * clamp((y - 770) / 160, 0, 1.15), force = .25 + .75 * read(FORCE, tau);
    const fold = TAU * 11 * t - x / 17 - y / 70, cape = smooth(705, 750, y) * smooth(785, 765, y);
    return [k * (6.5 * read(SKIRT, tau - (y - 770) / 9000) + 1.5 * force * Math.sin(fold)) + cape * 1.1 * force * Math.sin(TAU * 14 * t - x / 11),
      k * (-1.1 * read(SKIRT, tau) * (x - 130) / 90 + .7 * force * Math.cos(fold))];
  };
  const tilt = t => { const a = .021 * read(TREE, t - 140 / SPEED) + .007 * read(TWIG, t - 140 / SPEED), c = Math.cos(a) - 1, s = Math.sin(a);
    return (x, y) => [(x - 146) * c - (y - 690) * s, (x - 146) * s + (y - 690) * c]; };

  gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  const still = () => [0, 0];
  window.frame = (t, stop) => {
    gl.bindFramebuffer(gl.FRAMEBUFFER, target); gl.viewport(0, 0, ...BIG); gl.enable(gl.BLEND);
    const use = p => { gl.useProgram(p); gl.uniform4f(uniform(p, "view"), ...VIEW); gl.uniform1i(uniform(p, "picture"), 0); gl.uniform2f(uniform(p, "size"), ...SIZE); gl.activeTexture(gl.TEXTURE0); };
    const layer = (name, grid, move) => { use(meshProgram); gl.bindTexture(gl.TEXTURE_2D, T[name]); grid.draw(move); };
    const touches = g => { use(touchProgram); gl.uniform1f(uniform(touchProgram, "atlas"), scene.atlas); gl.bindTexture(gl.TEXTURE_2D, T.atlas);
      g.list.forEach((s, i) => { const q = place(s, t); put(g.buffer.data, i, q[0], q[1], q[2], q[3], q[4], q[5], s, q[6], 1); }); g.buffer.draw(g.list.length); };
    gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
    gl.colorMask(true, true, true, false); layer("sky", everywhere, still); gl.colorMask(true, true, true, true);
    layer("back", everywhere, layerMove(t)); touches(groups[0]);
    use(lawnProgram); gl.bindTexture(gl.TEXTURE_2D, T.lawn);
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, winds); gl.uniform1i(uniform(lawnProgram, "winds"), 1);
    gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, T.shadow); gl.uniform1i(uniform(lawnProgram, "shade"), 2);
    gl.activeTexture(gl.TEXTURE3); gl.bindTexture(gl.TEXTURE_2D, T.daisies); gl.uniform1i(uniform(lawnProgram, "daisies"), 3);
    gl.uniform1f(uniform(lawnProgram, "t"), t);
    gl.uniform2f(uniform(lawnProgram, "crown"), 11 * read(TREE, t - 692 / SPEED), 0); gl.uniform2f(uniform(lawnProgram, "bush"), 9 * read(TREE, t - 1042 / SPEED), 0);
    everywhere.draw();
    layer("yellow", everywhere, layerMove(t, plantNo("yellow"))); touches(groups[2]);
    layer("crown", everywhere, layerMove(t, plantNo("crown"))); touches(groups[1]);
    layer("bed", everywhere, layerMove(t, plantNo("bed"))); touches(groups[3]);
    layer("parasol", ladySheet, tilt(t)); layer("body", ladySheet, skirt(t));
    use(touchProgram); gl.bindTexture(gl.TEXTURE_2D, T.atlas); petalBuffer.draw(petals(t));
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, ...OUT); gl.disable(gl.BLEND);
    use(lastProgram); gl.bindTexture(gl.TEXTURE_2D, big);
    gl.uniform2f(uniform(lastProgram, "big"), ...BIG); gl.uniform2f(uniform(lastProgram, "small"), ...OUT); gl.uniform1f(uniform(lastProgram, "t"), t);
    gl.bindVertexArray(null); gl.drawArrays(gl.TRIANGLES, 0, 3);
    const error = gl.getError(); if (error) throw new Error("WebGL error " + error);
  };
  if (!navigator.webdriver) { const tick = now => { window.frame(now / 1000 % SECONDS / SECONDS); requestAnimationFrame(tick); }; requestAnimationFrame(tick); }
})();
