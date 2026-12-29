/** "Context used": a ring for how full each run's context is, the fullest first. */
import { short } from './format';
import { rings } from './moreArt';
import { opener } from './open';
import type { WidgetProps } from './types';
import { Art, Empty, Frame, Head } from './Widget';

/** How full the context of each open run is. */
export function ContextUsed(props: WidgetProps) {
  const runs = [...(props.snapshot?.context ?? [])].sort((a, b) => b.percent - a.percent);
  const [first] = runs;
  const said = runs.map((r) => `${r.key} ${r.percent}%`).join(', ');
  return (
    <Frame
      {...props}
      id="context"
      name="Context used"
      tone="navy"
      what="the runs"
      title={said || undefined}
      empty={!first}
      onOpen={first && opener(props, first.key)}
      openLabel="Open Context used"
    >
      {first ? (
        <>
          <Art size="2x1">{rings(runs.slice(0, 3))}</Art>
          <Head right="%">{runs.length > 3 ? `Context used, ${short(runs.length)} runs` : 'Context used'}</Head>
          <span className="sr">{said}</span>
        </>
      ) : (
        <Empty title="Context used" words="No run is open." />
      )}
    </Frame>
  );
}
