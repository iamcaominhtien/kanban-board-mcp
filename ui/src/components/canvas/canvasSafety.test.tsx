// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import type { Canvas, CanvasBoard, CanvasDoc } from '../../api/canvases';
import { ToastProvider } from '../Toast';
import { CanvasContext, type CanvasApi } from './CanvasContext';
import { CanvasEditor } from './CanvasEditor';
import { HistoryPanel } from './HistoryPanel';
import { SourceEditor } from './SourceEditor';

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
const reject = (status: number, detail: Record<string, unknown>) =>
  Promise.reject({ response: { status, data: { detail } } });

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
const patches = () => calls.filter((c) => c.method === 'PATCH').map((c) => c.body as Patch);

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
  handlers = {};
  server = CANVAS;
  localStorage.clear();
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

/** The Undo of the message (the top bar has one of its own). */
const messageUndo = () => within(screen.getByTestId('canvas-message')).getByRole('button', { name: 'Undo' });

async function open() {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  render(
    wrap(
      <CanvasEditor
        canvasId="cv_12345678"
        request={{ ownerKind: 'ticket', ownerId: 'KAN-1' }}
        me="user"
        onClose={() => undefined}
      />,
    ),
  );
  await screen.findByTestId('canvas-editor');
  await waitFor(() => expect(screen.getAllByTestId('canvas-board')).toHaveLength(2));
  // the frames can be drawn before the key handler of that render is in place
  await act(async () => {});
  const plane = screen.getByTestId('canvas-plane');
  const key = (k: string, ctrlKey = false) => fireEvent.keyDown(plane, { key: k, ctrlKey });
  return { plane, key };
}

test('deleting a frame says what left with it; Ctrl Z after 5 s brings it back with its arrow', async () => {
  const { key } = await open();
  key('Tab');
  key('Delete');
  expect(screen.getByTestId('canvas-message').textContent).toContain(
    'Deleted “Sign in”, with its comments and arrows.',
  );
  await wait(1000);
  expect(patches()[0].remove).toEqual(['b_aaaaaaaa', 'a_11111111']);
  await wait(5000);
  calls.length = 0;
  key('z', true);
  await wait(1000);
  const sent = patches()[0].upsert!;
  // named again without a revision: the server still has the content
  expect(sent.boards[0]).toMatchObject({ id: 'b_aaaaaaaa' });
  expect(sent.boards[0]).not.toHaveProperty('rev', 2);
  expect((sent.boards[0] as { rev?: number }).rev).toBeUndefined();
  expect(sent.arrows[0]).toMatchObject({ id: 'a_11111111' });
  expect(screen.getAllByTestId('canvas-board')).toHaveLength(2);
});

test('the Undo of the message takes back that delete, and the message leaves after 6 s', async () => {
  const { key } = await open();
  key('Tab');
  key('Delete');
  fireEvent.click(messageUndo());
  expect(screen.getAllByTestId('canvas-board')).toHaveLength(2);
  expect(screen.queryByTestId('canvas-message')).toBeNull();
  key('Tab');
  key('Delete');
  await wait(6100);
  expect(screen.queryByTestId('canvas-message')).toBeNull();
});

test('a page is deleted only after the question, and its message offers Undo', async () => {
  await open();
  const askDelete = () => {
    if (!screen.queryByTestId('canvas-page-menu')) fireEvent.click(screen.getByTestId('canvas-page-menu-btn'));
    fireEvent.contextMenu(within(screen.getByTestId('canvas-page-menu')).getByText('Reset password'));
    fireEvent.click(screen.getByTestId('canvas-page-delete'));
  };
  askDelete();
  const ask = screen.getByTestId('canvas-delete-page');
  expect(ask.textContent).toContain('Delete the page “Reset password”?');
  expect(ask.textContent).toContain('Its 1 frame, its notes and comments leave the canvas with it.');
  expect(ask.textContent).toContain('You can bring the whole page back from Recently deleted.');
  expect(document.activeElement?.textContent).toBe('Cancel');
  fireEvent.keyDown(window, { key: 'Escape' });
  expect(screen.queryByTestId('canvas-delete-page')).toBeNull();

  askDelete();
  fireEvent.click(screen.getByRole('button', { name: 'Delete page' }));
  expect(screen.getByTestId('canvas-message').textContent).toContain(
    'Deleted the page “Reset password” and its frame.',
  );
  await wait(1000);
  expect(patches()[0].remove).toEqual(['p_2', 'b_cccccccc']);
});

