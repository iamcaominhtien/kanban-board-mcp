// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import type { Canvas, CanvasBoard, CanvasDoc, CanvasThread } from '../../api/canvases';
import { ToastProvider } from '../Toast';
import { CanvasContext, type CanvasApi } from './CanvasContext';
import { CanvasEditor } from './CanvasEditor';
import { CanvasMessage } from './safety/CanvasMessage';
import * as exporting from './exportBoard';
import * as capture from './boardCapture';
import * as windows from '../workspace/workspaceWindow';
import { TRADE_WORDS } from './shell/plainWords';
import { FloatBar } from './shell/PlaneBits';
import { setLook } from './shell/useLook';

const board = (id: string, name: string, x: number, page = 'p_1'): CanvasBoard => ({
  id,
  page,
  name,
  kind: 'html',
  x,
  y: 0,
  w: 1280,
  h: 800,
  order: 0,
  ref: null,
  rev: 2,
  content: { rev: 2, entry: 'index.html', files: [], bytes: 0, skipped: [], title: name },
});
const DOC: CanvasDoc = {
  format: 'kanban-canvas',
  version: 1,
  pages: [
    { id: 'p_1', name: 'Page 1', rev: 1 },
    { id: 'p_2', name: 'Reset password', rev: 1 },
  ],
  boards: [
    board('b_aaaaaaaa', 'Sign in', 0),
    board('b_bbbbbbbb', 'Phone', 1400),
    board('b_cccccccc', 'Reset', 0, 'p_2'),
  ],
  notes: [],
  arrows: [{ id: 'a_11111111', page: 'p_1', from: 'b_aaaaaaaa', to: 'b_bbbbbbbb', label: '', rev: 2 }],
  labels: [],
};
const CANVAS = {
  id: 'cv_12345678',
  projectId: 'proj',
  ownerKind: 'ticket',
  ownerId: 'KAN-1',
  pageId: null,
  title: 'Login redesign',
  rev: 5,
  version: 3,
  updatedBy: 'Hoa Mai',
  updatedAt: '2026-10-31T11:00:00+00:00',
  role: 'member',
  canEdit: true,
  markdown: '![Login redesign](canvas:cv_12345678)',
  limits: { boards: 60, boardBytes: 5242880, lockIdleSeconds: 600 },
  doc: DOC,
  locks: [],
  openComments: 0,
} as unknown as Canvas;

type Handler = (url: string, body?: unknown) => unknown;
const calls: { method: string; url: string; body?: unknown }[] = [];
let handlers: Record<string, Handler> = {};
let server: Canvas = CANVAS;
const reply = (data: unknown) => Promise.resolve({ data, status: 200 });

vi.mock('../../api/client', () => ({
  client: {
    get: (url: string) => run('GET', url),
    post: (url: string, body?: unknown) => run('POST', url, body),
    patch: (url: string, body?: unknown) => run('PATCH', url, body),
    put: (url: string, body?: unknown) => run('PUT', url, body),
    delete: (url: string) => run('DELETE', url),
  },
}));
function run(method: string, url: string, body?: unknown) {
  calls.push({ method, url, body });
  const h = handlers[`${method} ${url}`];
  if (h) return h(url, body);
  if (method === 'GET' && url === '/canvases/cv_12345678') return reply(server);
  if (method === 'PATCH' && url === '/canvases/cv_12345678') return reply(save(body as Patch));
  if (method === 'GET') return reply([]);
  return reply({});
}
interface Patch {
  upsert?: Record<string, { id: string }[]>;
  remove?: string[];
}
/** The server's merge, as far as these tests need it. */
function save(body: Patch) {
  const doc = JSON.parse(JSON.stringify(server.doc)) as Record<string, { id: string; rev: number }[]>;
  const rev = server.rev + 1;
  for (const [list, items] of Object.entries(body.upsert ?? {}))
    for (const item of items) doc[list] = [...doc[list].filter((x) => x.id !== item.id), { ...item, rev }];
  for (const list of Object.keys(doc))
    if (Array.isArray(doc[list])) doc[list] = doc[list].filter((x) => !body.remove?.includes(x.id));
  server = { ...server, rev, doc: doc as unknown as CanvasDoc };
  return { rev, version: 3, saved: 1, doc };
}

const api: CanvasApi = { openCanvas: vi.fn(), present: vi.fn(), available: true };
const wrap = (children: React.ReactNode) => (
  <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
    <ToastProvider>
      <CanvasContext.Provider value={api}>{children}</CanvasContext.Provider>
    </ToastProvider>
  </QueryClientProvider>
);

beforeEach(() => {
  calls.length = 0;
  handlers = {
    'GET /canvases/cv_12345678/threads': () => reply([THREAD]),
    'GET /canvases/cv_12345678/versions': () => reply([version(3), version(2)]),
    'GET /canvases/cv_12345678/design-system': () => reply({ rev: 1, tokens: [], components: [], css: '', js: '' }),
    'GET /canvases/cv_99999999': () => reply({ ...CANVAS, id: 'cv_99999999', title: 'Login redesign copy' }),
    'POST /canvases/cv_12345678/copy': () => reply({ ...CANVAS, id: 'cv_99999999', title: 'Login redesign copy' }),
  };
  server = CANVAS;
  setLook('light');
  localStorage.clear();
  Element.prototype.setPointerCapture = () => undefined; // jsdom has none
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
  vi.useRealTimers();
  vi.restoreAllMocks();
});

const wait = (ms: number) => act(async () => void (await vi.advanceTimersByTimeAsync(ms)));

/** A comment on the first frame. */
const THREAD: CanvasThread = {
  id: 'th_11111111',
  canvasId: 'cv_12345678',
  number: 1,
  boardId: 'b_aaaaaaaa',
  x: 0.5,
  y: 0.5,
  anchor: null,
  page: 'p_1',
  status: 'open',
  createdBy: 'Hoa Mai',
  createdAt: '2026-10-31T10:00:00+00:00',
  resolvedBy: null,
  resolvedAt: null,
  byAi: false,
  comments: [
    { id: 'co_1', author: 'Hoa Mai', body: 'Bigger button', createdAt: '2026-10-31T10:00:00+00:00' },
  ] as unknown as CanvasThread['comments'],
};
const version = (n: number) => ({
  version: n,
  reason: 'done',
  author: 'user',
  createdAt: '2026-10-31T10:00:00+00:00',
  changes: {},
  summary: '',
});

const closed = vi.fn();
async function open(extra: Partial<React.ComponentProps<typeof CanvasEditor>> = {}) {
  closed.mockClear();
  vi.useFakeTimers({ shouldAdvanceTime: true });
  render(
    wrap(
      <CanvasEditor
        canvasId="cv_12345678"
        request={{ ownerKind: 'ticket', ownerId: 'KAN-1' }}
        me="user"
        onClose={closed}
        {...extra}
      />,
    ),
  );
  await screen.findByTestId('canvas-editor');
  await waitFor(() => expect(screen.getAllByTestId('canvas-board')).toHaveLength(2));
  await screen.findByText('1', { selector: '[data-testid="canvas-comments-btn"] *' });
  await act(async () => {});
}
const plane = () => screen.getByTestId('canvas-plane');
const key = (k: string, more: KeyboardEventInit = {}) =>
  fireEvent.keyDown(document.activeElement ?? document.body, { key: k, ...more });
