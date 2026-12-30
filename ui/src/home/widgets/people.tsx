/** "People": the other people of the project and the ticket each is at. */
import { opener } from './open';
import type { WidgetProps } from './types';
import { Empty, Frame } from './Widget';

/** The other people and what each is at. */
export function People(props: WidgetProps) {
  const people = props.snapshot?.people ?? [];
  const [first] = people;
  return (
    <Frame
      {...props}
      id="people"
      name="People"
      tone="work"
      what="the members"
      title={people.map((p) => `${p.name}, ${p.key}`).join('\n') || undefined}
      empty={!first}
      onOpen={first && opener(props, first.key)}
      openLabel="Open People"
    >
      {first ? (
        <span className="wg-people">
          {people.slice(0, 3).map((p, i) => (
            <span key={p.name} className="wg-person">
              <i className={`who-${i}`}>{p.initials}</i>
              <b>{p.name}</b>
              <span>in {p.key.split('-').pop()}</span>
            </span>
          ))}
        </span>
      ) : (
        <Empty title="People" words="Only you are in this project." />
      )}
    </Frame>
  );
}
