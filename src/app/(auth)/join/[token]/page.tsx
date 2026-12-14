import type { Metadata } from 'next';
import Link from 'next/link';
import { AuthHeading, AuthScreen } from '@/components/auth/AuthScreen';
import { CONTACT_EMAIL, mailtoTutor } from '@/components/landing/site';
import { auth, googleEnabled } from '@/lib/auth';
import { findJoinInvite } from '@/lib/join';
import { namesList } from '@/lib/email';
import { FinishJoining, JoinForm } from './JoinForm';

// The address is a secret: keep it out of search results and out of the Referer header to Google.
export const metadata: Metadata = { title: 'Join Mentoring Minds', robots: { index: false, follow: false }, referrer: 'no-referrer' };

const link = 'font-semibold text-brand underline-offset-4 hover:underline';

/**
 * /join/<token>, an invite link from Mrs. Elliott (2026-12-01). Open to everyone (src/proxy.ts). Signed out, the
 * parent creates their account (or signs in) and is in at once with the children she planned. A signed-in parent
 * finishes joining with one tap. Shows only the parent's name and email and the children's first names.
 */
export default async function JoinPage({ params }: PageProps<'/join/[token]'>) {
  const { token } = await params;
  const [invite, session] = await Promise.all([findJoinInvite(token), auth()]);
  const user = session?.user;

  let body;
  if (!invite || invite.status !== 'ACTIVE') {
    body = (
      <>
        <AuthHeading title="This link doesn’t work anymore" lede="Invite links work once and expire after 14 days." />
        <p className="text-body text-muted-foreground">
          Email Mrs. Elliott at{' '}
          <a href={mailtoTutor('A new Mentoring Minds invite link, please')} className={link}>{CONTACT_EMAIL}</a> and she’ll send you a new one.
        </p>
        <p className="mt-7 border-t border-border pt-[22px] text-body text-muted-foreground">
          Already joined? <Link href="/sign-in" className={link}>Sign in</Link>
        </p>
      </>
    );
  } else if (user?.role === 'ADMIN') {
    body = (
      <>
        <AuthHeading title="This is a family’s invite link" lede={`It’s for ${invite.parentName}. Send it to them: it works once, and only they should open it.`} />
        <p className="text-body text-muted-foreground">
          <Link href="/admin/families" className={link}>Back to Families</Link>
        </p>
      </>
    );
  } else if (user) {
    body = <FinishJoining token={token} name={user.name ?? ''} kids={namesList(invite.children)} />;
  } else {
    const first = invite.parentName.trim().split(/\s+/)[0] || invite.parentName;
    body = (
      <>
        <AuthHeading
          title={`Welcome, ${first}`}
          lede={`Mrs. Elliott set up your family for ${namesList(invite.children)}. Create your account and you’re in.`}
        />
        <JoinForm token={token} google={googleEnabled} name={invite.parentName} email={invite.parentEmail ?? ''} />
      </>
    );
  }

  return (
    <AuthScreen welcome="Welcome.">
      {body}
      <p className="mt-7 text-small">
        <Link href="/privacy" className="text-subtle-foreground underline-offset-4 hover:text-foreground hover:underline">Privacy</Link>
      </p>
    </AuthScreen>
  );
}