const click = (id: string) => fireEvent.click(screen.getByTestId(id));
const there = (id: string) => screen.queryByTestId(id) !== null;
const more = (id: string) => {
  click('canvas-download-btn');
  click(id);
};
/** Selects the first frame and opens its menu. */
const frameMenu = (id?: string) => {
  if (!there('canvas-board-menu-btn')) {
    plane().focus();
    key('Tab');
  }
  click('canvas-board-menu-btn');
  if (id) click(id);
};

// ---- where every action of the old header, side panel, page bar and frame menu went -------------------------------

test('Pages: the list is on the left, and in the name of the page in the top bar', async () => {
  await open();
  click('canvas-page-menu-btn');
  expect(within(screen.getByTestId('canvas-page-menu')).getByText('Reset password')).toBeTruthy();
  key('Escape');
  click('canvas-page-link');
  fireEvent.click(within(screen.getByTestId('canvas-page-menu')).getByText('Reset password'));
  await waitFor(() => expect(screen.getAllByTestId('canvas-board')).toHaveLength(1));
  if (!there('canvas-page-menu')) click('canvas-page-menu-btn');
  click('canvas-page-add');
  await wait(1000);
  const added = calls.find((c) => c.method === 'PATCH')?.body as Patch;
  expect(added.upsert?.pages).toHaveLength(1);
  // Present from the new, empty page is asked for that page, also with a note of it selected
  plane().focus();
  key('n');
  fireEvent.pointerDown(plane(), { button: 0, clientX: 300, clientY: 200 });
  fireEvent.pointerUp(window, { button: 0, clientX: 300, clientY: 200 });
  await wait(100);
  expect(document.querySelectorAll('[data-kind="note"]')).toHaveLength(1);
  click('canvas-present-btn');
  await wait(1000);
  expect(api.present).toHaveBeenLastCalledWith(
    expect.objectContaining({ boardId: undefined, pageId: added.upsert?.pages?.[0].id }),
  );
});

test('Undo, Redo, look, History, Comments, Present and Done are in the top bar', async () => {
  await open();
  plane().focus();
  key('Tab');
  key('Delete');
  expect(screen.getAllByTestId('canvas-board')).toHaveLength(1);
  click('canvas-undo');
  expect(screen.getAllByTestId('canvas-board')).toHaveLength(2);
  click('canvas-redo');
  expect(screen.getAllByTestId('canvas-board')).toHaveLength(1);
  click('canvas-undo');
  click('canvas-comments-btn');
  expect(there('canvas-comments')).toBe(true);
  click('canvas-history-btn');
  expect(await screen.findAllByTestId('canvas-version')).toHaveLength(2);
  click('canvas-history-btn');
  click('canvas-present-btn');
  await wait(1000);
  expect(api.present).toHaveBeenCalled();
  click('canvas-done');
  await wait(1500);
  // Done records a version
  expect(calls.some((c) => c.method === 'PATCH' && (c.body as { checkpoint?: boolean }).checkpoint)).toBe(true);
  expect(closed).toHaveBeenCalled();
});

test('the ⋯ menu holds Save a copy, Download, Code view, Shared styles, the keys, the link, tab, window and Move to Docs', async () => {
  const write = vi.fn(() => Promise.resolve());
  Object.assign(navigator, { clipboard: { writeText: write } });
  const tab = vi.spyOn(windows, 'openInWorkspaceTab').mockImplementation(() => undefined as never);
  const own = vi.spyOn(windows, 'openInNewWindow').mockImplementation(() => undefined as never);
  await open();
  more('canvas-save-copy');
  await wait(100);
  expect(calls.some((c) => c.url.endsWith('/copy'))).toBe(true);
  expect(screen.getByTestId('canvas-message').textContent).toContain('Saved as “Login redesign copy”.');
  more('canvas-copy-link');
  expect(write).toHaveBeenLastCalledWith(CANVAS.markdown);
  more('canvas-open-tab-btn');
  more('canvas-popout-btn');
  await wait(100);
  expect(tab).toHaveBeenCalledTimes(1);
  expect(own).toHaveBeenCalledTimes(1);
  more('canvas-design-system-btn');
  expect(screen.getByTestId('canvas-tab-design-system').getAttribute('aria-selected')).toBe('true');
  more('canvas-keys-btn');
  expect(there('canvas-keys')).toBe(true);
  key('Escape');
  more('canvas-move-docs-btn');
  expect(screen.getByRole('dialog', { name: 'Move to Docs' })).toBeTruthy();
});

test('Download gives every kind: of the canvas with nothing selected, of the frame when one is', async () => {
  const went: string[] = [];
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
    went.push(this.href);
  });
  const print = vi.spyOn(exporting, 'printBoards').mockReturnValue(true);
  const png = vi.spyOn(capture, 'boardToPng').mockResolvedValue(new Blob());
  await open();
  const get = (kind: string) => {
    click('canvas-download-btn');
    click('canvas-menu-download');
    click(`canvas-download-${kind}`);
  };
  get('zip');
  await wait(100); // what is not saved yet is saved first
  expect(went[0]).toMatch(/\/canvases\/cv_12345678\/download$/);
  get('page');
  await wait(100);
  expect(went[1]).toContain('/canvases/cv_12345678/overview.png');
  get('pdf');
  expect(print.mock.calls[0][2]).toHaveLength(2);
  get('png'); // off while no frame is selected
  expect(png).not.toHaveBeenCalled();
  key('Escape');
  key('Escape');
  plane().focus();
  key('Tab');
  get('png');
  await wait(100);
  expect(png).toHaveBeenCalledTimes(1);
  get('zip');
  await wait(100);
  expect(went[went.length - 1]).toContain('b_aaaaaaaa');
});

test('the frame menu keeps every action of the old one', async () => {
  await open();
  frameMenu();
  for (const id of [
    'enter',
    'comment',
    'rename',
    'size',
    'duplicate',
    'replace',
    'download',
    'picture',
    'link',
    'present',
    'earlier',
    'code',
    'delete',
  ])
    expect(there(`canvas-menu-${id}`), id).toBe(true);
  expect(there('canvas-board-try')).toBe(true);
  // one way to view: Present, from the frame it was asked on; what was changed by hand is saved first
  click('canvas-menu-present');
  await wait(50);
  expect(api.present).toHaveBeenCalledWith(expect.objectContaining({ boardId: 'b_aaaaaaaa' }));

  frameMenu('canvas-menu-rename');
  const field = screen.getByDisplayValue('Sign in');
  fireEvent.change(field, { target: { value: 'Log in' } });
  fireEvent.keyDown(field, { key: 'Enter' });
  await wait(1000);
  const sent = () => calls.filter((c) => c.method === 'PATCH').map((c) => (c.body as Patch).upsert?.boards?.[0]);
  expect(sent()[0]).toMatchObject({ id: 'b_aaaaaaaa', name: 'Log in' });

  frameMenu('canvas-menu-size');
  click('canvas-menu-size-custom');
  const size = screen.getByTestId('canvas-size-dialog');
  fireEvent.change(within(size).getByLabelText('Width'), { target: { value: '900' } });
  fireEvent.change(within(size).getByLabelText('Height'), { target: { value: '700' } });
  fireEvent.click(within(size).getByRole('button', { name: 'Change size' }));
  await wait(1000);
  expect(sent()[1]).toMatchObject({ id: 'b_aaaaaaaa', w: 900, h: 700 });

  frameMenu('canvas-menu-duplicate');
  await wait(100);
  expect(calls.some((c) => c.url.endsWith('/boards/b_aaaaaaaa/duplicate'))).toBe(true);
});

