/**
 * `?home=1&kit=1&state=gallery.<part>.<state>`: Home itself on the design's sample board, with the gallery or
 * arranging opened as that state has it. The clock starts at the time of the sample; nothing is read or stored.
 */
import { useEffect, useRef } from 'react';
import type { AxiosAdapter } from 'axios';
import { client } from '../../api/client';
import HomeApp from '../HomeApp';
import sample from './designSnapshot.json';
import { GALLERY_SCENES } from './galleryStates';

/** The sample as that state finds it: while a widget is carried, one ticket has left Done. */
function reading(id: string): unknown {
  if (id !== 'gallery.arrange.drag_change') return sample;
  const columns = sample.columns.map((c) =>
    c.status === 'done' ? { ...c, total: 1, tickets: c.tickets.slice(0, 1) } : c,
  );
  return { ...sample, columns };
}

/** Home opened in the state of that name. */
export function GalleryScene({ id }: { id: string }) {
  const scene = GALLERY_SCENES[id];
  const before = useRef({ adapter: client.defaults.adapter, now: Date.now });
  // set before Home asks or reads the clock; both are put back when the page goes
  client.defaults.adapter = ((config) =>
    Promise.resolve({ data: reading(id), status: 200, statusText: '', headers: {}, config })) as AxiosAdapter;
  const behind = Date.parse(sample.at) - before.current.now();
  Date.now = () => before.current.now() + behind;
  useEffect(() => {
    const kept = before.current;
    return () => {
      client.defaults.adapter = kept.adapter;
      Date.now = kept.now;
    };
  }, []);
  if (!scene) return <p>No state has this name.</p>;
  return <HomeApp movement="still" sample scene={scene} />;
}
