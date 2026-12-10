import { useId } from 'react';

/** Brainy, the mascot drawn from the brain logo: waves, blinks and bobs. Decorative. */
const BUMPS: [number, number, number][] = [[78, 72, 30], [50, 100, 29], [46, 138, 29], [72, 166, 28], [98, 94, 36], [92, 144, 44]];
const bumps = (flip: boolean) => BUMPS.map(([x, y, r]) => <circle key={`${flip}${x}${y}`} cx={flip ? 220 - x : x} cy={y} r={r} />);

export function Brainy({ className = '' }: { className?: string }) {
  const id = useId();
  const brain = [...bumps(false), ...bumps(true)];
  return (
    <svg aria-hidden viewBox="-8 0 248 220" className={`kid-brainy ${className}`}>
      <defs>
        <clipPath id={`${id}l`}><rect width="110" height="220" /></clipPath>
        <clipPath id={`${id}r`}><rect x="110" width="110" height="220" /></clipPath>
      </defs>
      <g stroke="#0b1f5c" strokeWidth="10" strokeLinecap="round"><path d="M90 186v18M130 186v18" /></g>
      <g fill="#0b1f5c"><ellipse cx="84" cy="208" rx="16" ry="9" /><ellipse cx="136" cy="208" rx="16" ry="9" /></g>
      <g className="kid-brainy-all">
        <path d="M30 148Q8 152 12 176" stroke="#0b1f5c" strokeWidth="10" fill="none" strokeLinecap="round" />
        <circle cx="12" cy="180" r="11" fill="#4a84ff" stroke="#0b1f5c" strokeWidth="5" />
        <g className="kid-brainy-arm">
          <path d="M194 148Q222 140 222 112" stroke="#0b1f5c" strokeWidth="10" fill="none" strokeLinecap="round" />
          <circle cx="222" cy="102" r="14" fill="#ffcf3f" stroke="#0b1f5c" strokeWidth="5" />
        </g>
        <g fill="#0b1f5c" stroke="#0b1f5c" strokeWidth="12">{brain}</g>
        <g fill="#4a84ff" clipPath={`url(#${id}l)`}>{brain}</g>
        <g fill="#ffcf3f" clipPath={`url(#${id}r)`}>{brain}</g>
        <g fill="none" strokeWidth="6" strokeLinecap="round">
          <g stroke="#1f55d8"><path d="M46 92q14-10 26 2" /><path d="M34 138q8-14 22-8" /><path d="M58 172q14 4 20-10" /></g>
          <g stroke="#d99a00"><path d="M148 94q12-12 26-2" /><path d="M164 130q14-6 22 8" /><path d="M142 162q6 14 20 10" /></g>
          <path d="M110 60v34" stroke="#0b1f5c" />
        </g>
        <g className="kid-brainy-lid">
          <g fill="#fff" stroke="#0b1f5c" strokeWidth="4"><circle cx="87" cy="122" r="18" /><circle cx="133" cy="122" r="18" /></g>
          <circle cx="89" cy="123" r="9.5" fill="#0b1f5c" /><circle cx="131" cy="123" r="9.5" fill="#0b1f5c" />
          <circle cx="92" cy="119" r="3.5" fill="#fff" /><circle cx="134" cy="119" r="3.5" fill="#fff" />
        </g>
        <circle cx="62" cy="146" r="9" fill="#ff8fa8" opacity=".85" /><circle cx="158" cy="146" r="9" fill="#ff9d7a" opacity=".85" />
        <path d="M92 148Q110 152 128 148Q124 172 110 172T92 148z" fill="#0b1f5c" /><path d="M100 164q10-7 20 0q-4 7-10 7t-10-7z" fill="#ff6f80" />
        <path d="M78 42v20q32 16 64 0V42" fill="#0b1f5c" />
        <path d="M110 10 178 36 110 62 42 36z" fill="#1c3f9e" stroke="#0b1f5c" strokeWidth="6" strokeLinejoin="round" />
        <path d="M110 36 166 42v26" fill="none" stroke="#ffcf3f" strokeWidth="5" strokeLinecap="round" />
        <circle cx="166" cy="72" r="7" fill="#f2545b" stroke="#0b1f5c" strokeWidth="3" />
      </g>
    </svg>
  );
}
