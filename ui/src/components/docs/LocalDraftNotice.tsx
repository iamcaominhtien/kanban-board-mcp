/**
 * What was typed on this page and never reached the server (a reload came first, or the connection was down): the
 * reading view says so and offers it, or the words would seem gone until the editor is opened.
 */
import { useReducer } from 'react';
import { docToMarkdown } from '../../richdoc';
import type { DocsPage } from '../../types/docs';
import '../ideas/ideas.css';
import { PageDraftOffer } from '../ideas/PageClash';
import { useOpenElsewhere } from './editingLock';
import { clearLocalDraft, editableDoc, isStaleDraft, leftDraftId, readLocalDraft } from './richPage';

/**
 * @param props.page - The page being read.
 * @param props.canEdit - Whether the editor can be opened now.
 * @param props.onOpen - Opens the editor, which starts with the stored text and saves or merges it.
 */
export function LocalDraftNotice({ page, canEdit, onOpen }: { page: DocsPage; canEdit: boolean; onOpen: () => void }) {
  // the draft is read from storage: discarding it has to draw the notice again
  const [, redraw] = useReducer((n: number) => n + 1, 0);
  // another window that is editing the page keeps its own copy there: nothing is lost
  const openElsewhere = useOpenElsewhere(page.id);
  const current = readLocalDraft(page.id);
  // else a copy the draft has passed, set aside when the editor was opened
  const id = current ? page.id : leftDraftId(page.id);
  const local = current ?? (id ? readLocalDraft(id) : null);
  if (!id || !local || openElsewhere) return null;
  const passed = !current || isStaleDraft(local, page);
  const text = docToMarkdown(local.content);
  const title = page.draft?.title ?? page.title;
  // the server holds it after all: nothing is left to offer
  if (text === docToMarkdown(editableDoc(page)) && local.title === title) {
    clearLocalDraft(id);
    return null;
  }
  const renamed = local.title === title ? '' : ` The title you typed: “${local.title}”.`;
  return (
    <PageDraftOffer
      draft={{ text, base: '' }}
      pageChanged={false}
      readOnly={!canEdit}
      words={{
        hint: passed
          ? `The draft was saved after this, and the editor shows that one: copy yours first if you need it.${renamed}`
          : `It is kept in this browser. Open the editor to save it, or discard it.${renamed}`,
        use: 'Open the editor',
      }}
      onUse={onOpen}
      onDiscard={() => {
        clearLocalDraft(id);
        redraw();
      }}
    />
  );
}