test('each other entry of the frame menu does what it did', async () => {
  const write = vi.fn(() => Promise.resolve());
  Object.assign(navigator, { clipboard: { writeText: write, write: vi.fn(() => Promise.resolve()) } });
  handlers['GET /canvases/cv_12345678/boards/b_aaaaaaaa/earlier'] = () => reply({ rev: 2, entries: [] });
  const png = vi.spyOn(capture, 'boardToPng').mockResolvedValue(new Blob());
  const went: string[] = [];
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
    went.push(this.href);
  });
  const chose = vi.spyOn(HTMLInputElement.prototype, 'click').mockImplementation(() => undefined);
  await open();
  frameMenu('canvas-menu-link');
  expect(write).toHaveBeenLastCalledWith(expect.stringContaining('b_aaaaaaaa'));
  frameMenu('canvas-menu-replace');
  expect(chose).toHaveBeenCalledTimes(1);
  frameMenu('canvas-menu-download');
  click('canvas-download-zip');
  await wait(100);
  expect(went[0]).toContain('b_aaaaaaaa');
  frameMenu('canvas-menu-picture');
  await wait(100);
  expect(png).toHaveBeenCalledTimes(1);
  frameMenu('canvas-menu-present');
  await wait(100);
  expect(api.present).toHaveBeenLastCalledWith(expect.objectContaining({ boardId: 'b_aaaaaaaa' }));
  frameMenu('canvas-menu-earlier');
  expect(await screen.findByRole('dialog', { name: /Earlier versions/ })).toBeTruthy();
  key('Escape');
  frameMenu('canvas-menu-code');
  expect(await screen.findByTestId('canvas-source-editor')).toBeTruthy();
  key('Escape');
  await wait(100);
  frameMenu('canvas-board-try');
  expect(there('canvas-try-stop')).toBe(true);
  click('canvas-try-stop');
  frameMenu('canvas-menu-comment');
  expect(there('canvas-pin-draft')).toBe(true);
  key('Escape');
  frameMenu('canvas-menu-delete');
  expect(screen.getAllByTestId('canvas-board')).toHaveLength(1);
});

test('Frames: the list finds a frame, also on another page, and goes to it', async () => {
  await open();
  click('canvas-tab-boards');
  expect(screen.getAllByTestId('canvas-board-row')).toHaveLength(2);
  expect(screen.getAllByTestId('canvas-order-badge').map((b) => b.textContent)).toEqual(['1', '2']);
  key('f', { ctrlKey: true });
  const find = screen.getByTestId('canvas-find');
  expect(document.activeElement).toBe(find);
  fireEvent.change(find, { target: { value: 'PHO' } });
  expect(screen.getAllByTestId('canvas-board-row')).toHaveLength(1);
  fireEvent.change(find, { target: { value: 'reset' } });
  expect(screen.getByText('No frame on this page is named like that.')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Search all pages' }));
  fireEvent.click(within(screen.getByTestId('canvas-board-row')).getByText('Reset'));
  await waitFor(() => expect(screen.getAllByTestId('canvas-board')).toHaveLength(1));
});

test('the letters typed right after Ctrl F go to the search, and opening the list again starts without one', async () => {
  await open();
  plane().focus();
  key('f', { ctrlKey: true });
  expect(document.activeElement).toBe(screen.getByTestId('canvas-find'));
  fireEvent.keyDown(document.activeElement!, { key: 'h' }); // the Hand tool's key on the plane
  expect(screen.getByTestId('canvas-tool-hand').getAttribute('aria-pressed')).not.toBe('true');
  key('Escape');
  key('Escape');
  expect(there('canvas-frames-list')).toBe(false);
  click('canvas-tab-boards');
  expect(there('canvas-find')).toBe(false);
});

// ---- Escape ---------------------------------------------------------------------------------------------------------

test('Escape takes away one thing at a time and closes the editor only when nothing is left', async () => {
  await open();
  const opens: [string, () => void, string][] = [
    ['the ⋯ menu', () => click('canvas-download-btn'), 'canvas-more-menu'],
    ['the keys', () => more('canvas-keys-btn'), 'canvas-keys'],
    ['the pages', () => click('canvas-page-menu-btn'), 'canvas-page-menu'],
    ['the frames', () => click('canvas-tab-boards'), 'canvas-frames-list'],
    ['Recently deleted', () => click('canvas-recently-deleted'), 'canvas-deleted-list'],
    ['the comments', () => click('canvas-comments-btn'), 'canvas-comments'],
    ['History', () => click('canvas-history-btn'), 'canvas-history'],
    ['focus mode', () => (plane().focus(), key('f')), 'canvas-leave-focus'],
    ['Move to Docs', () => more('canvas-move-docs-btn'), 'canvas-move-docs'],
  ];
  for (const [name, doIt, id] of opens) {
    doIt();
    expect(there(id), `${name} opened`).toBe(true);
    key('Escape');
    expect(there(id), `${name} closed`).toBe(false);
    expect(there('canvas-editor'), `the editor is still there after ${name}`).toBe(true);
    await wait(300);
    expect(closed, name).not.toHaveBeenCalled();
  }
  // a menu over a panel: the menu first, then the panel
  click('canvas-history-btn');
  click('canvas-download-btn');
  key('Escape');
  expect(there('canvas-more-menu')).toBe(false);
  expect(there('canvas-history')).toBe(true);
  key('Escape');
  expect(there('canvas-history')).toBe(false);
  // a tool, then the selection
  plane().focus();
  key('Tab');
  key('n');
  key('Escape');
  expect(screen.getByTestId('canvas-tool-select').getAttribute('aria-pressed')).toBe('true');
  expect(there('canvas-frame-bar')).toBe(true);
  key('Escape');
  expect(there('canvas-frame-bar')).toBe(false);
  expect(closed).not.toHaveBeenCalled();
  key('Escape');
  await wait(1500);
  expect(closed).toHaveBeenCalled();
});

test('Escape belongs to an input method that is building a word, and never closes a canvas in Docs', async () => {
  await open({ variant: 'page' });
  key('f', { ctrlKey: true });
  fireEvent.keyDown(screen.getByTestId('canvas-find'), { key: 'Escape', isComposing: true });
  expect(there('canvas-find')).toBe(true);
  for (let i = 0; i < 5; i++) key('Escape');
  await wait(1500);
  expect(closed).not.toHaveBeenCalled();
});

test('a key pressed elsewhere on a Docs page is not for the canvas', async () => {
  await open({ variant: 'page' });
  const outside = document.body.appendChild(document.createElement('button'));
  fireEvent.keyDown(outside, { key: 'n' });
  expect(screen.getByTestId('canvas-tool-select').getAttribute('aria-pressed')).toBe('true');
  fireEvent.keyDown(plane(), { key: 'n' });
  expect(screen.getByTestId('canvas-tool-note').getAttribute('aria-pressed')).toBe('true');
  outside.remove();
});

// ---- the look -------------------------------------------------------------------------------------------------------

test('the look starts light, changes the editor and no frame, and is remembered', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(() => Promise.resolve({ ok: true } as Response)),
  );
  await open();
  const editor = () => screen.getByTestId('canvas-editor');
  const frames = () => screen.getAllByTestId('canvas-board').map((b) => b.querySelector('iframe, img')?.outerHTML);
  expect(editor().dataset.look).toBe('light');
  const before = frames();
  click('canvas-look');
  expect(editor().dataset.look).toBe('dark');
  expect(frames()).toEqual(before);
  // what opens over the editor has the same look
  more('canvas-keys-btn');
  expect(screen.getByTestId('canvas-keys').closest('[data-look]')?.getAttribute('data-look')).toBe('dark');
  key('Escape');
  cleanup();
  await open();
  expect(editor().dataset.look).toBe('dark');
  plane().focus();
  key('D', { shiftKey: true });
  expect(editor().dataset.look).toBe('light');
  vi.unstubAllGlobals();
});

