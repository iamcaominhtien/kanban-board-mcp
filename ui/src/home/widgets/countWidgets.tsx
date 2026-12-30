/** The widgets that show a number: "Review", "Overdue", "Tokens this week" and "Apps". */
import { useDrawings } from '../paint/drawings';
import { age, short, sinceDay, weekday } from './format';
import { SHEET_WIDE } from './moreArt';
import { appTiles, CLOCK_ART, cypresses, foldedApps, SHEET_ART } from './shelfArt';
import { opener } from './open';
import type { WidgetProps } from './types';
import { Art, Empty, Frame, Head } from './Widget';

/** The two reviews that have waited longest, under their number. */
function ReviewList({ reviews, now }: { reviews: NonNullable<WidgetProps['snapshot']>['reviews']; now: number }) {
  return (
    <>
      <Art size="2x1">{SHEET_WIDE}</Art>
      <Head right={short(reviews.length)}>To review</Head>
      <span className="wg-list w-200">
        {[...reviews]
          .reverse()
          .slice(0, 2)
          .map((r) => (
            <span key={r.key}>
              <span className="wg-b wg-b-one b-16">{r.title}</span>
              <span className="wg-s wg-one">{r.since ? `${r.by}, ${age(r.since, now)}` : r.by}</span>
            </span>
          ))}
      </span>
    </>
  );
}

/** How many tickets wait for the person's review. A click opens the one that has waited longest. */
export function Review(props: WidgetProps) {
  const reviews = props.snapshot?.reviews ?? [];
  const empty = reviews.length === 0;
  const [oldest] = [...reviews].reverse();
  return (
    <Frame
      {...props}
      id="review"
      name="Review"
      tone="yellow"
      what="your reviews"
      empty={empty}
      onOpen={oldest && opener(props, oldest.key)}
      openLabel="Open Review"
    >
      {empty && <Empty title="Review" words="Nothing to review." />}
      {!empty && props.size === '2x1' && <ReviewList reviews={reviews} now={props.now} />}
      {!empty && props.size !== '2x1' && (
        <>
          <Art size="1x1">{reviews.length < 1000 && SHEET_ART}</Art>
          <span className={reviews.length < 1000 ? 'wg-n' : 'wg-n n-42'}>{short(reviews.length)}</span>
          <span className="wg-b b-17 low">to review</span>
        </>
      )}
    </Frame>
  );
}

/** How many of the person's tickets are past their date. A click opens the oldest. */
export function Overdue(props: WidgetProps) {
  const overdue = props.snapshot?.overdue ?? [];
  const oldest = overdue[0];
  return (
    <Frame
      {...props}
      id="overdue"
      name="Overdue"
      tone="late"
      what="due dates"
      empty={!oldest}
      onOpen={oldest && opener(props, oldest.key)}
      openLabel="Open Overdue"
    >
      {oldest ? (
        <>
          <Art size="1x1">{overdue.length < 1000 && CLOCK_ART}</Art>
          <span className={overdue.length < 1000 ? 'wg-n' : 'wg-n n-42'}>{short(overdue.length)}</span>
          <span className="low">
            <span className="wg-b b-17">overdue</span>
            <span className="wg-s">{sinceDay(oldest.due, props.now)}</span>
          </span>
        </>
      ) : (
        <>
          <Head>Overdue</Head>
          <span className="wg-grow" />
          <span className="wg-s">Nothing is overdue.</span>
        </>
      )}
    </Frame>
  );
}

/** The tokens of the last seven days, a cypress for each. */
export function Tokens(props: WidgetProps) {
  const drawings = useDrawings();
  const week = (props.snapshot?.tokensByDay ?? []).slice(-7);
  const total = week.reduce((sum, d) => sum + d.tokens, 0);
  return (
    <Frame {...props} id="tokens" name="Tokens this week" tone="sky" what="the tokens" empty={total === 0}>
      {total === 0 ? (
        <>
          <Head>Tokens this week</Head>
          <span className="wg-grow" />
          <span className="wg-s">No tokens used this week.</span>
        </>
      ) : (
        <>
          <Art size="2x1">
            {cypresses(
              week.map((d) => ({ ...d, letter: weekday(d.day)[0] })),
              drawings,
            )}
          </Art>
          <Head right={short(total)}>Tokens this week</Head>
          <span className="sr">{week.map((d) => `${weekday(d.day)} ${d.tokens}`).join(', ')}</span>
        </>
      )}
    </Frame>
  );
}

/** The person's apps, folded into one square: an empty frame until the desktop app gives them. */
export function Apps({ count = 0, onOpen, ...props }: WidgetProps & { count?: number; onOpen?: () => void }) {
  return (
    <Frame
      {...props}
      id="apps"
      name="Apps"
      tone="deep"
      what="your apps"
      empty={count === 0}
      // at 2 × 1 each app is its own button
      onOpen={props.size === '2x1' ? undefined : onOpen}
      openLabel="Open Apps"
    >
      {count === 0 && <Empty title="Apps" words="No app is chosen." />}
      {count > 0 && (props.size === '2x1' ? appTiles(count, onOpen) : foldedApps(count))}
    </Frame>
  );
}
