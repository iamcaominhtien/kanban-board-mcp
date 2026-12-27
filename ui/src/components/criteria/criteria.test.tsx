// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ComponentProps, ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AcceptanceCriterion, ReviewFinding, Ticket } from '../../types';
import { AcceptanceCriteriaSection } from '../AcceptanceCriteriaSection';
import { FindingsSection } from './FindingsSection';
import { chipKind, when } from './words';

const api = vi.hoisted(() => ({
  getCriteriaState: vi.fn(),
  getFindings: vi.fn(),
  setFindingState: vi.fn(),
  mutate: vi.fn(),
}));

vi.mock('../../api/tickets', () => {
  const mutation = () => ({ mutateAsync: api.mutate });
  return {
    getCriteriaState: api.getCriteriaState,
    getFindings: api.getFindings,
    setFindingState: api.setFindingState,
    ticketKeys: { detail: (id: string) => ['tickets', id] },
    useAddAcceptanceCriterion: mutation,
    useUpdateAcceptanceCriterion: mutation,
    useDeleteAcceptanceCriterion: mutation,
  };
});

// the Markdown of a criterion has its own tests; here it is its words
vi.mock('../MarkdownRenderer', () => ({ MarkdownRenderer: ({ children }: { children: string }) => <>{children}</> }));

// so do the AI help of the two fields and the ticket suggestions under them
vi.mock('../ai/editor/useEditorAi', () => ({
  useEditorAi: () => ({ layer: null, available: false, onInput: () => {}, onKeyDown: () => false, run: () => {} }),
  EditorAiSelectionBar: () => null,
}));
vi.mock('../docs/RefSuggester', () => ({ TicketRefSuggester: () => null }));

const { CriteriaPanel } = await import('./CriteriaPanel');

const AT = '2026-12-26T14:20:00';
const passed = (extra: Partial<NonNullable<AcceptanceCriterion['result']>> = {}) => ({
  status: 'pass' as const,
  note: '9 tickets shown',
  commit: '1a2b3c4d5e',
  by: 'Frontend team',
  at: AT,
  ...extra,
});
const crit = (extra: Partial<AcceptanceCriterion> = {}): AcceptanceCriterion => ({
  id: 'c1',
  text: 'Open /b/7?tag=ui, 9 tickets show',
  done: false,
  ...extra,
});
const finding = (extra: Partial<ReviewFinding> = {}): ReviewFinding => ({
  id: 'f1',
  text: 'The skipped filter is not named in the bar',
  mustFix: true,
  state: 'open',
  by: 'Frontend team',
  at: AT,
  ...extra,
});

function section(props: Partial<ComponentProps<typeof AcceptanceCriteriaSection>> = {}) {
  const handlers = { onAdd: vi.fn(), onUpdate: vi.fn(), onToggle: vi.fn(), onDelete: vi.fn() };
  const view = render(<AcceptanceCriteriaSection acceptanceCriteria={[crit()]} {...handlers} {...props} />);
  return { ...view, handlers: { ...handlers, ...props } };
}

