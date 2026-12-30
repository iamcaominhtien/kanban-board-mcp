/** The characters of one lock screen. */
import { useState } from 'react';
import { Answers } from '../characters/answers';
import { useCastLog } from '../characters/stage';
import type { Movement } from '../settings';
import type { HomeSnapshot } from '../types';

/** Returns what the characters of the lock screen do, from the runs of this reading and the answers given. */
export function useStage(data: HomeSnapshot | null, movement: Movement, answers?: Answers) {
  const [own] = useState(() => new Answers());
  return useCastLog(data, movement, answers ?? own);
}
