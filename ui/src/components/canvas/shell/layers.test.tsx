// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, test, vi } from 'vitest';
import type { PartsApi, PartsView } from '../edit/parts';
import { KeysDialog } from './KeysDialog';
import { LayersTree } from './LayersTree';
import { sayKeys } from './sayKeys';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const doc = new DOMParser().parseFromString(
  '<body data-kb-id="1"><h1 data-kb-id="2">Tiêu đề</h1><form data-kb-id="3" data-kb-name="Form"><input data-kb-id="4" placeholder="Email"><button data-kb-id="5" data-kb-hidden="" data-kb-locked="">Đăng nhập</button></form></body>',
  'text/html',
);
const el = (n: number) => doc.querySelector<HTMLElement>(`[data-kb-id="${n}"]`)!;
const api = () =>
  ({
    select: vi.fn(),
    point: vi.fn(),
    rename: vi.fn(),
    hide: vi.fn(),
    lock: vi.fn(),
    why: vi.fn(),
  }) as unknown as PartsApi;
const show = (view: PartsView | null, more: Partial<Parameters<typeof LayersTree>[0]> = {}) => {
  const ways = { onRenaming: vi.fn(), onOpen: vi.fn(), onMenu: vi.fn() };
  render(<LayersTree view={view} still={null} frameName="Sign in" renaming={null} {...ways} {...more} />);
  return ways;
};
const viewOf = (sel: HTMLElement[], a = api()): PartsView => ({
  boardId: 'b',
  doc,
  sel,
  hover: null,
  fight: null,
  turn: 0,
  api: a,
});
const rows = () => screen.getAllByTestId('layer-row');

test('no frame, and an empty one, say so', () => {
  show(null, { frameName: null });
  expect(screen.getByText('Select a frame to see what is in it.')).toBeTruthy();
  cleanup();
  show(null, { still: new DOMParser().parseFromString('<body></body>', 'text/html') });
  expect(screen.getByText('This frame is empty. Use Insert to add something.')).toBeTruthy();
});

test('a click selects, Ctrl adds, Shift takes the ones between', () => {
  const a = api();
  show(viewOf([el(2)], a));
  expect(rows().map((r) => r.getAttribute('aria-label'))).toEqual([
    'Screen',
    'Tiêu đề, Text',
    'Form, Container',
    'Email, Input',
    'Đăng nhập, Button, hidden, locked',
  ]);
  fireEvent.click(rows()[3]);
  expect(a.select).toHaveBeenLastCalledWith([el(4)], true);
  fireEvent.click(rows()[3], { ctrlKey: true });
  expect(a.select).toHaveBeenLastCalledWith([el(2), el(4)]);
  fireEvent.click(rows()[4], { shiftKey: true });
  // the form is taken whole, so what it holds is not named again
  expect(a.select).toHaveBeenLastCalledWith([el(2), el(3)]);
});

test('Hide and Lock change what they show; a frame that is not open is opened by a click', () => {
  const a = api();
  show(viewOf([], a));
  fireEvent.click(screen.getByRole('button', { name: 'Show Đăng nhập' }));
  expect(a.hide).toHaveBeenCalledWith([el(5)], false);
  fireEvent.click(screen.getByRole('button', { name: 'Lock Form' }));
  expect(a.lock).toHaveBeenCalledWith([el(3)], true);
  cleanup();
  const { onOpen } = show(null, { still: doc });
  fireEvent.click(rows()[2]);
  expect(onOpen).toHaveBeenCalledWith(3);
  expect(screen.queryAllByTestId('layer-hide')).toHaveLength(0);
});

test('a name is typed over; Escape keeps the old one, and the arrows move in the tree', () => {
  const a = api();
  const { onRenaming } = show(viewOf([el(3)], a), { renaming: el(3) });
  const field = screen.getByLabelText('Name of the layer');
  fireEvent.change(field, { target: { value: 'Khung' } });
  fireEvent.keyDown(field, { key: 'Escape' });
  expect(onRenaming).toHaveBeenCalledWith(null);
  expect(a.rename).not.toHaveBeenCalled();
  cleanup();
  show(viewOf([el(3)], a), { renaming: el(3) });
  fireEvent.change(screen.getByLabelText('Name of the layer'), { target: { value: 'Khung' } });
  fireEvent.keyDown(screen.getByLabelText('Name of the layer'), { key: 'Enter' });
  expect(a.rename).toHaveBeenCalledWith(el(3), 'Khung');
  cleanup();
  show(viewOf([el(3)], a));
  rows()[2].focus();
  fireEvent.keyDown(rows()[2], { key: 'ArrowLeft' });
  expect(rows()).toHaveLength(3);
  fireEvent.keyDown(rows()[2], { key: 'ArrowUp' });
  expect(document.activeElement).toBe(rows()[1]);
});

test('shortcuts are named as on the keyboard, and only those the person can use are listed', () => {
  expect(sayKeys('Ctrl Shift G')).toBe('Ctrl Shift G');
  vi.stubGlobal('navigator', { platform: 'MacIntel', userAgent: '' });
  expect(sayKeys('Ctrl Shift G / Alt A')).toBe('⌘ Shift G / ⌥ A');
  vi.unstubAllGlobals();
  render(<KeysDialog canEdit canComment onClose={() => undefined} />);
  expect(screen.getByText('Group / ungroup')).toBeTruthy();
  cleanup();
  render(<KeysDialog canEdit={false} canComment={false} onClose={() => undefined} />);
  expect(screen.queryByText('Changing')).toBeNull();
  expect(screen.getByText('Fit everything')).toBeTruthy();
});

test('Delete and the shortcuts are about the row the keys are on', () => {
  const a = api();
  show(viewOf([el(2)], a));
  fireEvent.keyDown(rows()[1], { key: 'Delete' });
  expect(a.select).not.toHaveBeenCalled();
  fireEvent.keyDown(rows()[1], { key: 'ArrowDown' });
  fireEvent.keyDown(rows()[2], { key: 'Delete' });
  expect(a.select).toHaveBeenLastCalledWith([el(3)]);
  fireEvent.keyDown(rows()[3], { key: 'd', ctrlKey: true });
  expect(a.select).toHaveBeenLastCalledWith([el(4)]);
  // undo is about the last step, not about a row
  fireEvent.keyDown(rows()[4], { key: 'z', ctrlKey: true });
  expect(a.select).toHaveBeenCalledTimes(2);
});
