// @vitest-environment jsdom
import { expect, test, vi } from 'vitest';
import type { DesignComponent } from '../../../api/canvases';
import { keepMine } from '../props/library';
import { clean } from './clipboard';
import {
  componentFrom,
  stampOf,
  isMadeHere,
  retaken,
  copiesIn,
  copyWritten,
  copyMarkup,
  countIn,
  freed,
  isBehind,
  leftAlone,
  loosened,
  marked,
  reached,
  stateOf,
  tagFor,
  untied,
  updated,
  wordsOf,
} from './components';
import { CanvasHistory, type Library, type LibraryStep } from './history';
import { readPage } from './source';
import { mergeStates, STATES, statesOf } from './states';

const button: DesignComponent = {
  tag: 'ds-button',
  name: 'Button',
  props: [],
  slots: ['t1'],
  html: '<button style="color: var(--color-main); padding: 8px"><slot name="t1">Save</slot></button>',
  css: '/*kb*/:host{display:inline-block}',
};
const page = (body: string) => `<!doctype html><html><body>${body}</body></html>`;
const parse = (html: string) => new DOMParser().parseFromString(html, 'text/html').body.firstElementChild!;

test('a new copy is plain markup that knows its component and keeps the margin of its place', () => {
  const made = parse(copyMarkup(button, '4px 0 0 0'));
  expect(made.tagName).toBe('BUTTON');
  expect(made.textContent).toBe('Save');
  expect(made.getAttribute('data-kb-component')).toBe('ds-button');
  expect(made.getAttribute('style')).toContain('margin: 4px 0px 0px');
  const source = page(made.outerHTML);
  expect(stateOf(source, copiesIn(source, 'ds-button')[0], button)).toBe('same');
});

test('an AI component with its own style rules is used by its tag', () => {
  expect(copyMarkup({ ...button, css: 'button { color: red }' })).toBe('<ds-button></ds-button>');
});

test('updating gives every copy the new look and keeps its words, its place and its name', () => {
  const copy = copyMarkup(button);
  const mine = copy
    .replace('>Save<', '>Đăng nhập<')
    .replace('<button ', '<button data-kb-name="Send" ')
    .replace('style="', 'style="margin-top: 12px; ');
  const source = page(`<div>${copy}</div>${mine}<p>Other</p>`);
  const next: DesignComponent = { ...button, html: button.html.replace('padding: 8px', 'padding: 20px') };
  expect(countIn(source, 'ds-button')).toBe(2);
  expect(copiesIn(source, 'ds-button').map((id) => stateOf(source, id, next))).toEqual(['behind', 'behind']);

  const after = updated(source, next);
  expect(copiesIn(after, 'ds-button').map((id) => stateOf(after, id, next))).toEqual(['same', 'same']);
  const second = readPage(after).elements.filter((e) => e.tagName === 'button')[1];
  const style = second.attrs.find((a) => a.name === 'style')!.value;
  expect(style).toContain('padding: 20px');
  expect(style).toContain('margin-top: 12px');
  expect(after).toContain('Đăng nhập');
  expect(after).toContain('data-kb-name="Send"');
  expect(after).toContain('<p>Other</p>');
});

const card = (inner: string): DesignComponent => ({
  ...button,
  tag: 'ds-card',
  html: `<div>${inner}</div>`,
});
const slot = (n: number, words: string) => `<slot name="t${n}">${words}</slot>`;
const oldCard = card(`<h3>${slot(1, 'Title')}</h3><p>${slot(2, 'Desc')}</p>`);
const written = (title: string, desc: string) =>
  page(copyMarkup(oldCard).replace('>Title<', `>${title}<`).replace('>Desc<', `>${desc}<`));
const shown = (source: string) => wordsOf(new DOMParser().parseFromString(source, 'text/html').body.firstElementChild!);

test('words stay with their own element when the component gains or loses one', () => {
  const mine = written('Pro plan', 'For teams');
  const badge = card(`<span>${slot(1, 'New')}</span><h3>${slot(2, 'Title')}</h3><p>${slot(3, 'Desc')}</p>`);
  expect(shown(updated(mine, badge))).toEqual(['New', 'Pro plan', 'For teams']);
  const noTitle = card(`<p>${slot(1, 'Desc')}</p>`);
  // a title the person never wrote goes with its element
  expect(shown(updated(written('Title', 'For teams'), noTitle))).toEqual(['For teams']);
  expect(leftAlone(written('Title', 'For teams'), noTitle)).toBe(0);
});

