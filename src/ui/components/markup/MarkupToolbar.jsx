import { useEffect, useRef, useState } from 'react';
import { ArrowLeftRight, Check, CircleAlert, Eraser, Highlighter, Pen, Redo2, Stamp, Type, Undo2 } from 'lucide-react';
import { cn } from '../../lib/cn';
import { Button } from '../ui/Button';
import { INK, STAMPS } from './marks';
import { StampShape } from './MarksLayer';

const TOOLS = [
  ['pen', 'Pen', Pen],
  ['highlighter', 'Highlighter', Highlighter],
  ['text', 'Text', Type],
  ['stamp', 'Stamps', Stamp],
  ['eraser', 'Eraser', Eraser],
];
const COLORS = [['red', 'Red'], ['blue', 'Blue'], ['black', 'Black']];

// 44px each (px, not rem: the app's root is 15px), 2px apart.
const CELL = 46;
const EDGE = 12; // the bar's own padding and border
const GAP = 8; // between the bar and the edge of the view
const BUTTONS = TOOLS.length + 2 + COLORS.length + 1;
const STATUS = 2; // the status takes two cells of a horizontal bar, and a row of a vertical one

/**
 * How the bar is laid out in a view this big (CSS px): one column down the side (two when it's short), or rows along
 * the bottom, as many as it needs. `room` is what the canvas keeps clear for it.
 */
export function toolbarLayout({ w, h, vertical, side }) {
  if (vertical) {
    const rows = Math.max(1, Math.floor((h - 2 * GAP - EDGE - 30) / CELL));
    const columns = Math.ceil(BUTTONS / rows);
    return { columns, room: { [side]: columns * CELL + EDGE + 2 * GAP } };
  }
  const columns = Math.max(STATUS, Math.min(BUTTONS + STATUS, Math.floor((w - GAP - EDGE) / CELL)));
  return { columns, room: { bottom: Math.ceil((BUTTONS + STATUS) / columns) * CELL + EDGE + 2 * GAP } };
}

function Tool({ label, pressed, className, children, ...props }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      aria-pressed={pressed}
      className={cn(
        'grid size-[44px] place-items-center rounded-md text-foreground transition-colors hover:bg-muted disabled:pointer-events-none disabled:opacity-35',
        pressed && 'bg-primary text-primary-foreground hover:bg-primary',
        className,
      )}
      {...props}
    >
      {children}
    </button>
  );
}

/** The floating toolbar: tools, undo and redo, three colours, which side it's on, and how saving is going. */
export function MarkupToolbar({ tool, onTool, color, onColor, stamp, onStamp, canUndo, canRedo, onUndo, onRedo, status, error, onRetry, vertical, side, onSide, columns }) {
  const [stamps, setStamps] = useState(false);
  const ref = useRef(null);
  useEffect(() => {
    if (!stamps) return undefined;
    const away = (e) => !ref.current?.contains(e.target) && setStamps(false);
    document.addEventListener('pointerdown', away, true);
    return () => document.removeEventListener('pointerdown', away, true);
  }, [stamps]);

  const right = side === 'right';
  // Beside a vertical bar, above a horizontal one.
  const beside = vertical ? (right ? 'right-full mr-2' : 'left-full ml-2') : cn('bottom-full mb-2', right ? 'right-0' : 'left-0');

  return (
    <div
      ref={ref}
      role="toolbar"
      aria-label="Marking tools"
      aria-orientation={vertical ? 'vertical' : 'horizontal'}
      data-side={side}
      onKeyDown={(e) => {
        if (e.key !== 'Escape' || !stamps) return;
        e.stopPropagation();
        setStamps(false);
      }}
      className={cn('absolute z-10 rounded-lg border border-border bg-popover p-[5px] text-popover-foreground shadow-float', vertical ? 'top-1/2 -translate-y-1/2' : 'bottom-2', right ? 'right-2' : 'left-2')}
    >
      <div className="grid justify-items-center gap-[2px]" style={{ gridTemplateColumns: `repeat(${columns}, 44px)` }}>
        {TOOLS.map(([key, label, Icon]) => (
          <Tool
            key={key}
            label={label}
            pressed={tool === key}
            aria-expanded={key === 'stamp' ? stamps : undefined}
            onClick={() => {
              onTool(key);
              setStamps(key === 'stamp' && !stamps);
            }}
          >
            <Icon size={20} strokeWidth={1.75} aria-hidden />
          </Tool>
        ))}
        <Tool label="Undo" disabled={!canUndo} onClick={onUndo}><Undo2 size={20} strokeWidth={1.75} aria-hidden /></Tool>
        <Tool label="Redo" disabled={!canRedo} onClick={onRedo}><Redo2 size={20} strokeWidth={1.75} aria-hidden /></Tool>
        {COLORS.map(([key, label]) => (
          <button
            key={key}
            type="button"
            aria-label={label}
            title={label}
            aria-pressed={color === key}
            // Keeps the text box she's typing in open: the colour is for that text.
            onPointerDown={(e) => e.preventDefault()}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => onColor(key)}
            className="group grid size-[44px] place-items-center rounded-md hover:bg-muted"
          >
            <span className={cn('grid size-[30px] place-items-center rounded-full border-2', color === key ? 'border-primary dark:border-brand' : 'border-transparent')}>
              <span className="size-[20px] rounded-full ring-1 ring-border dark:ring-input" style={{ background: INK[key] }} />
            </span>
          </button>
        ))}
        <Tool label={right ? 'Move the toolbar to the left' : 'Move the toolbar to the right'} onClick={() => onSide(right ? 'left' : 'right')} className="text-muted-foreground">
          <ArrowLeftRight size={18} strokeWidth={1.75} aria-hidden />
        </Tool>
        <div
          role="status"
          className={cn('flex items-center justify-center gap-1 self-center whitespace-nowrap text-caption text-muted-foreground', vertical ? 'h-[28px]' : 'h-[44px]')}
          style={{ gridColumn: vertical ? '1 / -1' : `span ${STATUS}` }}
        >
          {status === 'saving' && 'Saving…'}
          {status === 'saved' && <><Check size={13} strokeWidth={2.5} className="text-good" aria-hidden />Saved</>}
          {status === 'error' && <CircleAlert size={18} strokeWidth={2} className="text-critical" aria-hidden />}
        </div>
      </div>

      {status === 'error' && !stamps && (
        <div role="alert" className={cn('absolute w-[240px] rounded-lg border border-border bg-popover p-3 shadow-float', vertical && 'bottom-0', beside)}>
          <p className="text-small font-medium">{error}</p>
          <Button size="sm" onClick={onRetry} className="mt-2">Try again</Button>
        </div>
      )}

      {stamps && (
        <div role="group" aria-label="Choose a stamp" className={cn('absolute flex w-max items-center gap-[2px] rounded-lg border border-border bg-popover p-[5px] shadow-float', vertical && 'top-0', beside)}>
          {Object.entries(STAMPS).map(([kind, { label, rx, ry }]) => (
            <button
              key={kind}
              type="button"
              aria-label={label}
              title={label}
              aria-pressed={stamp === kind}
              onClick={() => {
                onStamp(kind);
                setStamps(false);
              }}
              className={cn('grid h-[44px] min-w-[44px] place-items-center rounded-md px-1.5 hover:bg-muted', stamp === kind && 'bg-brand-soft')}
            >
              <svg aria-hidden viewBox={`${-rx - 4} ${-ry - 4} ${2 * rx + 8} ${2 * ry + 8}`} className="shrink-0" style={kind === 'great' ? { width: 93, height: 30 } : { width: 26, height: 26 }}><StampShape kind={kind} /></svg>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