const button = (name: string | RegExp) => screen.getByRole('button', { name });
const field = (name: RegExp) => screen.getByRole('textbox', { name }) as HTMLTextAreaElement;
const type = (name: RegExp, value: string) => fireEvent.change(field(name), { target: { value } });
const openChip = (words: string) => {
  fireEvent.click(button(new RegExp(words)));
  return screen.getByRole('dialog', { name: 'Result of the check' });
};

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('the list of criteria', () => {
  it('counts the ticks and offers to add', () => {
    section({ acceptanceCriteria: [crit({ done: true }), crit({ id: 'c2', text: 'two' })] });
    expect(screen.getByText('1 of 2 ticked')).toBeTruthy();
    expect(button('Add criterion')).toBeTruthy();
  });

  it('says it is empty', () => {
    section({ acceptanceCriteria: [] });
    expect(screen.getByText('No criteria yet. Write what must be true when this ticket is done.')).toBeTruthy();
  });

  it('shows bars while loading and no list', () => {
    section({ loading: true });
    screen.getByText('Loading');
    expect(screen.queryByRole('checkbox')).toBeNull();
  });

  it('offers to try again when it could not be read', () => {
    const onReload = vi.fn();
    section({ loadFailed: true, onReload });
    screen.getByText("Couldn't load the criteria.");
    expect(document.activeElement).toBe(button('Try again'));
    fireEvent.click(button('Try again'));
    expect(onReload).toHaveBeenCalled();
  });

  it('says why nothing can change offline or without the right', () => {
    const view = section({ offlineSince: '14:25' });
    screen.getByText('Not connected. This is what the board last said, at 14:25.');
    expect(screen.getByRole('checkbox').getAttribute('aria-disabled')).toBe('true');
    expect(screen.queryByRole('button', { name: 'Edit criterion' })).toBeNull();
    fireEvent.click(screen.getByRole('checkbox'));
    expect(view.handlers.onToggle).not.toHaveBeenCalled();
    view.unmount();
    section({ readOnly: true, acceptanceCriteria: [crit({ result: passed() })], stateOf: () => 'fresh' });
    screen.getByText('You can read this project, not change it.');
    openChip('Passed on 1a2b3c4');
  });

  it('marks a row somebody else saved', () => {
    section({ changed: new Set(['c1']) });
    expect(screen.getByText('Changed just now')).toBeTruthy();
  });
});

