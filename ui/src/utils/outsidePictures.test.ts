// @vitest-environment jsdom
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { describe, expect, it } from 'vitest';
import { beliefText } from '../components/ideas/evidence';
import { filterSlash } from '../components/docs/editor/slashItems';
import { linkOutsidePictures } from './outsidePictures';

/** The pictures a reader of Markdown would load from anywhere but this app. */
function outside(markdown: string): string[] {
  const props = { remarkPlugins: [remarkGfm], urlTransform: (url: string) => url };
  const box = document.createElement('div');
  box.innerHTML = renderToStaticMarkup(createElement(ReactMarkdown, props, linkOutsidePictures(markdown)));
  return [...box.querySelectorAll('img, image, source, video, iframe')]
    .map((el) => el.getAttribute('src') ?? '')
    .filter((src) => !src.startsWith('/uploads/') && !/^(?:sketch|diagram|canvas):/.test(src));
}

describe('model text that is kept', () => {
  it('turns a picture from another host into a link', () => {
    expect(linkOutsidePictures('![p](http://probe.invalid/p.png)')).toBe('! [p](http://probe.invalid/p.png)');
    expect(linkOutsidePictures('<img src="http://probe.invalid/i.png">')).toBe(
      '&lt;img src="http://probe.invalid/i.png">',
    );
  });

  it("leaves the app's own pictures alone", () => {
    const ours = '![a](/uploads/a.png) ![b|300](sketch:sk1) ![c](diagram:dg1 "Flow") ![d](canvas:cv1)';
    expect(linkOutsidePictures(ours)).toBe(ours);
  });

  const far = 'https://e.invalid/x';
  const def = `\n\n[a]: ${far}`;
  const tick = '\x60';
  it.each([
    `![a](${far})`,
    `!![a](${far})`,
    `![a [b [c]]](${far})`,
    `\\${tick}![x](${far})\\${tick}`,
    `see ${tick}${tick}${tick} ![x](${far})`,
    `![a ${tick}[${tick} b](${far})`,
    `![${tick}[${tick}](${far}) ](/uploads/a.png)`,
    `![a](/uploads/ b c)${def}`,
    `![z]![a]${def}`,
    `![a b]\n\n> [a\n> b]: ${far}`,
    `![a]${def}`,
  ])('draws no outside picture from %j', (md) => expect(outside(md)).toEqual([]));

  it('stays safe when the address is defined in text joined to it later', () => {
    expect(outside(`${linkOutsidePictures('![a]')}${def}`)).toEqual([]);
  });

  it('keeps what code means', () => {
    expect(linkOutsidePictures('if (![1,2].includes(x)) vec![1]')).toBe('if (! [1,2].includes(x)) vec! [1]');
  });
});

describe('the idea page menu', () => {
  it('has no table of contents, whose links would all be broken there', () => {
    expect(filterSlash('table of contents', { rich: false }).map((i) => i.id)).not.toContain('toc');
    expect(filterSlash('table of contents').map((i) => i.id)).toContain('toc');
  });
});

describe('the words after "We believe"', () => {
  it('writes a sentence opener small and keeps a name', () => {
    expect(beliefText('We believe Showing the cost helps')).toBe('showing the cost helps');
    expect(beliefText('We believe Linh will pay')).toBe('Linh will pay');
  });
});
