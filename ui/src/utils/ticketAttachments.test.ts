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
