import 'server-only';
import { db } from './db';
import { sessionInclude, type SessionRow } from './dto';
import { notify } from './notify';
import { ApiError, found, need } from './result';
import { loadSettings, type AppSettings } from './settings';
import { zoomLinkProblem } from './validate';

/**
 * Video calls (Javaris, 2026-12-12: "Zoom works end to end"): who may open a call, when, and what happens when
 * they do. Used by scheduling.joinCall (the Join call buttons) and by /call/<sessionId>, the link in the
 * invite email, which signs them in and then sends them straight to the meeting.
 */

const MIN = 60000;
type Caller = { id: string; role: string };

/**
 * The session this person may join: Vienne any, a parent their children's, a child with their own sign-in
 * their own. A missing session and someone else's answer the same, so ids can't be probed.
 */
export async function callableSession(user: Caller, sessionId: string): Promise<SessionRow> {
  const row = await db.session.findUnique({ where: { id: sessionId }, include: sessionInclude });
  if (user.role === 'ADMIN') return found(row, 'Session');
  const own = user.role === 'STUDENT' ? row?.student.loginId : row?.student.parentId;
  if (!row || own !== user.id) throw new ApiError('FORBIDDEN', 'You don’t have access to this student.');
  return row;
}

/** When the call can be opened: joinOpensMin before the start until the end. */
export const callWindow = (s: { startsAt: Date; endsAt: Date }, settings: Pick<AppSettings, 'joinOpensMin'>) => ({
  opensAt: new Date(s.startsAt.getTime() - settings.joinOpensMin * MIN),
  closesAt: s.endsAt,
});

/**
 * Opens the call: a confirmed video session, inside its window, with a link. The first person in records the
 * start; when that's Mrs. Elliott, the family is told it's time to join (the parent in the app, on the phone and by
 * email, and the child by email when their sign-in has one). Returns the meeting link.
 */
export async function startCall(user: Caller, sessionId: string) {
  const s = await callableSession(user, sessionId);
  need(s.mode === 'VIDEO' && s.status === 'CONFIRMED', 'This isn’t a video session');
  const settings = await loadSettings();
  const { opensAt, closesAt } = callWindow(s, settings);
  need(Date.now() >= opensAt.getTime() && Date.now() <= closesAt.getTime(), `The call opens ${settings.joinOpensMin} minutes before the start`);
  need(s.meetingUrl, 'Mrs. Elliott hasn’t added a video link yet. Message her.');
  // A Zoom Start link saved before Settings checked it would put a child on Zoom's sign-in page with her host link.
  need(user.role === 'ADMIN' || !zoomLinkProblem(s.meetingUrl!), 'Mrs. Elliott’s video link needs fixing. Message her and she’ll send a new one.');
  const first = !s.callStartedAt && (await db.session.updateMany({ where: { id: s.id, callStartedAt: null }, data: { callStartedAt: new Date() } })).count > 0;
  // A paused family would be told to join and then refused (Zero's review of #234): tell only an active one.
  const family = first && user.role === 'ADMIN' ? await db.user.findUnique({ where: { id: s.student.parentId }, select: { status: true } }) : null;
  if (family?.status === 'ACTIVE' && s.student.status === 'ACTIVE') {
    await notify({
      userId: s.student.parentId,
      audience: 'PARENT',
      type: 'SESSION_CALL_STARTED',
      title: `${s.student.firstName}’s video call is ready`,
      body: 'Mrs. Elliott is on the call. Open the app and tap Join call.',
      href: '/parent/home',
      about: s.id,
      studentId: s.studentId,
      email: { session: s, ...callLink(s) },
    });
  }
  return { meetingUrl: s.meetingUrl as string };
}

/** The invite email's button for a video session: /call/<id>, which signs them in and opens the meeting. */
export const callLink = (s: { id: string; mode: string }) => (s.mode === 'VIDEO' ? { href: `/call/${s.id}` } : {});
