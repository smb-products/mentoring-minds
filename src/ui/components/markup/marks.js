import { getStroke } from 'perfect-freehand';

/**
 * Drawing and hit-testing marks (src/lib/markup.ts has the format and the limits).
 * Marks are saved in 0–1 page coordinates. They're drawn in "page units": the page is always 1000 units wide and
 * 1000 × (height ÷ width) high, so a mark sits on the same spot and has the same size on every screen.
 */
export const UNITS = 1000;

export const NO_MARKS = { strokes: [], texts: [], stamps: [] };

/** Shares of the page's width. */
export const WIDTHS = { pen: 0.006, highlighter: 0.03 };
/** A text box's letters, in page units. */
export const TEXT_SIZE = 30;
/** Points closer than this (page units) add nothing to a line and would fill the page's limit. */
const MIN_STEP = 2;

/** Her ink, on white paper in light and dark mode: the ramps in globals.css, which don't change with the theme. The gold alone highlights orange. */
export const INK = { red: 'var(--mm-critical-600)', blue: 'var(--mm-brand-600)', black: 'var(--mm-neutral-900)', yellow: 'color-mix(in srgb, yellow 60%, var(--mm-gold-300))' };

/** What each stamp is called, and half its width and height in page units (its x and y are its middle). */
export const STAMPS = {
  check: { label: 'Check', rx: 34, ry: 34 },
  x: { label: 'X', rx: 34, ry: 34 },
  star: { label: 'Star', rx: 36, ry: 36 },
  great: { label: 'Great job!', rx: 108, ry: 32 },
};

const round = (n, places) => Math.round(n * 10 ** places) / 10 ** places;
export const clamp = (n, min, max) => Math.min(Math.max(n, min), Math.max(min, max));

/** A point as it's saved: [x, y, pressure], on the page. */
export const pointAt = ({ x, y, pressure }) => [round(clamp(x, 0, 1), 5), round(clamp(y, 0, 1), 5), round(clamp(pressure ?? 0.5, 0, 1), 2)];

/** Is `b` far enough from `a` to keep? `scale` is the zoom: zoomed in, smaller steps count. */
export const isStep = (a, b, aspect, scale = 1) => Math.hypot((b[0] - a[0]) * UNITS, (b[1] - a[1]) * UNITS * aspect) >= MIN_STEP / scale;

/** A stroke's outline as an SVG path, in page units. `aspect` is the page's height ÷ width. */
export function strokePath(stroke, aspect) {
  const pen = stroke.tool === 'pen';
  const outline = getStroke(
    stroke.points.map(([x, y, p]) => [x * UNITS, y * UNITS * aspect, p]),
    {
      // With the middle pressure, the pen comes out at its own width.
      size: stroke.width * UNITS,
      thinning: pen ? 0.6 : 0,
      smoothing: 0.6,
      streamline: 0.4,
      // A finger or a mouse has no pressure (0.5 all along): the line thins a little with speed instead.
      simulatePressure: pen && stroke.points.every((p) => p[2] === 0.5),
      last: true,
    },
  );
  if (!outline.length) return '';
  const f = (n) => n.toFixed(1);
  const mid = (a, b) => `${f((a[0] + b[0]) / 2)} ${f((a[1] + b[1]) / 2)}`;
  const start = mid(outline[outline.length - 1], outline[0]);
  return `M${start}${outline.map((p, i) => `Q${f(p[0])} ${f(p[1])} ${mid(p, outline[(i + 1) % outline.length])}`).join('')}Z`;
}

/** How far `p` is from the line a–b. */
function distance(p, a, b) {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const t = clamp(((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy || 1), 0, 1);
  return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy);
}

/** Does the eraser touch this stroke or stamp? `at` is [x, y] on the page (0–1), `reach` the eraser's size in page units. */
export function touches(kind, mark, at, aspect, reach) {
  const unit = ([x, y]) => [x * UNITS, y * UNITS * aspect];
  const p = unit(at);
  if (kind === 'stamps') {
    const [cx, cy] = unit([mark.x, mark.y]);
    const { rx, ry } = STAMPS[mark.kind];
    return Math.abs(p[0] - cx) <= rx + reach / 2 && Math.abs(p[1] - cy) <= ry + reach / 2;
  }
  const points = mark.points.map(unit);
  const near = reach + (mark.width * UNITS) / 2;
  return points.some((b, i) => distance(p, points[Math.max(0, i - 1)], b) <= near);
}

/** A stamp's middle, moved in so the whole stamp is on the page. */
export function stampAt(kind, [x, y], aspect) {
  const rx = STAMPS[kind].rx / UNITS;
  const ry = STAMPS[kind].ry / UNITS / aspect;
  return { kind, x: round(clamp(x, rx, 1 - rx), 5), y: round(clamp(y, ry, 1 - ry), 5) };
}
