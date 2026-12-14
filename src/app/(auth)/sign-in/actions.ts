'use server';

import { AuthError } from 'next-auth';
import { z } from 'zod';
import { signIn, signOut } from '@/lib/auth';
import { findLogin } from '@/lib/auth-rules';
import { homeFor, returnTo } from '@/proxy';

export type FormState = { error?: string } | undefined;

export async function signInWithGoogle() {
  await signIn('google', { redirectTo: '/' });
}

const loginName = z.string().trim().min(1, 'Enter your email').max(254).regex(/^\P{Cc}+$/u, 'Enter your email');
const signInSchema = z.object({ email: loginName, password: z.string().min(1, 'Enter your password') });

export async function signInWithPassword(_: FormState, form: FormData): Promise<FormState> {
  const parsed = signInSchema.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  // Go straight to the right home: a second redirect from "/" would leave the address bar on "/".
  const who = await findLogin(parsed.data.email);
  // From a video call's link (/call/<id>): straight back to it, which opens the meeting.
  const home = returnTo(form.get('next')) ?? homeFor(who?.role);
  try {
    await signIn('credentials', { ...parsed.data, redirectTo: home });
  } catch (e) {
    if (e instanceof AuthError) return { error: 'That email and password don’t match. After 5 tries, password sign-in pauses for 15 minutes.' };
    throw e; // the redirect
  }
}

/** The account menu's "Sign out". Ends the session and goes back to the sign-in screen. */
export async function signOutNow() {
  await signOut({ redirectTo: '/sign-in' });
}
