import { describe, expect, it } from 'vitest';
import { beliefText } from '../components/ideas/evidence';
import { filterSlash } from '../components/docs/editor/slashItems';
import { linkOutsidePictures } from './outsidePictures';

describe('model text that is kept', () => {
  it('turns a picture from another host into a link', () => {
    expect(linkOutsidePictures('![p](http://probe.invalid/p.png)')).toBe('[p](http://probe.invalid/p.png)');
    expect(linkOutsidePictures('![a [b]](//probe.invalid/p.png) ![x][1]')).toBe(
      '[a [b]](//probe.invalid/p.png) [x][1]',
    );
    expect(linkOutsidePictures('<img src="http://probe.invalid/i.png">')).toBe(
      '&lt;img src="http://probe.invalid/i.png">',
    );
  });

  it("leaves the app's own pictures alone", () => {
    const ours = '![a](/uploads/a.png) ![b](sketch:sk1) ![c](diagram:dg1)';
    expect(linkOutsidePictures(ours)).toBe(ours);
  });

  it('is not passed by backticks that make no code, or by brackets inside the words', () => {
    for (const md of ['\\`![x](http://e/a)\\`', 'see ``` ![x](http://e/a)', '![a [b [c]]](http://e/a)'])
      expect(linkOutsidePictures(md)).not.toContain('![');
  });

  it('is not passed by a bracket inside backticks in the words', () => {
    const tick = '\x60';
    for (const md of [
      `![a ${tick}[${tick} b](https://e.invalid/x.png)`,
      `![${tick}[${tick}](https://e.invalid/x.png) ](/uploads/a.png)`,
      '![a]\n\n[a]: https://e.invalid/x.png',
    ])
      expect(linkOutsidePictures(md).startsWith('[')).toBe(true);
  });

  it('leaves code that is plainly no picture as written', () => {
    const code = 'if (![1,2].includes(x)) {} let v = vec![1, 2]; #![allow(x)]';
    expect(linkOutsidePictures(code)).toBe(code);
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
