import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { AuthHeading, AuthScreen } from '@/components/auth/AuthScreen';
import { callableSession, callWindow, startCall } from '@/lib/calls';
import { requireLearner } from '@/lib/guards';
import { ApiError } from '@/lib/result';
import { loadSettings } from '@/lib/settings';
import { homeFor } from '@/proxy';

// The address names a session: keep it out of search results, and out of the Referer header the meeting site sees.
export const metadata: Metadata = { title: 'Video call', robots: { index: false, follow: false }, referrer: 'no-referrer' };

const link = 'font-semibold text-brand underline-offset-4 hover:underline';

/**
 * /call/<sessionId>, the Join button in a video-call invite email (Javaris, 2026-12-12). Signed out, the proxy sends
 * them to sign in and back here. Then, inside the join window, it records the join and sends them straight to the
 * meeting (Zoom, Meet…): a redirect, so no phone blocks it as a pop-up. Too early, it says when, and tries again
 * by itself once the call opens.
 */
export default async function CallPage({ params }: PageProps<'/call/[sessionId]'>) {
  const { sessionId } = await params;
  let meetingUrl: string | null = null;
  let view: ReactNode;
  let home = '/';
  try {
    const user = await requireLearner();
    home = homeFor(user.role);
    const s = await callableSession(user, sessionId);
    const settings = await loadSettings();
    const time = (d: Date) => d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', timeZone: settings.timezone });
    const day = s.startsAt.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', timeZone: settings.timezone });
    const { opensAt, closesAt } = callWindow(s, settings);
    const now = Date.now();
    if (s.mode !== 'VIDEO' || s.status !== 'CONFIRMED' || now > closesAt.getTime()) {
      view = <AuthHeading title="This call isn’t on now" lede={s.status === 'CANCELLED' ? 'It was cancelled. Your sessions in the app show what’s next.' : 'It has ended or it isn’t a video call. Your sessions in the app show what’s next.'} />;
    } else if (now < opensAt.getTime()) {
      // Come back by itself the moment the call opens (at most every 10 minutes, so a sleeping tab catches up).
      const wait = Math.min(600, Math.max(5, Math.ceil((opensAt.getTime() - now) / 1000) + 2));
      view = (
        <>
          <meta httpEquiv="refresh" content={String(wait)} />
          <AuthHeading
            title={`Your video call opens at ${time(opensAt)}`}
            lede={`${s.student.firstName}’s call with Mrs. Elliott is ${day} at ${time(s.startsAt)}. Keep this page open and it joins by itself, or tap the link in the email again then.`}
          />
        </>
      );
    } else {
      meetingUrl = (await startCall(user, sessionId)).meetingUrl;
    }
  } catch (e) {
    if (!(e instanceof ApiError)) throw e;
    const title = e.code === 'MUST_CHANGE_PASSWORD' ? 'Choose your password first' : e.code === 'NOT_ACTIVE' ? 'Your account is paused' : 'We couldn’t open this call';
    view = <AuthHeading title={title} lede={e.message} />;
  }
  // Outside the try: redirect() works by throwing.
  if (meetingUrl) redirect(meetingUrl);
  return (
    <AuthScreen welcome="Welcome.">
      {view}
      <p className="text-body text-muted-foreground">
        <Link href={home} className={link}>Open the app</Link>
      </p>
    </AuthScreen>
  );
}
