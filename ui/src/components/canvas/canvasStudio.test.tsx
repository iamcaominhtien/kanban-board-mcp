// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { inlineBoard } from './sourcePreview';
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
