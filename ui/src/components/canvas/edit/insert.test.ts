// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { landing, placeWords, roomAt } from './landing';
import { ENTRIES, altOf, best, blankPage, find, isPicture, markup, picturesIn, plainName, signIn } from './elements';
import { tooBigWords } from './elements';
import { mustAsk, written } from './rules';
import { annotate, applyEdits, insert, setAttribute, withBody } from './source';

const read = (html: string) => new DOMParser().parseFromString(html, 'text/html');
/** A page in a window, so that it has styles. */
const shown = (body: string) => {
  const frame = document.createElement('iframe');
  document.body.append(frame);
  // jsdom lays nothing out, and a thing without a size counts as not there
  const view = frame.contentWindow as unknown as { Element: typeof Element };
  view.Element.prototype.getBoundingClientRect = () =>
    ({ x: 0, y: 0, left: 0, top: 0, right: 100, bottom: 20, width: 100, height: 20 }) as DOMRect;
  frame.contentDocument!.body.innerHTML = body;
  return frame.contentDocument!;
};

describe('what each thing is written as', () => {
  it.each(ENTRIES.map((e) => e.kind))('%s is one element that reads back as it was written', (kind) => {
    for (const room of [{}, { row: true }, { space: { top: 16, bottom: 16 } }]) {
      const text = markup(kind, room);
      const doc = read(`<!DOCTYPE html><body>${text}</body>`);
      expect(doc.body.children).toHaveLength(1);
      const page = blankPage('Màn "một" & hai');
      const body = Number(/<body data-kb-id="(\d+)"/.exec(annotate(page))![1]);
      const made = applyEdits(page, insert(page, body, 0, `${text}\n`).edits);
      expect(made).toContain(text);
      expect(read(made).title).toBe('Màn "một" & hai');
    }
  });

  it('keeps itself apart only where the page does not, and never says a control twice', () => {
    expect(markup('text')).toContain('margin:0;');
    expect(markup('text', { space: { top: 16, bottom: 16 } })).toContain('margin:16px 0;');
    expect(markup('container')).not.toContain('margin');
    expect(markup('input', { row: true })).toContain('flex:1 1 120px');
    expect(read(markup('input')).querySelector('input')!.value).toBe('');
    expect(markup('image')).not.toContain('src');
  });

  it('starts a sign-in screen with a title, two fields, a button and a picture', () => {
    const doc = read(signIn(true));
    expect(Array.from(doc.body.children).map((e) => e.localName)).toEqual(['h1', 'input', 'input', 'button', 'img']);
    expect(signIn(true)).not.toContain('16px 0 0');
    expect(signIn(false).match(/margin:16px 0 0 0/g)).toHaveLength(4);
  });
});

describe('looking something up', () => {
  it('finds by name first, then by other words, whatever the accents', () => {
    expect(find('in').map((e) => e.name)).toEqual(['Line', 'Link', 'Input']);
    expect(find('text a').map((e) => e.name)).toEqual(['Text area']);
    expect(find('box').map((e) => e.name)).toEqual(['Container', 'Rectangle', 'Checkbox']);
    expect(find('select').map((e) => e.name)).toEqual(['Dropdown']);
    expect(find('photo').map((e) => e.name)).toEqual(['Image']);
    expect(find('chart')).toEqual([]);
    expect(find(' ')).toHaveLength(15);
  });
  it('takes the first whose name starts with the words', () => {
    expect(best(find('in'), 'in')?.name).toBe('Input');
    expect(best(find('t'), 't')?.name).toBe('Text');
    expect(best(find('select'), 'select')?.name).toBe('Dropdown');
    expect(best([], 'x')).toBeUndefined();
  });
});

