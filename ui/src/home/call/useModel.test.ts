// @vitest-environment jsdom
import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import type { Given } from './model';
import { useModel } from './useModel';

const STORE = 'kb.home.call.later';
const nothing: Given = { open: [] } as unknown as Given;

afterEach(() => {
  cleanup();
  localStorage.clear();
});

describe('what was put off, on a screen whose turn the calls are not', () => {
  it('is left as it is, and taken up when the calls come to this screen', async () => {
    const later = { q1: { due: Date.now() + 60_000, waved: false } };
    localStorage.setItem(STORE, JSON.stringify(later));
    const page = renderHook(({ given, elsewhere }) => useModel(given, true, elsewhere), {
      initialProps: { given: nothing, elsewhere: true },
    });
    await act(async () => {});
    expect(JSON.parse(localStorage.getItem(STORE)!)).toEqual(later);
    const open = { open: [{ id: 'q1', dueAt: null }] } as unknown as Given;
    await act(async () => page.rerender({ given: open, elsewhere: false }));
    expect(page.result.current.model.later.q1).toBeTruthy();
  });
});
