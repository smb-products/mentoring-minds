import 'server-only';
import { cookies } from 'next/headers';
import { db } from './db';
import { findJoinInvite } from './join';

/**
 * Parents don't sign up (Javaris, 2026-12-09): Mrs. Elliott makes every account. So Google signs in someone who already
 * has one, and makes a new account only for a parent who came from her invite link (/join leaves the link in a cookie).
 */
export const JOIN_COOKIE = 'mm-join';

export async function rememberJoin(token: string) {
  (await cookies()).set(JOIN_COOKIE, token, { httpOnly: true, sameSite: 'lax', secure: process.env.NODE_ENV === 'production', path: '/', maxAge: 15 * 60 });
}

export async function mayUseGoogle(account: { provider: string; providerAccountId: string }, email: string | null | undefined) {
  const linked = await db.account.findUnique({ where: { provider_providerAccountId: { provider: account.provider, providerAccountId: account.providerAccountId } }, select: { userId: true } });
  if (linked) return true;
  if (email && (await db.user.findUnique({ where: { email: email.toLowerCase() }, select: { id: true } }))) return true;
  const token = (await cookies()).get(JOIN_COOKIE)?.value;
  return !!token && (await findJoinInvite(token))?.status === 'ACTIVE';
}
