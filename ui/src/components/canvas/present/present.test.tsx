// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import type { Canvas, CanvasBoard, CanvasDoc, CanvasThread } from '../../../api/canvases';
import { ToastProvider } from '../../Toast';
import { useCanvas } from '../CanvasContext';
import { CanvasProvider } from '../CanvasProvider';
import { wireFrame, swipeOf, type FrameHooks } from './frameWiring';
import { neighbour } from './PresentSide';
import { drawnSize, scaleFor, presetSize, FRAME_SIZE } from './size';

const board = (id: string, page: string, name: string, order: number): CanvasBoard => ({
  id,
  page,
  name,
  kind: 'html',
  x: order * 1400,
  y: 0,
  w: 1280,
  h: 800,
  order,
  ref: null,
  rev: 2,
  content: { rev: 2, entry: 'index.html', files: [], bytes: 90, skipped: [], title: name },
});
const DOC: CanvasDoc = {
  format: 'kanban-canvas',
  version: 1,
  pages: [
    { id: 'p_1', name: 'Sign in', rev: 1, order: 0 },
    { id: 'p_2', name: 'Board', rev: 1, order: 1 },
    { id: 'p_3', name: 'Later', rev: 1, order: 2 },
  ],
  boards: [
    board('b_aaaaaaaa', 'p_1', 'Welcome', 0),
    board('b_bbbbbbbb', 'p_1', 'Password', 1),
    board('b_cccccccc', 'p_2', 'Dashboard', 0),
  ],
  notes: [],
  arrows: [],
  labels: [],
};
const CANVAS: Canvas = {
  id: 'cv_12345678',
  projectId: 'proj',
  ownerKind: 'ticket',
  ownerId: 'KAN-1',
  pageId: null,
  title: 'Login redesign',
  rev: 5,
  version: 3,
  boardCount: 3,
  totalBytes: 180,
  createdBy: 'user',
  createdAt: '2026-10-31T10:00:00+00:00',
  updatedBy: 'Hoa Mai',
  updatedAt: '2026-10-31T11:00:00+00:00',
  deletedAt: null,
  role: 'member',
  canEdit: true,
  markdown: '![Login redesign](canvas:cv_12345678)',
  limits: {
    boards: 60,
    boardBytes: 5242880,
    canvasBytes: 52428800,
    pages: 10,
    lockIdleSeconds: 600,
    minWidth: 320,
    maxWidth: 1920,
  },
  doc: DOC,
  locks: [],
  openComments: 0,
};

const thread = (id: string, number: number, boardId: string, words: string): CanvasThread =>
  ({
    id,
    number,
    boardId,
    x: 0.5,
    y: 0.5,
    status: 'open',
    anchor: null,
    createdBy: 'Hoa Mai',
    createdAt: '2026-11-01T10:00:00+00:00',
    byAi: false,
    comments: [{ id: `${id}-1`, author: 'Hoa Mai', body: words, isAi: false, createdAt: '2026-11-01T10:00:00+00:00' }],
  }) as unknown as CanvasThread;

const reply = (data: unknown) => Promise.resolve({ data, status: 200 });
let canvas: Canvas = CANVAS;
let threads: CanvasThread[] = [];
let deleted: unknown[] = [];
const posted: { url: string; body: unknown }[] = [];
vi.mock('../../../api/client', () => ({
  client: {
    get: (url: string) => {
      if (url === '/canvases/cv_12345678') return reply(canvas);
      if (url.endsWith('/threads')) return reply(threads);
      if (url.endsWith('/deleted')) return reply(deleted);
      return reply([]);
    },
    post: (url: string, body: unknown) => {
      posted.push({ url, body });
      return reply(thread('t9', 9, 'b_aaaaaaaa', 'new'));
    },
    patch: () => reply({}),
    put: () => reply({}),
    delete: () => reply({}),
  },
}));

