import { describe, expect, it } from 'vitest';
import { boardColor, contrastWithWhite, nameOf, NO_TEAM, roleOf, trailingNumber } from './cast';

const rgbOf = (hex: string) => [1, 3, 5].map((i) => Number.parseInt(hex.slice(i, i + 2), 16));

describe('the words of a character', () => {
  it('knows a role by the key of the server and by the design', () => {
    expect(roleOf('developer')).toEqual(roleOf('dev'));
    expect(roleOf('guest').sheet).toBe('mcp');
    expect(nameOf('security', 'Backend team', 'ask')).toBe('Security reviewer, Backend team, needs you');
    expect(nameOf('guest', 'Your Claude Code', 'work')).toBe('Your Claude Code, at work');
  });

  it('gives a role the user made the plain body and its own name, also one named like a built-in property', () => {
    expect(roleOf('release_notes_writer')).toEqual({ sheet: 'plain', name: 'Release notes writer' });
    expect(roleOf('constructor')).toEqual({ sheet: 'plain', name: 'Constructor' });
    expect(roleOf('').name).toBe('AI');
  });
});

describe("a team's colour", () => {
  it('is the grey of a team with none, also when it is not a colour', () => {
    for (const none of [null, '', 'red', '#12']) expect(boardColor(none)).toBe(NO_TEAM);
  });

  it('is darkened until white letters have 4.5:1', () => {
    for (const light of ['#FFF59D', '#ffffff', '#00ff00']) {
      expect(contrastWithWhite(rgbOf(boardColor(light)))).toBeGreaterThanOrEqual(4.5);
    }
    expect(boardColor('#4A48B8').toLowerCase()).toBe('#4a48b8');
  });
});

describe('the number a ticket key ends in', () => {
  it.each([
    ['KAN-145', 145],
    ['ticket:ALP-7', 7],
    ['A2-30', 30],
    ['007', 7],
    ['KAN-', Number.MAX_SAFE_INTEGER],
    ['', Number.MAX_SAFE_INTEGER],
    ['12a', Number.MAX_SAFE_INTEGER],
  ])('reads %s', (text, number) => {
    expect(trailingNumber(text)).toBe(number);
  });
});