// ---- the words and the browser's own boxes --------------------------------------------------------------------------

/** Every text a person can read or hear: written, on hover, for a screen reader. */
function wordsOnScreen(): string[] {
  const out: string[] = [];
  for (const el of Array.from(document.body.querySelectorAll('*'))) {
    if (el.closest('[data-testid="canvas-source-editor"], [data-testid="ds-advanced"]')) continue;
    if (el.closest('style, iframe')) continue;
    for (const n of Array.from(el.childNodes)) if (n.nodeType === 3) out.push(n.textContent ?? '');
    for (const a of ['aria-label', 'title', 'placeholder', 'alt', 'data-hint']) out.push(el.getAttribute(a) ?? '');
  }
  return out.map((t) => t.trim()).filter(Boolean);
}

test('no word of the trade is shown outside the code view and Advanced', async () => {
  await open();
  const bad = new Set<string>();
  let read = 0;
  const look = (where: string) => {
    const words = wordsOnScreen();
    read += words.length;
    for (const w of words) if (TRADE_WORDS.test(w) && w !== 'Hide / Lock') bad.add(`${where}: ${w}`);
  };
  look('at rest');
  const states: [string, () => void | Promise<unknown>][] = [
    ['more menu', () => click('canvas-download-btn')],
    ['downloads', () => click('canvas-menu-download')],
    ['keys', () => (key('Escape'), key('Escape'), more('canvas-keys-btn'))],
    ['pages', () => (key('Escape'), click('canvas-page-menu-btn'))],
    [
      'page menu',
      () => void fireEvent.contextMenu(within(screen.getByTestId('canvas-page-menu')).getByText('Reset password')),
    ],
    ['delete a page', () => click('canvas-page-delete')],
    ['frames', () => (key('Escape'), key('Escape'), click('canvas-tab-boards'))],
    ['deleted', () => (key('Escape'), click('canvas-recently-deleted'))],
    ['comments', () => (key('Escape'), click('canvas-comments-btn'))],
    ['shared styles', () => click('canvas-tab-design-system')],
    ['history', () => (click('canvas-history-btn'), screen.findAllByTestId('canvas-version'))],
    ['a version', () => void fireEvent.click(screen.getAllByTestId('canvas-version')[1])],
    ['back', () => (key('Escape'), key('Escape'))],
    ['frame menu', () => frameMenu()],
    ['sizes', () => click('canvas-menu-size')],
    ['size dialog', () => click('canvas-menu-size-custom')],
    ['frame tool', () => (key('Escape'), plane().focus(), key('b'))],
    ['comment tool', () => key('c')],
    ['plane menu', () => (key('Escape'), void fireEvent.contextMenu(plane()))],
    ['move to docs', () => (key('Escape'), more('canvas-move-docs-btn'))],
    ['delete', () => (key('Escape'), plane().focus(), key('Tab'), key('Delete'))],
  ];
  for (const [name, doIt] of states) {
    await doIt();
    await wait(50);
    look(name);
  }
  expect(Array.from(bad)).toEqual([]);
  expect(read).toBeGreaterThan(800); // it did read the screens
});

test('naming, sizing, restoring and deleting never open a box of the browser', async () => {
  const boxes = ['prompt', 'confirm', 'alert'].map((n) => {
    const fn = vi.fn();
    vi.stubGlobal(n, fn);
    return fn;
  });
  await open();
  frameMenu('canvas-menu-size');
  click('canvas-menu-size-custom');
  expect(there('canvas-size-dialog')).toBe(true);
  key('Escape');
  frameMenu('canvas-menu-rename');
  key('Escape');
  click('canvas-history-btn');
  fireEvent.click((await screen.findAllByTestId('canvas-version'))[1]);
  fireEvent.click(await screen.findByRole('button', { name: /^Name/ }));
  expect(screen.getByLabelText('Name of version 2')).toBeTruthy();
  key('Escape');
  click('canvas-restore');
  expect(there('canvas-restore-ask')).toBe(true);
  for (const b of boxes) expect(b).not.toHaveBeenCalled();
  vi.unstubAllGlobals();
});

test('a new page asks for its name, and the card on the empty page leaves the field alone', async () => {
  await open();
  if (!there('canvas-page-add')) click('canvas-page-menu-btn');
  click('canvas-page-add');
  const field = await screen.findByTestId('canvas-page-name');
  expect(screen.getByTestId('canvas-empty').textContent).toContain('This page is empty');
  expect(document.activeElement).toBe(field);
  fireEvent.change(field, { target: { value: 'Ideas' } });
  key('Enter');
  expect(there('canvas-page-name')).toBe(false);
  expect(screen.getAllByText('Ideas').length).toBeGreaterThan(0);
});

test('Insert with no frame open says to open one first, by its button and by /, and Escape takes it away', async () => {
  await open();
  click('canvas-insert');
  expect(screen.getByTestId('canvas-insert-first').textContent).toContain('Open a frame first');
  key('Escape');
  expect(there('canvas-insert-first')).toBe(false);
  key('/');
  expect(there('canvas-insert-first')).toBe(true);
  expect(there('canvas-insert-panel')).toBe(false);
});

test('a message about something that was not done stays until it is answered', async () => {
  vi.useFakeTimers();
  const gone = vi.fn();
  const run = vi.fn();
  render(
    <CanvasMessage message={{ key: 1, text: 'No', stay: true, action: { label: 'Try again', run } }} onGone={gone} />,
  );
  act(() => void vi.advanceTimersByTime(60_000));
  expect(gone).not.toHaveBeenCalled();
  click('canvas-message-close');
  expect(gone).toHaveBeenCalledTimes(1);
  cleanup();
  render(<CanvasMessage message={{ key: 2, text: 'Done' }} onGone={gone} />);
  act(() => void vi.advanceTimersByTime(60_000));
  expect(gone).toHaveBeenCalledTimes(2);
});

test('the bar of a selected frame never stands on its name', () => {
  vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(44); // nothing has a size in jsdom
  const bar = (top: number) => {
    cleanup();
    render(
      <FloatBar at={{ left: 100, top }} under={top + 22} room={900} label="Frame Sign in" testId="bar">
        x
      </FloatBar>,
    );
    return parseFloat(screen.getByTestId('bar').style.top);
  };
  expect(bar(200)).toBe(200 - 44 - 8); // above it
  expect(bar(20)).toBeGreaterThanOrEqual(20 + 22); // no room above: under the name
  expect(bar(-300)).toBe(8); // the name is out of sight: at the top edge
});

