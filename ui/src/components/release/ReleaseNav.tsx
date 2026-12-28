/** The three pages of a release. */
export type ReleaseTab = 'goal' | 'release';

/** The links between the pages of a release; the open one is not a link. */
export function ReleaseNav({
  tab,
  draft,
  onTab,
}: Readonly<{ tab: ReleaseTab; draft: boolean; onTab: (tab: ReleaseTab) => void }>) {
  const item = (key: ReleaseTab, words: string) =>
    key === tab ? (
      <span className="gl-nav-here" aria-current="page">
        {words}
      </span>
    ) : (
      <button type="button" className="rl-link" onClick={() => onTab(key)}>
        {words}
      </button>
    );
  return (
    <nav className="gl-nav" aria-label="Pages of this release">
      {item('goal', 'Goal')}
      {/* the plan has no page until the team writes plans (gh-496) */}
      <button type="button" className="rl-link" aria-disabled="true" title="There is no plan yet">
        Plan
      </button>
      {item('release', 'Release')}
      {draft && <span className="gl-muted">No plan yet</span>}
    </nav>
  );
}
