import { forwardRef } from 'react';
import { cn } from '../../lib/cn';

/**
 * primary     – the one forward action on a screen: solid blue
 * secondary   – white with a border, for everything else that matters
 * glass       – the page header's secondary; looks like secondary since the header moved onto the light page (P1)
 * ghost       – text only, toolbars and inline actions
 * ink         – navy, for confirming inside drawers on dark-ish contexts
 * destructive – irreversible: solid red
 * reward      – the quiz finish; looks like primary (gold is only for stars)
 * Every button but ghost has a chunky bottom edge: up on hover, down on press (kid-btn in src/app/kids.css).
 */
const VARIANTS = {
  primary: 'bg-primary text-primary-foreground hover:bg-primary-hover',
  secondary: 'border border-border bg-card text-foreground hover:bg-accent',
  glass: 'border border-border bg-card text-foreground hover:bg-accent',
  ghost: 'text-muted-foreground hover:bg-muted hover:text-foreground',
  ink: 'bg-ink text-ink-foreground hover:bg-ink/90',
  destructive: 'bg-destructive text-destructive-foreground hover:bg-destructive-hover',
  reward: 'bg-primary text-primary-foreground hover:bg-primary-hover',
};

// Phones (@max-3xl/app) get taller hit areas: 36–40px minimum. Any touch screen, at any width, gets 44px
// (pointer-coarse; 44px, not h-11, which is 41.25px on the 15px root); a mouse keeps the compact sizes (R7, P-ui T3; md since R12).
const SIZES = {
  xs: 'h-7 gap-1 rounded-md px-2 text-small @max-3xl/app:h-10 @max-3xl/app:px-3 pointer-coarse:h-[44px]',
  sm: 'h-8 gap-1.5 rounded-md px-3 text-small @max-3xl/app:h-10 @max-3xl/app:px-3.5 pointer-coarse:h-[44px]',
  md: 'h-10 gap-2 rounded-md px-4 text-body pointer-coarse:h-[44px]',
  lg: 'h-12 gap-2 rounded-md px-5 text-body',
};

export const Button = forwardRef(function Button(
  { variant = 'secondary', size = 'md', icon: Icon, iconRight: IconRight, className, children, type = 'button', as, ...props },
  ref,
) {
  const iconSize = size === 'lg' ? 18 : size === 'md' ? 17 : 15;
  // as="span": looks like a button inside a row that is itself the click target (no nested buttons).
  // as="a": a link that looks like a button (an href to a page that isn't in the app, like /call/<id>).
  const Comp = as ?? 'button';
  return (
    <Comp
      ref={ref}
      data-variant={variant}
      {...(Comp === 'button' ? { type } : Comp === 'span' ? { 'aria-hidden': true } : {})}
      className={cn(
        'kid-btn inline-flex shrink-0 select-none items-center justify-center whitespace-nowrap font-medium',
        'disabled:pointer-events-none disabled:opacity-45',
        VARIANTS[variant],
        SIZES[size],
        className,
      )}
      {...props}
    >
      {Icon && <Icon size={iconSize} strokeWidth={1.75} aria-hidden />}
      {children}
      {IconRight && <IconRight size={iconSize} strokeWidth={1.75} aria-hidden />}
    </Comp>
  );
});

export const IconButton = forwardRef(function IconButton({ icon: Icon, label, size = 'md', className, children, ...props }, ref) {
  return (
    <button
      ref={ref}
      type="button"
      aria-label={label}
      title={label}
      className={cn(
        'kid-iconbtn relative grid shrink-0 place-items-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground',
        size === 'sm' ? 'size-8 @max-3xl/app:size-10 pointer-coarse:size-[44px]' : 'size-9 @max-3xl/app:size-10 pointer-coarse:size-[44px]',
        className,
      )}
      {...props}
    >
      <Icon size={size === 'sm' ? 16 : 18} strokeWidth={1.75} aria-hidden />
      {children}
    </button>
  );
});
