// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Idea } from '../../types/idea';
import { blockWithText, ideaPlace, placeUrl, prefillFrom, revealSource, sourceLinkLabel } from './ideaSource';
import { pageEvidence, unusedPageEvidence } from './pageEvidence';

function page(html: string): HTMLElement {
  const root = document.createElement('div');
  root.innerHTML = html;
  document.body.appendChild(root);
  return root;
}
beforeEach(() => {
  Element.prototype.scrollIntoView = vi.fn();
});
afterEach(() => {
  document.body.innerHTML = '';
});

describe('blockWithText', () => {
  it('finds the paragraph, whatever the spaces, marks and line breaks', () => {
    const root = page('<h2>Title</h2><p>First.</p><ul><li>Every <b>run</b>\n stops</li><li>at the cap</li></ul>');
    expect(blockWithText(root, 'Every run stops\n\nat the cap')?.textContent).toContain('Every run');
    expect(blockWithText(root, 'at the cap')?.textContent).toBe('at the cap');
    expect(blockWithText(root, 'not there')).toBeNull();
  });

  it('does not count what the page draws inside the text, such as a comment number', () => {
    const root = page('<p>It stops at the cap.<button>1</button> People ask why.</p>');
    expect(blockWithText(root, 'stops at the cap. People ask')?.tagName).toBe('P');
  });
});

describe('revealSource', () => {
  const place = ideaPlace({ source: 'ticket', id: 'KAN-1', label: 'KAN-1' })['data-idea-source'];
  const ref = { kind: 'ticket' as const, id: 'KAN-1', quote: 'why a board is locked' };

  it('marks the text, says when only the place is left, and when nothing is', async () => {
    const root = page('<p>See why a board is locked.</p><p>Other</p>');
    root.dataset.ideaSource = place;
    expect(await revealSource(ref, 300)).toBe('text');
    expect(root.querySelector('p')?.classList.contains('dk-link-arrive')).toBe(true);
    expect(await revealSource({ ...ref, quote: 'changed since' }, 300)).toBe('place');
    expect(await revealSource({ ...ref, id: 'KAN-2' }, 300)).toBe('none');
  });
});

describe('sources', () => {
  it('leads back to a Doc, a ticket and both kinds of comment', () => {
    const label = (source: Idea['source'], sourceRef: Idea['sourceRef']) => sourceLinkLabel({ source, sourceRef });
    expect(label('doc', { id: 'd1' })).toBe('Go to the place in the Doc');
    expect(label('ticket', { id: 'KAN-1' })).toBe('Go to the place in KAN-1');
    expect(label('comment', { id: 'KAN-1' })).toBe('Go to the comment');
    expect(label('comment', { id: 'd1', place: 'doc' })).toBe('Go to the comment in the Doc');
    expect(label('manual', {})).toBeNull();
    expect(placeUrl({ source: 'comment', id: 'd1', place: 'doc', projectId: 'p1', anchor: 'comment-7' })).toBe(
      '/?proj=p1&docs=d1#comment-7',
    );
  });

  it('starts an idea with the first sentence and quotes every line', () => {
    const made = prefillFrom({
      text: 'One line. Two\nthree',
      place: { source: 'ticket', id: 'KAN-1', label: 'KAN-1' },
    });
    expect(made.title).toBe('One line');
    expect(made.description).toBe('> One line. Two\n> three');
    const long = prefillFrom({ text: 'estimate '.repeat(20), place: { source: 'doc', id: 'd', label: 'D' } });
    expect(long.title).toBe('estimate '.repeat(10).trim());
  });
});

describe('pageEvidence', () => {
  const body = [
    '![Login](sketch:sk_0123abcd)',
    '![Flow](canvas:cv_0123abcd)',
    '[Parts](diagram:dg_0123abcd)',
    '![shot.png](/uploads/a.png)',
    'See [this](https://example.com/inline) for more.',
    '',
    '[https://example.com/a](https://example.com/a)',
    '![shot.png](/uploads/a.png)',
  ].join('\n');

  it('lists what the page places, each once, and only links alone on their line', () => {
    expect(pageEvidence(body).map((e) => [e.kind, e.ref])).toEqual([
      ['sketch', 'sk_0123abcd'],
      ['canvas', 'cv_0123abcd'],
      ['diagram', 'dg_0123abcd'],
      ['picture', '/uploads/a.png'],
      ['link', 'https://example.com/a'],
    ]);
  });

  it('leaves out what an assumption uses', () => {
    const assumptions = [{ evidence: [{ ref: '/uploads/a.png' }] }] as unknown as Idea['assumptions'];
    expect(unusedPageEvidence({ body, assumptions }).map((e) => e.kind)).not.toContain('picture');
    // an address that only starts like another one is not used
    const other = [{ evidence: [{ ref: 'https://example.com/abc' }] }] as unknown as Idea['assumptions'];
    expect(unusedPageEvidence({ body, assumptions: other }).map((e) => e.kind)).toContain('link');
  });
});
