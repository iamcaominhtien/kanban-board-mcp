// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Checkin, CheckinLine } from '../../types/assist';
import { HowItGoes, told, whyOff } from './HowItGoes';
import { clockText } from './roundText';

const shown = vi.hoisted(() => ({
  line: undefined as unknown,
  online: true,
  pending: false,
  failed: false,
  ask: vi.fn(),
  options: {} as { networkMode?: string },
}));
vi.mock('../../api/assist', () => ({
  assistApi: {},
  assistKeys: { checkin: (id: string) => ['checkin', id] },
  useCheckinLine: () => ({ data: shown.line, dataUpdatedAt: Date.parse('2026-10-14T09:00:00') }),
}));
vi.mock('../../hooks/useOnline', () => ({ useOnline: () => shown.online }));
vi.mock('@tanstack/react-query', () => ({
  useQueryClient: () => ({ invalidateQueries: vi.fn() }),
  useMutation: (options: { networkMode?: string }) => {
    shown.options = options;
    return { mutate: shown.ask, isPending: shown.pending, isError: shown.failed };
  },
}));

const at = (hour: number, minute = 0) => new Date(2026, 9, 14, hour, minute).toISOString();
const clock = (hour: number, minute = 0) => clockText(new Date(at(hour, minute)));
const NOW = new Date(2026, 9, 14, 10, 0);

const checkin = (over: Partial<Checkin> = {}): Checkin => ({
  id: 'c1',
  askedBy: null,
  askedAt: at(9, 30),
  answeredAt: null,
  answer: null,
  blocked: null,
  reason: null,
  state: 'asked',
  known: { command: null },
  ...over,
});

const line = (over: Partial<CheckinLine> = {}): CheckinLine => ({
  ticketId: 'KAN-1',
  team: 'Frontend team',
  checkin: null,
  answered: null,
  run: { id: 'r1', state: 'running', endedAt: null },
  lastStep: { text: 'Ran the tests', at: at(9, 20) },
  tasks: null,
  tasksOf: null,
  outside: null,
  limitUntil: null,
  off: null,
  explains: null,
  commandSince: null,
  moved: false,
  ...over,
});

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(NOW);
  Object.assign(shown, { line: line(), online: true, pending: false, failed: false });
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.clearAllMocks();
});

const section = () => screen.getByTestId('how-it-goes').textContent ?? '';
const ask = () => screen.getByRole('button', { name: /^Ask(ing| the team)$/ });

