/** "Claude usage": how much of the 5 hours and of the week is used, as the last AI run reported it. */
import type { HomeUsage } from '../types';
import { age, when } from './format';
import { moon } from './shelfArt';
import type { WidgetProps } from './types';
import { Art, Frame, Head } from './Widget';

/** A reading older than this says when it was taken. */
const OLD_MS = 3_600_000;

/** An account's name, cut where it would run over the number. */
const short = (name: string) => (name.length > 16 ? `${name.slice(0, 15)}…` : name);

/** A percent as the widget can draw it. */
const percent = (used: number) => Math.min(100, Math.max(0, Math.round(used) || 0));

/** The account used last first. */
const lastUsed = (usage: readonly HomeUsage[]) =>
  [...usage].sort((a, b) => Date.parse(b.readAt) - Date.parse(a.readAt));

/** What stands before "week 41%": when it opens, or opened, or was read; with two accounts, whose it is. */
function note(shown: HomeUsage, accounts: number, now: number): string | null {
  // with two accounts, whose reading it is stands before what is odd about it
  const name = short(shown.account);
  const whose = accounts > 1 ? `${name}, ` : '';
  if (shown.openedAt) return `${whose}opened again at ${when(shown.openedAt, now)}`;
  if (now - Date.parse(shown.readAt) > OLD_MS) return `${whose}read ${age(shown.readAt, now)} ago`;
  if (accounts > 1) return name;
  const resets = shown.fiveHour?.resetsAt;
  return resets ? `opens ${when(resets, now)}` : null;
}

const sentence = (u: HomeUsage) =>
  `Account ${u.account}: 5 hours ${u.fiveHour?.used ?? 0}%, week ${u.sevenDay?.used ?? 0}%`;

/** The 5 hours and the week of the account used last; the others are in the tooltip. */
export function ClaudeUsage(props: WidgetProps) {
  const [shown, ...others] = lastUsed(props.snapshot?.usage ?? []);
  const five = shown?.fiveHour;
  const used = percent(five?.used ?? 0);
  const rest = others.map(sentence).join('. ');
  const tip = shown && shown.account.length > 16 ? [shown.account, rest].filter(Boolean).join('. ') : rest;
  const week = shown?.sevenDay ? `week ${shown.sevenDay.used}%` : null;
  return (
    <Frame
      {...props}
      id="claude_usage"
      name="Claude usage"
      tone="navy"
      what="the usage"
      empty={!five}
      title={tip || undefined}
    >
      {shown && five ? (
        <>
          <Art size="2x1">{moon(used)}</Art>
          <Head>Claude, 5 hours</Head>
          <span className="wg-n n-56 up-14">{used}%</span>
          <span className="wg-s w-180 low">
            {[note(shown, others.length + 1, props.now), week].filter(Boolean).join(', ')}
          </span>
          {rest && <span className="sr">{rest}</span>}
        </>
      ) : (
        <>
          <Head>Claude usage</Head>
          <span className="wg-grow" />
          <span className="wg-s">{shown ? 'No reading yet.' : 'No reading yet. It comes with the next AI run.'}</span>
        </>
      )}
    </Frame>
  );
}
