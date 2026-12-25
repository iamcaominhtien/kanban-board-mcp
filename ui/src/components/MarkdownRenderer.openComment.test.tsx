// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { MarkdownRenderer } from './MarkdownRenderer';
import { ToastProvider } from './Toast';

afterEach(cleanup);

const read = (md: string) =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <ToastProvider>
        <MarkdownRenderer>{md}</MarkdownRenderer>
      </ToastProvider>
    </QueryClientProvider>,
  ).container;

describe('a comment left open in a read view (gh-390, K17)', () => {
  it.each([
    ['<!-- open\n\nAfter words'],
    ['Before\n\n<!-- open\nAfter words'],
    ['- <!-- open\n\n  After words\n- next'],
    ['> <!-- open\n> After words'],
    ['<!-- closed -->\n\n<!-- open\n\nAfter words\n\n<!-- and another\n\nAfter words'],
  ])('shows the words that follow: %j', (md) => {
    const text = read(md).textContent;
    expect(text).toContain('<!--');
    expect(text).toContain('After words');
  });

  it('reads Markdown again after it, keeps closed comments hidden and code as it is', () => {
    const c = read('<!-- open\n\n**bold** ở đây\n\n```\n<!--\n```');
    expect(c.querySelector('strong')?.textContent).toBe('bold');
    expect(c.querySelector('code')?.textContent).toBe('<!--\n');
    expect(read('a <!-- hidden --> b\n\n<!-- hidden too -->').textContent).not.toContain('hidden');
  });

  it.each([['> <!-- open\n\nx\n\n<!-- secret note -->\n\nend'], ['- <!-- open\n\nx\n\n<!-- secret note -->\n\nend']])(
    'keeps a closed comment hidden below one left open in a quote or list: %j',
    (md) => {
      const text = read(md).textContent;
      expect(text).toContain('<!-- open');
      expect(text).toContain('end');
      expect(text).not.toContain('secret');
    },
  );

  it('reads hundreds of them without taking seconds each', () => {
    const before = performance.now();
    const text = read(Array.from({ length: 1000 }, (_, i) => `<!-- a${i}`).join('\n')).textContent!;
    expect(performance.now() - before).toBeLessThan(5000);
    expect(text).toContain('<!-- a999');
    expect(text).not.toContain('\uE000');
  });
});
