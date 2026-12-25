/** Colours as the picker works with them: numbers a person types, and hue, strength and light for the box. */

/** Red, green and blue from 0 to 255, and how much of what is behind shows (1: nothing). */
export interface Rgba {
  r: number;
  g: number;
  b: number;
  a: number;
}
/** Hue in degrees, saturation and value from 0 to 1. */
export interface Hsv {
  h: number;
  s: number;
  v: number;
}

const byte = (n: number) => Math.min(255, Math.max(0, Math.round(n)));
const two = (n: number) => byte(n).toString(16).padStart(2, '0');

/** Read `#rgb`, `#rrggbb`, `#rrggbbaa` (the `#` may be missing) or `rgb()` / `rgba()`. */
export function readColour(words: string): Rgba | null {
  const s = words.trim();
  const hex = /^#?([0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i.exec(s)?.[1];
  if (hex) {
    const full = hex.length < 6 ? hex.replace(/./g, '$&$&') : hex;
    const at = (i: number) => parseInt(full.slice(i, i + 2), 16);
    return { r: at(0), g: at(2), b: at(4), a: full.length === 8 ? at(6) / 255 : 1 };
  }
  if (/^transparent$/i.test(s)) return { r: 0, g: 0, b: 0, a: 0 };
  const m = /^rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)(?:\s*[,/]\s*([\d.]+)(%?))?\s*\)$/i.exec(s);
  if (!m) return null;
  return { r: +m[1], g: +m[2], b: +m[3], a: m[4] === undefined ? 1 : +m[4] / (m[5] ? 100 : 1) };
}

/** `#RRGGBB`, whatever shows through. */
export const colourNumber = (c: Rgba) => `#${two(c.r)}${two(c.g)}${two(c.b)}`.toUpperCase();
/** The colour as it is written in a page. */
export const writeColour = (c: Rgba) =>
  c.a >= 0.995
    ? colourNumber(c)
    : `rgba(${byte(c.r)}, ${byte(c.g)}, ${byte(c.b)}, ${Math.round(Math.max(0, c.a) * 100) / 100})`;

/** A colour as hue (0 to 360), saturation and value (0 to 1). */
export function toHsv({ r, g, b }: Rgba): Hsv {
  const [x, y, z] = [r / 255, g / 255, b / 255];
  const v = Math.max(x, y, z);
  const d = v - Math.min(x, y, z);
  const h = !d ? 0 : v === x ? ((y - z) / d + 6) % 6 : v === y ? (z - x) / d + 2 : (x - y) / d + 4;
  return { h: h * 60, s: v ? d / v : 0, v };
}
/** The colour of a hue, saturation and value, with its opacity `a`. */
export function fromHsv({ h, s, v }: Hsv, a = 1): Rgba {
  const f = (n: number) => {
    const k = (n + h / 60) % 6;
    return byte(255 * (v - v * s * Math.max(0, Math.min(k, 4 - k, 1))));
  };
  return { r: f(5), g: f(3), b: f(1), a };
}
/** Whether two written colours are the same one. */
export const sameColour = (a: string, b: string) => {
  const [x, y] = [readColour(a), readColour(b)];
  return !!x && !!y && writeColour(x) === writeColour(y);
};