test('a copy whose words have no place in the new look is left as it is', () => {
  const mine = written('Pro plan', 'For teams');
  const noTitle = card(`<p>${slot(1, 'Desc')}</p>`);
  expect(leftAlone(mine, noTitle)).toBe(1);
  expect(updated(mine, noTitle)).toBe(mine);
  // one word of the description made bold: the sentence the person wrote cannot be split for them
  const bold = card(`<h3>${slot(1, 'Title')}</h3><p>${slot(2, 'De')}<b>${slot(3, 'sc')}</b></p>`);
  expect(updated(mine, bold)).toBe(mine);
  expect(shown(updated(written('Title', 'Desc'), bold))).toEqual(['Title', 'De', 'sc']);
});

test('a copy named to be skipped stays as it is, and is not counted', () => {
  const mine = written('Pro plan', 'For teams');
  const badge = card(`<span>${slot(1, 'New')}</span><h3>${slot(2, 'Title')}</h3><p>${slot(3, 'Desc')}</p>`);
  const skip = new Set(copiesIn(mine, 'ds-card'));
  expect(updated(mine, badge, 'every', undefined, skip)).toBe(mine);
  expect(reached(mine, badge, 'every', undefined, skip)).toBe(0);
  expect(reached(mine, badge)).toBe(1);
});

test('a copy is found again after something is put before it, and not once it was edited', () => {
  const mine = written('Pro plan', 'For teams');
  const [was] = copiesIn(mine, 'ds-card');
  const markup = mine.slice(mine.indexOf('<div'), mine.lastIndexOf('</div>') + '</div>'.length);
  const moved = mine.replace('<div', '<h1>New heading</h1><div');
  const [now] = copiesIn(moved, 'ds-card');
  expect(now).not.toBe(was);
  expect(copyWritten(mine, 'ds-card', markup, was)).toBe(was);
  expect(copyWritten(moved, 'ds-card', markup, was)).toBe(now);
  expect(copyWritten(moved.replace('For teams', 'For all'), 'ds-card', markup, was)).toBeUndefined();
});

test('a copy keeps its own link and picture, and takes the new look around them', () => {
  const old = card('<a href="/a" style="color: red">Go</a><img src="a.png" alt="A">');
  const mine = page(copyMarkup(old).replace('/a', '/b').replace('a.png', 'b.png').replace('"A"', '"B"'));
  const after = updated(mine, card('<a href="/a" style="color: blue">Go</a><img src="a.png" alt="A">'));
  expect(after).toContain('href="/b"');
  expect(after).toContain('src="b.png"');
  expect(after).toContain('alt="B"');
  expect(after).toContain('color: blue');
});

const part = (id: string, n: number, words: string) => `<p data-kb-part="${id}">${slot(n, words)}</p>`;
const person = card(part('name', 1, 'Name') + part('role', 2, 'Role'));
const lan = (name: string, role: string) =>
  page(copyMarkup(person).replace('>Name<', `>${name}<`).replace('>Role<', `>${role}<`));

test('words stay with their own element among others of the same kind', () => {
  const added = card(part('new', 1, 'New') + part('name', 2, 'Name') + part('role', 3, 'Role'));
  expect(shown(updated(lan('Lan', 'Designer'), added))).toEqual(['New', 'Lan', 'Designer']);
  const moved = card(part('role', 1, 'Role') + part('name', 2, 'Name'));
  expect(shown(updated(lan('Lan', 'Designer'), moved))).toEqual(['Designer', 'Lan']);
  // the name line is taken away: a copy that never wrote one keeps its role where it belongs
  const roleOnly = card(part('role', 1, 'Role'));
  expect(shown(updated(lan('Name', 'Designer'), roleOnly))).toEqual(['Designer']);
  expect(updated(lan('Lan', 'Role'), roleOnly)).toBe(lan('Lan', 'Role'));
});

test('a picture stays with its own element when another of its kind is put before it', () => {
  const photo = '<img data-kb-part="photo" src="photo.png">';
  const mine = page(copyMarkup(card(photo)).replace('photo.png', 'mine.png'));
  const after = updated(mine, card(`<img data-kb-part="icon" src="icon.png">${photo}`));
  const pictures = new DOMParser().parseFromString(after, 'text/html').querySelectorAll('img');
  expect(Array.from(pictures, (i) => i.getAttribute('src'))).toEqual(['icon.png', 'mine.png']);
});

