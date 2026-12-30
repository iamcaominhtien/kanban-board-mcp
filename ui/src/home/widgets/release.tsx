/** "Release": the road of the release that goes on, a stone for each ticket. A click opens it in the app. */
import { releaseAsks } from '../characters/stage';
import { LeadOnRoad } from '../characters/standing';
import type { HomeRelease } from '../types';
import { short } from './format';
import { road } from './moreArt';
import { opener } from './open';
import type { WidgetProps } from './types';
import { Art, Empty, Frame } from './Widget';

const isReady = (r: HomeRelease) => r.total > 0 && r.in === r.total;

/**
 * "7 of 11 in, 1 at work, 1 set aside".
 * @param asked - A question of the release waits for an answer.
 */
export function counts(r: HomeRelease, asked = false): string {
  const of = `${short(r.in)} of ${short(r.total)} in`;
  if (asked) return `${of}, waits for you`;
  if (r.state === 'paused') return `${of}, paused`;
  return isReady(r) ? `${of}. Go can start.` : `${of}, ${short(r.atWork)} at work, ${short(r.setAside)} set aside`;
}

/** The road of the release that goes on. */
export function Release(props: WidgetProps) {
  const release = props.snapshot?.release;
  const also = release?.also ?? [];
  const others = also.length ? `Also running: ${also.join('; ')}` : undefined;
  const andMore = also.length ? `, and ${also.length} more` : '';
  const title = release ? `Release ${release.version}, ${release.name}${andMore}` : '';
  const led = release?.team ? ` · Lead: ${release.team}` : '';
  return (
    <>
      <Frame
        {...props}
        id="release"
        name="Release"
        tone={release && isReady(release) ? 'green' : 'navy'}
        what="the release"
        title={others}
        empty={!release}
        onOpen={release ? opener(props, release.key) : undefined}
        openLabel="Open Release"
      >
        {release ? (
          <>
            <Art size="6x1">{road(release.stones, release.total)}</Art>
            <h2 className="wg-h">
              <span title={title}>{title}</span>
              <span>{`${counts(release, releaseAsks(props.snapshot!))}${led}`}</span>
            </h2>
            {others && <span className="sr">{others}</span>}
          </>
        ) : (
          <Empty title="No release is running" words="Plan one in the app." />
        )}
      </Frame>
      {release && props.state === 'ready' && (
        <LeadOnRoad snapshot={props.snapshot!} release={release} off={props.off} onOpen={opener(props, release.key)} />
      )}
    </>
  );
}
