import { forwardRef, useId } from 'react';
import { Check, ChevronDown } from 'lucide-react';
import { cn } from '../../lib/cn';

// Inputs, selects and textareas: 10px corners, text-field (16px on phones, so iOS doesn't zoom on focus).
// R6 (P-ui D1–D4): a lighter placeholder, a 3:1 border at rest, one focus ring (the border plus a soft 3px ring,
// no outline), and a disabled field that looks disabled.
const control =
  'w-full rounded-md border border-input/80 bg-card px-3 text-field text-foreground placeholder:text-placeholder transition-[color,background-color,border-color,box-shadow] hover:border-input focus-visible:border-ring focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/25 disabled:cursor-not-allowed disabled:border-input/40 disabled:bg-muted disabled:text-muted-foreground';

export function Field({ label, hint, error, children, className }) {
  const id = useId();
  return (
    <div className={cn('flex flex-col gap-1.5', className)}>
      {label && (
        <label htmlFor={id} className="text-small font-medium text-foreground">
          {label}
        </label>
      )}
      {typeof children === 'function' ? children(id) : children}
      {error ? <p className="text-small font-medium text-critical">{error}</p> : hint && <p className="text-small text-muted-foreground">{hint}</p>}
    </div>
  );
}

export const Input = forwardRef(function Input({ className, inputMode, ...props }, ref) {
  // iPhones draw date and time boxes wider than their column unless told not to, and Safari centres their value
  // and can draw them shorter than the fields beside them (P-ui T10).
  const dateLike = props.type === 'date' || props.type === 'time' || props.type === 'datetime-local';
  // A number field opens the number keyboard on a tablet or phone (P-ui T4), unless the caller says otherwise.
  const mode = inputMode ?? (props.type === 'number' ? (Number(props.step) < 1 ? 'decimal' : 'numeric') : undefined);
  return (
    <input
      ref={ref}
      inputMode={mode}
      className={cn(control, 'h-10', dateLike && 'min-h-10 min-w-0 appearance-none [&::-webkit-date-and-time-value]:text-left', className)}
      {...props}
    />
  );
});

export const Textarea = forwardRef(function Textarea({ className, rows = 3, ...props }, ref) {
  return <textarea ref={ref} rows={rows} className={cn(control, 'resize-y pointer-coarse:resize-none py-2.5 leading-relaxed [field-sizing:content] min-h-[5.5rem] max-h-[18rem]', className)} {...props} />;
});

export const Select = forwardRef(function Select({ className, children, ...props }, ref) {
  return (
    <div className={cn('relative', className)}>
      <select ref={ref} className={cn(control, 'peer h-10 appearance-none pr-9')} {...props}>
        {children}
      </select>
      <ChevronDown size={16} className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground peer-disabled:opacity-50" aria-hidden />
    </div>
  );
});

/** Single choice from a few options. options: [{ value, label }] */
export function Segmented({ options, value, onChange, label, className, size = 'md' }) {
  return (
    <div role="radiogroup" aria-label={label} className={cn('inline-flex max-w-full overflow-x-auto rounded-md bg-muted p-[3px] [scrollbar-width:none]', className)}>
      {options.map((o) => {
        const selected = o.value === value;
        return (
          <button
            key={String(o.value)}
            type="button"
            role="radio"
            aria-checked={selected}
            onClick={() => onChange(o.value)}
            className={cn(
              'flex shrink-0 flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-sm font-medium transition-colors',
              // 44px by touch (P-ui T3; not h-11, which is 41.25px on the 15px root), today's sizes for a mouse.
              size === 'sm' ? 'h-7 px-2.5 text-small @max-3xl/app:h-10 pointer-coarse:h-[44px]' : 'h-[34px] px-3 text-body @max-3xl/app:h-10 pointer-coarse:h-[44px]',
              selected ? 'bg-card text-foreground ring-1 ring-border' : 'text-muted-foreground hover:text-foreground',
            )}
          >
            {o.icon && <o.icon size={15} strokeWidth={1.75} aria-hidden />}
            {o.label}
          </button>
        );
      })}
    </div>
  );
}

export function Switch({ checked, onChange, label, description }) {
  return (
    <button type="button" role="switch" aria-checked={checked} onClick={() => onChange(!checked)} className="flex w-full items-start justify-between gap-4 text-left">
      <span className="min-w-0">
        <span className="block text-body font-medium text-foreground">{label}</span>
        {description && <span className="mt-0.5 block text-small text-muted-foreground">{description}</span>}
      </span>
      <span className={cn('relative mt-0.5 h-[22px] w-[38px] shrink-0 rounded-md transition-colors', checked ? 'bg-primary' : 'bg-input/60')}>
        <span className={cn('absolute top-[3px] size-4 rounded-sm bg-card transition-[left]', checked ? 'left-[19px]' : 'left-[3px]')} />
      </span>
    </button>
  );
}

/** Multi-select chip (skills, students, subjects). */
export function Chip({ selected, onClick, children }) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      onClick={onClick}
      className={cn(
        'inline-flex h-8 items-center gap-1.5 rounded-md border px-2.5 @max-3xl/app:h-10 @max-3xl/app:px-3 pointer-coarse:h-[44px] text-small font-medium transition-colors',
        selected ? 'border-primary bg-brand-soft text-brand-soft-foreground' : 'border-border bg-card text-muted-foreground hover:text-foreground',
      )}
    >
      {selected && <Check size={14} strokeWidth={2} aria-hidden />}
      {children}
    </button>
  );
}

/**
 * The app's checkbox: an 18px box drawn after a `peer` native checkbox that's hidden (sr-only, or transparent over
 * the box), which takes the clicks, Space and the focus ring (shown on the box). CheckRow uses it, and any lone
 * checkbox (Add session's "Keep it", R6 D7).
 */
export function CheckBox({ checked, className }) {
  return (
    <span
      aria-hidden
      data-checkbox
      className={cn(
        'grid size-[18px] shrink-0 place-items-center rounded-sm border transition-colors peer-focus-visible:outline peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-ring',
        checked ? 'border-primary bg-primary text-primary-foreground' : 'border-input/80 bg-card',
        className,
      )}
    >
      {checked && <Check size={13} strokeWidth={2.5} />}
    </span>
  );
}

/** Checkbox row for lists (question picker, student picker). */
export function CheckRow({ checked, onChange, children, meta }) {
  return (
    <label className="flex cursor-pointer items-start gap-3 px-4 py-2.5 hover:bg-muted/60">
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} className="peer sr-only" />
      <CheckBox checked={checked} className="mt-0.5" />
      <span className="min-w-0 flex-1 text-body text-foreground">{children}</span>
      {meta && <span className="shrink-0 text-small text-muted-foreground">{meta}</span>}
    </label>
  );
}

export const GRADE_OPTIONS = [0, 1, 2, 3, 4, 5, 6, 7].map((g) => ({ value: g, label: g === 0 ? 'K' : String(g) }));
