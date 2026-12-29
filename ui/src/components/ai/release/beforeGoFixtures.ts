/** A list before Go, for tests: a release that runs, with nothing ticked. */
import type { BeforeGo, BeforeGoLine } from '../../../types/aiReleases';

const KEYS = ['checks', 'tickets', 'last_pass', 'notes', 'findings', 'pictures'] as const;

/** The six lines, all open or all `done`, with `over` on top. */
export const lines = (over: Partial<Record<BeforeGoLine['key'], Partial<BeforeGoLine>>> = {}, done = false) =>
  KEYS.map<BeforeGoLine>((key) => ({ key, ok: done, state: done ? 'done' : 'open', ...over[key] }));

/** A whole answer of the board, with `over` on top. */
export const beforeGo = (over: Partial<BeforeGo> = {}): BeforeGo => ({
  ok: false,
  state: 'running',
  lines: lines(),
  handover: 'pr',
  version: '5.12',
  branch: 'release/5.12',
  baseBranch: 'main',
  pr: null,
  bugs: [],
  pictures: [],
  afterPass: false,
  failed: null,
  closedPr: null,
  ci: [],
  sent: null,
  canChange: true,
  ...over,
});
