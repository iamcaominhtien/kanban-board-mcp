/** @vitest-environment jsdom */
/** The last small faults of gh-390 (issue #428): task boxes. */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { PICTURE, withEscapesRead } from '../utils/cardWords';
import { firstLines } from './docs/tree/treeParts';
import { untick } from '../utils/taskBoxes';
import { BackOnlineBanner } from './docs/OfflineBanners';
import { authorName, isOwnAuthor } from './docs/docsShared';
import { MarkdownEditor } from './MarkdownEditor';
import { ToastProvider } from './Toast';

afterEach(cleanup);

function editor(value: string) {
  const onChange = vi.fn();
  render(
    <QueryClientProvider client={new QueryClient()}>
      <ToastProvider>
        <MarkdownEditor value={value} onChange={onChange} tickTasks />
      </ToastProvider>
    </QueryClientProvider>,
  );
  return onChange;
}

describe('task boxes of a text with a comment', () => {
  // each line: the text, how many boxes show, the box pressed, and the words of the one line that must change
  it.each([
    ['a task after a comment on its line', '- [ ] a\n\n<!-- c --> - [ ] b', 2, 1, 'b'],
    ['the box before it', '- [ ] a\n\n<!-- c --> - [ ] b', 2, 0, 'a'],
    ['a comment holding a box before it', '<!-- - [ ] no --> - [ ] yes\n\n- [ ] last', 2, 0, 'yes'],
    ['two comments', '<!-- 1 --> <!-- 2 --> - [ ] b\n- [ ] c', 2, 0, 'b'],
    ['a comment of two lines', '<!-- x\n- [ ] no --> - [ ] yes 中文', 1, 0, 'yes'],
    ['in a quote', '> <!-- a\n> b --> - [ ] q\n\n- [ ] r', 2, 0, 'q'],
    ['a comment never closed, after a task', '- [ ] a\n\n<!-- open\n\n- [ ] b', 2, 1, 'b'],
    ['two comments never closed on one line', 'x <!-- y <!-- z\n\n- [ ] a\n- [ ] b', 2, 1, 'b'],
    [
      'comment lines between tasks',
      '- [ ] trước\n<!-- ghi chú - [ ] không -->\n- [ ] sau\n\n<!--\n- [ ] ẩn\n-->\n\n- [ ] cuối',
      3,
      1,
      'sau',
    ],
  ])('ticks the pressed line: %s', (_what, text, drawn, box, words) => {
    const onChange = editor(text);
    const boxes = screen.getAllByRole('checkbox', { name: 'Task done' });
    expect(boxes).toHaveLength(drawn);
    fireEvent.click(boxes[box]);
    expect(onChange).toHaveBeenLastCalledWith(text.replace(`[ ] ${words}`, `[x] ${words}`));
  });
});

describe('a description that holds only an empty quote', () => {
  it.each(['> ', '>', '> \n> \n'])('opens an empty editor, and keeps %j until something is typed', async (value) => {
    const onChange = editor(value);
    fireEvent.click(screen.getByText('Add a description…'));
    const box = document.querySelector<HTMLElement>('[contenteditable="true"]')!;
    expect(box.querySelector('blockquote')).toBeNull();
    fireEvent.blur(box);
    expect(onChange).not.toHaveBeenCalled();
  });

  it('saves typed words as words', () => {
    const onChange = editor('> ');
    fireEvent.click(screen.getByText('Add a description…'));
    const box = document.querySelector<HTMLElement>('[contenteditable="true"]')!;
    box.innerHTML = '<p>Xin chào 中文</p>';
    fireEvent.input(box);
    expect(onChange).toHaveBeenLastCalledWith('Xin chào 中文');
  });

  it('a quote with words stays a quote', () => {
    editor('> có chữ');
    fireEvent.click(screen.getByText('có chữ'));
    expect(document.querySelector('[contenteditable="true"] blockquote')?.textContent).toContain('có chữ');
  });
});

