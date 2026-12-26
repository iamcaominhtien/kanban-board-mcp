// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { SimilarItem } from '../../types/idea';

const http = vi.hoisted(() => ({
  get: vi.fn(),
  post: vi.fn(),
  put: vi.fn(),
  patch: vi.fn(),
  delete: vi.fn(),
  similar: [] as unknown[],
}));
vi.mock('../../api/client', async (original) => ({
  ...(await original<typeof import('../../api/client')>()),
  client: http,
}));
const sketch = vi.hoisted(() => ({ onInsert: null as null | ((markdown: string) => void), owner: '' }));
vi.mock('../sketch/useSketchStarter', () => ({
  useSketchStarter: (o: { ownerId: string; onInsert: (markdown: string) => void }) => {
    sketch.onInsert = o.onInsert;
    sketch.owner = o.ownerId;
    return { available: true, start: vi.fn() };
  },
}));

import { ToastProvider } from '../Toast';
import { IdeaCaptureProvider, useIdeaCapture } from './IdeaCapture';
import { ideaPlace } from './ideaSource';
import { MakeIdeaAction } from './MakeIdea';
import { asAddress, linkAddress } from './QuickAdd';

const TEXT = 'Guests cannot see why a board is locked. We tell them nothing.';

function OpenButton() {
  const { open } = useIdeaCapture();
  return <button onClick={() => open()}>New idea</button>;
}

function show(children: ReactNode = null) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const onOpenIdea = vi.fn();
  render(
    <QueryClientProvider client={client}>
      <ToastProvider>
        <IdeaCaptureProvider projectId="p1" onOpenIdea={onOpenIdea}>
          <OpenButton />
          <input aria-label="A field" />
          <p {...ideaPlace({ source: 'ticket', id: 'KAN-1', label: 'KAN-1', projectId: 'p1' })}>{TEXT}</p>
          <p>Text of a place that makes no ideas.</p>
          {children}
        </IdeaCaptureProvider>
      </ToastProvider>
    </QueryClientProvider>,
  );
  return { onOpenIdea };
}

/** Highlights the text of an element, the way a drag does. */
function highlight(el: Element) {
  const range = document.createRange();
  range.selectNodeContents(el);
  const sel = window.getSelection()!;
  sel.removeAllRanges();
  sel.addRange(range);
  fireEvent.mouseUp(el);
}
const altN = (el: Element = document.body) => fireEvent.keyDown(el, { key: 'n', code: 'KeyN', altKey: true });
const dialog = () => screen.getByTestId('quick-add');
const field = () => within(dialog()).getByLabelText('Idea title') as HTMLInputElement;
const button = (name: string | RegExp) => within(dialog()).getByRole('button', { name });
const picture = () => new File(['x'], 'shot.png', { type: 'image/png' });
const paste = (file = picture()) => fireEvent.paste(field(), { clipboardData: { files: [file] } });
const calls = (path: RegExp) => http.post.mock.calls.filter(([url]) => path.test(url as string));
const similarIdea = (over: Partial<SimilarItem> = {}): SimilarItem => ({
  kind: 'idea',
  id: 'IDEA-6',
  title: 'Show cost on every AI run card',
  score: 0.83,
  stage: 'exploring',
  projectId: 'p1',
  votes: 4,
  assumptionsTotal: 4,
  assumptionsTested: 2,
  ...over,
});

beforeEach(() => {
  // jsdom draws nothing: a range has no place on screen
  Range.prototype.getBoundingClientRect = () => new DOMRect(10, 10, 100, 20);
  URL.createObjectURL = vi.fn(() => 'blob:shot');
  URL.revokeObjectURL = vi.fn();
  http.similar = [];
  http.get.mockImplementation(async (url: string, o?: { params?: { kinds?: string[] } }) => ({
    data: url.endsWith('/similar')
      ? (http.similar as SimilarItem[]).filter((s) => o?.params?.kinds?.includes(s.kind))
      : [],
  }));
  http.post.mockImplementation(async (url: string) =>
    url === '/uploads/files' ? { data: { url: '/uploads/a.png' } } : { data: { id: 'IDEA-9' } },
  );
  http.delete.mockResolvedValue({ data: {} });
});
afterEach(() => {
  cleanup();
  window.getSelection()?.removeAllRanges();
  vi.clearAllMocks();
});

