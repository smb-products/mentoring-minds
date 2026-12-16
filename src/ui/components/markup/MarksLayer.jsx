import { memo } from 'react';
import { INK, STAMPS, strokePath, TEXT_SIZE, UNITS } from './marks';

/** The highlighter lets the page show through. */
const THROUGH = 0.45;

export const strokeLook = (stroke) => ({ fill: INK[stroke.color], opacity: stroke.tool === 'highlighter' ? THROUGH : 1 });

const Stroke = memo(function Stroke({ stroke, aspect }) {
  return <path data-mark={stroke.tool} d={strokePath(stroke, aspect)} style={strokeLook(stroke)} />;
});

/** The drawing inside a stamp, around its middle (page units). Also the toolbar's picture of it. */
export function StampShape({ kind }) {
  if (kind === 'check') return <path d="M-30 2 L-9 24 L30 -24" fill="none" stroke="var(--mm-good-600)" strokeWidth={13} strokeLinecap="round" strokeLinejoin="round" />;
  if (kind === 'x') return <path d="M-25 -25 L25 25 M25 -25 L-25 25" fill="none" stroke="var(--mm-critical-600)" strokeWidth={13} strokeLinecap="round" />;
  if (kind === 'star') return <path d="M0 -34 L10 -11.5 L34 -10 L15.5 6 L21.5 30 L0 17 L-21.5 30 L-15.5 6 L-34 -10 L-10 -11.5 Z" fill="var(--mm-gold-400)" stroke="var(--mm-gold-600)" strokeWidth={3} strokeLinejoin="round" />;
  return (
    <>
      <rect x={-106} y={-30} width={212} height={60} rx={16} fill="var(--mm-good-50)" stroke="var(--mm-good-600)" strokeWidth={4} />
      <text textAnchor="middle" y={12} fontSize={35} fontWeight={600} fill="var(--mm-good-800)">{STAMPS.great.label}</text>
    </>
  );
}

/**
 * The marks over a page, as vectors: sharp at any size. Text boxes are HTML, so long ones wrap at the page's edge.
 * `unit` is one page unit in px; `textRef(mark)` gets each text box's element; `liveRef` is the line being drawn.
 */
export function MarksLayer({ marks, aspect, unit, textRef, liveRef, hideText }) {
  return (
    <>
      <svg aria-hidden viewBox={`0 0 ${UNITS} ${UNITS * aspect}`} className="pointer-events-none absolute inset-0 size-full overflow-hidden">
        {marks.strokes.map((s, i) => <Stroke key={i} stroke={s} aspect={aspect} />)}
        {marks.stamps.map((s, i) => (
          <g key={i} data-mark={`stamp-${s.kind}`} transform={`translate(${s.x * UNITS} ${s.y * UNITS * aspect})`}><StampShape kind={s.kind} /></g>
        ))}
        {liveRef && <path ref={liveRef} />}
      </svg>
      {marks.texts.map((t, i) => (
        <p
          key={i}
          ref={textRef && ((el) => textRef(t, el))}
          data-mark="text"
          className="pointer-events-none absolute whitespace-pre-wrap break-words font-medium"
          style={{ ...textBox(t, unit), color: INK[t.color], visibility: t === hideText ? 'hidden' : undefined }}
        >
          {t.text}
        </p>
      ))}
    </>
  );
}

/** Where a text box goes and how big its letters are. The box she types in uses it too. */
export const textBox = (t, unit) => ({ left: `${t.x * 100}%`, top: `${t.y * 100}%`, maxWidth: `${(1 - t.x) * 100}%`, fontSize: TEXT_SIZE * unit, lineHeight: 1.25 });
