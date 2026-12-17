import { useEffect, useMemo, useRef, useState } from 'react';
import { FloatingNumbers } from '../../../components/kids/FloatingNumbers';
import { cn } from '../../lib/cn';
import { usePathname } from '../../lib/router';
import { useLayoutMode } from '../../lib/useLayoutMode';
import { ToastProvider } from '../ui/Toast';
import { ErrorBoundary } from '../ui/ErrorBoundary';
import { ActingBar } from './ActingBar';
import { PausedNotice, StudentPaused, useLocked } from './Locked';
import { MastheadContext, OverlayContext } from './Masthead';
import { PhoneMenu, PhoneTop } from './PhoneNav';
import { Rail } from './Rail';
import { LayoutProvider, useShell } from './ShellContext';

/**
 * On a phone, a page that is one `data-to-edge` box (an open thread) has only the home bar's room under it (R19).
 * The text size zooms env() too, but the home bar doesn't grow with the text, so the zoom is divided back out.
 * Whole pixels above and below, as fillPage measures in them: a fraction would leave a gap under the composer.
 */
const TO_THE_EDGE =
  '[--text-zoom:1] in-data-[text=LARGE]:[--text-zoom:1.125] in-data-[text=XLARGE]:[--text-zoom:1.25] has-[>[data-to-edge]]:pt-[19px] has-[>[data-to-edge]]:pb-[round(env(safe-area-inset-bottom,0px)/var(--text-zoom),1px)]';

/**
 * App shell (docs/DESIGN.md → App polish, Kids look), all on the light page with numbers drifting behind it:
 *  tablet + desktop: the blue sidebar, then the page: its header (back, title, subtitle, actions, tabs), then the body.
 *  phone: the top row with the menu button, the page header and the page body. The menu button slides the sidebar in.
 * The page is the same <main> in the same place in the tree at every width. Turning a phone crosses 768px, and a page
 * that moved in the tree would remount and lose what's typed or chosen on it (R16). Only what's around it changes.
 * PORTING: app/(admin)/layout.jsx and app/(parent)/layout.jsx ('use client').
 */
export function AppShell({ children }) {
  const pathname = usePathname();
  const [ref, mode] = useLayoutMode();
  const phone = mode === 'phone';
  const locked = useLocked();
  const { role } = useShell();
  const [target, setTarget] = useState(null);
  const [overlayHost, setOverlayHost] = useState(null);
  // Phones: pin overlays to the visible screen, not to a scrolling ancestor.
  const host = <div ref={setOverlayHost} className={cn('pointer-events-none inset-0 z-50 *:pointer-events-auto', phone ? 'fixed' : 'absolute')} />;
  // The phone's menu. The page is keyed by its path, so its menu button is a new one after each navigation: if the old
  // one had focus (a link picked in the menu), the new one takes it.
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef(null);
  const menuFocused = useRef(false);
  const openMenu = phone && menuOpen;
  useEffect(() => {
    setMenuOpen(false);
    // Turned sideways, the button goes without a blur: turning back mustn't take the focus from a field.
    if (!phone) menuFocused.current = false;
    if (menuFocused.current) menuRef.current?.focus({ preventScroll: true });
  }, [pathname, phone]);
  const masthead = useMemo(() => ({ target }), [target]);

  const body = (
    <main key={pathname} inert={openMenu} className="relative z-[1] min-h-0 flex-1 overflow-y-auto overflow-x-hidden">
      <ActingBar />
      {phone && (
        <PhoneTop
          menuRef={menuRef}
          menuOpen={openMenu}
          onMenu={() => setMenuOpen(true)}
          onFocus={() => (menuFocused.current = true)}
          onBlur={() => (menuFocused.current = false)}
        />
      )}
      {/* PageHeader portals into this header; it hides itself on a page without one. */}
      <header ref={setTarget} className="@container/page relative mx-auto w-full max-w-[1240px] px-4 pt-4 empty:hidden @3xl/app:px-8 @3xl/app:pt-6" />
      {/* No transition, at any width: with reduced motion every element has a 1ms one, and when the padding changes
          (a thread opens, a phone turns) fillPage would measure the old one. */}
      <div className={cn('kid-page transition-none @container/page relative mx-auto w-full max-w-[1240px] px-4 pb-10 pt-5 @3xl/app:px-8 @3xl/app:pt-6', phone && TO_THE_EDGE)}>
        <ErrorBoundary>
          {role === 'student' && locked ? (
            <StudentPaused />
          ) : (
            <>
              {locked === 'PAUSED' && <PausedNotice className="mb-5" />}
              {children}
            </>
          )}
        </ErrorBoundary>
      </div>
    </main>
  );

  return (
    <LayoutProvider value={mode}>
      <MastheadContext.Provider value={masthead}>
      <OverlayContext.Provider value={overlayHost}>
        <div ref={ref} className="@container/app relative flex h-full w-full overflow-hidden bg-background kid-world text-foreground">
          <FloatingNumbers />
          <ToastProvider offsetClass={phone ? 'bottom-[max(env(safe-area-inset-bottom),1.25rem)]' : 'bottom-5'}>
            {/* Before the page: a sheet opened from the menu renders in `host`, and has to cover the menu. */}
            {phone ? openMenu && <PhoneMenu onClose={() => setMenuOpen(false)} menuRef={menuRef} /> : <Rail />}
            <div className="relative flex min-w-0 flex-1 flex-col overflow-hidden">
              {body}
              {host}
            </div>
          </ToastProvider>
        </div>
      </OverlayContext.Provider>
      </MastheadContext.Provider>
    </LayoutProvider>
  );
}
