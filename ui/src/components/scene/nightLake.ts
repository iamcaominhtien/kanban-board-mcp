/**
 * The night lake, drawn in code on a 2D canvas: sky, sun or moon, mountains, a shore with pines and one house, the
 * water, paper lanterns, fireflies and reeds. Everything is placed by a seeded random, so a redraw never jumps.
 */
import type { SceneState, Sky } from './sceneState';

interface Palette {
  skyTop: string;
  skyMid: string;
  skyLow: string;
  farRidge: string;
  nearRidge: string;
  shore: string;
  waterTop: string;
  waterLow: string;
  shimmer: string;
  orb: string;
  orbGlow: string;
  stars: number;
}

const PALETTES: Record<Sky, Palette> = {
  dawn: {
    skyTop: '#2b3a67',
    skyMid: '#b56f8a',
    skyLow: '#f6c28b',
    farRidge: '#6d5f86',
    nearRidge: '#453f66',
    shore: '#27263f',
    waterTop: '#9b6d86',
    waterLow: '#232a4a',
    shimmer: '255, 214, 170',
    orb: '#ffe3b8',
    orbGlow: '255, 196, 140',
    stars: 0.15,
  },
  day: {
    skyTop: '#4f86b8',
    skyMid: '#8fbcd6',
    skyLow: '#d9ecec',
    farRidge: '#7c9fb2',
    nearRidge: '#4f7a7a',
    shore: '#2d4f47',
    waterTop: '#8db7c8',
    waterLow: '#2c5670',
    shimmer: '255, 255, 255',
    orb: '#fffbe6',
    orbGlow: '255, 246, 200',
    stars: 0,
  },
  dusk: {
    skyTop: '#1d2250',
    skyMid: '#7a4a7e',
    skyLow: '#f08a5d',
    farRidge: '#56406c',
    nearRidge: '#342c52',
    shore: '#1c1a33',
    waterTop: '#7c4f70',
    waterLow: '#14172f',
    shimmer: '255, 168, 122',
    orb: '#ffd29a',
    orbGlow: '255, 150, 100',
    stars: 0.35,
  },
  night: {
    skyTop: '#070b1f',
    skyMid: '#13214a',
    skyLow: '#2b4470',
    farRidge: '#1b2b52',
    nearRidge: '#111d39',
    shore: '#090f21',
    waterTop: '#1d3158',
    waterLow: '#050915',
    shimmer: '170, 200, 255',
    orb: '#f4f1de',
    orbGlow: '190, 210, 255',
    stars: 1,
  },
};

/** How far down the sun or moon stands, as a share of the height. */
const ORB_HEIGHT: Record<Sky, number> = { dawn: 0.42, day: 0.14, dusk: 0.42, night: 0.19 };

/** A small seeded random (mulberry32): the same seed gives the same numbers. */
export function seeded(seed: number): () => number {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function glow(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, rgb: string, alpha: number): void {
  const g = ctx.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, `rgba(${rgb}, ${alpha})`);
  g.addColorStop(1, `rgba(${rgb}, 0)`);
  ctx.fillStyle = g;
  ctx.fillRect(x - r, y - r, r * 2, r * 2);
}

/** A mountain ridge from left to right, closed at the water line. */
function ridge(
  ctx: CanvasRenderingContext2D,
  w: number,
  base: number,
  height: number,
  color: string,
  seed: number,
): void {
  const rnd = seeded(seed);
  const [p1, p2, p3] = [rnd() * 6, rnd() * 6, rnd() * 6];
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(0, base);
  for (let i = 0; i <= 80; i++) {
    const u = i / 80;
    const lift = 0.55 + 0.25 * Math.sin(u * 5 + p1) + 0.14 * Math.sin(u * 13 + p2) + 0.06 * Math.sin(u * 31 + p3);
    ctx.lineTo(u * w, base - height * lift);
  }
  ctx.lineTo(w, base);
  ctx.closePath();
  ctx.fill();
}

function pine(ctx: CanvasRenderingContext2D, x: number, base: number, size: number): void {
  ctx.beginPath();
  for (let tier = 0; tier < 3; tier++) {
    const top = base - size + tier * size * 0.24;
    const half = size * (0.16 + tier * 0.07);
    ctx.moveTo(x, top);
    ctx.lineTo(x + half, top + size * 0.44);
    ctx.lineTo(x - half, top + size * 0.44);
    ctx.closePath();
  }
  ctx.fill();
}

