// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { inlineBoard } from './sourcePreview';
import { PageMenu } from './PageMenu';
import { DeviceFrame, ViewportControls, defaultViewportFor, effectiveViewportDims } from './ViewportControls';

afterEach(cleanup);

describe('sourcePreview dirtyPaths & Design System injection', () => {
  it('keeps unmodified runtime scripts external and injects Design System tags', () => {
    const html =
      '<!doctype html><html><head><script src="./_runtime/react.js"></script></head><body><x-dc></x-dc></body></html>';
    const out = inlineBoard(
      'index.html',
      { 'index.html': html, '_runtime/react.js': 'window.React = {};' },
      {},
      '/canvases/cv_11111111/boards/b_11111111/r/1/',
      {
        dirtyPaths: new Set(['index.html']),
        designSystem: {
          cssUrl: 'http://127.0.0.1:10001/canvases/cv_11111111/design-system.css?v=2',
          jsUrl: 'http://127.0.0.1:10001/canvases/cv_11111111/design-system.js?v=2',
        },
      },
    );
    expect(out).toContain('<script src="./_runtime/react.js"></script>');
    expect(out).toContain('<base href="');
    expect(out).toContain('design-system.css?v=2');
    expect(out).toContain('design-system.js?v=2');
  });
});

describe('PageMenu', () => {
  it('shows search input when >= 6 pages and filters Vietnamese page names', () => {
    const pages = [
      { id: 'p_1', name: 'Nền tảng (Foundation)', rev: 1 },
      { id: 'p_2', name: 'Thành phần', rev: 1 },
      { id: 'p_3', name: 'Màn chính', rev: 1 },
      { id: 'p_4', name: 'Cài đặt', rev: 1 },
      { id: 'p_5', name: 'Báo cáo', rev: 1 },
      { id: 'p_6', name: 'Tài liệu', rev: 1 },
    ];
    const onSelect = vi.fn();
    render(
      <PageMenu
        pages={pages}
        boards={[]}
        pageId="p_1"
        canEdit
        direction="up"
        testIdPrefix="canvas"
        onSelect={onSelect}
        onDelete={vi.fn()}
      />,
    );
    fireEvent.click(screen.getByTestId('canvas-page-menu-btn'));
    const search = screen.getByTestId('canvas-page-search');
    fireEvent.change(search, { target: { value: 'Cài đặt' } });
    expect(screen.getByText('Cài đặt')).toBeTruthy();
    expect(screen.queryByText('Báo cáo')).toBeNull();
  });

  it('disables delete button when only one page exists', () => {
    render(
      <PageMenu
        pages={[{ id: 'p_only', name: 'Page 1', rev: 1 }]}
        boards={[]}
        pageId="p_only"
        canEdit
        direction="up"
        testIdPrefix="canvas"
        onSelect={vi.fn()}
        onDelete={vi.fn()}
      />,
    );
    fireEvent.click(screen.getByTestId('canvas-page-menu-btn'));
    const delBtn = screen.getByTestId('canvas-page-delete-p_only') as HTMLButtonElement;
    expect(delBtn.disabled).toBe(true);
  });
});

describe('ViewportControls & DeviceFrame', () => {
  it('validates invalid 0x0 custom dimensions and rotates phone orientation', () => {
    const onChange = vi.fn();
    const state = defaultViewportFor(390);
    render(<ViewportControls value={state} onChange={onChange} />);

    fireEvent.click(screen.getByTestId('viewport-rotate-btn'));
    expect(onChange).toHaveBeenCalledWith(expect.objectContaining({ rotated: true }));
    expect(effectiveViewportDims({ ...state, rotated: true })).toEqual({ w: 844, h: 390 });

    fireEvent.click(screen.getByTestId('viewport-presets-btn'));
    fireEvent.change(screen.getByTestId('viewport-custom-w'), { target: { value: '0' } });
    fireEvent.change(screen.getByTestId('viewport-custom-h'), { target: { value: '0' } });
    fireEvent.click(screen.getByTestId('viewport-custom-apply'));
    expect(screen.getByTestId('viewport-custom-error')).toBeTruthy();
  });

  it('renders phone mockup frame when showFrame is true', () => {
    render(
      <DeviceFrame category="phone" showFrame title="Mobile">
        <div>Inner</div>
      </DeviceFrame>,
    );
    expect(screen.getByTestId('device-frame-phone')).toBeTruthy();
  });
});
