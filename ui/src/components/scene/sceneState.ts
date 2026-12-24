/** What the night lake shows: the sky of the hour and how many lanterns, fireflies and lit windows. */

export type Sky = 'dawn' | 'day' | 'dusk' | 'night';

export interface SceneState {
  sky: Sky;
  lanterns: number;
  fireflies: number;
  windows: number;
}

export interface SceneCounts {
  doneToday: number;
  aiWorking: number;
  inReview: number;
}

/** The most of each thing the picture draws. */
export const SCENE_CAPS = { lanterns: 30, fireflies: 20, windows: 8 } as const;

/** The sky at an hour of the day (0 to 23). */
export function skyAt(hour: number): Sky {
  if (hour >= 5 && hour < 8) return 'dawn';
  if (hour >= 8 && hour < 17) return 'day';
  if (hour >= 17 && hour < 19) return 'dusk';
  return 'night';
}

/** The picture for a board's numbers at a moment; `null` counts draw the empty lake. */
export function sceneState(counts: SceneCounts | null, now: Date): SceneState {
  return {
    sky: skyAt(now.getHours()),
    lanterns: Math.min(counts?.doneToday ?? 0, SCENE_CAPS.lanterns),
    fireflies: Math.min(counts?.aiWorking ?? 0, SCENE_CAPS.fireflies),
    windows: Math.min(counts?.inReview ?? 0, SCENE_CAPS.windows),
  };
}