describe('what "How it goes" says', () => {
  it('tells the last answer of the team before its last step', () => {
    const answered = checkin({ state: 'answered', answer: 'Half done.', answeredAt: at(9, 45) });
    expect(told(line({ checkin: answered, answered }), NOW)).toMatchObject({ when: clock(9, 45), words: 'Half done.' });
    expect(told(line(), NOW)).toMatchObject({ when: clock(9, 20), words: 'Ran the tests.' });
    expect(told(line({ lastStep: null }), NOW)).toMatchObject({ when: 'now', words: 'It has no step yet.' });
  });

  it.each([
    ['command', 'A command has been running for 12 minutes.'],
    ['question', 'It asked you a question and waits for your answer.'],
    ['paused', 'The team is paused.'],
  ] as const)('says what the board knows of a %s without asking', (explains, words) => {
    // the check-in saw another command: the sentence is about the one that runs now
    const known = { command: { name: 'npm test', since: at(8, 0) } };
    const latest = checkin({ state: 'not_needed', reason: explains, known });
    expect(told(line({ checkin: latest, explains, commandSince: at(9, 48) }), NOW)).toMatchObject({
      words,
      note: 'The board knew this, so the team was not asked.',
    });
  });

  it('does not tell an old reason as if it still held', () => {
    const latest = checkin({ state: 'not_needed', reason: 'paused' });
    expect(told(line({ checkin: latest }), NOW).words).toBe('Ran the tests.');
  });

  it('says that a team did not answer, with its last step', () => {
    const said = told(line({ checkin: checkin({ state: 'no_answer' }) }), NOW);
    expect(said).toMatchObject({ face: 'board', who: 'Board AI', when: clock(9, 45) });
    expect(said.words).toBe(
      `no answer from the Frontend team since ${clock(9, 30)}. Its last step: Ran the tests, ${clock(9, 20)}.`,
    );
  });

  it('no longer tells the silence once the run has done something since the question', () => {
    const said = told(line({ checkin: checkin({ state: 'no_answer' }), moved: true }), NOW);
    expect(said).toMatchObject({ face: 'team', words: 'Ran the tests.' });
  });

  it('after a silence, tells a step that is newer than what the team last said', () => {
    const answered = checkin({ state: 'answered', answer: 'Half done.', answeredAt: at(9) });
    const latest = checkin({ state: 'no_answer' });
    const lastStep = { text: 'Went on', at: at(9, 40) };
    expect(told(line({ checkin: latest, answered, lastStep, moved: true }), NOW).words).toBe('Went on.');
  });

  it('puts one mark after a last step that ends in a period', () => {
    const lastStep = { text: 'Working on it.', at: at(9, 20) };
    const said = told(line({ checkin: checkin({ state: 'no_answer' }), lastStep }), NOW);
    expect(said.words).toContain(`Its last step: Working on it, ${clock(9, 20)}.`);
  });

  it('says when a question did not reach the team, and when the team waits for the person', () => {
    const lost = checkin({ state: 'not_needed', reason: 'not_live', askedAt: at(9, 55) });
    expect(told(line({ checkin: lost }), NOW).note).toContain('did not reach it');
    const long = checkin({ state: 'not_needed', reason: 'not_live', askedAt: at(9, 30) });
    expect(told(line({ checkin: long }), NOW).note).toBeUndefined();
    expect(told(line({ off: 'waits' }), NOW).note).toContain('Write it in a comment below.');
  });

  it('tells an ended run and an AI from outside as they are', () => {
    const over = { id: 'r1', state: 'finished', endedAt: at(9) };
    expect(told(line({ run: over, tasks: '2 of 4', tasksOf: 'criteria' }), NOW).words).toBe(
      'The run ended. 2 of 4 criteria are ticked.',
    );
    expect(told(line({ run: over }), NOW).words).toBe('The run ended.');
    const outside = { label: 'Claude Code on a laptop', lastSeen: at(9, 59) };
    expect(told(line({ outside }), NOW)).toMatchObject({
      face: 'outside',
      who: 'Your Claude Code on a laptop',
      words: 'last sign of life 1 minute ago.',
    });
  });

  it.each(['Outside AI', 'Outside AI 2'])('does not call the AI that sent no name "Your %s"', (label) => {
    const outside = { label, lastSeen: at(9, 59) };
    expect(told(line({ outside }), NOW).who).toBe(label);
  });

  it.each([
    ['no_right', 'You can read this project, not change it'],
    ['outside', 'It works in your own window, so the board cannot ask it'],
    ['no_run', 'No team works on this ticket now'],
    ['not_started', 'The team has not started yet'],
    ['waits', 'The team already waits for your answer'],
    ['limit', 'Held back by your limit'],
  ] as const)('says why it cannot ask: %s', (off, why) => {
    expect(whyOff(line({ off }), true)).toBe(why);
  });

  it('names the time a limit ends', () => {
    expect(whyOff(line({ off: 'limit', limitUntil: at(11) }), true)).toBe(`Held back by your limit until ${clock(11)}`);
    expect(whyOff(line(), false)).toBe('Not connected');
    expect(whyOff(line(), true)).toBeNull();
  });
});