test('"Recently deleted" lists what is gone and brings it back', async () => {
  const entry = { id: 'd_1', kind: 'board', itemId: 'b_dddddddd', name: 'Wrong password', by: 'user', frames: 0 };
  let list = [{ ...entry, at: new Date().toISOString() }];
  handlers['GET /canvases/cv_12345678/deleted'] = () => reply(list);
  handlers['POST /canvases/cv_12345678/deleted/d_1/restore'] = () => {
    list = [];
    server = {
      ...server,
      rev: 6,
      doc: { ...DOC, boards: [...DOC.boards, board('b_dddddddd', 'Wrong password', 2800)] },
    };
    return reply({ rev: 6, kind: 'board', itemId: 'b_dddddddd', name: 'Wrong password', restored: ['b_dddddddd'] });
  };
  await open();
  await wait(1300); // the number is read a moment after the canvas is drawn
  await waitFor(() =>
    expect(screen.getByTestId('canvas-recently-deleted').getAttribute('aria-label')).toBe('Recently deleted, 1'),
  );
  fireEvent.click(screen.getByTestId('canvas-recently-deleted'));
  const row = await screen.findByTestId('canvas-deleted-entry');
  expect(row.textContent).toContain('Wrong password');
  expect(row.textContent).toContain('You · just now');
  fireEvent.click(screen.getByRole('button', { name: 'Bring back' }));
  await screen.findByText(/Nothing has been deleted/);
  await waitFor(() =>
    expect(screen.getByTestId('canvas-message').textContent).toContain('Brought back “Wrong password”.'),
  );
  expect(screen.getAllByTestId('canvas-board')).toHaveLength(3);
  // taken back while the list is still open: it is listed again
  list = [{ ...entry, id: 'd_2', at: new Date().toISOString() }];
  fireEvent.click(within(screen.getByTestId('canvas-message')).getByText('Undo'));
  await wait(3000);
  expect((await screen.findByTestId('canvas-deleted-entry')).textContent).toContain('Wrong password');
});

test('the open "Recently deleted" list is read once, not again on every render of the editor', async () => {
  const at = new Date().toISOString();
  const entry = { id: 'd_1', kind: 'board', itemId: 'b_dddddddd', name: 'Wrong password', by: 'user', frames: 0, at };
  handlers['GET /canvases/cv_12345678/deleted'] = () => reply([entry]);
  await open();
  await wait(1300);
  fireEvent.click(screen.getByTestId('canvas-recently-deleted'));
  await screen.findByTestId('canvas-deleted-entry');
  await wait(1000);
  calls.length = 0;
  await wait(3000);
  expect(calls.filter((c) => c.url === '/canvases/cv_12345678/deleted')).toHaveLength(0);
});

test('the message about a change that never reached the server goes once it has', async () => {
  const kept = 'kanban-canvas-hand:cv_12345678:b_aaaaaaaa';
  const page = (text: string) => [{ path: 'index.html', text }];
  localStorage.setItem(kept, JSON.stringify({ rev: 2, entry: 'index.html', files: page('<p>mine</p>') }));
  handlers['GET /canvases/cv_12345678/boards/b_aaaaaaaa/source'] = () =>
    reply({ boardId: 'b_aaaaaaaa', rev: 2, entry: 'index.html', files: page('<p>old</p>') });
  const { key } = await open();
  const said = () => screen.queryByTestId('canvas-message')?.textContent ?? '';
  await wait(1000);
  await waitFor(() => expect(said()).toContain('Changes to “Sign in” were not saved.'));
  localStorage.removeItem(kept); // the save went through
  key('Tab');
  await act(async () => {});
  expect(said()).not.toContain('were not saved');
});

