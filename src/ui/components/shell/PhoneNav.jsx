import { useEffect, useRef, useState } from 'react';
import { Bell, Menu } from 'lucide-react';
import { Badge } from '../../../components/kids/Badge';
import { Avatar } from '../ui/Display';
import { Drawer } from '../ui/Overlay';
import { AccountPanel } from './AccountMenu';
import { NotificationsPanel, useUnreadNotifications } from './NotificationsPanel';
import { Rail } from './Rail';
import { useShell } from './ShellContext';

/** Phone: top row on the light page (scrolls with it, not a fixed bar). The menu button, the logo and the name, then alerts and the account. */
export function PhoneTop({ menuRef, menuOpen, onMenu, onFocus, onBlur }) {
  const { user } = useShell();
  const unread = useUnreadNotifications();
  const [panel, setPanel] = useState(null);
  return (
    <>
      <div className="relative flex items-center gap-2 px-4 pt-3">
        <button
          ref={menuRef}
          type="button"
          onClick={onMenu}
          onFocus={onFocus}
          onBlur={onBlur}
          aria-label="Open menu"
          aria-haspopup="dialog"
          aria-expanded={menuOpen}
          className="-ml-2.5 -mr-1 grid size-[44px] shrink-0 place-items-center rounded-md text-foreground hover:bg-accent"
        >
          <Menu size={24} strokeWidth={1.75} aria-hidden />
        </button>
        <Badge land className="kid-spin [--w:56px]" />
        {/* A 320px phone at Large or Larger text has no room for the name: it's in the logo, and stays for screen readers. */}
        <span className="min-w-0 @max-[290px]/app:sr-only font-serif text-heading text-foreground">Mentoring Minds</span>
        <div className="-mr-1.5 ml-auto flex shrink-0 items-center">
          <button type="button" onClick={() => setPanel('alerts')} aria-label={`Notifications${unread ? `, ${unread} unread` : ''}`} className="relative grid size-10 place-items-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground">
            <Bell size={18} strokeWidth={1.75} aria-hidden />
            {unread > 0 && <span className="absolute right-2 top-2 size-2 rounded-full bg-primary ring-2 ring-background" />}
          </button>
          <button type="button" onClick={() => setPanel('account')} className="grid size-10 place-items-center rounded-md">
            <span aria-hidden><Avatar name={user.name} tone="brand" size="sm" /></span>
            <span className="sr-only">Account</span>
          </button>
        </div>
      </div>
      <Drawer open={panel === 'alerts'} onClose={() => setPanel(null)} title="Notifications">
        <div className="-mx-5 -my-5">
          <NotificationsPanel onDone={() => setPanel(null)} />
        </div>
      </Drawer>
      <Drawer open={panel === 'account'} onClose={() => setPanel(null)} title="Account">
        <div className="-mx-5 -my-5">
          <AccountPanel onDone={() => setPanel(null)} />
        </div>
      </Drawer>
    </>
  );
}

/**
 * Phone: the desktop sidebar, slid in from the left over a scrim (docs/DESIGN.md → Kids look → Phone). A dialog: it
 * keeps Tab inside, and a link, the scrim, Escape or its own button closes it. Focus goes back to `menuRef`.
 * Alerts and Account open as sheets over it. They're portaled out of the panel but their React events still bubble
 * here, so both handlers skip what didn't happen inside the panel (Escape in a sheet closes only the sheet).
 */
export function PhoneMenu({ onClose, menuRef }) {
  const panelRef = useRef(null);
  useEffect(() => {
    panelRef.current?.focus({ preventScroll: true });
    return () => menuRef.current?.focus({ preventScroll: true });
  }, [menuRef]);

  const onKeyDown = (e) => {
    const panel = panelRef.current;
    if (!panel.contains(e.target)) return;
    if (e.key === 'Escape') onClose();
    if (e.key !== 'Tab') return;
    const items = panel.querySelectorAll('button:not([disabled]), a[href]');
    const first = items[0];
    const last = items[items.length - 1];
    const at = document.activeElement;
    if (e.shiftKey ? at === first || at === panel : at === last) {
      e.preventDefault();
      (e.shiftKey ? last : first).focus();
    }
  };

  return (
    <div className="fixed inset-0 z-50">
      <div aria-hidden onClick={onClose} className="kid-scrim absolute inset-0 bg-ink/35" />
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-label="Menu"
        tabIndex={-1}
        onKeyDown={onKeyDown}
        onClick={(e) => panelRef.current.contains(e.target) && e.target.closest('a[href]') && onClose()}
        className="kid-menu absolute inset-y-0 left-0 flex max-w-[85%] outline-none"
      >
        <Rail onClose={onClose} />
      </div>
    </div>
  );
}