test('a copy that fell behind stays behind with its own link, and loses only words it never wrote', () => {
  const link = (color: string) => card(`<a data-kb-part="a" href="/a" style="color: ${color}">Go</a>`);
  const mine = parse(copyMarkup(link('red')).replace('/a', '/b'));
  expect(isBehind(mine, link('blue'))).toBe(true);
  // the component lost its name line since this copy was made
  const stale = lan('Name', 'Designer');
  const roleOnly = card(part('role', 1, 'Role'));
  expect(leftAlone(stale, roleOnly, 'behind')).toBe(0);
  expect(shown(updated(stale, roleOnly, 'behind'))).toEqual(['Designer']);
});

test('catching up leaves a copy somebody restyled', () => {
  const red = card('<b data-kb-part="b" style="color: red">Go</b>');
  const blue = card('<b data-kb-part="b" style="color: blue">Go</b>');
  const source = page(copyMarkup(red) + copyMarkup(red).replace('color: red', 'color: green'));
  const after = updated(source, blue, 'behind');
  expect(after).toContain('color: blue');
  expect(after).toContain('color: green');
  expect(after).not.toContain('color: red');
});

test('the selection takes the names its component gave its elements, and a deleted component takes them away', async () => {
  const body = '<div><p>Name</p><p>Role</p></div>';
  document.body.innerHTML = body;
  const made = await componentFrom(document.body.firstElementChild!, '', 'ds-person', 'Person');
  if (!('component' in made)) throw new Error(made.problem);
  const source = page(body);
  const id = readPage(source).elements.findIndex((e) => e.tagName === 'div');
  const after = marked(source, id, made.component);
  const names = (markup: string) => markup.match(/data-kb-part="[^"]*"/g) ?? [];
  expect(names(after)).toEqual(names(made.component.html));
  expect(names(after)).toHaveLength(2);
  expect(stateOf(after, id, made.component)).toBe('same');
  expect(loosened(after, made.component)).not.toContain('data-kb-');
});

test('an unchanged copy of a component that moved on is behind, one restyled by hand is not', () => {
  const moved = { ...button, html: button.html.replace('padding: 8px', 'padding: 20px') };
  const copy = copyMarkup(button);
  expect(isBehind(parse(copy), moved)).toBe(true);
  expect(isBehind(parse(copy), button)).toBe(false);
  expect(isBehind(parse(copy.replace('padding: 8px', 'padding: 9px')), moved)).toBe(false);
});

test('a copy restyled by hand reads as changed; new words or a new place do not', () => {
  const copy = copyMarkup(button);
  const state = (markup: string) => {
    const source = page(markup);
    return stateOf(source, copiesIn(source, 'ds-button')[0], button);
  };
  expect(state(copy.replace('padding: 8px', 'padding: 9px'))).toBe('changed');
  expect(state(copy.replace('>Save<', '>Send<').replace('style="', 'style="margin-left: 8px; '))).toBe('same');
});

test('marking the selection makes it the first copy without touching its look', () => {
  const source = page('<button class="a">Save</button>');
  const id = readPage(source).elements.findIndex((e) => e.tagName === 'button');
  const after = marked(source, id, button);
  expect(after).toContain('class="a"');
  expect(copiesIn(after, 'ds-button')).toEqual([id]);
  expect(stateOf(after, id, button)).toBe('same');
});

test('deleting a component leaves its copies and writes out the uses by tag', () => {
  const source = page(`${copyMarkup(button)}<ds-button><span slot="t1">Cancel</span></ds-button>`);
  expect(countIn(source, 'ds-button')).toBe(2);
  const after = loosened(source, button);
  expect(after).not.toContain('data-kb-component');
  expect(after).not.toContain('<ds-button');
  expect(Array.from(new DOMParser().parseFromString(after, 'text/html').querySelectorAll('button'), wordsOf)).toEqual([
    ['Save'],
    ['Cancel'],
  ]);
});

