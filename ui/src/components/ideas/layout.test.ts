// What only the style sheet and the page shell decide (gh-428): jsdom lays nothing out, so the rule itself is read.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const css = readFileSync('src/components/ideas/ideas.css', 'utf8');
/** The declarations of every rule whose selector is exactly `selector`. */
const rule = (selector: string) => {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return [...css.matchAll(new RegExp(`(?<=^|\\n)${escaped} \\{([^}]*)\\}`, 'g'))].map((m) => m[1]).join('');
};

describe('layout of the Idea Space', () => {
  it('wraps the header of a page whatever the window, the title giving way first (N1, N2)', () => {
    expect(rule('.is-page-head')).toContain('flex-wrap: wrap');
    expect(rule('.is-page-head > .is-page-head-title')).toContain('min-width: 140px');
  });

  it('keeps the list in sight under many undo strips (N44)', () => {
    expect(rule('.is-triage-notes')).toContain('max-height: 26vh');
  });

  it('leaves the Inbox card room beside the digest (N62)', () => {
    expect(rule('.is-triage-digest .is-digest')).toContain('max-height: 34vh');
  });

  it('lets no browser look up the host of a link before it is pressed (S17)', () => {
    expect(readFileSync('index.html', 'utf8')).toMatch(/http-equiv="x-dns-prefetch-control" content="off"/);
  });

  it('writes a ticket named in an AI answer as its key, in the line (gh-408)', () => {
    expect(rule('.is-answer .dk-chip-ticket-title')).toContain('display: none');
  });

  it('keeps the arrival mark of a comment off its author line (N66)', () => {
    const links = readFileSync('src/components/docs/links/links.css', 'utf8');
    expect(links).toMatch(/\[data-idea-source\*='"source":"comment"'\] \.dk-link-arrive \{/);
  });
});

it('gives every font shorthand a family a browser reads: "inherit" inside one drops the whole line', () => {
  expect(css.match(/\bfont:[^;]*\S[ \t]+inherit\b[^;]*;/g)).toBeNull();
});
