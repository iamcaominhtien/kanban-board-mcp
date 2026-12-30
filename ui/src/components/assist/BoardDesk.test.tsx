// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Desk, HealthPanel } from '../../types/assist';
import { AskBar, ChoseOff, FirstLook, greeting, OnThisBoard, TeamsSay } from './BoardDesk';
import { headOf } from './boardHead';

const api = vi.hoisted(() => ({ choose: vi.fn(async () => {}) }));
vi.mock('../../api/assist', () => ({ assistApi: api }));
vi.mock('./assistUi', () => ({ TicketPill: ({ id }: { id: string }) => <span>{id}</span> }));

const desk = (over: Partial<Desk> = {}): Desk => ({
  day: {
    text: ['2 tickets are stuck, 1 is late.', 'I tidied 4 things this morning.', '3 things need your yes.'],
    greet: true,
    byAi: false,
    at: null,
    nextLook: null,
    nextFull: null,
  },
  done: { total: 0, since: '2026-10-13T08:00:00Z' },
  teams: [],
  mode: 'help',
  chosen: '2026-10-01T08:00:00Z',
  chosenBy: 'An Nguyen',
  canChange: true,
  noTeam: false,
  ...over,
});

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(2026, 9, 14, 8, 12));
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.clearAllMocks();
});

describe('the lines of today', () => {
  it('greets by the clock of the person', () => {
    expect(greeting(new Date(2026, 9, 14, 11, 59))).toBe('Good morning.');
    expect(greeting(new Date(2026, 9, 14, 12, 0))).toBe('Good afternoon.');
    expect(greeting(new Date(2026, 9, 14, 18, 0))).toBe('Good evening.');
  });

  const head = (of: Desk) =>
    headOf({
      project: 'Kanban Redesign',
      panel: { rounds: [], schedule: { time: '08:00' }, nextLook: null, nextFull: null } as unknown as HealthPanel,
      desk: of,
      running: false,
      news: 0,
      waiting: 3,
      first: false,
    });

  it('puts the greeting before the first of the three lines, and tints those that report', () => {
    expect(head(desk()).lines).toEqual([
      { text: 'Good morning. 2 tickets are stuck, 1 is late.' },
      { text: 'I tidied 4 things this morning.', tone: 'done' },
      { text: '3 things need your yes.', tone: 'need' },
    ]);
    expect(head(desk()).figure).toBe('ask');
  });
});

describe('a board that is off', () => {
  it('takes no greeting and leads to the settings', () => {
    const onSettings = vi.fn();
    const off = desk({ mode: 'off' });
    off.day = { ...off.day, greet: false, text: ['Board AI is off on this board.'] };
    const said = headOf({
      project: 'Kanban Redesign',
      panel: { rounds: [], schedule: { time: '08:00' }, nextLook: null, nextFull: null } as unknown as HealthPanel,
      desk: off,
      running: false,
      news: 0,
      waiting: 0,
      first: false,
    });
    expect(said.lines).toEqual([{ text: 'Board AI is off on this board.' }]);
    expect(said.sub).toBe('It looks at nothing by itself. “Check the board now” counts once, and changes nothing.');
    expect(said.figure).toBe('rest');
    render(<ChoseOff desk={off} onSettings={onSettings} />);
    expect(screen.getByTestId('chose-off').textContent).toContain('An Nguyen chose “Not here”');
    fireEvent.click(screen.getByRole('button', { name: 'Settings' }));
    expect(onSettings).toHaveBeenCalled();
    render(<TeamsSay desk={off} onLeave={() => {}} />);
    expect(screen.getByTestId('teams-say').textContent).toContain('Nothing. It asks nobody while it is off.');
  });

  it('asks for a question when the field is empty', () => {
    const onAsk = vi.fn();
    render(<AskBar onAsk={onAsk} />);
    const button = screen.getByRole('button', { name: 'Ask' });
    expect(button.getAttribute('aria-disabled')).toBe('true');
    expect(button.getAttribute('title')).toBe('Write a question first');
    fireEvent.submit(screen.getByLabelText('Ask Board AI').closest('form')!);
    expect(onAsk).not.toHaveBeenCalled();
  });
});

