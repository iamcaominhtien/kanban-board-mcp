// @vitest-environment jsdom
import { expect, test } from 'vitest';
import type { DesignComponent } from '../../../api/canvases';
import { keepMine } from '../props/library';
import {
  componentFrom,
  copiesIn,
  copyMarkup,
  countIn,
  loosened,
  marked,
  stateOf,
  tagFor,
  updated,
  wordsOf,
} from './components';
import { CanvasHistory, type Library, type LibraryStep } from './history';
import { readPage } from './source';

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
  expect(made.component.html).not.toContain('data-kb-');
  expect(made.component.html).not.toContain('absolute');
  expect(document.querySelector('iframe')).toBeNull();
});

test('a tag comes from the name and is not one that is taken', () => {
  expect(tagFor('Nút đăng nhập', [])).toBe('ds-nut-dang-nhap');
  expect(tagFor('Button', ['ds-button'])).toBe('ds-button-2');
  expect(tagFor('★', [])).toBe('ds-component');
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
