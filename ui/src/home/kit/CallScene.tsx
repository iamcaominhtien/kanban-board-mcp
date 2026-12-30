/** `?home=1&kit=1&state=call.<part>.<state>`: what a state of `design/detail/call.html` shows, without a server. */
import { useEffect, useRef, useState } from 'react';
import type { AxiosAdapter } from 'axios';
import { client } from '../../api/client';
import HomeApp from '../HomeApp';
import { behind, CALL_STATES } from './callStates';

/** A `Map`, so that a name from the address such as `toString` finds nothing to call. */
const STATES = new Map(Object.entries(CALL_STATES));

/** Draws the state `id` of the call over a made-up board. */
export function CallScene({ id }: { id: string }) {
  const [state] = useState(() => {
    const make = STATES.get(id.replace(/^call\./, ''));
    return typeof make === 'function' ? make() : undefined;
  });
  const before = useRef(client.defaults.adapter);
  // set before Home asks; put back when the page goes
  client.defaults.adapter = ((config) =>
    Promise.resolve({
      // only the board is made up; a list of a ticket's questions is empty
      data:
        config.url === '/api/home'
          ? behind(Boolean(state && (state.view.caller || state.cards.has('KAN-211'))), state?.asks)
          : [],
      status: 200,
      statusText: '',
      headers: {},
      config,
    })) as AxiosAdapter;
  useEffect(() => {
    const adapter = before.current;
    return () => {
      client.defaults.adapter = adapter;
    };
  }, []);
  if (!state) return <p>No state has this name.</p>;
  return <HomeApp sample staged={state} />;
}