describe('the first look', () => {
  const show = (over: { canChange?: boolean; noTeam?: boolean } = {}) => {
    const onChosen = vi.fn(async () => {});
    render(<FirstLook projectId="p1" canChange noTeam={false} nextFull={null} onChosen={onChosen} {...over} />);
    return onChosen;
  };
  const choose = (name: string) =>
    act(async () => void fireEvent.click(screen.getByRole('button', { name: `Choose: ${name}` })));

  it.each([
    ['Only tell me', 'tell'],
    ['Help me', 'help'],
    ['Not here', 'off'],
  ])('writes the choice "%s" as %s, as a first choice', async (name, mode) => {
    const onChosen = show();
    await choose(name);
    expect(api.choose).toHaveBeenCalledWith('p1', mode, true);
    expect(onChosen).toHaveBeenCalled();
  });

  it('says that Help me is suggested and uses the Claude plan', () => {
    show();
    const card = screen.getByTestId('card-help').textContent;
    expect(card).toContain('Suggested');
    expect(card).toContain('Uses your Claude plan');
    expect(screen.getByTestId('card-tell').textContent).toContain('Free. No AI is used.');
  });

  it('lets a reader choose nothing and says why', async () => {
    show({ canChange: false });
    await choose('Help me');
    expect(api.choose).not.toHaveBeenCalled();
    expect(screen.getByTestId('first-look').textContent).toContain('You can read this project, not change it.');
  });

  it('says that somebody else chose first and leads on', async () => {
    api.choose.mockRejectedValueOnce({ response: { status: 409 } });
    const onChosen = show();
    await choose('Help me');
    expect(screen.getByRole('alert').textContent).toContain('Somebody else already chose');
    await act(async () => void fireEvent.click(screen.getByRole('button', { name: 'Open Board AI' })));
    expect(onChosen).toHaveBeenCalled();
  });

  it('says that nothing was changed when the choice could not be saved, and tries again', async () => {
    api.choose.mockRejectedValueOnce(new Error('No connection'));
    show();
    await choose('Not here');
    expect(screen.getByRole('alert').textContent).toContain("Couldn't save your choice. Nothing was changed.");
    await act(async () => void fireEvent.click(screen.getByRole('button', { name: 'Try again' })));
    expect(api.choose).toHaveBeenLastCalledWith('p1', 'off', true);
  });
});

describe('what the teams say', () => {
  it('says why it is empty', () => {
    render(<TeamsSay desk={desk({ noTeam: true })} onLeave={() => {}} />);
    expect(screen.getByTestId('teams-say').textContent).toContain('This project has no AI team');
  });

  it('shows an answer and, asked for, what was asked', () => {
    const team = {
      id: 'c1',
      ticketId: 'KAN-140',
      team: 'Frontend team',
      at: '2026-10-14T07:02:00Z',
      answer: 'The tests run now.',
      blocked: false,
      question: 'How is it going?',
    };
    render(<TeamsSay desk={desk({ teams: [team] })} onLeave={() => {}} />);
    expect(screen.getByTestId('team-answer').textContent).toContain('“The tests run now.”');
    expect(screen.queryByText('How is it going?')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /^How I asked/ }));
    expect(screen.getByText('How is it going?')).toBeTruthy();
  });
});

describe('the field that asks', () => {
  it('sends what was typed and empties itself; an empty field sends nothing', () => {
    const onAsk = vi.fn();
    render(<AskBar onAsk={onAsk} />);
    const field = screen.getByLabelText('Ask Board AI') as HTMLInputElement;
    fireEvent.submit(field.closest('form')!);
    expect(onAsk).not.toHaveBeenCalled();
    fireEvent.change(field, { target: { value: ' What is late? ' } });
    fireEvent.submit(field.closest('form')!);
    expect(onAsk).toHaveBeenCalledWith('What is late?');
    expect(field.value).toBe('');
  });
});

describe('the three choices in the settings', () => {
  it('shows the one that holds and writes another, not as a first choice', async () => {
    const onSaved = vi.fn(async () => {});
    render(<OnThisBoard projectId="p1" mode="help" canChange onSaved={onSaved} onError={() => {}} />);
    expect((screen.getByRole('radio', { name: 'Help me' }) as HTMLInputElement).checked).toBe(true);
    await act(async () => void fireEvent.click(screen.getByRole('radio', { name: 'Not here' })));
    expect(api.choose).toHaveBeenCalledWith('p1', 'off', false);
    expect(onSaved).toHaveBeenCalled();
  });

  it('sets it again when the marked choice is pressed', async () => {
    render(<OnThisBoard projectId="p1" mode="help" canChange onSaved={async () => {}} onError={() => {}} />);
    await act(async () => void fireEvent.click(screen.getByRole('radio', { name: 'Help me' })));
    expect(api.choose).toHaveBeenCalledTimes(1);
    expect(api.choose).toHaveBeenCalledWith('p1', 'help', false);
  });
});
