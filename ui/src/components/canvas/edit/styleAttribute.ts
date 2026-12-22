/**
 * Change one declaration inside the written form of a `style` attribute, leaving the rest of it as written:
 * spacing, quotes, entities (`&quot;`) and every other declaration.
 */

/** The new written attribute, or `null` when nothing is left of it. */
export type AttributeEdit = string | null;

/** Parts of a written value that may hold `;` or `:` without meaning it. */
const TOKEN = /&(?:#\d+|#x[0-9a-f]+|[a-z]+\d*);|"[^"]*"|'[^']*'|\/\*[\s\S]*?\*\/|\\[\s\S]|[();]|[^&"'/\\();]+|[\s\S]/gi;
const QUOTE_ENTITY = /^&(quot|apos|#34|#39|#x22|#x27);$/i;

/** Where each declaration starts and ends (the `;` left out). */
function declarations(value: string): [number, number][] {
  const out: [number, number][] = [];
  let start = 0;
  let depth = 0;
  let quote = '';
  for (const m of value.matchAll(TOKEN)) {
    const t = m[0];
    if (QUOTE_ENTITY.test(t)) {
      const q = /apos|39|27/i.test(t) ? "'" : '"';
      quote = quote === q ? '' : quote || q;
    } else if (quote) continue;
    else if (t === '(') depth++;
    else if (t === ')') depth--;
    else if (t === ';' && depth <= 0) {
      out.push([start, m.index]);
      start = m.index + 1;
    }
  }
  out.push([start, value.length]);
  return out;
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
  return declarations(value).flatMap(([start, end]) => {
    const raw = value.slice(start, end);
    const m = /^(\s*(?:\/\*[\s\S]*?\*\/\s*)*)([^:\s]+)(\s*:\s*)([\s\S]*?)(\s*!\s*important)?\s*$/i.exec(raw);
    if (!m) return [];
    const from = start + m[1].length + m[2].length + m[3].length;
    const name = m[2].startsWith('--') ? m[2] : m[2].toLowerCase();
    return [{ start, end, name, from, to: from + m[4].length, important: !!m[5] }];
  });
}

/** Refuse a value that would close its declaration and open another. */
function checkValue(value: string): void {
  if (declarations(value.replace(/&/g, ' ')).length > 1 || /[{}]/.test(value.replace(/"[^"]*"|'[^']*'/g, '')))
    throw new Error('this value is not one value');
}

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
  let inner = parts?.[4] ?? '';
  const escaped = next.replace(/&/g, '&amp;').replace(new RegExp(quote, 'g'), quote === '"' ? '&quot;' : '&#39;');

  const all = read(inner);
  const same = all.filter((d) => d.name === name);
  if (!next) {
    if (!same.length) return raw;
    for (const d of same.reverse()) {
      inner = inner.slice(0, d.start) + inner.slice(d.end + 1);
    }
    inner = inner.trim();
    return inner ? `${attr}${equals}${quote}${inner}${quote}` : null;
  }
  // The one that wins today: the last important one, else the last one
  const target = [...same].reverse().find((d) => d.important) ?? same[same.length - 1];
  // A shorthand written after it would still override it ("margin" after "margin-top")
  const shadowed = target && all.some((d) => d.start > target.start && name.startsWith(`${d.name}-`));
  if (target && !shadowed) {
    const mark = important && !target.important ? ' !important' : '';
    inner = inner.slice(0, target.from) + escaped + mark + inner.slice(target.to);
  } else {
    const head = inner.replace(/[\s;]+$/, '');
    inner = `${head}${head ? '; ' : ''}${name}: ${escaped}${important ? ' !important' : ''}`;
  }
  return `${attr}${equals}${quote}${inner}${quote}`;
}
