// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { workspaceFileUrl } from '../../api/tickets';
import { PreviewProvider } from './PreviewContext';
import { workspaceFileItem } from './workspaceLinks';

vi.mock('./PreviewViewer', () => ({
  default: (p: { items: { name: string; src: string }[] }) => (
    <p>
      viewer: {p.items[0].name} {p.items[0].src}
    </p>
  ),
}));

afterEach(cleanup);

const plain = '/tickets/KAN-1/workspace/file?path=notes%2Fplan%20b.md';

describe('a workspace file link written by hand (gh-428)', () => {
  it('names the file and reads it as a download, not as the preview data', () => {
    const item = workspaceFileItem(plain);
    expect(item?.name).toBe('plan b.md');
    expect(item?.src).toBe(workspaceFileUrl('KAN-1', 'notes/plan b.md', true));
  });

  it('knows the address in the desktop app, whose page is a file on a Windows drive', () => {
    expect(workspaceFileItem(plain, 'file:///C:/app/index.html')?.name).toBe('plan b.md');
  });

  it.each([
    ['a download', `${plain}&download=true`],
    ['a picture', '/tickets/KAN-1/workspace/file?path=shot.png'],
    ['another host', 'https://example.com/tickets/KAN-1/workspace/file?path=a.md'],
    ['another host without a scheme', '//example.com/tickets/KAN-1/workspace/file?path=a.md'],
    ['no file', '/tickets/KAN-1/workspace/file'],
  ])('leaves %s alone', (_, href) => {
    expect(workspaceFileItem(href)).toBeNull();
  });

  it('opens in the viewer instead of the raw answer', async () => {
    render(
      <PreviewProvider>
        <a href={plain} target="_blank">
          plan
        </a>
      </PreviewProvider>,
    );
    const followed = fireEvent.click(screen.getByRole('link'));
    expect(followed).toBe(false);
    expect(await screen.findByText(/viewer: plan b\.md/)).toBeTruthy();
  });

  it('leaves a click in an editor to place the caret', () => {
    render(
      <PreviewProvider>
        <div contentEditable="true" suppressContentEditableWarning>
          <a href={plain}>plan</a>
        </div>
      </PreviewProvider>,
    );
    fireEvent.click(screen.getByRole('link'));
    expect(screen.queryByText(/viewer:/)).toBeNull();
  });
});
