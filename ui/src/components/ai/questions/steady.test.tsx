// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { useRef } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { giveFocus, STEADY_MS, useFocusOnShow, useSteady } from './steady';

const sent = vi.fn();
/** Where the choice stands on the screen; jsdom lays nothing out. */
let top = 0;

function Card() {
  const ref = useRef<HTMLElement>(null);
  const steady = useSteady(ref);
  return (
    <div data-testid="page">
      <article ref={ref} data-question="q1" {...steady}>
        <button type="button" data-option="yes" onClick={sent}>
          Yes
        </button>
        <input aria-label="Own answer" onKeyDown={(e) => e.key === 'Enter' && sent()} />
        <button type="button">Fold</button>
      </article>
    </div>
  );
}

const yes = () => screen.getByRole('button', { name: 'Yes' });
const wait = (ms: number) => act(() => vi.advanceTimersByTime(ms));
/** A click of the mouse; one without `detail` is a key. */
const click = () => {
  fireEvent.pointerDown(yes());
  fireEvent.click(yes(), { detail: 1 });
};

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'performance'] });
  sent.mockClear();
  top = 100;
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(() => new DOMRect(20, top, 300, 59));
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('a click on a choice', () => {
  it('counts when the choice has stood still', () => {
    render(<Card />);
    wait(STEADY_MS + 100);
    click();
    expect(sent).toHaveBeenCalledTimes(1);
  });

  it('does not count just after the choice appeared or moved under the pointer', () => {
    render(<Card />);
    click();
    expect(sent).not.toHaveBeenCalled();
    wait(2000);
    top = 145;
    click();
    wait(300);
    click();
    expect(sent).not.toHaveBeenCalled();
    wait(STEADY_MS);
    click();
    expect(sent).toHaveBeenCalledTimes(1);
  });

  it('counts right after the person scrolled', () => {
    render(<Card />);
    wait(2000);
    top = 40;
    screen.getByTestId('page').scrollTop = 60;
    click();
    expect(sent).toHaveBeenCalledTimes(1);
  });

  it('does not count when what lay over the choice went away under the pointer', () => {
    render(<Card />);
    wait(2000);
    const page = screen.getByTestId('page');
    const at = { clientX: 50, clientY: 120 };
    const second = () => {
      fireEvent.pointerOver(yes(), { ...at, relatedTarget: page });
      click();
    };
    fireEvent(page, new MouseEvent('pointerdown', { ...at, bubbles: true }));
    second();
    expect(sent).not.toHaveBeenCalled();
    // the pointer goes to the choice: that is aimed
    wait(STEADY_MS);
    fireEvent(page, new MouseEvent('pointermove', { clientX: 300, clientY: 400, bubbles: true }));
    second();
    expect(sent).toHaveBeenCalledTimes(1);
  });

  it('counts for each tap of a finger in the same place, but not for the second of a double tap', () => {
    render(<Card />);
    wait(2000);
    const tap = () => {
      for (const name of ['pointerover', 'pointerdown']) {
        const event = new MouseEvent(name, { clientX: 50, clientY: 120, bubbles: true });
        fireEvent(yes(), Object.assign(event, { pointerType: 'touch' }));
      }
      fireEvent.click(yes(), { detail: 1 });
    };
    tap();
    wait(2000);
    tap();
    expect(sent).toHaveBeenCalledTimes(2);
    wait(200);
    tap();
    expect(sent).toHaveBeenCalledTimes(2);
  });

  it('leaves no focus on the choice when it did not count: a space would send it', () => {
    render(<Card />);
    act(() => yes().focus());
    click();
    expect(sent).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(screen.getByRole('article'));
  });

  it.each(['before', 'after'])('takes the focus off a choice that a press gave it %s it ended', async (order) => {
    render(<Card />);
    const scrolls = vi.spyOn(HTMLElement.prototype, 'focus');
    wait(2000);
    fireEvent.pointerDown(yes());
    if (order === 'after') {
      wait(1000);
      fireEvent.pointerUp(document.body);
    }
    act(() => yes().focus());
    await act(() => new Promise((done) => window.setTimeout(done, 5)));
    expect(document.activeElement).toBe(screen.getByRole('article'));
    expect(scrolls).toHaveBeenLastCalledWith({ preventScroll: true });
    // the Tab key goes there on purpose
    fireEvent.keyDown(document.body, { key: 'Tab' });
    act(() => yes().focus());
    await act(() => new Promise((done) => window.setTimeout(done, 5)));
    expect(document.activeElement).toBe(yes());
  });

  it('counts when the button went down on it in time', () => {
    render(<Card />);
    wait(2000);
    fireEvent.pointerDown(yes());
    top = 104.5;
    fireEvent.click(yes(), { detail: 1 });
    expect(sent).toHaveBeenCalledTimes(1);
  });
});

describe('a key', () => {
  it('presses the choice the person went to at once', () => {
    render(<Card />);
    act(() => yes().focus());
    fireEvent.click(yes());
    expect(sent).toHaveBeenCalledTimes(1);
  });

  it('does not press what was given the focus a moment ago', () => {
    render(<Card />);
    act(() => giveFocus(yes()));
    fireEvent.click(yes());
    act(() => giveFocus(screen.getByLabelText('Own answer')));
    fireEvent.keyDown(screen.getByLabelText('Own answer'), { key: 'Enter' });
    expect(sent).not.toHaveBeenCalled();
    wait(STEADY_MS);
    fireEvent.click(yes());
    fireEvent.keyDown(screen.getByLabelText('Own answer'), { key: 'Enter' });
    expect(sent).toHaveBeenCalledTimes(2);
  });

  it('that is held down presses nothing again', () => {
    render(<Card />);
    // `false`: the browser is told not to press the button
    expect(fireEvent.keyDown(yes(), { key: 'Enter', repeat: true })).toBe(false);
    expect(fireEvent.keyDown(yes(), { key: 'Enter' })).toBe(true);
    fireEvent.keyDown(screen.getByLabelText('Own answer'), { key: 'Enter', repeat: true });
    expect(sent).not.toHaveBeenCalled();
  });
});

describe('the focus a control takes when it appears', () => {
  function Undo() {
    const ref = useRef<HTMLButtonElement>(null);
    useFocusOnShow(ref, true);
    return (
      <article>
        <button ref={ref} type="button">
          Undo
        </button>
      </article>
    );
  }

  it('is not taken from a field in which the person types', () => {
    const page = (undo: boolean) => (
      <>
        <input aria-label="Elsewhere" />
        {undo && <Undo />}
      </>
    );
    const { rerender } = render(page(false));
    act(() => screen.getByLabelText('Elsewhere').focus());
    rerender(page(true));
    expect(document.activeElement).toBe(screen.getByLabelText('Elsewhere'));
    rerender(page(false));
    act(() => screen.getByLabelText('Elsewhere').blur());
    rerender(page(true));
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Undo' }));
  });
});
