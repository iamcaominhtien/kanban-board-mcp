/** The road to the release: how many tickets are in, and one stone for each. */
import { AiAvatar } from '../../ai/aiUi';
import { LineIcon } from '../../ui/LineIcon';
import { STONE_WORDS, type Stone } from './pageLogic';

/** A road with more stones than this wraps into rows. */
const LONG_ABOVE = 20;

/** One stone; `named` gives it its state as a label, where it is not part of the road. */
export function StoneMark({ stone, named = false }: Readonly<{ stone: Stone; named?: boolean }>) {
  const label = named ? { role: 'img', 'aria-label': STONE_WORDS[stone] } : {};
  return (
    <span className={`rp-stone rp-stone-${stone}`} {...label}>
      {stone === 'in' && <LineIcon name="check" size={13} />}
      {stone === 'work' && <span className="rp-dot" />}
      {stone === 'aside' && <LineIcon name="pause" size={11} />}
      {stone === 'out' && '–'}
    </span>
  );
}

/** A screen reader reads the count, not the stones. */
export function Road({
  version,
  count,
  stones,
  glyph,
}: Readonly<{ version: string; count: string; stones: Stone[]; glyph?: string | null }>) {
  // a stone has no name of its own: its place in the sorted row is all there is to it
  const items = stones.map((stone, at) => ({ stone, id: `${stone}-${at}` }));
  return (
    <div className="rp-road-box">
      <div className="rp-road-line">
        <h2 className="rp-h3">The road to {version}</h2>
        <span>{count}</span>
      </div>
      <ul className={stones.length > LONG_ABOVE ? 'rp-road is-long' : 'rp-road'} aria-hidden="true">
        {items.map(({ stone, id }, at) => (
          <li key={id}>
            {/* who is at work stands over the first stone at work */}
            {at === stones.indexOf('work') && (
              <span className="rp-road-lead">
                <AiAvatar size={24} glyph={glyph} />
              </span>
            )}
            <StoneMark stone={stone} />
          </li>
        ))}
        <li className="rp-flag">
          <LineIcon name="flag" size={28} />
        </li>
      </ul>
    </div>
  );
}