function Opener({ threadId, pageId }: { threadId?: string; pageId?: string }) {
  const api = useCanvas();
  return (
    <button type="button" onClick={() => api.present({ id: 'cv_12345678', threadId, pageId })}>
      view
    </button>
  );
}

async function open(threadId?: string, pageId?: string) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={qc}>
      <ToastProvider>
        <CanvasProvider>
          <Opener threadId={threadId} pageId={pageId} />
        </CanvasProvider>
      </ToastProvider>
    </QueryClientProvider>,
  );
  fireEvent.click(screen.getByText('view'));
  if (pageId) await screen.findByTestId('canvas-present');
  else await waitFor(() => expect(screen.getByTestId('present-board').querySelector('iframe')).toBeTruthy());
}

const at = () => screen.getByTestId('present-position').textContent;
const press = (key: string, target: Element = document.body) => fireEvent.keyDown(target, { key });
const here = () => screen.getByTestId('present-board').dataset.board;

/** Puts a page in the frame that is shown, as the server would, and lets Present wire it. */
/** The page inside the frame shown; jsdom loads nothing, so it starts empty. */
function page(): Document {
  const doc = screen.getByTestId('present-board').querySelector('iframe')!.contentDocument!;
  if (!doc.documentElement) doc.append(doc.createElement('html'));
  if (!doc.body) doc.documentElement.append(doc.createElement('head'), doc.createElement('body'));
  return doc;
}
function load(html: string): Document {
  const iframe = screen.getByTestId('present-board').querySelector('iframe')!;
  const doc = page();
  doc.body.innerHTML = html;
  fireEvent.load(iframe);
  return doc;
}
const click = (doc: Document, selector: string) =>
  act(async () => {
    doc.querySelector(selector)!.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
  });

