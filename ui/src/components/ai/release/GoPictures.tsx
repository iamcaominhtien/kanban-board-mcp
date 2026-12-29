/** The pictures for the demo: one tile each, a window that shows one, and "Seen". */
import { useEffect, useState } from 'react';
import { uploadUrl } from '../../../api/tickets';
import type { BeforeGo, GoPicture } from '../../../types/aiReleases';
import { LineIcon } from '../../ui/LineIcon';
import { Button, Dialog, focusNow } from './releaseParts';

type Shown = GoPicture & { url: string };

interface GoPicturesProps {
  data: BeforeGo;
  /** Nothing can be sent: offline, or the person may only read. */
  off: boolean;
  /** Notes pictures as opened; without a list, all of them. */
  onSeen: (urls?: string[]) => void;
  /** A picture was opened before the last pass. */
  onShown?: (url: string) => void;
}

function Viewer({
  all,
  at,
  onAt,
  onClose,
}: Readonly<{ all: Shown[]; at: number; onAt: (at: number) => void; onClose: () => void }>) {
  const one = all[at];
  const last = at === all.length - 1;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'ArrowRight' && !last) onAt(at + 1);
      else if (e.key === 'ArrowLeft' && at > 0) onAt(at - 1);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [at, last, onAt]);
  return (
    <Dialog
      title={`${one.ticket} ${one.title}`}
      onClose={onClose}
      buttons={
        <>
          {at > 0 && <Button onClick={() => onAt(at - 1)}>Previous picture</Button>}
          <Button key={`close-${last}`} primary={last} focus={last} onClick={onClose}>
            Close
          </Button>
          {!last && (
            <Button key={`next-${at}`} primary focus onClick={() => onAt(at + 1)}>
              Next picture
            </Button>
          )}
        </>
      }
    >
      <figure className="go-viewer">
        <img src={uploadUrl(one.url, undefined, false, true)} alt={one.title} />
        <figcaption>
          Picture {at + 1} of {all.length}: {one.title}
        </figcaption>
      </figure>
    </Dialog>
  );
}

function Under({ data, shown, off, onSeen }: Readonly<GoPicturesProps & { shown: Shown[] }>) {
  // a closed release has nothing to look at them for
  if (!data.pictures.length || data.state === 'closed') return null;
  if (!data.afterPass) return <p className="go-muted">The last pass takes them again.</p>;
  const opened = shown.filter((p) => p.seen).length;
  if (opened === shown.length)
    return (
      <p className="go-row">
        <LineIcon name="check" size={13} />
        <span>You have seen the pictures.</span>
      </p>
    );
  return (
    <>
      {(opened > 0 || shown.length < data.pictures.length) && (
        <p className="go-muted">
          {opened} of {shown.length} opened
        </p>
      )}
      <div className="go-row">
        <Button why={off ? 'It cannot be sent now' : null} onClick={() => onSeen()}>
          Seen
        </Button>
      </div>
    </>
  );
}

/** The tiles of the pictures, and how many of them have been opened. */
export function GoPictures({ data, off, onSeen, onShown }: Readonly<GoPicturesProps>) {
  const [open, setOpen] = useState<string | null>(null);
  const shown = data.pictures.filter((p): p is Shown => !!p.url);
  const at = shown.findIndex((p) => p.url === open);
  // only after the last pass does a look at a picture count for the list; before it, the look is just noted
  const look = (url: string) => {
    setOpen(url);
    const one = shown.find((p) => p.url === url);
    if (off || !one || data.state === 'closed') return;
    if (!data.afterPass) onShown?.(url);
    else if (!one.seen) onSeen([url]);
  };
  const many = data.pictures.length > 3;
  return (
    <section className="go-stack" aria-labelledby="go-pictures">
      <h2 className="go-h3" id="go-pictures">
        {many ? `${data.pictures.length} pictures` : 'Pictures for the demo'}
      </h2>
      {!data.pictures.length && <p className="go-muted">No picture yet. The first comes when a ticket joins.</p>}
      <div className="go-shots">
        {data.pictures.map(({ url, ...p }) =>
          url ? (
            <button
              type="button"
              className={p.seen ? 'go-shot is-seen' : 'go-shot'}
              key={p.ticket}
              data-shot={p.ticket}
              onClick={() => look(url)}
            >
              <img src={uploadUrl(url, undefined, false, true)} alt="" />
              <span>Picture: {p.title}</span>
              {p.seen && (
                <span className="go-shot-seen">
                  <LineIcon name="check" size={11} />
                  Opened
                </span>
              )}
            </button>
          ) : (
            <div className="go-shot is-missing" key={p.ticket}>
              <span>No picture: {p.title}</span>
            </div>
          ),
        )}
      </div>
      <Under data={data} shown={shown} off={off} onSeen={onSeen} />
      {at >= 0 && (
        <Viewer
          all={shown}
          at={at}
          onAt={(next) => look(shown[next].url)}
          onClose={() => {
            setOpen(null);
            // the focus goes back to the tile of the picture that was open
            focusNow(document.querySelector<HTMLElement>(`[data-shot="${CSS.escape(shown[at].ticket)}"]`));
          }}
        />
      )}
    </section>
  );
}
