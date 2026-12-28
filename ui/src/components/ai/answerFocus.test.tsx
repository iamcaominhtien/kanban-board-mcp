// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { useRef } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { requestAnswerFocus, useAnswerFocus } from './answerFocus';

function Card() {
  const ref = useRef<HTMLDivElement>(null);
  useAnswerFocus('KAN-1', ref);
  return (
    <div ref={ref}>
      <button type="button">Fold</button>
      <button type="button" data-option="yes">
        Yes
      </button>
      <input aria-label="Own answer" />
    </div>
  );
}

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('“Answer” on a notice', () => {
  it('puts the focus on the first choice of the card', () => {
    // jsdom lays nothing out: say the card is drawn
    vi.spyOn(HTMLElement.prototype, 'getClientRects').mockReturnValue([{}] as unknown as DOMRectList);
    HTMLElement.prototype.scrollIntoView = vi.fn();
    fireEvent.keyDown(document.body, { key: 'Tab' }); // a person at the keyboard
    render(<Card />);
    act(() => requestAnswerFocus('KAN-1'));
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Yes' }));
  });
});