describe('Alt+N', () => {
  it('opens Quick add in the project you are in, ready to type', () => {
    show();
    altN();
    expect(document.activeElement).toBe(field());
    expect(within(dialog()).queryByLabelText('Details')).toBeNull();
  });

  it('leaves a text that is being typed alone, and does not empty an open Quick add', () => {
    show();
    screen.getByLabelText('A field').focus();
    altN(screen.getByLabelText('A field'));
    expect(screen.queryByTestId('quick-add')).toBeNull();
    // an editor, with some of its text highlighted
    const editor = screen.getByText(TEXT);
    Object.defineProperty(editor, 'isContentEditable', { value: true });
    highlight(editor);
    altN(editor);
    expect(screen.queryByTestId('quick-add')).toBeNull();
    window.getSelection()!.removeAllRanges();
    altN();
    fireEvent.change(field(), { target: { value: 'Half a thought' } });
    altN(field());
    altN();
    expect(field().value).toBe('Half a thought');
  });

  it('makes an idea of highlighted text', () => {
    show();
    highlight(screen.getByText(TEXT));
    altN();
    expect(field().value).toBe('Guests cannot see why a board is locked');
  });
});

describe('Make idea', () => {
  it('shows on highlighted text of a marked place only', async () => {
    show();
    highlight(screen.getByText('Text of a place that makes no ideas.'));
    await new Promise((r) => setTimeout(r, 5));
    expect(screen.queryByTestId('make-idea')).toBeNull();
    highlight(screen.getByText(TEXT));
    expect(await screen.findByTestId('make-idea')).toBeTruthy();
  });

  it('is offered for one word, and not in a bar when there is no text to take', async () => {
    show(
      <>
        <MakeIdeaAction onDone={vi.fn()} />
        <b {...ideaPlace({ source: 'doc', id: 'd1', label: 'D' })}>費用</b>
      </>,
    );
    expect(screen.queryByTestId('make-idea')).toBeNull();
    highlight(screen.getByText('費用'));
    fireEvent.click(await screen.findByTestId('make-idea'));
    expect(field().value).toBe('費用');
  });

  it('is reached with Tab from the highlighted text, unless the editor used the key', async () => {
    show();
    highlight(screen.getByText(TEXT));
    const make = await screen.findByTestId('make-idea');
    const used = (e: Event) => e.preventDefault();
    document.body.addEventListener('keydown', used, { once: true });
    // jsdom drops the highlight when the focus moves, a browser does not: only count the moves
    const focus = vi.spyOn(make, 'focus').mockImplementation(() => undefined);
    const tab = () => fireEvent.keyDown(document.body, { key: 'Tab' });
    tab();
    expect(focus).not.toHaveBeenCalled();
    expect(tab()).toBe(false);
    expect(focus).toHaveBeenCalledTimes(1);
    // once per highlight: the next Tab goes on through the page
    expect(tab()).toBe(true);
    expect(focus).toHaveBeenCalledTimes(1);
    fireEvent(document, new Event('selectionchange'));
    expect(tab()).toBe(false);
    expect(focus).toHaveBeenCalledTimes(2);
    fireEvent.click(make);
    expect(dialog().textContent).toContain(TEXT);
  });

  it('leaves the keyboard in the text the idea was made from', async () => {
    show();
    highlight(screen.getByText(TEXT));
    fireEvent.click(await screen.findByTestId('make-idea'));
    fireEvent.keyDown(document.activeElement!, { key: 'Escape' });
    await waitFor(() => expect(document.activeElement).toBe(screen.getByText(TEXT)));
  });

  it('keeps the quote and a way back to it', async () => {
    show();
    highlight(screen.getByText(TEXT));
    fireEvent.click(await screen.findByTestId('make-idea'));
    expect(dialog().textContent).toContain(`“${TEXT}”`);
    fireEvent.click(button('Add to Inbox'));
    await waitFor(() => expect(screen.queryByTestId('quick-add')).toBeNull());
    expect(calls(/idea-tickets$/)[0][1]).toMatchObject({
      title: 'Guests cannot see why a board is locked',
      description: `> ${TEXT}`,
      projectId: 'p1',
      source: 'ticket',
      sourceRef: { kind: 'ticket', id: 'KAN-1', url: '/?proj=p1&ticket=KAN-1', quote: TEXT },
    });
  });

  it('shows once when a bar on the text has its own', async () => {
    const done = vi.fn();
    show(<MakeIdeaAction onDone={done} />);
    highlight(screen.getByText(TEXT));
    await new Promise((r) => setTimeout(r, 5));
    expect(screen.getAllByTestId('make-idea')).toHaveLength(1);
    fireEvent.click(screen.getByTestId('make-idea'));
    expect(done).toHaveBeenCalled();
    expect(field().value).toBe('Guests cannot see why a board is locked');
  });
});

