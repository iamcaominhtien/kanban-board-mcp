/**
 * Utility functions to convert between Markdown and HTML for the WYSIWYG Editor (Approach B).
 * Strictly mirrors the styling and formatting from DescriptionMarkdown.dc.html.
 */

import { markdownAddress } from './linkAddress';
import { keyChipHtml, keyPattern, refChipHtml } from './docRefTokens';
import { resolveOrigin } from '../api/resolveOrigin';
import { boardUploadPath, uploadSrc } from './uploadAddress';
import { replaceRefs } from './refSpans';
import { withoutEnd } from './trimChars';
import { DIAGRAM_LINE } from '../components/diagrams/diagramRefs';
import { SKETCH_LINE } from '../components/sketch/sketchRefs';
import { CANVAS_LINE, canvasRefOf } from '../components/canvas/canvasRefs';

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * The editor's stand-in for a diagram line: a non-editable block with the picture, an Edit button and the name.
 * `htmlToMarkdown` turns it back into `[label](diagram:id)`.
 * @param id - Diagram id.
 * @param label - Diagram label.
 * @param version - Version to show; adds a cache key to the picture address.
 */
export function diagramBlockHtml(id: string, label: string, version?: number): string {
  const name = escapeHtml(label || 'Diagram');
  const safeId = escapeHtml(encodeURIComponent(id));
  const src = escapeHtml(
    `${resolveOrigin()}/diagrams/${encodeURIComponent(id)}/svg${version ? `?version=${Number(version)}` : ''}`,
  );
  return (
    `<div data-diagram="${safeId}" data-label="${name}" contenteditable="false" ` +
    `style="margin:10px 0;border:1px solid #E3E8E5;border-radius:12px;background:#fff;overflow:hidden;user-select:none;max-width:100%">` +
    `<div style="display:flex;justify-content:center;padding:12px"><img data-diagram-img src="${src}" alt="${name}" ` +
    `style="max-width:100%;max-height:320px;width:auto;height:auto;cursor:zoom-in" /></div>` +
    `<div style="display:flex;align-items:center;gap:10px;padding:7px 12px;border-top:1px solid #EEF2EF;background:#FAFCFA;font-size:13px;color:#5B6B60">` +
    `<span style="padding:1px 8px;border-radius:6px;background:#E3F2E7;color:#2E6F40;font-weight:600;font-size:12px">draw.io</span>` +
    `<b data-diagram-name style="color:#1E2A22">${name}</b><span style="flex:1"></span>` +
    `<button type="button" data-diagram-edit style="border:1px solid #DCE6DF;border-radius:7px;background:#fff;padding:3px 10px;font:600 12px inherit;cursor:pointer">Edit</button>` +
    `</div></div>`
  );
}

const BLOCK_STYLE =
  'margin:10px 0;border:1px solid #E3E8E5;border-radius:12px;background:#fff;overflow:hidden;user-select:none;max-width:100%';

/**
 * The same block as `diagramBlockHtml`, built with DOM calls so the label is only ever set as text or an attribute value.
 * @param id - Diagram id.
 * @param label - Diagram label.
 */
export function diagramBlockElement(id: string, label: string): HTMLElement {
  const name = label || 'Diagram';
  const el = (tag: string, style?: string) => {
    const e = document.createElement(tag);
    if (style) e.setAttribute('style', style);
    return e;
  };
  const block = el('div', BLOCK_STYLE);
  block.setAttribute('data-diagram', id);
  block.setAttribute('data-label', name);
  block.setAttribute('contenteditable', 'false');
  const stage = el('div', 'display:flex;justify-content:center;padding:12px');
  const img = el('img', 'max-width:100%;max-height:320px;width:auto;height:auto;cursor:zoom-in') as HTMLImageElement;
  img.setAttribute('data-diagram-img', '');
  img.src = `${resolveOrigin()}/diagrams/${encodeURIComponent(id)}/svg`;
  img.alt = name;
  stage.appendChild(img);
  const foot = el(
    'div',
    'display:flex;align-items:center;gap:10px;padding:7px 12px;border-top:1px solid #EEF2EF;background:#FAFCFA;font-size:13px;color:#5B6B60',
  );
  const chip = el(
    'span',
    'padding:1px 8px;border-radius:6px;background:#E3F2E7;color:#2E6F40;font-weight:600;font-size:12px',
  );
  chip.textContent = 'draw.io';
  const title = el('b', 'color:#1E2A22');
  title.setAttribute('data-diagram-name', '');
  title.textContent = name;
  const grow = el('span', 'flex:1');
  const edit = el(
    'button',
    'border:1px solid #DCE6DF;border-radius:7px;background:#fff;padding:3px 10px;font:600 12px inherit;cursor:pointer',
  );
  edit.setAttribute('type', 'button');
  edit.setAttribute('data-diagram-edit', '');
  edit.textContent = 'Edit';
  foot.append(chip, title, grow, edit);
  block.append(stage, foot);
  return block;
}

/**
 * The editor's stand-in for a sketch line: a non-editable block with the picture and an "Edit sketch" button.
 * `htmlToMarkdown` turns it back into `![label](sketch:id)`.
 * @param id - Sketch id.
 * @param label - Sketch title.
 * @param version - Version to show; adds a cache key to the picture address.
 */
export function sketchBlockElement(id: string, label: string, version?: number): HTMLElement {
  const name = label || 'Sketch';
  const el = (tag: string, style?: string) => {
    const e = document.createElement(tag);
    if (style) e.setAttribute('style', style);
    return e;
  };
  const block = el('div', BLOCK_STYLE);
  block.setAttribute('data-sketch', id);
  block.setAttribute('data-label', name);
  block.setAttribute('contenteditable', 'false');
  const stage = el('div', 'display:flex;justify-content:center;padding:12px');
  const img = el('img', 'max-width:100%;max-height:320px;width:auto;height:auto;cursor:zoom-in') as HTMLImageElement;
  img.setAttribute('data-sketch-img', '');
  img.src = `${resolveOrigin()}/sketches/${encodeURIComponent(id)}/png${version ? `?v=${Number(version)}` : ''}`;
  img.alt = name;
  stage.appendChild(img);
  const foot = el(
    'div',
    'display:flex;align-items:center;gap:10px;padding:7px 12px;border-top:1px solid #EEF2EF;background:#FAFCFA;font-size:13px;color:#5B6B60',
  );
  const chip = el(
    'span',
    'padding:1px 8px;border-radius:6px;background:#ECE8FB;color:#5A49C2;font-weight:600;font-size:12px',
  );
  chip.textContent = 'Sketch';
  const title = el('b', 'color:#1E2A22');
  title.setAttribute('data-sketch-name', '');
  title.textContent = name;
  const grow = el('span', 'flex:1');
  const edit = el(
    'button',
    'border:1px solid #DCE6DF;border-radius:7px;background:#fff;padding:3px 10px;font:600 12px inherit;cursor:pointer',
  );
  edit.setAttribute('type', 'button');
  edit.setAttribute('data-sketch-edit', '');
  edit.textContent = 'Edit sketch';
  foot.append(chip, title, grow, edit);
  block.append(stage, foot);
  return block;
}