test('undo of a step on a frame somebody else changed asks first, and "Keep their change" leaves it', async () => {
  const { key } = await open();
  key('Tab');
  key('ArrowRight');
  await wait(1000);
  server = {
    ...server,
    rev: 9,
    doc: {
      ...server.doc,
      boards: server.doc.boards.map((b) => (b.id === 'b_aaaaaaaa' ? { ...b, name: 'Theirs', rev: 9 } : b)),
    },
  };
  await wait(5000);
  calls.length = 0;
  key('z', true);
  const ask = screen.getByTestId('canvas-undo-ask');
  expect(ask.textContent).toContain('Hoa Mai changed “Theirs” after your step');
  expect(ask.textContent).toContain('only what your step changed goes back. Their change stays.');
  expect(document.activeElement?.textContent).toBe('Keep their change');
  fireEvent.click(screen.getByRole('button', { name: 'Keep their change' }));
  await wait(1500);
  expect(patches()).toHaveLength(0);
});

test('Present right after a change saves it first', async () => {
  const { key } = await open();
  let savedWhenShown = -1;
  vi.mocked(api.present).mockImplementation(() => void (savedWhenShown = patches().length));
  calls.length = 0;
  key('Tab');
  key('ArrowRight');
  // at once, before the save's own delay is over
  key('p');
  await wait(100);
  expect(savedWhenShown).toBe(1);
});

test('a delete the server refuses because the frame is held puts it back and says so', async () => {
  const { key } = await open();
  handlers['PATCH /canvases/cv_12345678'] = (_u, body) =>
    (body as Patch).remove?.length
      ? reject(423, { code: 'board_locked', message: 'Ada is editing a frame you are removing.' })
      : reply(save(body as Patch));
  key('Tab');
  key('Delete');
  await wait(1000);
  await wait(1500);
  expect(screen.getAllByTestId('canvas-board')).toHaveLength(2);
  // the message of the refusal took the place of "Deleted ...", so nothing says that it is gone
  expect(screen.getByTestId('canvas-message').textContent).toContain(
    'Someone is editing a frame. Try again when they finish.',
  );
  expect(screen.queryByText(/Deleted “/)).toBeNull();
});

test('a source editor left alone lets its frame go and keeps the text', async () => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  handlers['GET /canvases/cv_12345678/boards/b_aaaaaaaa/source'] = () =>
    reply({ boardId: 'b_aaaaaaaa', rev: 2, entry: 'index.html', files: [{ path: 'index.html', text: '<h1>a</h1>' }] });
  sourceEditor();
  await typeInSource('<h1>kept</h1>', 'a</h1>');
  calls.length = 0;
  await wait(621_000);
  expect(calls.some((c) => c.method === 'DELETE' && c.url.endsWith('/lock'))).toBe(true);
  expect((screen.getByTestId('canvas-source-text') as HTMLTextAreaElement).value).toBe('<h1>kept</h1>');
  expect(screen.getByTestId('canvas-source-notice').textContent).toContain('Your text is still here.');
});

test('a frame somebody else took while the person was away keeps the text on screen', async () => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  handlers['GET /canvases/cv_12345678/boards/b_aaaaaaaa/source'] = () =>
    reply({ boardId: 'b_aaaaaaaa', rev: 2, entry: 'index.html', files: [{ path: 'index.html', text: '<h1>a</h1>' }] });
  sourceEditor();
  await typeInSource('<h1>mine</h1>', 'a</h1>');
  await wait(621_000);
  handlers['POST /canvases/cv_12345678/boards/b_aaaaaaaa/lock'] = () =>
    reject(423, { code: 'board_locked', message: 'Ada is editing this.', holder: 'Ada' });
  fireEvent.click(screen.getByTestId('canvas-source-save'));
  await screen.findByRole('button', { name: 'Save as new frame' });
  expect(screen.getByRole('button', { name: 'Copy my source' })).toBeTruthy();
});

