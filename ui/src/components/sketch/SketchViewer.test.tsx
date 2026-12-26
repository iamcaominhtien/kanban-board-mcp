// @vitest-environment jsdom
import { render } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { SketchViewer } from './SketchViewer';

describe('SketchViewer', () => {
  it('gives the focus back to what opened it', () => {
    const opener = document.createElement('button');
    document.body.append(opener);
    opener.focus();
    const view = render(<SketchViewer sketch={{ id: 'sk_0a1b2c3d', title: 'Card' }} onClose={vi.fn()} />);
    expect(document.activeElement).not.toBe(opener);
    view.unmount();
    expect(document.activeElement).toBe(opener);
    opener.remove();
  });
});
