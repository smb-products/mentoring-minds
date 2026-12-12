import Link from 'next/link';
import { AuthScreen } from '@/components/auth/AuthScreen';
import { SignInForm } from './SignInForm';

/** /sign-in's screen. Signing in only: Mrs. Elliott makes the accounts (Javaris, 2026-12-09). */
export function SignInScreen({ google, problem }: { google: boolean; problem?: string }) {
  return (
    <AuthScreen welcome="Welcome back.">
      <SignInForm google={google} problem={problem} />
      <p className="mt-7 text-small">
        <Link href="/privacy" className="text-subtle-foreground underline-offset-4 hover:text-foreground hover:underline">Privacy</Link>
      </p>
    </AuthScreen>
  );
}