test('a save refused over an arrow to something just removed drops the arrow and goes through', async () => {
  const { key } = await open();
  key('Tab');
  key('Delete');
  await wait(1000);
  // somebody else removes the other end before this editor looks again
  server = {
    ...server,
    rev: server.rev + 1,
    doc: { ...server.doc, boards: server.doc.boards.filter((b) => b.id !== 'b_bbbbbbbb') },
  };
  handlers['PATCH /canvases/cv_12345678'] = (_u, body) =>
    (body as Patch).upsert?.arrows?.length
      ? reject(422, { code: 'invalid_canvas', message: 'An arrow joins two different frames or notes.' })
      : reply(save(body as Patch));
  calls.length = 0;
  key('z', true);
  await wait(3000);
  await wait(2000); // the second try is scheduled once the first answer is drawn
  const sent = patches();
  expect(sent.length).toBeGreaterThan(1);
  expect(sent[sent.length - 1].upsert?.arrows).toBeUndefined();
  expect(server.doc.boards.map((b) => b.id)).toContain('b_aaaaaaaa');
  expect(screen.queryByText(/An arrow joins/)).toBeNull();
});

test('a save refused because another tab saved first asks which one to keep, and overwrites nothing by itself', async () => {
  const source = (text: string, rev: number) => ({
    boardId: 'b_aaaaaaaa',
    rev,
    entry: 'index.html',
    files: [{ path: 'index.html', text }],
  });
  let theirs = source('<h1>start</h1>', 2);
  handlers['GET /canvases/cv_12345678/boards/b_aaaaaaaa/source'] = () => reply(theirs);
  handlers['PUT /canvases/cv_12345678/boards/b_aaaaaaaa/content'] = (_u, body) => {
    const base = (body as { baseContentRev: number }).baseContentRev;
    if (base !== theirs.rev)
      return reject(409, { code: 'board_conflict', message: 'user saved a newer version', latest_author: 'user' });
    return reply({ board: { ...DOC.boards[0], content: { ...DOC.boards[0].content!, rev: base + 1 } }, rev: base + 1 });
  };
  const saved = vi.fn();
  render(
    wrap(
      <SourceEditor
        canvasId="cv_12345678"
        canvasTitle="Login redesign"
        board={DOC.boards[0]}
        me="user"
        onClose={() => undefined}
        onSaved={saved}
      />,
    ),
  );
  fireEvent.click(await screen.findByTestId('source-mode-code'));
  const area = (await screen.findByTestId('canvas-source-text')) as HTMLTextAreaElement;
  await waitFor(() => expect(area.value).toContain('start'));
  fireEvent.change(area, { target: { value: '<h1>mine</h1>' } });
  await screen.findByTestId('canvas-locked-for-you');
  theirs = source('<h1>other tab</h1>', 3);
  fireEvent.click(screen.getByTestId('canvas-source-save'));
  const ask = await screen.findByTestId('canvas-two-tabs');
  expect(ask.textContent).toContain('You also changed this in another tab');
  expect(ask.textContent).toContain('from History, which brings back the whole canvas as it was.');
  expect(saved).not.toHaveBeenCalled();
  // Escape decides later; nothing is written
  calls.length = 0;
  fireEvent.keyDown(window, { key: 'Escape' });
  expect(screen.getByTestId('canvas-choose-later').textContent).toContain('Kept on this computer');
  expect(calls.filter((c) => c.method === 'PUT')).toHaveLength(0);
  fireEvent.click(screen.getByRole('button', { name: 'Choose now' }));
  fireEvent.click(screen.getByRole('button', { name: 'Keep this one' }));
  await waitFor(() => expect(saved).toHaveBeenCalled());
  const order = calls.filter((c) => c.method !== 'GET').map((c) => `${c.method} ${c.url.split('/').pop()}`);
  expect(order.indexOf('POST versions')).toBeLessThan(order.indexOf('PUT content'));
});

const sourceEditor = (onSaved = () => undefined as void) =>
  render(
    wrap(
      <SourceEditor
        canvasId="cv_12345678"
        canvasTitle="Login redesign"
        board={DOC.boards[0]}
        me="user"
        onClose={() => undefined}
        onSaved={onSaved}
      />,
    ),
  );
