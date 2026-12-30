/** "Claude usage": how much of the 5 hours and of the week is used, as the last AI run reported it. */
import { useDrawings } from '../paint/drawings';
import { useContext } from 'react';
import type { HomeUsage } from '../types';
import { age, when } from './format';
import { MOON_SMALL, moon } from './shelfArt';
import type { WidgetProps } from './types';
import { Art, Frame, Head, SavedContext } from './Widget';

/** A reading older than this says when it was taken. */
const OLD_MS = 3_600_000;

/** How wide a letter is drawn, in Latin letters: M, W, CJK and other wide scripts take two. */
const widthOf = (letter: string) => ('MWmw@'.includes(letter) || (letter.codePointAt(0) ?? 0) >= 0x2e80 ? 2 : 1);

/** A name alone before the week, and one with more to say between them. */
const NAME_WIDTH = 14;
const SHORT_NAME_WIDTH = 8;

/** An account's name, cut where its line would run onto the moon. */
function cutName(name: string, room = NAME_WIDTH): string {
  const kept: string[] = [];
  let width = 0;
  for (const letter of name) {
    width += widthOf(letter);
    if (width > room) return `${kept.slice(0, -1).join('')}…`;
    kept.push(letter);
  }
  return name;
}

/** A percent as the widget can draw it. */
const percent = (used: number) => Math.min(100, Math.max(0, Math.round(used) || 0));

/** The account used last first. */
const lastUsed = (usage: readonly HomeUsage[]) =>
  [...usage].sort((a, b) => Date.parse(b.readAt) - Date.parse(a.readAt));

/** What stands before "week 41%": when it opens, or opened, or was read; with two accounts, whose it is. */
function note(shown: HomeUsage, accounts: number, now: number, saved: boolean): string | null {
  // with two accounts, whose reading it is stands before what is odd about it
  const old = now - Date.parse(shown.readAt) > OLD_MS;
  const name = cutName(shown.account, shown.openedAt || old ? SHORT_NAME_WIDTH : NAME_WIDTH);
  const whose = accounts > 1 ? `${name}, ` : '';
  if (shown.openedAt) return `${whose}opened again ${when(shown.openedAt, now)}`;
  if (old) return saved ? `${whose}read ${when(shown.readAt, now)}` : `${whose}read ${age(shown.readAt, now)} ago`;
  if (accounts > 1) return name;
  const resets = shown.fiveHour?.resetsAt;
  return resets ? `opens ${when(resets, now)}` : null;
}

const sentence = (u: HomeUsage) =>
  `Account ${u.account}: 5 hours ${u.fiveHour?.used ?? 0}%, week ${u.sevenDay?.used ?? 0}%`;

/** The 5 hours and the week of the account used last; the others are in the tooltip. */
export function ClaudeUsage(props: WidgetProps) {
  const drawings = useDrawings();
  const saved = useContext(SavedContext);
  const [shown, ...others] = lastUsed(props.snapshot?.usage ?? []);
  const five = shown?.fiveHour;
  const used = percent(five?.used ?? 0);
  const rest = others.map(sentence).join('. ');
  const tip =
    shown && cutName(shown.account, SHORT_NAME_WIDTH) !== shown.account
      ? [shown.account, rest].filter(Boolean).join('. ')
      : rest;
  const week = shown?.sevenDay ? `week ${shown.sevenDay.used}%` : null;
  let body = (
    <>
      <Head>Claude usage</Head>
      <span className="wg-grow" />
      <span className="wg-s">
        {shown || props.size === '1x1' ? 'No reading yet.' : 'No reading yet. It comes with the next AI run.'}
      </span>
    </>
  );
  if (shown && five && props.size === '1x1') {
    body = (
      <>
        <Art size="1x1">{moon(used, MOON_SMALL, drawings)}</Art>
        <Head>Claude</Head>
        <span className="wg-n n-42 wg-pct">{used}%</span>
        {note(shown, 1, props.now, saved) && <span className="wg-s low">{note(shown, 1, props.now, saved)}</span>}
      </>
    );
  } else if (shown && five) {
    body = (
      <>
        <Art size="2x1">{moon(used, undefined, drawings)}</Art>
        <Head>Claude, 5 hours</Head>
        <span className="wg-n n-56 up-14">{used}%</span>
        <span className="wg-s wg-note low">
          {[note(shown, others.length + 1, props.now, saved), week].filter(Boolean).join(', ')}
        </span>
        {rest && <span className="sr">{rest}</span>}
      </>
    );
  }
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
      {body}
    </Frame>
  );
}
