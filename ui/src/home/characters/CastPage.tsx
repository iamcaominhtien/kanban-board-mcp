/**
 * `?home=1&cast=1`: every character in every state, and with `&state=cast.…` Home itself on the sample readings that
 * lead to that state. Nothing is read from or written to the board; what its header chooses is kept as on Home.
 */
import { useMemo, useState } from 'react';
import type { AxiosAdapter, AxiosResponse } from 'axios';
import { client } from '../../api/client';
import '../assets/fonts/fonts.css';
import '../home.css';
import { useNoSplash } from '../desk';
import HomeApp from '../HomeApp';
import '../tokens.css';
import { Answers } from './answers';
import type { CastState } from './cast';
import { Character } from './Character';
import { CAST_SAMPLES, type CastSample } from './samples';
import { blockSheets } from './sheets';
import { CastContext, type Cast } from './stage';
import { Movers } from './movers';

/** Answers the board's reading with the sample's answers in turn; the health of the server is asked as usual. */
function serve(sample: CastSample) {
  const real = client.defaults.adapter;
  let read = 0;
  const adapter: AxiosAdapter = async (config) => {
    const url = config.url ?? '';
    if (!url.startsWith('/api/home') && !url.includes('/questions')) {
      const send = typeof real === 'function' ? real : (await import('axios')).default.getAdapter(real ?? 'xhr');
      return send(config);
    }
    if (sample.offline && read > 0) throw new Error('offline');
    const data = sample.readings[Math.min(read, sample.readings.length - 1)];
    read += 1;
    const answer: AxiosResponse = { data, status: 200, statusText: '', headers: {}, config };
    return answer;
  };
  client.defaults.adapter = adapter;
  if (sample.widgets) {
    const url = new URL(window.location.href);
    url.searchParams.set('widgets', sample.widgets);
    window.history.replaceState(null, '', url);
  }
  blockSheets(sample.sheets ?? null);
}

const ROLES = [
  'pm',
  'ba',
  'designer',
  'dev',
  'qa',
  'reviewer',
  'user_tester',
  'tech_writer',
  'devops',
  'security',
  'data_analyst',
  'triage',
  'lead',
  'guest',
  'release_notes_writer',
];
const STATES: CastState[] = ['work', 'ask', 'done', 'rest', 'stuck'];
const SIZES = [32, 52, 72, 118, 166, 300];

/** Every role in every state, still, and one role at every size. */
function Sheet() {
  const [movers] = useState(() => new Movers());
  const [answers] = useState(() => new Answers());
  useNoSplash();
  const still = useMemo<Cast>(
    () => ({ movement: 'still', reading: '', answers, log: new Map(), now: 0, movers }),
    [answers, movers],
  );
  return (
    <CastContext.Provider value={still}>
      <main className="desk cast-page">
        <ul>
          {Object.keys(CAST_SAMPLES).map((id) => (
            <li key={id}>
              <a href={`?home=1&cast=1&state=${id}`}>{id}</a>
            </li>
          ))}
        </ul>
        <div className="cast-row">
          {SIZES.map((size) => (
            <Character
              key={size}
              role="security"
              team={{ name: 'Backend team', color: '#6A63E8' }}
              state="work"
              size={size}
              spoken
            />
          ))}
        </div>
        {ROLES.map((role) => (
          <div key={role} className="cast-row">
            {STATES.map((state) => (
              <Character
                key={state}
                role={role}
                team={{ name: 'Backend team', color: '#4A48B8' }}
                state={state}
                size={118}
                spoken
              />
            ))}
          </div>
        ))}
      </main>
    </CastContext.Provider>
  );
}

/** The page of every character, or Home on the sample readings of one state. */
export default function CastPage({ state }: { state: string | null }) {
  const sample = state ? CAST_SAMPLES[state] : undefined;
  const [served] = useState(() => {
    if (sample) serve(sample);
    return sample;
  });
  return served ? <HomeApp movement={served.movement} sample /> : <Sheet />;
}