// ---- words that are not sent yet ------------------------------------------------------------------------------------

const MINE = {
  ...THREAD,
  createdBy: 'user',
  comments: [{ ...THREAD.comments[0], author: 'user' }],
} as CanvasThread;
const typeIn = (id: string, words: string) => fireEvent.change(screen.getByTestId(id), { target: { value: words } });
const wordsIn = (id: string) => (screen.getByTestId(id) as HTMLTextAreaElement).value;
const answer = (name: string) =>
  fireEvent.click(within(screen.getByTestId('canvas-discard-comment')).getByRole('button', { name }));
/** Selects the first frame and starts a comment on it. */
const writeComment = (words: string) => {
  plane().focus();
  key('Tab');
  click('canvas-board-comment');
  typeIn('canvas-pin-input', words);
};

test('Comment pressed again keeps the comment being written, and asks before it goes to another frame', async () => {
  await open();
  writeComment('Make it bigger');
  click('canvas-board-comment');
  expect(wordsIn('canvas-pin-input')).toBe('Make it bigger');
  click('canvas-tab-boards');
  fireEvent.contextMenu(within(screen.getAllByTestId('canvas-board-row')[1]).getByText('Phone'));
  click('canvas-menu-comment');
  answer('Keep writing');
  expect(wordsIn('canvas-pin-input')).toBe('Make it bigger');
});

test('a click on the plane asks, with the focus in the question, and Keep writing goes back to the words', async () => {
  await open();
  writeComment('Make it bigger');
  fireEvent.pointerDown(plane(), { button: 0 });
  plane().focus(); // what a browser does right after the press
  await wait(10);
  expect(document.activeElement?.textContent).toBe('Keep writing');
  answer('Keep writing');
  await wait(10);
  expect(document.activeElement).toBe(screen.getByTestId('canvas-pin-input'));
  expect(wordsIn('canvas-pin-input')).toBe('Make it bigger');
});

test('a comment being changed keeps its new words when its card closes', async () => {
  handlers['GET /canvases/cv_12345678/threads'] = () => reply([MINE]);
  await open();
  fireEvent.click(screen.getByRole('button', { name: 'Comment 1' }));
  click('canvas-comment-edit-co_1');
  typeIn('canvas-edit-comment', 'Bigger button, please');
  fireEvent.pointerDown(plane(), { button: 0 });
  await wait(10);
  expect(there('canvas-thread-card')).toBe(false);
  fireEvent.click(screen.getByRole('button', { name: 'Comment 1' }));
  expect(wordsIn('canvas-edit-comment')).toBe('Bigger button, please');
});

test.each([
  ['a new comment', () => writeComment('Not sent')],
  [
    'a reply',
    () => {
      fireEvent.click(screen.getByRole('button', { name: 'Comment 1' }));
      typeIn('canvas-reply-th_11111111', 'Not sent');
      fireEvent.pointerDown(plane(), { button: 0 });
    },
  ],
])('Done asks before %s that was not sent is lost', async (_what, write) => {
  await open();
  write();
  click('canvas-done');
  await wait(1500);
  expect(closed).not.toHaveBeenCalled();
  answer('Keep writing');
  await wait(10);
  expect(screen.getByDisplayValue('Not sent')).toBeTruthy();
  click('canvas-done');
  answer('Discard');
  await wait(1500);
  expect(closed).toHaveBeenCalled();
});

test('another page asks before a comment being written is left behind', async () => {
  await open();
  writeComment('On page 1');
  click('canvas-page-menu-btn');
  fireEvent.click(within(screen.getByTestId('canvas-page-menu')).getByText('Reset password'));
  answer('Keep writing');
  expect(screen.getAllByTestId('canvas-board')).toHaveLength(2);
  fireEvent.click(within(screen.getByTestId('canvas-page-menu')).getByText('Reset password'));
  answer('Discard');
  expect(screen.getAllByTestId('canvas-board')).toHaveLength(1);
  expect(there('canvas-pin-draft')).toBe(false);
});

// ---- only what is in sight is acted on ------------------------------------------------------------------------------

test('a new page starts with nothing selected: Delete there removes no frame of the page before', async () => {
  await open();
  plane().focus();
  key('Tab');
  click('canvas-page-menu-btn');
  click('canvas-page-add');
  key('Escape'); // the name
  expect(there('canvas-frame-bar')).toBe(false);
  plane().focus();
  key('Delete');
  await wait(1500);
  expect(server.doc.boards).toHaveLength(3);
});

test('Ctrl F finds a frame from focus mode and from Recently deleted of a wide window', async () => {
  await open();
  plane().focus();
  key('f');
  key('f', { ctrlKey: true });
  expect(document.activeElement).toBe(screen.getByTestId('canvas-find'));
  cleanup();
  vi.useRealTimers();
  localStorage.setItem('kanban-canvas-left', 'open');
  await open();
  click('canvas-recently-deleted');
  plane().focus();
  key('f', { ctrlKey: true });
  expect(document.activeElement).toBe(screen.getByTestId('canvas-find'));
});

test('Rename of a frame found on another page goes to that page', async () => {
  await open();
  plane().focus();
  key('f', { ctrlKey: true });
  fireEvent.change(screen.getByTestId('canvas-find'), { target: { value: 'reset' } });
  fireEvent.click(screen.getByRole('button', { name: 'Search all pages' }));
  fireEvent.contextMenu(within(screen.getByTestId('canvas-board-row')).getByText('Reset'));
  click('canvas-menu-rename');
  expect(screen.getAllByTestId('canvas-board')).toHaveLength(1);
  expect(screen.getByTestId('canvas-frame-name')).toBeTruthy();
});

test('the keys of an open menu reach nothing behind it, and a second press on ⋯ closes it', async () => {
  await open();
  frameMenu();
  key('Delete');
  key('n');
  expect(screen.getAllByTestId('canvas-board')).toHaveLength(2);
  expect(screen.getByTestId('canvas-tool-note').getAttribute('aria-pressed')).toBe('false');
  const opener = screen.getByTestId('canvas-board-menu-btn');
  fireEvent.pointerDown(opener);
  fireEvent.click(opener);
  expect(there('canvas-board-menu')).toBe(false);
});

test('an old version is drawn as it looked, and no key opens a menu that changes the canvas', async () => {
  handlers['GET /canvases/cv_12345678/versions/2'] = () => reply({ ...version(2), doc: DOC });
  await open();
  plane().focus();
  key('Tab');
  click('canvas-history-btn');
  fireEvent.click((await screen.findAllByTestId('canvas-version'))[1]);
  const shown = await screen.findByTestId('canvas-version-shown');
  await waitFor(() => expect(within(shown).getAllByTestId('board-frame')).toHaveLength(2));
  plane().focus();
  key('F10', { shiftKey: true });
  expect(there('canvas-board-menu')).toBe(false);
});

test('a dialog opened from ⋯ gives the focus back to ⋯', async () => {
  await open();
  screen.getByTestId('canvas-download-btn').focus();
  more('canvas-move-docs-btn');
  key('Escape');
  expect(document.activeElement).toBe(screen.getByTestId('canvas-download-btn'));
});

