/** A frame somebody else holds is named in the refusal, with who holds it. */
import { expect, test } from 'vitest';
import { hold, type Frames } from './library';

test('the refusal names the person and the frame', async () => {
  const claim = () => Promise.reject({ response: { status: 423, data: { detail: { holder: 'Ada' } } } });
  const frames = {
    boards: () => [{ id: 'b1', name: 'Sign in' }],
    busy: () => false,
    inside: () => null,
    store: () => ({ load: async () => ({ saver: { claim } }), leave: async () => undefined }),
  } as unknown as Frames;
  await expect(hold(frames, ['b1'])).rejects.toThrow('Ada is editing “Sign in”. Try again when they finish.');
});
