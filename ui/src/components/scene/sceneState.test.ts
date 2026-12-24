import { describe, expect, it } from 'vitest';
import { sceneState, skyAt } from './sceneState';

describe('sceneState', () => {
  it('picks the sky by the hour', () => {
    expect([4, 5, 7, 8, 16, 17, 18, 19, 0].map(skyAt)).toEqual([
      'night',
      'dawn',
      'dawn',
      'day',
      'day',
      'dusk',
      'dusk',
      'night',
      'night',
    ]);
  });

  it('draws what there is, up to the caps, and an empty lake without numbers', () => {
    const noon = new Date(2026, 11, 24, 12);
    expect(sceneState({ doneToday: 100, aiWorking: 3, inReview: 9 }, noon)).toEqual({
      sky: 'day',
      lanterns: 30,
      fireflies: 3,
      windows: 8,
    });
    expect(sceneState(null, noon)).toMatchObject({ lanterns: 0, fireflies: 0, windows: 0 });
  });
});