test('a viewer is offered nothing that changes the canvas or comments on it', async () => {
  server = { ...CANVAS, canEdit: false, role: 'viewer' } as Canvas;
  await open();
  for (const id of [
    'canvas-tool-board',
    'canvas-tool-note',
    'canvas-tool-comment',
    'canvas-undo',
    'canvas-recently-deleted',
  ])
    expect(there(id), id).toBe(false);
  fireEvent.click(screen.getByRole('button', { name: 'Comment 1' }));
  expect(there('canvas-thread-card')).toBe(true);
  expect(there('canvas-reply-th_11111111')).toBe(false);
  plane().focus();
  key('Delete');
  key('n');
  await wait(1000);
  expect(calls.filter((c) => c.method !== 'GET')).toEqual([]);
  // the server refuses a viewer the list of people to mention: it is not asked for
  expect(calls.filter((c) => c.url.endsWith('/members'))).toEqual([]);
});

test('a comment picked in the list opens beside its pin, and the list stays', async () => {
  await open();
  click('canvas-comments-btn');
  fireEvent.click(within(screen.getByTestId('canvas-comments')).getByText('Bigger button'));
  expect(there('canvas-thread-card')).toBe(true);
  expect(within(screen.getByTestId('canvas-comments')).getByTestId('canvas-thread')).toBeTruthy();
  key('Escape');
  expect(there('canvas-thread-card')).toBe(false);
  expect(there('canvas-comments')).toBe(true);
});

test('a panel hidden, or shown again, is so the next time too', async () => {
  await open();
  click('canvas-comments-btn');
  click('canvas-tab-design-system');
  click('canvas-right-hide');
  expect(screen.getByTestId('canvas-right-show').textContent).toContain('Show panel');
  cleanup();
  await open();
  expect(there('canvas-right')).toBe(false);
  click('canvas-right-show');
  const shown = () => screen.getByTestId('canvas-tab-design-system').getAttribute('aria-selected');
  expect(shown()).toBe('true');
  cleanup();
  await open();
  expect(shown()).toBe('true');
  // closed as any other panel, it stays closed and leaves no button
  key('Escape');
  cleanup();
  await open();
  expect(there('canvas-right')).toBe(false);
  expect(there('canvas-right-show')).toBe(false);
});

test('Recently deleted over the plane closes with a cross', async () => {
  await open();
  click('canvas-recently-deleted');
  fireEvent.click(within(screen.getByTestId('canvas-deleted-list')).getByRole('button', { name: 'Close' }));
  expect(there('canvas-deleted-list')).toBe(false);
});

test('a frame that lies under the open panel shows no bar over its neighbour', async () => {
  await open();
  plane().focus();
  key('Tab');
  expect(there('canvas-frame-bar')).toBe(true);
  await screen.findByTestId('props-frame');
  // the plane goes right until only a strip of the frame is left at the edge
  for (let i = 0; i < 3; i++) fireEvent.wheel(plane(), { deltaX: -300 });
  expect(screen.getAllByTestId('canvas-board')).toHaveLength(2);
  expect(there('canvas-frame-bar')).toBe(false);
});

test('Tab steps through the frames and then goes on, so the tools can be reached without a mouse', async () => {
  await open();
  const tab = (shiftKey = false) =>
    !fireEvent.keyDown(document.activeElement ?? document.body, { key: 'Tab', shiftKey });
  const chosen = () => screen.getByTestId('canvas-frame-bar').getAttribute('aria-label');
  expect(tab(), 'the first frame').toBe(true);
  expect(document.activeElement).toBe(plane());
  expect(chosen()).toBe('Frame Sign in');
  expect(tab(), 'the second frame').toBe(true);
  expect(chosen()).toBe('Frame Phone');
  expect(tab(), 'left to the browser after the last one').toBe(false);
  expect(tab(true)).toBe(true);
  expect(tab(true), 'and before the first one').toBe(false);
});

test('Ctrl A does not mark the words of the editor', async () => {
  await open();
  plane().focus();
  expect(fireEvent.keyDown(plane(), { key: 'a', ctrlKey: true })).toBe(false);
});

test('Escape leaves the code view first, and the canvas is still there', async () => {
  handlers['GET /canvases/cv_12345678/boards/b_aaaaaaaa/source'] = () =>
    reply({ boardId: 'b_aaaaaaaa', rev: 2, entry: 'index.html', files: [{ path: 'index.html', text: '<h1>Hi</h1>' }] });
  await open();
  frameMenu();
  key('Escape');
  key('e');
  fireEvent.click(await screen.findByTestId('source-mode-code'));
  fireEvent.change(await screen.findByTestId('canvas-source-text'), { target: { value: '<h1>Typed just now</h1>' } });
  key('Escape');
  expect(there('canvas-source-editor')).toBe(false);
  expect(there('canvas-editor')).toBe(true);
  expect(JSON.stringify({ ...localStorage }), 'kept as a draft').toContain('Typed just now');
  await wait(1500);
  expect(closed).not.toHaveBeenCalled();
});

test('after Search all pages one Escape brings back the full list, the next closes it', async () => {
  await open();
  click('canvas-tab-boards');
  click('canvas-find-btn');
  fireEvent.change(screen.getByTestId('canvas-find'), { target: { value: 'reset' } });
  const everywhere = screen.getByRole('button', { name: 'Search all pages' });
  everywhere.focus();
  fireEvent.click(everywhere);
  key('Escape');
  expect(there('canvas-find')).toBe(false);
  expect(screen.getAllByTestId('canvas-board-row')).toHaveLength(2);
  await wait(50);
  key('Escape');
  expect(there('canvas-frames-list')).toBe(false);
  expect(closed).not.toHaveBeenCalled();
});

test('a resolved comment has no pin, until it is opened from the list', async () => {
  handlers['GET /canvases/cv_12345678/threads'] = () =>
    reply([
      { ...THREAD, number: 7, status: 'resolved' },
      { ...THREAD, id: 'th_2' },
    ]);
  await open();
  expect(screen.queryByRole('button', { name: 'Comment 1' })).toBeTruthy();
  expect(screen.queryByRole('button', { name: 'Comment 7' })).toBeNull();
  click('canvas-comments-btn');
  fireEvent.click(screen.getByRole('button', { name: /^Resolved/ }));
  fireEvent.click(within(screen.getByTestId('canvas-right')).getByText('Bigger button'));
  expect(await screen.findByRole('button', { name: 'Comment 7' })).toBeTruthy();
  expect(there('canvas-thread-card')).toBe(true);
});

test('Undo takes a duplicate away again', async () => {
  const twin = { ...board('b_dddddddd', 'Sign in copy', 2800), rev: 6 };
  handlers['POST /canvases/cv_12345678/boards/b_aaaaaaaa/duplicate'] = () => {
    server = { ...server, rev: 6, doc: { ...server.doc, boards: [...server.doc.boards, twin] } };
    return reply({ board: twin, rev: 6 });
  };
  await open();
  plane().focus();
  key('Tab');
  key('d', { ctrlKey: true });
  await waitFor(() => expect(screen.getAllByTestId('canvas-board')).toHaveLength(3));
  key('z', { ctrlKey: true });
  await waitFor(() => expect(screen.getAllByTestId('canvas-board')).toHaveLength(2));
});

