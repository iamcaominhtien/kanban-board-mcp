// @vitest-environment jsdom
import { act, renderHook, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { CanvasDesignSystem, DesignComponent } from '../../../api/canvases';
import { copyMarkup } from '../edit/components';
import type { Frames } from './library';
import { useLibrary } from './useLibrary';

const api = vi.hoisted(() => ({ ds: null as unknown, conflict: false }));
vi.mock('../../../api/canvases', () => ({
  fetchDesignSystem: async () => api.ds,
  saveDesignSystem: async (_id: string, body: object) => {
    if (api.conflict) {
      api.conflict = false;
      throw { status: 409, code: 'design_system_changed' };
    }
    api.ds = { ...(api.ds as object), ...body, rev: (api.ds as { rev: number }).rev + 1 };
    return api.ds;
  },
  fetchBoardSource: async () => ({ files: [], entry: '' }),
  canvasFailure: (e: { status?: number; code?: string }) => ({ status: e.status, code: e.code }),
}));

const component: DesignComponent = {
  tag: 'ds-card',
  name: 'Card',
  description: '',
  html: '<div style="padding: 8px"><p data-kb-part="0"><slot>Hello</slot></p></div>',
  css: '/*kb*/',
  props: [],
  slots: [],
};
const copy = (words: string) => copyMarkup(component).replace('Hello', words);

let page = '';
const say = vi.fn();
const frames: Frames = {
  canvasId: 'c',
  boards: () => [{ id: 'b', name: 'Home', kind: 'html', content: { rev: 1 } } as never],
  store: () =>
    ({
      get: () => ({ entry: 'index.html', text: page, saver: { claim: async () => {} } }),
      text: () => page,
      load: async () => ({ entry: 'index.html', text: page, saver: { claim: async () => {} } }),
      set: (_id: string, text: string) => void (page = text),
      flush: async () => true,
      leave: async () => {},
    }) as never,
  inside: () => null,
  busy: () => false,
  redraw: () => {},
  settle: () => {},
};

function setup() {
  const client = new QueryClient();
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
  return renderHook(() => useLibrary('c', { frames, record: () => {}, say, undo: () => {}, shown: () => {} }), {
    wrapper,
  });
}

/** "Update copies" while somebody else has just saved, the question closed without an answer. */
async function putOff(result: ReturnType<typeof setup>['result']) {
  api.conflict = true;
  let asking!: Promise<void>;
  act(() => void (asking = result.current.updateCopies('ds-card', null)));
  await waitFor(() => expect(result.current.fought).not.toBeNull());
  await act(async () => {
    result.current.fought!.answer('later');
    await asking;
  });
}

/** Any later save of the shared styles asks again; the answer is "Keep mine". */
async function saveAgain(result: ReturnType<typeof setup>['result']) {
  const ds = api.ds as CanvasDesignSystem;
  await act(async () => {
    await result.current.commit(ds, { ...ds, shared_css: 'p {}' });
  });
  await waitFor(() => expect(result.current.fought).not.toBeNull());
  expect(result.current.fought!.about).toBe('Card');
  await act(async () => result.current.fought!.answer('mine'));
}

describe('“Update copies” put off', () => {
  beforeEach(() => {
    say.mockClear();
    api.conflict = false;
    api.ds = { rev: 1, source_canvas_id: null, tokens: [], shared_css: '', components: [component] };
    page = `<body>${copy('One')}${copy('Two')}</body>`;
  });

  it('says it will be asked again, is remembered until then, and names what was left', async () => {
    const { result } = setup();
    await putOff(result);
    expect(say).toHaveBeenCalledWith(expect.stringContaining('You are asked again the next time you change them.'));
    expect(result.current.putOff()).toBe('Card');

    page = page.replace('padding: 8px', 'padding: 3px');
    await saveAgain(result);
    await waitFor(() =>
      expect(say).toHaveBeenCalledWith(
        expect.stringContaining('1 left as it is: changed or added since you asked. See “Home”.'),
        expect.anything(),
      ),
    );
    expect(page).toContain('padding: 3px');
    expect(result.current.putOff()).toBeNull();
  });

  it('does not write over a copy that was edited to read like another', async () => {
    page = `<body>${copy('One')}${copy('Two').replace('padding: 8px', 'padding: 5px')}</body>`;
    const { result } = setup();
    await putOff(result);

    // the first copy is now, letter for letter, the second
    page = `<body>${copy('Two').replace('padding: 8px', 'padding: 5px')}${copy('Two').replace('padding: 8px', 'padding: 5px')}</body>`;
    await saveAgain(result);
    await waitFor(() => expect(say).toHaveBeenCalledWith(expect.stringContaining('2 left'), expect.anything()));
    expect(page.match(/padding: 5px/g)).toHaveLength(2);
  });
});
