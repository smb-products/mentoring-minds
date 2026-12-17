import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { MARKUP_MAX_TEXT } from '@/lib/markup';
import { clamp, INK, isStep, NO_MARKS, pointAt, stampAt, strokePath, TEXT_SIZE, touches, UNITS, WIDTHS } from './marks';
import { MarksLayer, strokeLook, textBox } from './MarksLayer';
import { PageSurface } from './PageSurface';

const MAX_ZOOM = 4;
const SLOP = 8; // px a finger can wobble before the page moves
const TAP = 12; // px a tap can wobble
const DOUBLE_TAP = 320; // ms
const ERASER = 12; // page units
const NO_INSET = { top: 0, right: 0, bottom: 0, left: 0 };

/** The zoom the app is drawn at (the text size in Settings zooms all of it). */
function zoomOf(el) {
  if (typeof el.currentCSSZoom === 'number') return el.currentCSSZoom;
  let zoom = 1;
  for (let node = el; node; node = node.parentElement) zoom *= Number.parseFloat(getComputedStyle(node).zoom) || 1;
  return zoom;
}

/**
 * The shared annotation canvas: a handed-in page with an editable layer of marks above it. Vienne marks on it (S54),
 * a child writes on a worksheet (S49), a family looks at the marks (S55, `readOnly`). It fills its parent, which
 * must be positioned, and has no tools of its own.
 *
 *  page      one of usePages()' pages
 *  marks     { strokes, texts, stamps } (src/lib/markup.ts). Never changed here: onChange(next) gets a new one.
 *  tool      'pen' | 'highlighter' | 'text' | 'stamp' | 'eraser', with `color` (pen, text) and `stamp` (its kind)
 *  onRevert  drops the last change (the first tap of a double-tap was meant for the zoom)
 *  inset     px to keep clear around the page at its normal size, for a toolbar on top
 *  visit     a new value shows the whole page again, even if it's the same page
 *
 * A pen (an Apple Pencil) always draws. Once one has touched the page, fingers never draw again: they move and
 * zoom, so a resting palm does nothing. With no pen, one finger draws and two move and zoom.
 */
