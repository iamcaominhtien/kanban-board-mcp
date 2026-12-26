// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import { forgetDrafts, hasDraft, useDraft } from './useDraft';

afterEach(forgetDrafts);

it('shows the same text in every field of a place, and leaves alone what was changed since it was sent', () => {
  const a = renderHook(() => useDraft('k', 'start')).result;
  const b = renderHook(() => useDraft('k', 'start')).result;
  act(() => a.current[1]('one'));
  expect(b.current[0]).toBe('one');
  act(() => b.current[1]('two'));
  act(() => a.current[2]('one'));
  expect(a.current[0]).toBe('two');
  act(() => a.current[2]('two'));
  expect([a.current[0], hasDraft('k')]).toEqual(['start', false]);
  act(() => a.current[1](''));
  expect([b.current[0], hasDraft('k')]).toEqual(['', true]);
});
