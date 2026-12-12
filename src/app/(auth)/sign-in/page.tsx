import type { Metadata } from 'next';
import { googleEnabled } from '@/lib/auth';
import { SignInScreen } from './SignInScreen';
import { signInProblem } from './errors';
import { returnTo } from '@/proxy';

export const metadata: Metadata = { title: 'Sign in' };

/** The single sign-in screen: Google (once its keys are set), or email and password (sign in or create an account). */
export default async function SignInPage({ searchParams }: PageProps<'/sign-in'>) {
  const { error, mode, next } = await searchParams;
  const problem = signInProblem(error);
  // /sign-in?mode=new (the landing page's Get started) opens Create account mode.
  return <SignInScreen google={googleEnabled} problem={problem} initialMode={mode === 'new' ? 'new' : 'in'} next={returnTo(next) ?? undefined} />;
}
