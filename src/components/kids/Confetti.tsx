import type { CSSProperties } from 'react';

/** Numbers raining down once, for handed-in work. Decorative; off under reduced motion. */
const GLYPHS = ['+', '3', '★', '7', '×', '½', '9', '÷', '★', '2', '=', '5'];
const COLORS = ['#1f5eff', '#f08c00', '#0a8f4d', '#7a3fe0', '#e0427c', '#ffb800'];

export function Confetti() {
  return (
    <div aria-hidden className="kid-confetti">
      {Array.from({ length: 36 }, (_, i) => (
        <span
          key={i}
          data-n={GLYPHS[i % GLYPHS.length]}
          style={{ left: `${(i * 37) % 100}%`, color: COLORS[i % COLORS.length], fontSize: `${20 + ((i * 13) % 26)}px`, animationDelay: `${((i * 29) % 100) / 80}s`, '--turn': `${(i % 2 ? 1 : -1) * (300 + i * 20)}deg` } as CSSProperties}
        />
      ))}
    </div>
  );
}
