/**
 * `?home=1&kit=1&state=lock.page.<state>` and `lock.settings.<state>`: the lock screen and its settings on the
 * design's sample board, at the design's time.
 */
import { useEffect, useState } from 'react';
import type { AxiosAdapter } from 'axios';
import { client } from '../../api/client';
import { CastContext } from '../characters/stage';
import { deskStyle, useNoSplash } from '../desk';
import { LockSettings } from '../lock/LockSettings';
import { LockView } from '../lock/LockView';
import { readLock } from '../lock/prefs';
import { useStage } from '../lock/useStage';
import { Painting } from '../Painting';
import { PaintingContext } from '../paint/context';
import { paintingOf } from '../paint/paintings';
import { DEFAULTS, loadSettings, type HomeSettings } from '../settings';
import type { HomeSnapshot } from '../types';
import { useBox } from '../useWindow';
import sample from './designSnapshot.json';
import { callBoard, LOCK_PAGES, LOCK_PANELS, type LockPageState, type LockPanelState } from './lockStates';
import { at } from './states';

const serveSample: AxiosAdapter = (config) =>
  Promise.resolve({ data: sample, status: 200, statusText: '', headers: {}, config });

/** The sample as the board's client reads it. */
function useSample(): HomeSnapshot | null {
  const [data, setData] = useState<HomeSnapshot | null>(null);
  useEffect(() => {
    void client.get<HomeSnapshot>('/api/home', { adapter: serveSample }).then((r) => setData(r.data));
  }, []);
  return data;
}

const timeOf = ([hour, minute]: [number, number]) => Date.parse(at(14, hour, minute));

function Page({ state, loaded }: { state: LockPageState; loaded: HomeSnapshot }) {
  const box = useBox();
  const [data] = useState(() => state.data(loaded));
  const cast = useStage(data, 'still');
  return (
    <CastContext.Provider value={cast}>
      <LockView
        background={loadSettings().background}
        box={box}
        data={data}
        state={state.state ?? 'ready'}
        since={state.state === 'offline' ? timeOf([14, 32]) : null}
        now={timeOf(state.time ?? [14, 32])}
        prefs={readLock(state.prefs)}
        saved={state.saved}
      />
    </CastContext.Provider>
  );
}

function Panel({ state, loaded }: { state: LockPanelState; loaded: HomeSnapshot }) {
  const box = useBox();
  const [settings, setSettings] = useState<HomeSettings>(() => ({
    ...DEFAULTS,
    lock: state.prefs,
    background: loadSettings().background,
  }));
  const change = (part: Partial<HomeSettings>) => {
    setSettings((s) => ({ ...s, ...part }));
    return true;
  };
  // after the panel's own effect, which puts the focus on Done
  useEffect(() => {
    const first = document.querySelector<HTMLElement>('.lock-seg button');
    if (state.look === 'focus') first?.focus({ focusVisible: true } as FocusOptions);
    else if (state.look) first?.classList.add(state.look);
  }, [state]);
  return (
    <PaintingContext.Provider value={paintingOf(settings.background)}>
      <main className="desk" style={deskStyle(box)} data-painting={paintingOf(settings.background)}>
        <Painting box={box} />
        <LockSettings
          box={box}
          settings={settings}
          change={change}
          snapshot={callBoard(loaded)}
          now={timeOf([14, 32])}
          off={Boolean(state.off)}
          line={state.line}
          onDone={() => undefined}
        />
      </main>
    </PaintingContext.Provider>
  );
}

/** The state `id` of the lock screen or of its settings, on the sample board. */
export function LockScene({ id }: { id: string }) {
  useNoSplash('Lock screen');
  const loaded = useSample();
  const [, part, name] = id.split('.');
  if (!loaded) return null;
  if (part === 'settings' && LOCK_PANELS[name]) return <Panel state={LOCK_PANELS[name]} loaded={loaded} />;
  if (part === 'page' && LOCK_PAGES[name]) return <Page state={LOCK_PAGES[name]} loaded={loaded} />;
  return <p>{`There is no state ${id}.`}</p>;
}