/** The house on the shore: up to eight windows, the first `lit` of them warm. */
function house(ctx: CanvasRenderingContext2D, x: number, base: number, s: number, lit: number, palette: Palette): void {
  ctx.fillStyle = palette.shore;
  ctx.fillRect(x, base - s * 0.62, s * 1.5, s * 0.62);
  ctx.beginPath();
  ctx.moveTo(x - s * 0.14, base - s * 0.6);
  ctx.lineTo(x + s * 0.75, base - s * 1.05);
  ctx.lineTo(x + s * 1.64, base - s * 0.6);
  ctx.closePath();
  ctx.fill();
  for (let i = 0; i < 8; i++) {
    const wx = x + s * 0.12 + (i % 4) * s * 0.34;
    const wy = base - s * 0.5 + Math.floor(i / 4) * s * 0.24;
    const on = i < lit;
    if (on) glow(ctx, wx + s * 0.09, wy + s * 0.07, s * 0.34, '255, 196, 108', 0.55);
    ctx.fillStyle = on ? '#ffd98a' : 'rgba(150, 170, 200, 0.16)';
    ctx.fillRect(wx, wy, s * 0.18, s * 0.14);
  }
}

function lantern(ctx: CanvasRenderingContext2D, x: number, y: number, s: number, flicker: number): void {
  glow(ctx, x, y - s * 0.4, s * 3, '255, 170, 80', 0.34 * flicker);
  // its light on the water
  ctx.fillStyle = `rgba(255, 180, 90, ${0.2 * flicker})`;
  for (let i = 1; i <= 3; i++) {
    const wide = s * (1.2 - i * 0.25);
    ctx.fillRect(x - wide / 2, y + i * s * 0.55, wide, Math.max(1, s * 0.14));
  }
  ctx.fillStyle = '#3a2418';
  ctx.fillRect(x - s * 0.6, y - s * 0.08, s * 1.2, s * 0.2);
  const body = ctx.createLinearGradient(x, y - s, x, y);
  body.addColorStop(0, '#ff9c4a');
  body.addColorStop(1, '#ffe2a0');
  ctx.fillStyle = body;
  ctx.beginPath();
  ctx.moveTo(x - s * 0.34, y - s);
  ctx.lineTo(x + s * 0.34, y - s);
  ctx.quadraticCurveTo(x + s * 0.66, y - s * 0.5, x + s * 0.46, y - s * 0.06);
  ctx.lineTo(x - s * 0.46, y - s * 0.06);
  ctx.quadraticCurveTo(x - s * 0.66, y - s * 0.5, x - s * 0.34, y - s);
  ctx.closePath();
  ctx.fill();
}

/**
 * Paints one frame.
 * @param ctx - A context whose unit is one CSS pixel.
 * @param w - Width in CSS pixels.
 * @param h - Height in CSS pixels.
 * @param state - What to show.
 * @param t - Seconds since the animation started; the same `t` paints the same frame.
 */