beforeEach(() => {
  canvas = CANVAS;
  threads = [];
  deleted = [];
  posted.length = 0;
  localStorage.clear();
  // the frame asks for its page before it shows it
  vi.stubGlobal('fetch', () => Promise.resolve({ ok: true, text: () => Promise.resolve('') }));
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue({
    x: 0,
    y: 0,
    left: 0,
    top: 0,
    right: 1000,
    bottom: 700,
    width: 1000,
    height: 700,
    toJSON: () => ({}),
  });
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('moving through the frames', () => {
  test('counts every frame of every page, and stops at both ends', async () => {
    await open();
    expect(at()).toBe('1 of 3');
    expect((screen.getByLabelText('Previous frame') as HTMLButtonElement).disabled).toBe(true);
    press('ArrowRight');
    expect(here()).toBe('b_bbbbbbbb');
    press(' ');
    expect(here()).toBe('b_cccccccc');
    expect(screen.getByTestId('present-page').textContent).toContain('Board');
    expect((screen.getByLabelText('Next frame') as HTMLButtonElement).disabled).toBe(true);
    press('PageUp');
    expect(at()).toBe('2 of 3');
    press('Escape');
    expect(screen.queryByTestId('canvas-present')).toBeNull();
  });

  test('Space goes on after a button was clicked, and presses a button reached with Tab', async () => {
    await open();
    const next = screen.getByRole('button', { name: 'Next frame' });
    fireEvent.click(next);
    expect(at()).toBe('2 of 3');
    press(' ', screen.getByRole('button', { name: 'Previous frame' }));
    expect(at()).toBe('3 of 3');
    press('Tab');
    press(' ', screen.getByRole('button', { name: 'Previous frame' }));
    // the key is left to the button (jsdom does not click on its own)
    expect(at()).toBe('3 of 3');
    fireEvent.pointerDown(window);
    press('ArrowLeft');
    press(' ', screen.getByRole('button', { name: 'Previous frame' }));
    expect(at()).toBe('3 of 3');
  });

  test('the page menu goes to a page, and says when it has no frames', async () => {
    await open();
    fireEvent.click(screen.getByTestId('present-page'));
    fireEvent.click(screen.getByRole('menuitemcheckbox', { name: 'Sign in' }));
    fireEvent.click(screen.getByTestId('present-page'));
    fireEvent.click(screen.getByRole('menuitemcheckbox', { name: 'Later' }));
    expect(screen.getByText('This page has no frames yet.')).toBeTruthy();
  });

  test('Escape closes one thing at a time: All frames, Focus, then Present', async () => {
    await open();
    press('f');
    expect(screen.queryByTestId('present-bar')).toBeNull();
    press('g');
    expect(screen.getByTestId('present-grid').querySelectorAll('[data-frame]')).toHaveLength(3);
    press('Escape');
    expect(screen.queryByTestId('present-grid')).toBeNull();
    expect(screen.queryByTestId('present-bar')).toBeNull();
    press('Escape');
    expect(screen.getByTestId('present-bar')).toBeTruthy();
    press('Escape');
    expect(screen.queryByTestId('canvas-present')).toBeNull();
  });

  test('a frame of one width says so in place of the device buttons; one that adapts has them', async () => {
    await open();
    load('<div style="width:1280px">fixed</div>');
    expect(screen.getByTestId('present-fixed').textContent).toBe('Fixed width · 1280 × 800');
    expect(screen.queryByTestId('present-phone')).toBeNull();
    press('ArrowRight');
    const doc = page();
    doc.head.innerHTML = '<meta name="viewport" content="width=device-width">';
    load('<main>fluid</main>');
    fireEvent.click(screen.getByTestId('present-phone'));
    expect(screen.getByTestId('present-size').textContent).toContain('390 × 844');
    expect(screen.getByRole('button', { name: 'Rotate' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Device outline' }));
    expect(screen.getByTestId('present-device-phone')).toBeTruthy();
    fireEvent.click(screen.getByTestId('present-size'));
    fireEvent.click(screen.getByTestId('present-size-custom'));
    fireEvent.change(screen.getByTestId('present-custom-w'), { target: { value: '100' } });
    expect(screen.getByText('Use a width and height between 200 and 3840.')).toBeTruthy();
    expect((screen.getByRole('button', { name: 'Apply' }) as HTMLButtonElement).disabled).toBe(true);
  });
});

describe('links', () => {
  test('moving on by hand forgets the way back', async () => {
    await open();
    await click(load('<b data-kb-link="b_cccccccc">Go</b>'), 'b');
    press('ArrowLeft');
    expect(here()).toBe('b_bbbbbbbb');
    expect(screen.queryByTestId('present-message')).toBeNull();
    press('Backspace');
    expect(here()).toBe('b_bbbbbbbb');
  });

  test('picking the frame already shown keeps the way back', async () => {
    await open();
    await click(load('<b data-kb-link="b_cccccccc">Go</b>'), 'b');
    press('g');
    fireEvent.click(screen.getByTestId('present-grid').querySelector('[data-frame="b_cccccccc"]')!);
    expect(screen.getByTestId('present-message')).toBeTruthy();
    press('Backspace');
    expect(here()).toBe('b_aaaaaaaa');
  });

  test('a linked element goes to its frame, and Backspace comes back', async () => {
    await open();
    const doc = load('<button data-kb-link="b_bbbbbbbb"><span>Sign in</span></button>');
    await click(doc, 'span');
    expect(here()).toBe('b_bbbbbbbb');
    expect(screen.queryByTestId('present-message')).toBeNull(); // the same page: nothing to say
    press('Backspace');
    expect(here()).toBe('b_aaaaaaaa');
  });

  test('a link to another page says where it went, with Back', async () => {
    await open();
    await click(load('<div data-kb-link="b_cccccccc">Go</div>'), 'div');
    expect(here()).toBe('b_cccccccc');
    expect(screen.getByTestId('present-message').textContent).toContain('Went to “Dashboard” on the page Board.');
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    expect(here()).toBe('b_aaaaaaaa');
  });

  test('a link to a deleted frame says who deleted it; Escape closes the message, not Present', async () => {
    deleted = [
      { id: 'd1', kind: 'board', itemId: 'b_gone0000', name: 'Old home', by: 'Hoa Mai', at: new Date().toISOString() },
    ];
    await open();
    await click(load('<a data-kb-link="b_gone0000" href="#">Go</a>'), 'a');
    expect((await screen.findByTestId('present-warning')).textContent).toContain(
      'This link goes nowhere: the frame “Old home” was deleted by Hoa Mai today. You can bring it back from Recently deleted.',
    );
    expect(here()).toBe('b_aaaaaaaa');
    press('Escape');
    expect(screen.queryByTestId('present-warning')).toBeNull();
    expect(screen.getByTestId('canvas-present')).toBeTruthy();
  });

  test('a link to a frame that is nowhere, or to the frame shown, says so', async () => {
    await open();
    const doc = load('<p data-kb-link="b_other000">a</p><i data-kb-link="b_aaaaaaaa">b</i>');
    await click(doc, 'p');
    expect((await screen.findByTestId('present-warning')).textContent).toContain(
      'This link goes nowhere: its frame is not on this canvas.',
    );
    fireEvent.click(screen.getByRole('button', { name: 'OK' }));
    await click(doc, 'i');
    expect(screen.getByTestId('present-warning').textContent).toContain('You are already on this frame.');
  });

  test('keys pressed inside the frame move on, but not from a field', async () => {
    await open();
    const doc = load('<input /><p>x</p>');
    press('ArrowRight', doc.querySelector('input')!);
    expect(here()).toBe('b_aaaaaaaa');
    await act(async () => {
      doc.querySelector('p')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    });
    expect(here()).toBe('b_bbbbbbbb');
  });

  test('Escape leaves Present also from a field of the frame', async () => {
    await open();
    const doc = load('<input />');
    await act(async () => {
      doc.querySelector('input')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    });
    expect(screen.queryByTestId('canvas-present')).toBeNull();
  });
});

describe('the view', () => {
  test('a menu of the bar, and a message, are drawn where they do not move the view', async () => {
    await open();
    press('c');
    const menu = await screen.findByTestId('present-menu-comment');
    // a menu inside the bar would be placed from the bar, far below the window
    expect(screen.getByTestId('present-tools').contains(menu)).toBe(false);
    expect(screen.getByTestId('canvas-present').contains(menu)).toBe(true);
    press('Escape', menu.querySelector('[role^="menuitem"]')!);
    await click(load('<b data-kb-link="b_cccccccc">Go</b>'), 'b');
    // the message is in the flow above the bar, not over it
    expect(screen.getByTestId('present-message').parentElement).toBe(screen.getByTestId('present-tools').parentElement);
  });

  test('Tab goes round inside Present', async () => {
    await open();
    const root = screen.getByTestId('canvas-present');
    const all = [...root.querySelectorAll<HTMLElement>('button, iframe, [tabindex]')].filter(
      (el) => el.tabIndex >= 0 && !(el as HTMLButtonElement).disabled,
    );
    all[all.length - 1].focus();
    press('Tab', all[all.length - 1]);
    expect(document.activeElement).toBe(all[0]);
    fireEvent.keyDown(all[0], { key: 'Tab', shiftKey: true });
    expect(document.activeElement).toBe(all[all.length - 1]);
  });

  test('the small frames are named', async () => {
    await open();
    fireEvent.click(screen.getByRole('button', { name: 'Small frames' }));
    expect(screen.getByTestId('present-strip').textContent).toBe('WelcomePassword');
  });

  test('a page with no frames says so, not the frame of another page', async () => {
    await open(undefined, 'p_3');
    expect(await screen.findByText('This page has no frames yet.')).toBeTruthy();
    expect(screen.queryByTestId('present-board')).toBeNull();
  });
});

describe('comments', () => {
  beforeEach(() => {
    threads = [
      thread('t1', 1, 'b_aaaaaaaa', 'bigger button'),
      thread('t2', 2, 'b_aaaaaaaa', 'add a forgot link'),
      thread('t3', 3, 'b_cccccccc', 'on the dashboard'),
    ];
  });

  test('open on the first comment of the frame, and Next walks every open one across frames', async () => {
    await open();
    fireEvent.click(screen.getByTestId('present-comments-toggle'));
    const count = () => screen.getByTestId('present-comments-count').textContent;
    await waitFor(() => expect(count()).toBe('On this frame · 1 of 2'));
    // one put down by hand stays put down
    fireEvent.click(screen.getByRole('button', { name: 'Open', pressed: true }));
    expect(count()).toBe('On this frame · 2');
    const next = () => fireEvent.click(screen.getByRole('button', { name: /Next$/ }));
    next();
    expect(count()).toBe('On this frame · 1 of 2');
    next();
    next();
    expect(here()).toBe('b_cccccccc');
    expect(screen.getByTestId('present-comments-count').textContent).toBe('On this frame · 1 of 1');
    expect((screen.getByRole('button', { name: /Next$/ }) as HTMLButtonElement).disabled).toBe(true);
    press('Escape');
    expect(screen.queryByTestId('present-comments')).toBeNull();
    expect(screen.getByTestId('canvas-present')).toBeTruthy();
  });

  test('a comment on the canvas itself is listed too, and opens', async () => {
    threads = [{ ...thread('t9', 4, '', 'the flow is unclear'), boardId: null }];
    await open();
    fireEvent.click(screen.getByTestId('present-comments-toggle'));
    const panel = await screen.findByTestId('present-comments');
    await waitFor(() => expect(panel.textContent).toContain('On the canvas · 1'));
    expect(panel.textContent).toContain('the flow is unclear');
    fireEvent.click(within(panel).getByRole('button', { name: 'Comment 4' }));
    expect(panel.textContent).toContain('the flow is unclear');
  });

  test('a comment asked for opens on its frame with the panel', async () => {
    await open('t3');
    await waitFor(() => expect(here()).toBe('b_cccccccc'));
    expect(screen.getByTestId('canvas-thread-open').textContent).toContain('on the dashboard');
  });

  test('words not sent are asked about before they are thrown away', async () => {
    threads = [];
    await open();
    press('c');
    fireEvent.click(await screen.findByTestId('present-comment-pin'));
    const surface = screen.getByTestId('present-board').querySelector('[data-draw-mode="pin"]')!;
    fireEvent.pointerDown(surface, { clientX: 100, clientY: 100, button: 0 });
    fireEvent.pointerUp(surface, { clientX: 100, clientY: 100, button: 0 });
    fireEvent.click(surface, { clientX: 100, clientY: 100, button: 0 });
    const box = await screen.findByTestId('present-new-comment');
    fireEvent.change(box, { target: { value: 'darker' } });
    fireEvent.click(screen.getByLabelText('Next frame'));
    expect(screen.getByTestId('canvas-discard-comment')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Keep writing' }));
    expect(here()).toBe('b_aaaaaaaa');
    fireEvent.click(screen.getByLabelText('Next frame'));
    fireEvent.click(screen.getByRole('button', { name: 'Discard' }));
    expect(here()).toBe('b_bbbbbbbb');
    expect(screen.queryByTestId('present-composer')).toBeNull();
  });

  test('a comment just sent keeps the panel: an older one is not opened in its place', async () => {
    threads = [thread('t1', 1, 'b_aaaaaaaa', 'bigger button')];
    await open();
    // from the bar: the panel is closed, and opens only once the comment is sent
    fireEvent.click(within(screen.getByTestId('present-tools')).getByRole('button', { name: /^Comment/ }));
    fireEvent.click(await screen.findByTestId('present-comment-pin'));
    const surface = screen.getByTestId('present-board').querySelector('[data-draw-mode="pin"]')!;
    fireEvent.pointerDown(surface, { clientX: 100, clientY: 100, button: 0 });
    fireEvent.pointerUp(surface, { clientX: 100, clientY: 100, button: 0 });
    fireEvent.click(surface, { clientX: 100, clientY: 100, button: 0 });
    fireEvent.change(await screen.findByTestId('present-new-comment'), { target: { value: 'new' } });
    // the list does not have the new one yet
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));
    await screen.findByTestId('present-comments');
    await waitFor(() => expect(screen.getByTestId('present-comments-count')).toBeTruthy());
    expect(screen.queryByTestId('canvas-thread-open')).toBeNull();
  });

  test('someone who may only view has no comment tool', async () => {
    canvas = { ...CANVAS, role: 'viewer', canEdit: false };
    await open();
    expect(screen.queryByTestId('present-comment')).toBeNull();
    expect(screen.queryByTestId('canvas-open-editor')).toBeNull();
  });
});

describe('on a phone', () => {
  beforeEach(() => {
    vi.stubGlobal('matchMedia', (query: string) => ({
      matches: query.includes('760'),
      addEventListener: () => {},
      removeEventListener: () => {},
    }));
  });

  test('a swipe on the frame stops at the end of its page', async () => {
    await open();
    const swipe = async () => {
      const doc = load('<p>x</p>');
      const touch = (type: string, key: string, x: number) => {
        const e = new Event(type, { bubbles: true });
        Object.defineProperty(e, key, { value: [{ screenX: x, screenY: 100 }] });
        doc.querySelector('p')!.dispatchEvent(e);
      };
      await act(async () => {
        touch('touchstart', 'touches', 300);
        touch('touchend', 'changedTouches', 100);
      });
    };
    await swipe();
    expect(here()).toBe('b_bbbbbbbb');
    await swipe();
    expect(here()).toBe('b_bbbbbbbb');
  });

  test('a pin opens its comment in the sheet', async () => {
    threads = [thread('t1', 1, 'b_aaaaaaaa', 'bigger button')];
    await open();
    const pin = await waitFor(() => {
      const found = screen.getByTestId('present-board').querySelector<HTMLElement>('button');
      expect(found).toBeTruthy();
      return found!;
    });
    fireEvent.click(pin);
    expect(screen.getByTestId('present-comments').textContent).toContain('bigger button');
  });

  test('the way back of a followed link stays, with no Backspace to fall back on', async () => {
    await open();
    const doc = load('<b data-kb-link="b_cccccccc">Go</b>');
    vi.useFakeTimers({ shouldAdvanceTime: true });
    await click(doc, 'b');
    act(() => void vi.advanceTimersByTime(20000));
    fireEvent.click(within(screen.getByTestId('present-message')).getByRole('button', { name: 'Back' }));
    expect(here()).toBe('b_aaaaaaaa');
    vi.useRealTimers();
  });

  test('any other message goes by itself, as on a computer', async () => {
    threads = [thread('t1', 1, 'b_aaaaaaaa', 'bigger button')];
    await open();
    const pin = await waitFor(() => {
      const found = screen.getByTestId('present-board').querySelector<HTMLElement>('button');
      expect(found).toBeTruthy();
      return found!;
    });
    fireEvent.click(pin);
    vi.useFakeTimers({ shouldAdvanceTime: true });
    await act(async () => void fireEvent.click(screen.getByRole('button', { name: 'Resolve' })));
    expect(screen.getByTestId('present-message').textContent).toContain('Comment resolved');
    act(() => void vi.advanceTimersByTime(20000));
    expect(screen.queryByTestId('present-message')).toBeNull();
    vi.useRealTimers();
  });

  test('one frame at a time within its page, with the pages in a sheet', async () => {
    await open();
    expect(screen.getByText('Read only on a phone. Edit on a computer.')).toBeTruthy();
    expect(screen.getByText('Login redesign')).toBeTruthy();
    expect(at()).toBe('1 of 2');
    expect(screen.queryByTestId('present-tools')).toBeNull();
    expect((screen.getByRole('button', { name: /^Previous$/ }) as HTMLButtonElement).disabled).toBe(true);
    // "Back" is only the way back from a followed link
    expect(screen.queryByRole('button', { name: /^Back$/ })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /Next/ }));
    expect(at()).toBe('2 of 2');
    expect((screen.getByRole('button', { name: /Next/ }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByTestId('present-page'));
    const sheet = screen.getByTestId('present-pages');
    expect(sheet.textContent).toContain('Sign in2 frames');
    expect(sheet.textContent).toContain('Later0 frames');
    press('Escape');
    expect(screen.queryByTestId('present-pages')).toBeNull();
    fireEvent.click(screen.getByTestId('present-page'));
    fireEvent.click(screen.getByRole('button', { name: /^Board ?1 frame$/ }));
    expect(here()).toBe('b_cccccccc');
  });
});

describe('the parts', () => {
  test('a frame is shown whole, a tall page at its width, and zoom stays between 10% and 300%', () => {
    const room = { w: 1000, h: 500 };
    expect(scaleFor('auto', { w: 1000, h: 1000 }, room, true)).toEqual({ scale: 0.5, on: 'fit' });
    expect(scaleFor('auto', { w: 500, h: 2000 }, room, true)).toEqual({ scale: 1.25, on: 'width' });
    // a device is shown whole, however tall it is
    expect(scaleFor('auto', { w: 390, h: 844 }, room, false).on).toBe('fit');
    expect(scaleFor(9, { w: 100, h: 100 }, room, true)).toEqual({ scale: 3, on: null });
  });

  test('sizes: the frame itself, a device turned, and the whole window', () => {
    const frame = { w: 360, h: 440 };
    const room = { w: 900.4, h: 600 };
    expect(drawnSize(FRAME_SIZE, frame, room)).toEqual(frame);
    expect(drawnSize({ ...presetSize('phone-15'), rotated: true }, frame, room)).toEqual({ w: 844, h: 390 });
    expect(drawnSize(presetSize('desktop-full'), frame, room)).toEqual({ w: 900, h: 600 });
  });

  test('Previous and Next of the comments start from the frame shown', () => {
    const open = [thread('t1', 1, 'a', ''), thread('t2', 2, 'c', '')];
    const frames = ['a', 'b', 'c'];
    expect(neighbour(open, frames, 'b', null, 1)?.id).toBe('t2');
    expect(neighbour(open, frames, 'b', null, -1)?.id).toBe('t1');
    expect(neighbour(open, frames, 'c', 't2', 1)).toBeUndefined();
  });

  test('a swipe is a long move sideways', () => {
    const from = { x: 200, y: 200 };
    expect(swipeOf(from, { screenX: 100, screenY: 210 })).toBe(1);
    expect(swipeOf(from, { screenX: 300, screenY: 190 })).toBe(-1);
    expect(swipeOf(from, { screenX: 160, screenY: 200 })).toBe(0);
    expect(swipeOf(from, { screenX: 100, screenY: 400 })).toBe(0);
  });

  test('a web link opens in a new tab, a form goes nowhere, and linked words can be reached with Tab', () => {
    const doc = document.implementation.createHTMLDocument();
    doc.body.innerHTML =
      '<a href="https://example.com">web</a><form><button>go</button></form><p data-kb-link="b_x">words</p>';
    const follow = vi.fn();
    const hooks = { follow, key: vi.fn(), active: vi.fn(), zoom: vi.fn(), swipe: vi.fn() } satisfies FrameHooks;
    const opened = vi.spyOn(window, 'open').mockReturnValue(null);
    wireFrame(doc, () => hooks, '#123456');
    doc.querySelector('a')!.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
    expect(opened).toHaveBeenCalledWith('https://example.com', '_blank', 'noopener,noreferrer');
    const submit = new Event('submit', { bubbles: true, cancelable: true });
    doc.querySelector('form')!.dispatchEvent(submit);
    expect(submit.defaultPrevented).toBe(true);
    const words = doc.querySelector('p')!;
    expect(words.getAttribute('tabindex')).toBe('0');
    words.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
    expect(follow).toHaveBeenCalledWith('b_x');
  });
});

test('a link of the frame that would leave it does nothing; one inside it, or to its own pages, works', () => {
  const doc = document.implementation.createHTMLDocument();
  const base = doc.createElement('base');
  base.href = 'http://here.test/canvases/cv_1/boards/b_1/r/2/index.html';
  doc.head.append(base);
  doc.body.innerHTML = [
    '<a href="/pricing">a</a>',
    '<a href="../nothing.html">b</a>',
    '<a href="next.html" target="_top">c</a>',
    '<a href="#part">d</a>',
    '<a href="next.html">e</a>',
    '<a href="javascript:void(0)">f</a>',
    '<a href="#" target="_top">g</a>',
    '<a href="">h</a>',
  ].join('');
  const hooks = { follow: vi.fn(), key: vi.fn(), active: vi.fn(), zoom: vi.fn(), swipe: vi.fn() };
  wireFrame(doc, () => hooks, '#123456');
  const stopped = [...doc.querySelectorAll('a')].map((a) => {
    const e = new MouseEvent('click', { bubbles: true, cancelable: true });
    // jsdom would follow what is not stopped: stop it after Present has looked
    let was = false;
    a.addEventListener('click', (ev) => {
      was = ev.defaultPrevented;
      ev.preventDefault();
    });
    a.dispatchEvent(e);
    return was;
  });
  expect(stopped).toEqual([true, true, true, false, false, false, true, true]);
});

test('Enter follows a linked element the browser would not click, whatever role its widget has', () => {
  const doc = document.implementation.createHTMLDocument();
  doc.body.innerHTML = [
    '<div role="menubar"><div tabindex="0" data-kb-link="b_menu">a</div></div>',
    '<div role="button" tabindex="0" data-kb-link="b_role">b</div>',
    '<button data-kb-link="b_button">c</button>',
    '<input data-kb-link="b_field">',
  ].join('');
  const hooks = { follow: vi.fn(), key: vi.fn(), active: vi.fn(), zoom: vi.fn(), swipe: vi.fn() };
  wireFrame(doc, () => hooks, '#123456');
  for (const el of doc.querySelectorAll('[data-kb-link]'))
    el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
  // a handler of the frame's own on the same key does not hear it: it would click the element again
  const own = vi.fn();
  doc.querySelector('[data-kb-link="b_role"]')!.addEventListener('keydown', own);
  doc
    .querySelector('[data-kb-link="b_role"]')!
    .dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
  expect(own).not.toHaveBeenCalled();
  hooks.follow.mock.calls.pop();
  // the button and the field are the browser's to press
  expect(hooks.follow.mock.calls).toEqual([['b_menu'], ['b_role']]);
});

test('inside a component of a frame: a link is followed, a field keeps its keys, a tab widget its arrows', () => {
  const doc = document.implementation.createHTMLDocument();
  doc.body.innerHTML = '<div id="host"></div><div role="tablist"><span tabindex="0">one</span></div>';
  const inside = doc.getElementById('host')!.attachShadow({ mode: 'open' });
  inside.innerHTML = '<input><b data-kb-link="b_x">go</b>';
  const hooks = { follow: vi.fn(), key: vi.fn(), active: vi.fn(), zoom: vi.fn(), swipe: vi.fn() };
  wireFrame(doc, () => hooks, '#123456');
  const key = (el: Element, k: string) =>
    el.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, composed: true, cancelable: true }));
  key(inside.querySelector('input')!, 'g');
  key(doc.querySelector('span')!, 'ArrowRight');
  expect(hooks.key).not.toHaveBeenCalled();
  expect(inside.querySelector('b')!.getAttribute('tabindex')).toBe('0');
  inside
    .querySelector('b')!
    .dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true, cancelable: true }));
  expect(hooks.follow).toHaveBeenCalledWith('b_x');
});
