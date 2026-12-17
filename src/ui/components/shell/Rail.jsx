import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Bell, X } from 'lucide-react';
import { Badge } from '../../../components/kids/Badge';
import { Brainy } from '../../../components/kids/Brainy';
import { NAV, isActive } from '../../config/nav';
import { cn } from '../../lib/cn';
import { Link, usePathname } from '../../lib/router';
import { Avatar } from '../ui/Display';
import { Drawer, Popover } from '../ui/Overlay';
import { AccountPanel } from './AccountMenu';
import { NotificationsPanel, useUnreadNotifications } from './NotificationsPanel';
import { useNavBadges, useShell } from './ShellContext';

const ROW = 'kid-link flex w-full shrink-0 items-center gap-2.5 px-2 text-left text-body';
/** Tablet (768–1023px): the tile centred, the label under it (docs/DESIGN.md → Kids look → Compact rail). */
const COMPACT_ROW = 'kid-link flex w-full shrink-0 flex-col items-center justify-center gap-1 px-0.5 py-1.5 text-center text-caption';

function Count({ n }) {
  if (!n) return null;
  return (
    <span className="kid-count tabular ml-auto grid h-[18px] min-w-[18px] shrink-0 place-items-center rounded-full px-1.5 text-caption font-semibold leading-none">
      {n > 9 ? '9+' : n}
    </span>
  );
}

function RailLink({ item, active, count, compact }) {
  const Icon = item.icon;
  return (
    <Link
      href={item.href}
      aria-current={active ? 'page' : undefined}
      title={item.title}
      className={cn(compact ? COMPACT_ROW : ROW, active ? 'font-semibold' : 'font-medium')}
    >
      <span className="kid-tile" style={{ '--tile': item.color }}><Icon size={18} strokeWidth={1.75} aria-hidden /></span>
      <span className={compact ? 'max-w-full truncate leading-tight' : 'min-w-0 flex-1 truncate'}>{item.label}</span>
      <Count n={count} />
    </Link>
  );
}

function RailButton({ icon: Icon, label, count, onClick, expanded, buttonRef, compact }) {
  return (
    <button
      ref={buttonRef}
      type="button"
      onClick={onClick}
      aria-expanded={expanded}
      aria-haspopup="dialog"
      className={cn(compact ? COMPACT_ROW : ROW, expanded ? 'font-semibold' : 'font-medium')}
    >
      <span className="kid-tile" style={{ '--tile': '#c2410c' }}><Icon size={18} strokeWidth={1.75} aria-hidden /></span>
      <span className={compact ? 'sr-only' : 'min-w-0 flex-1 truncate'}>{label}</span>
      <Count n={count} />
    </button>
  );
}

/**
 * The white pill travelling from the old link to the new one. It only passes behind: the selected link's own background
 * is the pill once it lands, so it can never be wider than the link.
 */
function usePill(pathname) {
  const navRef = useRef(null);
  const pillRef = useRef(null);
  const from = useRef(null);
  useLayoutEffect(() => {
    const link = navRef.current?.querySelector('[aria-current="page"]');
    const pill = pillRef.current;
    const to = link && { top: link.offsetTop, left: link.offsetLeft, width: link.offsetWidth, height: link.offsetHeight };
    const was = from.current;
    from.current = to;
    if (!pill?.animate || !to || !was || (was.top === to.top && was.left === to.left) || matchMedia('(prefers-reduced-motion: reduce)').matches) return undefined;
    Object.assign(pill.style, { top: '0', left: '0', width: `${to.width}px`, height: `${to.height}px` });
    const slide = pill.animate(
      [{ transform: `translate(${was.left}px, ${was.top}px)`, opacity: 1 }, { transform: `translate(${to.left}px, ${to.top}px)`, opacity: 1 }],
      { duration: 320, easing: 'cubic-bezier(.3,1.3,.5,1)' },
    );
    const land = link.animate([{ backgroundColor: 'transparent', boxShadow: 'none' }, { backgroundColor: 'transparent', boxShadow: 'none' }], { duration: 250 });
    return () => {
      slide.cancel();
      land.cancel();
    };
  }, [pathname]);
  return { navRef, pillRef };
}

/** Says which edges of the scrolling links have more past them (data-more="up down"), so kids.css can fade those. */
function useMore() {
  const ref = useRef(null);
  useEffect(() => {
    const el = ref.current;
    const update = () => {
      const more = [el.scrollTop > 1 && 'up', el.scrollHeight - el.clientHeight - el.scrollTop > 1 && 'down'].filter(Boolean);
      if (more.length) el.dataset.more = more.join(' ');
      else delete el.dataset.more;
    };
    const observer = new ResizeObserver(update);
    observer.observe(el);
    el.addEventListener('scroll', update, { passive: true });
    return () => {
      observer.disconnect();
      el.removeEventListener('scroll', update);
    };
  }, []);
  return ref;
}

