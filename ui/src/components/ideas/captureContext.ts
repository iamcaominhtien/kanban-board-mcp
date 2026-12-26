import { createContext, useContext } from 'react';
import type { IdeaSource, IdeaSourceRef } from '../../types/idea';

/** What Quick add starts with. */
export interface CapturePrefill {
  title?: string;
  /** The highlighted text as a Markdown quote. */
  description?: string;
  /** undefined: the project you are in; null: no project. */
  projectId?: string | null;
  source?: IdeaSource;
  sourceRef?: IdeaSourceRef;
}

export interface CaptureApi {
  /** Open Quick add, optionally filled in (a highlighted text). */
  open: (prefill?: CapturePrefill) => void;
  /**
   * Says that a bar on the highlighted text has its own "Make idea", so the floating one stays away.
   * @returns Takes it back.
   */
  claim: () => () => void;
  /** False without a provider: "Make idea" is not offered. */
  available: boolean;
}

const NONE: CaptureApi = { open: () => undefined, claim: () => () => undefined, available: false };

/** Carries Quick add from its provider to every place that can start an idea. */
export const CaptureContext = createContext<CaptureApi>(NONE);

/** Quick add from anywhere. Without a provider (tests, previews) it does nothing. */
export function useIdeaCapture(): CaptureApi {
  return useContext(CaptureContext);
}
