import { describe, expect, it } from 'vitest';
import { extractError } from './extractError';

const refused = (detail: unknown) => ({ message: 'Request failed', response: { data: { detail } } });

describe('extractError', () => {
  it('is always a text, whatever the shape of the refusal', () => {
    expect(extractError(refused('Not found'))).toBe('Not found');
    expect(extractError(refused({ code: 'x', message: 'Not now' }))).toBe('Not now');
    expect(extractError(refused([{ loc: ['ref'], msg: 'Too long' }, { msg: 'Too many' }]))).toBe('Too long. Too many');
    expect(extractError(refused([{ odd: 1 }]))).toBe('Request failed');
    expect(extractError(refused({ odd: 1 }))).toBe('Request failed');
    expect(extractError('plain')).toBe('plain');
  });
});
