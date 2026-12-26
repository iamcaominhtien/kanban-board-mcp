import { describe, expect, it } from 'vitest';
import { replaceProse, splitDescription, withNotesOf, withoutCriteria } from './promoteDescription';

const generated = [
  '### Already confirmed\n\n- ✓ It fits',
  '### Attachments from the idea\n\n- ![sheet.png](/uploads/sheet.png)',
  '### Notes and comments from the idea\n\n- 2 runs compared',
  '_From idea `IDEA-1` · 4 people want this_',
].join('\n\n');
const description = `## Problem\n\nHidden cost.\n\n![Card](sketch:sk_1234abcd)\n\n[Flow](diagram:dg_1234abcd)\n\n${generated}`;

describe('splitDescription', () => {
  it('tells the prose from the generated sections and the footer', () => {
    const parts = splitDescription(description);
    expect(parts.prose.startsWith('## Problem')).toBe(true);
    expect(parts.prose).not.toContain('Already confirmed');
    expect(parts.confirmed).toBe('### Already confirmed\n\n- ✓ It fits');
    expect(parts.rest).toContain('### Attachments from the idea');
    expect(parts.rest).toContain('### Notes and comments from the idea');
    expect(parts.rest).not.toContain('From idea');
    expect(parts.from).toBe('From idea IDEA-1 · 4 people want this');
  });

  it('keeps a text without generated sections as prose', () => {
    expect(splitDescription('Just words\n### Acceptance criteria')).toEqual({
      prose: 'Just words\n### Acceptance criteria',
      confirmed: '',
      rest: '',
      from: '',
    });
  });
});

describe('replaceProse', () => {
  it('replaces the prose only, and moves the drawings of the old prose to the attachments', () => {
    const next = replaceProse(description, 'AI words.');
    expect(next.startsWith('AI words.\n\n### Already confirmed')).toBe(true);
    expect(next).not.toContain('Hidden cost');
    for (const kept of [
      '- ✓ It fits',
      '- ![sheet.png](/uploads/sheet.png)',
      '- 2 runs compared',
      '- ![Card](sketch:sk_1234abcd)',
      '- [Flow](diagram:dg_1234abcd)',
      '_From idea `IDEA-1` · 4 people want this_',
    ]) {
      expect(next.split(kept)).toHaveLength(2);
    }
    // a second draft changes the prose and duplicates nothing
    expect(replaceProse(next, 'Other words.')).toBe(next.replace('AI words.', 'Other words.'));
  });

  it('makes the attachments section when there was none, before the notes and the footer', () => {
    const next = replaceProse('![p](/uploads/p.png)\n\n_From idea `IDEA-1`_', 'AI words.');
    expect(next).toBe('AI words.\n\n### Attachments from the idea\n\n- ![p](/uploads/p.png)\n\n_From idea `IDEA-1`_');
    expect(replaceProse('Words [site](https://example.com)', 'AI.')).toBe(
      'AI.\n\n### Attachments from the idea\n\n- [site](https://example.com)',
    );
  });

  it('keeps an address the draft only starts with, one with brackets, a Docs page, a bare address and a ticket', () => {
    const prose = [
      'See [A](https://e.com/a), [W](https://e.com/w_(b)), [[AI limits]], https://e.com/plain. Related: KAN-1, UTF-8.',
    ].join('');
    const next = replaceProse(prose, 'AI [ab](https://e.com/ab), KAN-12.', ['KAN']);
    for (const line of [
      '- [A](https://e.com/a)',
      '- [W](https://e.com/w_(b))',
      '- [[AI limits]]',
      '- https://e.com/plain\n',
      '- KAN-1',
    ]) {
      expect(`${next}\n`).toContain(line);
    }
    expect(next).not.toContain('UTF-8');
  });
});

describe('what follows the project, and what an AI draft replaces', () => {
  const made = (notes: string) => `Words.${notes}\n\n_From idea \`IDEA-1\`_`;

  const notes = (text: string) => `\n\n### Notes and comments from the idea\n\n- ${text}`;
  const swap = (text: string, was: string, now: string, moved = false) =>
    withNotesOf(text, made(was), made(now), moved);

  it('swaps, adds and removes the notes section, keeping what was typed around it', () => {
    const typed = made(`${notes('old')}\n\nMy closing words.\n\n## Plan\n\nSoon.`);
    expect(swap(typed, notes('old'), notes('new')).text).toBe(typed.replace('- old', '- new'));
    expect(swap(typed, notes('old'), '').text).toBe(typed.replace(notes('old'), ''));
    expect(swap(made(''), '', notes('new')).text).toBe(made(notes('new')));
  });

  it('leaves an edited section alone until the project changes, and then says it was rebuilt', () => {
    const edited = made(notes('my version'));
    expect(swap(edited, notes('old'), notes('new'))).toEqual({ text: edited, rebuilt: false });
    expect(swap(edited, notes('old'), notes('new'), true)).toEqual({ text: made(notes('new')), rebuilt: true });
  });

  it('cuts only a trailing list of criteria, not what the page says under that heading', () => {
    expect(withoutCriteria('Words.\n\n### Acceptance criteria\n\n- [ ] One\n- [ ] Two')).toBe('Words.');
    const own = 'Words.\n\n### Acceptance criteria\n\nAgreed with Mai.\n\n## Later\n\nMore.';
    expect(withoutCriteria(own)).toBe(own);
  });
});