/**
 * The blue sidebar for tablet and desktop: the logo, the nav, then Settings, Alerts and the Account control.
 * On a tablet it is the compact rail (about 88px): each tile with its label under it, and the names of Alerts and
 * Account kept for screen readers (kids.css, .kid-rail[data-compact]). A phone in landscape gets it too: there the
 * links are two across without their labels, so they all fit. If they can't, they scroll, and the edge with more fades.
 * On a phone it's the full one, inside the slide-in menu (PhoneNav.jsx), which passes `onClose`: it gets a Close menu
 * button, and Alerts and Account open as sheets, since there's no room beside it.
 */
export function Rail({ onClose }) {
  const { role, user, mode } = useShell();
  const compact = mode === 'tablet';
  const pathname = usePathname();
  const badges = useNavBadges();
  const unreadAlerts = useUnreadNotifications();
  const [panel, setPanel] = useState(null);
  const alertsRef = useRef(null);
  const accountRef = useRef(null);
  const close = useCallback(() => setPanel(null), []);
  const nav = NAV[role];
  const { navRef, pillRef } = usePill(pathname);
  const linksRef = useMore();

  return (
    <aside aria-label="Main navigation" className="kid-rail relative z-20 flex w-[232px] shrink-0 flex-col px-3 pb-3 pt-3" data-compact={compact ? '' : undefined}>
      {onClose && (
        <button type="button" onClick={onClose} aria-label="Close menu" className="absolute right-1.5 top-1.5 z-10 grid size-[44px] place-items-center rounded-md hover:bg-white/15">
          <X size={22} strokeWidth={1.75} aria-hidden />
        </button>
      )}
      {/* The compact rail scrolls all of this on a short screen; Alerts and Account stay put below it (kids.css). */}
      <div ref={linksRef} className="kid-rail-links flex min-h-0 flex-1 flex-col">
        <Link href={nav.home} aria-label="Mentoring Minds home" className="kid-home mb-3 shrink-0 self-center rounded-md px-2 text-center">
          <Badge land className="kid-disc" />
          <span className="block font-serif text-heading">
            Mentoring Minds
          </span>
        </Link>

        <nav ref={navRef} className="scrollbar-none relative flex min-h-0 flex-1 flex-col gap-1 overflow-y-auto overflow-x-hidden pb-1">
          <span ref={pillRef} aria-hidden className="kid-pill" />
          {nav.items.map((item) => (
            <RailLink key={item.key} item={item} active={isActive(pathname, item.href)} count={item.badge ? badges[item.badge] : 0} compact={compact} />
          ))}
        </nav>

        {nav.footer.map((item) => (
          <div key={item.key} className="shrink-0 pb-1">
            <RailLink item={item} active={isActive(pathname, item.href)} compact={compact} />
          </div>
        ))}
      </div>

      <div className="kid-rail-foot flex shrink-0 flex-col gap-1">
        {(
          <div className="relative">
            <RailButton icon={Bell} label="Alerts" count={unreadAlerts} expanded={panel === 'alerts'} buttonRef={alertsRef} compact={compact} onClick={() => setPanel((p) => (p === 'alerts' ? null : 'alerts'))} />
            {onClose ? (
              <Drawer open={panel === 'alerts'} onClose={close} title="Notifications">
                <div className="-mx-5 -my-5">
                  <NotificationsPanel onDone={onClose} />
                </div>
              </Drawer>
            ) : (
              <Popover open={panel === 'alerts'} onClose={close} ignoreRef={alertsRef} className="bottom-0 left-full ml-3 w-[23rem]" label="Notifications">
                <NotificationsPanel onDone={close} />
              </Popover>
            )}
          </div>
        )}
        <div className="relative mt-2.5">
          <span className="kid-account-peek"><Brainy /></span>
          <button
            ref={accountRef}
            type="button"
            onClick={() => setPanel((p) => (p === 'account' ? null : 'account'))}
            aria-expanded={panel === 'account'}
            aria-haspopup="dialog"
            className={cn('kid-account text-left text-body', compact ? 'mx-auto grid place-items-center p-1' : 'flex w-full items-center gap-2.5 px-2.5 py-2')}
          >
            <span className="sr-only">Account: </span>
            <Avatar name={user.name} tone="brand" size={compact ? 'md' : 'sm'} />
            <span className={cn('flex min-w-0 flex-col leading-tight', compact && 'sr-only')}>
              <span className="truncate font-semibold text-foreground">{user.name}</span>
              <span className="text-caption text-subtle-foreground">{{ admin: 'Admin', student: 'Student' }[role] ?? 'Parent'}</span>
            </span>
          </button>
          {onClose ? (
            <Drawer open={panel === 'account'} onClose={close} title="Account">
              <div className="-mx-5 -my-5">
                <AccountPanel onDone={close} />
              </div>
            </Drawer>
          ) : (
            <Popover open={panel === 'account'} onClose={close} ignoreRef={accountRef} className="bottom-0 left-full ml-3 w-[19rem]" label="Account">
              <AccountPanel onDone={close} />
            </Popover>
          )}
        </div>
      </div>
    </aside>
  );
}
