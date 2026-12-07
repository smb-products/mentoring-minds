import { NextResponse, type NextRequest } from 'next/server';

/**
 * Pages anyone can open, signed in or not: the privacy page and the Open Graph image.
 * Whole paths only, never a prefix: '/privacyx' and '/privacy/anything' still need a sign-in.
 */
const OPEN_TO_ALL = new Set(['/privacy', '/opengraph-image']);
/** An invite link (2026-12-01): opens for everyone. The page itself decides what each visitor sees. One segment only. */
const JOIN_LINK = /^\/join\/[A-Za-z0-9_-]+$/;

/**
 * Where a page request goes: null lets it through, a path redirects there.
 * Signed out, '/' is the landing page; signed in, it sends you home.
 */
export function redirectFor(pathname: string, user: { role?: string } | null | undefined): string | null {
  if (OPEN_TO_ALL.has(pathname) || JOIN_LINK.test(pathname)) return null;
  const isAuthPage = pathname.startsWith('/sign-in');
  if (!user) return isAuthPage || pathname === '/' ? null : '/sign-in';
  const home = user.role === 'ADMIN' ? '/admin/today' : '/parent/home';
  if (isAuthPage || pathname === '/') return home;
  if (pathname.startsWith('/admin') && user.role !== 'ADMIN') return '/parent/home';
  // Vienne's account is for her pages only (Javaris, 2026-12-06): a parent page sends her to her Today.
  if (user.role === 'ADMIN' && (pathname === '/parent' || pathname.startsWith('/parent/'))) return home;
  return null;
}

/**
 * Next.js 16 proxy (formerly middleware). Signed-out visitors go to /sign-in, except
 * for the landing page at '/' and the pages in OPEN_TO_ALL; parents can't open /admin,
 * Vienne can't open /parent, and each lands on their own home. Every server function still checks permissions itself
 * (lib/guards.ts): this is only routing.
 */
export async function proxy(req: NextRequest) {
  const { auth } = await import('@/lib/auth');
  const session = await auth();
  const to = redirectFor(req.nextUrl.pathname, session?.user);
  return to ? NextResponse.redirect(new URL(to, req.nextUrl)) : NextResponse.next();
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
