// @vitest-environment jsdom
/** The question to Board AI on its way to the app, and the widgets an address asks Home to show. */
import { cleanup, render } from '@testing-library/react';
import { act } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { HomeBoardAi } from '../components/assist/HomeBoardAi';
import { emitAppCommand } from '../utils/appCommands';
import { addressOf, takeAsked } from './actions';
import { placesAsked } from './places';

const assist = vi.hoisted(() => ({ ask: vi.fn(), projectId: 'p1' }));
vi.mock('../components/assist/AssistContext', () => ({ useAssist: () => ({ ...assist }) }));

beforeEach(() => {
  vi.useFakeTimers();
  vi.clearAllMocks();
  window.localStorage.clear();
  assist.projectId = 'p1';
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

const opened = (address: string) => takeAsked(new URL(address, 'http://localhost/'));

describe('a question to Board AI in a new tab', () => {
  const action = { command: 'ask-board-ai', project: 'p1', text: 'What is stuck?' } as const;

  it('is not in the address, and is sent once', () => {
    const address = addressOf(action);
    expect(address).not.toContain('stuck');
    expect(opened(address)).toEqual(action);
    expect(opened(address)).toEqual({ command: 'open-board-ai', project: 'p1' });
  });

  it('cannot be made by an address somebody wrote', () => {
    expect(opened('?proj=p1&ask=What+is+stuck%3F')).toEqual({ command: 'open-board-ai', project: 'p1' });
    expect(opened(addressOf({ command: 'open-board-ai', project: 'p1' }))).toEqual({
      command: 'open-board-ai',
      project: 'p1',
    });
  });

  it('waits until the app shows that project', () => {
    const view = render(<HomeBoardAi />);
    act(() => emitAppCommand({ command: 'home-board-ai', project: 'p2', text: 'Hi' }));
    act(() => vi.runAllTimers());
    expect(assist.ask).not.toHaveBeenCalled();
    assist.projectId = 'p2';
    view.rerender(<HomeBoardAi />);
    act(() => vi.runAllTimers());
    expect(assist.ask.mock.calls).toEqual([[{ scope: 'project', text: 'Hi', fresh: true }]]);
  });

  it('only opens the panel when there is no question', () => {
    render(<HomeBoardAi />);
    act(() => emitAppCommand({ command: 'home-board-ai', project: 'p1' }));
    act(() => vi.runAllTimers());
    expect(assist.ask.mock.calls).toEqual([[undefined]]);
  });
});

describe('the widgets an address asks for', () => {
  it('are packed from the left, two rows high; unknown sizes and what finds no room are left out', () => {
    expect(placesAsked('?home=1', 12, 2)).toBeNull();
    expect(placesAsked('?widgets=away:2x1,ticket:9x9,at_work:2x2,release:6x1', 6, 2)).toEqual([
      { id: 'away', size: '2x1', col: 0, row: 0 },
      { id: 'at_work', size: '2x2', col: 2, row: 0 },
    ]);
  });
});

describe('the preview shelf', () => {
  it('draws only what the registry has, each once', () => {
    const places = placesAsked('?widgets=release:6x1,release:6x1,release:1x1,nothing:2x1,next_up:2x1', 16, 3);
    expect(places?.map((p) => `${p.id}:${p.size}`)).toEqual(['release:6x1', 'next_up:2x1']);
  });
});
