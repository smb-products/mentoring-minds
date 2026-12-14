'use client';

import { useState, useTransition } from 'react';
import { authField } from '@/components/auth/field';
import { redeemInvite } from '@/server/invites';

/** Shown to PREVIEW parents: enter the code from Vienne to unlock the app. */
export function InviteCodeForm() {
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  return (
    <form
      className="rounded-lg border border-border bg-card p-5 shadow-card"
      onSubmit={(e) => {
        e.preventDefault();
        start(async () => {
          const r = await redeemInvite({ code });
          if (!r.ok) setError(r.error);
          // A full load, not router.refresh(): every screen's data was fetched while the account was locked.
          else window.location.assign('/parent/home');
        });
      }}
    >
      <p className="text-title">Enter your invite code</p>
      <p className="mt-1 text-muted-foreground">Mrs. Elliott sent you a code like MM-4D8F. It unlocks booking and homework.</p>
      <div className="mt-4 flex gap-2">
        <input value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} aria-label="Invite code" placeholder="MM-" className={`tabular ${authField} flex-1 text-field font-semibold tracking-wider`} />
        <button type="submit" disabled={pending || code.length < 6} className="h-12 rounded-md bg-primary px-5 text-body font-medium text-primary-foreground transition-colors hover:bg-primary-hover disabled:opacity-60">Unlock</button>
      </div>
      {error && <p role="alert" className="mt-2 font-semibold text-critical">{error}</p>}
    </form>
  );
}
