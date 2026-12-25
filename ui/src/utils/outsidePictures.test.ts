// @vitest-environment jsdom
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { describe, expect, it } from 'vitest';
import { htmlToMarkdown, markdownToHtml } from './markdownWysiwyg';
import { editorSchema } from '../richdoc';
import { docToKept, keptToDoc } from '../richdoc/kept';
import { beliefText } from '../components/ideas/evidence';
import { filterSlash } from '../components/docs/editor/slashItems';
import { linkOutsidePictures } from './outsidePictures';

/** The addresses outside this app that the app's Markdown reader would load for the text. */
function drawn(markdown: string): string[] {
  const props = { remarkPlugins: [remarkGfm], urlTransform: (url: string) => url };
  const box = document.createElement('div');
  box.innerHTML = renderToStaticMarkup(createElement(ReactMarkdown, props, markdown));
  return [...box.querySelectorAll('img, image, source, video, iframe')]
    .map((el) => el.getAttribute('src') ?? '')
    .filter((src) => src && !src.startsWith('/uploads/') && !/^(?:sketch|diagram|canvas):/.test(src));
}

/** What is drawn from model text once it has passed the guard. */
const outside = (markdown: string) => drawn(linkOutsidePictures(markdown));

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

  it('leaves emphasis and comparisons that end in "!" as written', () => {
    const text = '**Warning!** read *Stop!* now, ~~No!~~ and `a !==b`';
    expect(linkOutsidePictures(text)).toBe(text);
  });

  it('keeps what code means', () => {
    expect(linkOutsidePictures('if (![1,2].includes(x)) vec![1]')).toBe('if (! [1,2].includes(x)) vec! [1]');
  });
});

/** Outside addresses drawn after the idea page's editor or the ticket's editor has read the text and saved it. */
function outsideAfterSave(markdown: string): string[] {
  const safe = linkOutsidePictures(markdown);
  const doc = editorSchema().nodeFromJSON(keptToDoc(safe));
  const ticket = markdownToHtml(safe);
  const box = document.createElement('div');
  box.innerHTML = ticket;
  const nodes = JSON.stringify(doc.toJSON()).match(/"src":"[^"]*e\.invalid[^"]*"/g) ?? [];
  const html = ticket.match(/<(?:img|video|source)[^>]*src="[^"]*e\.invalid[^>]*>/g) ?? [];
  return [...nodes, ...html, ...drawn(docToKept(doc)), ...drawn(htmlToMarkdown(box))];
}

describe('model text after a save', () => {
  const link = '[a](https://e.invalid/x.png)';
  const node = '{"type":"image","attrs":{"src":"https://e.invalid/x.png"}}';
  it.each([
    `Hi\n\n<!-- block lines=1 hash=fd0c5087 ${node} -->\nx\n<!-- /block -->`,
    `> <!-- block lines=1 hash=fd0c5087 ${node} -->\n> x\n> <!-- /block -->`,
    `&#33;${link}`,
    `&excl;${link}`,
    `!<!-- -->${link}`,
    `!**${link}**`,
    `!<b>${link}</b>`,
    `!<u></u>${link}`,
    `!==${link}==`,
    `!\u0000${link}`,
    'Look!https://e.invalid/x.png',
    '&#33;https://e.invalid/x.png',
    `Look!\n\n> !<https://e.invalid/x.png>`,
  ])('draws no outside picture from %j', (md) => expect(outsideAfterSave(md)).toEqual([]));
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