export function AnnotationCanvas({ page, marks = NO_MARKS, readOnly = false, tool = 'pen', color = 'red', stamp = 'check', onChange, onRevert, inset = NO_INSET, visit, label }) {
  const rootRef = useRef(null);
  const pageRef = useRef(null);
  const liveRef = useRef(null);
  const editorRef = useRef(null);
  const textEls = useRef(new WeakMap());
  const [appZoom, setAppZoom] = useState(1);
  const [stage, setStage] = useState(null); // { w, h } in px
  const [aspects, setAspects] = useState({}); // page key → height ÷ width
  const [failed, setFailed] = useState({});
  const [drawnAt, setDrawnAt] = useState(1); // the zoom a PDF page is drawn for
  const [erased, setErased] = useState(null); // the marks while the eraser is down
  const [editing, setEditing] = useState(null); // { x, y, text, color, mark? }

  const aspect = aspects[page.key] ?? null;
  const broken = page.failed || failed[page.key];
  const shown = erased ?? marks;

  // The page at its normal size: as large as fits.
  const room = stage && { w: Math.max(40, stage.w - inset.left - inset.right), h: Math.max(40, stage.h - inset.top - inset.bottom) };
  const fit = room && aspect ? Math.min(room.w, room.h / aspect) : 0;
  const box = fit ? { w: fit, h: fit * aspect, left: inset.left + (room.w - fit) / 2, top: inset.top + (room.h - fit * aspect) / 2 } : null;

  // What the handlers read: they run many times between two renders.
  const now = useRef({});
  Object.assign(now.current, { marks, readOnly, tool, color, stamp, onChange, onRevert, aspect, box, room, inset, editing });
  const view = useRef({ s: 1, x: 0, y: 0 }); // zoom, and how far the page has moved
  const hand = useRef({ mode: null, fingers: new Map(), pen: false, two: false, line: null, lastTap: null, start: null });

  /* ── Layout ── */
  useLayoutEffect(() => {
    const el = rootRef.current;
    setAppZoom(zoomOf(el.parentElement));
    const measure = () => setStage({ w: el.clientWidth, h: el.clientHeight });
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const place = useCallback((next) => {
    const { box: b, room: r, inset: i } = now.current;
    // Not loaded yet, so there's no shape to zoom: 1x now, and the page shows whole once it loads.
    const s = b ? clamp(next.s, 1, MAX_ZOOM) : 1;
    // Smaller than the room: centred. Bigger: its edges stop a little inside, so nothing hides under the toolbar.
    const along = (pos, size, space, from) => {
      const spare = size * s - space;
      if (spare <= 0) return from - spare / 2 - pos.base;
      const slack = Math.min(72, spare);
      return clamp(pos.base + pos.by, from - spare - slack, from + slack) - pos.base;
    };
    view.current = s === 1 ? { s, x: 0, y: 0 } : { s, x: along({ base: b.left, by: next.x }, b.w, r.w, i.left), y: along({ base: b.top, by: next.y }, b.h, r.h, i.top) };
    if (pageRef.current) pageRef.current.style.transform = s === 1 ? '' : `translate(${view.current.x}px, ${view.current.y}px) scale(${s})`;
    rootRef.current.dataset.zoom = s.toFixed(2);
  }, []);

  /** After the page has moved: draw a PDF again, as sharp as it's now shown. */
  const settle = useCallback(() => setDrawnAt(Math.ceil(view.current.s)), []);
  const resetZoom = useCallback(() => {
    place({ s: 1, x: 0, y: 0 });
    settle();
  }, [place, settle]);

  // A new page, or a turned tablet: start from the whole page.
  useLayoutEffect(() => {
    const h = hand.current;
    Object.assign(h, { mode: null, line: null, lastTap: null });
    liveRef.current?.removeAttribute('d');
    setErased(null);
    resetZoom();
  }, [page.key, visit, stage?.w, stage?.h, resetZoom]);

  /* ── Text ── */
  const commitText = useCallback(() => {
    const { editing: e, marks: m } = now.current;
    if (!e) return;
    now.current.editing = null;
    setEditing(null);
    const text = e.text.trim().slice(0, MARKUP_MAX_TEXT);
    if (text === (e.mark?.text ?? '') && e.color === (e.mark?.color ?? e.color)) return;
    const next = text && { x: e.x, y: e.y, text, color: e.color };
    change({ ...m, texts: e.mark ? m.texts.flatMap((t) => (t === e.mark ? (next ? [next] : []) : [t])) : [...m.texts, next] });
  }, []);
  // A colour picked while she types is for that text.
  useEffect(() => {
    setEditing((e) => e && { ...e, color });
  }, [color]);
  useEffect(() => {
    if (tool !== 'text') commitText();
  }, [tool, commitText]);

  const change = (next) => {
    now.current.marks = next;
    now.current.onChange?.(next);
  };

  /* ── Drawing ── */
  /** Where the pointer is on the page, 0–1 (outside that, beside the page). */
  const onPage = (e) => {
    const r = pageRef.current.getBoundingClientRect();
    return { x: (e.clientX - r.left) / r.width, y: (e.clientY - r.top) / r.height, pressure: e.pointerType === 'pen' ? e.pressure : 0.5 };
  };

  const textUnder = (e) =>
    now.current.marks.texts.findLast((t) => {
      const r = textEls.current.get(t)?.getBoundingClientRect();
      return r && e.clientX >= r.left - 6 && e.clientX <= r.right + 6 && e.clientY >= r.top - 4 && e.clientY <= r.bottom + 4;
    });

  const eraseAt = (e) => {
    const { aspect: a } = now.current;
    const h = hand.current;
    // The whole way from the last spot, a few px at a time: a quick swipe reports spots far apart.
    const from = h.wiped ?? { clientX: e.clientX, clientY: e.clientY };
    const steps = Math.max(1, Math.ceil(Math.hypot(e.clientX - from.clientX, e.clientY - from.clientY) / 6));
    const way = Array.from({ length: steps }, (_, i) => ({ clientX: from.clientX + ((e.clientX - from.clientX) * (i + 1)) / steps, clientY: from.clientY + ((e.clientY - from.clientY) * (i + 1)) / steps }));
    h.wiped = way.at(-1);
    const spots = way.map(onPage).map((p) => [p.x, p.y]);
    const texts = new Set(way.map(textUnder));
    const keep = (kind) => (m) => (kind === 'texts' ? !texts.has(m) : !spots.some((at) => touches(kind, m, at, a, ERASER)));
    const left = { strokes: h.left.strokes.filter(keep('strokes')), texts: h.left.texts.filter(keep('texts')), stamps: h.left.stamps.filter(keep('stamps')) };
    if (['strokes', 'texts', 'stamps'].every((k) => left[k].length === h.left[k].length)) return;
    h.left = left;
    setErased(left);
  };

  const drawLine = () => {
    const { line } = hand.current;
    if (!line || !liveRef.current) return;
    const look = strokeLook(line);
    liveRef.current.setAttribute('d', strokePath(line, now.current.aspect));
    liveRef.current.style.fill = look.fill;
    liveRef.current.style.opacity = look.opacity;
  };

  const startDrawing = (e) => {
    const h = hand.current;
    const p = onPage(e);
    if (p.x < 0 || p.x > 1 || p.y < 0 || p.y > 1) return false;
    const { tool: t, color: c, marks: m } = now.current;
    Object.assign(h, { mode: 'draw', id: e.pointerId, type: e.pointerType, start: { x: e.clientX, y: e.clientY, at: e.timeStamp }, tap: true });
    if (t === 'pen' || t === 'highlighter') {
      h.line = { tool: t, color: t === 'pen' ? c : 'yellow', width: WIDTHS[t], points: [pointAt(p)] };
      drawLine();
    } else if (t === 'eraser') {
      Object.assign(h, { left: m, wiped: null });
      eraseAt(e);
    }
    return true;
  };

  const keepDrawing = (e) => {
    const h = hand.current;
    if (Math.hypot(e.clientX - h.start.x, e.clientY - h.start.y) > TAP) h.tap = false;
    if (h.line) {
      // Every point the pen reported since the last frame, not just the newest.
      const all = e.nativeEvent.getCoalescedEvents?.() ?? [];
      for (const ev of all.length ? all : [e]) {
        const p = pointAt(onPage(ev));
        if (isStep(h.line.points.at(-1), p, now.current.aspect, view.current.s)) h.line.points.push(p);
      }
      drawLine();
    } else if (now.current.tool === 'eraser' && h.left) eraseAt(e);
  };

  const stopDrawing = () => {
    const h = hand.current;
    Object.assign(h, { mode: null, line: null, left: null });
    liveRef.current?.removeAttribute('d');
    setErased(null);
  };

  const finishDrawing = (e) => {
    const h = hand.current;
    const { marks: m, tool: t, stamp: kind, color: c, aspect: a } = now.current;
    const { line, left, tap, type, start } = h;
    stopDrawing();

    // Zoomed in, a double-tap goes back to the whole page, and neither tap leaves a mark.
    const finger = type === 'touch' && tap && e.timeStamp - start.at < 300;
    if (finger && isDoubleTap(e)) {
      if (h.lastTap.marked) now.current.onRevert?.();
      h.lastTap = null;
      resetZoom();
      return;
    }

    if (line) change({ ...m, strokes: [...m.strokes, line] });
    else if (left && left !== m) change(left);
    else if (t === 'stamp' && tap) {
      const p = onPage(e);
      change({ ...m, stamps: [...m.stamps, stampAt(kind, [p.x, p.y], a)] });
    } else if (t === 'text' && tap) {
      const p = onPage(e);
      const mark = textUnder(e);
      // Now, not on the next render: iPads only open the keyboard from inside the tap.
      flushSync(() => setEditing(mark ? { ...mark, mark } : { x: pointAt({ x: Math.min(p.x, 0.85), y: 0 })[0], y: pointAt({ x: 0, y: clamp(p.y - (TEXT_SIZE * 0.6) / UNITS / a, 0, 0.97) })[1], text: '', color: c }));
      editorRef.current?.focus({ preventScroll: true });
    }
    h.lastTap = finger ? { x: e.clientX, y: e.clientY, at: e.timeStamp, marked: now.current.marks !== m } : null;
  };

  const isDoubleTap = (e) => {
    const last = hand.current.lastTap;
    return view.current.s > 1 && last && e.timeStamp - last.at < DOUBLE_TAP && Math.hypot(e.clientX - last.x, e.clientY - last.y) < 40;
  };

  /* ── Moving and zooming ── */
  /** The middle of the fingers on the stage, and how far apart they are. */
  const grip = () => {
    const pts = [...hand.current.fingers.values()].slice(0, 2);
    const r = rootRef.current.getBoundingClientRect();
    const x = pts.reduce((n, p) => n + p.x, 0) / pts.length - r.left;
    const y = pts.reduce((n, p) => n + p.y, 0) / pts.length - r.top;
    return { x, y, apart: pts.length === 2 ? Math.max(1, Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y)) : 0 };
  };
  const startMoving = () => {
    Object.assign(hand.current, { mode: 'move', from: grip(), base: { ...view.current }, moved: false });
  };
  /** Zooms to `s` with the spot that was under `from` now under `to`. */
  const zoomTo = (base, s, from, to) => {
    const { box: b } = now.current;
    if (!b) return;
    const next = clamp(s, 1, MAX_ZOOM);
    place({ s: next, x: to.x - b.left - ((from.x - b.left - base.x) / base.s) * next, y: to.y - b.top - ((from.y - b.top - base.y) / base.s) * next });
  };
  const keepMoving = () => {
    const h = hand.current;
    const to = grip();
    if (!h.moved && !to.apart && Math.hypot(to.x - h.from.x, to.y - h.from.y) < SLOP) return;
    h.moved = true;
    zoomTo(h.base, to.apart && h.from.apart ? (h.base.s * to.apart) / h.from.apart : h.base.s, h.from, to);
  };

  /* ── Pointers ── */
  const fromEditor = (e) => e.target === editorRef.current;

  const onPointerDown = (e) => {
    if (fromEditor(e) || !now.current.box || (e.pointerType === 'mouse' && e.button !== 0)) return;
    const h = hand.current;
    commitText();
    const touch = e.pointerType === 'touch';
    if (e.pointerType === 'pen') h.pen = true;
    // A palm while the pen or the mouse is drawing.
    if (touch && h.mode === 'draw' && h.type !== 'touch') return;
    try {
      rootRef.current.setPointerCapture(e.pointerId);
    } catch {
      // The pointer is already gone.
    }
    if (!touch && !now.current.readOnly) {
      // The pen wins over fingers already down.
      h.fingers.clear();
      stopDrawing();
      startDrawing(e);
      return;
    }
    h.fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (h.fingers.size === 1) Object.assign(h, { two: false, start: { x: e.clientX, y: e.clientY, at: e.timeStamp } });
    if (h.fingers.size > 1) h.two = true;
    if (h.fingers.size === 1 && !now.current.readOnly && !h.pen && startDrawing(e)) return;
    if (h.mode === 'draw') stopDrawing(); // a second finger: it was never a line
    startMoving();
  };

  const onPointerMove = (e) => {
    const h = hand.current;
    if (h.fingers.has(e.pointerId)) h.fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (h.mode === 'draw') {
      if (e.pointerId === h.id) keepDrawing(e);
    } else if (h.mode === 'move' && h.fingers.has(e.pointerId)) keepMoving();
  };

  const onPointerUp = (e) => {
    const h = hand.current;
    const finger = h.fingers.delete(e.pointerId);
    if (h.mode === 'draw') {
      if (e.pointerId === h.id) finishDrawing(e);
      return;
    }
    if (h.mode !== 'move' || !finger) return;
    if (h.fingers.size) {
      startMoving(); // one finger lifted from a pinch: the other keeps moving the page, and never draws
      return;
    }
    h.mode = null;
    if (!h.moved && !h.two && e.timeStamp - h.start.at < 300) {
      if (isDoubleTap(e)) resetZoom();
      h.lastTap = { x: e.clientX, y: e.clientY, at: e.timeStamp, marked: false };
    }
    settle();
  };

  const onPointerCancel = (e) => {
    const h = hand.current;
    h.fingers.delete(e.pointerId);
    if (h.mode === 'draw' && e.pointerId === h.id) stopDrawing();
    else if (h.mode === 'move' && !h.fingers.size) {
      h.mode = null;
      settle();
    }
  };

  useEffect(() => {
    const el = rootRef.current;
    let t;
    // A trackpad's pinch (or Ctrl and the wheel) zooms; the wheel moves a zoomed page.
    const onWheel = (e) => {
      e.preventDefault();
      const r = el.getBoundingClientRect();
      const at = { x: e.clientX - r.left, y: e.clientY - r.top };
      const v = view.current;
      if (e.ctrlKey || e.metaKey) zoomTo(v, v.s * Math.exp(-e.deltaY / 200), at, at);
      else place({ ...v, x: v.x - e.deltaX, y: v.y - e.deltaY });
      window.clearTimeout(t);
      t = window.setTimeout(settle, 200);
    };
    // Safari needs these to be refused by hand: Scribble would swallow short pencil strokes, and the mouse events a
    // tap sends afterwards would take the focus from the text box it just opened.
    const refuse = (e) => e.target !== editorRef.current && e.cancelable && e.preventDefault();
    el.addEventListener('wheel', onWheel, { passive: false });
    el.addEventListener('touchmove', refuse, { passive: false });
    el.addEventListener('mousedown', refuse);
    return () => {
      window.clearTimeout(t);
      el.removeEventListener('wheel', onWheel);
      el.removeEventListener('touchmove', refuse);
      el.removeEventListener('mousedown', refuse);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [place, settle]);

  const unit = fit / UNITS;
  return (
    <div
      ref={rootRef}
      role="group"
      aria-label={label}
      data-annotation-canvas
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerCancel}
      onClick={() => editorRef.current?.focus({ preventScroll: true })}
      onContextMenu={(e) => e.preventDefault()}
      className={`absolute inset-0 select-none overflow-hidden [-webkit-touch-callout:none] ${readOnly ? '' : tool === 'text' ? 'cursor-text' : 'cursor-crosshair'}`}
      // Undo the app's text-size zoom here: pointer positions and the page's box then agree in every browser.
      style={{ touchAction: 'none', zoom: 1 / appZoom }}
    >
      <div
        ref={pageRef}
        data-page={page.key}
        data-ready={box ? '' : undefined}
        className="absolute origin-top-left overflow-hidden bg-white shadow-card"
        style={box ? { left: box.left, top: box.top, width: box.w, height: box.h } : { visibility: 'hidden', width: 1, height: 1 }}
      >
        {!page.loading && !broken && (
          <PageSurface
            page={page}
            width={Math.round(fit * drawnAt)}
            onSize={(a) => setAspects((all) => (all[page.key] === a ? all : { ...all, [page.key]: a }))}
            onFail={() => setFailed((all) => ({ ...all, [page.key]: true }))}
          />
        )}
        {box && (
          <MarksLayer
            marks={shown}
            aspect={aspect}
            unit={unit}
            liveRef={liveRef}
            hideText={editing?.mark}
            textRef={(mark, el) => el && textEls.current.set(mark, el)}
          />
        )}
        {editing && (
          <textarea
            ref={editorRef}
            aria-label="Text on the page"
            value={editing.text}
            maxLength={MARKUP_MAX_TEXT}
            rows={1}
            placeholder="Type here"
            onChange={(e) => setEditing({ ...editing, text: e.target.value })}
            onBlur={commitText}
            onKeyDown={(e) => {
              if (e.key !== 'Escape') return;
              e.stopPropagation();
              commitText();
            }}
            className="absolute min-w-[8em] resize-none select-text overflow-hidden rounded-sm border-0 bg-white/80 p-0 font-medium outline-2 outline-offset-4 outline-primary [field-sizing:content]"
            // At least 16px while she types: under that, an iPhone zooms the whole app in.
            style={{ ...textBox(editing, unit), fontSize: Math.max(16, TEXT_SIZE * unit), color: INK[editing.color], touchAction: 'auto' }}
          />
        )}
      </div>
      {broken ? (
        <p className="absolute inset-0 grid place-content-center px-8 text-center text-body text-muted-foreground" style={{ zoom: appZoom }}>
          <span>
            This page can’t be shown here.{' '}
            {/* Its taps are its own: the canvas under it would take them for drawing. */}
            <a href={page.file.url} target="_blank" rel="noopener noreferrer" onPointerDown={(e) => e.stopPropagation()} className="hit-area font-medium text-brand hover:underline">Open the original</a>.
          </span>
        </p>
      ) : (
        !box && <p className="absolute inset-0 grid place-content-center text-body text-muted-foreground" style={{ zoom: appZoom }}>Opening the page…</p>
      )}
    </div>
  );
}
