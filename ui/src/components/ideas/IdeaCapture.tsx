import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useAppCommand } from '../../utils/appCommands';
import { ROLE_DIALOG } from '../../utils/openDialogs';
import { CaptureContext, type CapturePrefill } from './captureContext';
import { pickedText, prefillFrom } from './ideaSource';
import { SelectionIdeaButton } from './MakeIdea';
import { QuickAdd } from './QuickAdd';

export { useIdeaCapture } from './captureContext';

/** Whether a key press goes into a text: a field, an editor or anything inside one. */
function isTyping(target: EventTarget | null): boolean {
  const el = target as HTMLElement | null;
  return !!el?.tagName && (/^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName) || el.isContentEditable);
}

/** Where the keyboard was working when Quick add was asked for: the text of an editor, the place, or the dialog. */
function workPlace(): HTMLElement | null {
  const at = window.getSelection()?.anchorNode ?? document.activeElement;
  const el = at instanceof Element ? at : at?.parentElement;
  return el?.closest<HTMLElement>(`[contenteditable="true"], [data-idea-source], ${ROLE_DIALOG}`) ?? null;
}

/**
 * Gives the keyboard back once Quick add has gone, when the button that opened it went too: Tab then goes on from the
 * text, or in the dialog that is still open, not from the start of the page.
 */
function comeBack(to: HTMLElement | null) {
  if (document.activeElement && document.activeElement !== document.body) return;
  const el = to?.isConnected ? to : Array.from(document.querySelectorAll<HTMLElement>(ROLE_DIALOG)).pop();
  if (!el) return;
  if (!el.hasAttribute('tabindex') && !el.isContentEditable) el.tabIndex = -1;
  el.focus({ preventScroll: true });
}

/**
 * One-line capture: Alt+N on any screen, "Make idea" on highlighted text. Every route ends in the Inbox.
 * @param props.projectId - The project you are in; Quick add starts with it.
 * @param props.onOpenIdea - Called from the toast of a new idea.
 */
export function IdeaCaptureProvider({
  projectId,
  onOpenIdea,
  children,
}: {
  projectId: string | null;
  onOpenIdea: (id: string) => void;
  children: ReactNode;
}) {
  const [prefill, setPrefill] = useState<CapturePrefill | null>(null);
  const [claims, setClaims] = useState(0);
  const from = useRef<HTMLElement | null>(null);
  // an open Quick add keeps what is written in it
  const open = useCallback((p?: CapturePrefill) => {
    from.current = workPlace();
    setPrefill((now) => now ?? p ?? {});
  }, []);
  const claim = useCallback(() => {
    setClaims((n) => n + 1);
    return () => setClaims((n) => n - 1);
  }, []);
  // Desktop menu: File › New Idea
  useAppCommand('new-idea', () => open());
  const api = useMemo(() => ({ open, claim, available: true }), [open, claim]);

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (!e.altKey || e.ctrlKey || e.metaKey || e.code !== 'KeyN') return;
      // Option+N starts "ñ" on a Mac: a text being typed keeps the keys, also when some of it is highlighted
      if (isTyping(e.target)) return;
      e.preventDefault();
      const picked = pickedText();
      open(picked ? prefillFrom(picked) : undefined);
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);

  // the bar on a highlight is far from the text in the page's order: the first Tab after highlighting goes to it,
  // unless the editor used the key; the next ones move on as usual
  useEffect(() => {
    let been = false;
    const onSelect = () => {
      been = false;
    };
    function onTab(e: KeyboardEvent) {
      if (e.key !== 'Tab' || e.shiftKey || e.ctrlKey || e.altKey || e.metaKey || e.defaultPrevented) return;
      const button = document.querySelector<HTMLElement>('[data-testid="make-idea"]');
      if (been || !button || !pickedText() || button.parentElement?.contains(document.activeElement)) return;
      e.preventDefault();
      been = true;
      button.focus();
    }
    window.addEventListener('keydown', onTab);
    document.addEventListener('selectionchange', onSelect);
    return () => {
      window.removeEventListener('keydown', onTab);
      document.removeEventListener('selectionchange', onSelect);
    };
  }, []);

  return (
    <CaptureContext.Provider value={api}>
      {children}
      <SelectionIdeaButton covered={claims > 0} />
      {prefill && (
        <QuickAdd
          prefill={prefill}
          defaultProjectId={projectId}
          onClose={() => {
            setPrefill(null);
            window.setTimeout(() => comeBack(from.current), 0);
          }}
          onOpenIdea={onOpenIdea}
        />
      )}
    </CaptureContext.Provider>
  );
}
