/** How often the release asked, and how often it took the suggestion itself; the line opens the list of both. */
import { useState } from 'react';
import type { Release, ReleaseAnswer } from '../../../types/aiReleases';
import { askedWords } from './pageLogic';

function Answered({ head, lead, items }: Readonly<{ head: string; lead: string; items: ReleaseAnswer[] }>) {
  if (!items.length) return null;
  return (
    <>
      <h3 className="rp-h3">{head}</h3>
      <ul className="rp-missing">
        {items.map(({ id, question, answer, ticket }) => (
          <li key={id}>
            {ticket && !question.includes(ticket) && `${ticket}: `}
            {question} {lead} {answer.replace(/[.!?]$/, '')}.
          </li>
        ))}
      </ul>
    </>
  );
}

/** The line with the two counts, and the list it opens. */
export function QuestionsLine({ release }: Readonly<{ release: Release }>) {
  const asked = release.asked ?? [];
  const chose = release.chose ?? [];
  const [open, setOpen] = useState(false);
  return (
    <div className="rp-asked">
      <button
        type="button"
        className="rl-link"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
        // the Esc that closes the list does not close the page
        onKeyDown={(e) => {
          if (e.key !== 'Escape' || !open) return;
          e.preventDefault();
          setOpen(false);
        }}
      >
        {askedWords(asked.length, chose.length)}
      </button>
      {open && <Answered head="Asked you" lead="You said:" items={asked} />}
      {open && <Answered head="Chose for you" lead="Chosen:" items={chose} />}
    </div>
  );
}
