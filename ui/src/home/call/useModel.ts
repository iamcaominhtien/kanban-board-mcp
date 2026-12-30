/** The model of a call, moved on by each answer of the board and by time. */
import { useCallback, useEffect, useRef, useState } from 'react';
import { EMPTY, nextTime, settle, type Given, type Later, type Model } from './model';

/** What is remembered of the questions put off, also over a reload. */
const STORE = 'kb.home.call.later';

function stored(): Record<string, Later> {
  try {
    const read: unknown = JSON.parse(localStorage.getItem(STORE) ?? '{}');
    return read && typeof read === 'object' ? (read as Record<string, Later>) : {};
  } catch {
    return {};
  }
}

/** What is given, with `id` counted as open whether the last list has it or not. */
function withOpen(given: Given, id: string | undefined): Given {
  if (id === undefined || given.open.some((q) => q.id === id)) return given;
  return { ...given, open: [{ id, dueAt: null }, ...given.open] };
}

/**
 * @param ready - Whether the board has answered: before that nothing may be forgotten.
 * @param elsewhere - The calls are another screen's: its page keeps what was put off, and this one leaves it alone.
 * @returns The state, the time it was read at, and the way to change it.
 */
export function useModel(given: Given, ready: boolean, elsewhere = false) {
  const [model, setModel] = useState<Model>(() => ({ ...EMPTY, later: stored() }));
  const [now, setNow] = useState(() => Date.now());
  const latest = useRef(given);
  latest.current = given;

  // `reopened`: a question this very move opens again. React may run the move before it draws the list that has it.
  const change = useCallback((move: (m: Model, now: number) => Model, reopened?: string) => {
    const at = Date.now();
    setNow(at);
    setModel((m) => settle(move(m, at), withOpen(latest.current, reopened), at));
  }, []);

  useEffect(() => {
    if (ready) change((m) => m);
  }, [given, ready, change]);

  useEffect(() => {
    const next = nextTime(model, Date.now());
    if (!ready || next === null) return undefined;
    const timer = setTimeout(() => change((m) => m), next - Date.now());
    return () => clearTimeout(timer);
  }, [model, now, ready, change]);

  // before the write below: the calls come back to this screen with what the other one put off
  const was = useRef(elsewhere);
  useEffect(() => {
    if (was.current && !elsewhere) {
      const kept = stored();
      change((m) => ({ ...m, later: { ...m.later, ...kept } }));
    }
    was.current = elsewhere;
  }, [elsewhere, change]);

  useEffect(() => {
    if (elsewhere) return;
    try {
      localStorage.setItem(STORE, JSON.stringify(model.later));
    } catch {
      // no storage: a reload forgets what was put off, and the board still knows until its reminder
    }
  }, [model.later, elsewhere]);

  return { model, now, change };
}
