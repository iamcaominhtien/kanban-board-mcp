// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Idea } from '../../types/idea';
import { AiSave, suggestedPath } from './AiSave';

const post = vi.hoisted(() => vi.fn());
vi.mock('../../api/client', () => ({ client: { post, get: vi.fn() }, apiSecretOf: () => null }));

afterEach(() => {
  cleanup();
  post.mockReset();
});

const IDEA = { id: 'IDEA-1', stage: 'exploring', canEdit: true } as unknown as Idea;

function show(idea: Idea = IDEA) {
  render(
    <QueryClientProvider client={new QueryClient()}>
      <AiSave
        idea={idea}
        text={'## Prior art\n\nTwo tools show cost.'}
        aiMember="Claude"
        onPostComment={async () => {}}
      />
    </QueryClientProvider>,
  );
}

const button = (name: string | RegExp) => screen.getByRole('button', { name }) as HTMLButtonElement;

describe('saving an AI answer', () => {
  it('names the file from the answer and writes it in the AI’s name', async () => {
    post.mockResolvedValue({ data: { path: 'research/prior-art.md', size: 30 } });
    show();
    const name = screen.getByLabelText("File name in the idea's folder") as HTMLInputElement;
    expect(name.value).toBe('research/prior-art.md');
    expect(screen.getByTestId('ai-save').textContent).toContain('It can only write inside this idea’s folder.');
    fireEvent.click(button('Save to workspace'));
    await waitFor(() => expect(button('Saved to workspace').disabled).toBe(true));
    expect(post).toHaveBeenCalledWith('/api/idea-tickets/IDEA-1/workspace/save', {
      path: 'research/prior-art.md',
      content: '## Prior art\n\nTwo tools show cost.',
      overwrite: false,
      aiMember: 'Claude',
    });
  });

  it('asks before it replaces a file that is there', async () => {
    post.mockRejectedValueOnce({ response: { status: 409, data: { detail: { code: 'file_exists' } } } });
    post.mockResolvedValueOnce({ data: { path: 'research/prior-art.md', size: 30 } });
    show();
    fireEvent.click(button('Save to workspace'));
    fireEvent.click(await screen.findByRole('button', { name: 'Replace' }));
    await waitFor(() => expect(post).toHaveBeenCalledTimes(2));
    expect(post.mock.calls[1][1]).toMatchObject({ overwrite: true });
  });

  it('asks which kind of log entry, and credits the AI', async () => {
    post.mockResolvedValue({ data: {} });
    show();
    fireEvent.click(button('Save to log'));
    fireEvent.click(button('Finding'));
    await waitFor(() => expect(button('Saved to the log').disabled).toBe(true));
    expect(post).toHaveBeenCalledWith('/api/idea-tickets/IDEA-1/log', {
      kind: 'finding',
      body: '## Prior art\n\nTwo tools show cost.',
      ai: true,
      aiMember: 'Claude',
    });
  });

  it('writes nothing on a closed idea, where a comment is still possible', () => {
    show({ ...IDEA, stage: 'archived' } as Idea);
    expect(button('Save to workspace').disabled).toBe(true);
    expect(button('Save to log').disabled).toBe(true);
    expect(button('Post to comments').disabled).toBe(false);
  });

  it('keeps a suggested name inside research/', () => {
    expect(suggestedPath('../../etc/passwd')).toBe('research/etc-passwd.md');
    expect(suggestedPath('Tiếng Việt: 研究')).toBe('research/tiếng-việt-研究.md');
    expect(suggestedPath('***')).toBe('research/answer.md');
  });
});