const typeInSource = async (value: string, shows: string) => {
  fireEvent.click(await screen.findByTestId('source-mode-code'));
  const area = (await screen.findByTestId('canvas-source-text')) as HTMLTextAreaElement;
  await waitFor(() => expect(area.value).toContain(shows));
  fireEvent.change(area, { target: { value } });
  await screen.findByTestId('canvas-locked-for-you');
};

test('the first save of an empty frame still says which revision it started from', async () => {
  handlers['GET /canvases/cv_12345678/boards/b_aaaaaaaa/source'] = () =>
    reply({ boardId: 'b_aaaaaaaa', rev: null, entry: 'index.html', files: [] });
  handlers['PUT /canvases/cv_12345678/boards/b_aaaaaaaa/content'] = () => reply({ board: DOC.boards[0], rev: 6 });
  sourceEditor();
  await typeInSource('<h1>first</h1>', 'New frame');
  calls.length = 0;
  fireEvent.click(screen.getByTestId('canvas-source-save'));
  await waitFor(() => expect(calls.some((c) => c.method === 'PUT')).toBe(true));
  // 0, not nothing: a second tab that saved first is then noticed
  expect(calls.find((c) => c.method === 'PUT')?.body).toMatchObject({ baseContentRev: 0 });
});

test('text typed before the frame changed is offered, not thrown away', async () => {
  const key = 'kanban-canvas-source:cv_12345678:b_aaaaaaaa';
  const draft = { rev: 2, entry: 'index.html', files: [{ path: 'index.html', text: '<h1>typed</h1>' }] };
  localStorage.setItem(key, JSON.stringify(draft));
  handlers['GET /canvases/cv_12345678/boards/b_aaaaaaaa/source'] = () =>
    reply({
      boardId: 'b_aaaaaaaa',
      rev: 3,
      entry: 'index.html',
      files: [{ path: 'index.html', text: '<h1>new</h1>' }],
    });
  sourceEditor();
  const ask = await screen.findByTestId('canvas-stale-draft');
  expect(ask.textContent).toContain('You have text here that was never saved');
  // past the moment a draft would be written
  await new Promise((done) => setTimeout(done, 900));
  expect(localStorage.getItem(key)).toBe(JSON.stringify(draft));
  fireEvent.click(screen.getByRole('button', { name: 'Use what I typed' }));
  fireEvent.click(await screen.findByTestId('source-mode-code'));
  expect(((await screen.findByTestId('canvas-source-text')) as HTMLTextAreaElement).value).toBe('<h1>typed</h1>');
});

test('restoring a version while somebody edits a frame says who, and changes nothing', async () => {
  const version = (n: number) => ({
    version: n,
    reason: 'done',
    author: 'user',
    createdAt: new Date().toISOString(),
    changes: {},
    summary: '',
  });
  handlers['GET /canvases/cv_12345678/versions'] = () => reply([version(5), version(4)]);
  handlers['POST /canvases/cv_12345678/versions/4/restore'] = () =>
    reject(423, {
      code: 'board_locked',
      message: 'Someone is editing a frame. Try again when they finish.',
      locks: [{ board_id: 'b_aaaaaaaa', holder: 'Hoa Mai' }],
    });
  const restored = vi.fn();
  render(
    wrap(
      <HistoryPanel
        canvasId="cv_12345678"
        canEdit
        version={4}
        onVersion={() => undefined}
        say={() => () => undefined}
        hideMessage={() => undefined}
        onRestored={restored}
        frameName={() => 'Wrong password'}
      />,
    ),
  );
  fireEvent.click(await screen.findByTestId('canvas-restore'));
  expect(calls.some((c) => c.method === 'POST')).toBe(false); // it asks first
  fireEvent.click(screen.getByRole('button', { name: 'Restore' }));
  const ask = await screen.findByTestId('canvas-restore-held');
  expect(ask.textContent).toContain('Cannot restore version 4 now');
  expect(ask.textContent).toContain('Someone is editing a frame. Try again when they finish.');
  expect(ask.textContent).toContain('Nothing was changed. Hoa Mai is editing “Wrong password”.');
  expect(restored).not.toHaveBeenCalled();
});

