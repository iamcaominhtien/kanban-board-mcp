/** The head of the page "Board AI": its ways on, what today is in large words, and the character. */
import type { ReactNode, Ref } from 'react';
import { LineIcon } from '../ui/LineIcon';
import type { Head } from './boardHead';
import { Scene } from './deskParts';

/** The navigation, the date, the title and the character. */
export function BoardHead({
  head,
  news,
  titleRef,
  ways,
  onClose,
}: {
  head: Head;
  /** The date line says something new, and is read out. */
  news: boolean;
  titleRef?: Ref<HTMLHeadingElement>;
  /** The ways to the other parts, the check and the price of it. */
  ways?: ReactNode;
  onClose: () => void;
}) {
  return (
    <header className="bai-head is-desk">
      <nav className="bai-nav" aria-label="Board AI">
        {ways}
        <button type="button" className="bai-close" aria-label="Close" onClick={onClose}>
          <LineIcon name="close" size={14} />
        </button>
      </nav>
      <div className="bai-words">
        <p className="bai-date" role={news ? 'status' : undefined}>
          {head.date}
        </p>
        <h1 className="bai-title" tabIndex={-1} ref={titleRef} data-testid="desk-day">
          {head.lines.map((line) => (
            <span key={line.text} className={line.tone ? `is-${line.tone}` : undefined}>
              {line.text}
            </span>
          ))}
        </h1>
        {head.sub && <p className="bai-sub">{head.sub}</p>}
      </div>
      <Scene figure={head.figure} />
    </header>
  );
}
