// @vitest-environment jsdom
/** The states of design/detail/states.json for `rules.page.*`. */
import { ROLE_DIALOG } from '../../../utils/openDialogs';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { onlineManager, QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { AloneSettings } from '../../../types/aiAlone';

const http = vi.hoisted(() => ({ get: vi.fn(), patch: vi.fn() }));
vi.mock('../../../api/client', () => ({ client: http }));
const events = vi.hoisted(() => ({ tell: (_data: string) => undefined as void }));
vi.mock('../../../hooks/sseEvents', () => ({
  subscribeSSE: (listener: (data: string) => void) => {
    events.tell = listener;
    return () => undefined;
  },
}));

import { RulesPage } from './RulesPage';

const lists = {
  decides: ['Names in the code, the order of the work', 'Which role to call'],
  defaults: ['Then it goes on with the suggestion', 'Every ticket built on it carries the mark'],
};
const settings = (over: Partial<AloneSettings> = {}): AloneSettings => ({
  accounts: [],
  questionWaitMinutes: 10,
  maxTickets: 1,
  canChange: true,
  mayDecide: lists,
  mayDecideDefaults: lists,
  morningNote: '08:00',
  baseBranch: 'main',
  ...over,
});

let now = settings();
const onClose = vi.fn();
async function show(value = settings()) {
  now = value;
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <RulesPage projectId="kan" onClose={onClose} onTime={() => undefined} />
    </QueryClientProvider>,
  );
  await screen.findByText('Decides, and tells you');
}
const words = () => document.body.textContent ?? '';
const button = (name: string) => screen.getByRole('button', { name });
const sentence = () => screen.getByLabelText('A sentence of the rules') as HTMLInputElement;
const sent = (call = 0) => JSON.parse(JSON.stringify(http.patch.mock.calls[call][1]));

beforeEach(() => {
  http.get.mockImplementation(async () => ({ data: now }));
  http.patch.mockImplementation(async (_url: string, change: Partial<AloneSettings>) => {
    now = { ...now, ...change };
    return { data: now };
  });
});
afterEach(() => {
  cleanup();
  onlineManager.setOnline(true);
  vi.clearAllMocks();
});

it('normal: three lists, the last one fixed and marked with what the board stops', async () => {
  await show(settings({ baseBranch: 'develop' }));
  expect(words()).toContain('It asks with a suggestion and waits 10 minutes');
  expect(words()).toContain('Joining the release into developthe board stops this');
  expect(words()).toContain('Spending moneyasked of the AI');
  expect(words()).toContain('The board itself stops a push to develop');
  expect(screen.queryByRole('button', { name: /Spending money/ })).toBeNull();
});

it('dialog: the screen behind it leaves the keys to it', async () => {
  await show();
  const page = screen.getByRole('dialog', { name: 'What AI may do without you' });
  expect(page.matches(ROLE_DIALOG)).toBe(true);
});

it('adding: Enter stores the new sentence and says who added it', async () => {
  await show();
  fireEvent.click(screen.getAllByRole('button', { name: 'Add a sentence' })[0]);
  expect(button('Add').title).toBe('Write a sentence first');
  fireEvent.change(sentence(), { target: { value: ' Test names ' } });
  fireEvent.submit(sentence().form!);
  await waitFor(() => expect(words()).toContain('Added by you'));
  expect(sent().mayDecide.decides).toEqual([...lists.decides, 'Test names']);
  expect(button('Test names')).toBeTruthy();
});

it('editing and deleting: Esc leaves the sentence, Delete takes it out', async () => {
  await show();
  fireEvent.click(button('Which role to call'));
  fireEvent.keyDown(sentence(), { key: 'Escape' });
  expect(screen.queryByLabelText('A sentence of the rules')).toBeNull();
  expect(onClose).not.toHaveBeenCalled();
  fireEvent.click(button('Which role to call'));
  fireEvent.click(button('Delete'));
  await waitFor(() => expect(screen.queryByRole('button', { name: 'Which role to call' })).toBeNull());
  expect(sent().mayDecide.decides).toEqual([lists.decides[0]]);
});

