import type { JWT } from '@auth/core/jwt';
import { db } from './db';

/** The account someone signs in to with what they typed: their email, or the username Vienne gave them. */
export function findLogin(typed: string) {
  const v = typed.trim().toLowerCase();
  return db.user.findUnique({ where: v.includes('@') ? { email: v } : { username: v } });
}

/**
 * Google never signs in to a child's own sign-in (S44). Google links to an existing account by email, and a child's
 * account can hold an email for their video-call invites (accounts.setStudentEmail). A mistyped or shared address
 * would let that Google account into the child's sign-in and remove the password Mrs. Elliott made. A child signs
 * in with their username (or that email) and password. Checks both a Google login already linked to the account
 * and the account this email would link to.
 */
export async function googleMaySignIn(email: string | null | undefined, providerAccountId: string) {
  const linked = await db.account.findUnique({
    where: { provider_providerAccountId: { provider: 'google', providerAccountId } },
    select: { user: { select: { role: true } } },
  });
  if (linked) return linked.user.role !== 'STUDENT';
  if (!email) return true;
  // Prisma's case-insensitive equals is ILIKE on Postgres, where _ and % match any character, and two accounts can
  // differ only in case: fetch every candidate and compare exactly here (S44 reopen, 2026-12-13).
  const wanted = email.trim().toLowerCase();
  const owners = await db.user.findMany({ where: { email: { equals: wanted, mode: 'insensitive' } }, select: { role: true, email: true } });
  return !owners.some((u) => u.email?.toLowerCase() === wanted && u.role === 'STUDENT');
}

/** The longest password anyone can set or sign in with: sign-up, sign-in and changePassword all use it. */
export const MAX_PASSWORD = 200;

/** The longest email address an account can have (RFC 5321's path limit). */
export const MAX_EMAIL = 254;

/**
 * The session check on every request. Copies the account's role, status and text size
 * into the session. Returns null (signs the session out) when the account is gone, or
 * when its sessionVersion moved on since this session was issued: the password was
 * changed or reset, or a Google sign-in took the address back from whoever registered it.
 */
export async function refreshToken(token: JWT, user?: { id?: string | null }): Promise<JWT | null> {
  const id = (user?.id ?? token.sub) as string | undefined;
  if (!id) return token;
  const fresh = await db.user.findUnique({
    where: { id },
    select: { role: true, status: true, textSize: true, name: true, email: true, username: true, mustChangePassword: true, sessionVersion: true },
  });
  if (!fresh) return null;
  const sv = user ? fresh.sessionVersion : (token.sv ?? 0); // a new sign-in takes the current version
  if (sv !== fresh.sessionVersion) return null;
  return { ...token, sub: id, sv, role: fresh.role, status: fresh.status, textSize: fresh.textSize, name: fresh.name, email: fresh.email, username: fresh.username, mustChangePassword: fresh.mustChangePassword };
}

/**
 * After a Google login is linked to an existing account by email: if that account's
 * email was never verified (an email/password sign-up), someone else may have
 * registered with this address first. Google has now proved who owns it, so the
 * unverified password is removed (signing out any session it opened) and the email marked
 * verified.
 */
export async function secureLinkedAccount(userId: string) {
  const u = await db.user.findUnique({ where: { id: userId }, select: { emailVerified: true, passwordHash: true } });
  if (u && !u.emailVerified) {
    await db.user.update({
      where: { id: userId },
      // Bumping sessionVersion also signs out whoever registered the address first.
      data: { emailVerified: new Date(), ...(u.passwordHash && { passwordHash: null, sessionVersion: { increment: 1 } }) },
    });
  }
}
