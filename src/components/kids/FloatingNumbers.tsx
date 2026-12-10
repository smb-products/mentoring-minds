import type { CSSProperties } from 'react';

/**
 * Numbers and signs drifting behind a page (docs/DESIGN.md → Kids look). Decorative and never in the way: no pointer
 * events, hidden from screen readers, and the glyph comes from CSS (attr()), so it is never part of the page's text.
 * `edges` keeps them to the two sides, for pages with text in the middle.
 */
const GLYPHS = ['+', '3', '×', '7', '÷', '½', '=', '9', '−', '2', '5', '★', '8', '4'];
const COLORS = ['#1f5eff', '#f08c00', '#0a8f4d', '#7a3fe0', '#e0427c'];

// The same spots on the server and in the browser: a fixed little random series.
function spots(n: number, edges: boolean) {
  let seed = 11;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  return Array.from({ length: n }, (_, i) => {
    const left = edges ? (i % 2 ? 86 + rnd() * 10 : 1 + rnd() * 9) : (i % 5) * 20 + 2 + rnd() * 13;
    const top = edges ? (Math.floor(i / 2) / Math.ceil(n / 2)) * 92 + 3 + rnd() * 4 : (Math.floor(i / 5) / Math.ceil(n / 5)) * 92 + 4 + rnd() * 10;
    return {
      glyph: GLYPHS[(i * 5 + 3) % GLYPHS.length],
      style: {
        left: `${left.toFixed(2)}%`,
        top: `${top.toFixed(2)}%`,
        color: COLORS[i % COLORS.length],
        fontSize: `${Math.round(26 + rnd() * 40)}px`,
        animationDuration: `${(5 + rnd() * 5).toFixed(2)}s`,
        animationDelay: `-${(rnd() * 8).toFixed(2)}s`,
      } satisfies CSSProperties,
    };
  });
}

export function FloatingNumbers({ count = 15, edges = false, className = '' }: { count?: number; edges?: boolean; className?: string }) {
  return (
    <div aria-hidden className={`kid-sky ${className}`}>
      {spots(count, edges).map(({ glyph, style }, i) => (
        <span key={i} data-n={glyph} className="kid-num" style={style} />
      ))}
    </div>
  );
}
