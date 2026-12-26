import { describe, expect, it } from 'vitest';
import { loadFailure } from './loadFailure';

describe('a drawing that did not load', () => {
  it('is called gone only when the server says so', () => {
    expect(loadFailure({ response: { status: 404 } }, 'sketch').title).toBe('Sketch not found');
    for (const error of [new Error('Network Error'), { response: { status: 502 } }])
      expect(loadFailure(error, 'diagram').title).toBe('Diagram could not be loaded');
  });
});
