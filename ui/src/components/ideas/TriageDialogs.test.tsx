// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

const http = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(), put: vi.fn(), patch: vi.fn(), delete: vi.fn() }));
vi.mock('../../api/client', async (original) => ({
  ...(await original<typeof import('../../api/client')>()),
  client: http,
}));

import type { Idea } from '../../types/idea';
import { ToastProvider } from '../Toast';
import { ArchiveDialog, IdeaProjectDialog, MergeDialog, KeepDialog, ParkDialog } from './TriageDialogs';

const rights = vi.hoisted(() => ({ write: false }));
vi.mock('./ideaRights', () => ({ useProjectRights: () => ({ write: rights.write, own: false }) }));

afterEach(() => {
  cleanup();
  rights.write = false;
  http.put.mockReset();
  http.post.mockReset();
});

const dialog = (node: ReactNode) =>
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <ToastProvider>{node}</ToastProvider>
    </QueryClientProvider>,
  );

describe('a decision on an idea somebody else moved', () => {
  it('is refused with the idea named, and cannot be pressed again', async () => {
    const detail = { code: 'moved_since', message: 'It has been moved to Exploring in the meantime' };
    http.get.mockResolvedValue({ data: [] });
    http.post.mockRejectedValue({ response: { status: 409, data: { detail } } });
    const idea = { id: 'IDEA-1', title: 'Dark mode', stage: 'inbox', projectId: 'p1' } as unknown as Idea;
    render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { mutations: { retry: false } } })}>
        <ArchiveDialog idea={idea} onClose={() => {}} onDone={() => {}} />
      </QueryClientProvider>,
    );
    const archive = screen.getByRole<HTMLButtonElement>('button', { name: 'Archive' });
    fireEvent.click(archive);
    expect((await screen.findByRole('alert')).textContent).toBe(
      '“Dark mode” has been moved to Exploring in the meantime. Nothing was changed.',
    );
    expect(archive.disabled).toBe(true);
  });
});