/**
 * The editor's stand-in for a canvas line: a non-editable block with the overview picture and "Edit canvas" / "Show"
 * buttons. `htmlToMarkdown` turns it back into `![label](canvas:id[#frame])`.
 * @param id - Canvas id.
 * @param label - Canvas title.
 * @param fragment - `b_…` for one board or `p_…` for a page tab.
 * @param version - Version to show; adds a cache key to the picture address.
 */
export function canvasBlockElement(id: string, label: string, fragment?: string, version?: number): HTMLElement {
  const name = label || 'Canvas';
  const el = (tag: string, style?: string) => {
    const e = document.createElement(tag);
    if (style) e.setAttribute('style', style);
    return e;
  };
  const block = el('div', BLOCK_STYLE);
  block.setAttribute('data-canvas', id);
  if (fragment) block.setAttribute('data-fragment', fragment);
  block.setAttribute('data-label', name);
  block.setAttribute('contenteditable', 'false');
  const stage = el('div', 'display:flex;justify-content:center;padding:12px;background:#F3F5F3');
  const img = el('img', 'max-width:100%;max-height:320px;width:auto;height:auto;cursor:zoom-in') as HTMLImageElement;
  img.setAttribute('data-canvas-img', '');
  img.src = `${resolveOrigin()}/canvases/${encodeURIComponent(id)}/overview.png${version ? `?v=${Number(version)}` : ''}`;
  img.alt = name;
  stage.appendChild(img);
  const foot = el(
    'div',
    'display:flex;align-items:center;gap:10px;padding:7px 12px;border-top:1px solid #EEF2EF;background:#FAFCFA;font-size:13px;color:#5B6B60',
  );
  const chip = el(
    'span',
    'padding:1px 8px;border-radius:6px;background:#E8F1FA;color:#244E78;font-weight:600;font-size:12px',
  );
  chip.textContent = 'Canvas';
  const title = el('b', 'color:#1E2A22');
  title.setAttribute('data-canvas-name', '');
  title.textContent = name;
  const grow = el('span', 'flex:1');
  const btn = (attr: string, text: string) => {
    const b = el(
      'button',
      'border:1px solid #DCE6DF;border-radius:7px;background:#fff;padding:3px 10px;font:600 12px inherit;cursor:pointer',
    );
    b.setAttribute('type', 'button');
    b.setAttribute(attr, '');
    b.textContent = text;
    return b;
  };
  foot.append(chip, title, grow, btn('data-canvas-show', 'Show…'), btn('data-canvas-edit', 'Edit canvas'));
  block.append(stage, foot);
  return block;
}

/** A canvas inside a sentence ("Link only"): a small chip that `htmlToMarkdown` turns back into `[label](canvas:id)`. */
export function canvasChipElement(id: string, label: string, fragment?: string): HTMLElement {
  const chip = document.createElement('span');
  chip.setAttribute('data-canvas-chip', id);
  if (fragment) chip.setAttribute('data-fragment', fragment);
  chip.setAttribute('data-label', label || 'Canvas');
  chip.setAttribute('contenteditable', 'false');
  chip.setAttribute(
    'style',
    'display:inline-flex;align-items:center;gap:5px;height:22px;padding:0 8px;border-radius:6px;background:#F1F8F3;border:1px solid #D7E8DC;color:#2E6F40;font-weight:600;font-size:13px;cursor:pointer;vertical-align:1px',
  );
  chip.textContent = `▦ ${label || 'Canvas'}`;
  return chip;
}

/** The `data-` attributes of an element. jsdom gives a MathML element none. */
const dataOf = (el: HTMLElement): DOMStringMap => el.dataset ?? {};

/** Allow only http(s), mailto, root-relative and plain relative URLs. */
export function isSafeUrl(url: string): boolean {
  const trimmed = url.trim();
  if (/^(https?:|mailto:)/i.test(trimmed)) return true;
  // eslint-disable-next-line no-control-regex -- strip control characters before checking the scheme
  return !/^[a-z][a-z0-9+.-]*:/i.test(trimmed.replace(/[\u0000-\u0020]/g, ''));
}

/** Ids of the drawing objects, the only ones a chip may carry back into Markdown. */
const EMBED_ID = { sketch: /^sk_[0-9a-f]{8}$/, diagram: /^dg_[0-9a-f]{8}$/ } as const;

/**
 * A sketch or diagram that is not alone on its line (in a list item, a sentence, a table cell): a small chip that
 * `htmlToMarkdown` turns back into the reference as it was written.
 */
function embedChipElement(kind: 'sketch' | 'diagram', id: string, label: string, image: boolean): HTMLElement {
  const chip = document.createElement('span');
  chip.dataset.embedChip = kind;
  chip.dataset.id = id;
  if (image) chip.dataset.image = '1';
  chip.dataset.label = label;
  chip.setAttribute('contenteditable', 'false');
  chip.setAttribute(
    'style',
    'display:inline-flex;align-items:center;gap:5px;height:22px;padding:0 8px;border-radius:6px;background:#F1F8F3;border:1px solid #D7E8DC;color:#2E6F40;font-weight:600;font-size:13px;vertical-align:1px',
  );
  chip.textContent = `▦ ${label || (kind === 'sketch' ? 'Sketch' : 'Diagram')}`;
  return chip;
}

/** An address in Markdown: no spaces rule (a title may follow), and one level of brackets, as in a wiki page name. */
const ADDRESS = String.raw`((?:[^()\n]|\([^()\n]*\))+)`;
const IMAGE_RE = new RegExp(String.raw`!\[([^\]\n]*)\]\(${ADDRESS}\)`, 'g');
const LINK_RE = new RegExp(String.raw`\[((?:[^\[\]\n]|\[[^\[\]\n]*\])+)\]\(${ADDRESS}\)`, 'g');
/** An address written as it is: a web one, or a file of the app. */
// eslint-disable-next-line no-control-regex -- NUL delimits what formatting has already set aside
const BARE_RE = /(?<![\w/])(?:https?:\/\/|mailto:|www\.|\/(?:tickets|uploads)\/)[^\s<>\u0000]+/g;

/**
 * The HTML of one line of Markdown. Whatever holds an address or literal text (code, links, pictures, drawings) is set
 * aside before the formatting marks and ticket keys are looked for, so that saving returns it as it was written: a key
 * or an underscore inside an address must never turn into a chip or italics there.
 */
/** An address without the title written after it: `/a.png "Title"` is `/a.png`. */
function withoutTitle(url: string): string {
  if (!url.endsWith('"')) return url;
  const open = url.lastIndexOf('"', url.length - 2);
  const address = url.slice(0, open).trimEnd();
  return open > 0 && address.length < open ? address : url;
}

/** A picture's alt text split at its size, `a cat|120x80`: the words and the width; or null. */
function sizedAlt(rawAlt: string): [words: string, width: string] | null {
  const bar = rawAlt.lastIndexOf('|');
  if (bar < 0) return null;
  const size = /^\s*(?:width=)?(\d+(?:%|px)?)(?:x\d+(?:%|px)?)?$/i.exec(rawAlt.slice(bar + 1));
  const words = rawAlt.slice(0, bar).trimEnd();
  return size && !/[\n\r\u2028\u2029]/.test(words) ? [words, size[1]] : null;
}

