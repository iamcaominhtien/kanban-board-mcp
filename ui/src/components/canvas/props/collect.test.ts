// @vitest-environment jsdom
import { expect, test } from 'vitest';
import type { DesignToken } from '../../../api/canvases';
import { collectStyles } from './collect';

const page = (html: string) => new DOMParser().parseFromString(html, 'text/html');
const colour = (name: string, value: string): DesignToken => ({ name, value, group: 'color', label: name });
const values = (tokens: DesignToken[]) => tokens.filter((t) => t.group === 'color').map((t) => t.value);

test('a colour the canvas has under another name, written another way, is not collected again', () => {
  const held = [colour('--brand', '#2e6f40')];
  const found = collectStyles([page('<i style="color:#2E6F40"></i><i style="color:#111111"></i>')], held);
  expect(values(found)).toEqual(['#111111']);
});

test('frames that share a colour give it once, and every new colour gets a name of its own', () => {
  const held = [colour('--color-extracted-1', '#000000')];
  const pages = [
    page('<i style="color:#111111"></i>'),
    page('<i style="color:#111111"></i><b style="color:#222222"></b>'),
  ];
  const found = collectStyles(pages, held).filter((t) => t.group === 'color');
  expect(found.map((t) => [t.name, t.value])).toEqual([
    ['--color-extracted-2', '#111111'],
    ['--color-extracted-3', '#222222'],
  ]);
});

test('every variable of the pages is collected, also two of one value and plain numbers', () => {
  const styles = '<style>:root{--text:#111111;--heading:#111111;--weight-medium:500;--z-modal:500}</style>';
  const held = [colour('--a', '#000000'), colour('--a', '#000000')]; // the canvas's own styles can come twice
  document.head.innerHTML = styles; // only a document on screen has its style sheets read
  const found = collectStyles([document], held);
  document.head.innerHTML = '';
  const variables = found.filter((t) => t.group !== 'typography').map((t) => t.name);
  expect(variables).toEqual(['--text', '--heading', '--weight-medium', '--z-modal']);
});

test('collecting twice adds nothing the second time', () => {
  const pages = [page('<i style="color:#111111"></i>')];
  const first = collectStyles(pages, []);
  expect(collectStyles(pages, first)).toEqual([]);
});
