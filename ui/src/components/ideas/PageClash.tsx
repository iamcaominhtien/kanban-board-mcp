/** What a person is asked when their page text and the server's do not agree. */
import { useState } from 'react';
import { ModalShell, Spacer } from '../docs/docsShared';
import { useToast } from '../Toast';
import { ideaRuleError } from '../../api/ideas';
import type { PageClash, PageDraft } from './usePageSave';

/** Copies `text`, and says whether it worked. */
function useCopy() {
  const toast = useToast();
  return (text: string) => {
    void Promise.resolve(navigator.clipboard?.writeText(text))
      .then(() => toast.success('Copied your text'))
      .catch(() => toast.error('Could not copy', 'Select the text and copy it by hand.'));
  };
}

function Version({ label, text }: { label: string; text: string }) {
  return (
    <div className="is-clash-version">
      <div className="is-label">{label}</div>
      <pre tabIndex={0} aria-label={label}>
        {text || '(empty)'}
      </pre>
    </div>
  );
}

/**
 * Two people changed one page: choose which text stays. Nothing is saved until one of them is chosen, and closing the
 * dialog only puts the choice off.
 */
export function PageClashDialog({
  clash,
  mine,
  onKeepMine,
  onTakeTheirs,
}: {
  clash: PageClash;
  mine: string;
  onKeepMine: () => void;
  onTakeTheirs: () => Promise<void>;
}) {
  const [open, setOpen] = useState(true);
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  const copy = useCopy();
  const who = !clash.by || clash.by === 'user' ? 'Someone else' : clash.by;
  if (!open) {
    return (
      <div className="is-banner is-banner-warn" style={{ marginBottom: 10 }} data-testid="page-clash-banner">
        <div style={{ flex: 1 }}>
          <b>Your text is not saved.</b> {who} changed this page. Choose which version to keep.
        </div>
        <button type="button" className="is-btn is-btn-sm" onClick={() => setOpen(true)}>
          Choose a version
        </button>
      </div>
    );
  }
  return (
    <ModalShell
      width={720}
      ariaLabel="Choose which page text to keep"
      title={<span style={{ overflowWrap: 'anywhere' }}>{who} changed this page while you were writing</span>}
      subtitle="The version you do not keep stays in the Activity of this idea."
      onClose={() => setOpen(false)}
      testId="page-clash"
      bodyStyle={{ padding: '16px 22px' }}
      footer={
        <>
          <button type="button" className="is-btn is-btn-ghost" onClick={() => copy(mine)}>
            Copy my text
          </button>
          <Spacer />
          <button
            type="button"
            className="is-btn"
            disabled={busy}
            onClick={() => {
              setBusy(true);
              onTakeTheirs().catch((e) => {
                setBusy(false);
                toast.error('Could not take their text', ideaRuleError(e).message);
              });
            }}
          >
            Take theirs
          </button>
          <button type="button" className="is-btn is-btn-primary" disabled={busy} onClick={onKeepMine}>
            Keep mine
          </button>
        </>
      }
    >
      <div className="is-clash">
        <Version label="Your text" text={mine} />
        <Version label={`${who === 'Someone else' ? 'Their' : `${who}'s`} text`} text={clash.body} />
      </div>
    </ModalShell>
  );
}

/** Text left over from an earlier visit that never reached the server: use it, copy it or drop it. */
export function PageDraftOffer({
  draft,
  readOnly,
  onUse,
  onDiscard,
}: {
  draft: PageDraft;
  readOnly: boolean;
  onUse: () => void;
  onDiscard: () => void;
}) {
  const copy = useCopy();
  const [sure, setSure] = useState(false);
  return (
    <div className="is-banner is-banner-warn is-draft-offer" data-testid="page-draft">
      <div className="is-clash-version" style={{ flex: 1 }}>
        <b>Text you wrote here was not saved.</b>{' '}
        {readOnly
          ? 'You cannot change this page now; copy it if you still need it.'
          : 'Use it to put it back on the page, or discard it.'}
        <pre tabIndex={0} aria-label="Unsaved text">
          {draft.text || '(empty)'}
        </pre>
      </div>
      <div className="is-draft-actions">
        {!readOnly && (
          <button type="button" className="is-btn is-btn-sm is-btn-primary" onClick={onUse}>
            Use my text
          </button>
        )}
        <button type="button" className="is-btn is-btn-sm" onClick={() => copy(draft.text)}>
          Copy it
        </button>
        <button type="button" className="is-btn is-btn-sm" onClick={() => (sure ? onDiscard() : setSure(true))}>
          {sure ? 'Discard for good' : 'Discard'}
        </button>
      </div>
    </div>
  );
}