test('an Undo on another page says where, and Show it goes there', async () => {
  await open();
  plane().focus();
  key('Tab');
  key('ArrowRight');
  click('canvas-page-menu-btn');
  fireEvent.click(within(screen.getByTestId('canvas-page-menu')).getByText('Reset password'));
  await waitFor(() => expect(screen.getAllByTestId('canvas-board')).toHaveLength(1));
  plane().focus();
  key('z', { ctrlKey: true });
  expect(screen.getByText('Undone on “Page 1”.')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Show it' }));
  await waitFor(() => expect(screen.getAllByTestId('canvas-board')).toHaveLength(2));
});

test('the button of a message asks first when a comment was begun after the message appeared', async () => {
  await open();
  more('canvas-save-copy');
  const copy = await screen.findByRole('button', { name: 'Open the copy' });
  fireEvent.click(screen.getByRole('button', { name: 'Comment 1' }));
  fireEvent.change(within(screen.getByTestId('canvas-thread-card')).getByRole('textbox'), {
    target: { value: 'half a thought' },
  });
  fireEvent.click(copy);
  expect(await screen.findByText('Discard this comment?')).toBeTruthy();
  expect(api.openCanvas).not.toHaveBeenCalled();
  expect(closed).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: 'Keep writing' }));
  await wait(50);
  const words = document.activeElement as HTMLTextAreaElement;
  expect(words.value).toBe('half a thought');
  expect(words.selectionStart, 'typing goes on where it stopped').toBe(words.value.length);
});

test('a size over the most a frame can be is refused in words', async () => {
  await open();
  frameMenu('canvas-menu-size');
  click('canvas-menu-size-custom');
  fireEvent.change(screen.getByLabelText('Width'), { target: { value: '99999' } });
  expect(screen.getByText('The width and the height are at most 50,000.')).toBeTruthy();
  expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Change size' }).disabled).toBe(true);
});

test('a shared colour with no name is called Colour, and deleting one can be undone', async () => {
  const colour = { name: '--color-token-1', value: '#2E6F40', group: 'color' };
  const own = { rev: 1, source_canvas_id: null, tokens: [colour], shared_css: '', components: [] };
  handlers['GET /canvases/cv_12345678/design-system'] = () => reply({ ...own, local: own });
  handlers['PUT /canvases/cv_12345678/design-system'] = (_u, body) =>
    reply({ ...(body as object), rev: 2, local: { ...(body as object) } });
  const sent = () =>
    calls
      .filter((c) => c.method === 'PUT')
      .map((c) => (c.body as { tokens: { name: string; value: string }[] }).tokens.map((t) => t.name));
  await open();
  more('canvas-design-system-btn');
  const right = within(screen.getByTestId('canvas-right'));
  const remove = async () => {
    fireEvent.click(await screen.findByText('Colour 1'));
    fireEvent.click(right.getByRole('button', { name: /^Delete/ }));
  };
  await remove();
  expect(screen.queryByText('Colour 1')).toBeNull();
  // a colour added meanwhile never takes the name in the code of the one that may come back
  fireEvent.click(right.getByRole('button', { name: 'Add colour' }));
  fireEvent.click(screen.getByText('Undo'));
  expect((await screen.findAllByText('Colour 1')).length).toBeGreaterThan(0);
  expect(there('canvas-message'), 'it can be pressed once').toBe(false);
  expect(right.queryByRole('button', { name: /^Delete/ }), 'no form of another colour stays open').toBeNull();
  await wait(3000);
  const last = sent().pop() ?? [];
  expect(last).toHaveLength(2);
  expect(last).toContain('--color-token-1');
  expect(new Set(last).size).toBe(2);
});

test('a text style keeps its fields while a font name is typed', async () => {
  const text = { name: '--text-token-1', value: 'Inter', group: 'typography', label: 'Title' };
  const own = { rev: 1, source_canvas_id: null, tokens: [text], shared_css: '', components: [] };
  handlers['GET /canvases/cv_12345678/design-system'] = () => reply({ ...own, local: own });
  handlers['PUT /canvases/cv_12345678/design-system'] = (_u, body) =>
    reply({ ...(body as object), rev: 2, local: { ...(body as object) } });
  await open();
  more('canvas-design-system-btn');
  fireEvent.click(await screen.findByText('Text styles'));
  fireEvent.click(await screen.findByText('Title'));
  const font = screen.getByLabelText('Font');
  for (const value of ['E', 'Exo', 'Exo 2', 'Exo 2, serif']) {
    fireEvent.change(font, { target: { value } });
    expect(screen.getByLabelText('Font'), value).toBe(font);
  }
});

test('who may only view is not shown the shared styles they had open before', async () => {
  localStorage.setItem('kanban-canvas-right-hidden', 'kept-design');
  server = { ...CANVAS, canEdit: false, role: 'viewer' } as Canvas;
  await open();
  expect(screen.getByTestId('canvas-right').textContent).toContain('Bigger button');
});

test('the Undo of a deleted shared colour goes away with its panel', async () => {
  const colour = { name: '--color-token-1', value: '#2E6F40', group: 'color' };
  const own = { rev: 1, source_canvas_id: null, tokens: [colour], shared_css: '', components: [] };
  handlers['GET /canvases/cv_12345678/design-system'] = () => reply({ ...own, local: own });
  handlers['PUT /canvases/cv_12345678/design-system'] = (_u, body) =>
    reply({ ...(body as object), rev: 2, local: { ...(body as object) } });
  await open();
  more('canvas-design-system-btn');
  fireEvent.click(await screen.findByText('Colour 1'));
  fireEvent.click(within(screen.getByTestId('canvas-right')).getByRole('button', { name: /^Delete/ }));
  expect(screen.getByTestId('canvas-message').textContent).toContain('Deleted');
  click('canvas-comments-btn');
  expect(there('canvas-message')).toBe(false);
});

test('a canvas that could not be loaded says so and offers Try again and Close', async () => {
  handlers['GET /canvases/cv_12345678'] = () =>
    Promise.reject(Object.assign(new Error('x'), { response: { status: 500 } }));
  render(
    wrap(
      <CanvasEditor
        canvasId="cv_12345678"
        request={{ ownerKind: 'ticket', ownerId: 'KAN-1' }}
        me="user"
        onClose={closed}
      />,
    ),
  );
  expect(await screen.findByText('Could not load this canvas')).toBeTruthy();
  expect(document.activeElement?.textContent).toBe('Try again');
  expect(screen.getByRole('button', { name: 'Close' })).toBeTruthy();
});

test('the bar does not say Saved while a shared style is being saved, or after its save failed', async () => {
  const colour = { name: '--color-token-1', value: '#2E6F40', group: 'color' };
  const own = { rev: 1, source_canvas_id: null, tokens: [colour], shared_css: '', components: [] };
  handlers['GET /canvases/cv_12345678/design-system'] = () => reply({ ...own, local: own });
  let refuse: (e: unknown) => void = () => undefined;
  handlers['PUT /canvases/cv_12345678/design-system'] = () => new Promise((_ok, no) => (refuse = no));
  await open();
  more('canvas-design-system-btn');
  const bar = () => screen.getByTestId('canvas-saved').textContent;
  expect(bar()).toBe('Saved');
  fireEvent.click(await screen.findByRole('button', { name: 'Add colour' }));
  expect(bar()).toBe('Saving…');
  await wait(400);
  await act(async () => refuse({ response: { status: 500, data: {} } }));
  await waitFor(() => expect(bar()).toBe('Not saved'));
});

