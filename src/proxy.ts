import { NextResponse, type NextRequest } from 'next/server';
import { ACT_AS } from '@/lib/act-as';

/**
 * Pages anyone can open, signed in or not: the privacy page and the Open Graph image.
 * Whole paths only, never a prefix: '/privacyx' and '/privacy/anything' still need a sign-in.
 */
const OPEN_TO_ALL = new Set(['/privacy', '/opengraph-image']);
/** An invite link (2026-12-01): opens for everyone. The page itself decides what each visitor sees. One segment only. */
const JOIN_LINK = /^\/join\/[A-Za-z0-9_-]+$/;
/**
 * A video call's link from the invite email (2026-12-12): /call/<sessionId>. Signed out, sign-in comes back here
 * (?next=), so one tap in the email ends in the meeting. Only these paths come back: never an address from outside.
 */
export const CALL_LINK = /^\/call\/[A-Za-z0-9_-]+$/;
/** Where sign-in goes after `next`: a call link, or nowhere special. */
export const returnTo = (next: unknown) => (typeof next === 'string' && CALL_LINK.test(next) ? next : null);

/**
 * Where a page request goes: null lets it through, a path redirects there.
 * Signed out, '/' is the landing page; signed in, it sends you home.
 */
export function redirectFor(pathname: string, user: { role?: string } | null | undefined, acting = false): string | null {
  if (OPEN_TO_ALL.has(pathname) || JOIN_LINK.test(pathname)) return null;
  const isAuthPage = pathname.startsWith('/sign-in');
  if (!user) return isAuthPage || pathname === '/' ? null : CALL_LINK.test(pathname) ? `/sign-in?next=${encodeURIComponent(pathname)}` : '/sign-in';
  const home = homeFor(user.role);
  if (isAuthPage || pathname === '/') return home;
  if (pathname.startsWith('/admin') && user.role !== 'ADMIN') return home;
  // Vienne's account is for her pages only (Javaris, 2026-12-06): a parent page sends her to her Today. Unless she has
  // opened a family's account (Javaris, 2026-12-09): then the family pages show it (lib/acting.ts).
  if (isFamilyPage(pathname)) {
    if (user.role === 'ADMIN') return acting ? null : home;
    if (inside(pathname, '/parent') !== (user.role !== 'STUDENT')) return home;
  }
  return null;
}

export const homeFor = (role: string | undefined) => (role === 'ADMIN' ? '/admin/today' : role === 'STUDENT' ? '/student/home' : '/parent/home');

const inside = (pathname: string, base: string) => pathname === base || pathname.startsWith(`${base}/`);
/** A parent's or a child's page, where Vienne sees the account she has opened. */
const isFamilyPage = (pathname: string) => inside(pathname, '/parent') || inside(pathname, '/student');

/**
 * Next.js 16 proxy (formerly middleware). Signed-out visitors go to /sign-in, except
 * for the landing page at '/' and the pages in OPEN_TO_ALL; parents can't open /admin,
 * Vienne can't open /parent, and each lands on their own home. Every server function still checks permissions itself
 * (lib/guards.ts): this is only routing.
 */
export async function proxy(req: NextRequest) {
  const { auth } = await import('@/lib/auth');
  const session = await auth();
  const { pathname } = req.nextUrl;
  // Vienne in a family's account: only on the family pages, so her own pages in another tab stay hers.
  const as = session?.user?.role === 'ADMIN' && isFamilyPage(pathname) ? req.cookies.get(ACT_AS)?.value : undefined;
  const to = redirectFor(pathname, session?.user, !!as);
  if (to) return NextResponse.redirect(new URL(to, req.nextUrl));
  const headers = new Headers(req.headers);
  headers.delete(ACT_AS);
  if (as) headers.set(ACT_AS, as);
  return NextResponse.next({ request: { headers } });
}

/**
 * Pages only. API routes check access themselves, right next to the data: the cron
 * (CRON_SECRET), file downloads (session + permission), Blob upload tokens (session),
 * and Blob's own upload callback (signed). Redirecting them to /sign-in would break
 * the cron (Vercel doesn't follow redirects) and Blob's callback.
 */
export const config = {
  // Must stay a literal: Next.js reads it at build time. tests/proxy.test.ts checks it.
  matcher: ['/((?!api/|_next/static|_next/image|sw.js|offline.html|manifest.webmanifest|icons/|logo-|icon.png|favicon.ico).*)'],
};