describe('a criterion', () => {
  it('shows the check under the words, and nothing for one without', () => {
    section({ acceptanceCriteria: [crit({ check: 'Open the link' })] });
    screen.getByText('Open the link');
    expect(screen.queryByRole('button', { name: /Passed|Failed|Ticked/ })).toBeNull();
  });

  it.each([
    [crit({ done: true }), undefined, 'Ticked without a check'],
    [crit({ done: true, result: passed() }), 'fresh', 'Passed on 1a2b3c4'],
    [crit({ done: true, result: passed() }), 'older', 'Passed on an older version'],
    [crit({ result: passed({ status: 'fail' }) }), undefined, 'Failed'],
    [crit({ done: true, result: passed({ status: 'fail' }) }), undefined, 'Failed'],
    [crit({ result: passed() }), 'fresh', 'Passed on 1a2b3c4'],
    [crit({ done: true, result: passed({ commit: null }) }), undefined, 'Passed'],
  ] as const)('has the chip its result says', (item, state, words) => {
    section({ acceptanceCriteria: [item], stateOf: () => state });
    expect(screen.getByRole('button', { expanded: false }).textContent).toBe(words);
  });

  it.each([
    [undefined, 'Passed, reading the version'],
    ['unknown', 'Passed, version not known'],
  ] as const)('has a chip that cannot be opened while git says nothing', (state, words) => {
    section({ acceptanceCriteria: [crit({ result: passed() })], stateOf: () => state });
    screen.getByText(words);
    expect(screen.queryByRole('button', { name: new RegExp(words) })).toBeNull();
  });

  it('ticks, shows it is saving, and offers to try again when the board refuses', async () => {
    let refuse = () => {};
    const onToggle = vi.fn(() => new Promise<void>((_, reject) => (refuse = () => reject(new Error('no')))));
    section({ onToggle });
    const box = screen.getByRole('checkbox', { name: crit().text });
    box.focus(); // a real click or Space leaves the keyboard on the box
    fireEvent.click(box);
    await screen.findByText('Saving');
    await act(async () => refuse());
    screen.getByText("Couldn't save. The criterion is as it was before.");
    expect(document.activeElement).toBe(button('Try again'));
    fireEvent.click(button('Try again'));
    await waitFor(() => expect(onToggle).toHaveBeenCalledTimes(2));
  });

  it('says it is removing', async () => {
    const view = section({ onDelete: vi.fn(() => new Promise<void>(() => {})) });
    fireEvent.click(button('Delete criterion'));
    await screen.findByText('Removing');
    await waitFor(() => expect(view.handlers.onDelete).toHaveBeenCalledWith('c1'));
  });

  it('edits both fields, saves on Enter and says the old result is gone', async () => {
    const old = crit({ check: 'old check', done: true, result: passed() });
    const view = section({ acceptanceCriteria: [old] });
    fireEvent.click(button('Edit criterion'));
    expect(document.activeElement).toBe(field(/What must be true/));
    screen.getByText('Changing the words takes the result away.');
    type(/How to check it/, 'new check');
    await act(async () => {
      fireEvent.keyDown(field(/How to check it/), { key: 'Enter' });
    });
    expect(view.handlers.onUpdate).toHaveBeenCalledWith('c1', { check: 'new check' });
    view.rerender(
      <AcceptanceCriteriaSection
        onAdd={vi.fn()}
        onUpdate={vi.fn()}
        onToggle={vi.fn()}
        onDelete={vi.fn()}
        acceptanceCriteria={[crit({ check: 'new check' })]}
      />,
    );
    screen.getByText('The old result is gone, because the words changed.');
  });

  it('keeps everything when the edit is cancelled or nothing changed', () => {
    const view = section();
    fireEvent.click(button('Edit criterion'));
    const escape = fireEvent.keyDown(field(/What must be true/), { key: 'Escape' });
    expect(escape).toBe(false); // used by the form: the ticket stays open
    fireEvent.click(button('Edit criterion'));
    fireEvent.click(button('Save'));
    expect(view.handlers.onUpdate).not.toHaveBeenCalled();
  });

  it('refuses a check of more than 500 characters and says how long it is', () => {
    const view = section({ acceptanceCriteria: [] });
    fireEvent.click(button('Add criterion'));
    type(/What must be true/, 'words');
    type(/How to check it/, 'x'.repeat(512));
    screen.getByText('The check has 512 characters. At most 500 fit.');
    expect(button('Add').getAttribute('aria-disabled')).toBe('true');
    fireEvent.click(button('Add'));
    expect(view.handlers.onAdd).not.toHaveBeenCalled();
  });

  it('adds with Enter, then waits for the next one', async () => {
    const view = section({ acceptanceCriteria: [] });
    fireEvent.click(button('Add criterion'));
    type(/What must be true/, ' Một điều đúng ');
    type(/How to check it/, 'mở trang');
    await act(async () => {
      fireEvent.keyDown(field(/What must be true/), { key: 'Enter' });
    });
    expect(view.handlers.onAdd).toHaveBeenCalledWith('Một điều đúng', 'mở trang');
    expect(field(/What must be true/).value).toBe('');
    fireEvent.keyDown(field(/What must be true/), { key: 'Escape' });
    expect(screen.queryByRole('textbox')).toBeNull();
  });

  it('can send again a criterion the board did not take', async () => {
    const onAdd = vi.fn().mockRejectedValueOnce(new Error('no')).mockResolvedValue(undefined);
    section({ acceptanceCriteria: [], onAdd });
    fireEvent.click(button('Add criterion'));
    type(/What must be true/, 'kept');
    fireEvent.click(button('Add'));
    await screen.findByText("Couldn't save. The criterion was not added.");
    await act(async () => {
      fireEvent.click(button('Try again'));
    });
    expect(onAdd).toHaveBeenLastCalledWith('kept', '');
    expect(screen.queryByText("Couldn't save. The criterion was not added.")).toBeNull();
  });
});

