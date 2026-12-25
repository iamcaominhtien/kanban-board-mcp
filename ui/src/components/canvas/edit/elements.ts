/**
 * The things a person can insert into a frame: their names in the insert list, and the page text each one is written
 * as. Every look is written on the element itself, so that it means the same in any page.
 */
import type { ShellIconName } from '../shell/ShellIcon';

export type Kind =
  | 'container'
  | 'rectangle'
  | 'ellipse'
  | 'line'
  | 'text'
  | 'link'
  | 'image'
  | 'icon'
  | 'list'
  | 'table'
  | 'button'
  | 'input'
  | 'textarea'
  | 'checkbox'
  | 'select';

export interface Entry {
  kind: Kind;
  name: string;
  group: 'Layout' | 'Content' | 'Form';
  icon: ShellIconName;
  /** Other words people look for it with. */
  also: string;
}

/** The insert list, in its order. */
export const ENTRIES: Entry[] = [
  { kind: 'container', name: 'Container', group: 'Layout', icon: 'container', also: 'box group section div stack' },
  { kind: 'rectangle', name: 'Rectangle', group: 'Layout', icon: 'rectangle', also: 'box square shape' },
  { kind: 'ellipse', name: 'Ellipse', group: 'Layout', icon: 'ellipse', also: 'circle oval round shape' },
  { kind: 'line', name: 'Line', group: 'Layout', icon: 'slant', also: 'divider separator rule' },
  { kind: 'text', name: 'Text', group: 'Content', icon: 'words', also: 'paragraph heading title label' },
  { kind: 'link', name: 'Link', group: 'Content', icon: 'link', also: 'url' },
  { kind: 'image', name: 'Image', group: 'Content', icon: 'picture', also: 'picture photo' },
  { kind: 'icon', name: 'Icon', group: 'Content', icon: 'star', also: 'star symbol' },
  { kind: 'list', name: 'List', group: 'Content', icon: 'bullets', also: 'bullets items' },
  { kind: 'table', name: 'Table', group: 'Content', icon: 'cells', also: 'grid rows columns' },
  { kind: 'button', name: 'Button', group: 'Form', icon: 'pushbutton', also: '' },
  { kind: 'input', name: 'Input', group: 'Form', icon: 'field', also: 'field' },
  { kind: 'textarea', name: 'Text area', group: 'Form', icon: 'longfield', also: 'textarea field' },
  { kind: 'checkbox', name: 'Checkbox', group: 'Form', icon: 'tick', also: 'tick box' },
  { kind: 'select', name: 'Dropdown', group: 'Form', icon: 'dropdown', also: 'select choice combo menu down' },
];

/** The entry of one kind. */
export const entryOf = (kind: Kind): Entry => ENTRIES.find((e) => e.kind === kind)!;

const plain = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/gi, 'd')
    .toLowerCase()
    .trim();

/**
 * The entries that answer to some words, in the order of the list: by a word of the name, from its first or second
 * letter ("in" finds Line and Input, not Container), else by what else it is called.
 */
export function find(words: string): Entry[] {
  const q = plain(words);
  if (!q) return ENTRIES;
  const near = (word: string) => word.startsWith(q) || word.startsWith(q, 1);
  const named = ENTRIES.filter((e) => plain(e.name).startsWith(q) || plain(e.name).split(' ').some(near));
  return named.length ? named : ENTRIES.filter((e) => e.also.split(' ').some((w) => w && w.startsWith(q)));
}

/** The one Enter takes: the first whose name starts with the words, else the first there is. */
export function best(found: Entry[], words: string): Entry | undefined {
  const q = plain(words);
  return found.find((e) => q && plain(e.name).startsWith(q)) ?? found[0];
}

/** What the place asks of the thing put there. */
export interface Room {
  /** Things stand side by side there: one that fills the width shares it instead. */
  row?: boolean;
  /** The space the thing keeps itself, because the place gives none. */
  space?: { top?: number; bottom?: number; left?: number; right?: number };
}

