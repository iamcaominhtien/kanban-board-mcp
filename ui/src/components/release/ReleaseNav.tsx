/** The three pages of a release. */
export type ReleaseTab = 'goal' | 'plan' | 'release';

/** The links between the pages of a release; the open one is not a link. The plan is one once there is a plan. */
export function ReleaseNav({
  tab,
  plan,
  onTab,
}: Readonly<{ tab: ReleaseTab; plan: boolean; onTab: (tab: ReleaseTab) => void }>) {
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
      {plan || tab === 'plan' ? (
        item('plan', 'Plan')
      ) : (
        <button type="button" className="rl-link" aria-disabled="true" title="There is no plan yet">
          Plan
        </button>
      )}
      {item('release', 'Release')}
      {!plan && <span className="gl-muted">No plan yet</span>}
    </nav>
  );
}
