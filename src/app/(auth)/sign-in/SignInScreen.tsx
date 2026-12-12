'use client';

import Link from 'next/link';
import { useState } from 'react';
import { AuthScreen } from '@/components/auth/AuthScreen';
import { SignInForm } from './SignInForm';

/**
 * /sign-in's screen. It holds the form's mode so the panel says 'Welcome back.' only in Sign in mode, and
 * 'Welcome.' in Create account mode (S37).
 */
export function SignInScreen({ google, problem, initialMode, next }: { google: boolean; problem?: string; initialMode: 'in' | 'new'; next?: string }) {
  const [mode, setMode] = useState<'in' | 'new'>(initialMode);
  return (
    <AuthScreen welcome={mode === 'in' ? 'Welcome back.' : 'Welcome.'}>
      <SignInForm google={google} problem={problem} mode={mode} onModeChange={setMode} next={next} />
      <p className="mt-7 text-small">
        <Link href="/privacy" className="text-subtle-foreground underline-offset-4 hover:text-foreground hover:underline">Privacy</Link>
      </p>
    </AuthScreen>
  );
}
