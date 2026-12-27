// @vitest-environment jsdom
// Text typed just before a reload: what each place keeps in the browser, and how it is offered back.
import { act, cleanup, fireEvent, render, renderHook, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('./ai/questions/TicketQuestions', () => ({
  useTicketCards: () => ({ query: { dataUpdatedAt: 0 }, rows: [] }),
}));
vi.mock('../api/tickets', () => ({ uploadAnyFile: vi.fn() }));
vi.mock('./MarkdownRenderer', () => ({ MarkdownRenderer: ({ children }: { children: string }) => <p>{children}</p> }));
vi.mock('./docs/RefSuggester', () => ({ RefSuggester: () => null }));
vi.mock('./diagrams/useDiagramStarter', () => ({ useDiagramStarter: () => ({ available: false }) }));
vi.mock('./sketch/useSketchStarter', () => ({ useSketchStarter: () => ({ available: false }) }));
vi.mock('./canvas/useCanvasStarter', () => ({ useCanvasStarter: () => ({ available: false }) }));
vi.mock('./ai/MentionPlan', () => ({ MentionPlan: () => null }));
vi.mock('./ai/ComposerAi', () => ({ AskSplit: () => null, mentionedAi: () => [] }));
const aiTeam = vi.hoisted(() => new Map<string, object>());
vi.mock('./ai/aiUi', () => ({
  useAiBoardState: () => ({ members: aiTeam }),
  AiAvatar: () => null,
}));
vi.mock('./ai/useMentionList', () => ({ useAiSuggest: () => [] }));
vi.mock('../api/ai', () => ({ useTicketRuns: () => ({ data: [] }) }));
vi.mock('./ai/editor/useEditorAi', () => ({
  useEditorAi: () => ({ onInput: () => {}, onKeyDown: () => false, layer: null }),
  EditorAiSelectionBar: () => null,
}));

import type { DocsPage } from '../types/docs';
import { ASK_AI_EVENT } from './ai/AiTicketContext';
import { CommentsSection } from './CommentsSection';
import { Composer } from './comments/Composer';
import { draftKey } from './comments/commentUtils';
import { LocalDraftNotice } from './docs/LocalDraftNotice';
import { isStaleDraft, leftDraftId, readLocalDraft, setAsideLocalDraft, writeLocalDraft } from './docs/richPage';
import { ToastProvider } from './Toast';
import { useDescriptionDraft } from './useDescriptionDraft';

const me = { name: 'You', initials: 'ME', bg: '#fff', color: '#000' };

beforeEach(() => localStorage.clear());
afterEach(cleanup);

describe('an unsent ticket comment', () => {
  it('is stored as it is typed, without waiting for a pause', () => {
    render(<Composer ticketId="KAN-1" projectId="p1" me={me} members={[]} onSubmit={vi.fn()} onCancel={vi.fn()} />);
    fireEvent.change(screen.getByTestId('comment-textarea'), { target: { value: 'the last word' } });
    expect(JSON.parse(localStorage.getItem(draftKey('KAN-1')) ?? 'null')).toBe('the last word');
  });

  const section = (onAdd = vi.fn(), ticketId = 'KAN-1') =>
    render(
      <ToastProvider>
        <CommentsSection
          ticketId={ticketId}
          projectId="p1"
          comments={[]}
          onAdd={onAdd}
          onEdit={vi.fn()}
          onDelete={vi.fn()}
          onRestore={vi.fn()}
        />
      </ToastProvider>,
    );

  it('shows on the closed box after a reload, on its own ticket only, until it is discarded', () => {
    localStorage.setItem(draftKey('KAN-1'), JSON.stringify('half a thought for @[Mem](member:m1)'));
    section(vi.fn(), 'KAN-2');
    expect(screen.queryByText(/half a thought/)).toBeNull();
    cleanup();
    section();
    expect(screen.getByTestId('comment-collapsed').textContent).toContain('half a thought for @Mem');
    fireEvent.click(screen.getByTestId('comment-draft-discard'));
    fireEvent.click(screen.getByTestId('comment-draft-discard'));
    expect(localStorage.getItem(draftKey('KAN-1'))).toBeNull();
    expect(screen.getByTestId('comment-collapsed').textContent).toContain('Add a comment');
  });

  it('gives "Edit" on an unsent comment only its words while another is on its way (gh-390)', async () => {
    let arrive = () => {};
    const onAdd = vi
      .fn()
      .mockRejectedValueOnce(new Error('offline'))
      .mockImplementationOnce(() => new Promise<void>((done) => (arrive = done)));
    section(onAdd);
    const box = () => screen.getByTestId('comment-textarea') as HTMLTextAreaElement;
    const say = async (text: string) => {
      fireEvent.change(box(), { target: { value: text } });
      await act(async () => {
        fireEvent.click(screen.getByTestId('comment-send'));
      });
    };
    fireEvent.click(screen.getByTestId('comment-collapsed'));
    await say('A alpha');
    fireEvent.click(screen.getByTestId('comment-collapsed'));
    await say('B beta');
    act(() => {
      fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    });
    expect(box().value).toBe('A alpha');
    expect(JSON.parse(localStorage.getItem(draftKey('KAN-1')) ?? 'null')).toBe('A alpha');
    // the other one arrives: the box stays, with what was taken into it
    await act(async () => arrive());
    expect(box().value).toBe('A alpha');
    expect(onAdd).toHaveBeenCalledTimes(2);
  });

  it('adds the mention of Ask to the draft it has, once, and never replaces it (gh-390)', () => {
    aiTeam.set('m2', { id: 'm2', name: 'PM', kind: 'ai', status: { code: 'ready' } });
    localStorage.setItem(draftKey('KAN-1'), JSON.stringify('half a thought'));
    section();
    const ask = () =>
      act(() => {
        window.dispatchEvent(new CustomEvent(ASK_AI_EVENT, { detail: { ticketId: 'KAN-1', memberId: 'm2' } }));
      });
    const box = () => screen.getByTestId('comment-textarea') as HTMLTextAreaElement;
    ask();
    expect(box().value).toBe('half a thought\n\n@PM ');
    ask();
    expect(box().value).toBe('half a thought\n\n@PM ');
    fireEvent.change(box(), { target: { value: 'typed over' } });
    ask();
    expect(box().value).toBe('typed over\n\n@PM ');
    fireEvent.change(box(), { target: { value: 'for @PM2 only' } });
    ask();
    expect(box().value).toBe('for @PM2 only\n\n@PM ');
    aiTeam.clear();
  });

  it('puts an unsent comment under what the box holds, open or closed (gh-390, K5)', async () => {
    const onAdd = vi.fn(() => Promise.reject(new Error('down')));
    section(onAdd);
    const fail = async (words: string) => {
      fireEvent.click(screen.getByTestId('comment-collapsed'));
      fireEvent.change(screen.getByTestId('comment-textarea'), { target: { value: words } });
      await act(async () => void fireEvent.click(screen.getByTestId('comment-send')));
    };
    const edit = () => fireEvent.click(screen.getAllByRole('button', { name: 'Edit' })[0]);
    await fail('first words');
    localStorage.setItem(draftKey('KAN-1'), JSON.stringify('in the box'));
    edit();
    const box = () => screen.getByTestId('comment-textarea') as HTMLTextAreaElement;
    expect(box().value).toBe('in the box\n\nfirst words');
    cleanup();
    localStorage.clear();
    section(onAdd);
    await fail('second words');
    fireEvent.click(screen.getByTestId('comment-collapsed'));
    fireEvent.change(box(), { target: { value: 'still typing' } });
    edit();
    expect(box().value).toBe('still typing\n\nsecond words');
    expect(screen.queryByTestId('comment-failed')).toBeNull();
  });

  it('says what the server answered, not that it could not be reached', async () => {
    const onAdd = vi.fn(() => Promise.reject({ response: { data: { detail: 'boom' } } }));
    section(onAdd);
    fireEvent.click(screen.getByTestId('comment-collapsed'));
    fireEvent.change(screen.getByTestId('comment-textarea'), { target: { value: 'keep this' } });
    await act(async () => void fireEvent.click(screen.getByTestId('comment-send')));
    const card = screen.getByTestId('comment-failed');
    expect(card.textContent).toContain('Not saved: boom. Your text is kept');
    expect(card.textContent).not.toContain("Couldn't reach the server");
    expect(card.textContent).toContain('keep this');
  });

  it.each([
    ['No such ticket.', 'No such ticket. '],
    ['Too long . .\u00a0\n', 'Too long. '],
    ['a. b.', 'a. b. '],
    ['.x', '.x. '],
    [' . . ', '. '],
  ])('ends the server words %j with one full stop', async (detail, shownWords) => {
    section(vi.fn(() => Promise.reject({ response: { data: { detail } } })));
    fireEvent.click(screen.getByTestId('comment-collapsed'));
    fireEvent.change(screen.getByTestId('comment-textarea'), { target: { value: 'keep this' } });
    await act(async () => void fireEvent.click(screen.getByTestId('comment-send')));
    expect(screen.getByTestId('comment-failed').textContent).toContain(`Not saved: ${shownWords}Your text is kept`);
  });

  it('reads a name with signs of a pattern as it is written, not as a pattern', () => {
    aiTeam.set('m3', { id: 'm3', name: 'P.M (a|b)', kind: 'ai', status: { code: 'ready' } });
    localStorage.setItem(draftKey('KAN-1'), JSON.stringify('for @PxM a only'));
    section();
    const ask = () =>
      act(() => {
        window.dispatchEvent(new CustomEvent(ASK_AI_EVENT, { detail: { ticketId: 'KAN-1', memberId: 'm3' } }));
      });
    const box = () => screen.getByTestId('comment-textarea') as HTMLTextAreaElement;
    ask();
    expect(box().value).toBe('for @PxM a only\n\n@P.M (a|b) ');
    fireEvent.change(box(), { target: { value: '@P.M (a|b), and you' } });
    ask();
    expect(box().value).toBe('@P.M (a|b), and you');
    aiTeam.clear();
  });

  it('keeps the other of two identical unsent comments when one arrives (gh-390, K5)', async () => {
    const onAdd = vi.fn(() => Promise.reject(new Error('down')));
    const view = (comments: { id: string; author: string; text: string; at: string }[]) => (
      <ToastProvider>
        <CommentsSection
          ticketId="KAN-1"
          projectId="p1"
          comments={comments}
          onAdd={onAdd}
          onEdit={vi.fn()}
          onDelete={vi.fn()}
          onRestore={vi.fn()}
        />
      </ToastProvider>
    );
    const r = render(view([]));
    for (const _ of [1, 2]) {
      fireEvent.click(screen.getByTestId('comment-collapsed'));
      fireEvent.change(screen.getByTestId('comment-textarea'), { target: { value: 'ping' } });
      await act(async () => void fireEvent.click(screen.getByTestId('comment-send')));
    }
    expect(screen.getAllByTestId('comment-failed')).toHaveLength(2);
    onAdd.mockImplementation(() => Promise.resolve() as Promise<never>);
    await act(async () => void fireEvent.click(screen.getAllByTestId('comment-retry')[0]));
    r.rerender(view([{ id: 'c1', author: 'user', text: 'ping', at: new Date().toISOString() }]));
    expect(screen.getAllByTestId('comment-failed')).toHaveLength(1);
  });

  it('is still there as "Not sent" when the page is reloaded before the send was answered', async () => {
    const onAdd = vi.fn(() => new Promise<never>(() => {}));
    section(onAdd);
    fireEvent.click(screen.getByTestId('comment-collapsed'));
    fireEvent.change(screen.getByTestId('comment-textarea'), { target: { value: 'sent into the reload' } });
    await act(async () => void fireEvent.click(screen.getByTestId('comment-send')));
    cleanup();
    section();
    expect(screen.getByTestId('comment-failed').textContent).toContain('sent into the reload');
  });
});

describe('a ticket description', () => {
  const open = (saved: string, id = 'KAN-1') => renderHook(() => useDescriptionDraft(id, saved));
  /** The text another, closed window left behind. */
  const leftBehind = () => {
    const key = Object.keys(localStorage).find((k) => k.startsWith('ticket-draft:KAN-1:'))!;
    const draft = localStorage.getItem(key)!;
    localStorage.removeItem(key);
    localStorage.setItem('ticket-draft:KAN-1:user:closed', JSON.stringify({ ...JSON.parse(draft), beat: 0 }));
  };

  it('offers what was typed and never saved, on that ticket only', () => {
    const first = open('old');
    act(() => first.result.current.keep('KAN-1', 'old and the last word'));
    leftBehind();
    expect(open('old', 'KAN-2').result.current.offer).toBeNull();
    const again = open('old');
    expect(again.result.current.offer).toMatchObject({ text: 'old and the last word', base: 'old' });
    act(() => again.result.current.settle());
    expect(open('old').result.current.offer).toBeNull();
  });

  it('offers nothing once the server took the text', async () => {
    const first = open('old');
    act(() => first.result.current.keep('KAN-1', 'new'));
    await act(() => first.result.current.track('KAN-1', 'new', () => Promise.resolve()));
    expect(Object.keys(localStorage).filter((k) => k.startsWith('ticket-draft:'))).toEqual([]);
  });

  it('keeps the text when the save fails', async () => {
    const first = open('old');
    act(() => first.result.current.keep('KAN-1', 'new'));
    await act(async () => {
      await first.result.current.track('KAN-1', 'new', () => Promise.reject(new Error('down'))).catch(() => {});
    });
    leftBehind();
    expect(open('old').result.current.offer?.text).toBe('new');
  });

  it('keeps the server-held text as the base while a save is unanswered (offline)', () => {
    const first = open('old');
    void first.result.current.track('KAN-1', 'old one', () => new Promise(() => {}));
    act(() => first.result.current.keep('KAN-1', 'old one two'));
    leftBehind();
    expect(open('old').result.current.offer).toMatchObject({ base: 'old', also: 'old one', text: 'old one two' });
  });

  it('does not write over an offered text with what is typed next, and takes it once', () => {
    const first = open('old');
    act(() => first.result.current.keep('KAN-1', 'offered'));
    // the same window opens the ticket again (no reload): the offer is its own slot's text
    const again = open('old');
    expect(again.result.current.offer?.text).toBe('offered');
    act(() => again.result.current.keep('KAN-1', 'typed after'));
    expect(Object.values(localStorage).join()).toContain('offered');
    // taking it writes it again: the offer does not come straight back
    act(() => again.result.current.settle());
    expect(again.result.current.offer).toBeNull();
  });
});

describe('a Docs page', () => {
  const para = (text: string) => ({ type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text }] }] });
  const page = {
    id: 'p1',
    title: 'Plan',
    version: 3,
    markdown: 'as saved',
    format: 'rich',
    content: para('as saved'),
    draft: null,
  } as unknown as DocsPage;
  const show = () =>
    render(
      <ToastProvider>
        <LocalDraftNotice page={page} canEdit onOpen={vi.fn()} />
      </ToastProvider>,
    );

  it('keeps the version the typing was made on', () => {
    writeLocalDraft('p1', { content: para('mine'), title: 'Plan', baseVersion: 2 });
    expect(readLocalDraft('p1')?.baseVersion).toBe(2);
  });

  it('says in the reading view that typed text was not saved, and discards it only when asked twice', () => {
    writeLocalDraft('p1', { content: para('as saved and the last word'), title: 'Plan' });
    show();
    expect(screen.getByTestId('page-draft').textContent).toContain('the last word');
    fireEvent.click(screen.getByRole('button', { name: 'Discard' }));
    fireEvent.click(screen.getByRole('button', { name: 'Discard for good' }));
    expect(screen.queryByTestId('page-draft')).toBeNull();
    expect(readLocalDraft('p1')).toBeNull();
  });

  it('says nothing when the server holds the same text', () => {
    writeLocalDraft('p1', { content: para('as saved'), title: 'Plan' });
    show();
    expect(screen.queryByTestId('page-draft')).toBeNull();
    expect(readLocalDraft('p1')).toBeNull();
  });

  it('does not show one person the text another typed', () => {
    localStorage.setItem('kanbanActor', 'An');
    writeLocalDraft('p1', { content: para('private words'), title: 'Plan', baseVersion: 3 });
    localStorage.setItem('kanbanActor', 'Binh');
    expect(readLocalDraft('p1')).toBeNull();
  });

  it('does not send a copy over a draft that was saved after it was typed', () => {
    const at = '2026-01-01T10:00:00.000Z';
    writeLocalDraft('p1', { content: para('mine'), title: 'Plan', baseVersion: 3, draftAt: at });
    const copy = readLocalDraft('p1')!;
    const draft = (updatedAt: string) => ({ ...page, draft: { ...page.draft!, updatedAt } }) as DocsPage;
    expect(isStaleDraft(copy, draft(at))).toBe(false);
    expect(isStaleDraft(copy, draft('2026-01-01T10:00:01.000Z'))).toBe(true);
    setAsideLocalDraft('p1');
    expect(readLocalDraft('p1')).toBeNull();
    expect(readLocalDraft(leftDraftId('p1')!)?.content).toEqual(para('mine'));
  });

  it('keeps each person their own copy', () => {
    localStorage.setItem('kanbanActor', 'An');
    writeLocalDraft('p1', { content: para('words of An'), title: 'Plan' });
    localStorage.setItem('kanbanActor', 'Binh');
    writeLocalDraft('p1', { content: para('words of Binh'), title: 'Plan' });
    localStorage.setItem('kanbanActor', 'An');
    expect(readLocalDraft('p1')?.content).toEqual(para('words of An'));
  });
});