// ---- earlier versions of one frame, and AI changes --------------------------------------------------------

const BOARD = '/canvases/cv_12345678/boards/b_aaaaaaaa';
const line = (rev: number, kind: string, by: string, ai = false, changes = 1) => ({
  rev,
  kind,
  why: kind === 'added' ? 'add' : 'edit',
  by,
  ai,
  at: '2026-03-02T10:18:00+00:00',
  from: '2026-03-02T10:02:00+00:00',
  changes,
  entry: 'index.html',
});
const earlier = (entries: unknown[]) => reply({ boardId: 'b_aaaaaaaa', contentRev: 2, entries });
const LINES = [line(2, 'now', 'AI', true), line(1, 'edits', 'user', false, 14), line(0, 'edits', 'Hoa Mai')];
const restored = () => reply({ board: { ...DOC.boards[0], content: { ...DOC.boards[0].content!, rev: 7 } }, rev: 6 });
const posts = () => calls.filter((c) => c.method === 'POST');

async function openEarlier() {
  const view = await open();
  view.key('Tab');
  fireEvent.click(await screen.findByTestId('canvas-board-menu-btn'));
  fireEvent.click(screen.getByTestId('canvas-menu-earlier'));
  await screen.findByTestId('canvas-earlier');
  return view;
}
const rows = () => screen.getAllByTestId('canvas-earlier-row');
const bringButton = () => screen.getByRole<HTMLButtonElement>('button', { name: 'Bring back this version' });

test('earlier versions: the list, the choice with the arrow keys, bringing one back and its Undo', async () => {
  handlers[`GET ${BOARD}/earlier`] = () => earlier(LINES);
  handlers[`POST ${BOARD}/earlier/1/restore`] = restored;
  handlers[`POST ${BOARD}/earlier/2/restore`] = restored;
  handlers[`GET ${BOARD}/source`] = () =>
    reply({ boardId: 'b_aaaaaaaa', rev: 7, entry: 'index.html', files: [{ path: 'index.html', text: '<p>a</p>' }] });
  await openEarlier();
  await waitFor(() => expect(rows()).toHaveLength(3));
  expect(rows().map((r) => r.querySelector('b')?.textContent)).toEqual(['Now', 'Your edits', "Hoa Mai's edits"]);
  expect(rows()[1].textContent).toContain('14 changes');
  expect(rows()[2].textContent).not.toContain('changes');
  // the newest earlier one is picked; the current one cannot be brought back
  expect(rows()[1].getAttribute('aria-selected')).toBe('true');
  expect(screen.getByTestId('canvas-earlier-preview').dataset.rev).toBe('1');
  fireEvent.keyDown(window, { key: 'ArrowUp' });
  expect(rows()[0].getAttribute('aria-selected')).toBe('true');
  expect(bringButton().disabled).toBe(true);
  fireEvent.keyDown(window, { key: 'ArrowDown' });
  fireEvent.click(bringButton());
  await waitFor(() => expect(screen.queryByTestId('canvas-earlier')).toBeNull());
  expect(posts()[0]).toMatchObject({ url: `${BOARD}/earlier/1/restore`, body: { baseContentRev: 2 } });
  const message = await screen.findByTestId('canvas-message');
  expect(message.textContent).toContain('Brought back “Your edits” in “Sign in”. No other frame changed.');
  fireEvent.click(messageUndo());
  await waitFor(() => expect(posts()).toHaveLength(2));
  expect(posts()[1]).toMatchObject({ url: `${BOARD}/earlier/2/restore`, body: { baseContentRev: 7 } });
});

