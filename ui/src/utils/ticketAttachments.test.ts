// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { textAttachments } from './ticketAttachments';

describe('the attachments of a ticket text', () => {
  it.each(['[flow](diagram:dg_0123abcd)', '![flow](diagram:dg_0123abcd)'])('lists a diagram once: %s', (md) => {
    const [only, ...rest] = textAttachments(md, 'in Description');
    expect(rest).toEqual([]);
    expect(only).toMatchObject({ type: 'image', name: 'flow.svg', origin: 'in Description' });
    expect(only.src).toMatch(/\/diagrams\/dg_0123abcd\/svg$/);
  });

  it('lists uploaded files and pictures', () => {
    expect(textAttachments('![a](/uploads/a.png) [b](/uploads/b.zip)', 'x').map((a) => a.type)).toEqual([
      'image',
      'file',
    ]);
  });
});

describe('links read in one pass', () => {
  const names = (text: string) => textAttachments(text, 'x').map((a) => `${a.type} ${a.name}`);

  it('starts a label at the first "[" that is no picture', () => {
    expect(names('a [b [c](/uploads/1.pdf) ![d [e](diagram:dg_0123abcd)')).toEqual([
      'image d [e.svg',
      'image e.svg',
      'file b [c',
    ]);
    expect(names('[](/x)[a](/uploads/f.pdf) [](diagram:dg_0123abcd)')).toEqual(['image diagram.svg', 'file a']);
    expect(names('[Báo cáo\n中文](/uploads/r.pdf)')).toEqual(['file Báo cáo\n中文']);
  });

  it('does not stall on long runs of brackets', () => {
    const start = performance.now();
    textAttachments('['.repeat(100_000), 'x');
    textAttachments('[a]('.repeat(30_000), 'x');
    expect(performance.now() - start).toBeLessThan(2000);
  });
});
