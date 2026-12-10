/**
 * The brain logo with gears that turn (docs/DESIGN.md → Kids look). Each gear is the same picture clipped to a circle,
 * so it needs no extra file. Decorative: the name is always written next to it.
 */
export const BADGE_SRC = '/logo-480.png';
export const GEARS = ['kid-gear-1', 'kid-gear-2', 'kid-gear-3'];

export function Badge({ className = '', land = false }: { className?: string; land?: boolean }) {
  return (
    <span aria-hidden data-opening-land={land ? '' : undefined} className={`kid-badge ${className}`}>
      {['', ...GEARS].map((g) => (
        // eslint-disable-next-line @next/next/no-img-element
        <img key={g} src={BADGE_SRC} alt="" draggable={false} className={g} />
      ))}
    </span>
  );
}