describe('words that are being typed', () => {
  const edit = (onUpdate = vi.fn()) => {
    const view = section({ acceptanceCriteria: [crit({ check: 'old check' })], onUpdate });
    fireEvent.click(button('Edit criterion'));
    const rerender = (item: AcceptanceCriterion) =>
      view.rerender(
        <AcceptanceCriteriaSection
          onAdd={vi.fn()}
          onUpdate={onUpdate}
          onToggle={vi.fn()}
          onDelete={vi.fn()}
          acceptanceCriteria={[item]}
        />,
      );
    return { onUpdate, rerender };
  };

  it('sends nothing over another window when nothing was typed', async () => {
    const { onUpdate, rerender } = edit();
    rerender(crit({ text: 'changed elsewhere', check: 'old check' }));
    await act(async () => {
      fireEvent.click(button('Save'));
    });
    expect(onUpdate).not.toHaveBeenCalled();
  });

  it('sends only the field that was changed', async () => {
    const { onUpdate, rerender } = edit();
    rerender(crit({ text: 'changed elsewhere', check: 'old check' }));
    type(/How to check it/, 'new check');
    await act(async () => {
      fireEvent.click(button('Save'));
    });
    expect(onUpdate).toHaveBeenCalledWith('c1', { check: 'new check' });
  });

  it('stay in the form when the board does not take them', async () => {
    const { onUpdate } = edit(vi.fn().mockRejectedValueOnce(new Error('no')).mockResolvedValue(undefined));
    type(/What must be true/, 'typed words');
    await act(async () => {
      fireEvent.click(button('Save'));
    });
    screen.getByText("Couldn't save. The criterion is as it was before.");
    expect(field(/What must be true/).value).toBe('typed words');
    await act(async () => {
      fireEvent.click(button('Try again'));
    });
    expect(onUpdate).toHaveBeenLastCalledWith('c1', { text: 'typed words' });
    expect(screen.queryByRole('textbox')).toBeNull();
  });

  it('takes no typing while a save is on its way', () => {
    edit(vi.fn(() => new Promise<void>(() => {})));
    type(/What must be true/, 'typed words');
    fireEvent.click(button('Save'));
    expect(field(/What must be true/).readOnly).toBe(true);
    expect(field(/How to check it/).readOnly).toBe(true);
    screen.getByText('Saving');
  });

  it('keeps the focus when something else fails to load', () => {
    const view = section({ acceptanceCriteria: [] });
    fireEvent.click(button('Add criterion'));
    view.rerender(
      <AcceptanceCriteriaSection
        onAdd={vi.fn()}
        onUpdate={vi.fn()}
        onToggle={vi.fn()}
        onDelete={vi.fn()}
        acceptanceCriteria={[]}
        loadFailed
      />,
    );
    expect(document.activeElement).toBe(field(/What must be true/));
  });
});

