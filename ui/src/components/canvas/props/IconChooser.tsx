import { useRef, useState, type RefObject } from 'react';
import { ShellIcon } from '../shell/ShellIcon';
import { findIcons, type IconChoice } from './icons';
import { Popover } from './Popover';
import styles from './Props.module.css';

/** The card a new icon is chosen from. */
export function IconChooser({
  from,
  current,
  onPick,
  onClose,
}: {
  from: RefObject<HTMLElement | null>;
  /** The path of the icon that is there now. */
  current: string | null;
  onPick: (icon: IconChoice) => void;
  onClose: () => void;
}) {
  const [words, setWords] = useState('');
  const grid = useRef<HTMLDivElement>(null);
  const found = findIcons(words);
  const go = (e: React.KeyboardEvent) => {
    const all = Array.from(grid.current?.querySelectorAll('button') ?? []);
    const at = all.indexOf(document.activeElement as HTMLButtonElement);
    const by = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: at < 0 ? 1 : 6, ArrowUp: -6 }[e.key];
    if (!by || (at < 0 && e.key !== 'ArrowDown')) return;
    e.preventDefault();
    all[Math.min(all.length - 1, Math.max(0, at + by))]?.focus();
  };
  return (
    <Popover from={from} label="Change icon" onClose={onClose} testId="icon-chooser">
      <div onKeyDown={go} className={styles.panel}>
        <div className={styles.pick}>
          <input
            className={styles.field}
            style={{ paddingRight: 32 }}
            value={words}
            placeholder="Search icons"
            aria-label="Search icons"
            onChange={(e) => setWords(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && found[0]) {
                e.preventDefault();
                onPick(found[0]);
              }
            }}
            data-testid="icon-search"
          />
          <ShellIcon name="search" size={14} />
        </div>
        {found.length ? (
          <div ref={grid} className={styles.icons}>
            {found.map((i) => (
              <button
                key={i.name}
                type="button"
                className={styles.icon}
                aria-label={i.name}
                aria-pressed={i.path === current}
                data-hint={i.name}
                onClick={() => onPick(i)}
              >
                <svg
                  width="18"
                  height="18"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.8"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <path d={i.path} />
                </svg>
              </button>
            ))}
          </div>
        ) : (
          <p className={styles.muted}>No icon with that name. Try “star” or “arrow”.</p>
        )}
      </div>
    </Popover>
  );
}
