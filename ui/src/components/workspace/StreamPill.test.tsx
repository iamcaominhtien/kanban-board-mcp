// @vitest-environment jsdom
import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { StreamPill } from './StreamPill';

const name = 'Trợ lý Antigravity của Nguyễn Thị Phương Thảo ở dự án';

vi.mock('../Toast', () => ({ useToast: () => ({ push: () => {} }) }));
vi.mock('../../api/commentStreams', () => ({
  useCommentStream: () => ({
    data: { mode: 'batch', pendingCount: 0, subscribers: [{ id: 's1', agentName: name, status: 'working' }] },
    refresh: () => {},
  }),
}));

describe('StreamPill', () => {
  it('cuts a long AI name, keeps its status in sight and the whole name in the tooltip', () => {
    render(<StreamPill targetKind="doc" targetId="p1" />);

    const pill = screen.getByTestId('stream-toggle-btn');
    expect(pill.textContent).toContain('Trợ lý Antigravity của Nguy… · Working');
    expect(pill.textContent).not.toContain(name);
    expect(pill.getAttribute('title')).toContain(name);
  });
});
