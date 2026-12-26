import { diagramSvgUrl } from '../api/diagrams';
import { canvasRefOf } from '../components/canvas/canvasRefs';
import { diagramIdOf } from '../components/diagrams/diagramRefs';
import { sketchIdOf } from '../components/sketch/sketchRefs';
import { boardUploadPath } from './uploadAddress';

/** A file or picture a text holds, as the ticket lists it under Attachments. */
export interface TextAttachment {
  type: 'image' | 'file';
  name: string;
  src: string;
  origin: string;
  size?: number;
}

/** Where the picture of `![…](src)` is: a sketch's PNG, a canvas's overview, a diagram as the board draws it. */
function pictureSrc(src: string, diagramId: string | null): string {
  const sketchId = sketchIdOf(src);
  if (sketchId) return `/uploads/sketches/${sketchId}.png`;
  const canvasRef = canvasRefOf(src);
  if (canvasRef) return `/uploads/canvases/${canvasRef.id}/overview.png`;
  return diagramId ? diagramSvgUrl(diagramId) : src;
}

/** The pictures of a text, `![alt](url)`. */
function pictures(text: string, origin: string): TextAttachment[] {
  const out: TextAttachment[] = [];
  for (const [, alt, rawSrc] of text.matchAll(/!\[(.*?)\]\((.*?)\)/g)) {
    const diagramId = diagramIdOf(rawSrc);
    const src = pictureSrc(rawSrc, diagramId);
    if (!src || src.startsWith('uploading:') || src.startsWith('diagram:')) continue;
    const name = diagramId ? `${alt || 'diagram'}.svg` : alt || 'image';
    // a full address of this board can carry a port it no longer answers on
    out.push({ type: 'image', name, src: boardUploadPath(src) ?? src, origin });
  }
  return out;
}

/**
 * The label that ends at `close`: what follows the first `[` after `from` with no `!` before it; null when there is none.
 *
 * @param oneLine - Whether a label stays on its line.
 */
function labelBefore(text: string, from: number, close: number, oneLine: boolean): string | null {
  let words = text.slice(from, close);
  if (oneLine) words = words.slice(words.lastIndexOf('\n') + 1);
  const start = close - words.length;
  let open = words.indexOf('[');
  while (open >= 0 && text[start + open - 1] === '!') open = words.indexOf('[', open + 1);
  return open < 0 ? null : words.slice(open + 1);
}

/**
 * The `[label](…)` links of a text that are no pictures, in one pass (a regular expression tries every `[` to the end).
 * A label holds no `]`, so it starts after the last one.
 *
 * @param targetAt - The target of a link whose `](` starts at `]`, with where the link ends; null when there is none.
 * @param rules - `oneLine`: a label stays on its line. `needsLabel`: `[]` is no link.
 */
function links(
  text: string,
  targetAt: (bracket: number) => { target: string; end: number } | null,
  rules: { oneLine: boolean; needsLabel: boolean },
): { label: string; target: string }[] {
  const out: { label: string; target: string }[] = [];
  let from = 0; // where the words that may hold the next label start
  for (let close = text.indexOf(']'); close >= 0; close = text.indexOf(']', close + 1)) {
    if (close < from) continue;
    const found = text[close + 1] === '(' ? targetAt(close) : null;
    const label = found ? labelBefore(text, from, close, rules.oneLine) : null;
    if (found && label !== null && (label || !rules.needsLabel)) {
      out.push({ label, target: found.target });
      from = found.end;
    } else from = close + 1;
  }
  return out;
}

/** The diagrams written as links, which are listed like ones written as pictures. */
function linkedDiagrams(text: string, origin: string): TextAttachment[] {
  const target = /\((diagram:dg_[0-9a-f]{8})\)/y;
  const targetAt = (bracket: number) => {
    target.lastIndex = bracket + 1;
    const m = target.exec(text);
    return m ? { target: m[1], end: target.lastIndex } : null;
  };
  return links(text, targetAt, { oneLine: true, needsLabel: false }).map(({ label, target: diagram }) => ({
    type: 'image',
    name: `${label || 'diagram'}.svg`,
    src: diagramSvgUrl(diagramIdOf(diagram)!),
    origin,
  }));
}

/** The uploaded files a text links to, `[name](url)`. */
function files(text: string, origin: string): TextAttachment[] {
  let close = -1; // the next `)`, looked for again only once it is passed
  const targetAt = (bracket: number) => {
    const start = bracket + 2;
    if (close < start) close = text.indexOf(')', start);
    return close > start ? { target: text.slice(start, close), end: close + 1 } : null;
  };
  return links(text, targetAt, { oneLine: false, needsLabel: true })
    .filter(({ target }) => target.includes('/uploads/'))
    .map(({ label, target }) => ({ type: 'file', name: label, src: boardUploadPath(target) ?? target, origin }));
}

/**
 * The attachments of one text of a ticket.
 *
 * @param origin - Where the text stands ("in Description"), shown under each one.
 */
export function textAttachments(text: string, origin: string): TextAttachment[] {
  if (!text) return [];
  return [...pictures(text, origin), ...linkedDiagrams(text, origin), ...files(text, origin)];
}