test('a component made from an element has its words as slots and no place of its own', async () => {
  document.body.innerHTML =
    '<button data-kb-id="3" data-kb-name="Go" style="position: absolute; left: 4px; padding: 6px">Go <b>now</b></button>';
  const made = await componentFrom(document.body.firstElementChild!, '', 'ds-go', 'Go');
  if (!('component' in made)) throw new Error(made.problem);
  expect(made.component.slots).toEqual(['t1', 't2']);
  expect(made.component.html).toContain('<slot name="t2">now</slot>');
  // each element is given a name of its own, so that a copy's words stay with it; nothing else of the editor's
  expect(made.component.html.match(/data-kb-[a-z]+/g)).toEqual(['data-kb-part']);
  expect(made.component.html).not.toContain('absolute');
  expect(document.querySelector('iframe')).toBeNull();
});

test('a tag comes from the name and is not one that is taken', () => {
  expect(tagFor('Nút đăng nhập', [])).toBe('ds-nut-dang-nhap');
  expect(tagFor('Button', ['ds-button'])).toBe('ds-button-2');
  expect(tagFor('★', [])).toBe('ds-component');
});

const row: DesignComponent = {
  ...button,
  tag: 'ds-row',
  html: `<div style="padding: 4px"><img data-kb-part="pic" src="data:,d"><p data-kb-part="name">${slot(1, 'Name')}</p></div>`,
};

test('a component made around copies leaves them their own names, words and pictures', async () => {
  const own = copyMarkup(row).replace('>Name<', '>Lan<').replace('data:,d', 'data:,lan');
  document.body.innerHTML = `<section>${copyMarkup(row)}${own}</section>`;
  const made = await componentFrom(document.body.firstElementChild!, '', 'ds-list', 'List');
  if (!('component' in made)) throw new Error(made.problem);
  const list = made.component;
  const source = page(document.body.innerHTML);
  const at = readPage(source).elements.findIndex((e) => e.tagName === 'section');
  const tied = updated(source, list, 'every', at);
  const next = { ...row, html: row.html.replace('padding: 4px', 'padding: 9px') };

  // the selection itself, a new copy of the outer component, and that copy after the outer one changed
  const inserted = page(copyMarkup(list));
  const restyled = updated(inserted, { ...list, html: list.html.replace('<section', '<section title="x"') });
  for (const start of [tied, inserted, restyled]) {
    expect(leftAlone(start, next)).toBe(0);
    const after = updated(start, next);
    expect(after).toContain('padding: 9px');
    expect(after).toContain('>Lan<');
    expect(after).toContain('src="data:,lan"');
    expect(after).toContain('>Name<');
    // and the outer component still knows which element is which
    const again = updated(after, list);
    expect(again).toContain('>Lan<');
    expect(again).toContain('src="data:,lan"');
    expect(countIn(again, 'ds-row')).toBe(2);
  }
  // the outer component goes away: the copies inside still follow theirs
  expect(copiesIn(loosened(tied, list), 'ds-row')).toHaveLength(2);
});

test('the outer component brings an older inner look as behind, and lets go of a deleted one', async () => {
  document.body.innerHTML = `<section>${copyMarkup(row)}</section>`;
  const made = await componentFrom(document.body.firstElementChild!, '', 'ds-list', 'List');
  if (!('component' in made)) throw new Error(made.problem);
  const list = made.component;
  const next = { ...row, html: row.html.replace('padding: 4px', 'padding: 9px') };
  const current = updated(page(copyMarkup(list)), next);
  const back = updated(current, { ...list, html: list.html.replace('<section', '<section title="x"') });
  // not "changed by hand": its own component can bring it up again
  expect(copiesIn(back, 'ds-row').map((id) => stateOf(back, id, next))).toEqual(['behind']);

  const alone = { ...list, html: freed(list.html, 'ds-row') };
  expect(countIn(page(copyMarkup(alone)), 'ds-row')).toBe(0);
  expect(copyMarkup(alone)).toContain('>Name<');
});

test('the selected copy is not counted as left when the component gains a line', async () => {
  document.body.innerHTML = copyMarkup(person);
  document.body.firstElementChild!.insertAdjacentHTML('afterbegin', '<p>Added</p>');
  const made = await componentFrom(document.body.firstElementChild!, '', 'ds-card', 'Card');
  if (!('component' in made)) throw new Error(made.problem);
  const source = page(document.body.innerHTML + copyMarkup(person));
  const [model] = copiesIn(source, 'ds-card');
  expect(leftAlone(source, made.component, 'every', model)).toBe(0);
  expect(reached(source, made.component, 'every', model)).toBe(2);
});