/** `text` without the backslashes that keep a punctuation mark from being read as markdown. */
const unescapeMarks = (text: string) => text.replace(/\\([!-/:-@[-`{-~])/g, '$1');

function formatInlineMarkdown(source: string): string {
  // Strip any old uploading:... placeholder
  // eslint-disable-next-line no-control-regex -- NUL is the delimiter below, so none may come in
  let text = source.replace(/\u0000/g, '').replace(/!\[Uploading [^\]]*\]\(uploading:[^)]+\)/g, '');

  // Convert Pandoc/Kramdown/Obsidian style image attributes: ![alt](url){width=...} -> ![alt|width](url)
  text = text.replace(
    /!\[([^\]]*)\]\(([^)]+)\)\{(?:width=)?(\d+(?:%|px)?)[^}]*\}/gi,
    (_match, alt, url, width) => `![${alt ? `${alt}|${width}` : width}](${url})`,
  );

  const kept: string[] = [];
  const sources: string[] = [];
  /** `s` with everything set aside put back as it was written: what an attribute or an address must hold, never HTML. */
  // eslint-disable-next-line no-control-regex -- NUL is the placeholder delimiter
  const raw = (s: string): string => s.replace(/\u0000(\d+)\u0000/g, (_m, i) => sources[Number(i)]);
  const keep = (html: string, source: string) => {
    sources.push(raw(source));
    return `\u0000${kept.push(html) - 1}\u0000`;
  };

  // Inline code: `text`, literal
  text = text.replace(/`([^`\n]+)`/g, (m, code: string) => keep(`<code>${escapeHtml(code)}</code>`, m));

  // `\[` is the mark itself, as the page shows it; it is saved with its backslash again. Not `\|`: a table's cell
  // is written with that by itself. Not `\(` or `\)`: they may stand in a link's address.
  text = text.replace(/\\([!-'*-/:-@[-`{}~])/g, (m, mark: string) =>
    keep(`<span data-md-esc="${escapeHtml(mark)}">${escapeHtml(mark)}</span>`, m),
  );

  // Normalize /api/uploads/ to /uploads/, outside code
  text = text.replace(/\/api\/uploads\//g, '/uploads/');

  // Docs references [[Page#Section|label]] become non-editable chips
  text = replaceRefs(text, (m) => keep(refChipHtml(raw(m).slice(2, -2)), m));

  /** A reference to a drawing object, as a chip; null for any other address. */
  const drawing = (label: string, url: string, image: boolean): string | null => {
    const canvas = canvasRefOf(url);
    if (canvas) {
      const chip = canvasChipElement(canvas.id, label, canvas.boardId ?? canvas.pageId);
      if (image) chip.dataset.image = '1';
      return chip.outerHTML;
    }
    for (const kind of ['sketch', 'diagram'] as const) {
      const id = url.startsWith(`${kind}:`) ? url.slice(kind.length + 1) : '';
      if (EMBED_ID[kind].test(id)) return embedChipElement(kind, id, label, image).outerHTML;
    }
    return null;
  };

  // Images: ![alt](url) or ![alt|width](url)
  text = text.replace(IMAGE_RE, (m, altPart: string, urlPart: string) => {
    const [match, rawAlt, url] = [raw(m), raw(altPart), raw(urlPart)];
    if (url.startsWith('uploading:')) return '';
    const chip = drawing(rawAlt, url, true);
    if (chip) return keep(chip, m);
    // an address the editor will not load stays as the text that was written
    if (!isSafeUrl(url)) return keep(escapeHtml(match), m);
    // a title is not part of the address the picture loads from; data-md-src keeps all that was written
    const address = withoutTitle(url);
    const src = uploadSrc(address);

    let alt = rawAlt;
    let widthAttr = '';
    let widthStyle = '';

    const sizeMatch = sizedAlt(rawAlt);
    const numOnlyMatch = sizeMatch ? null : /^(\d+(?:%|px)?)$/.exec(rawAlt);

    if (sizeMatch) {
      alt = sizeMatch[0].trim();
      const w = sizeMatch[1];
      const parsedW = /^\d+$/.test(w) ? `${w}px` : w;
      widthAttr = `width="${w.replace(/px$/, '')}"`;
      widthStyle = `style="width: ${parsedW}; max-width: 100%; height: auto;"`;
    } else if (numOnlyMatch) {
      alt = '';
      const w = numOnlyMatch[1];
      const parsedW = /^\d+$/.test(w) ? `${w}px` : w;
      widthAttr = `width="${w.replace(/px$/, '')}"`;
      widthStyle = `style="width: ${parsedW}; max-width: 100%; height: auto;"`;
    }

    const written = `data-md-src="${escapeHtml(url)}" data-md-shown="${escapeHtml(src)}"`;
    return keep(`<img src="${escapeHtml(src)}" ${written} alt="${escapeHtml(alt)}" ${widthAttr} ${widthStyle} />`, m);
  });

  // Links: [text](url). Only the label is formatted.
  text = text.replace(LINK_RE, (m, label: string, urlPart: string) => {
    const url = raw(urlPart);
    const chip = drawing(raw(label), url, false);
    if (chip) return keep(chip, m);
    if (!isSafeUrl(url)) return keep(escapeHtml(raw(m)), m);
    // an address typed on an idea's page is stored with its marks escaped: show the address, save what was written
    const written = raw(label);
    if (written !== url && unescapeMarks(written) === url)
      return keep(`<a href="${escapeHtml(url)}" data-md-label="${escapeHtml(written)}">${escapeHtml(url)}</a>`, m);
    const open = keep(`<a href="${escapeHtml(url)}">`, '[');
    const close = keep('</a>', `](${url})`);
    return `${open}${label}${close}`;
  });

  // Addresses written as they are (trailing punctuation belongs to the sentence)
  text = text.replace(BARE_RE, (url) => {
    const address = withoutEnd(url, `*~=_.,;:!?'")]`);
    return `${keep(escapeHtml(address), address)}${url.slice(address.length)}`;
  });

  // `\(` and `\)` too, now that the addresses that may hold them are set aside
  text = text.replace(/\\([()])/g, (m, mark: string) =>
    keep(`<span data-md-esc="${escapeHtml(mark)}">${escapeHtml(mark)}</span>`, m),
  );

  // Escape raw HTML so user text can never inject markup
  text = escapeHtml(text);

  // Ticket keys (KAN-12) become pills too
  const keyRe = keyPattern();
  if (keyRe) text = text.replace(keyRe, (key) => keep(keyChipHtml(key), key));

  // Bold: **text**
  text = text.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');

  // Italic: *text* or _text_; an underscore inside a word (a file or variable name) is just an underscore
  text = text.replace(/(?<!\*)\*([^*]+)\*(?!\*)/g, '<em>$1</em>');
  text = text.replace(/(?<![\p{L}\p{N}_])_(?![\s_])([^_]+?)(?<!\s)_(?![\p{L}\p{N}_])/gu, '<em data-mark="_">$1</em>');

  // Strikethrough: ~~text~~
  text = text.replace(/~~([^~]+)~~/g, '<del>$1</del>');

  // Mark / Highlight: <mark>text</mark> or ==text==
  text = text.replace(/==([^=]+)==/g, '<mark>$1</mark>');

  // eslint-disable-next-line no-control-regex -- NUL is the placeholder delimiter
  const restore = (s: string): string => s.replace(/\u0000(\d+)\u0000/g, (_m, i) => restore(kept[Number(i)]));
  return restore(text);
}

const CALLOUT_RE = /^\[!(NOTE|INFO|TIP|WARNING|DANGER|IMPORTANT|CAUTION)\]\s*(.*)$/i;

/** Callout kinds the editor offers; GitHub's IMPORTANT/CAUTION alerts map onto them. */
function calloutKind(raw: string): 'info' | 'warning' | 'danger' | 'tip' {
  const k = raw.toLowerCase();
  if (k === 'warning' || k === 'caution') return 'warning';
  if (k === 'danger') return 'danger';
  if (k === 'tip') return 'tip';
  return 'info';
}

interface ListItem {
  indent: number;
  ordered: boolean;
  text: string;
  /** The number an ordered item is written with. */
  number: number;
  /** The column its words start at. */
  column: number;
  /** The `<pre>` of the code block it holds, under its words. */
  code?: string;
}

/** What ends a line to a regular expression's `.` and `$`, where the page is cut into lines at `\n` only. */
const LINE_END = /[\n\r\u2028\u2029]/;

/** The words of a `text` that is a bullet with them (`- a`), else null. */
function bulletWords(text: string): string | null {
  const mark = /^[-*+][ \t]+/.exec(text);
  if (!mark) return null;
  const words = text.slice(mark[0].length);
  return LINE_END.test(words) ? null : words;
}

/** `- - a` is a bullet inside a bullet (CommonMark); `- * * *` holds a rule and stays words. */
function splitNested(items: ListItem[]) {
  let inner = items[items.length - 1];
  for (let words = bulletWords(inner.text); words !== null && !HR_RE.test(inner.text); words = bulletWords(words)) {
    const column = inner.column + inner.text.length - words.length;
    const child: ListItem = { indent: inner.column, ordered: false, text: words, number: 1, column };
    inner.text = '';
    items.push(child);
    inner = child;
  }
}

/** A line that opens a code block, alone or on an item's line after its task box. The line has no space after it. */
const ITEM_FENCE = /^(\[[ xX]\]\s+)?(`{3,}|~{3,})[ \t]*([\w+#.-]*)$/;

/** The fence a line starts a code block with and what stands after it, else null. */
function fenceOf(line: string): { marks: string; rest: string } | null {
  const open = /^\s*(`{3,}|~{3,})/.exec(line);
  if (!open) return null;
  const rest = line.slice(open[0].length);
  return LINE_END.test(rest) ? null : { marks: open[1], rest };
}

function codeHtml(lang: string, code: string): string {
  const cls = lang ? ` class="language-${escapeHtml(lang)}"` : '';
  return `<pre><code${cls}>${escapeHtml(code)}</code></pre>`;
}

const leading = (line: string) => indentWidth(/^[ \t]*/.exec(line)![0]);

/** The line without its first `columns` columns of white space; what is left of it stays as written, tabs too. */
function outdent(line: string, columns: number): string {
  let width = 0;
  let at = 0;
  while (width < columns && (line[at] === ' ' || line[at] === '\t')) width += line[at++] === ' ' ? 1 : 4;
  return ' '.repeat(Math.max(0, width - columns)) + line.slice(at);
}

/**
 * The code block of a list item, opened on line `from`: on the item's own line or indented under it. `column` is where
 * the item's words start, and no line of the block stands left of it.
 * @returns The block and its closing line; null when it does not close inside the item.
 */
function itemCode(lines: string[], from: number, marks: string, column: number) {
  const body: string[] = [];
  for (let i = from + 1; i < lines.length; i++) {
    const text = lines[i].trim();
    if (text && leading(lines[i]) < column) return null;
    if (text.startsWith(marks) && text === marks[0].repeat(text.length)) {
      // code set in as far as its closing fence loses that much, never more than its least indented line has
      const cut = Math.max(column, Math.min(leading(lines[i]), ...body.filter((l) => l.trim()).map(leading)));
      const code = body.map((l) => outdent(l, cut));
      return { code: code.join('\n'), end: i };
    }
    body.push(lines[i]);
  }
  return null;
}

const LIST_RE = /^(\s*)([-*+]|\d+[.)])\s+(.*)$/;
/** A marker alone on its line. */
const BARE_ITEM = /^(\s*)([-*+])$/;
const HR_RE = /^\s{0,3}([-*_])(\s*\1){2,}\s*$/;
const TABLE_SEP_RE = /^\s*\|?\s*:?-+:?\s*(\|\s*:?-+:?\s*)*\|?\s*$/;

function indentWidth(ws: string): number {
  return ws.replace(/\t/g, '    ').length;
}

/** The list item `line` starts, under the item `above`; null when it starts none. */
function itemAt(line: string, above: ListItem | undefined): RegExpExecArray | null {
  // a marker alone under an item with no words is an empty item inside it, not more of its words
  const bare =
    above && !above.text.trim() && !above.code && leading(line) >= above.column ? BARE_ITEM.exec(line) : null;
  return LIST_RE.exec(line) ?? bare;
}

/**
 * The line where the code block of the last item starts, after the blank lines from `from`; -1 when none does: blank
 * lines between an item's words and its code block do not end the item.
 */
function codeAfterBlank(lines: string[], from: number, last: ListItem): number {
  let j = from;
  while (j < lines.length && !lines[j].trim()) j++;
  const next = j < lines.length ? ITEM_FENCE.exec(lines[j].trim()) : null;
  if (!next || next[1] || leading(lines[j]) < last.column) return -1;
  return itemCode(lines, j, next[2], leading(lines[j])) ? j : -1;
}

/** Gives the item `last` the code block opened under its words on line `at`; the line after it, or -1. */
function codeUnder(lines: string[], at: number, last: ListItem): number {
  const under = ITEM_FENCE.exec(lines[at].trim());
  if (!under || under[1] || leading(lines[at]) < last.column) return -1;
  const block = itemCode(lines, at, under[2], leading(lines[at]));
  if (!block) return -1;
  last.code = codeHtml(under[3], block.code);
  return block.end + 1;
}

/**
 * What line `at`, which starts no item, adds to the last item, which holds no code yet: words that go on, or its code.
 * @returns The next line to read; -1 when the line is not the item's.
 */
function addUnder(lines: string[], at: number, items: ListItem[]): number {
  const last = items[items.length - 1];
  // an indented line of plain words goes on with the item above it
  // (not after a line that ends in a hard break, which joining would take away)
  // (nor after its code block: joined to the words, it would move above the code)
  if (/^\s{2,}[^\s>|#`:![<]/.test(lines[at]) && !/(?: {2}|\\)$/.test(lines[at - 1])) {
    last.text += ` ${lines[at].trim()}`;
    splitNested(items);
    return at + 1;
  }
  return lines[at].trim() ? codeUnder(lines, at, last) : codeAfterBlank(lines, at, last);
}

/** Adds the item that `m` found on line `at`, with the code block it opens; the next line to read. */
function openItem(lines: string[], at: number, m: RegExpExecArray, items: ListItem[]): number {
  items.push({
    indent: indentWidth(m[1]),
    ordered: /\d/.test(m[2]),
    text: m[3] ?? '',
    number: Number.parseInt(m[2], 10) || 1,
    column: indentWidth(m[1]) + m[2].length + 1,
  });
  splitNested(items);
  // code that opens on the marker line belongs to the innermost item
  const inner = items[items.length - 1];
  const opened = ITEM_FENCE.exec(withoutEnd(inner.text, ' \t'));
  const block = opened ? itemCode(lines, at, opened[2], inner.column) : null;
  if (!opened || !block) return at + 1;
  inner.text = opened[1] ?? '';
  inner.code = codeHtml(opened[3], block.code);
  return block.end + 1;
}

/** The items of the list that starts on line `from`, and the first line after it. */
function readList(lines: string[], from: number): { items: ListItem[]; end: number } {
  const items: ListItem[] = [];
  let at = from;
  while (at < lines.length) {
    const last = items[items.length - 1];
    const m = itemAt(lines[at], last);
    const more = !m && last && !last.code ? addUnder(lines, at, items) : -1;
    if (more >= 0) at = more;
    else if (!m || HR_RE.test(lines[at])) break;
    else at = openItem(lines, at, m, items);
  }
  return { items, end: at };
}

function splitTableRow(line: string): string[] {
  let t = line.trim();
  if (t.startsWith('|')) t = t.slice(1);
  if (t.endsWith('|') && !t.endsWith('\\|')) t = t.slice(0, -1);
  const cells: string[] = [];
  let cur = '';
  for (let i = 0; i < t.length; i++) {
    if (t[i] === '\\' && t[i + 1] === '|') {
      cur += '|';
      i++;
    } else if (t[i] === '|') {
      cells.push(cur.trim());
      cur = '';
    } else {
      cur += t[i];
    }
  }
  cells.push(cur.trim());
  return cells;
}

function isTableStart(lines: string[], i: number): boolean {
  return (
    i + 1 < lines.length &&
    lines[i].includes('|') &&
    TABLE_SEP_RE.test(lines[i + 1]) &&
    lines[i + 1].includes('-') &&
    splitTableRow(lines[i]).length === splitTableRow(lines[i + 1]).length
  );
}

function renderTable(header: string[], aligns: string[], rows: string[][]): string {
  const cell = (tag: 'th' | 'td', text: string, idx: number) => {
    const a = aligns[idx];
    const attr = a ? ` style="text-align: ${a};" data-align="${a}"` : '';
    return `<${tag}${attr}>${formatInlineMarkdown(text)}</${tag}>`;
  };
  // a row with more cells than the header widens the table, so no cell is dropped
  const columns = Array.from({ length: Math.max(header.length, ...rows.map((r) => r.length)) }, (_, i) => i);
  const line = (tag: 'th' | 'td', row: string[]) =>
    `<tr>${columns.map((i) => cell(tag, row[i] ?? '', i)).join('')}</tr>`;
  const head = `<thead>${line('th', header)}</thead>`;
  const body = rows.length ? `<tbody>${rows.map((r) => line('td', r)).join('')}</tbody>` : '';
  return `<table>${head}${body}</table>`;
}

/** The mark in the box of a task item and the words after it, or null for an item that is no task. */
function taskParts(text: string): [mark: string, words: string] | null {
  const box = /^\[([ xX])\]\s/.exec(text);
  if (!box) return null;
  const words = text.slice(box[0].length).trimStart();
  return /[\n\r\u2028\u2029]/.test(words) ? null : [box[1], words];
}

/** What goes inside the `<li>` of an item, before its nested list, and the attribute of the `<li>`. */
function itemHtml(item: ListItem): { attr: string; inner: string } {
  const task = taskParts(item.text);
  const code = item.code ?? '';
  if (!task) return { attr: '', inner: formatInlineMarkdown(item.text) + code };
  // what stands for the words of a task that holds only code
  const words = item.code && task[1] === '&nbsp;' ? '' : task[1];
  const checked = task[0].toLowerCase() === 'x' ? ' checked' : '';
  const inner = `<input type="checkbox" contenteditable="false"${checked}> ${formatInlineMarkdown(words)}`;
  return { attr: ' data-task="1"', inner: inner + code };
}

function renderListLevel(items: ListItem[], state: { i: number }, indent: number): string {
  const first = items[state.i];
  const tag = first.ordered ? 'ol' : 'ul';
  // a list that starts at another number keeps it
  let out = first.ordered && first.number !== 1 ? `<ol start="${first.number}">` : `<${tag}>`;
  while (state.i < items.length && items[state.i].indent === indent && items[state.i].ordered === first.ordered) {
    const { attr, inner } = itemHtml(items[state.i]);
    state.i++;
    const nested =
      state.i < items.length && items[state.i].indent > indent
        ? renderListLevel(items, state, items[state.i].indent)
        : '';
    out += `<li${attr}>${inner}${nested}</li>`;
  }
  return `${out}</${tag}>`;
}

/** Convert Markdown to HTML for the contentEditable editor. */
export function markdownToHtml(md: string): string {
  if (!md || !md.trim()) return '<p><br></p>';

  const lines = md.replace(/\r\n/g, '\n').split('\n');
  const htmlParts: string[] = [];

  let paragraphLine = -2; // the input line the last part, a plain paragraph, ended on
  let fence = ''; // the fence that opened the code block: as many or more of the same mark close it
  let inCodeBlock = false;
  let codeLang = '';
  let codeBlockContent: string[] = [];
  let inAlign: 'center' | 'right' | null = null;
  let alignContent: string[] = [];

  /** Whether a `:::` line follows, so an align block opened on line `from` has an end. */
  const closesAlign = (from: number) => lines.slice(from + 1).some((l) => l.trim() === ':::');
  let next = 0; // the lines before it are read already

  for (let i = 0; i < lines.length; i++) {
    if (i < next) continue;
    const line = lines[i];

    // Code block ``` or ~~~
    const ticks = fenceOf(line);
    if (ticks && (!inCodeBlock || (ticks.marks.startsWith(fence) && !ticks.rest.trim()))) {
      if (inCodeBlock) {
        htmlParts.push(codeHtml(codeLang, codeBlockContent.join('\n')));
        codeBlockContent = [];
        inCodeBlock = false;
        codeLang = '';
      } else {
        inCodeBlock = true;
        fence = ticks.marks;
        codeBlockContent = [];
        codeLang = ticks.rest
          .trim()
          .split(/\s+/)[0]
          .replace(/[^\w+#.-]/g, '');
      }
      continue;
    }

    if (inCodeBlock) {
      codeBlockContent.push(line);
      continue;
    }

    // Align container ::: center / ::: right / :::
    if (line.trim() === '::: center' && closesAlign(i)) {
      inAlign = 'center';
      alignContent = [];
      continue;
    }
    if (line.trim() === '::: right' && closesAlign(i)) {
      inAlign = 'right';
      alignContent = [];
      continue;
    }
    if (line.trim() === ':::' && inAlign) {
      const innerHtml = markdownToHtml(alignContent.join('\n'));
      htmlParts.push(`<div style="text-align: ${inAlign};">${innerHtml}</div>`);
      inAlign = null;
      alignContent = [];
      continue;
    }
    if (inAlign) {
      alignContent.push(line);
      continue;
    }

    // Blank line
    if (!line.trim()) continue;

    // A sketch on its own line: ![label](sketch:sk_…)
    const sketchLine = SKETCH_LINE.exec(line.trim());
    if (sketchLine) {
      const block = sketchBlockElement(sketchLine[2], sketchLine[1]);
      // written with or without "!", and saved the same way
      block.dataset.bang = line.trim().startsWith('!') ? '1' : '0';
      htmlParts.push(block.outerHTML);
      continue;
    }

    // A canvas on its own line: ![label](canvas:cv_…[#b_…])
    const canvasLine = CANVAS_LINE.exec(line.trim());
    if (canvasLine) {
      htmlParts.push(canvasBlockElement(canvasLine[2], canvasLine[1], canvasLine[3]).outerHTML);
      continue;
    }

    // A diagram on its own line: [label](diagram:dg_…)
    const diagramLine = DIAGRAM_LINE.exec(line.trim());
    if (diagramLine) {
      const bang = line.trim().startsWith('!') ? '1' : '0';
      htmlParts.push(diagramBlockHtml(diagramLine[2], diagramLine[1]).replace('<div ', `<div data-bang="${bang}" `));
      continue;
    }

    // Horizontal rule
    if (HR_RE.test(line)) {
      htmlParts.push('<hr>');
      continue;
    }

    // Headings (# .. ######)
    const heading = line.match(/^(#{1,6})\s+(.*)$/);
    if (heading) {
      const level = heading[1].length;
      htmlParts.push(`<h${level}>${formatInlineMarkdown(heading[2])}</h${level}>`);
      continue;
    }

    // Blockquote: merge consecutive "> " lines into one quote, blank ">" = paragraph break
    if (/^>\s?/.test(line)) {
      const quoteLines: string[] = [];
      while (i < lines.length && /^>\s?/.test(lines[i])) {
        quoteLines.push(lines[i].replace(/^>\s?/, ''));
        i++;
      }
      i--;
      const paras: string[] = [];
      let cur: string[] = [];
      for (const q of quoteLines) {
        if (!q.trim()) {
          if (cur.length) paras.push(cur.join('<br>'));
          cur = [];
        } else {
          cur.push(formatInlineMarkdown(q));
        }
      }
      if (cur.length) paras.push(cur.join('<br>'));
      const callout = quoteLines[0].match(CALLOUT_RE);
      if (callout) {
        const kind = calloutKind(callout[1]);
        // the marker is the first line of the first paragraph; keep any text that follows it
        const first = paras[0]?.replace(/^[^<]*?\[!\w+\]\s*(<br>)?/i, '') ?? '';
        const bodyParas = [...(first ? [first] : []), ...paras.slice(1)];
        // the word it was written with (NOTE, IMPORTANT), which the editor draws as one of its own kinds
        const marker = escapeHtml(callout[1].toUpperCase());
        const titled = callout[2] ? ' data-titled="true"' : '';
        const inner = (bodyParas.length ? bodyParas : ['']).map((p) => `<p>${p || '<br>'}</p>`).join('');
        htmlParts.push(`<blockquote data-callout="${kind}" data-marker="${marker}"${titled}>${inner}</blockquote>`);
        continue;
      }
      htmlParts.push(`<blockquote>${paras.map((p) => `<p>${p}</p>`).join('')}</blockquote>`);
      continue;
    }

    // Table
    if (isTableStart(lines, i)) {
      const header = splitTableRow(lines[i]);
      const aligns = splitTableRow(lines[i + 1]).map((c) => {
        const left = c.startsWith(':');
        const right = c.endsWith(':');
        return left && right ? 'center' : right ? 'right' : left ? 'left' : '';
      });
      const rows: string[][] = [];
      let j = i + 2;
      while (j < lines.length && lines[j].trim() && lines[j].includes('|')) {
        rows.push(splitTableRow(lines[j]));
        j++;
      }
      htmlParts.push(renderTable(header, aligns, rows));
      i = j - 1;
      continue;
    }

    // Lists (bulleted, ordered, task, nested by indentation)
    if (LIST_RE.test(line)) {
      const { items, end } = readList(lines, i);
      next = end;
      const state = { i: 0 };
      while (state.i < items.length) {
        htmlParts.push(renderListLevel(items, state, items[state.i].indent));
      }
      continue;
    }

    // Regular paragraph line. A line right after another one is the same paragraph on a new line: two paragraphs
    // would be written back with a blank line between them that nobody typed
    if (line.trim() && paragraphLine === i - 1) {
      const last = htmlParts.length - 1;
      htmlParts[last] = `${htmlParts[last].slice(0, -'</p>'.length)}<br>${formatInlineMarkdown(line)}</p>`;
    } else {
      htmlParts.push(`<p>${formatInlineMarkdown(line)}</p>`);
    }
    if (line.trim()) paragraphLine = i;
  }

  if (inCodeBlock) htmlParts.push(codeHtml(codeLang, codeBlockContent.join('\n')));

  return htmlParts.join('\n');
}

/** The first line's words: with no words and no box the code block, taken off `code`, opens on the item's own line. */
function firstWords(text: string, code: string[], task: boolean): string {
  if (text || !code.length) return text;
  // a box needs words to be a box in the read view (GFM), so an invisible one stands for them
  return task ? '&nbsp;' : (code.shift() ?? '');
}

/**
 * Traverses an HTMLElement and serializes its content into clean, standard Markdown.
 */
export function htmlToMarkdown(root: HTMLElement): string {
  const labelOf = (el: HTMLElement, fallback: string) => {
    const label = (dataOf(el).label || fallback).replace(/\n+/g, ' ');
    // brackets stay as written when they pair up; a lone one would break the reference
    return /^(?:[^[\]]|\[[^[\]]*\])*$/.test(label) ? label : label.replace(/[[\]]+/g, ' ');
  };

  /** The "!" a drawing line was written with; `usual` for one the editor inserted itself. */
  const bangOf = (el: HTMLElement, usual: '!' | '') => {
    const written = dataOf(el).bang;
    if (written === undefined) return usual;
    return written === '1' ? '!' : '';
  };

  // the id is checked against the real id shape, so nothing but dg_xxxxxxxx can come back out of the DOM
  const diagramLink = (el: HTMLElement, id: string) =>
    /^dg_[0-9a-f]{8}$/.test(id) ? `${bangOf(el, '')}[${labelOf(el, 'Diagram')}](diagram:${id})` : '';

  const embedLink = (el: HTMLElement, kind: string) => {
    const id = dataOf(el).id ?? '';
    if ((kind !== 'sketch' && kind !== 'diagram') || !EMBED_ID[kind].test(id)) return '';
    return `${dataOf(el).image ? '!' : ''}[${labelOf(el, '')}](${kind}:${id})`;
  };

  const canvasLink = (el: HTMLElement, id: string, image: boolean) => {
    if (!/^cv_[0-9a-f]{8}$/.test(id)) return '';
    const frag = el.getAttribute('data-fragment');
    const fragment = frag && /^(b|p)_[0-9a-f]{8}$/.test(frag) ? `#${frag}` : '';
    return `${image ? '!' : ''}[${labelOf(el, 'Canvas')}](canvas:${id}${fragment})`;
  };

  const sketchLink = (el: HTMLElement, id: string) =>
    /^sk_[0-9a-f]{8}$/.test(id) ? `${bangOf(el, '!')}[${labelOf(el, 'Sketch')}](sketch:${id})` : '';

  function serializeInline(node: Node): string {
    if (node.nodeType === Node.TEXT_NODE) {
      // eslint-disable-next-line no-irregular-whitespace -- non-breaking space is matched on purpose
      return (node.nodeValue || '').replace(/ /g, ' ');
    }

    if (node.nodeType !== Node.ELEMENT_NODE) {
      return '';
    }

    const el = node as HTMLElement;
    const tag = el.tagName.toLowerCase();
    const data = dataOf(el);
    const inlineDiagramId = el.getAttribute('data-diagram');
    if (inlineDiagramId) return diagramLink(el, inlineDiagramId);
    const inlineSketchId = el.getAttribute('data-sketch');
    if (inlineSketchId) return sketchLink(el, inlineSketchId);
    const inlineCanvasChip = el.getAttribute('data-canvas-chip');
    if (inlineCanvasChip) return canvasLink(el, inlineCanvasChip, data.image !== undefined);
    const embedChip = data.embedChip;
    if (embedChip) return embedLink(el, embedChip);
    const inlineCanvasId = el.getAttribute('data-canvas');
    if (inlineCanvasId) return canvasLink(el, inlineCanvasId, true);

    const childrenText = Array.from(el.childNodes).map(serializeInline).join('');

    const escaped = data.mdEsc;
    // words typed beside it stay where they are, and the mark keeps its backslash
    if (escaped) return childrenText.replace(escaped, () => `\\${escaped}`);

    switch (tag) {
      case 'strong':
      case 'b':
        return childrenText ? `**${childrenText}**` : '';
      case 'em':
      case 'i': {
        // Underscore italics stay underscores, so a save does not rewrite the text around the edit.
        const mark = el.dataset.mark === '_' ? '_' : '*';
        return childrenText ? `${mark}${childrenText}${mark}` : '';
      }
      case 's':
      case 'del':
      case 'strike':
        return childrenText ? `~~${childrenText}~~` : '';
      case 'mark':
        return childrenText ? `<mark>${childrenText}</mark>` : '';
      case 'code':
        return childrenText ? `\`${childrenText}\`` : '';
      case 'a': {
        const href = el.getAttribute('href') || '#';
        const written = data.mdLabel;
        const address = markdownAddress(href);
        if (written && unescapeMarks(written) === el.textContent) return `[${written}](${address})`;
        return `[${childrenText || 'link'}](${address})`;
      }
      case 'img': {
        let src = el.getAttribute('src') || '';
        if (!src || src.startsWith('uploading:')) return '';
        const written = data.mdSrc;
        if (written && src === data.mdShown) src = written;
        else
          try {
            // only this board's own address is left out: another site's /uploads/ picture is that site's
            src = boardUploadPath(src) ?? src;
          } catch {
            // ignore
          }
        const alt = el.getAttribute('alt') || '';

        // Extract width if resized
        let width = el.getAttribute('width') || '';
        if (!width && el.style.width) {
          const match = el.style.width.match(/^(\d+(?:px|%)?)/);
          if (match) width = match[1].replace(/px$/, '');
        }

        if (width && width !== 'auto') {
          return `![${alt ? `${alt}|${width}` : width}](${src})`;
        }
        return `![${alt}](${src})`;
      }
      case 'br':
        return '\n';
      case 'span':
        if (el.hasAttribute('data-key')) return el.getAttribute('data-key') ?? '';
        return el.hasAttribute('data-ref') ? `[[${el.getAttribute('data-ref')}]]` : childrenText;
      case 'input':
        return '';
      default:
        return childrenText;
    }
  }

  /** The words of a list item, on one line: without the lists and code blocks under it. */
  function itemText(li: HTMLElement): string {
    return Array.from(li.childNodes)
      .filter((c) => !(c.nodeType === Node.ELEMENT_NODE && /^(ul|ol|pre)$/i.test((c as HTMLElement).tagName)))
      .map(serializeInline)
      .join('')
      .trim()
      .replace(/\n/g, ' ');
  }

  /** `line`, the marker of an item with no words, with the first item of its bullet list on it (`- - a`), or null. */
  function joinedWith(line: string, list: HTMLElement, inset: string): string | null {
    const nested = serializeList(list, inset, true);
    const joined = `${line}${nested.slice(inset.length)}`;
    return nested.startsWith(`${inset}- `) && !HR_RE.test(joined.split('\n')[0]) ? joined : null;
  }

  /** The lines of one `<li>`. `underWords`: the item is the first of a list that follows a line of words. */
  function serializeItem(li: HTMLElement, marker: string, indent: string, underWords: boolean): string[] {
    const task = li.dataset.task === '1';
    const checkbox = li.querySelector(':scope > input[type="checkbox"]') as HTMLInputElement | null;
    const prefix = task ? `${marker}[${checkbox?.checked ? 'x' : ' '}] ` : marker;
    const text = itemText(li);
    // a code block stays in its item, its lines set in to the item's words
    const code = Array.from(li.children)
      .filter((c) => c.tagName === 'PRE')
      .flatMap((c) => serializeBlock(c).trimEnd().split('\n'));
    const inset = indent + ' '.repeat(marker.length);
    const first = firstWords(text, code, task);
    let children = Array.from(li.children).filter((c) => /^(ul|ol)$/i.test(c.tagName));
    let line = `${indent}${prefix}${first}`;
    // such an item with a bullet inside is written on one line, `- - a`
    if (underWords && !first && !task && !code.length && children.length) {
      const joined = joinedWith(line, children[0] as HTMLElement, inset);
      if (joined !== null) {
        line = joined;
        children = children.slice(1);
      }
    }
    const lines = [line, ...code.map((row) => (row ? inset + row : row))];
    for (const child of children) {
      const nested = serializeList(child as HTMLElement, inset, !!first && !code.length);
      if (nested) lines.push(nested);
    }
    return lines;
  }

  /**
   * Serialize a <ul>/<ol>, indenting nested lists under their parent item. `underWords`: the list's first line
   * follows a line of words, where a marker alone would turn those words into a heading.
   */
  function serializeList(list: HTMLElement, indent: string, underWords = false): string {
    const ordered = list.tagName.toLowerCase() === 'ol';
    const lines: string[] = [];
    let n = ordered ? Number(list.getAttribute('start') || 1) - 1 : 0;
    let under = ordered ? 3 : 2;
    for (const li of Array.from(list.children)) {
      // a list directly inside a list (pasted, or the browser's own "indent") is one level down
      if (/^(ul|ol)$/i.test(li.tagName)) {
        const nested = serializeList(li as HTMLElement, indent + ' '.repeat(under));
        if (nested) lines.push(nested);
      }
      if (li.tagName.toLowerCase() !== 'li') continue;
      n++;
      const marker = ordered ? `${n}. ` : '- ';
      under = marker.length;
      lines.push(...serializeItem(li as HTMLElement, marker, indent, underWords && !lines.length));
    }
    return lines.join('\n');
  }

  function serializeTable(table: HTMLElement): string {
    const rows = Array.from(table.querySelectorAll('tr'));
    if (!rows.length) return '';
    const cellText = (c: Element) =>
      Array.from(c.childNodes)
        .map(serializeInline)
        .join('')
        .trim()
        .replace(/\n/g, ' ')
        .split('|')
        .join(String.raw`\|`);
    const matrix = rows.map((r) => Array.from(r.children).map((c) => c as HTMLElement));
    const cols = Math.max(...matrix.map((r) => r.length));
    const pad = (cells: string[]) => Array.from({ length: cols }, (_, i) => cells[i] ?? '');
    const line = (cells: string[]) => `| ${pad(cells).join(' | ')} |`;
    const aligns = Array.from({ length: cols }, (_, i) => {
      const a = matrix[0][i]?.getAttribute('data-align') || matrix[0][i]?.style.textAlign || '';
      return a === 'center' ? ':---:' : a === 'right' ? '---:' : a === 'left' ? ':---' : '---';
    });
    const out = [line(matrix[0].map(cellText)), `| ${aligns.join(' | ')} |`];
    for (const r of matrix.slice(1)) out.push(line(r.map(cellText)));
    return out.join('\n');
  }

  const BLOCK_TAG_RE = /^(p|div|ul|ol|h[1-6]|pre|table|blockquote|hr)$/i;

  /**
   * Serialize children that may mix inline runs and block elements (the browser's editor can
   * produce e.g. <p><ul>…</ul></p>): inline runs become paragraphs, blocks keep their own form.
   */
  function serializeMixed(el: HTMLElement): string {
    let out = '';
    let inlineRun = '';
    const flush = () => {
      if (inlineRun.trim()) out += `${inlineRun.trim()}\n\n`;
      inlineRun = '';
    };
    for (const child of Array.from(el.childNodes)) {
      if (child.nodeType === Node.ELEMENT_NODE && BLOCK_TAG_RE.test((child as HTMLElement).tagName)) {
        flush();
        out += serializeBlock(child);
      } else {
        inlineRun += serializeInline(child);
      }
    }
    flush();
    return out;
  }

  function hasBlockChild(el: HTMLElement): boolean {
    return Array.from(el.children).some((c) => BLOCK_TAG_RE.test(c.tagName));
  }

  function serializeBlock(node: Node): string {
    if (node.nodeType === Node.TEXT_NODE) {
      // eslint-disable-next-line no-irregular-whitespace -- non-breaking space is matched on purpose
      const text = (node.nodeValue || '').replace(/ /g, ' ').trim();
      return text ? `${text}\n\n` : '';
    }

    if (node.nodeType !== Node.ELEMENT_NODE) {
      return '';
    }

    const el = node as HTMLElement;
    const tag = el.tagName.toLowerCase();
    const textAlign = el.style.textAlign;
    const diagramId = el.getAttribute('data-diagram');
    if (diagramId) return `${diagramLink(el, diagramId)}\n\n`;
    const sketchId = el.getAttribute('data-sketch');
    if (sketchId) return `${sketchLink(el, sketchId)}\n\n`;
    const canvasId = el.getAttribute('data-canvas');
    if (canvasId) return `${canvasLink(el, canvasId, true)}\n\n`;

    switch (tag) {
      case 'h1':
      case 'h2':
      case 'h3':
      case 'h4':
      case 'h5':
      case 'h6':
        return `${'#'.repeat(Number(tag[1]))} ${serializeInline(el)}\n\n`;
      case 'p': {
        if (hasBlockChild(el)) return serializeMixed(el);
        const inline = serializeInline(el);
        if (!inline.trim()) return '';
        if (textAlign === 'center') {
          return `::: center\n${inline}\n:::\n\n`;
        }
        if (textAlign === 'right') {
          return `::: right\n${inline}\n:::\n\n`;
        }
        return `${inline}\n\n`;
      }
      case 'blockquote': {
        const calloutType = el.getAttribute('data-callout');
        if (calloutType) {
          const body = (
            hasBlockChild(el) ? serializeMixed(el) : Array.from(el.childNodes).map(serializeInline).join('')
          )
            .trim()
            .replace(/\n\n+/g, '\n');
          const written = el.dataset.marker ?? '';
          const marker = written && calloutKind(written) === calloutType ? written : calloutType.toUpperCase();
          const lines = body.split('\n');
          // a title stays on the marker line, where it was written
          const title = el.dataset.titled && lines[0] ? ` ${lines.shift()}` : '';
          return [`> [!${marker}]${title}`, ...lines.map((l) => (l ? `> ${l}` : '>'))].join('\n') + '\n\n';
        }
        const inner = hasBlockChild(el)
          ? serializeMixed(el).trim().replace(/\n\n+/g, '\n\n')
          : Array.from(el.childNodes).map(serializeInline).join('').trim();
        return (
          inner
            .split('\n')
            .map((l) => (l ? `> ${l}` : '>'))
            .join('\n') + '\n\n'
        );
      }
      case 'pre': {
        const codeEl = el.querySelector('code');
        const code = codeEl?.textContent ?? el.textContent ?? '';
        const lang = (codeEl?.className.match(/language-([\w+#.-]+)/) || [])[1] || '';
        // longer than any run of backticks inside, which would otherwise end the block early
        const inside = Math.max(2, ...(code.match(/`+/g) ?? []).map((run) => run.length));
        const marks = '`'.repeat(inside + 1);
        return `${marks}${lang}\n${code.replace(/\n$/, '')}\n${marks}\n\n`;
      }
      case 'hr':
        return '---\n\n';
      case 'ul':
      case 'ol': {
        const out = serializeList(el, '');
        return out ? `${out}\n\n` : '';
      }
      case 'table': {
        const out = serializeTable(el);
        return out ? `${out}\n\n` : '';
      }
      case 'div': {
        if (textAlign === 'center') {
          const content = Array.from(el.childNodes).map(serializeBlock).join('').trim();
          return `::: center\n${content}\n:::\n\n`;
        }
        if (textAlign === 'right') {
          const content = Array.from(el.childNodes).map(serializeBlock).join('').trim();
          return `::: right\n${content}\n:::\n\n`;
        }
        return serializeMixed(el);
      }
      default: {
        const inline = serializeInline(el);
        return inline ? `${inline}\n\n` : '';
      }
    }
  }

  // Inline runs typed directly at the root (no <p>) must stay in one paragraph
  return serializeMixed(root).trim();
}
