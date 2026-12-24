// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, test, vi } from 'vitest';
import { InsertPanel } from './InsertPanel';

afterEach(cleanup);
const setup = () => {
  const on = { onPoint: vi.fn(), onPick: vi.fn(), onDrag: vi.fn(), onDrop: vi.fn(), onClose: vi.fn() };
  render(<InsertPanel components={[]} foot="Goes after: Text" at={{ left: 8, top: 8, maxHeight: 500 }} {...on} />);
  const field = screen.getByTestId<HTMLInputElement>('canvas-insert-search');
  return { ...on, field, type: (value: string) => fireEvent.change(field, { target: { value } }) };
};
const tiles = () => screen.getAllByRole('button').map((b) => b.textContent);

test('lists everything in three groups, with the search ready and the place below', () => {
  const { field } = setup();
  expect(screen.getAllByRole('heading').map((h) => h.textContent)).toEqual(['Layout', 'Content', 'Form', 'Components']);
  expect(tiles()).toHaveLength(15);
  expect(document.activeElement).toBe(field);
  expect(screen.getByTestId('canvas-insert-foot').textContent).toBe('Goes after: Text');
});

test('Enter inserts the best match, which is shown before, and nothing when there is none', () => {
  const { field, type, onPick, onPoint } = setup();
  type('in');
  expect(tiles()).toEqual(['Line', 'Link', 'Input']);
  const ready = () => screen.getAllByRole('button').flatMap((b) => (b.dataset.ready ? [b.textContent] : []));
  expect(ready()).toEqual(['Input']);
  expect(onPoint).toHaveBeenLastCalledWith('input');
  expect(screen.getByRole('status').textContent).toBe('3 found. Enter adds Input.');
  fireEvent.blur(field);
  expect(ready()).toEqual([]);
  fireEvent.focus(field);
  fireEvent.keyDown(field, { key: 'Enter' });
  expect(onPick.mock.calls).toEqual([['input']]);
  type('chart');
  expect(screen.getAllByRole('status')[0].textContent).toBe(
    'Nothing is called “chart”. Try “text”, “button” or “image”.',
  );
  fireEvent.keyDown(field, { key: 'Enter' });
  expect(onPick).toHaveBeenCalledTimes(1);
});

test('Escape empties the search first, then closes', () => {
  const { field, type, onClose } = setup();
  type('in');
  fireEvent.keyDown(field, { key: 'Escape' });
  expect(field.value).toBe('');
  expect(onClose).not.toHaveBeenCalled();
  fireEvent.keyDown(field, { key: 'Escape' });
  expect(onClose).toHaveBeenCalledTimes(1);
});

test('a press anywhere else closes it, and the closer is told which press it was', () => {
  const { field, onClose } = setup();
  fireEvent.pointerDown(field);
  expect(onClose).not.toHaveBeenCalled();
  fireEvent.pointerDown(document.body);
  expect(onClose).toHaveBeenCalledTimes(1);
  expect(onClose.mock.calls[0][0]).toBeInstanceOf(Event);
});

test('an entry is dragged out, dropped once, and Escape lets go of it', () => {
  const { onDrag, onDrop, onPick, onClose } = setup();
  const tile = screen.getByTestId('canvas-insert-checkbox');
  const at = (x: number) => ({ pointerId: 1, button: 0, clientX: x, clientY: 10 });
  const pull = () => {
    fireEvent.pointerDown(tile, at(10));
    fireEvent.pointerMove(window, at(12));
    expect(screen.queryByTestId('canvas-insert-chip')).toBeNull();
    fireEvent.pointerMove(window, at(200));
    expect(screen.getByTestId('canvas-insert-chip').textContent).toBe('Checkbox');
  };
  pull();
  expect(onDrag).toHaveBeenCalledWith('checkbox', expect.objectContaining({ clientX: 200 }));
  fireEvent.pointerUp(window, at(200));
  fireEvent.click(tile);
  expect(onDrop.mock.calls).toEqual([['checkbox', expect.objectContaining({ clientX: 200 })]]);
  expect(onPick).not.toHaveBeenCalled();
  pull();
  fireEvent.keyDown(window, { key: 'Escape' });
  expect(onDrop).toHaveBeenLastCalledWith('checkbox', null);
  expect(onClose).not.toHaveBeenCalled();
  expect(screen.queryByTestId('canvas-insert-chip')).toBeNull();
});
