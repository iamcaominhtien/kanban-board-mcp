/**
 * `?home=1&kit=1&state=desktop.<part>.<state>`: what a state of `design/detail/desktop.html` shows, on the design's
 * sample board and without a desktop app. The tray's states have no page: the system draws that menu.
 */
import { useEffect, useRef } from 'react';
import type { AxiosAdapter } from 'axios';
import { client } from '../../api/client';
import { DesktopQuestion } from '../desktop/DesktopQuestion';
import { DesktopSettings } from '../desktop/DesktopSettings';
import HomeApp from '../HomeApp';
import { DESKTOP_STATES } from './desktopStates';
import sample from './designSnapshot.json';

/** The state of that name. */
export function DesktopScene({ id }: { id: string }) {
  const state = DESKTOP_STATES[id];
  const before = useRef(client.defaults.adapter);
  // set before Home asks; put back when the page goes
  const reading = state && 'noProject' in state ? { ...sample, project: null, projects: [], columns: [] } : sample;
  client.defaults.adapter = ((config) =>
    Promise.resolve({ data: reading, status: 200, statusText: '', headers: {}, config })) as AxiosAdapter;
  useEffect(() => {
    const adapter = before.current;
    return () => {
      client.defaults.adapter = adapter;
    };
  }, []);
  if (!state) return <p>No state has this name.</p>;
  if ('settings' in state) {
    document.getElementById('kb-splash')?.remove();
    return <DesktopSettings view={state.settings} />;
  }
  const home = <HomeApp movement="still" sample desktop={state.scene} />;
  if (!('question' in state)) return home;
  return (
    <>
      {home}
      <DesktopQuestion kind={state.question} saved={false} onYes={() => undefined} onNo={() => undefined} />
    </>
  );
}