describe('the section', () => {
  it('asks the team on a press, and says it uses the plan', () => {
    render(<HowItGoes ticketId="KAN-1" />);
    expect(section()).toContain(`Frontend team, ${clock(9, 20)}: Ran the tests.`);
    expect(section()).toContain('Uses your Claude plan');
    fireEvent.click(ask());
    expect(shown.ask).toHaveBeenCalledTimes(1);
  });

  it('takes no press while a question is on its way', () => {
    shown.line = line({ checkin: checkin() });
    render(<HowItGoes ticketId="KAN-1" />);
    expect(ask().textContent).toBe('Asking');
    expect(ask().getAttribute('aria-busy')).toBe('true');
    fireEvent.click(ask());
    expect(shown.ask).not.toHaveBeenCalled();
  });

  it('says why the button is off, and takes no press', () => {
    shown.line = line({ off: 'no_right' });
    render(<HowItGoes ticketId="KAN-1" />);
    expect(section()).toContain('You can read this project, not change it.');
    fireEvent.click(ask());
    expect(shown.ask).not.toHaveBeenCalled();
  });

  it('shows the team with a round face', () => {
    render(<HowItGoes ticketId="KAN-1" />);
    const face = document.querySelector<HTMLElement>('.hig-ai > span');
    expect(face?.style.borderRadius).toBe('50%');
  });

  it.each([
    ['the board knew', checkin({ state: 'not_needed' }), 'question'],
    [
      'the question got lost',
      checkin({ state: 'not_needed', reason: 'not_live', askedAt: new Date().toISOString() }),
      null,
    ],
  ] as const)('sets the note under the line apart from it: %s', (_what, latest, explains) => {
    shown.line = line({ checkin: latest, explains });
    render(<HowItGoes ticketId="KAN-1" />);
    expect(document.querySelector('.hig-words > p + p')?.className).toBe('hig-under');
  });

  it.each([
    ['offline', 'warn'],
    ['failed', 'bad'],
  ] as const)('marks the %s banner with a warning sign, without a class another screen styles', (what, tone) => {
    shown.online = what !== 'offline';
    shown.failed = what === 'failed';
    render(<HowItGoes ticketId="KAN-1" />);
    const banner = document.querySelector('.hig-note');
    expect(banner?.classList.contains(`hig-${tone}`)).toBe(true);
    // `is-warn` is a chip's class on the Ideas screen: it would squeeze the banner to one line of 21 px
    expect(banner?.classList.contains(`is-${tone}`)).toBe(false);
    expect(banner?.querySelector('svg')).not.toBeNull();
    expect(banner?.querySelector('.hig-grow + .hig-link') !== null).toBe(what === 'failed');
  });

  it('leaves the focus where somebody is typing when a press fails', () => {
    const field = document.body.appendChild(document.createElement('textarea'));
    field.focus();
    shown.failed = true;
    render(<HowItGoes ticketId="KAN-1" />);
    expect(document.activeElement).toBe(field);
    field.remove();
  });

  it('says that a failed press changed nothing, and tries again', () => {
    shown.failed = true;
    render(<HowItGoes ticketId="KAN-1" />);
    expect(screen.getByRole('alert').textContent).toContain('Nothing was changed.');
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Try again' }));
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    // the button goes with the message: the focus stays in the section
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Ask the team' }));
    expect(shown.ask).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['not connected', false, line()],
    ['held back by the limit', true, line({ off: 'limit' })],
  ])('offers no second try while asking is off: %s', (_what, online, given) => {
    shown.failed = true;
    shown.online = online;
    shown.line = given;
    render(<HowItGoes ticketId="KAN-1" />);
    expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('never leaves a press waiting to go out on reconnect', () => {
    render(<HowItGoes ticketId="KAN-1" />);
    expect(shown.options.networkMode).toBe('always');
  });

  it('says that it shows the last thing heard while not connected', () => {
    shown.online = false;
    render(<HowItGoes ticketId="KAN-1" />);
    expect(section()).toContain(`Not connected. This is what the board last said, at ${clock(9)}.`);
    fireEvent.click(ask());
    expect(shown.ask).not.toHaveBeenCalled();
  });

  it.each([
    ['no line yet', undefined],
    ['a ticket nobody works on', line({ run: null })],
  ])('shows nothing for %s', (_what, given) => {
    shown.line = given;
    render(<HowItGoes ticketId="KAN-1" />);
    expect(screen.queryByTestId('how-it-goes')).toBeNull();
  });
});