test('a picture the person chose or added is never dropped', () => {
  const words = card('<p data-kb-part="name">Name</p>');
  const added = page(copyMarkup(words).replace('</p>', '</p><img src="data:,mine">'));
  const restyled = card('<p data-kb-part="name" style="color: red">Name</p>');
  expect(leftAlone(added, restyled)).toBe(1);
  expect(updated(added, restyled)).toBe(added);

  const noPicture = { ...row, html: `<div><p data-kb-part="name">${slot(1, 'Name')}</p></div>` };
  const chosen = page(copyMarkup(row).replace('data:,d', 'data:,mine'));
  expect(leftAlone(chosen, noPicture)).toBe(1);
  expect(updated(chosen, noPicture)).toBe(chosen);
  // one the component gave goes with the component's element
  const given = page(copyMarkup(row));
  expect(leftAlone(given, noPicture)).toBe(0);
  expect(updated(given, noPicture)).not.toContain('<img');
});

test('a part taken to another canvas is tied to nothing there', () => {
  expect(untied(copyMarkup(row))).not.toContain('data-kb-');
});

const library = (over: Partial<Library>): Library => ({
  source_canvas_id: null,
  tokens: [],
  shared_css: '',
  components: [],
  ...over,
});
const token = (name: string, value: string) => ({ name, value, group: 'color' });

test('"Keep mine" puts my changes on theirs and keeps what I did not touch', () => {
  const base = library({ tokens: [token('--a', '1'), token('--b', '1'), token('--gone', '1')] });
  const mine = library({ tokens: [token('--a', 'mine'), token('--b', '1'), token('--new', 'mine')] });
  const theirs = library({
    tokens: [token('--a', 'theirs'), token('--b', 'theirs'), token('--gone', '1'), token('--c', 'theirs')],
    shared_css: '.x {}',
  });
  const both = keepMine(base, mine, theirs);
  expect(both.tokens.map((t) => `${t.name}=${t.value}`)).toEqual([
    '--a=mine',
    '--b=theirs',
    '--c=theirs',
    '--new=mine',
  ]);
  expect(both.shared_css).toBe('.x {}');
});

test('quick changes of a shared style are one step; one with frames stands alone', () => {
  const history = new CanvasHistory();
  const step = (a: string, b: string): LibraryStep => ({
    kind: 'library',
    before: library({ shared_css: a }),
    after: library({ shared_css: b }),
    frames: [],
  });
  history.record(step('', 'a'));
  expect(history.joinLibrary(step('a', 'ab'))).toBe(true);
  expect(history.joinLibrary(step('x', 'y'))).toBe(false);
  const made = history.next('undo') as LibraryStep;
  expect([made.before.shared_css, made.after.shared_css]).toEqual(['', 'ab']);
  history.record({
    ...step('ab', 'c'),
    frames: [{ kind: 'frame', boardId: 'b1', path: 'index.html', before: 'old', after: 'new' }],
  });
  expect(history.textsOf('b1')).toEqual(['old', 'new']);
  expect(history.joinLibrary(step('c', 'd'))).toBe(false);
});

test('a part that is copied keeps where it goes', () => {
  const made = parse(clean(parse('<nav data-kb-id="1"><a data-kb-link="b_1" data-kb-id="2">Home</a></nav>')));
  expect(made.querySelector('a')!.getAttribute('data-kb-link')).toBe('b_1');
  expect(made.querySelector('a')!.hasAttribute('data-kb-id')).toBe(false);
});

test('updating or deleting a component leaves where each copy goes', () => {
  const old = card('<button style="color: red">Go</button>');
  const mine = page(
    copyMarkup(old).replace('<div ', '<div data-kb-link="b_1" ').replace('<button ', '<button data-kb-link="b_2" '),
  );
  const next = card('<button style="color: blue">Go</button>');
  const after = updated(mine, next);
  expect(after).toContain('color: blue');
  expect(after).toContain('data-kb-link="b_1"');
  expect(after).toContain('data-kb-link="b_2"');
  expect(stateOf(after, copiesIn(after, 'ds-card')[0], next)).toBe('same');
  expect(loosened(after, next)).toContain('data-kb-link="b_2"');
  // where the linked element has no place in the new look, the copy is left as it is
  expect(updated(mine, card('<p>Go</p>'))).toBe(mine);
  expect(leftAlone(mine, card('<p>Go</p>'))).toBe(1);
});

