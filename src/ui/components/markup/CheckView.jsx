import { useContext, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';
import { ChevronDown, ChevronUp, FileText } from 'lucide-react';
import { markCount } from '@/lib/markup';
import { saveMarkup } from '@/server/assignments';
import { api, useAction } from '../../api';
import { thrown } from '../../api/live';
import { changed } from '../../api/live-hooks';
import { cn } from '../../lib/cn';
import { fmtLongDay } from '../../lib/format';
import { OverlayContext } from '../shell/Masthead';
import { useShell } from '../shell/ShellContext';
import { Button } from '../ui/Button';
import { Stars } from '../ui/Display';
import { Field, Input, Textarea } from '../ui/Form';
import { useResultToast, useToast } from '../ui/Toast';
import { AnnotationCanvas } from './AnnotationCanvas';
import { MarkupToolbar, toolbarLayout } from './MarkupToolbar';
import { PageStrip } from './PageStrip';
import { useMarkup } from './useMarkup';
import { isPdf, usePages } from './usePages';

/** Wide enough, and on its side: the grading panel is a column. Otherwise it's a sheet at the bottom. */
const WIDE = '(orientation: landscape) and (min-width: 700px)';
const onWide = (tell) => {
  const q = window.matchMedia(WIDE);
  q.addEventListener('change', tell);
  return () => q.removeEventListener('change', tell);
};
const useWide = () => useSyncExternalStore(onWide, () => window.matchMedia(WIDE).matches, () => true);

const SIDE = 'mm-markup-side';
const savedSide = () => {
  try {
    return localStorage.getItem(SIDE) === 'left' ? 'left' : 'right';
  } catch {
    return 'right';
  }
};

const STAR_NAMES = ['1 star', '2 stars', '3 stars'];
/** A typed number, or null for an empty box. */
const numberOrNull = (v) => (v.trim() === '' ? null : Number(v));

/**
 * Vienne checks a hand-in (S48, S54): one full-screen view where she marks up the pages and grades. Her marks are a
 * layer of their own, saved as she goes. Reopened, it starts filled in.
 *  markup    her saved marks · onKeep(markup) gets them as they are when the view goes
 *  onSaved   gets the submission after Save or Send back, then the view closes
 */
export function CheckView({ submission: s, markup, onKeep, onSaved, onClose }) {
  const host = useContext(OverlayContext);
  const { mode } = useShell();
  const wide = useWide();
  const show = useResultToast();
  const toast = useToast();
  const name = s.student.firstName;
  const [photos] = useState(() => [...s.photos].sort((x, y) => x.number - y.number).filter((p) => p.file));
  const n = photos.length;

  /* ── Pages and marks ── */
  const pages = usePages(photos.map((p) => p.file));
  const [currentKey, setCurrentKey] = useState(null);
  // By key, not number: a PDF's pages appear once it's read, and she stays on the page she's on.
  const index = Math.max(0, pages.findIndex((p) => p.key === currentKey));
  const page = pages[index];
  // The server function itself, not api's: that re-reads the assignment and the shell's counts after every write, and
  // the next save would wait behind them. One refresh when the view goes is enough.
  const stale = useRef(false);
  const save = async (input) => {
    const r = await saveMarkup({ submissionId: s.id, ...input }).catch(thrown);
    if (r.ok) stale.current = true;
    return r;
  };
  const m = useMarkup({ initial: markup, save });
  const layer = page ? m.on(page.file.id, page.number) : null;
  const keep = useRef(null);
  keep.current = () => {
    onKeep(m.kept());
    if (stale.current) changed();
  };
  useEffect(() => () => keep.current(), []);

  const go = (i) => {
    // Back to the whole page before she moves on (a trackpad pinch, all the way out): the canvas can't do it for a page
    // that hasn't loaded yet. Not a canvas per page: a new one forgets her pen is out, and her palm would draw.
    stageRef.current?.querySelector('[data-annotation-canvas]')?.dispatchEvent(new WheelEvent('wheel', { ctrlKey: true, deltaY: 10_000 }));
    setCurrentKey(pages[i].key);
    m.flush();
  };

  /* ── Tools ── */
  const [tool, setTool] = useState('pen');
  const [color, setColor] = useState('red');
  const [stamp, setStamp] = useState('check');
  const [side, setSide] = useState(savedSide);
  const stageRef = useRef(null);
  const [stage, setStage] = useState(null);
  const [appZoom, setAppZoom] = useState(1);
  useEffect(() => {
    const el = stageRef.current;
    if (!el) return undefined;
    const measure = () => {
      setStage({ w: el.clientWidth, h: el.clientHeight });
      setAppZoom(el.currentCSSZoom ?? ({ LARGE: 1.125, XLARGE: 1.25 }[el.closest('[data-text]')?.dataset.text] || 1));
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [host]);
  const bar = stage && toolbarLayout({ ...stage, vertical: wide, side });
  const inset = { top: 8, right: 8, bottom: 8, left: 8, ...Object.fromEntries(Object.entries(bar?.room ?? {}).map(([k, v]) => [k, v * appZoom])) };

  /* ── Grading ── */
  const graded = s.status === 'GRADED';
  const [stars, setStars] = useState(graded && s.stars ? s.stars : 0);
  const [score, setScore] = useState(graded && s.score != null ? String(s.score) : '');
  const [maxScore, setMaxScore] = useState(graded && s.maxScore != null ? String(s.maxScore) : '');
  const [feedback, setFeedback] = useState(graded ? (s.feedback ?? '') : '');
  const [grade] = useAction(api.assignments.gradePhotoWork);
  const [returnIt] = useAction(api.assignments.returnSubmission);
  const [busy, setBusy] = useState(false);
  // The sheet (phones, and a tablet held upright). A phone opens with it up; a tablet starts with the whole page.
  const [raised, setRaised] = useState(mode === 'phone');
  const open = wide || raised;
  const [leaving, setLeaving] = useState(false);

  /** Her marks first, then the grade: the family never gets a result with marks missing. */
  const finish = async (write, title, description) => {
    setBusy(true);
    try {
      if (!(await m.flush())) {
        toast({ tone: 'error', title: 'Your marks aren’t saved yet. Check your connection and try again.' });
        return;
      }
      stale.current = false; // the grade refreshes everything itself
      const data = show(await write(), title, description);
      if (data) onSaved(data);
    } finally {
      setBusy(false);
    }
  };
  const done = async () => {
    if (busy) return; // Save or Send back is on its way, and closes the view itself
    if (await m.flush()) onClose();
    else setLeaving(true);
  };

  /* ── The dialog: focus, Tab and Escape, as in Drawer ── */
  const rootRef = useRef(null);
  const keys = useRef(null);
  keys.current = (e) => {
    if (e.key === 'Escape') {
      if (leaving) setLeaving(false);
      else done();
      return;
    }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && !/^(INPUT|TEXTAREA)$/.test(document.activeElement?.tagName)) {
      e.preventDefault();
      if (e.shiftKey) layer?.redo();
      else layer?.undo();
      return;
    }
    if (e.key !== 'Tab' || !rootRef.current) return;
    const items = [...rootRef.current.querySelectorAll('button:not([disabled]),a[href],input,textarea')].filter((el) => el.offsetParent);
    const edge = e.shiftKey ? items[0] : items.at(-1);
    if (document.activeElement !== edge) return;
    e.preventDefault();
    (e.shiftKey ? items.at(-1) : items[0])?.focus({ preventScroll: true });
  };
  useEffect(() => {
    const opener = document.activeElement;
    const onKey = (e) => keys.current(e);
    document.addEventListener('keydown', onKey);
    rootRef.current?.focus({ preventScroll: true });
    return () => {
      document.removeEventListener('keydown', onKey);
      if (opener instanceof HTMLElement && opener.isConnected) opener.focus({ preventScroll: true });
    };
  }, []);

  // Swipe the sheet's handle up or down.
  const swipe = useRef(null);
  if (!host) return null;

  const panel = (
    <section aria-label="Grading" className={cn('flex flex-col border-border bg-popover text-popover-foreground', wide ? 'w-[300px] shrink-0 border-l' : 'absolute inset-x-0 bottom-0 z-20 max-h-[70%] rounded-t-lg border-t shadow-float')}>
      {!wide && (
        <button
          type="button"
          aria-expanded={raised}
          aria-label={raised ? 'Lower the grading sheet' : 'Raise the grading sheet'}
          onClick={() => setRaised(!raised)}
          onTouchStart={(e) => (swipe.current = e.touches[0].clientY)}
          onTouchEnd={(e) => {
            const by = e.changedTouches[0].clientY - swipe.current;
            if (Math.abs(by) < 30) return;
            e.preventDefault(); // a swipe, so not a click as well
            setRaised(by < 0);
          }}
          className="relative flex h-[52px] w-full shrink-0 touch-none items-center justify-center gap-1.5 rounded-t-lg pt-1.5 text-body font-medium hover:bg-muted"
        >
          <span aria-hidden className="absolute top-1.5 h-1 w-9 rounded-sm bg-border" />
          {raised ? 'Show the whole page' : 'Grade'}
          {raised ? <ChevronDown size={18} strokeWidth={1.75} aria-hidden /> : <ChevronUp size={18} strokeWidth={1.75} aria-hidden />}
        </button>
      )}
      {open && (
        <>
          <div className={cn('kid-drawer-body min-h-0 flex-1 space-y-5 overflow-y-auto overscroll-contain px-5', wide ? 'py-5' : 'pb-5 pt-2')}>
            <div>
              <p id={`stars-${s.id}`} className="text-small font-medium">Stars</p>
              <div className="mt-1.5 grid grid-cols-3 gap-2" role="radiogroup" aria-labelledby={`stars-${s.id}`}>
                {[1, 2, 3].map((k) => (
                  <button key={k} type="button" role="radio" aria-checked={stars === k} aria-label={STAR_NAMES[k - 1]} onClick={() => setStars(k)} className={cn('flex h-[48px] items-center justify-center rounded-md border-2 transition-colors', stars === k ? 'border-primary bg-brand-soft' : 'border-border hover:bg-muted')}>
                    <Stars count={stars === k ? k : 0} max={k} size={17} />
                  </button>
                ))}
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Score">{(id) => <Input id={id} type="number" inputMode="numeric" min={0} value={score} onChange={(e) => setScore(e.target.value)} />}</Field>
              <Field label="Out of">{(id) => <Input id={id} type="number" inputMode="numeric" min={1} value={maxScore} onChange={(e) => setMaxScore(e.target.value)} />}</Field>
            </div>
            <label className="block">
              <span className="text-small font-medium">Note for the family (optional)</span>
              <Textarea rows={3} value={feedback} onChange={(e) => setFeedback(e.target.value)} className="mt-1.5" placeholder="Great work showing every step!" />
            </label>
            <div>
              <p className="text-small font-medium">Open the originals</p>
              <ul className="mt-1.5 flex flex-wrap gap-2">
                {photos.map((p, i) => (
                  <li key={p.number} className={isPdf(p.file) ? 'w-full' : undefined}>
                    {isPdf(p.file) ? (
                      <a href={p.file.url} target="_blank" rel="noopener noreferrer" className="flex min-h-[44px] items-center gap-2 rounded-md border border-border px-3 py-2 text-small font-medium text-brand hover:bg-muted">
                        <FileText size={18} strokeWidth={1.75} className="shrink-0" aria-hidden />
                        <span className="min-w-0 break-words">Open {p.file.filename}</span>
                      </a>
                    ) : (
                      <a href={p.file.url} target="_blank" rel="noopener noreferrer" className="block overflow-hidden rounded-md border border-border bg-muted hover:opacity-90">
                        <img src={p.file.url} alt={`${name}’s photo ${i + 1}`} className="size-[52px] object-cover" />
                      </a>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          </div>
          <div className={cn('flex shrink-0 items-center justify-end gap-2 border-t border-border px-5 pt-3', wide ? 'pb-4' : 'pb-[max(env(safe-area-inset-bottom),12px)]')}>
            <Button variant="ghost" disabled={busy} className="mr-auto pointer-coarse:h-[44px]" onClick={() => finish(() => returnIt({ submissionId: s.id, feedback }), 'Sent back for a redo', 'The family can hand it in again.')}>
              Send back
            </Button>
            <Button variant="primary" disabled={busy || !stars} className="pointer-coarse:h-[44px]" onClick={() => finish(() => grade({ submissionId: s.id, stars, score: numberOrNull(score), maxScore: numberOrNull(maxScore), feedback }), 'Checked', 'The family can see the result.')}>
              Save
            </Button>
          </div>
        </>
      )}
    </section>
  );

  const strip = page && <PageStrip pages={pages} index={index} onGo={go} marked={(p) => markCount(m.pages[p.key]?.now ?? { strokes: [], texts: [], stamps: [] }) > 0} vertical={wide} />;

  return createPortal(
    <div ref={rootRef} tabIndex={-1} role="dialog" aria-modal="true" aria-label={`Check ${name}’s work`} className="fixed inset-0 z-50 flex flex-col overflow-hidden bg-background text-foreground outline-none">
      <header className="flex shrink-0 items-center gap-3 border-b border-border bg-card px-4 pb-2 pt-[max(env(safe-area-inset-top),8px)]">
        <div className="min-w-0 flex-1">
          <h2 className="truncate text-title">{`Check ${name}’s work`}</h2>
          <p className="text-small text-muted-foreground">{`Sent ${fmtLongDay(s.submittedAt)}. ${n} ${n === 1 ? 'photo' : 'photos'}.`}</p>
        </div>
        <Button onClick={done} disabled={busy} className="pointer-coarse:h-[44px]">Done</Button>
      </header>
      {/* The sheet lies over the page, so raising it never makes the page jump. Lowered, only its handle shows. */}
      <div className={cn('relative flex min-h-0 flex-1', wide ? 'flex-row' : 'flex-col pb-[52px]')}>
        {wide && strip}
        <div ref={stageRef} className="relative min-h-0 min-w-0 flex-1 overflow-hidden bg-muted">
          {page ? (
            <>
              <AnnotationCanvas page={page} marks={layer.marks} tool={tool} color={color} stamp={stamp} onChange={layer.change} onRevert={layer.revert} inset={inset} label={`Page ${index + 1}, to mark`} />
              {bar && (
                <MarkupToolbar
                  tool={tool}
                  onTool={setTool}
                  color={color}
                  onColor={(c) => {
                    setColor(c);
                    if (tool !== 'pen' && tool !== 'text') setTool('pen');
                  }}
                  stamp={stamp}
                  onStamp={setStamp}
                  canUndo={layer.canUndo}
                  canRedo={layer.canRedo}
                  onUndo={layer.undo}
                  onRedo={layer.redo}
                  status={m.status}
                  error={m.error}
                  onRetry={m.flush}
                  vertical={wide}
                  side={side}
                  onSide={(to) => {
                    setSide(to);
                    try {
                      localStorage.setItem(SIDE, to);
                    } catch {
                      // Private browsing: it stays for this view.
                    }
                  }}
                  columns={bar.columns}
                />
              )}
            </>
          ) : (
            <p className="absolute inset-0 grid place-content-center text-body text-muted-foreground">No photos came with this one.</p>
          )}
        </div>
        {!wide && strip}
        {panel}
      </div>
      {leaving && (
        <div className="absolute inset-0 z-30 grid place-items-center bg-ink/35 p-4">
          <div role="alertdialog" aria-modal="true" aria-label="Leave without your last marks?" className="w-full max-w-sm rounded-lg border border-border bg-popover p-5 text-popover-foreground shadow-float">
            <p className="text-title">Leave without your last marks?</p>
            <p className="mt-1.5 text-body text-muted-foreground">They’re not saved yet. Check your connection and try again, or leave and lose them.</p>
            <div className="mt-5 flex flex-wrap justify-end gap-2">
              <Button onClick={() => { m.discard(); onClose(); }} className="pointer-coarse:h-[44px]">Leave anyway</Button>
              <Button variant="primary" autoFocus onClick={() => setLeaving(false)} className="pointer-coarse:h-[44px]">Keep marking</Button>
            </div>
          </div>
        </div>
      )}
    </div>,
    host,
  );
}
