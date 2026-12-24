import { useEffect, useLayoutEffect, useReducer, useRef, type MutableRefObject } from 'react';
import { composing } from '../shell/names';
import type { Box } from './geometry';
import { offsetAt, rectsOf, typeOver, type Run, type Typing } from './runs';
import styles from './FrameEditor.module.css';

interface Props {
  run: Run;
  zoom: number;
  /** Set while it is open: ends the typing and keeps the words. */
  ender: MutableRefObject<(() => void) | null>;
  /** `null` when the words are as they were. */
  onDone: (words: string | null, typing: Typing) => void;
  /** The words so far, a moment after each pause: they are kept in case the page is closed. */
  onJot: (words: string, typing: Typing) => void;
  /** The words changed: what is drawn around the element is measured again. */
  onShown: () => void;
}

/** In these a new line is part of writing; in a heading or a button Enter ends it. */
const LONG = /^(p|blockquote|pre|figcaption)$/;

/**
 * Typing words in the place where they stand. The frame itself hears nothing: a text field nobody sees takes the keys,
 * the frame shows what it holds, and the caret and the selection are drawn over it.
 */
export function TextBox({ run, zoom, ender, onDone, onJot, onShown }: Props) {
  const ref = useRef<HTMLTextAreaElement>(null);
  const typing = useRef<Typing | null>(null);
  const [, draw] = useReducer((n: number) => n + 1, 0);
  const word = useRef<number | null>(null); // where the unfinished word starts
  const ended = useRef(false);
  const done = useRef(onDone);
  done.current = onDone;
  const shown = useRef(onShown);
  shown.current = onShown;

  const jot = useRef(onJot);
  jot.current = onJot;
  useEffect(() => {
    const away = () => {
      const t = typing.current;
      const field = ref.current;
      window.clearTimeout(pause.current);
      if (!ended.current && t && field && field.value !== t.first) jot.current(field.value, t);
    };
    window.addEventListener('pagehide', away);
    return () => {
      window.removeEventListener('pagehide', away);
      window.clearTimeout(pause.current);
    };
  }, []);
  const pause = useRef<number | undefined>(undefined);
  const begun = useRef(false);

  const finish = () => {
    const t = typing.current;
    const field = ref.current;
    if (ended.current || !t || !field) return;
    ended.current = true;
    window.clearTimeout(pause.current);
    const words = field.value;
    t.end();
    done.current(words === t.first ? null : words, t);
  };
  const finishRef = useRef(finish);
  finishRef.current = finish;
  useEffect(() => {
    ender.current = () => finishRef.current();
    return () => {
      ender.current = null;
    };
  }, [ender]);

  useLayoutEffect(() => {
    const field = ref.current!;
    const t = typeOver(run);
    typing.current = t;
    ended.current = false;
    begun.current = false;
    field.value = t.first;
    t.show(t.first);
    field.focus({ preventScroll: true });
    field.select();
    draw();
    const moved = () => draw();
    document.addEventListener('selectionchange', moved);
    return () => {
      document.removeEventListener('selectionchange', moved);
      // Taken away without having ended: the frame shows its own words again
      if (!ended.current) t.end();
    };
  }, [run]);

  const field = ref.current;
  const t = typing.current;
  const from = field?.selectionStart ?? 0;
  const to = field?.selectionEnd ?? 0;
  const all = !!field?.value && from === 0 && to === field.value.length;
  const at = (r: Box) => ({ left: r.x * zoom, top: r.y * zoom, width: r.width * zoom, height: r.height * zoom });
  const words = t && t.node.isConnected ? rectsOf(t.node) : [];
  const own = run.el.getBoundingClientRect();
  const box = words.length
    ? words.reduce(
        (b, r) => ({
          x: Math.min(b.x, r.left),
          y: Math.min(b.y, r.top),
          right: Math.max(b.right, r.right),
          bottom: Math.max(b.bottom, r.bottom),
        }),
        { x: Infinity, y: Infinity, right: -Infinity, bottom: -Infinity },
      )
    : { x: own.left, y: own.top, right: own.right, bottom: own.bottom };
  const around = at({ x: box.x, y: box.y, width: box.right - box.x, height: box.bottom - box.y });

  let caret: { left: number; top: number; height: number } | null = null;
  if (t && field && from === to && t.node.isConnected) {
    const i = t.at(from);
    const next = rectsOf(t.node, i, i + 1).filter((r) => r.height);
    const prev = i > 0 ? rectsOf(t.node, i - 1, i).filter((r) => r.height) : [];
    const newLine = field.value[from - 1] === '\n';
    const r = newLine || !prev.length ? next[next.length - 1] : prev[prev.length - 1];
    const x = r ? (newLine || !prev.length ? r.left : r.right) : own.left;
    caret = { left: x * zoom, top: (r?.top ?? own.top) * zoom, height: (r?.height ?? own.height) * zoom };
  }
  const css = run.el.ownerDocument.defaultView?.getComputedStyle(run.el) ?? null;

  useEffect(() => shown.current(), [field?.value]);

  const put = (e: React.PointerEvent, extend: boolean) => {
    const f = ref.current;
    if (!f || !t) return;
    const r = e.currentTarget.parentElement!.getBoundingClientRect();
    const hit = offsetAt(t.node, (e.clientX - r.x) / zoom, (e.clientY - r.y) / zoom);
    if (hit === null) return;
    const i = Math.max(0, Math.min(f.value.length, hit - t.at(0)));
    const start = extend ? Number(f.dataset.from ?? i) : i;
    if (!extend) f.dataset.from = String(i);
    f.setSelectionRange(Math.min(start, i), Math.max(start, i), i < start ? 'backward' : 'forward');
  };

  return (
    <>
      <div
        className={styles.words}
        style={{ left: around.left - 5, top: around.top - 4, width: around.width + 10, height: around.height + 8 }}
        data-testid="frame-text-box"
        onPointerDown={(e) => {
          e.preventDefault();
          e.stopPropagation();
          if (e.button !== 0) return;
          e.currentTarget.setPointerCapture(e.pointerId);
          put(e, e.shiftKey);
        }}
        onPointerMove={(e) => e.buttons === 1 && put(e, true)}
        onDoubleClick={(e) => {
          e.stopPropagation();
          const f = ref.current;
          if (!f) return;
          const i = f.selectionStart;
          const left = /\S*$/.exec(f.value.slice(0, i))![0].length;
          const right = /^\S*/.exec(f.value.slice(i))![0].length;
          f.setSelectionRange(i - left, i + right);
        }}
      />
      {t &&
        from !== to &&
        rectsOf(t.node, t.at(from), t.at(to)).map((r, i) => (
          <span
            key={i}
            className={styles.marked}
            style={at({ x: r.left, y: r.top, width: r.width, height: r.height })}
          />
        ))}
      {t &&
        word.current !== null &&
        rectsOf(t.node, t.at(word.current), t.at(to)).map((r, i) => (
          <span
            key={i}
            className={styles.unfinished}
            style={{ left: r.left * zoom, top: r.bottom * zoom - 2, width: r.width * zoom }}
          />
        ))}
      {caret && <span className={styles.caret} style={caret} />}
      {all && (
        <span className={styles.badge} style={{ left: around.left - 5, top: around.top + around.height + 10 }}>
          All words selected
        </span>
      )}
      <textarea
        ref={ref}
        className={styles.typing}
        aria-label="Words"
        data-ui
        data-testid="frame-text-input"
        spellCheck={false}
        style={{
          left: own.left * zoom,
          top: own.top * zoom,
          width: Math.max(8, own.width * zoom),
          height: Math.max(8, own.height * zoom),
          ...(css && {
            fontFamily: css.fontFamily,
            fontSize: parseFloat(css.fontSize) * zoom,
            fontWeight: css.fontWeight,
            letterSpacing: css.letterSpacing === 'normal' ? undefined : parseFloat(css.letterSpacing) * zoom,
            lineHeight: css.lineHeight === 'normal' ? undefined : `${parseFloat(css.lineHeight) * zoom}px`,
            textAlign: css.textAlign as 'left',
          }),
        }}
        onInput={(e) => {
          const words = e.currentTarget.value;
          t?.show(words);
          window.clearTimeout(pause.current);
          // the first change is noted at once: the bar must not go on saying "Saved"
          if (t && !begun.current && words !== t.first) {
            begun.current = true;
            jot.current(words, t);
          }
          pause.current = window.setTimeout(() => t && !ended.current && jot.current(words, t), 600);
          shown.current();
          draw();
        }}
        onCompositionStart={(e) => {
          word.current = e.currentTarget.selectionStart;
          draw();
        }}
        onCompositionEnd={() => {
          word.current = null;
          draw();
        }}
        onKeyDown={(e) => {
          e.stopPropagation();
          if (composing(e)) return;
          const newLine = e.key === 'Enter' && (e.shiftKey || LONG.test(run.el.localName));
          if (e.key === 'Escape' || e.key === 'Tab' || (e.key === 'Enter' && !newLine)) {
            e.preventDefault();
            finish();
          }
        }}
        onBlur={() => {
          // Another window came to the front: the words are still being typed
          if (document.hasFocus()) finish();
        }}
      />
    </>
  );
}
