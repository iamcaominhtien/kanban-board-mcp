import { describe, expect, it } from 'vitest';
import { answerErrorText } from './errorText';

describe('answerErrorText', () => {
  it('drops what a signed-out CLI printed', () => {
    const said = 'Claude Code is signed out. Sign it in, then try again: Not logged in · Please run /login';
    expect(answerErrorText(said)).toBe('Claude Code is signed out. Sign it in, then try again.');
  });

  it('keeps every other message, and has words for none', () => {
    expect(answerErrorText('Claude Code exited with code 1: boom')).toBe('Claude Code exited with code 1: boom');
    expect(answerErrorText(null)).toBe('Claude Code did not answer.');
  });
});