describe('the words of a page card', () => {
  it('reads the stored escapes, and keeps those of code', () => {
    expect(withEscapesRead('a \\=\\= b \\* c `\\d`', (t) => t.replace(/\*/g, ''))).toBe('a == b * c `\\d`');
  });

  it.each(['trước ![ảnh \\[1\\]](/uploads/a.png) sau', 'trước ![ảnh [1]](/uploads/a(2).png) sau'])(
    'takes a picture with a bracketed name out whole: %j',
    (markdown) => {
      expect(markdown.replace(PICTURE, '')).toBe('trước  sau');
      expect(firstLines(markdown)).not.toMatch(/uploads|\]|!/);
    },
  );

  it('leaves a page reference as written, so a table cell keeps its label', () => {
    const cell = '| [[Page\\|nhãn đẹp]] \\= x |';
    expect(withEscapesRead(cell, (t) => t)).toBe('| [[Page\\|nhãn đẹp]] = x |');
    // an escaped backslash before a reference leaves it a reference
    expect(withEscapesRead('\\\\[[P\\|l]]', (t) => t)).toBe('\\[[P\\|l]]');
    // this card shows the alias, as the reading view does, without the cell's backslash
    expect(firstLines(cell)).toBe('nhãn đẹp = x');
    // any other backslash in a page's name is part of the name
    expect(firstLines('[[C:\\temp]] x')).toBe('C:\\temp x');
  });

  it('shows no backslash of a stored highlight', () => {
    expect(firstLines('độ \\=\\=cao\\=\\= nhé')).toBe('độ ==cao== nhé');
  });
});

describe('a box whose tick was not saved', () => {
  it.each([
    ['the box alone', '- [x] a\n- [ ] b', '- [ ] a\n- [ ] b', '- [ ] a\n- [ ] b', 0, '- [ ] a\n- [ ] b'],
    ['beside words typed since', '- [x] a\n\nmore', '- [ ] a', '- [ ] a', 0, '- [ ] a\n\nmore'],
  ])('is unticked: %s', (_what, shown, saved, before, box, out) => {
    expect(untick(shown, saved, before, box)).toBe(out);
  });
});

describe('the bar after joining another window', () => {
  it('does not count zero blocks', () => {
    cleanup();
    render(<BackOnlineBanner state="joined" count={0} publish onDismiss={() => {}} />);
    expect(document.body.textContent).toContain('No block of the page text needed joining');
    expect(document.body.textContent).not.toContain('0 blocks');
    expect(screen.queryByRole('button', { name: /Review/ })).toBeNull();
  });

  it('still says who published when no block of theirs changed', () => {
    cleanup();
    render(<BackOnlineBanner state="joined" who="the board owner" version={3} onDismiss={() => {}} />);
    expect(document.body.textContent).toContain('The board owner published v3 while you were away.');
    cleanup();
    render(<BackOnlineBanner state="joined" who="You" version={3} onDismiss={() => {}} />);
    expect(document.body.textContent).toContain('v3 was published in another window while you were away.');
    expect(document.body.textContent).not.toContain('0 blocks');
  });

  it('names the board owner to a member, and you to the owner', () => {
    localStorage.setItem('kanbanActor', 'Lan');
    expect(authorName('user')).toBe('the board owner');
    expect(isOwnAuthor('user')).toBe(false);
    expect(isOwnAuthor('Lan')).toBe(true);
    localStorage.removeItem('kanbanActor');
    expect(isOwnAuthor('user')).toBe(true);
  });
});

describe('a long run of open brackets in stored words', () => {
  it('is read at once, a real reference still held whole', () => {
    const md = `[[Page\\|label]] \\* ${'['.repeat(80_000)} end`;
    const at = performance.now();
    const out = withEscapesRead(md, (held) => held);
    expect(performance.now() - at).toBeLessThan(2000);
    expect(out.startsWith('[[Page\\|label]] * [[[')).toBe(true);
  });
});

describe('a private use character typed before a backslash escape', () => {
  it('stays as typed', () => {
    expect(withEscapesRead('kept \ue02a and \\* here', (held) => held)).toBe('kept \ue02a and * here');
  });
});

describe('a typed entity in stored words', () => {
  it('is shown as typed, and any other ampersand as stored', () => {
    const shown = withEscapesRead('a &amp;lt; b AT&amp;T `&amp;lt;`', (held) => held);
    expect(shown).toBe('a &lt; b AT&amp;T `&amp;lt;`');
    expect(firstLines('typed &amp;#65; and &amp;lt;')).toBe('typed &#65; and &lt;');
  });
});

describe('the first lines on a tree hover card', () => {
  it.each([
    ['see [[Release notes|the notes]] now', 'see the notes now'],
    ['see [[Release notes#Fixed|the fixes]]', 'see the fixes'],
    ['| [[Page\\|label]] |', 'label'],
    ['see [[Release notes]] and [text](/a)', 'see Release notes and text'],
  ])('shows a link by its alias: %j', (md, words) => {
    expect(firstLines(md)).toBe(words);
  });

  it('reads a long run of open brackets at once', () => {
    const at = performance.now();
    firstLines('['.repeat(80_000));
    expect(performance.now() - at).toBeLessThan(2000);
  });
});
