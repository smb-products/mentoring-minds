import { useCallback, useEffect, useRef, useState } from 'react';
import { NO_MARKS } from './marks';
import { markKey } from './usePages';

const WAIT = 900; // after her last mark
const LONGEST = 5000; // while she keeps writing
const FAILED = 'Not saved yet. Check your connection.';

/**
 * Each page's marks, with undo and redo, saved as she goes.
 * initial: [{ fileId, page, marks }] · save({ fileId, page, marks }) → Result
 * status: 'idle' (nothing changed yet) | 'saving' | 'saved' | 'error' (with `error`, what to tell her)
 * flush() saves what's waiting now and says whether everything is safe; discard() gives it up instead.
 * kept() is what's saved, like `initial`.
 */
export function useMarkup({ initial, save }) {
  const [pages, setPages] = useState(() => Object.fromEntries(initial.map((m) => [markKey(m.fileId, m.page), { fileId: m.fileId, page: m.page, now: m.marks, past: [], future: [] }])));
  const [status, setStatus] = useState('idle');
  const [error, setError] = useState(null);
  // The truth for handlers and timers, which run between renders.
  const ref = useRef(null);
  if (!ref.current) ref.current = { pages, saved: Object.fromEntries(Object.entries(pages).map(([k, p]) => [k, p.now])), timer: null, since: null, running: null };
  const saveRef = useRef(save);
  saveRef.current = save;

  const waiting = useCallback(() => {
    const { pages: all, saved } = ref.current;
    return Object.keys(all).filter((k) => all[k].now !== (saved[k] ?? NO_MARKS));
  }, []);

  const flush = useCallback(() => {
    const me = ref.current;
    window.clearTimeout(me.timer);
    me.since = null;
    if (me.running) return me.running;
    if (!waiting().length) {
      setStatus((s) => (s === 'idle' ? s : 'saved'));
      return Promise.resolve(true);
    }
    // One save at a time, so an older one can never land on top of a newer one. A change made meanwhile goes next.
    // (There's something to save, so this always waits for the server before `finally` clears `running`.)
    me.running = (async () => {
      try {
        for (let [key] = waiting(); key; [key] = waiting()) {
          setStatus('saving');
          const { fileId, page, now } = me.pages[key];
          const r = await saveRef.current({ fileId, page, marks: now });
          if (!r.ok) {
            setStatus('error');
            setError(r.code === 'INVALID' || r.code === 'FORBIDDEN' ? r.error : FAILED);
            return false;
          }
          me.saved[key] = now;
        }
        setStatus('saved');
        return true;
      } finally {
        me.running = null;
      }
    })();
    return me.running;
  }, [waiting]);

  const put = useCallback(
    (key, page) => {
      const me = ref.current;
      me.pages = { ...me.pages, [key]: page };
      setPages(me.pages);
      setStatus('saving');
      window.clearTimeout(me.timer);
      me.since ??= Date.now();
      me.timer = window.setTimeout(flush, Math.max(0, Math.min(WAIT, me.since + LONGEST - Date.now())));
    },
    [flush],
  );

  /** The actions for one page. */
  const on = (fileId, page) => {
    const key = markKey(fileId, page);
    const get = () => ref.current.pages[key] ?? { fileId, page, now: NO_MARKS, past: [], future: [] };
    const step = (from, to) => () => {
      const p = get();
      if (p[from].length) put(key, { ...p, now: p[from].at(-1), [from]: p[from].slice(0, -1), [to]: [...p[to], p.now] });
    };
    return {
      marks: get().now,
      canUndo: get().past.length > 0,
      canRedo: get().future.length > 0,
      change: (now) => { const p = get(); put(key, { ...p, now, past: [...p.past, p.now], future: [] }); },
      undo: step('past', 'future'),
      redo: step('future', 'past'),
      /** Takes back the last change as if it never happened (the first tap of a double-tap). */
      revert: () => { const p = get(); if (p.past.length) put(key, { ...p, now: p.past.at(-1), past: p.past.slice(0, -1) }); },
    };
  };

  useEffect(() => {
    const onHide = () => document.visibilityState === 'hidden' && waiting().length && flush();
    const onOnline = () => waiting().length && flush();
    const onLeave = (e) => waiting().length && e.preventDefault();
    document.addEventListener('visibilitychange', onHide);
    window.addEventListener('online', onOnline);
    window.addEventListener('beforeunload', onLeave);
    return () => {
      document.removeEventListener('visibilitychange', onHide);
      window.removeEventListener('online', onOnline);
      window.removeEventListener('beforeunload', onLeave);
      if (waiting().length) flush(); // the Back button: the view is gone, her marks still go
    };
  }, [flush, waiting]);

  const kept = useCallback(() => Object.entries(ref.current.saved).map(([key, marks]) => ({ fileId: ref.current.pages[key].fileId, page: ref.current.pages[key].page, marks })), []);

  /** She leaves without the marks that couldn't be saved: back to what's saved, so nothing is sent later. */
  const discard = useCallback(() => {
    const me = ref.current;
    window.clearTimeout(me.timer);
    for (const key of waiting()) me.pages = { ...me.pages, [key]: { ...me.pages[key], now: me.saved[key] ?? NO_MARKS } };
  }, [waiting]);

  return { pages, on, flush, discard, status, error, kept };
}
