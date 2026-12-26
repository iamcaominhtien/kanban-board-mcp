import { describe, expect, it } from 'vitest';
import type { DocsDraft, DocsPage, RichDoc } from '../../types/docs';
import { sectionFix } from './sectionFix';

const ref = (section: string): RichDoc => ({
  type: 'doc',
  content: [{ type: 'paragraph', content: [{ type: 'docRef', attrs: { page: 'API', section } }] }],
});
const from = { title: 'API', anchor: 'Old' };
const page = (over: Partial<DocsPage>) =>
  ({ markdown: '[[API#Old]]', format: 'rich', content: ref('Old'), draft: null, ...over }) as DocsPage;
const draft = (over: Partial<DocsDraft>) =>
  ({ markdown: 'mine [[API#Old|x]]', format: 'rich', content: ref('Old'), ...over }) as DocsDraft;

describe('pointing a reference at another section from the reading view', () => {
  it('writes the published page when there is no draft', () => {
    expect(sectionFix(page({}), from, 'New')).toEqual({ into: 'page', body: { content: ref('New') } });
  });

  it('writes the draft when there is one, from the words of the draft', () => {
    const words: RichDoc = {
      type: 'doc',
      content: [...(ref('Old').content ?? []), { type: 'paragraph', content: [{ type: 'text', text: 'unpublished' }] }],
    };
    const fix = sectionFix(page({ draft: draft({ content: words }) }), from, 'New');
    expect(fix.into).toBe('draft');
    expect(JSON.stringify(fix.body)).toContain('unpublished');
    expect(JSON.stringify(fix.body)).toContain('"section":"New"');
  });

  it('keeps a Markdown draft as Markdown', () => {
    const fix = sectionFix(page({ draft: draft({ format: 'md', content: null }) }), from, 'A$&B');
    expect(fix).toEqual({ into: 'draft', body: { markdown: 'mine [[API#A$&B|x]]' } });
  });

  it('writes nothing to a draft that no longer holds the reference', () => {
    expect(sectionFix(page({ draft: draft({ content: ref('Other') }) }), from, 'New')).toEqual({
      into: 'draft',
      body: null,
    });
  });
});