test('earlier versions: Ctrl+Z takes back what was brought back, and Ctrl+Shift+Z brings it again', async () => {
  handlers[`GET ${BOARD}/earlier`] = () => earlier(LINES);
  handlers[`POST ${BOARD}/earlier/1/restore`] = restored;
  handlers[`POST ${BOARD}/earlier/2/restore`] = restored;
  handlers[`POST ${BOARD}/earlier/7/restore`] = restored;
  let page = '<p>a</p>';
  handlers[`GET ${BOARD}/source`] = () =>
    reply({ boardId: 'b_aaaaaaaa', rev: 7, entry: 'index.html', files: [{ path: 'index.html', text: page }] });
  const view = await openEarlier();
  await waitFor(() => expect(rows()).toHaveLength(3));
  fireEvent.click(bringButton());
  await screen.findByTestId('canvas-message');
  view.key('z', true);
  await waitFor(() => expect(posts()).toHaveLength(2));
  expect(posts()[1].url).toBe(`${BOARD}/earlier/2/restore`);
  fireEvent.keyDown(view.plane, { key: 'z', ctrlKey: true, shiftKey: true });
  await waitFor(() => expect(posts()).toHaveLength(3));
  expect(posts()[2].url).toBe(`${BOARD}/earlier/7/restore`);
  // somebody else wrote the frame since: Undo leaves their work and says so
  page = '<p>theirs</p>';
  view.key('z', true);
  await waitFor(() => expect(screen.getByTestId('canvas-message').textContent).toContain('was changed since'));
  expect(posts()).toHaveLength(3);
});

test('earlier versions: refused while somebody else edits, and the list stays', async () => {
  handlers[`GET ${BOARD}/earlier`] = () => earlier(LINES);
  handlers[`POST ${BOARD}/earlier/1/restore`] = () =>
    reject(423, { code: 'board_locked', message: 'held', holder: 'Hoa Mai' });
  await openEarlier();
  await waitFor(() => expect(rows()).toHaveLength(3));
  fireEvent.click(bringButton());
  expect((await screen.findByRole('alert')).textContent).toBe(
    'Hoa Mai is editing this frame. Try again when they finish.',
  );
  expect(screen.getByTestId('canvas-earlier')).toBeTruthy();
  fireEvent.keyDown(window, { key: 'Escape' });
  expect(screen.queryByTestId('canvas-earlier')).toBeNull();
});

test('earlier versions: could not load, try again, and a frame that was never changed', async () => {
  let fails = true;
  handlers[`GET ${BOARD}/earlier`] = () =>
    fails ? reject(500, { code: 'boom', message: 'boom' }) : earlier([line(2, 'now', 'user')]);
  await openEarlier();
  expect((await screen.findByTestId('canvas-earlier')).textContent).toContain(
    'Could not load the earlier versions. Nothing was changed.',
  );
  fails = false;
  fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
  await waitFor(() =>
    expect(screen.getByTestId('canvas-earlier').textContent).toContain(
      'No earlier versions yet. One is kept each time this frame is changed.',
    ),
  );
  expect(screen.queryByRole('button', { name: 'Bring back this version' })).toBeNull();
  expect(screen.getByTestId('canvas-earlier').textContent).not.toContain('if you bring it back');
});

test('earlier versions: a frame deleted while the list is open', async () => {
  handlers[`GET ${BOARD}/earlier`] = () => earlier(LINES);
  await openEarlier();
  await waitFor(() => expect(rows()).toHaveLength(3));
  server = { ...server, rev: server.rev + 1, doc: { ...DOC, boards: DOC.boards.slice(1), arrows: [] } };
  await wait(4100);
  expect(screen.getByRole('alert').textContent).toContain(
    'This frame was deleted. Bring it back from Recently deleted first.',
  );
});

const marked = () => {
  server = {
    ...CANVAS,
    doc: { ...DOC, boards: [{ ...DOC.boards[0], aiChanged: { beforeRev: 1 } }, ...DOC.boards.slice(1)] },
  };
};
const deletes = () => calls.filter((c) => c.method === 'DELETE').map((c) => c.url);
const DISMISS = `${BOARD}/ai-notice?before_rev=1`;

test('AI changed a frame: the notice, and Dismiss takes it away', async () => {
  marked();
  handlers[`DELETE ${DISMISS}`] = () => {
    server = { ...CANVAS, rev: CANVAS.rev + 1 };
    return reply({ board: DOC.boards[0], rev: server.rev });
  };
  await open();
  expect(screen.getByTestId('canvas-ai-notice').textContent).toContain('AI changed this frame');
  fireEvent.click(screen.getByRole('button', { name: 'Dismiss' }));
  await waitFor(() => expect(screen.queryByTestId('canvas-ai-notice')).toBeNull());
  expect(deletes()).toEqual([DISMISS]);
});

