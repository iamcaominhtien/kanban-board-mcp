/** How often the release asked, and how often it took the suggestion itself; the line opens the list of both. */
import { useState } from 'react';
import type { Release } from '../../../types/aiReleases';
import { askedWords } from './pageLogic';

/** The line with the two counts, and the list it opens. */
export function QuestionsLine({ release }: Readonly<{ release: Release }>) {
  const asked = release.asked ?? [];
  const chose = release.chose ?? [];
  const [open, setOpen] = useState(false);
  return (
    <div
      className="rp-asked"
      // the Esc that closes the list does not close the page
      onKeyDown={(e) => {
        if (e.key !== 'Escape' || !open) return;
        e.preventDefault();
        setOpen(false);
        e.currentTarget.querySelector('button')?.focus();
      }}
    >
      <button type="button" className="rl-link" aria-expanded={open} onClick={() => setOpen(!open)}>
        {askedWords(asked.length, chose.length)}
      </button>
      {open && asked.length > 0 && (
        <>
          <h3 className="rp-h3">Asked you</h3>
          <ul className="rp-missing">
            {asked.map(({ question, answer }) => (
              <li key={`${question}|${answer}`}>
                {question} You said: {answer.replace(/[.!?]$/, '')}.
              </li>
            ))}
          </ul>
        </>
      )}
      {open && chose.length > 0 && (
        <>
          <h3 className="rp-h3">Chose for you</h3>
          <ul className="rp-missing">
            {[...new Set(chose)].map((choice) => (
              <li key={choice}>{choice}</li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}
