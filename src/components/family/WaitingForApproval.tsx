'use client';

import { ChevronDown } from 'lucide-react';
import { CONTACT_EMAIL, mailtoTutor } from '@/components/landing/site';
import { InviteCodeForm } from './InviteCodeForm';

/**
 * A parent who signed up without an invite link and has added their children (2026-12-01): the account waits
 * until Mrs. Elliott approves it (families.setParentStatus). An old invite code still unlocks it at once.
 */
export function WaitingForApproval({ name }: { name: string }) {
  const first = name.trim().split(/\s+/)[0] || name;
  return (
    <section data-waiting-for-approval aria-labelledby="waiting-title" className="max-w-[560px] rounded-lg border border-border bg-card p-5 shadow-card">
      <h2 id="waiting-title" className="text-title">Thanks, {first}. You’re almost in.</h2>
      <p className="mt-1 text-muted-foreground">
        Mrs. Elliott approves new families herself. You’ll get a notice here when she does, and then you can book
        sessions and see homework.
      </p>
      <p className="mt-3 text-muted-foreground">
        Questions? Email her at{' '}
        <a href={mailtoTutor('Question about my Mentoring Minds account')} className="font-semibold text-brand underline-offset-4 hover:underline">
          {CONTACT_EMAIL}
        </a>
        .
      </p>
      <details className="group mt-4 border-t border-border pt-4">
        <summary className="flex cursor-pointer list-none items-center gap-1.5 text-body font-semibold text-foreground [&::-webkit-details-marker]:hidden">
          Have an invite code?
          <ChevronDown size={16} strokeWidth={1.75} className="text-muted-foreground transition-transform group-open:rotate-180" aria-hidden />
        </summary>
        <div className="mt-3">
          <InviteCodeForm />
        </div>
      </details>
    </section>
  );
}