const GREY = '#d5dbd6';
const MUTED = '#66736b';
const FIELD = `box-sizing:border-box;padding:0 12px;border:1px solid #b9c2bb;border-radius:8px;background:#fff;color:${MUTED};font:inherit`;
const STAR = 'M12 4l2.5 5 5.5.8-4 3.9 1 5.5-5-2.6-5 2.6 1-5.5-4-3.9 5.5-.8z';

/** How the empty box of a picture looks, taken away again when the picture is chosen. */
export const BLANK_PICTURE = { height: '76px', background: '#e6eae6', 'border-radius': '8px' };

const px = (n = 0) => (n ? `${n}px` : '0');
/** The margin a place asks of what is put in it. */
export const marginOf = ({ space: s = {} }: Room) =>
  s.top || s.bottom || s.left || s.right
    ? `${px(s.top)} ${px(s.right)} ${px(s.bottom)} ${px(s.left)}`.replace(/^(\S+) (\S+) \1 \2$/, '$1 $2')
    : '';

const escape = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');

/** The page text of a new element. */
export function markup(kind: Kind, room: Room = {}, words: { label?: string; type?: string } = {}): string {
  const margin = marginOf(room);
  const fills = room.row ? 'flex:1 1 120px;min-width:0' : 'width:100%';
  /** A style with the margin the place needs; `reset` is for elements a browser gives one of its own. */
  const style = (css: string, reset = false) => {
    const m = margin || (reset ? '0' : '');
    return `style="${m ? `margin:${m};` : ''}${css}"`;
  };
  const label = words.label ? ` aria-label="${escape(words.label)}"` : '';
  switch (kind) {
    case 'container':
      return `<div ${style(`display:flex;flex-direction:column;gap:16px;${fills}`)}></div>`;
    case 'rectangle':
      return `<div role="img" aria-label="Rectangle" ${style(`flex:none;width:120px;max-width:100%;height:64px;border-radius:8px;background:${GREY}`)}></div>`;
    case 'ellipse':
      return `<div role="img" aria-label="Ellipse" ${style(`flex:none;width:64px;height:64px;border-radius:50%;background:${GREY}`)}></div>`;
    case 'line':
      return `<hr ${style(`${room.row ? 'flex:1 1 120px' : 'flex:none;width:100%'};height:2px;border:0;background:#8b938d`, true)}>`;
    case 'text':
      return `<p ${style('font-size:16px;overflow-wrap:anywhere', true)}>${escape(words.label ?? 'Type something')}</p>`;
    case 'link':
      return `<a href="#" ${style('display:block;width:fit-content;max-width:100%;font-size:16px;color:#1d5fd1;text-decoration:underline;overflow-wrap:anywhere')}>Link text</a>`;
    case 'image':
      return `<img alt="" ${style(`display:block;${room.row ? fills : 'flex:none;width:100%'};height:${BLANK_PICTURE.height};border-radius:${BLANK_PICTURE['border-radius']};background:${BLANK_PICTURE.background}`)}>`;
    case 'icon':
      return `<svg viewBox="0 0 24 24" role="img" aria-label="Star" ${style('display:block;flex:none;width:32px;height:32px;fill:none;stroke:#1c2620;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round')}><path d="${STAR}"></path></svg>`;
    case 'button':
      return `<button type="button" ${style('display:flex;align-items:center;justify-content:center;box-sizing:border-box;width:fit-content;max-width:100%;min-height:42px;padding:6px 22px;border:0;border-radius:8px;background:#2f3a34;color:#fff;font:inherit;font-weight:700;overflow-wrap:anywhere;cursor:pointer', true)}>${escape(words.label ?? 'Button')}</button>`;
    case 'input':
      return `<input type="${words.type ?? 'text'}" placeholder="${escape(words.label ?? 'Type here')}"${label} ${style(`${fills};height:40px;${FIELD}`, true)}>`;
    case 'textarea':
      return `<textarea placeholder="Type here" ${style(`display:block;${fills};height:80px;${FIELD.replace('padding:0 12px', 'padding:10px 12px')};resize:vertical`, true)}></textarea>`;
    case 'checkbox':
      return `<label ${style('display:flex;align-items:center;gap:8px;width:fit-content;max-width:100%;font-size:15px;overflow-wrap:anywhere')}><input type="checkbox" style="flex:none;width:18px;height:18px;margin:0"><span>Option</span></label>`;
    case 'select':
      return `<select aria-label="Choose one" ${style(`${fills};height:40px;${FIELD}`, true)}><option>Choose one</option><option>First choice</option><option>Second choice</option></select>`;
    case 'list':
      return `<ul ${style('padding-left:20px;list-style:disc;font-size:15px;line-height:1.5;overflow-wrap:anywhere', true)}>\n<li>First item</li>\n<li>Second item</li>\n<li>Third item</li>\n</ul>`;
    case 'table': {
      const cell = 'padding:4px 8px;border:1px solid #c9d1cb;text-align:left';
      const row = (tag: string, text: string, css: string) =>
        `<tr>${`<${tag} style="${css}">${text}</${tag}>`.repeat(3)}</tr>`;
      return `<table ${style(`${fills};border-collapse:collapse;font-size:13px;overflow-wrap:anywhere`)}>\n<thead>\n${row('th', 'Column', `${cell};background:#eef0ec`)}\n</thead>\n<tbody>\n${row('td', 'Cell', cell)}\n${row('td', 'Cell', cell)}\n</tbody>\n</table>`;
    }
  }
}

