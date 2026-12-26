// @vitest-environment jsdom
// The screen faults closed after Idea Space (gh-390, record on gh-428).
import { cleanup, fireEvent, render, renderHook, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { MarkdownEditor } from './MarkdownEditor';
import { ToastProvider } from './Toast';
import { withoutOwnOrigin } from './docs/editor/blocks/imageUpload';
import {
  ASK_WAIT_MS,
  askDone,
  askSignal,
  forgetAsks,
  hearAnswers,
  keepAsk,
  keepMade,
  keptAsk,
  stopAsk,
  TIMED_OUT,
} from './ideas/askMemory';
import { keepOpenIdea, openIdeaBefore } from './ideas/openIdeaMemory';
import { useIsViewer } from './ideas/ideaRights';
import * as members from '../api/members';

afterEach(() => {
  cleanup();
  forgetAsks();
  sessionStorage.clear();
  vi.useRealTimers();
});

function editor(value: string, tickTasks: boolean) {
  const onChange = vi.fn();
  const onBlur = vi.fn();
  render(
    <QueryClientProvider client={new QueryClient()}>
      <ToastProvider>
        <MarkdownEditor value={value} onChange={onChange} onBlur={onBlur} tickTasks={tickTasks} />
      </ToastProvider>
    </QueryClientProvider>,
  );
  return { onChange, onBlur };
}

describe('task boxes in a description’s read view', () => {
  it('ticks and unticks the box that was clicked, saves it, and leaves the editor shut', () => {
    const { onChange, onBlur } = editor('- [ ] one\n- [x] two\n\n```\n- [ ] code\n```\n\n- [ ] three', true);
    const boxes = screen.getAllByRole('checkbox', { name: 'Task done' });
    expect(boxes).toHaveLength(3);
    fireEvent.click(boxes[2]);
    expect(onChange).toHaveBeenLastCalledWith('- [ ] one\n- [x] two\n\n```\n- [ ] code\n```\n\n- [x] three');
    expect(onBlur).toHaveBeenCalledTimes(1);
    expect(document.querySelector('[contenteditable="true"]')).toBeNull();
  });

  // each line: the text, the box pressed (0 the first), and the words of the one line that must change
  it.each([
    ['a fence inside a fence', '```\n```js\n- [ ] in code\n```\n- [ ] real', 0, 'real'],
    ['a task in a comment and a nested one', '<!--\n- [ ] hidden\n-->\n\n- - [ ] nested', 0, 'nested'],
    ['an empty box line and a task', '- [ ]\n- [ ] real', 0, 'real'],
    ['numbered, quoted and CRLF tasks', '> 1. [ ] quoted\r\n\r\n1) [ ] second', 1, 'second'],
  ])('ticks the pressed line beside %s', (_what, text, box, words) => {
    const { onChange } = editor(text, true);
    fireEvent.click(screen.getAllByRole('checkbox', { name: 'Task done' })[box]);
    expect(onChange).toHaveBeenLastCalledWith(text.replace(`[ ] ${words}`, `[x] ${words}`));
  });

  it('changes nothing when the boxes are drawn out of the order of the text (a footnote)', () => {
    const { onChange } = editor('note[^1]\n\n[^1]: text\n\n    - [ ] foot\n\n- [ ] real', true);
    fireEvent.click(screen.getAllByRole('checkbox', { name: 'Task done' })[0]);
    expect(onChange).not.toHaveBeenCalled();
  });

  it('a field that was being typed in is left when a box is pressed, so that it saves (gh-428)', () => {
    const saved = vi.fn();
    render(<input aria-label="Title" onBlur={saved} />);
    editor('- [ ] one', true);
    screen.getByRole('textbox', { name: 'Title' }).focus();
    const box = screen.getByRole('checkbox', { name: 'Task done' });
    // the press keeps the focus where it is, or the box would be drawn anew before the click
    expect(fireEvent.mouseDown(box)).toBe(false);
    fireEvent.click(box);
    expect(saved).toHaveBeenCalledTimes(1);
  });

  it('a box stays disabled where ticking is not asked for', () => {
    editor('- [ ] one', false);
    expect((document.querySelector('input[type="checkbox"]') as HTMLInputElement).disabled).toBe(true);
  });

  it('an empty quote shows the placeholder, as no description does', () => {
    editor('> ', true);
    expect(screen.getByText('Add a description…')).toBeTruthy();
  });
});

describe('a question to Ask about ideas', () => {
  it('can be given up, and is given up by itself when no answer can come any more', () => {
    vi.useFakeTimers();
    const stopped = askSignal(1);
    stopAsk(1);
    expect(stopped.aborted).toBe(true);
    const late = askSignal(2);
    vi.advanceTimersByTime(ASK_WAIT_MS - 1);
    expect(late.aborted).toBe(false);
    vi.advanceTimersByTime(1);
    expect(late.aborted).toBe(true);
    expect(late.reason).toBe(TIMED_OUT);
    expect(stopped.reason).not.toBe(TIMED_OUT);
    askDone(2);
  });

  it('remembers a test ticket made after the panel was closed, and tells a panel opened since', () => {
    keepAsk('all', [], '', {});
    const made = vi.fn();
    const stop = hearAnswers('all', () => undefined, made);
    keepMade('all', 'a1', 'KAN-7');
    expect(made).toHaveBeenCalledWith('a1', 'KAN-7');
    expect(keptAsk('all').made).toEqual({ a1: 'KAN-7' });
    stop();
  });
});

it('a reload comes back to the open idea of the same project, and not to a closed one', () => {
  keepOpenIdea('IDEA-3', 'p1');
  expect(openIdeaBefore('p1')).toBe('IDEA-3');
  expect(openIdeaBefore('p2')).toBeNull();
  keepOpenIdea(null, 'p1');
  expect(openIdeaBefore('p1')).toBeNull();
});

it('a pasted picture is not stored with this server’s own address', () => {
  const own = window.location.origin;
  expect(withoutOwnOrigin(`<p><img src="${own}/uploads/a.png"></p>`)).toBe('<p><img src="/uploads/a.png"></p>');
  expect(withoutOwnOrigin('<img src="https://elsewhere.example/uploads/a.png">')).toBe(
    '<img src="https://elsewhere.example/uploads/a.png">',
  );
});

it('only someone given the Viewer role is kept from ticking', () => {
  vi.spyOn(members, 'useMembers').mockReturnValue({
    data: [
      { name: 'Vic', role: 'viewer' },
      { name: 'Mo', role: 'member' },
    ],
  } as never);
  const wrapper = ({ children }: { children: ReactNode }) => <>{children}</>;
  for (const [who, viewer] of [
    ['vic', true],
    ['Mo', false],
    ['Not listed', false],
    [null, false],
  ] as const) {
    if (who) localStorage.setItem('kanbanActor', who);
    else localStorage.removeItem('kanbanActor');
    expect(renderHook(() => useIsViewer('p1'), { wrapper }).result.current).toBe(viewer);
  }
});
