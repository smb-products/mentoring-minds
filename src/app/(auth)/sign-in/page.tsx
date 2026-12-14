import type { Metadata } from 'next';
import { googleEnabled } from '@/lib/auth';
import { SignInScreen } from './SignInScreen';
import { signInProblem } from './errors';
import { returnTo } from '@/proxy';

export const metadata: Metadata = { title: 'Sign in' };

/** The single sign-in screen: Google (once its keys are set), or an email or username and a password. */
export default async function SignInPage({ searchParams }: PageProps<'/sign-in'>) {
  const { error, next } = await searchParams;
  const problem = signInProblem(error);
  return <SignInScreen google={googleEnabled} problem={problem} next={returnTo(next) ?? undefined} />;
}
