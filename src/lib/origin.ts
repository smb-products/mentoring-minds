import 'server-only';
import { headers } from 'next/headers';
import { SITE_URL } from '@/components/landing/site';

/**
 * The address links in messages start with (invite links). Production always uses the public site, so a link
 * never points at a *.vercel.app address. Elsewhere (a preview, a local build, CI) it's the address the request
 * came in on, so the link opens on the same deployment; outside a request, the public site.
 */
export async function siteOrigin(): Promise<string> {
  if (process.env.VERCEL_ENV === 'production') return SITE_URL;
  try {
    const h = await headers();
    const host = h.get('x-forwarded-host')?.split(',')[0]?.trim() || h.get('host')?.trim();
    if (!host || !/^[A-Za-z0-9.-]+(:\d+)?$/.test(host)) return SITE_URL;
    const proto = h.get('x-forwarded-proto')?.split(',')[0]?.trim() || (/^(localhost|127\.0\.0\.1)(:\d+)?$/.test(host) ? 'http' : 'https');
    return `${proto === 'http' ? 'http' : 'https'}://${host}`;
  } catch {
    return SITE_URL;
  }
}
