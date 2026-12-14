'use client';

import { useActionState, useId, useState, useTransition } from 'react';
import { signOutNow } from '@/app/(auth)/sign-in/actions';
import { AuthHeading } from '@/components/auth/AuthScreen';
import { joinWithLink } from '@/server/invites';
import { createAccountFromLink, googleFromLink, signInFromLink } from './actions';

const input = 'h-12 w-full rounded-[12px] border border-input/70 bg-card px-3.5 text-field text-foreground';
const label = 'block text-body font-medium text-foreground';
const button = 'flex h-12 w-full items-center justify-center rounded-[12px] text-body font-semibold';
const link = 'font-semibold text-brand underline-offset-4 hover:underline';

/**
 * /join's form for a signed-out visitor (2026-12-01): Create account, prefilled from the invite, or "Already have
 * an account? Sign in", which comes back to the link. The fields keep /sign-in's look and labels.
 */
export function JoinForm({ token, google, name: invitedName, email: invitedEmail }: { token: string; google: boolean; name: string; email: string }) {
  const [mode, setMode] = useState<'new' | 'in'>('new');
  const [newState, newAction, newPending] = useActionState(createAccountFromLink, undefined);
  const [inState, inAction, inPending] = useActionState(signInFromLink, undefined);
  const state = mode === 'new' ? newState : inState;
  const [name, setName] = useState(invitedName);
  const [email, setEmail] = useState(invitedEmail);
  const [showPassword, setShowPassword] = useState(false);
  const id = useId();

  return (
    <div>
      {mode === 'in' && <p className="-mt-3 mb-5 text-body text-muted-foreground">Sign in, and you’ll come back here to finish joining.</p>}
      {google && (
        <>
          <form action={googleFromLink}>
            <input type="hidden" name="token" value={token} />
            <button type="submit" className={`${button} gap-3 border border-input/70 bg-card text-foreground hover:bg-muted`}>
              <svg viewBox="0 0 24 24" className="size-5" aria-hidden><path fill="#4285F4" d="M23.5 12.3c0-.8-.1-1.6-.2-2.3H12v4.4h6.5a5.6 5.6 0 0 1-2.4 3.6v3h3.9c2.3-2.1 3.5-5.2 3.5-8.7z" /><path fill="#34A853" d="M12 24c3.2 0 6-1.1 7.9-2.9l-3.9-3c-1.1.7-2.4 1.2-4 1.2-3.1 0-5.7-2.1-6.6-4.9h-4v3.1A12 12 0 0 0 12 24z" /><path fill="#FBBC05" d="M5.4 14.4a7.2 7.2 0 0 1 0-4.7V6.6h-4a12 12 0 0 0 0 10.8l4-3z" /><path fill="#EA4335" d="M12 4.8c1.8 0 3.3.6 4.6 1.8l3.4-3.4A12 12 0 0 0 1.4 6.6l4 3.1C6.3 6.9 8.9 4.8 12 4.8z" /></svg>
              Continue with Google
            </button>
          </form>
          <div className="my-[22px] flex items-center gap-3 text-small text-subtle-foreground"><span className="h-px flex-1 bg-border" />or with email<span className="h-px flex-1 bg-border" /></div>
        </>
      )}

      <form action={mode === 'new' ? newAction : inAction} className="space-y-4">
        <input type="hidden" name="token" value={token} />
        {mode === 'new' && (
          <div className="space-y-1.5">
            <label htmlFor={`${id}-name`} className={label}>Your name</label>
            <input id={`${id}-name`} name="name" autoComplete="name" className={input} required value={name} onChange={(e) => setName(e.target.value)} />
          </div>
        )}
        <div className="space-y-1.5">
          <label htmlFor={`${id}-email`} className={label}>Email</label>
          <input id={`${id}-email`} name="email" type="email" autoComplete="email" className={input} required value={email} onChange={(e) => setEmail(e.target.value)} />
        </div>
        <div className="space-y-1.5">
          <div className="flex items-baseline justify-between gap-3">
            <label htmlFor={`${id}-password`} className={label}>{mode === 'new' ? 'Choose a password' : 'Password'}</label>
            <button
              type="button"
              aria-pressed={showPassword}
              aria-controls={`${id}-password`}
              onClick={() => setShowPassword(!showPassword)}
              className="hit-area rounded-md text-body text-muted-foreground hover:text-foreground"
            >
              {showPassword ? 'Hide' : 'Show'}
            </button>
          </div>
          <input
            id={`${id}-password`}
            name="password"
            type={showPassword ? 'text' : 'password'}
            autoComplete={mode === 'new' ? 'new-password' : 'current-password'}
            className={input}
            required
            minLength={mode === 'new' ? 8 : 1}
          />
          {mode === 'new' && <p className="text-small text-muted-foreground">At least 8 characters.</p>}
        </div>
        {state?.error && <p role="alert" className="text-body font-medium text-critical">{state.error}</p>}
        <button type="submit" disabled={newPending || inPending} className={`${button} bg-primary text-primary-foreground hover:bg-primary-hover disabled:opacity-60`}>
          {mode === 'new' ? 'Create account' : 'Sign in'}
        </button>
      </form>

      <div className="mt-7 border-t border-border pt-[22px] text-body text-muted-foreground">
        {mode === 'new' ? (
          <p>
            Already have an account?{' '}
            <button type="button" onClick={() => setMode('in')} className={link}>Sign in</button>
          </p>
        ) : (
          <p>
            New here?{' '}
            <button type="button" onClick={() => setMode('new')} className={link}>Create your account</button>
          </p>
        )}
      </div>
    </div>
  );
}

/** A signed-in parent opening the link: one tap joins (invites.joinWithLink), then home with a full load. */
export function FinishJoining({ token, name, kids }: { token: string; name: string; kids: string }) {
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  return (
    <div>
      <AuthHeading title="Finish joining" lede={`You’re signed in as ${name}.${kids ? ` Mrs. Elliott set up your family for ${kids}.` : ''}`} />
      {error && <p role="alert" className="mb-4 text-body font-medium text-critical">{error}</p>}
      <button
        type="button"
        disabled={pending}
        onClick={() =>
          start(async () => {
            const r = await joinWithLink({ token });
            if (r.ok) window.location.assign('/parent/home');
            else setError(r.error);
          })
        }
        className={`${button} bg-primary text-primary-foreground hover:bg-primary-hover disabled:opacity-60`}
      >
        Finish joining
      </button>
      <form action={signOutNow} className="mt-7 border-t border-border pt-[22px] text-body text-muted-foreground">
        Not you?{' '}
        <button type="submit" className={link}>Sign out</button>
      </form>
    </div>
  );
}
