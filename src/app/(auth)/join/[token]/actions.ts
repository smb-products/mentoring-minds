'use server';

import bcrypt from 'bcryptjs';
import { AuthError } from 'next-auth';
import { z } from 'zod';
import { signIn } from '@/lib/auth';
import { MAX_PASSWORD } from '@/lib/auth-rules';
import { db } from '@/lib/db';
import { rememberJoin } from '@/lib/google-gate';
import { claimLinkForUser, findJoinInvite, LINK_GONE } from '@/lib/join';
import { ApiError } from '@/lib/result';

/**
 * /join/<token>'s forms (2026-12-01). Every export of a 'use server' file is a public endpoint: each parses its
 * input first, and the invite link (a single-use, 14-day secret) is what lets a stranger in.
 */
export type JoinState = { error?: string } | undefined;

const token = z.string().trim().regex(/^[A-Za-z0-9_-]{16,64}$/, LINK_GONE);
const createSchema = z.object({
  token,
  name: z.string().trim().min(2, 'Enter your name').max(80, 'Keep your name under 80 characters'),
  email: z.email('Enter your email'),
  password: z.string().min(8, 'Use at least 8 characters').max(MAX_PASSWORD, 'That password is too long'),
});

/**
 * Create account from an invite link: the account is made (PREVIEW, as any sign-up), the link is claimed (ACTIVE,
 * with the planned children, and Vienne is told), then the parent is signed in and goes home. A dead link or a
 * taken email is refused before anything is made.
 */
export async function createAccountFromLink(_: JoinState, form: FormData): Promise<JoinState> {
  const parsed = createSchema.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const { name, password } = parsed.data;
  const email = parsed.data.email.toLowerCase();
  const invite = await findJoinInvite(parsed.data.token);
  if (invite?.status !== 'ACTIVE') return { error: LINK_GONE };
  if (await db.user.findUnique({ where: { email } })) return { error: 'There’s already an account with that email. Sign in instead.' };
  const user = await db.user.create({ data: { name, email, passwordHash: await bcrypt.hash(password, 12), role: 'PARENT', status: 'PREVIEW' } });
  try {
    await claimLinkForUser(parsed.data.token, user.id);
  } catch (e) {
    // Someone used the link a moment earlier. The account stays, waiting for Vienne's approval like any sign-up.
    if (!(e instanceof ApiError)) throw e;
  }
  try {
    await signIn('credentials', { email, password, redirectTo: '/parent/home' });
  } catch (e) {
    if (e instanceof AuthError) return { error: 'Account created. Please sign in.' };
    throw e; // the redirect
  }
}

const signInSchema = z.object({ token, email: z.email('Enter your email'), password: z.string().min(1, 'Enter your password') });

/** "Already have an account? Sign in": signs in, then comes back to the link to finish joining. */
export async function signInFromLink(_: JoinState, form: FormData): Promise<JoinState> {
  const parsed = signInSchema.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  try {
    await signIn('credentials', { email: parsed.data.email, password: parsed.data.password, redirectTo: `/join/${parsed.data.token}` });
  } catch (e) {
    if (e instanceof AuthError) return { error: 'That email and password don’t match. After 5 tries, password sign-in pauses for 15 minutes.' };
    throw e;
  }
}

/** Continue with Google, then back to the link (a new Google account starts PREVIEW until it joins). */
export async function googleFromLink(form: FormData) {
  const parsed = token.safeParse(form.get('token'));
  if (parsed.success) await rememberJoin(parsed.data);
  await signIn('google', { redirectTo: parsed.success ? `/join/${parsed.data}` : '/' });
}