/** The canvas with one note of somebody's, and the box of that note opened. */
async function openNote() {
  const note = { id: 'n_11111111', page: 'p_1', x: 100, y: 100, w: 160, h: 100, text: 'Draft', color: 'yellow' };
  server = { ...CANVAS, doc: { ...DOC, notes: [{ ...note, by: 'Hoa Mai', rev: 2 }] } } as Canvas;
  await open();
  fireEvent.doubleClick(screen.getByTestId('canvas-note'));
  return screen.getByLabelText('Note text') as HTMLTextAreaElement;
}
/** Somebody else rewrites the note; the editor hears of it at its next look. */
async function theyWrite(text: string) {
  const doc = { ...server.doc, notes: server.doc.notes.map((n) => ({ ...n, text, rev: 9 })) };
  server = { ...server, rev: 9, doc };
  await wait(4500);
}
const saves = () => calls.filter((c) => c.method === 'PATCH').map((c) => c.body as Patch);

test('a note somebody else rewrote while my box was open is not written over unasked', async () => {
  const box = await openNote();
  await theyWrite('Their words');
  fireEvent.change(box, { target: { value: 'My words' } });
  fireEvent.blur(box);
  await wait(1000);
  // saved as made on the note I opened, so the server can refuse it
  expect(saves()[0].upsert?.notes).toMatchObject([{ text: 'My words', rev: 2 }]);
});

test('closing the box of a note I did not type in keeps what somebody else wrote', async () => {
  const box = await openNote();
  await theyWrite('Their words');
  fireEvent.blur(box);
  await wait(1000);
  expect(saves()).toEqual([]);
  expect(screen.getByTestId('canvas-note').textContent).toContain('Their words');
});

test('a note only I wrote in is saved as it stands', async () => {
  const box = await openNote();
  fireEvent.change(box, { target: { value: 'My words' } });
  fireEvent.blur(box);
  await wait(1000);
  expect(saves()[0].upsert?.notes).toMatchObject([{ text: 'My words', rev: 2 }]);
});

test('a frame added right after "New page" is asked for only once that page is saved', async () => {
  handlers['POST /canvases/cv_12345678/boards'] = () => reply({ board: board('b_dddddddd', 'Frame', 0) });
  await open();
  if (!there('canvas-page-add')) click('canvas-page-menu-btn');
  click('canvas-page-add');
  click('canvas-tool-board');
  click('canvas-add-empty');
  await wait(1000);
  const writes = calls.filter((c) => c.method !== 'GET').map((c) => c.method);
  expect(writes.slice(0, 2)).toEqual(['PATCH', 'POST']);
  expect(saves()[0].upsert?.pages).toHaveLength(1);
});

test('a change made just before the canvas is left is still sent', async () => {
  await open();
  if (!there('canvas-page-add')) click('canvas-page-menu-btn');
  click('canvas-page-add');
  cleanup(); // Back, before the wait to save is over
  await wait(1000);
  expect(saves()).toHaveLength(1);
  expect(saves()[0].upsert?.pages).toHaveLength(1);
});

test('a change made just before a reload is kept on this computer', async () => {
  await open();
  if (!there('canvas-page-add')) click('canvas-page-menu-btn');
  click('canvas-page-add');
  fireEvent(window, new Event('pagehide'));
  const draft = JSON.parse(localStorage.getItem('kanban-canvas-draft:cv_12345678') ?? 'null');
  expect(draft?.doc.pages).toHaveLength(3);
});

/** A server that answers like the real one for a new note: it signs it, and writes its fields in its own order. */
function signing(body?: unknown) {
  const out = save(body as Patch);
  const doc = server.doc as unknown as { notes: Record<string, unknown>[] };
  doc.notes = doc.notes.map(({ page, ...rest }) => ({ ...rest, by: rest.by || 'HM', page }));
  return reply({ ...out, doc: server.doc });
}

test('a new note whose save arrived while the page was reloading is not asked about', async () => {
  handlers['PATCH /canvases/cv_12345678'] = (_, body) => {
    signing(body);
    return new Promise(() => undefined); // the page is gone before the answer comes
  };
  await open();
  plane().focus();
  key('n');
  fireEvent.pointerDown(plane(), { button: 0, clientX: 300, clientY: 200 });
  fireEvent.pointerUp(window, { button: 0, clientX: 300, clientY: 200 });
  await wait(100);
  const box = screen.getByLabelText('Note text');
  fireEvent.change(box, { target: { value: 'ab' } });
  fireEvent.blur(box);
  await wait(1000);
  // more is typed while that save is on its way, and then the page is reloaded
  fireEvent.doubleClick(screen.getByTestId('canvas-note'));
  const again = screen.getByLabelText('Note text');
  fireEvent.change(again, { target: { value: 'abc' } });
  fireEvent.blur(again);
  fireEvent(window, new Event('pagehide'));
  const left = localStorage.getItem('kanban-canvas-draft:cv_12345678') as string;
  cleanup();
  await wait(3000);
  localStorage.setItem('kanban-canvas-draft:cv_12345678', left);
  calls.length = 0;
  handlers['PATCH /canvases/cv_12345678'] = (_, body) => reply(save(body as Patch));
  await open();
  await wait(1000);
  // the server holds "ab" under a newer revision: "abc" goes on top of it, not on the one the draft began with
  expect(saves()[0].upsert?.notes).toMatchObject([{ text: 'abc', rev: server.rev - 1 }]);
});

test('no frame is added to a page the server could not save', async () => {
  handlers['PATCH /canvases/cv_12345678'] = () => Promise.reject({ response: { status: 500, data: {} } });
  await open();
  if (!there('canvas-page-add')) click('canvas-page-menu-btn');
  click('canvas-page-add');
  click('canvas-tool-board');
  click('canvas-add-empty');
  await wait(1000);
  expect(calls.filter((c) => c.method === 'POST')).toEqual([]);
  expect(screen.getByTestId('canvas-message').textContent).toContain('This page is not saved yet');
});

test('a new note that somebody rewrote while it was away is not saved over theirs when the canvas opens', async () => {
  handlers['PATCH /canvases/cv_12345678'] = (_, body) => {
    signing(body);
    return new Promise(() => undefined);
  };
  await open();
  plane().focus();
  key('n');
  fireEvent.pointerDown(plane(), { button: 0, clientX: 300, clientY: 200 });
  fireEvent.pointerUp(window, { button: 0, clientX: 300, clientY: 200 });
  await wait(100);
  const box = screen.getByLabelText('Note text');
  fireEvent.change(box, { target: { value: 'Mine' } });
  fireEvent.blur(box);
  fireEvent(window, new Event('pagehide')); // the tab closes before the wait to save is over
  const left = localStorage.getItem('kanban-canvas-draft:cv_12345678') as string;
  cleanup();
  await wait(3000);
  server = {
    ...server,
    rev: 9,
    doc: { ...server.doc, notes: server.doc.notes.map((n) => ({ ...n, text: 'Theirs', rev: 9 })) },
  };
  localStorage.setItem('kanban-canvas-draft:cv_12345678', left);
  calls.length = 0;
  handlers['PATCH /canvases/cv_12345678'] = () => Promise.reject({ response: { status: 500, data: {} } });
  await open();
  await wait(1000);
  // sent without a revision, which the server refuses for a note it holds: the person is asked
  expect(saves()[0].upsert?.notes).toMatchObject([{ text: 'Mine' }]);
  expect(saves()[0].upsert?.notes?.[0]).not.toHaveProperty('rev');
});