test('AI changed a frame: seeing the earlier one and bringing my version back', async () => {
  marked();
  handlers[`GET ${BOARD}/earlier`] = () => earlier(LINES);
  handlers[`POST ${BOARD}/earlier/1/restore`] = restored;
  await open();
  fireEvent.click(screen.getByRole('button', { name: 'See the earlier one' }));
  const dialog = await screen.findByTestId('canvas-ai-changes');
  await waitFor(() => expect(dialog.textContent).toContain('Your version'));
  expect(dialog.textContent).toContain('Changed by AI, ');
  const mine = screen.getByRole('button', { name: 'Bring back my version' });
  await waitFor(() => expect(document.activeElement).toBe(mine));
  fireEvent.click(mine);
  await waitFor(() => expect(screen.queryByTestId('canvas-ai-changes')).toBeNull());
  expect(posts()[0]).toMatchObject({ url: `${BOARD}/earlier/1/restore`, body: { baseContentRev: 2 } });
});

test('AI changed a frame: closing the comparison keeps the notice; "Keep what is here now" ends it', async () => {
  marked();
  handlers[`GET ${BOARD}/earlier`] = () => earlier(LINES);
  const view = await open();
  fireEvent.click(screen.getByRole('button', { name: 'See the earlier one' }));
  await screen.findByTestId('canvas-ai-changes');
  view.key('Escape');
  await waitFor(() => expect(screen.queryByTestId('canvas-ai-changes')).toBeNull());
  expect(screen.getByTestId('canvas-ai-notice')).toBeTruthy();
  expect(deletes()).toEqual([]);
  fireEvent.click(screen.getByRole('button', { name: 'See the earlier one' }));
  fireEvent.click(await screen.findByRole('button', { name: 'All earlier versions' }));
  expect(await screen.findByTestId('canvas-earlier')).toBeTruthy();
  expect(deletes()).toEqual([]);
  view.key('Escape');
  fireEvent.click(screen.getByRole('button', { name: 'See the earlier one' }));
  fireEvent.click(await screen.findByRole('button', { name: 'Keep what is here now' }));
  expect(screen.queryByTestId('canvas-ai-changes')).toBeNull();
  expect(deletes()).toEqual([DISMISS]);
});

test('AI changed a frame: when the two versions cannot be read, the list opens and the notice stays', async () => {
  marked();
  handlers[`GET ${BOARD}/earlier`] = () => reject(500, { code: 'boom', message: 'boom' });
  await open();
  fireEvent.click(screen.getByRole('button', { name: 'See the earlier one' }));
  expect(await screen.findByTestId('canvas-earlier')).toBeTruthy();
  expect(screen.queryByTestId('canvas-ai-changes')).toBeNull();
  expect(deletes()).toEqual([]);
});

test('the code view opens only after what was changed by hand has reached the server', async () => {
  const file = (text: string) => ({ path: 'index.html', text });
  localStorage.setItem(
    'kanban-canvas-hand:cv_12345678:b_aaaaaaaa',
    JSON.stringify({ rev: 2, entry: 'index.html', files: [file('<body><p>by hand</p></body>')] }),
  );
  handlers[`GET ${BOARD}/source`] = () =>
    reply({ boardId: 'b_aaaaaaaa', rev: 2, entry: 'index.html', files: [file('<body><p>old</p></body>')] });
  handlers[`PUT ${BOARD}/content`] = restored;
  const view = await open();
  view.key('Tab');
  fireEvent.click(await screen.findByTestId('canvas-board-menu-btn'));
  fireEvent.click(screen.getByTestId('canvas-menu-code'));
  await screen.findByTestId('canvas-source-editor');
  const saved = calls.find((c) => c.url === `${BOARD}/content`);
  expect(JSON.stringify(saved?.body)).toContain('by hand');
});