test('where an element goes is not part of a component made from it', async () => {
  document.body.innerHTML = '<div data-kb-id="3" data-kb-link="b_1"><a data-kb-link="b_2">Go</a></div>';
  const made = await componentFrom(document.body.firstElementChild!, '', 'ds-go', 'Go');
  if (!('component' in made)) throw new Error(made.problem);
  expect(made.component.html).not.toContain('data-kb-link');
});

test('the hover, focus and press rules of the selection go with the component, over the look written on a copy', async () => {
  document.head.innerHTML = `<style>
    .cta { background: green; transition: background 0.2s; }
    .cta:hover { background: #111; color: var(--accent); }
    .card:hover .cta b { text-decoration: underline; }
    .cta:focus-visible { outline: 2px solid red !important; }
    .outside:hover .cta { color: blue; }
    .cta:hover ~ p, .cta:not(:hover) { color: pink; }
    .cta:active { background-image: url(press.png); border-color: var(--mine, black); }
  </style>`;
  document.body.innerHTML =
    '<div class="outside"><div class="card"><button class="cta">Go <b>now</b></button></div></div>';
  const made = await componentFrom(document.querySelector('button')!, '--accent: red;', 'ds-go', 'Go');
  if (!('component' in made)) throw new Error(made.problem);
  const css = statesOf(made.component.css);
  const root = '[data-kb-component="ds-go"]';
  expect(isMadeHere(made.component)).toBe(true);
  // a shared value stays shared: every frame has it
  expect(css).toMatch(/\[data-kb-component="ds-go"\]:hover\{[^}]*color:var\(--accent\)!important/);
  expect(css).toContain(`${root}:focus-visible{`);
  expect(css).toContain(`${root}:active{`);
  // what needs an element outside the selection, a neighbour, or the absence of a state does not go
  expect(css).not.toMatch(/blue|pink|press\.png/);
  // the rule of an outer element is the outer element's to keep
  expect(css).not.toContain('underline');
  // taken anew from a copy whose frame has no rules of its own, the component keeps them
  const bare = { ...made.component, css: made.component.css.slice(0, made.component.css.indexOf('\n')) };
  expect(statesOf(retaken(made.component, bare).css)).toBe(css);
  expect(stampOf(retaken(made.component, bare))).toBe(stampOf(made.component));
  document.head.innerHTML = '';
});

test('a rule of the selection for one of its parts names that part', async () => {
  document.head.innerHTML = '<style>.row:hover .hint { opacity: 1 }</style>';
  document.body.innerHTML = '<div class="row"><span>Name</span><span class="hint">Edit</span></div>';
  const made = await componentFrom(document.querySelector('.row')!, '', 'ds-row', 'Row');
  if (!('component' in made)) throw new Error(made.problem);
  const hint = parse(made.component.html).querySelectorAll('span')[1].getAttribute('data-kb-part');
  expect(statesOf(made.component.css)).toContain(
    `[data-kb-component="ds-row"]:hover [data-kb-part="${hint}"]{opacity:1!important}`,
  );
  document.head.innerHTML = '';
});

test('updating from a copy in a frame with other rules keeps the hover the component had', async () => {
  document.head.innerHTML = '<style>.cta:hover { background: #111 }</style>';
  document.body.innerHTML = '<button class="cta">Go</button>';
  const first = await componentFrom(document.body.firstElementChild!, '', 'ds-go', 'Go');
  if (!('component' in first)) throw new Error(first.problem);
  // another frame: its own rule for every button that has the focus, and one that says something else of hover
  document.head.innerHTML = '<style>:focus-visible { outline: 2px solid blue } button:hover { opacity: 0.9 }</style>';
  document.body.innerHTML = copyMarkup(first.component);
  const second = await componentFrom(document.body.firstElementChild!, '', 'ds-go', 'Go');
  if (!('component' in second)) throw new Error(second.problem);
  const css = retaken(first.component, second.component).css;
  expect(css).toMatch(/:hover\{[^}]*background(-color)?:[^;}]*!important/);
  expect(css).toContain('opacity:0.9!important');
  expect(css).toContain(':focus-visible{');
  expect(css.split(STATES)).toHaveLength(2);
  document.head.innerHTML = '';
});

