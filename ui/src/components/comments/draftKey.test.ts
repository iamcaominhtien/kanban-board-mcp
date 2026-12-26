// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';

beforeEach(() => {
  localStorage.clear();
  vi.resetModules();
});

const keys = () => import('./commentUtils');

describe('comment drafts in a shared browser (gh-390, K2)', () => {
  it('keeps one draft per person', async () => {
    const { draftKey, writeJson, readJson } = await keys();
    localStorage.setItem('kanbanActor', 'An');
    writeJson(draftKey('KAN-1'), 'của An');
    localStorage.setItem('kanbanActor', 'Bình');
    expect(readJson(draftKey('KAN-1'), '')).toBe('');
    localStorage.setItem('kanbanActor', 'An');
    expect(readJson(draftKey('KAN-1'), '')).toBe('của An');
  });

  it('gives a draft from before the upgrade to the person who is here then, and only to them', async () => {
    const { draftKey, readJson } = await keys();
    localStorage.setItem('kanban.commentDraft.KAN-1', JSON.stringify('old words'));
    localStorage.setItem('kanbanActor', 'An');
    expect(readJson(draftKey('KAN-1'), '')).toBe('old words');
    localStorage.setItem('kanbanActor', 'Bình');
    expect(readJson(draftKey('KAN-1'), '')).toBe('');
    localStorage.removeItem('kanbanActor');
    expect(readJson(draftKey('KAN-1'), '')).toBe('');
  });

  it('leaves the old drafts where they are for the person who has not said who they are', async () => {
    const { draftKey, readJson } = await keys();
    localStorage.setItem('kanban.commentDraft.KAN-1', JSON.stringify('old words'));
    expect(readJson(draftKey('KAN-1'), '')).toBe('old words');
  });

  it('keeps a comment waiting for the network for the one who wrote it, also one from before the upgrade', async () => {
    const { queueKey, writeJson, readJson } = await keys();
    localStorage.setItem('kanban.commentQueue.KAN-1', JSON.stringify([{ id: 'q1', text: 'queued before' }]));
    localStorage.setItem('kanbanActor', 'An');
    expect(readJson(queueKey('KAN-1'), [])).toHaveLength(1);
    writeJson(queueKey('KAN-2'), [{ id: 'q2', text: 'của An' }]);
    localStorage.setItem('kanbanActor', 'Bình');
    expect(readJson(queueKey('KAN-1'), [])).toEqual([]);
    expect(readJson(queueKey('KAN-2'), [])).toEqual([]);
  });
});
