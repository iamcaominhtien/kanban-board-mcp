import remarkParse from 'remark-parse';
import { unified } from 'unified';
import { remarkDocs, remarkOpenCommentStaysWords } from './docsMarkdown';
import { describe, expect, it } from 'vitest';
import { internalPageLink, isDetectedTicket, linkifyDocs, pageRefKey, parseDocRef, REF_SCHEME } from './docsMarkdown';

describe('internalPageLink', () => {
  it('reads the page and section of a link that stays inside the space', () => {
    expect(internalPageLink('tổng-quan')).toEqual({ title: 'tổng-quan', anchor: null });
    expect(internalPageLink('/docs/spec#fields')).toEqual({ title: 'spec', anchor: 'fields' });
    expect(internalPageLink('./api.md')).toEqual({ title: 'api', anchor: null });
    expect(internalPageLink('../T%E1%BB%95ng%20quan.md#M%E1%BB%A5c')).toEqual({ title: 'Tổng quan', anchor: 'Mục' });
  });

  it('leaves web links, other schemes, sections and uploads alone', () => {
    for (const href of [
      'https://example.com/a',
      'mailto:a@b.c',
      'docref:API%23',
      'diagram:dg_1',
      '#fields',
      '//cdn.example.com/x',
      '/uploads/a.xlsx',
      '',
    ]) {
      expect(internalPageLink(href), href).toBeNull();
    }
  });
});

describe('linkifyDocs with page links', () => {
  it('turns a Markdown link to a page into a page reference resolved by slug', () => {
    const { markdown, refs } = linkifyDocs('See [Overview](tong-quan) and [[API]].', { pageLinks: true });
    expect(refs).toEqual([
      { kind: 'page', title: 'tong-quan', anchor: null, bySlug: true },
      { kind: 'page', title: 'API', anchor: null },
    ]);
    const href = markdown.match(/\[Overview\]\(([^)]+)\)/)?.[1] ?? '';
    expect(href.startsWith(REF_SCHEME)).toBe(true);
    const ref = parseDocRef(href);
    expect(ref).toEqual({ title: 'tong-quan', anchor: null, bySlug: true });
    expect(pageRefKey(ref!)).toBe(pageRefKey(refs[0] as { title: string; bySlug: boolean }));
  });

  it('keeps web links, images and code as written', () => {
    const md = 'A [site](https://x.dev), ![shot](shot.png) and `[x](y)`.';
    expect(linkifyDocs(md, { pageLinks: true })).toEqual({ markdown: md, refs: [] });
  });

  it('leaves Markdown links alone without the option (tickets, comments)', () => {
    const md = 'See [Overview](tong-quan).';
    expect(linkifyDocs(md).markdown).toBe(md);
  });

  it('a [[Title]] reference parses as before', () => {
    const { markdown } = linkifyDocs('[[Data model#Fields]]');
    const href = markdown.match(/\]\(([^)]+)\)/)?.[1] ?? '';
    expect(parseDocRef(href)).toEqual({ title: 'Data model', anchor: 'Fields', bySlug: false });
  });
});

describe('isDetectedTicket', () => {
  const prefixes = new Set(['KAN', 'DOC']);
  it('is a chip for a ticket that exists', () => {
    expect(isDetectedTicket('KAN-7', 'ok', prefixes)).toBe(true);
    expect(isDetectedTicket('KAN-7', 'ok', undefined)).toBe(true);
  });
  it('is a chip, shown as not found, for a missing ticket with a project prefix', () => {
    expect(isDetectedTicket('KAN-999', 'missing', prefixes)).toBe(true);
    expect(isDetectedTicket('DOC-1', 'missing', prefixes)).toBe(true);
  });
  it('is text for a key whose prefix belongs to no project, such as a screen id', () => {
    expect(isDetectedTicket('MH-005', 'missing', prefixes)).toBe(false);
  });
  it('is text until the server and the projects have answered', () => {
    expect(isDetectedTicket('KAN-999', undefined, prefixes)).toBe(false);
    expect(isDetectedTicket('KAN-999', 'missing', undefined)).toBe(false);
  });
});

describe('a callout title when it is read (gh-428)', () => {
  const text = (v: string) => ({ type: 'text', value: v });
  const quote = (v: string) => ({ type: 'blockquote', children: [{ type: 'paragraph', children: [text(v)] }] });
  const lines = (v: string) => {
    const tree = { type: 'root', children: [quote(v)] };
    remarkDocs()(tree);
    return tree.children[0].children.map((p) => p.children.map((c) => c.value).join(''));
  };
  it('stands apart from the text under it', () => {
    expect(lines('[!NOTE] Title\nbody')).toEqual(['Title', 'body']);
    expect(lines('[!NOTE]\none\ntwo')).toEqual(['one\ntwo']);
  });
});

describe('internalPageLink: files of the board (gh-428)', () => {
  it('does not take a workspace file for a page', () => {
    expect(internalPageLink('/tickets/KAN-1/workspace/file?path=a.md')).toBeNull();
  });
});

describe('words on the line of a comment', () => {
  it('keep their own line of the page', () => {
    const run = unified().use(remarkParse).use(remarkOpenCommentStaysWords);
    const source = 'one\n\n<!-- c --> two';
    const tree = run.runSync(run.parse(source), source) as unknown as {
      children: { position?: { start: { line: number } } }[];
    };
    expect(tree.children.map((node) => node.position?.start.line)).toEqual([1, 3]);
  });
});
