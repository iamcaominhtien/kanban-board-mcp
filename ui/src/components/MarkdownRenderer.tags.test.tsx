// @vitest-environment jsdom
/** The formats an idea's page stores as tags and comment lines (richdoc/kept.ts), in a preview or a ticket. */
import { cleanup, render } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, describe, expect, it } from 'vitest';
import { MarkdownRenderer } from './MarkdownRenderer';
import { ToastProvider } from './Toast';

afterEach(cleanup);

const html = (md: string) =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <ToastProvider>
        <MarkdownRenderer>{md}</MarkdownRenderer>
      </ToastProvider>
    </QueryClientProvider>,
  ).container;

describe('MarkdownRenderer: tags in the text', () => {
  it('draws sub, sup and underline, with other formats inside', () => {
    const c = html('H<sub>2</sub>O is <u>very **wet**</u>, x<sup>2</sup> and <span data-color="red">red</span>');
    expect(c.querySelector('sub')?.textContent).toBe('2');
    expect(c.querySelector('sup')?.textContent).toBe('2');
    expect(c.querySelector('u strong')?.textContent).toBe('wet');
    expect(c.textContent?.trim()).toBe('H2O is very wet, x2 and red');
  });

  it('hides the comment lines and keeps all the text', () => {
    const c = html(
      '<!-- align=center -->\nMiddle\n\n<!-- columns -->\n\n<!-- column -->\n\nleft\n\n<!-- block lines=1 hash=1 {"type":"paragraph"} -->\nraw\n<!-- /block -->\n\n<!-- /columns -->',
    );
    expect(c.textContent?.split(/\s+/).filter(Boolean)).toEqual(['Middle', 'left', 'raw']);
  });

  it('leaves unclosed tags and the small print of a report as they were', () => {
    expect(html('a <u>b').querySelector('u')).toBeNull();
    expect(
      html('<sub>Run #3 · 12,300 tokens · sonnet</sub>').querySelector('[data-testid="report-usage"]'),
    ).not.toBeNull();
  });
});