describe('where a new thing goes', () => {
  const doc = shown(
    `<h1>T</h1><div id="card"><p id="p">Có <span id="w">một từ</span></p></div><button id="b">B</button><ul id="u"><li id="li">1</li></ul><table id="t"><tr><td id="td">a</td></tr></table><label id="lb">Tên <input id="in"></label><div id="row" style="display:flex;column-gap:8px"><div id="a"></div></div>`,
  );
  const words = (q: string | null) => {
    const p = landing(q ? doc.querySelector(q) : null, doc);
    return [placeWords(p), p.parent.id || p.parent.localName, p.before?.id ?? null];
  };
  it('goes to the end of the page when nothing is selected', () => {
    expect(words(null)).toEqual(['Goes into: Whole frame, at the end', 'body', null]);
    expect(words('body')).toEqual(['Goes into: Whole frame, at the end', 'body', null]);
  });
  it('goes inside a box, and after anything else', () => {
    expect(words('#card')).toEqual(['Goes inside: Container, at the end', 'card', null]);
    expect(words('#p')).toEqual(['Goes after: Text', 'card', null]);
    expect(words('#b')).toEqual(['Goes after: Button', 'body', 'u']);
  });
  it.each([
    ['#w', 'card', null],
    ['#li', 'body', 't'],
    ['#td', 'body', 'lb'],
    ['#in', 'body', 'row'],
    ['#lb', 'body', 'row'],
  ])('never goes into a sentence, a list, a table or a label (%s)', (q, parent, before) => {
    expect(words(q).slice(1)).toEqual([parent, before]);
  });
  it('shares a row that keeps its things apart', () => {
    expect(roomAt(landing(doc.querySelector('#row'), doc))).toEqual({ row: true });
  });
});

describe('the page around it', () => {
  it('writes the body tag of a page that has none, and leaves every other page alone', () => {
    const bare = '<!doctype html><title>x</title><h1>A</h1><p>B';
    expect(withBody(bare)).toBe('<!doctype html><title>x</title><body><h1>A</h1><p>B');
    const page = '<!doctype html><html><head></head><body class="x"><p>B</p></body></html>';
    expect(withBody(page)).toBe(page);
  });

  it('sets, changes and takes away one attribute, and touches nothing else', () => {
    const page = '<body>\n<img  alt=a  >\n</body>';
    const id = Number(/<img data-kb-id="(\d+)"/.exec(annotate(page))![1]);
    const set = applyEdits(page, setAttribute(page, id, 'src', 'a/"b"&c.png').edits);
    expect(read(set).querySelector('img')!.getAttribute('src')).toBe('a/"b"&c.png');
    expect(set.startsWith('<body>\n<img') && set.endsWith('>\n</body>')).toBe(true);
    const again = applyEdits(set, setAttribute(set, id, 'src', 'd.png').edits);
    expect(read(again).querySelector('img')!.getAttribute('src')).toBe('d.png');
    expect(read(applyEdits(again, setAttribute(again, id, 'src', null).edits)).querySelector('img[src]')).toBeNull();
  });

  it('does not take a style written another way for one a script made', () => {
    const page = '<body><input style="margin:0;color:#66736b"></body>';
    const running = read(annotate(page));
    const input = running.querySelector('input')!;
    input.setAttribute('style', 'color: rgb(102, 115, 107); margin: 0px;');
    expect(mustAsk(input, written(page))).toBe(false);
    input.setAttribute('style', 'color: rgb(102, 115, 107); margin: 1px;');
    expect(mustAsk(input, written(page))).toBe(true);
  });
});

describe('pictures', () => {
  it('says how big a picture may be', () => {
    expect(tooBigWords(4.9 * 1024 * 1024)).toBe('This picture is too big. Use one under 4 MB.');
    expect(tooBigWords(700 * 1024 + 5)).toBe('This picture is too big. Use one under 700 KB.');
    expect(tooBigWords(100)).toBe('There is no room left in this frame for a picture.');
  });
  it('knows a picture by its type, or by its name when it has none', () => {
    expect(isPicture(new File([], 'a.PNG'))).toBe(true);
    expect(isPicture(new File([], 'a.png', { type: 'text/plain' }))).toBe(false);
    expect(isPicture(new File([], 'a', { type: 'image/webp' }))).toBe(true);
    expect(isPicture(new File([], 'a.pdf'))).toBe(false);
  });
  it('keeps what a name says without its accents, and leaves a plain one as it is', () => {
    const file = new File(['x'], 'Ảnh chụp đẹp 画像.png', { type: 'image/png' });
    expect(plainName(file)).toMatchObject({ name: 'Anh chup dep 画像.png', type: 'image/png', size: 1 });
    const logo = new File([], 'logo.png');
    expect(plainName(logo)).toBe(logo);
    expect(altOf('Ảnh_chụp-đẹp.png')).toBe('Ảnh chụp đẹp');
  });
  it('finds the added pictures the texts speak of, each once', () => {
    const texts = [
      '<img src="added-pictures/a-1.png"><img src="other/b.png">',
      'url(added-pictures/a-1.png) added-pictures/c.svg',
    ];
    expect(picturesIn(texts)).toEqual(['a-1.png', 'c.svg']);
  });
});