it('editing_last, empty_ask: the last sentence asks first and can bring the defaults back', async () => {
  await show(settings({ mayDecide: { ...lists, decides: ['Mine'] } }));
  fireEvent.click(button('Mine'));
  expect(words()).toContain('This is the last sentence of the list.');
  fireEvent.click(button('Delete'));
  expect(words()).toContain('Bring back the default sentences?');
  expect(http.patch).not.toHaveBeenCalled();
  fireEvent.click(button('Keep my sentence'));
  fireEvent.click(button('Delete'));
  fireEvent.click(button('Bring them back'));
  await waitFor(() => expect(http.patch).toHaveBeenCalled());
  expect(sent().mayDecide.decides).toEqual(lists.decides);
});

it('failed: says that nothing changed and tries the same change again', async () => {
  await show();
  http.patch.mockRejectedValueOnce(new Error('no'));
  fireEvent.click(button('Which role to call'));
  fireEvent.click(button('Delete'));
  await waitFor(() => expect(screen.getByRole('alert').textContent).toContain("Couldn't save. Nothing was changed."));
  fireEvent.click(button('Try again'));
  await waitFor(() => expect(http.patch).toHaveBeenCalledTimes(2));
  expect(sent(1)).toEqual(sent(0));
});

it('note_time, note_off: the time is saved with Enter, Esc puts it back, empty sends none', async () => {
  await show();
  const time = () => screen.getByLabelText('Sent once a day, at') as HTMLInputElement;
  fireEvent.change(time(), { target: { value: '07:30' } });
  fireEvent.keyDown(time(), { key: 'Escape' });
  expect(time().value).toBe('08:00');
  fireEvent.change(time(), { target: { value: '25:00' } });
  expect(button('Save').title).toBe('Write a time such as 08:00');
  fireEvent.change(time(), { target: { value: '' } });
  expect(words()).toContain('Off. No note is sent.');
  fireEvent.submit(time().form!);
  await waitFor(() => expect(http.patch).toHaveBeenCalled());
  expect(sent()).toEqual({ morningNote: '' });
});

it('wait_always: with no waiting time the team never goes on by itself', async () => {
  await show(settings({ questionWaitMinutes: 0 }));
  expect(words()).toContain('It asks and waits for your answer.');
  expect(words()).not.toContain('Then it goes on with the suggestion');
});

it.each([
  ['no_right', settings({ canChange: false }), 'You can read this project, not change it.'],
  ['offline', settings(), 'Not connected. This is what the board last said'],
])('%s: the page is read only', async (name, value, said) => {
  await show(value);
  if (name === 'offline') act(() => void window.dispatchEvent(new Event('offline')));
  await waitFor(() => expect(words()).toContain(said));
  expect(screen.queryByRole('button', { name: 'Add a sentence' })).toBeNull();
  expect(screen.queryByRole('button', { name: 'Which role to call' })).toBeNull();
});

it('changed: says who changed the rules meanwhile', async () => {
  await show();
  now = settings({ morningNote: '09:00' });
  await act(async () => events.tell(JSON.stringify({ type: 'ai.alone', by: 'Ha Nguyen' })));
  await waitFor(() => expect(words()).toContain('Changed by Ha Nguyen just now.'));
});

it('load_failed: says so and reads again', async () => {
  // the query tries once more by itself
  http.get.mockRejectedValueOnce(new Error('down')).mockRejectedValueOnce(new Error('down'));
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <RulesPage projectId="kan" onClose={onClose} onTime={() => undefined} />
    </QueryClientProvider>,
  );
  await waitFor(() => expect(words()).toContain("Couldn't load the rules."), { timeout: 4000 });
  fireEvent.click(button('Try again'));
  await screen.findByText('Decides, and tells you');
  fireEvent.click(button('Back to Settings'));
  expect(onClose).toHaveBeenCalled();
});

it('editing: a list changed meanwhile never loses the other sentence', async () => {
  await show();
  fireEvent.click(button('Which role to call'));
  fireEvent.change(sentence(), { target: { value: 'Which role calls' } });
  // somebody else deletes the first sentence and adds one
  now = { ...now, mayDecide: { ...lists, decides: ['Which role to call', 'A new one'] } };
  act(() => events.tell('{"type":"ai.alone"}'));
  await waitFor(() => expect(words()).toContain('A new one'));
  fireEvent.keyDown(sentence(), { key: 'Enter' });
  fireEvent.submit(sentence().closest('form') ?? sentence());
  await waitFor(() => expect(http.patch).toHaveBeenCalled());
  expect(sent().may_decide?.decides ?? sent().mayDecide.decides).toContain('A new one');
});