export function drawNightLake(ctx: CanvasRenderingContext2D, w: number, h: number, state: SceneState, t: number): void {
  const palette = PALETTES[state.sky];
  // low enough that eight rows of cards leave the house and its windows in view
  const water = h * 0.68;
  const unit = Math.max(8, Math.min(w, h * 1.6) / 90);

  const sky = ctx.createLinearGradient(0, 0, 0, water);
  sky.addColorStop(0, palette.skyTop);
  sky.addColorStop(0.62, palette.skyMid);
  sky.addColorStop(1, palette.skyLow);
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, w, water);

  if (palette.stars > 0) {
    const rnd = seeded(7);
    for (let i = 0; i < 140; i++) {
      const x = rnd() * w;
      const y = rnd() * water * 0.8;
      const twinkle = 0.55 + 0.45 * Math.sin(t * (0.6 + rnd()) + rnd() * 6);
      ctx.fillStyle = `rgba(255, 255, 255, ${palette.stars * twinkle * (0.35 + rnd() * 0.6)})`;
      ctx.fillRect(x, y, rnd() < 0.08 ? 2 : 1, rnd() < 0.08 ? 2 : 1);
    }
  }

  const orbX = w * 0.72;
  const orbY = h * ORB_HEIGHT[state.sky];
  const orbR = unit * 2.6;
  glow(ctx, orbX, orbY, orbR * 6, palette.orbGlow, 0.3);
  ctx.fillStyle = palette.orb;
  ctx.beginPath();
  ctx.arc(orbX, orbY, orbR, 0, Math.PI * 2);
  ctx.fill();

  ridge(ctx, w, water, h * 0.26, palette.farRidge, 11);
  ridge(ctx, w, water, h * 0.15, palette.nearRidge, 29);

  const lake = ctx.createLinearGradient(0, water, 0, h);
  lake.addColorStop(0, palette.waterTop);
  lake.addColorStop(1, palette.waterLow);
  ctx.fillStyle = lake;
  ctx.fillRect(0, water, w, h - water);

  // the path of light under the sun or moon, and slow ripples everywhere
  const ripple = seeded(41);
  for (let i = 0; i < 90; i++) {
    const depth = ripple();
    const y = water + 3 + depth * (h - water - 6);
    const under = i < 34;
    const x = under
      ? orbX + (ripple() - 0.5) * (orbR * 2 + depth * orbR * 7)
      : ripple() * w + Math.sin(t * 0.18 + i) * 14;
    const long = unit * (under ? 1 + ripple() * 2.5 : 2 + ripple() * 5);
    const alpha = (under ? 0.34 : 0.1) * (0.5 + 0.5 * Math.sin(t * (0.5 + ripple()) + i));
    ctx.fillStyle = `rgba(${palette.shimmer}, ${alpha})`;
    ctx.fillRect(x - long / 2, y, long, 1.5);
  }

  // the far shore, its pines and the house
  ctx.fillStyle = palette.shore;
  ctx.beginPath();
  ctx.moveTo(0, water - h * 0.055);
  ctx.quadraticCurveTo(w * 0.18, water - h * 0.04, w * 0.36, water);
  ctx.lineTo(0, water);
  ctx.closePath();
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(w, water - h * 0.045);
  ctx.quadraticCurveTo(w * 0.9, water - h * 0.02, w * 0.8, water);
  ctx.lineTo(w, water);
  ctx.closePath();
  ctx.fill();
  const trees = seeded(53);
  for (let i = 0; i < 22; i++) {
    const left = i < 15;
    let x = left ? trees() * w * 0.27 : w * (0.85 + trees() * 0.16);
    // none stands in front of the house: those move to its far side
    if (left && x > w * 0.11 - unit * 2 && x < w * 0.11 + unit * 7.5) x += unit * 9.5;
    ctx.fillStyle = palette.shore;
    pine(ctx, x, water - h * 0.012 - trees() * h * 0.02, unit * (2.4 + trees() * 3.2));
  }
  house(ctx, w * 0.11, water - h * 0.012, unit * 3.6, state.windows, palette);

  // lanterns drift on the lake, the far ones small
  const place = seeded(97);
  const lanterns = Array.from({ length: state.lanterns }, () => ({
    x: 0.05 + place() * 0.9,
    depth: place(),
    phase: place() * 6,
  })).sort((a, b) => a.depth - b.depth);
  for (const l of lanterns) {
    const x = l.x * w + Math.sin(t * 0.12 + l.phase) * unit * 1.5;
    const y = water + h * 0.04 + l.depth * (h - water) * 0.78 + Math.sin(t * 0.9 + l.phase) * 1.6;
    lantern(ctx, x, y, unit * (0.8 + l.depth * 1.3), 0.85 + 0.15 * Math.sin(t * 3 + l.phase));
  }

  const fly = seeded(131);
  for (let i = 0; i < state.fireflies; i++) {
    const left = i % 3 !== 2;
    const cx = (left ? 0.04 + fly() * 0.38 : 0.68 + fly() * 0.3) * w;
    // low over the shore and the water, where the cards above do not reach
    const cy = water + h * 0.04 - fly() * h * 0.12;
    const phase = fly() * 6;
    const x = cx + Math.sin(t * 0.35 + phase) * unit * 3;
    const y = cy + Math.sin(t * 0.6 + phase * 2) * unit * 1.6;
    const pulse = 0.55 + 0.45 * Math.sin(t * 2.2 + phase * 3);
    glow(ctx, x, y, unit * 2.6, '214, 255, 140', 0.85 * pulse);
    ctx.fillStyle = `rgba(245, 255, 200, ${0.6 + 0.4 * pulse})`;
    ctx.beginPath();
    ctx.arc(x, y, Math.max(2.2, unit * 0.28), 0, Math.PI * 2);
    ctx.fill();
  }

  // reeds in front, both corners
  const reed = seeded(173);
  ctx.strokeStyle = palette.shore;
  ctx.lineCap = 'round';
  for (let i = 0; i < 46; i++) {
    const left = i % 2 === 0;
    const x = (left ? reed() * 0.13 : 0.87 + reed() * 0.13) * w;
    const tall = unit * (3 + reed() * 7);
    const sway = Math.sin(t * 0.7 + i) * unit * 0.45;
    ctx.lineWidth = 1 + reed() * 2;
    ctx.beginPath();
    ctx.moveTo(x, h + 4);
    ctx.quadraticCurveTo(x, h - tall * 0.6, x + sway + (left ? unit : -unit), h - tall);
    ctx.stroke();
  }
}