/**
 * The "Sign in" layout an empty frame offers.
 * @param spaced - Whether the page keeps things apart by itself.
 */
export const signIn = (spaced: boolean): string => {
  const room: Room = spaced ? {} : { space: { top: 16 } };
  return [
    '<h1 style="margin:0;font-size:24px;line-height:1.25;overflow-wrap:anywhere">Sign in</h1>',
    markup('input', room, { label: 'Email', type: 'email' }),
    markup('input', room, { label: 'Password', type: 'password' }),
    markup('button', room, { label: 'Sign in' }),
    markup('image', room),
  ].join('\n');
};

/** The page an empty frame starts with. */
export const blankPage = (title: string): string => `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escape(title)}</title>
<style>
* { box-sizing: border-box; }
body { margin: 0; padding: 24px; display: flex; flex-direction: column; gap: 16px; font-family: system-ui, sans-serif; color: #1c2620; background: #fff; }
</style>
</head>
<body>
</body>
</html>
`;

/** Pictures added by hand are kept in this folder of the frame; the same name as in `kb-draw`. */
const ADDED = /added-pictures\/([a-z0-9-]+\.[a-z]+)/g;

/** The names of the added pictures some page texts speak of. */
export function picturesIn(texts: Iterable<string>): string[] {
  const names = new Set<string>();
  for (const t of texts) for (const m of t.matchAll(ADDED)) names.add(m[1]);
  return [...names];
}

export const PICTURE_TYPES = 'image/png,image/jpeg,image/gif,image/webp,image/svg+xml';

/** Whether a file says it is a picture a frame can show. What is in it is read by the server. */
export const isPicture = (f: File) =>
  f.type ? PICTURE_TYPES.split(',').includes(f.type) : /\.(png|jpe?g|gif|webp|svg)$/i.test(f.name);

/** What a picture shows, said with the name of its file. */
export const altOf = (name: string) =>
  name
    .replace(/\.[^.]*$/, '')
    .replace(/[_\s-]+/g, ' ')
    .trim()
    .slice(0, 120);

/** Words as the server writes them in the name of a file. */
export const plainWords = (s: string) =>
  plain(s)
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');

/** What is said when a picture has no room. `room` in bytes. */
export function tooBigWords(room: number): string {
  const [mb, kb] = [Math.floor(room / 1024 / 1024), Math.floor(room / 1024)];
  if (kb < 1) return 'There is no room left in this frame for a picture.';
  return `This picture is too big. Use one under ${mb ? `${mb} MB` : `${kb} KB`}.`;
}

/**
 * The file under a name of plain letters, as far as its own has them: "ảnh chụp.png" is kept as "anh chup.png". The
 * server keeps only such letters in the name of a frame's file, and what is left should still say what it is.
 */
export function plainName(file: File): File {
  const name = file.name.normalize('NFD').replace(/\p{M}/gu, '').replace(/đ/g, 'd').replace(/Đ/g, 'D');
  return name === file.name ? file : new File([file], name, { type: file.type });
}
