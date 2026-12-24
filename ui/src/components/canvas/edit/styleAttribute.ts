/**
 * Change one declaration inside the written form of a `style` attribute, leaving the rest of it as written:
 * spacing, quotes, entities (`&quot;`) and every other declaration.
 */

/** The new written attribute, or `null` when nothing is left of it. */
export type AttributeEdit = string | null;

/** One thing at a time of a piece of CSS, so that `;`, `:` and braces inside strings, comments and `()` do not count. */
const TOKEN =
  /\/\*[\s\S]*?(?:\*\/|$)|"(?:\\[\s\S]|[^"\\])*(?:"|$)|'(?:\\[\s\S]|[^'\\])*(?:'|$)|\\[\s\S]?|(?<=url)\(\s*[^"'()\s]*\s*\)|[(){};]|[^"'/\\(){};]+|\//g;

/** Whether a string or comment token was never closed, or a backslash escapes nothing. */
function open(token: string): boolean {
  if (token.startsWith('/*')) return token.length < 4 || !token.endsWith('*/');
  if (token === '\\') return true;
  if (token[0] !== '"' && token[0] !== "'") return false;
  return !/^(["'])(?:\\[\s\S]|(?!\1)[^\\])*\1$/.test(token);
}

/** A piece of CSS cut at its top-level `;`. */
export interface Split {
  /** Where each declaration starts and ends (the `;` left out). */
  ranges: [number, number][];
  /** False when something is left open, which would swallow whatever follows. */
  closed: boolean;
}

/** Cut a list of declarations where each ends. */
export function splitDeclarations(css: string): Split {
  const ranges: [number, number][] = [];
  let start = 0;
  let depth = 0;
  let closed = true;
  for (const m of css.matchAll(TOKEN)) {
    const t = m[0];
    if (open(t)) closed = false;
    else if (t === '(' || t === '{') depth++;
    else if (t === ')' || t === '}') {
      if (--depth < 0) closed = false;
    } else if (t === ';' && depth <= 0) {
      ranges.push([start, m.index]);
      start = m.index + 1;
    }
  }
  ranges.push([start, css.length]);
  return { ranges, closed: closed && depth === 0 };
}

const NAMED: Record<string, string> = { quot: '"', apos: "'", amp: '&', lt: '<', gt: '>', nbsp: ' ' };

/** An attribute's written value as the browser reads it, with the written place of every character of it. */
function decode(raw: string): { text: string; at: number[] } {
  let text = '';
  const at: number[] = [];
  for (const m of raw.matchAll(/&(#\d+|#x[0-9a-f]+|[a-z][a-z0-9]*);|[\s\S]/gi)) {
    let char = m[0];
    if (m[1]?.[0] === '#') {
      const code = m[1][1].toLowerCase() === 'x' ? parseInt(m[1].slice(2), 16) : Number(m[1].slice(1));
      char = String.fromCodePoint(code <= 0x10ffff ? code : 0xfffd);
    } else if (m[1]) char = NAMED[m[1]] ?? '_'; // a rarer name stands for one character that means nothing to CSS
    for (let i = 0; i < char.length; i++) at.push(m.index);
    text += char;
  }
  at.push(raw.length);
  return { text, at };
}

interface Declaration {
  start: number;
  end: number;
  name: string;
  /** Where the value itself sits, without `!important`. */
  from: number;
  to: number;
  important: boolean;
}

function read(value: string): Declaration[] {
  return splitDeclarations(value).ranges.flatMap(([start, end]) => {
    const raw = value.slice(start, end);
    // a comment ends at its first "*/": one that could run on would make a long pile of comments take for ever
    const m = /^(\s*(?:\/\*(?:[^*]|\*(?!\/))*\*\/\s*)*)([^:\s]+)(\s*:\s*)([\s\S]*?)(\s*!\s*important)?\s*$/i.exec(raw);
    if (!m) return [];
    const from = start + m[1].length + m[2].length + m[3].length;
    const name = m[2].startsWith('--') ? m[2] : m[2].toLowerCase();
    return [{ start, end, name, from, to: from + m[4].length, important: !!m[5] }];
  });
}

/** Refuse a value that would close its declaration and open another, or stay open and swallow the next. */
function checkValue(value: string): void {
  const split = splitDeclarations(value);
  const bare = value.replace(TOKEN, (t) => (/^["'/]/.test(t) && t.length > 1 ? '' : t));
  if (!split.closed || split.ranges.length > 1 || /[{}]/.test(bare)) throw new Error('this value is not one value');
}

/** Shorthands whose longhands do not start with their name. */
const SHORTHANDS: Record<string, string[]> = {
  inset: ['top', 'right', 'bottom', 'left'],
  font: ['line-height'],
  gap: ['row-gap', 'column-gap'],
  'place-items': ['align-items', 'justify-items'],
  'place-content': ['align-content', 'justify-content'],
};
const covers = (shorthand: string, name: string) =>
  name.startsWith(`${shorthand}-`) || !!SHORTHANDS[shorthand]?.includes(name);

/**
 * @param raw - The attribute as written (`style="…"`), or `null` when the element has none.
 * @param prop - The CSS property.
 * @param value - Its new value, which may end in `!important`; `null` or empty removes the property.
 */
export function editStyleValue(raw: string | null, prop: string, value: string | null): AttributeEdit {
  const name = prop.startsWith('--') ? prop : prop.trim().toLowerCase();
  if (!/^(--[^\s:;]+|-?[a-z][a-z0-9-]*)$/.test(name)) throw new Error('this is not a property');
  const wanted = (value ?? '').trim();
  const important = /\s*!\s*important\s*$/i.test(wanted);
  const next = wanted.replace(/\s*!\s*important\s*$/i, '');
  if (next) checkValue(next);

  const parts = raw === null ? null : /^([^\s=]+)(?:(\s*=\s*)(["']?)([\s\S]*)\3)?$/.exec(raw);
  const attr = parts?.[1] ?? 'style';
  const equals = parts?.[2] ?? '=';
  const quote = parts?.[3] || '"';
  // Unquoted, it may hold a quote mark that would end the quotes it is about to get
  let inner = parts?.[4] ?? '';
  if (parts && !parts[3]) inner = inner.replace(/"/g, '&quot;');
  const escaped = next.replace(/&/g, '&amp;').replace(new RegExp(quote, 'g'), quote === '"' ? '&quot;' : '&#39;');

  const { text, at } = decode(inner);
  const all = read(text);
  const same = all.filter((d) => d.name === name);
  if (!next) {
    if (!same.length) return raw;
    for (const d of same.reverse()) {
      inner = inner.slice(0, at[d.start]) + inner.slice(at[d.end + 1] ?? inner.length);
    }
    inner = inner.trim();
    return inner ? `${attr}${equals}${quote}${inner}${quote}` : null;
  }
  // The one that wins today: the last important one, else the last one
  const target = [...same].reverse().find((d) => d.important) ?? same[same.length - 1];
  // A shorthand written after it would still override it ("margin" after "margin-top")
  const shadowed = target && all.some((d) => d.start > target.start && covers(d.name, name));
  if (target && !shadowed) {
    const mark = important && !target.important ? ' !important' : '';
    inner = inner.slice(0, at[target.from]) + escaped + mark + inner.slice(at[target.to]);
  } else {
    if (!splitDeclarations(text).closed) throw new Error('the style already written here is broken');
    // Drop what trails: spaces and `;`, but not the `;` that ends an entity
    let head = inner.trimEnd();
    while (head.endsWith(';') && !/&(#\d+|#x[0-9a-f]+|[a-z][a-z0-9]*);$/i.test(head))
      head = head.slice(0, -1).trimEnd();
    // Under an `!important` shorthand a plain value would never show
    const mark = important || all.some((d) => d.important && covers(d.name, name)) ? ' !important' : '';
    inner = `${head}${head ? '; ' : ''}${name}: ${escaped}${mark}`;
  }
  return `${attr}${equals}${quote}${inner}${quote}`;
}
