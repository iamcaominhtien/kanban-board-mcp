// @vitest-environment jsdom
import { render, screen } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { LockView } from '../lock/LockView';
import { boxOf } from '../layout';
import { createElement } from 'react';
import table from './colours.json';
import { offered, paintingOf, previewOf } from './paintings';
import { installPaintings, paintingCss, variablesOf } from './styles';

const colour = (painting: string, name: string) =>
  table.colours.find((row) => row.name === name)!.values[table.paintings.indexOf(painting)];

describe('the table of colours', () => {
  it('has thirty colours, one column for each painting', () => {
    expect(table.colours).toHaveLength(30);
    expect(table.colours.every((row) => row.values.length === table.paintings.length)).toBe(true);
  });

  it('gives The Starry Night the colours of the tokens', () => {
    const tokens = readFileSync(join(process.cwd(), 'src/home/tokens.css'), 'utf8');
    for (const row of table.colours) expect(tokens).toContain(`${row.token}: ${row.values[0]};`);
    expect(variablesOf('starry')).toEqual({});
    expect(paintingCss()).not.toContain("data-painting='starry'");
  });

  it('gives no two meanings the same colour in one painting', () => {
    const meanings = ['needs you', 'work', 'done', 'review', 'own AI', 'overdue', 'red'];
    for (const painting of table.paintings) {
      const used = meanings.map((name) => colour(painting, name));
      expect(new Set(used).size, painting).toBe(meanings.length);
    }
  });

  it('keeps "needs you" warm, and gives the Snowy city its small corners', () => {
    expect(variablesOf('flowers')['--orange']).toBe('#f0803a');
    expect(variablesOf('city')['--radius-24']).toBe('6px');
    expect(variablesOf('lilies')['--radius-24']).toBeUndefined();
  });

  it('puts the rules into the page once', () => {
    installPaintings();
    installPaintings();
    expect(document.querySelectorAll('#home-paintings')).toHaveLength(1);
    expect(document.getElementById('home-paintings')?.textContent).toContain(".desk[data-painting='flowers']");
  });
});

describe('the chosen painting', () => {
  afterEach(() => localStorage.clear());

  it('is The Starry Night for a name this version does not know', () => {
    for (const value of ['rothko', '', undefined, 7, null]) expect(paintingOf(value)).toBe('starry');
  });

  it('offers only paintings that have their files and their small picture', () => {
    expect(offered()[0]).toBe('starry');
    for (const id of offered()) expect(previewOf(id), id).toBeDefined();
  });

  it('is worn by the lock screen', () => {
    const box = boxOf(1600, 1000);
    render(
      createElement(LockView, {
        preview: true,
        background: 'rothko',
        box,
        data: null,
        state: 'ready',
        since: null,
        now: 0,
        prefs: { show: 'picture', titles: 'shown' },
      }),
    );
    expect(document.querySelector('.desk')?.getAttribute('data-painting')).toBe('starry');
    expect(screen.queryByRole('main')).toBeNull();
  });
});