describe('before an idea is moved or merged (gh-428)', () => {
  it('says that a project the person can only view cannot be left again', async () => {
    http.get.mockResolvedValue({ data: [{ id: 'p2', name: 'Other', prefix: 'OTH', color: '#000' }] });
    dialog(<IdeaProjectDialog idea={{ id: 'IDEA-1', projectId: 'p1' }} to="p2" onClose={() => {}} />);
    expect((await screen.findByRole('alert')).textContent).toContain('You can only view that project');
    // the move then says that the person was told: the server refuses it otherwise
    http.put.mockResolvedValue({ data: {} });
    fireEvent.click(screen.getByRole('button', { name: 'Move idea' }));
    await waitFor(() => expect(http.put).toHaveBeenCalled());
    expect(http.put.mock.calls[0][1]).toEqual({ projectId: 'p2', acceptViewOnly: true });
  });

  it('takes a refusal of the server as a warning about that project only', async () => {
    const projects = [
      { id: 'p2', name: 'Other', prefix: 'OTH', color: '#000' },
      { id: 'p3', name: 'Third', prefix: 'THI', color: '#000' },
    ];
    // this window's list of members is behind: it believes the person may edit both
    rights.write = true;
    http.get.mockImplementation(async (url: string) => ({ data: url === '/projects' ? projects : [] }));
    http.put.mockRejectedValue({
      response: { status: 409, data: { detail: { code: 'view_only_project', message: 'You can only view it.' } } },
    });
    dialog(<IdeaProjectDialog idea={{ id: 'IDEA-1', projectId: 'p1' }} to="p2" onClose={() => {}} />);
    await screen.findByRole('option', { name: /Third/ });
    const move = screen.getByRole<HTMLButtonElement>('button', { name: 'Move idea' });
    fireEvent.click(move);
    expect((await screen.findByText(/after the move you cannot change/)).textContent).toBeTruthy();
    expect(screen.getByText('You can only view it.')).toBeTruthy();
    fireEvent.change(screen.getByRole('combobox', { name: 'To' }), { target: { value: 'p3' } });
    expect(screen.queryByText(/after the move you cannot change/)).toBeNull();
    // the refusal was about the other project
    expect(screen.queryByText('You can only view it.')).toBeNull();
    fireEvent.click(move);
    await waitFor(() => expect(http.put).toHaveBeenCalledTimes(2));
    expect(http.put.mock.calls[1][1]).toEqual({ projectId: 'p3' });
  });

  it('says the reason of a refused move once, when the server words it as the caution does', async () => {
    rights.write = true;
    const why = 'You can only view that project: after the move you cannot change this idea, or move it back.';
    http.get.mockImplementation(async (url: string) => ({
      data: url === '/projects' ? [{ id: 'p2', name: 'Other', prefix: 'OTH', color: '#000' }] : [],
    }));
    http.put.mockRejectedValue({
      response: { status: 409, data: { detail: { code: 'view_only_project', message: why } } },
    });
    dialog(<IdeaProjectDialog idea={{ id: 'IDEA-1', projectId: 'p1' }} to="p2" onClose={() => {}} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Move idea' }));
    await screen.findByRole('alert');
    expect(screen.getAllByText(why)).toHaveLength(1);
  });

  it('sends the yes on the next Keep after the server refused a view-only project', async () => {
    rights.write = true;
    http.get.mockImplementation(async (url: string) => ({
      data: url === '/projects' ? [{ id: 'p2', name: 'Other', prefix: 'OTH', color: '#000' }] : [],
    }));
    http.post.mockRejectedValue({
      response: { status: 409, data: { detail: { code: 'view_only_project', message: 'You can only view it.' } } },
    });
    const idea = { id: 'IDEA-1', title: 'Dark mode', stage: 'inbox', projectId: 'p1', tags: [] } as unknown as Idea;
    dialog(<KeepDialog idea={idea} onClose={() => {}} onDone={() => {}} />);
    await screen.findByRole('option', { name: /Other/ });
    fireEvent.change(screen.getByRole('combobox', { name: 'Project' }), { target: { value: 'p2' } });
    const keep = screen.getByRole<HTMLButtonElement>('button', { name: 'Keep' });
    fireEvent.click(keep);
    await screen.findByText(/after Keep you cannot change/);
    fireEvent.click(keep);
    await waitFor(() => expect(http.post).toHaveBeenCalledTimes(2));
    expect(http.post.mock.calls[1][1]).toMatchObject({ projectId: 'p2', acceptViewOnly: true });
  });

  it('does not choose the advised idea when the person may not edit it', async () => {
    http.get.mockImplementation(async (url: string) => ({
      data: url.endsWith('/IDEA-2') ? { id: 'IDEA-2', title: 'Closed to me', stage: 'exploring', canEdit: false } : [],
    }));
    const idea = { id: 'IDEA-1', title: 'Dark mode', stage: 'inbox', projectId: 'p1' } as unknown as Idea;
    const advised = { id: 'IDEA-2', title: 'Closed to me', stage: 'exploring' as const };
    dialog(<MergeDialog idea={idea} suggested={advised} onClose={() => {}} onDone={() => {}} />);
    await waitFor(() => expect(screen.queryByRole('radio', { name: /Closed to me/ })).toBeNull());
    expect(screen.queryByRole('radio', { checked: true })).toBeNull();
  });
});

describe('a typed note in Park or Archive (gh-390, K16)', () => {
  const idea = { id: 'IDEA-1', title: 'Dark mode', stage: 'inbox', projectId: 'p1' } as unknown as Idea;
  const escape = () => fireEvent.keyDown(window, { key: 'Escape' });

  it.each([
    ['Park', ParkDialog],
    ['Archive', ArchiveDialog],
  ])('%s asks before Escape or a click outside drops the note', (_name, Dialog) => {
    const onClose = vi.fn();
    dialog(<Dialog idea={idea} onClose={onClose} onDone={() => {}} />);
    const note = screen.getByLabelText<HTMLInputElement>('Note (optional)');
    fireEvent.change(note, { target: { value: 'Ý tưởng hay, để sau' } });

    escape();
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.getByRole('alert').textContent).toContain('What you wrote is not kept');
    // Escape again stays: only the button that says so leaves
    escape();
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.queryByRole('alert')).toBeNull();
    expect(note.value).toBe('Ý tưởng hay, để sau');

    fireEvent.click(screen.getByRole('dialog').parentElement!);
    expect(onClose).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Leave' }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['Park', ParkDialog],
    ['Archive', ArchiveDialog],
  ])('%s closes at once on Cancel, or with no note', (_name, Dialog) => {
    const onClose = vi.fn();
    dialog(<Dialog idea={idea} onClose={onClose} onDone={() => {}} />);
    escape();
    expect(onClose).toHaveBeenCalledTimes(1);
    fireEvent.change(screen.getByLabelText('Note (optional)'), { target: { value: 'x' } });
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(onClose).toHaveBeenCalledTimes(2);
  });
});

describe('the reasons of Archive', () => {
  it('moves the pick and the keyboard with the arrows, round both ends', () => {
    const idea = { id: 'IDEA-1', title: 'Dark mode', stage: 'inbox', projectId: 'p1' } as unknown as Idea;
    dialog(<ArchiveDialog idea={idea} onClose={() => {}} onDone={() => {}} />);
    const radio = (name: string) => screen.getByRole('radio', { name });
    const press = (name: string, key: string) => fireEvent.keyDown(radio(name), { key });
    radio('Already exists').focus();
    press('Already exists', 'ArrowRight');
    expect(document.activeElement).toBe(radio('Too big'));
    expect(radio('Too big').getAttribute('aria-checked')).toBe('true');
    press('Too big', 'ArrowUp');
    press('Already exists', 'ArrowLeft');
    expect(document.activeElement).toBe(radio('Other'));
    press('Other', 'ArrowDown');
    expect(document.activeElement).toBe(radio('Already exists'));
  });
});