it('note_time: an hour of one digit is sent with two', async () => {
  await show();
  const time = screen.getByLabelText('Sent once a day, at');
  fireEvent.change(time, { target: { value: '8:30' } });
  fireEvent.submit(time.closest('form') as HTMLFormElement);
  await waitFor(() => expect(http.patch).toHaveBeenCalled());
  expect(Object.values(sent())).toContain('08:30');
});

it('note_time: a time that is none brings the old one back and says why', async () => {
  await show();
  const time = screen.getByLabelText('Sent once a day, at') as HTMLInputElement;
  fireEvent.change(time, { target: { value: '25:00' } });
  fireEvent.submit(time.closest('form') as HTMLFormElement);
  expect(time.value).toBe('08:00');
  expect(words()).toContain('Write a time such as 08:00. Nothing was changed.');
  expect(http.patch).not.toHaveBeenCalled();
});

it('failed: “Try again” keeps the sentences others added meanwhile, and closes its field', async () => {
  await show();
  http.patch.mockRejectedValueOnce(new Error('down'));
  fireEvent.click(screen.getAllByRole('button', { name: 'Add a sentence' })[0]);
  fireEvent.change(sentence(), { target: { value: 'Mine' } });
  now = { ...now, mayDecide: { decides: [...lists.decides, 'Hers'], defaults: [...lists.defaults, 'Also hers'] } };
  fireEvent.click(button('Add'));
  // the failure reads the settings again, with what the others added
  await screen.findByRole('button', { name: 'Hers' });
  fireEvent.click(button('Try again'));
  await waitFor(() => expect(words()).toContain('Added by you'));
  expect(sent(1).mayDecide).toEqual({
    decides: [...lists.decides, 'Hers', 'Mine'],
    defaults: [...lists.defaults, 'Also hers'],
  });
  expect(screen.queryByLabelText('A sentence of the rules')).toBeNull();
});

it('editing: the typed words stay when the sentence is deleted meanwhile', async () => {
  await show();
  fireEvent.click(button('Which role to call'));
  fireEvent.change(sentence(), { target: { value: 'Which role to call, and when' } });
  now = { ...now, mayDecide: { ...lists, decides: [lists.decides[0]] } };
  act(() => events.tell(JSON.stringify({ type: 'ai.alone', project_id: 'kan', by: 'Ha' })));
  await waitFor(() => expect(words()).toContain('changed or deleted meanwhile'));
  expect(sentence().value).toBe('Which role to call, and when');
});

it('failed: words typed after it drop “Try again”, so older words are never sent', async () => {
  await show();
  http.patch.mockRejectedValueOnce(new Error('down'));
  fireEvent.click(screen.getAllByRole('button', { name: 'Add a sentence' })[0]);
  fireEvent.change(sentence(), { target: { value: 'Mine' } });
  fireEvent.click(button('Add'));
  await screen.findByRole('button', { name: 'Try again' });
  fireEvent.change(sentence(), { target: { value: 'Mine, but better' } });
  expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull();
  fireEvent.click(button('Add'));
  await waitFor(() => expect(words()).toContain('Added by you'));
  expect(sent(1).mayDecide.decides).toEqual([...lists.decides, 'Mine, but better']);
});

it('failed: “Try again” pressed at once waits until the settings were read again', async () => {
  await show();
  http.patch.mockRejectedValueOnce(new Error('down'));
  fireEvent.click(screen.getAllByRole('button', { name: 'Add a sentence' })[0]);
  fireEvent.change(sentence(), { target: { value: 'Mine' } });
  let answer = () => undefined as void;
  const theirs = { ...now, mayDecide: { ...lists, decides: [...lists.decides, 'Hers'] } };
  http.get.mockImplementationOnce(() => new Promise((read) => (answer = () => read({ data: theirs }))));
  fireEvent.click(button('Add'));
  fireEvent.click(await screen.findByRole('button', { name: 'Try again' }));
  expect(http.patch).toHaveBeenCalledTimes(1);
  await act(async () => answer());
  await waitFor(() => expect(words()).toContain('Added by you'));
  expect(sent(1).mayDecide.decides).toEqual([...lists.decides, 'Hers', 'Mine']);
});
