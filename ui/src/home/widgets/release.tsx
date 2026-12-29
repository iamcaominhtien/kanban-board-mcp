/** "Release": the road of the release that goes on, a stone for each ticket. A click opens it in the app. */
import type { HomeRelease } from '../types';
import { short } from './format';
import { road } from './moreArt';
import { opener } from './open';
import type { WidgetProps } from './types';
import { Art, Empty, Frame } from './Widget';

const isReady = (r: HomeRelease) => r.total > 0 && r.in === r.total;

/** "7 of 11 in, 1 at work, 1 set aside". */
export function counts(r: HomeRelease): string {
  const of = `${short(r.in)} of ${short(r.total)} in`;
  return isReady(r) ? `${of}. Go can start.` : `${of}, ${short(r.atWork)} at work, ${short(r.setAside)} set aside`;
}

/** The road of the release that goes on. */
export function Release(props: WidgetProps) {
  const release = props.snapshot?.release;
  const also = release?.also ?? [];
  const others = also.length ? `Also running: ${also.join('; ')}` : undefined;
  const andMore = also.length ? `, and ${also.length} more` : '';
  const title = release ? `Release ${release.version}, ${release.name}${andMore}` : '';
  return (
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
            <span>{counts(release)}</span>
          </h2>
          {others && <span className="sr">{others}</span>}
        </>
      ) : (
        <Empty title="No release is running" words="Plan one in the app." />
      )}
    </Frame>
  );
}