test('a state rule that never shows on the selection is not carried over, and the heavier one comes last', async () => {
  document.head.innerHTML = `<style>
    .nav .cta.p { background: blue } .cta:hover { background: red; color: white }
    .nav .cta:hover { text-decoration: underline } .cta:hover { text-decoration: overline }
  </style>`;
  document.body.innerHTML = '<div class="nav"><button class="cta p" style="color: black">Go</button></div>';
  const made = await componentFrom(document.querySelector('button')!, '', 'ds-go', 'Go');
  if (!('component' in made)) throw new Error(made.problem);
  const css = statesOf(made.component.css);
  expect(css).not.toContain('red');
  expect(css).not.toContain('white');
  expect(css.indexOf('overline')).toBeLessThan(css.indexOf('underline'));
  document.head.innerHTML = '';
});

test('rules too long for the server are left out whole', () => {
  const block = `/*kb*/\n${STATES}\n[a]:hover{color:red!important}\n[a]:focus{background:url(data:${'x'.repeat(100)})!important}`;
  expect(mergeStates(block, '', 80)).toBe(`\n${STATES}\n[a]:hover{color:red!important}`);
});

/** The state rules a component made from the first element of `body` takes from a frame with these rules. */
async function taken(css: string, body: string, at = 'button') {
  document.head.innerHTML = `<style>${css}</style>`;
  document.body.innerHTML = body;
  const made = await componentFrom(document.querySelector(at)!, '', 'ds-go', 'Go');
  document.head.innerHTML = '';
  if (!('component' in made)) throw new Error(made.problem);
  return statesOf(made.component.css);
}
/** The value a property has last in a block: every line of it has one weight, so the last one wins. */
const last = (css: string, property: string) =>
  [...css.matchAll(new RegExp(`[{;]${property}:([^;}]*?)!important`, 'g'))].pop()?.[1];
const go = '<div class="nav"><button class="cta">Go</button></div>';

test('a forced state rule wins over a heavier one, as it does in the frame', async () => {
  const css = await taken('.cta:hover { color: red !important } .nav .cta:hover { color: blue }', go);
  expect(last(css, 'color')).toBe('red');
});

test('a property that only shares a name does not take a state rule away', async () => {
  const focus = await taken(':focus-visible { outline: 2px solid blue } .cta { outline-offset: 2px }', go);
  expect(focus).toContain(':focus-visible{outline');
  const moved = await taken(
    '.cta:hover { transform: scale(1.1) }',
    '<button class="cta" style="transform-origin: center top">Go</button>',
  );
  expect(moved).toContain('transform:scale(1.1)!important');
});

test('a part of a shorthand that wins in the frame is said again after it', async () => {
  const css = await taken(
    '.cta:hover { padding: 4px } .nav .cta { padding-left: 9px }',
    '<div class="nav"><button class="cta">Go</button></div>',
  );
  expect(last(css, 'padding')).toBe('4px');
  expect(css.indexOf('padding-left:9px')).toBeGreaterThan(css.indexOf('padding:4px'));
});

test('a rule too long for the server does not take the ones after it', () => {
  const long = `[a]:hover{background:url(data:${'x'.repeat(100)})!important}`;
  const block = `/*kb*/\n${STATES}\n${long}\n[a]:focus{color:red!important}`;
  expect(mergeStates(block, '', 80)).toBe(`\n${STATES}\n[a]:focus{color:red!important}`);
});

test('taken anew, the rules stand in the order the frame has them now', () => {
  const block = (...lines: string[]) => `/*kb*/\n${STATES}\n${lines.join('\n')}`;
  const hover = '[a]:hover{color:red!important}';
  const focus = '[a]:focus{color:blue!important}';
  const merged = mergeStates(block(hover, focus, '[a]:active{color:tan!important}'), block(focus, hover));
  expect(merged).toBe(`\n${STATES}\n[a]:active{color:tan!important}\n${focus}\n${hover}`);
});

test('a state rule does not wipe a picture of the frame that the element keeps under it', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => ({ blob: async () => new Blob(['picture'], { type: 'image/png' }) })),
  );
  const css = await taken(
    '.cta:hover { background: #111; color: red }',
    '<button class="cta" style="background-image: url(hero.png)">Go</button>',
  );
  expect(css).not.toContain('background');
  expect(css).toContain('color:red!important');
  vi.unstubAllGlobals();
});
