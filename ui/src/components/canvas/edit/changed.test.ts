// @vitest-environment jsdom
/** What an undo changed is found again, so it can be selected: without that the key seems to have done nothing. */
import { describe, expect, it } from 'vitest';
import { changedSince, pictureOf } from './changed';

const page = (body: string) => new DOMParser().parseFromString(`<body>${body}</body>`, 'text/html');
const BODY = '<main><h1 data-kb-id="1">Sign in</h1><p data-kb-id="2">Welcome</p></main>';

describe('changedSince', () => {
  it('finds the part whose size was written back', () => {
    const doc = page(BODY);
    const h1 = doc.querySelector('h1')!;
    h1.setAttribute('style', 'width: 300px');
    const before = pictureOf(doc);
    h1.removeAttribute('style');
    expect(changedSince(before, doc)).toEqual([h1]);
  });

  it('finds the part whose words were written back, and not the numbers the editor gives', () => {
    const doc = page(BODY);
    const before = pictureOf(doc);
    const p = doc.querySelector('p')!;
    p.textContent = 'Hello';
    doc.querySelector('h1')!.setAttribute('data-kb-id', '9');
    expect(changedSince(before, doc)).toEqual([p]);
  });

  it('finds the part that changed places', () => {
    const doc = page(BODY);
    const before = pictureOf(doc);
    const main = doc.querySelector('main')!;
    main.prepend(doc.querySelector('p')!);
    expect(changedSince(before, doc)).toHaveLength(1);
  });

  it('finds a part that came back', () => {
    const doc = page(BODY);
    const p = doc.querySelector('p')!;
    p.remove();
    const before = pictureOf(doc);
    doc.querySelector('main')!.append(p);
    expect(changedSince(before, doc)).toEqual([p]);
  });

  it('has nothing to show when something was only taken out', () => {
    const doc = page(BODY);
    const before = pictureOf(doc);
    doc.querySelector('p')!.remove();
    expect(changedSince(before, doc)).toEqual([]);
  });

  it('matches by place in a copy that was made anew', () => {
    const before = pictureOf(page(BODY));
    const anew = page(BODY.replace('Welcome', 'Hello'));
    expect(changedSince(before, anew)).toEqual([anew.querySelector('p')]);
  });

  it('does not take what only moved up for what changed, in a copy made anew', () => {
    const before = pictureOf(page(BODY));
    const anew = page('<main><p data-kb-id="1">Welcome</p></main>');
    expect(changedSince(before, anew)).toEqual([]);
  });
});
