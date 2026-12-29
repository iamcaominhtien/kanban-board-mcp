// @vitest-environment jsdom
/**
 * Every state `design/detail/states.json` names for the gallery and arranging is opened as the kit page opens it, and
 * its words are looked for. A state added to the design without a way to open it fails the first test.
 */
import { act, cleanup, render } from '@testing-library/react';
import camelcaseKeys from 'camelcase-keys';
import { createElement } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import HomeApp from '../HomeApp';
import sample from '../kit/designSnapshot.json';
import { GALLERY_SCENES } from '../kit/galleryStates';

const get = vi.hoisted(() => vi.fn());
vi.mock('../../api/client', () => ({ client: { get } }));
vi.mock('../../hooks/useBackendStatus', () => ({ useBackendStatus: () => ({ status: 'ready' }) }));

// the UI's own CI job checks out ui/ alone: there the design folder is absent and only the check against it cannot run
const found = import.meta.glob<{ id: string; words: string }[]>('../../../../design/detail/states.json', {
  eager: true,
  import: 'default',
});
const design = Object.values(found)[0]?.filter((row) => row.id.startsWith('gallery.'));

beforeEach(() => {
  vi.useFakeTimers({ now: Date.parse(sample.at) });
  window.innerWidth = 1600;
  window.innerHeight = 1000;
  const data = camelcaseKeys(sample, { deep: true });
  get.mockImplementation(() => Promise.resolve({ status: 200, data, headers: {} }));
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  localStorage.clear();
});

/** What the page says, with the words of its fields. */
function words(root: HTMLElement): string {
  const fields = [...root.querySelectorAll('input')].map((i) => `${i.value} ${i.placeholder}`);
  return [root.textContent, ...fields].join(' ');
}

describe.skipIf(!design)('the states of the gallery and of arranging', () => {
  it('can each be opened', () => {
    expect(Object.keys(GALLERY_SCENES).sort()).toEqual(design!.map((row) => row.id).sort());
  });

  it.each(design ?? [])('$id shows its words and stores nothing', async (row) => {
    const scene = GALLERY_SCENES[row.id];
    const { container } = render(createElement(HomeApp, { movement: 'still', sample: true, scene }));
    await act(() => vi.advanceTimersByTimeAsync(0));
    const said = words(container);
    expect(row.words.split(' | ').filter((word) => !said.includes(word))).toEqual([]);
    expect(localStorage.getItem('kb.home.v1')).toBeNull();
  });
});