describe('where the keyboard is afterwards', () => {
  it('stays on the tick while it saves', async () => {
    section({ onToggle: vi.fn(() => new Promise<void>(() => {})) });
    const tick = screen.getByRole('checkbox');
    tick.focus();
    fireEvent.click(tick);
    await screen.findByText('Saving');
    expect(document.activeElement).toBe(screen.getByRole('checkbox'));
  });

  it('goes back to Edit and to Add criterion when a form closes', () => {
    section();
    fireEvent.click(button('Edit criterion'));
    fireEvent.keyDown(field(/What must be true/), { key: 'Escape' });
    expect(document.activeElement).toBe(button('Edit criterion'));
    fireEvent.click(button('Add criterion'));
    fireEvent.keyDown(field(/What must be true/), { key: 'Escape' });
    expect(document.activeElement).toBe(button('Add criterion'));
  });

  it('goes to the next row when one is deleted', () => {
    const two = [crit(), crit({ id: 'c2', text: 'second' })];
    const view = section({ acceptanceCriteria: two });
    fireEvent.click(screen.getAllByRole('button', { name: 'Delete criterion' })[0]);
    view.rerender(
      <AcceptanceCriteriaSection
        onAdd={vi.fn()}
        onUpdate={vi.fn()}
        onToggle={vi.fn()}
        onDelete={vi.fn()}
        acceptanceCriteria={[two[1]]}
      />,
    );
    expect(document.activeElement).toBe(screen.getByRole('checkbox', { name: 'second' }));
  });

  it('closes a note that was tabbed out of', () => {
    vi.useFakeTimers();
    section({ acceptanceCriteria: [crit({ result: passed() })], stateOf: () => 'fresh' });
    const dialog = openChip('Passed on');
    fireEvent.blur(dialog, { relatedTarget: button('Add criterion') });
    act(() => vi.advanceTimersByTime(200));
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});

describe('the note of a chip', () => {
  const open = (item: AcceptanceCriterion, state: 'fresh' | 'older', words: string, onOpenRun = vi.fn()) => {
    section({ acceptanceCriteria: [item], stateOf: () => state, onOpenRun });
    return { dialog: openChip(words), onOpenRun };
  };

  it('tells what was seen, who saw it and on which commit, and opens the run', () => {
    const item = crit({ result: passed({ runId: 'r1' }) });
    const { dialog, onOpenRun } = open(item, 'fresh', 'Passed on 1a2b3c4');
    expect(document.activeElement).toBe(dialog);
    within(dialog).getByText('9 tickets shown');
    within(dialog).getByText('Frontend team, 26 Dec, 14:20');
    within(dialog).getByText('On 1a2b3c4');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Open the run' }));
    expect(onOpenRun).toHaveBeenCalledWith('r1');
  });

  it('says why an older result has to be checked again', () => {
    const { dialog } = open(crit({ result: passed() }), 'older', 'older version');
    expect(
      within(dialog).getByText('On 1a2b3c4. The branch has newer commits, so this has to be checked again.'),
    ).toBeTruthy();
  });

  it('names a person, says there is no note, and offers no run', () => {
    const item = crit({ result: passed({ note: null, commit: null, by: 'user' }) });
    const { dialog } = open(item, 'fresh', 'Passed');
    within(dialog).getByText('No note was written.');
    within(dialog).getByText('You, 26 Dec, 14:20');
    expect(within(dialog).queryByRole('button')).toBeNull();
  });

  it('says a tick alone is no proof', () => {
    section({ acceptanceCriteria: [crit({ done: true })] });
    const dialog = openChip('Ticked without a check');
    expect(within(dialog).getByText('Nobody recorded how this was checked. The tick alone is no proof.')).toBeTruthy();
  });

  it('lets a long note be scrolled from the keyboard', () => {
    const note = 'every filter the old address can hold. '.repeat(20).trim();
    const { dialog } = open(crit({ result: passed({ note }) }), 'fresh', 'Passed on');
    expect(within(dialog).getByText(note).getAttribute('tabindex')).toBe('0');
  });

  it('closes on Esc with the focus back on the chip, and on a click outside', () => {
    vi.useFakeTimers();
    const { dialog } = open(crit({ result: passed() }), 'fresh', 'Passed on');
    expect(fireEvent.keyDown(dialog, { key: 'Escape' })).toBe(false);
    expect(document.activeElement).toBe(button(/Passed on/));
    act(() => vi.advanceTimersByTime(200));
    expect(screen.queryByRole('dialog')).toBeNull();
    openChip('Passed on');
    fireEvent.mouseDown(document.body);
    act(() => vi.advanceTimersByTime(200));
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});

describe('the findings of the review', () => {
  const list = (props: Partial<ComponentProps<typeof FindingsSection>> = {}) => {
    const onSet = vi.fn();
    const view = render(<FindingsSection findings={[finding()]} onSet={onSet} {...props} />);
    return { ...view, onSet };
  };

  it('is not there without findings', () => {
    expect(list({ findings: [] }).container.textContent).toBe('');
  });

  it('marks or declines an open finding', async () => {
    const { onSet } = list();
    screen.getByText('Must fix');
    screen.getByText('Frontend team, 26 Dec, 14:20');
    await act(async () => {
      fireEvent.click(button('Mark as fixed'));
    });
    await act(async () => {
      fireEvent.click(button('Decline'));
    });
    expect(onSet.mock.calls).toEqual([
      ['f1', 'fixed'],
      ['f1', 'declined'],
    ]);
  });

  it('shows what is closed, counted, and can open it again', async () => {
    const { onSet } = list({
      findings: [
        finding({ mustFix: false, text: 'can wait' }),
        finding({ id: 'f2', state: 'fixed' }),
        finding({ id: 'f3', state: 'declined', by: 'user' }),
      ],
    });
    screen.getByText('1 open, 2 closed');
    screen.getByText('Can wait');
    screen.getByText('Fixed');
    screen.getByText('Declined');
    screen.getByText('You, 26 Dec, 14:20');
    await act(async () => {
      fireEvent.click(screen.getAllByRole('button', { name: 'Open again' })[0]);
    });
    expect(onSet).toHaveBeenCalledWith('f2', 'open');
  });

  it('shows saving, then that it could not save', async () => {
    let refuse = () => {};
    const onSet = vi.fn(() => new Promise<void>((_, reject) => (refuse = () => reject(new Error('no')))));
    list({ onSet });
    fireEvent.click(button('Mark as fixed'));
    expect(await screen.findByText('Saving')).toBeTruthy();
    await act(async () => refuse());
    expect(screen.getByText("Couldn't save. The finding is still open.")).toBeTruthy();
    expect(button('Try again')).toBeTruthy();
  });

  it('says when it is loading or could not be read', () => {
    list({ findings: [], loading: true }).unmount();
    const onReload = vi.fn();
    list({ findings: [], loadFailed: true, onReload });
    screen.getByText("Couldn't load the findings.");
    fireEvent.click(button('Try again'));
    expect(onReload).toHaveBeenCalled();
  });

  it('keeps its buttons off offline and without the right', () => {
    list({ offlineSince: '14:25' });
    screen.getByText('Not connected. This is what the board last said, at 14:25.');
    expect(button('Mark as fixed').getAttribute('aria-disabled')).toBe('true');
    cleanup();
    const { onSet } = list({ readOnly: true });
    screen.getByText('You can read this project, not change it.');
    fireEvent.click(button('Decline'));
    expect(onSet).not.toHaveBeenCalled();
  });

  it('says just now for what somebody else changed', () => {
    list({ findings: [finding({ state: 'declined', by: 'Ha Nguyen' })], changed: new Set(['f1']) });
    expect(screen.getByText('Ha Nguyen, just now')).toBeTruthy();
  });
});

describe('the criteria of a ticket, wired to the board', () => {
  const ticket = (criteria: AcceptanceCriterion[]) =>
    ({ id: 't1', projectId: 'p1', acceptanceCriteria: criteria }) as Ticket;
  const panel = (criteria: AcceptanceCriterion[]) => {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const wrapper = ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    );
    return render(<CriteriaPanel ticket={ticket(criteria)} onOpenRun={vi.fn()} />, { wrapper });
  };

  beforeEach(() => {
    api.getCriteriaState.mockReset().mockResolvedValue({ c1: 'older' });
    api.getFindings.mockReset().mockResolvedValue([]);
    api.setFindingState.mockReset().mockResolvedValue(undefined);
    api.mutate.mockReset().mockResolvedValue(undefined);
  });

  it('asks git how old the results are', async () => {
    panel([crit({ result: passed() })]);
    expect(screen.getByText('Passed, reading the version')).toBeTruthy();
    expect(await screen.findByRole('button', { name: 'Passed on an older version' })).toBeTruthy();
  });

  it('does not ask when nothing has a result', async () => {
    panel([crit()]);
    await waitFor(() => expect(api.getFindings).toHaveBeenCalled());
    expect(api.getCriteriaState).not.toHaveBeenCalled();
  });

  it('says the version is not known when git cannot say', async () => {
    api.getCriteriaState.mockRejectedValue(new Error('409'));
    panel([crit({ result: passed() })]);
    expect(await screen.findByText('Passed, version not known')).toBeTruthy();
  });

  it('shows the findings and sends a change', async () => {
    api.getFindings.mockResolvedValue([finding()]);
    panel([crit()]);
    fireEvent.click(await screen.findByRole('button', { name: 'Mark as fixed' }));
    await waitFor(() => expect(api.setFindingState).toHaveBeenCalledWith('t1', 'f1', 'fixed'));
    await waitFor(() => expect(api.getFindings).toHaveBeenCalledTimes(2));
  });

  it('sends a tick, and says since when the board is gone', async () => {
    panel([crit()]);
    fireEvent.click(screen.getByRole('checkbox'));
    await waitFor(() => expect(api.mutate).toHaveBeenCalledWith({ ticketId: 't1', criterionId: 'c1', done: true }));
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    act(() => {
      window.dispatchEvent(new Event('offline'));
    });
    screen.getByText(/Not connected\. This is what the board last said, at \d\d:\d\d\./);
  });
});

describe('words', () => {
  it('follows the result, never the tick', () => {
    expect(chipKind(crit(), undefined)).toBeNull();
    expect(chipKind(crit({ done: true, result: passed({ status: 'fail' }) }), 'fresh')).toBe('fail');
    expect(when(AT)).toBe('26 Dec, 14:20');
  });
});
