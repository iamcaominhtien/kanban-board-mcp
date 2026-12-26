import { describe, expect, it } from 'vitest';
import type { IdeaEvidence } from '../../types/idea';
import {
  beliefText,
  commentEvidence,
  commentParts,
  dueLabel,
  evidenceSummary,
  evidenceTitle,
  plainWords,
  webAddress,
} from './evidence';
import { asEvidence, evidenceCards, pageEvidence, unusedPageEvidence } from './pageEvidence';

const ev = (kind: IdeaEvidence['kind'], ref: string, title = '') => ({ kind, ref, title }) as IdeaEvidence;

describe('evidenceSummary', () => {
  it('counts a canvas as a canvas, and shows one short note in its own words', () => {
    expect(
      evidenceSummary([ev('diagram', '![A](canvas:cv_0123abcd)'), ev('diagram', '[B](diagram:dg_0123abcd)')]),
    ).toBe('1 diagram, 1 canvas');
    expect(evidenceSummary([ev('note', '2 runs compared')])).toBe('2 runs compared');
    expect(evidenceSummary([ev('note', 'x'.repeat(60))])).toBe('1 note');
    expect(evidenceSummary([ev('note', 'n'), ev('link', 'https://x.test')])).toBe('1 link, 1 note');
    expect(evidenceSummary([ev('note', 'a'), ev('note', 'b')])).toBe('2 notes');
  });
});

describe('beliefText', () => {
  it('leaves out the words the row says itself', () => {
    expect(beliefText('We believe people pay')).toBe('people pay');
    expect(beliefText('we believe, they stay')).toBe('they stay');
  });
  it('writes a sentence opener small and keeps a name', () => {
    expect(beliefText('The price table lasts')).toBe('the price table lasts');
    expect(beliefText('Claude answers in time')).toBe('Claude answers in time');
    expect(beliefText('Showing the price helps')).toBe('showing the price helps');
    expect(beliefText('Beijing users pay')).toBe('Beijing users pay');
    expect(beliefText('Beijing the city will adopt it first')).toBe('Beijing the city will adopt it first');
    expect(beliefText('Sterling Bank will buy')).toBe('Sterling Bank will buy');
    expect(beliefText('Người dùng chọn theo giá')).toBe('Người dùng chọn theo giá');
    expect(beliefText('IT signs it off')).toBe('IT signs it off');
  });
});

describe('a comment as evidence', () => {
  it('quotes it without its Markdown, with who wrote it and where', () => {
    const e = commentEvidence({
      id: 'c1',
      body: '**I always** check\n> the [bill](x) after',
      author: 'Hoa Mai',
      ticketId: 'KAN-198',
    });
    expect(e).toEqual({
      kind: 'comment',
      ref: 'comment:KAN-198:c1',
      title: '“I always check the bill after” · Hoa Mai in KAN-198',
    });
    expect(commentParts(e.title)).toEqual({ quote: '“I always check the bill after”', ticketId: 'KAN-198' });
    expect(commentEvidence({ id: 'c2', body: 'Yes', author: 'An' })).toMatchObject({
      ref: 'comment:c2',
      title: '“Yes” · An',
    });
    expect(commentParts('“Yes” · An')).toEqual({ quote: '“Yes”', ticketId: undefined });
    // others read it too, so "You" is not what is kept
    const mine = commentEvidence({ id: 'c3', body: 'Yes', author: 'You', ticketId: 'KAN-1' });
    expect(mine.title).toBe('“Yes” · user in KAN-1');
    expect(evidenceTitle(mine)).toBe('“Yes” · You in KAN-1');
    expect(commentParts('old title')).toEqual({ quote: 'old title' });
  });
  it('cuts a long one', () => {
    expect(plainWords('word '.repeat(100)).length).toBeLessThanOrEqual(140);
  });
});

describe('dueLabel', () => {
  const now = new Date(2026, 11, 24, 15);
  it('names the day of the coming week, else the date', () => {
    expect(dueLabel('2026-12-24', now)).toBe('due today');
    expect(dueLabel('2026-12-25', now)).toBe('due Friday');
    expect(dueLabel('2026-12-31', now)).toBe('due 31 Dec');
    expect(dueLabel('2027-01-09', now)).toBe('due 9 Jan 2027');
    expect(dueLabel('2026-12-20', now)).toBe('was due 20 Dec');
    expect(dueLabel('nonsense', now)).toBe('');
  });
});

describe('webAddress', () => {
  it('completes an address and refuses what is not one', () => {
    expect(webAddress(' example.com/a ')).toBe('https://example.com/a');
    expect(webAddress('http://localhost:8080/x')).toBe('http://localhost:8080/x');
    expect(webAddress('localhost:8080/x')).toBe('https://localhost:8080/x');
    expect(webAddress('http://wiki/page')).toBe('http://wiki/page');
    expect(webAddress('192.168.0.4/x')).toBe('https://192.168.0.4/x');
    expect(webAddress('v1.2')).toBeNull();
    for (const bad of ['', 'two words', 'word', 'javascript:alert(1)', 'mailto:a@b.co'])
      expect(webAddress(bad)).toBeNull();
  });
});

describe('the page as evidence', () => {
  const body = [
    '![Card](sketch:sk_0123abcd)',
    '[Flow](diagram:dg_0123abcd)',
    '![Board](canvas:cv_0123abcd)',
    '![shot.png](/uploads/a.png)',
  ].join('\n\n');
  it('stops being unused once it is attached, whatever it is', () => {
    const pieces = pageEvidence(body).map((d) => ({ ...asEvidence(d), id: d.ref, createdAt: '' }));
    expect(pieces).toHaveLength(4);
    const idea = { body, assumptions: [{ evidence: pieces }] } as unknown as Parameters<typeof unusedPageEvidence>[0];
    expect(unusedPageEvidence(idea)).toEqual([]);
    expect(pieces.map(evidenceTitle).sort()).toEqual(['Board', 'Card', 'Flow', 'shot.png']);
  });
  it('counts a piece once however many assumptions use it', () => {
    const link = ev('link', 'https://x.test');
    const idea = {
      body,
      assumptions: [
        { evidence: [link, ev('sketch', '![Old](sketch:sk_0123abcd)')] },
        { evidence: [link, ev('sketch', '![New](sketch:sk_0123abcd)')] },
      ],
    };
    expect(evidenceCards(idea as unknown as Parameters<typeof evidenceCards>[0])).toBe(5);
  });
});

describe('the pictures of a page', () => {
  it('reads a picture with words after its address, and none with a broken or a foreign one', () => {
    const body = [
      '![A](/uploads/a.png "a title")',
      '![](https://x.test/b.png)',
      '![C](/uploads/c.png',
      ') ![D](ftp://x.test/d.png) ![E](/uploads/)',
      'see ![F[](http://x.test/f.png) and ![G](/uploads/g.png =200x)',
    ].join('\n');
    expect(pageEvidence(body).map((d) => [d.ref, d.title])).toEqual([
      ['/uploads/a.png', 'A'],
      ['https://x.test/b.png', 'Picture'],
      ['http://x.test/f.png', 'F['],
      ['/uploads/g.png', 'G'],
    ]);
  });
});
