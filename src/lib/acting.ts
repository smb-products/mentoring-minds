import 'server-only';
import { cookies, headers } from 'next/headers';
import { ACT_AS } from './act-as';
import { db } from './db';

/**
 * Vienne in a family's account (Javaris, 2026-12-09: anything a parent or a child can do, she can do for them).
 * She stays signed in as herself. A cookie names the account she opened, src/proxy.ts passes it on as a header for
 * the family pages only, and the guards then treat the request as that account's. Only an ADMIN session gets here
 * (lib/guards.ts), so the cookie or the header means nothing from anyone else. Never another admin's account.
 */
export async function actingAs(admin: { role: string }) {
  if (admin.role !== 'ADMIN') return null;
  let id: string | null = null;
  try {
    id = (await headers()).get(ACT_AS);
  } catch {
    return null; // outside a request (tests, scripts)
  }
  if (!id) return null;
  const user = await db.user.findUnique({ where: { id } });
  // She isn't asked for the new password a reset asks the family for.
  return user && user.role !== 'ADMIN' ? { ...user, mustChangePassword: false } : null;
}

/** The account Vienne has opened, for an API route (src/proxy.ts passes the header on for pages only). Only for an ADMIN session. */
export async function openedAccountId(user: { role: string } | null) {
  if (user?.role !== 'ADMIN') return undefined;
  try {
    return (await cookies()).get(ACT_AS)?.value;
  } catch {
    return undefined;
  }
}

/** Vienne is back in her own account. */
export async function forgetAccount() {
  try {
    (await cookies()).delete(ACT_AS);
  } catch {
    /* outside a request there's no cookie to drop */
  }
}
