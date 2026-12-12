import 'server-only';
import { after } from 'next/server';
import { db } from './db';
import { emailEnabled, sendEmail, sessionEmail, type SessionNews } from './email';
import { siteOrigin } from './origin';
import { pushToUser } from './push';
import { loadSettings } from './settings';
import { meetingFor } from './validate';
import type { Prisma } from '@prisma/client';

/**
 * Internal helpers, deliberately NOT in a 'use server' file: every export of a
 * 'use server' module is a public endpoint, and these must only be called by
 * other server code.
 *
 * Every notification goes to the in-app feed; it's also pushed to the user's
 * devices when push is set up, and session news is emailed when email is set up.
 * A failed push or email never fails the action.
 *
 * Call these AFTER a transaction commits, so nobody is told about a change that
 * was rolled back.
 */
export type NewNotification = {
  userId: string;
  audience: 'ADMIN' | 'PARENT';
  type: string;
  title: string;
  body?: string | null;
  href?: string | null;
  /** The id of the record the push is about (thread, submission, session, report, invite). Only names the push's tag; not stored. */
  about?: string | null;
  /** S23b: the child this alert is about, stored so deleting the child removes it by id. Passed by the caller. */
  studentId?: string | null;
  /** S23b: the family (the parent's user id) this alert is about, stored so deleting the family removes it by id. */
  parentId?: string | null;
  /** L2: the invite request this alert is about, stored so the daily job deletes it with its request. */
  inviteRequestId?: string | null;
  /** L2: the push carries only the title (a stranger's details stay in the app). */
  pushTitleOnly?: boolean;
  /**
   * Session news: email it too. `note` is the reason someone gave. `href` is the email button's path when it
   * isn't the alert's own (a video session's /call/<id>, lib/calls.ts). Not stored. A family's session news also
   * goes to the child's own sign-in when it has an email (Javaris, 2026-12-12).
   */
  email?: { session: SessionNews & { student: { loginId?: string | null } }; note?: string | null; href?: string };
};

/**
 * A child's own sign-in (Javaris, 2026-12-12) gets its own copy of the family's news that is theirs: sessions and
 * homework. Each copy opens the child's page for it (a parent's /parent/... page isn't theirs to open).
 */
const FOR_CHILD: Record<string, string> = {
  SESSION_CONFIRMED: '/student/home',
  SESSION_CHANGED: '/student/home',
  SESSION_DECLINED: '/student/home',
  SESSION_REMINDER: '/student/home',
  SESSION_CALL_STARTED: '/student/home',
  ASSIGNMENT_GIVEN: '/student/learning',
  WORK_GRADED: '/student/learning',
  WORK_RETURNED: '/student/learning',
};

export async function notify({ about, pushTitleOnly, email, ...n }: NewNotification) {
  const row = await db.notification.create({
    data: { ...n, body: n.body ?? null, href: n.href ?? null, studentId: n.studentId ?? null, parentId: n.parentId ?? null, inviteRequestId: n.inviteRequestId ?? null, channel: 'IN_APP', sentAt: new Date() },
  });
  afterResponse(() => pushToUser(n.userId, { title: n.title, body: pushTitleOnly ? null : n.body, href: n.href, tag: pushTag(n.type, about) }));
  const childHref = n.audience === 'PARENT' && n.studentId ? FOR_CHILD[n.type] : undefined;
  if (childHref) {
    const login = (await db.student.findUnique({ where: { id: n.studentId! }, select: { loginId: true } }))?.loginId;
    if (login && login !== n.userId) {
      await db.notification.create({
        data: { ...n, userId: login, body: n.body ?? null, href: childHref, studentId: n.studentId ?? null, parentId: n.parentId ?? null, inviteRequestId: null, channel: 'IN_APP', sentAt: new Date() },
      });
      afterResponse(() => pushToUser(login, { title: n.title, body: pushTitleOnly ? null : n.body, href: childHref, tag: pushTag(n.type, about) }));
    }
  }
  if (email && emailEnabled()) {
    const link = `${await siteOrigin()}${email.href ?? n.href ?? ''}`; // needs the request, so before the response
    afterResponse(() => emailSession(n.userId, n.title, link, email));
    const child = n.audience === 'PARENT' ? email.session.student.loginId : null;
    if (child && child !== n.userId) afterResponse(() => emailSession(child, n.title, link, email));
  }
  return row;
}

async function emailSession(userId: string, title: string, link: string, { session, note }: NonNullable<NewNotification['email']>) {
  const user = await db.user.findUnique({ where: { id: userId }, select: { email: true } });
  if (!user?.email) return;
  const settings = await loadSettings();
  const timezone = settings.timezone;
  // The Join on Zoom button opens her meeting, never a Zoom chat link saved on the session (lib/validate.ts).
  if (session.mode === 'VIDEO' && 'meetingUrl' in session) session = { ...session, meetingUrl: meetingFor(session.meetingUrl, settings) };
  await sendEmail({ to: user.email, ...sessionEmail({ title, session, note, link, timeZone: timezone, join: new URL(link).pathname.startsWith('/call/') }) });
}

/**
 * The push's tag: a newer push with the same tag replaces the older one on the phone, so it
 * names the record the push is about, never words two families can share (two children can
 * both be called Mateo). A message is about its thread; anything else is its type and the id
 * of its record. A push about no record keeps its type alone.
 */
function pushTag(type: string, about?: string | null) {
  if (!about) return type;
  return type.startsWith('MESSAGE') ? `thread:${about}` : `${type}:${about}`;
}

/**
 * Runs `task` after the response is sent. On Vercel a function can be frozen as soon
 * as it responds, so un-awaited work (like sending a push) must go through after().
 * Outside a request (tests, scripts, the cron's direct calls) it just runs now.
 */
function afterResponse(task: () => Promise<unknown>) {
  const run = () => task().catch((e) => console.error('after-response task failed', e));
  try {
    after(run);
  } catch {
    void run();
  }
}

/**
 * L2: an alert that must reach Vienne once (a pause), decided under an advisory lock. The rows are written
 * on `tx`, so they exist only if the transaction commits and the next caller under the same lock sees them.
 * Call the returned function AFTER the commit: it sends the pushes. Queries run one at a time (rule 13).
 */
export async function adminAlertsInTx(tx: Prisma.TransactionClient, { about, pushTitleOnly, ...n }: Omit<NewNotification, 'userId' | 'audience' | 'email'>) {
  const admins = await tx.user.findMany({ where: { role: 'ADMIN' }, select: { id: true } });
  for (const a of admins) {
    await tx.notification.create({
      data: { ...n, userId: a.id, audience: 'ADMIN', body: n.body ?? null, href: n.href ?? null, studentId: n.studentId ?? null, parentId: n.parentId ?? null, inviteRequestId: n.inviteRequestId ?? null, channel: 'IN_APP', sentAt: new Date() },
    });
  }
  return () => {
    for (const a of admins) afterResponse(() => pushToUser(a.id, { title: n.title, body: pushTitleOnly ? null : n.body, href: n.href, tag: pushTag(n.type, about) }));
  };
}

/** Notify Vienne (every admin account). */
export async function notifyAdmins(n: Omit<NewNotification, 'userId' | 'audience'>) {
  const admins = await db.user.findMany({ where: { role: 'ADMIN' }, select: { id: true } });
  await Promise.all(admins.map((a) => notify({ ...n, userId: a.id, audience: 'ADMIN' })));
}
