/** A shared text style: a font alone, or a font with its size, weight and line height (written as one `font` value). */
export interface TextStyle {
  font: string;
  size: string;
  weight: string;
  line: string;
  /** Set when the value is something else (in italics, sized in rem): it is then shown and kept word for word. */
  raw?: string;
}

const WHOLE = /^(?:(\d{3}|bold|normal)\s+)?(\d+(?:\.\d+)?)px(?:\s*\/\s*([\d.]+(?:px|%)?))?\s+(.+)$/i;

/** Read a style's value. A value that is only a font list has no size. */
export function readTextStyle(value: string): TextStyle {
  const m = WHOLE.exec(value.trim());
  if (!m) {
    const font = value.trim();
    const words = font.replace(/'[^']*'|"[^"]*"/g, '');
    return /[\d/()]|\b(?:italic|oblique|small-caps|bold|bolder|lighter|normal)\b/i.test(words)
      ? { font, size: '', weight: '', line: '', raw: value }
      : { font, size: '', weight: '', line: '' };
  }
  return { weight: m[1] ?? '400', size: m[2], line: m[3] ?? '', font: m[4].trim() };
}

/** Write it back as it is kept. */
export function writeTextStyle(s: TextStyle): string {
  if (s.raw !== undefined) return s.raw;
  if (!s.size.trim()) return s.font;
  return `${s.weight || '400'} ${s.size}px${s.line ? `/${s.line}` : ''} ${s.font}`;
}

/** Whether a size, or a line height, is finished typing and can be kept. */
export const isSize = (words: string) => /^\d+(\.\d+)?$/.test(words) && Number(words) > 0;
/** The same for a line height; it may be left out. */
export const isLine = (words: string) => words === '' || (/^\d+(\.\d+)?(px|%)?$/.test(words) && parseFloat(words) > 0);

const WEIGHTS: Record<string, string> = {
  '300': 'Light',
  '400': 'Regular',
  '500': 'Medium',
  '600': 'Semi bold',
  '700': 'Bold',
  '800': 'Extra bold',
  normal: 'Regular',
  bold: 'Bold',
};
export const /**
   *
   */
  WEIGHT_CHOICES = ['300', '400', '500', '600', '700', '800'].map((id) => ({ id, label: WEIGHTS[id] }));

/** “Plus Jakarta Sans · 25 · Extra bold” */
export function sayTextStyle(value: string): string {
  const s = readTextStyle(value);
  if (s.raw !== undefined) return s.raw.trim();
  const font = s.font.split(',')[0].replace(/['"]/g, '').trim();
  return [font, s.size, s.size && (WEIGHTS[s.weight] ?? s.weight)].filter(Boolean).join(' · ');
}