describe('Quick add', () => {
  const start = (title = 'Sign in shows 401') => {
    fireEvent.click(screen.getByRole('button', { name: 'New idea' }));
    if (title) fireEvent.change(field(), { target: { value: title } });
  };

  it('stores a pasted picture when the idea is added, and keeps it on the idea', async () => {
    show();
    start();
    paste();
    expect(within(dialog()).getByText('New idea from a picture')).toBeTruthy();
    expect(within(dialog()).getByAltText('shot.png')).toBeTruthy();
    expect(field().value).toBe('Sign in shows 401');
    expect(http.post).not.toHaveBeenCalled();
    fireEvent.keyDown(field(), { key: 'Enter' });
    fireEvent.keyDown(field(), { key: 'Enter' });
    await waitFor(() => expect(screen.queryByTestId('quick-add')).toBeNull());
    expect(calls(/idea-tickets$/)).toHaveLength(1);
    expect(calls(/idea-tickets$/)[0][1]).toMatchObject({
      source: 'picture',
      description: '![shot.png](/uploads/a.png)',
    });
  });

  it('adds nothing when the picture cannot be stored, and nothing is lost', async () => {
    http.post.mockRejectedValueOnce({ response: { status: 500, data: { detail: 'Disk is full.' } } });
    show();
    start();
    paste();
    fireEvent.click(button('Add to Inbox'));
    expect((await within(dialog()).findByRole('alert')).textContent).toContain('nothing was added');
    expect(calls(/idea-tickets$/)).toHaveLength(0);
    expect(field().value).toBe('Sign in shows 401');
    expect(within(dialog()).getByAltText('shot.png')).toBeTruthy();
  });

  it('does not store the picture twice when only the idea failed', async () => {
    show();
    start();
    paste();
    http.post.mockResolvedValueOnce({ data: { url: '/uploads/a.png' } });
    http.post.mockRejectedValueOnce({ response: { status: 500, data: { detail: 'Boom' } } });
    fireEvent.click(button('Add to Inbox'));
    expect((await within(dialog()).findByRole('alert')).textContent).toContain(
      'The idea was not added. Everything is still here: try again.',
    );
    fireEvent.click(button('Add to Inbox'));
    await waitFor(() => expect(screen.queryByTestId('quick-add')).toBeNull());
    expect(calls(/uploads/)).toHaveLength(1);
  });

  it('refuses a file that is no picture', () => {
    show();
    start();
    const file = new File(['x'], 'notes.pdf', { type: 'application/pdf' });
    fireEvent.change(within(dialog()).getByTestId('quick-add-file'), { target: { files: [file] } });
    expect(within(dialog()).getByRole('alert').textContent).toContain('notes.pdf is not a PNG');
    expect(within(dialog()).queryByTestId('quick-add-preview')).toBeNull();
  });

  it('asks before Escape throws an attachment away; Cancel deletes the drawing', async () => {
    show();
    start();
    expect(sketch.owner).toBe('new-idea');
    fireEvent.change(field(), { target: { value: 'With a sketch' } });
    await waitFor(() => sketch.onInsert!('![Login](sketch:sk_0123abcd)'));
    await within(dialog()).findByAltText('Login');
    fireEvent.keyDown(document.activeElement!, { key: 'Escape' });
    fireEvent.click(await within(dialog()).findByRole('button', { name: 'Keep writing' }));
    expect(field().value).toBe('With a sketch');
    fireEvent.click(button('Cancel'));
    expect(http.delete).toHaveBeenCalledWith('/sketches/sk_0123abcd');
    expect(screen.queryByTestId('quick-add')).toBeNull();
    expect(http.post).not.toHaveBeenCalled();
  });

  it('asks before Escape throws a typed title away, and adds one idea for two presses (gh-408)', async () => {
    show();
    start();
    fireEvent.change(field(), { target: { value: 'Half a thought' } });
    fireEvent.keyDown(field(), { key: 'Escape' });
    fireEvent.click(await within(dialog()).findByRole('button', { name: 'Keep writing' }));
    expect(field().value).toBe('Half a thought');
    act(() => {
      button('Add to Inbox').click();
      button('Add to Inbox').click();
    });
    await waitFor(() => expect(screen.queryByTestId('quick-add')).toBeNull());
    expect(http.post.mock.calls.filter((c) => String(c[0]).startsWith('/api/idea-tickets'))).toHaveLength(1);
  });

  it('does not delete a drawing when the server may have saved the idea without an answer', async () => {
    show();
    start('With a sketch');
    await waitFor(() => sketch.onInsert!('![Login](sketch:sk_0123abcd)'));
    await within(dialog()).findByAltText('Login');
    http.post.mockRejectedValueOnce(new Error('Network Error'));
    fireEvent.click(button('Add to Inbox'));
    await within(dialog()).findByRole('alert');
    fireEvent.click(button('Cancel'));
    expect(screen.queryByTestId('quick-add')).toBeNull();
    expect(http.delete).not.toHaveBeenCalled();
  });

  it('says once that a request that timed out may have been done', async () => {
    show();
    start('Slow one');
    http.post.mockRejectedValueOnce(new Error('timeout of 120000ms exceeded'));
    fireEvent.click(await within(dialog()).findByRole('button', { name: 'Add to Inbox' }));
    const said = (await within(dialog()).findByRole('alert')).textContent ?? '';
    expect(said.match(/may or may not/g)).toHaveLength(1);
    expect(said).toContain('Look in the Inbox');
  });

  it.each(['Add to Inbox', 'Add to it instead'])(
    'keeps the drawing on "%s" without an answer, also with ×',
    async (name) => {
      http.similar = [similarIdea()];
      show();
      start('With a sketch');
      await waitFor(() => sketch.onInsert!('![Login](sketch:sk_0123abcd)'));
      await within(dialog()).findByAltText('Login');
      const add = await within(dialog()).findByRole('button', { name });
      http.post.mockRejectedValueOnce(new Error('Network Error'));
      fireEvent.click(add);
      expect((await within(dialog()).findByRole('alert')).textContent).toContain('may or may not');
      fireEvent.click(button(/^Remove/));
      fireEvent.click(button('Cancel'));
      expect(http.delete).not.toHaveBeenCalled();
    },
  );

  it('asks before details are thrown away, and goes on in the title', async () => {
    show();
    start('Title');
    fireEvent.click(button('Paste a picture'));
    fireEvent.click(button('Details'));
    fireEvent.change(within(dialog()).getByLabelText('Details'), { target: { value: 'Long story' } });
    fireEvent.keyDown(document.activeElement!, { key: 'Escape' });
    fireEvent.click(await within(dialog()).findByRole('button', { name: 'Keep writing' }));
    expect(document.activeElement).toBe(field());
    // a paste with nothing focused still lands here, also on a plain http address
    field().blur();
    vi.stubGlobal('crypto', {});
    fireEvent.paste(document.body, { clipboardData: { files: [picture()] } });
    vi.unstubAllGlobals();
    expect(within(dialog()).getByAltText('shot.png')).toBeTruthy();
  });

  it('says so when the idea was restored but the text was not added', async () => {
    http.similar = [similarIdea({ stage: 'archived' })];
    show();
    start('Show cost');
    await within(dialog()).findByTestId('match-archived');
    http.post.mockResolvedValueOnce({ data: { id: 'IDEA-6' } });
    http.post.mockRejectedValueOnce(new Error('Network Error'));
    fireEvent.click(button('Restore it instead'));
    expect((await within(dialog()).findByRole('alert')).textContent).toContain('IDEA-6 is back in Exploring');
  });

  it('keeps a link that was typed but not confirmed', async () => {
    show();
    start();
    fireEvent.click(button('Paste a picture'));
    fireEvent.click(button('Link'));
    fireEvent.change(within(dialog()).getByLabelText('Link address'), { target: { value: 'example.com/a' } });
    fireEvent.click(button('Add to Inbox'));
    await waitFor(() => expect(calls(/idea-tickets$/)).toHaveLength(1));
    expect(calls(/idea-tickets$/)[0][1]).toMatchObject({
      description: '[https://example.com/a](https://example.com/a)',
      source: 'manual',
    });
  });

  it('says how far a similar idea is, and adds the text and its source to it', async () => {
    http.similar = [similarIdea()];
    show();
    highlight(screen.getByText(TEXT));
    fireEvent.click(await screen.findByTestId('make-idea'));
    fireEvent.click(await within(dialog()).findByRole('button', { name: 'Add to it instead' }));
    expect(dialog().textContent).toContain('(83% similar)');
    expect(dialog().textContent).toContain('Exploring · 2 of 4 assumptions tested · 4 people want it');
    await waitFor(() => expect(screen.queryByTestId('quick-add')).toBeNull());
    expect(calls(/idea-tickets$/)).toHaveLength(0);
    expect(calls(/IDEA-6\/comments$/)[0][1]).toEqual({
      body: `Guests cannot see why a board is locked\n\n> ${TEXT}\n\nSource: from [KAN-1](/?proj=p1&ticket=KAN-1)`,
    });
    expect(calls(/IDEA-6\/vote$/)).toHaveLength(1);
  });

  it('offers to restore an archived match and says why it was archived', async () => {
    http.similar = [similarIdea({ stage: 'archived', archiveReason: 'not_now', archiveNote: 'wait for v5' })];
    show();
    start('Show cost');
    expect((await within(dialog()).findByTestId('match-archived')).textContent).toContain(
      'Archived: Not now. “wait for v5”',
    );
    expect(within(dialog()).queryByRole('button', { name: 'Add to it instead' })).toBeNull();
    fireEvent.click(button('Restore it instead'));
    await waitFor(() => expect(calls(/IDEA-6\/comments$/)).toHaveLength(1));
    expect(calls(/IDEA-6\/stage$/)[0][1]).toMatchObject({ to: 'exploring' });
    const order = http.post.mock.calls.map(([url]) => (url as string).split('/').pop());
    expect(order.indexOf('stage')).toBeLessThan(order.indexOf('comments'));
  });

  it('names a Doc that says the same, but not the Doc the text came from', async () => {
    const doc = (id: string, title: string) => ({ kind: 'doc' as const, id, title, score: 0.6, projectId: 'p1' });
    http.similar = [doc('d1', 'AI limits')];
    show();
    start('AI limits');
    const link = await within(dialog()).findByRole('link', { name: 'AI limits' });
    expect(link.getAttribute('href')).toBe('/?proj=p1&docs=d1');
    fireEvent.click(button('Cancel'));
    http.similar = [doc('d2', 'Its own page'), doc('d1', 'AI limits')];
    cleanup();
    show(<p {...ideaPlace({ source: 'doc', id: 'd2', label: 'Its own page' })}>Every run stops at the cap.</p>);
    highlight(screen.getByText('Every run stops at the cap.'));
    altN();
    await within(dialog()).findByRole('link', { name: 'AI limits' });
    expect(within(dialog()).queryByRole('link', { name: 'Its own page' })).toBeNull();
  });
});

describe('asAddress', () => {
  it.each([
    'blob:http://127.0.0.1:8000/0b7c-1f',
    'blob:http://[::1]:8000/0b7c-1f',
    'http://[::1]:8000/sketches/sk_0123abcd/png?v=2',
  ])('leaves the address of a preview as it is: %s', (url) => expect(asAddress(url)).toBe(url));

  it('writes what could end an attribute as codes', () => {
    expect(asAddress('a"<b> c')).toBe('a%22%3Cb%3E%20c');
  });
});

describe('linkAddress', () => {
  it('takes web addresses with or without https, and nothing else', () => {
    expect(linkAddress(' example.com/a(b) ')).toBe('https://example.com/a%28b%29');
    expect(linkAddress('http://example.com')).toBe('http://example.com/');
    for (const bad of ['', 'two words', 'javascript:alert(1)', 'localhost', 'mailto:a@example.com'])
      expect(linkAddress(bad)).toBeNull();
  });
});
