// @vitest-environment jsdom
import { act, cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ToastProvider } from '../Toast';
import { useSketch } from './SketchContext';
import { SketchProvider } from './SketchProvider';

const closers: ((r: unknown) => void)[] = [];
vi.mock('./SketchEditor', () => ({
  SketchEditor: (p: { onClose: (r: unknown) => void }) => {
    closers.push(p.onClose);
    return <div />;
  },
}));
vi.mock('./draftStore', async (original) => ({
  ...(await original<typeof import('./draftStore')>()),
  listDrafts: () => Promise.resolve([]),
}));

afterEach(cleanup);

describe('one drawing at a time (gh-428)', () => {
  it('a late answer of an editor that was left does not close the next one', async () => {
    let api!: ReturnType<typeof useSketch>;
    const Grab = () => {
      api = useSketch();
      return null;
    };
    render(
      <ToastProvider>
        <SketchProvider>
          <Grab />
        </SketchProvider>
      </ToastProvider>,
    );
    const request = { ownerKind: 'ticket' as const, ownerId: 'KAN-1' };
    const second = vi.fn();
    await act(async () => void api.openSketch({ ...request, sketchId: 'sk_0000000a' }));
    const lateSave = closers[closers.length - 1];
    act(() => lateSave(null)); // left with Esc
    await act(async () => void api.openSketch({ ...request, sketchId: 'sk_0000000b' }).then(second));
    await act(async () => lateSave({ id: 'sk_0000000a' })); // the first save answers now
    expect(second).not.toHaveBeenCalled();
    await act(async () => closers[closers.length - 1](null));
    expect(second).toHaveBeenCalledWith(null);
  });
});
