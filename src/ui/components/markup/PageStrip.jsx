import { useEffect, useRef } from 'react';
import { ChevronDown, ChevronLeft, ChevronRight, ChevronUp } from 'lucide-react';
import { cn } from '../../lib/cn';
import { PageThumb } from './PageSurface';

/** Every page as a thumbnail, with Previous and Next. `marked(page)`: it has marks, so it gets a dot. */
export function PageStrip({ pages, index, onGo, marked, vertical }) {
  const currentRef = useRef(null);
  useEffect(() => {
    currentRef.current?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }, [index]);

  const step = (label, Icon, to) => (
    <button
      type="button"
      aria-label={label}
      title={label}
      disabled={!pages[to]}
      onClick={() => onGo(to)}
      className="grid size-[44px] shrink-0 place-items-center rounded-md text-foreground hover:bg-muted disabled:pointer-events-none disabled:opacity-35"
    >
      <Icon size={20} strokeWidth={1.75} aria-hidden />
    </button>
  );

  return (
    <nav aria-label="Pages" className={cn('flex shrink-0 items-center gap-1 border-border bg-card', vertical ? 'w-[84px] flex-col border-r py-2' : 'border-t px-2 py-1.5')}>
      {step('Previous page', vertical ? ChevronUp : ChevronLeft, index - 1)}
      <ol className={cn('scrollbar-none flex min-h-0 min-w-0 flex-1 gap-1.5', vertical ? 'w-full flex-col items-center overflow-y-auto py-1' : 'overflow-x-auto px-1')}>
        {pages.map((p, i) => {
          const done = marked(p);
          return (
            <li key={p.key} className="shrink-0 p-[3px]">
              <button
                ref={i === index ? currentRef : null}
                type="button"
                aria-label={`Page ${i + 1}${done ? ', marked' : ''}`}
                aria-current={i === index ? 'page' : undefined}
                onClick={() => onGo(i)}
                className={cn('relative block h-[56px] w-[46px] rounded-sm border-2 bg-muted', i === index ? 'border-primary dark:border-brand' : 'border-border')}
              >
                <PageThumb page={p} className="absolute inset-0 block overflow-hidden rounded-xs" />
                <span aria-hidden className="tabular absolute bottom-0 left-0 rounded-tr-sm bg-card px-1 text-caption text-foreground">{i + 1}</span>
                {done && <span data-marked aria-hidden className="absolute -right-1 -top-1 size-[12px] rounded-full border-2 border-card bg-good" />}
              </button>
            </li>
          );
        })}
      </ol>
      <p className={cn('tabular shrink-0 text-center text-small font-medium text-muted-foreground', !vertical && 'whitespace-nowrap px-1')}>Page {index + 1} of {pages.length}</p>
      {step('Next page', vertical ? ChevronDown : ChevronRight, index + 1)}
    </nav>
  );
}
