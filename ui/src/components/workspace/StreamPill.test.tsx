// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { StreamPill } from './StreamPill';

const name = 'Trợ lý Antigravity của Nguyễn Thị Phương Thảo ở dự án';

const stream = vi.hoisted(() => ({ data: {} as Record<string, unknown>, success: vi.fn() }));
vi.mock('../Toast', () => ({ useToast: () => ({ success: stream.success, error: vi.fn() }) }));
vi.mock('../../api/commentStreams', () => ({
  useCommentStream: () => ({ data: stream.data, refresh: () => {} }),
  flushCommentStream: async () => ({ delivered: 2, subscribers: 1 }),
  setCommentStreamMode: async () => ({}),
  disconnectStreamSubscriber: async () => ({}),
  streamSubscribeSnippet: () => '',
}));

const ai = (more: object) => ({ id: 's1', agentName: 'Claude', status: 'listening', waiting: true, ...more });

describe('StreamPill', () => {
  afterEach(cleanup);
  beforeEach(() => {
    stream.success.mockReset();
    stream.data = { mode: 'batch', pendingCount: 0, subscribers: [ai({})] };
  });

  it('cuts a long AI name, keeps its status in sight and the whole name in the tooltip', () => {
    stream.data = { mode: 'batch', pendingCount: 0, subscribers: [ai({ agentName: name, status: 'working' })] };
    render(<StreamPill targetKind="doc" targetId="p1" />);

    const pill = screen.getByTestId('stream-toggle-btn');
    expect(pill.textContent).toContain('Trợ lý Antigravity của Nguy… · Working');
    expect(pill.textContent).not.toContain(name);
    expect(pill.getAttribute('title')).toContain(name);
  });

  it('says sent only when an AI has a call open', async () => {
    stream.data = { mode: 'batch', pendingCount: 2, subscribers: [ai({})] };
    render(<StreamPill targetKind="doc" targetId="p1" />);
    fireEvent.click(screen.getByTestId('stream-send-btn'));
    await waitFor(() => expect(stream.success).toHaveBeenCalledWith('Sent 2 comments to AI', undefined));
  });

  it('says queued when no AI is reading', async () => {
    stream.data = { mode: 'batch', pendingCount: 2, subscribers: [ai({ waiting: false, status: 'working' })] };
    render(<StreamPill targetKind="doc" targetId="p1" />);
    fireEvent.click(screen.getByTestId('stream-send-btn'));
    await waitFor(() =>
      expect(stream.success).toHaveBeenCalledWith(
        'Queued 2 comments for the AI',
        'It gets them when it listens again.',
      ),
    );
  });

  it('offers Send in realtime too, and counts what waits with no AI', () => {
    stream.data = { mode: 'realtime', pendingCount: 1, subscribers: [ai({})] };
    const { unmount } = render(<StreamPill targetKind="doc" targetId="p1" />);
    expect(screen.getByTestId('stream-send-btn').textContent).toBe('Send 1 to AI');
    unmount();

    stream.data = { mode: 'batch', pendingCount: 3, subscribers: [] };
    render(<StreamPill targetKind="doc" targetId="p1" />);
    expect(screen.getByTestId('stream-toggle-btn').textContent).toBe('AI Stream · 3 waiting');
  });

  it('shows what an AI was sent and has not read', () => {
    stream.data = { mode: 'realtime', pendingCount: 0, subscribers: [ai({ waiting: false, queuedCount: 2 })] };
    const { unmount } = render(<StreamPill targetKind="doc" targetId="p1" />);
    expect(screen.getByTestId('stream-unread').textContent).toBe('2 not read yet');
    expect(screen.getByTestId('stream-toggle-btn').textContent).toContain('Claude · Not listening');
    unmount();

    stream.data = { mode: 'realtime', pendingCount: 0, subscribers: [ai({ waiting: true, queuedCount: 1 })] };
    render(<StreamPill targetKind="doc" targetId="p1" />);
    expect(screen.queryByTestId('stream-unread')).toBeNull();
  });
});
