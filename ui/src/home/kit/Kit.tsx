/**
 * The kit page (`?home=1&kit=1`, development only): every size and state of the widgets with sample data, without a
 * server. `&state=widgets.<part>.<state>` shows that one alone.
 */
import { useEffect, useRef } from 'react';
import type { AxiosAdapter, AxiosResponse, InternalAxiosRequestConfig } from 'axios';
import { client } from '../../api/client';
import '../assets/fonts/fonts.css';
import '../home.css';
import '../tokens.css';
import { Apps } from '../widgets/countWidgets';
import { widgetOf } from '../widgets';
import { CallScene } from './CallScene';
import { DesktopScene } from './DesktopScene';
import { PaintingContext } from '../paint/context';
import { paintingOf } from '../paint/paintings';
import { loadSettings } from '../settings';
import { GalleryScene } from './GalleryScene';
import { LockScene } from './LockScene';
import { LayoutScene } from './LayoutScene';
import './kit.css';
import { ANSWERS, NOW, question, STATES, UNFINISHED, type KitState } from './states';
import { MORE_STATES, UNSTARTED } from './statesMore';

const reply = (config: InternalAxiosRequestConfig, data: unknown, status = 200): AxiosResponse => ({
  data,
  status,
  statusText: '',
  headers: {},
  config,
});

/** A refused request, as axios rejects one. */
const refuse = (config: InternalAxiosRequestConfig, detail: string) =>
  Promise.reject(Object.assign(new Error(detail), { response: reply(config, { detail }, 409) }));

/** The page of the day each sample project has; a project that is not here has none, like a board without one. */
const DAYS: Record<string, { day: { text: string }; needs_yes: { total: number } }> = {
  p1: { day: { text: 'KAN-140 is stuck on your answer.' }, needs_yes: { total: 0 } },
  'p-yes': { day: { text: 'KAN-140 is stuck on your answer.' }, needs_yes: { total: 1 } },
  'p-long': { day: { text: 'Chuyển mọi vé quá hạn sang tuần sau và báo cho người làm.' }, needs_yes: { total: 0 } },
};

/** Answers the requests the widgets make; nothing leaves the page. */
const sampleServer: AxiosAdapter = (config) => {
  const url = config.url ?? '';
  const answer = /^\/questions\/(\w+)\/answer$/.exec(url);
  if (answer) {
    const { left = 0, refused } = ANSWERS[answer[1]] ?? {};
    if (refused) return refuse(config, refused);
    return Promise.resolve(reply(config, question(answer[1], { state: 'answering', undoLeftMs: left })));
  }
  if (url.endsWith('/questions')) {
    const id = String(config.params?.ticket).replace('KAN-', '');
    const after = ANSWERS[id]?.after;
    // an answer that is still on its way is never answered here
    if (!after) return new Promise(() => undefined);
    return Promise.resolve(reply(config, [question(id, { state: after })]));
  }
  const day = /^\/api\/projects\/([\w-]+)\/board-ai$/.exec(url);
  if (day) return DAYS[day[1]] ? Promise.resolve(reply(config, DAYS[day[1]])) : refuse(config, 'Not found');
  if (url.endsWith('/ai/run')) {
    if (url.includes(UNSTARTED)) return refuse(config, 'Claude is not signed in.');
    return Promise.resolve(reply(config, {}));
  }
  if (url.startsWith('/tickets/')) {
    // the refused one has a fifth criterion, added after the list was read
    const criteria = Array.from({ length: 4 }, () => ({ done: true }));
    if (url.endsWith(UNFINISHED)) criteria.push({ done: false });
    return Promise.resolve(reply(config, { status: 'testing', acceptanceCriteria: criteria }));
  }
  return Promise.resolve(reply(config, {}));
};

const none = () => undefined;

/** One state, in a box of the widget's size. */
function Tile({ sample }: { sample: KitState }) {
  const tile = useRef<HTMLDivElement>(null);
  const played = useRef(false);
  useEffect(() => {
    if (played.current || !tile.current) return;
    played.current = true;
    void sample.play?.(tile.current);
  }, [sample]);

  const props = {
    size: sample.size,
    snapshot: sample.snapshot,
    state: sample.state,
    now: NOW,
    off: false,
    otherProject: sample.otherProject ?? null,
    ask: none,
    retry: none,
  };
  const Body = widgetOf(sample.widget)?.component;
  let body = Body && <Body {...props} />;
  if (sample.apps !== undefined) body = <Apps {...props} count={sample.apps} onOpen={sample.apps ? none : undefined} />;
  return (
    <figure className="kit-item">
      <figcaption>{sample.id}</figcaption>
      <div ref={tile} className={`kit-tile kit-${sample.size}`} data-kit={sample.id}>
        {body}
      </div>
    </figure>
  );
}

/** The other widgets this version draws, in each size and state they have. */
const BOARD_SAMPLES: readonly KitState[] = (['open_board', 'new_ticket'] as const).flatMap((widget) => {
  const size = widget === 'open_board' ? '2x1' : '1x1';
  const { snapshot } = STATES[0];
  return (['normal', 'loading', 'failed'] as const).map((name) => ({
    id: `widgets.${widget}_${size}.${name}`,
    widget,
    size,
    state: name === 'normal' ? 'ready' : name,
    snapshot,
  }));
});

/** The page: a state of the gallery, of arranging or of the desktop is Home itself, the rest the widgets alone. */
export default function Kit({ only }: { only: string | null }) {
  if (only?.startsWith('lock.')) return <LockScene id={only} />;
  if (only?.startsWith('call.')) return <CallScene id={only} />;
  if (only?.startsWith('gallery.')) return <GalleryScene id={only} />;
  if (only?.startsWith('layouts.')) return <LayoutScene id={only} />;
  return only?.startsWith('desktop.') ? <DesktopScene id={only} /> : <Widgets only={only} />;
}

/** The widgets, each size and state alone. */
function Widgets({ only }: { only: string | null }) {
  // set before the first widget can ask; put back when the page goes
  const before = useRef(client.defaults.adapter);
  client.defaults.adapter = sampleServer;
  useEffect(() => {
    document.getElementById('kb-splash')?.remove();
    const adapter = before.current;
    return () => {
      client.defaults.adapter = adapter;
    };
  }, []);
  const all = [...STATES, ...MORE_STATES, ...BOARD_SAMPLES];
  const painting = paintingOf(loadSettings().background);
  const shown = only ? all.filter((s) => s.id === only) : all;
  return (
    <PaintingContext.Provider value={painting}>
      <main className="desk is-live kit" data-painting={painting}>
        {shown.map((sample) => (
          <Tile key={sample.id} sample={sample} />
        ))}
      </main>
    </PaintingContext.Provider>
  );
}
