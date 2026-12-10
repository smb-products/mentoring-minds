import 'server-only';
import { actingAs } from './acting';
import { auth } from './auth';
import { db } from './db';
import { ApiError } from './result';

/**
 * Every server function starts with one of these (same names as the prototype's
 * core.js, frozen in tests/contract/mock/). They read the user fresh from the database.
 */
export async function requireUser() {
  const user = await requireAnyone();
  // A child's sign-in opens only what's listed under requireAnyone and requireLearner; everything else is refused here.
  if (user.role === 'STUDENT') throw new ApiError('FORBIDDEN', 'Ask a grown-up to do this from their account.');
  return user;
}

/**
 * Vienne, a parent or a child (role STUDENT). Only where a child may be: their text size, opening a file
 * (lib/files.ts decides which), their book and what's shared with them.
 */
export async function requireAnyone() {
  return settled(await requireSignedIn());
}

/**
 * After Vienne's "Reset password", nothing works until the person picks their own (S21). The browser
 * shows only the change-password screen (AppRoot); this holds the server to the same rule.
 */
function settled<T extends { mustChangePassword: boolean }>(user: T) {
  if (user.mustChangePassword) {
    throw new ApiError('MUST_CHANGE_PASSWORD', 'Please choose a new password first. Enter the temporary password Mrs. Elliott gave you, then pick your own.');
  }
  return user;
}

/**
 * Signed in, even before the new password a reset asks for. Only for families.changePassword, the one
 * thing the change-password screen calls. Everything else uses requireUser or a guard built on it.
 */
export async function requireSignedIn() {
  const user = await requireReal();
  return (await actingAs(user)) ?? user;
}

/** Who is really signed in: Vienne, even while she's in a family's account. */
export async function requireReal() {
  const session = await auth();
  if (!session?.user?.id) throw new ApiError('UNAUTHENTICATED', 'Please sign in again.');
  const user = await db.user.findUnique({ where: { id: session.user.id } });
  if (!user) throw new ApiError('UNAUTHENTICATED', 'Please sign in again.');
  return user;
}

export async function requireActive() {
  const user = await requireUser();
  if (user.role !== 'ADMIN' && user.status !== 'ACTIVE') {
    // A paused family isn't waiting for approval: tell them what Locked.jsx's PAUSED_MESSAGE says.
    const message = user.status === 'PAUSED' ? 'Your account is paused. Message Mrs. Elliott to turn it back on.' : 'Mrs. Elliott approves new families first. You can do this once she does.';
    throw new ApiError('NOT_ACTIVE', message);
  }
  return user;
}

/**
 * Doing schoolwork: Vienne, an active parent, or a child (role STUDENT) with their own sign-in, while they and
 * their family are active.
 */
export async function requireLearner() {
  const user = await requireAnyone();
  if (user.role !== 'STUDENT') return requireActive();
  const child = await db.student.findUnique({ where: { loginId: user.id }, select: { status: true, parent: { select: { status: true } } } });
  if (user.status !== 'ACTIVE' || child?.status !== 'ACTIVE' || child.parent.status !== 'ACTIVE') {
    throw new ApiError('NOT_ACTIVE', 'Your account is paused. Ask a grown-up to message Mrs. Elliott.');
  }
  return user;
}

/**
 * Vienne, or a parent who isn't PREVIEW: an ACTIVE or a PAUSED family. Only for messaging Vienne, since the
 * paused notice tells the parent to message her (S9). Everything else stays on requireActive.
 */
export async function requireCanMessage() {
  const user = await requireUser();
  if (user.role !== 'ADMIN' && user.status === 'PREVIEW') throw new ApiError('NOT_ACTIVE', 'Mrs. Elliott approves new families first. You can do this once she does.');
  return user;
}

export async function requireAdmin() {
  const user = await requireUser();
  if (user.role !== 'ADMIN') throw new ApiError('FORBIDDEN', 'Only Mrs. Elliott can do that.');
  return user;
}

/** Vienne, or the student's own (active) parent. */
export async function requireStudentAccess(studentId: string) {
  const user = await requireActive();
  if (user.role === 'ADMIN') return user;
  const student = await db.student.findUnique({ where: { id: studentId }, select: { parentId: true } });
  if (student?.parentId !== user.id) throw new ApiError('FORBIDDEN', 'You don’t have access to this student.');
  return user;
}

/** Vienne, the student's own (active) parent, or that child's own sign-in. */
export async function requireLearnerAccess(studentId: string) {
  const user = await requireLearner();
  if (user.role === 'ADMIN') return user;
  const student = await db.student.findUnique({ where: { id: studentId }, select: { parentId: true, loginId: true } });
  const own = user.role === 'STUDENT' ? student?.loginId : student?.parentId;
  if (own !== user.id) throw new ApiError('FORBIDDEN', 'You don’t have access to this student.');
  return user;
}

/** Vienne herself, even while she's in a family's account (accounts.closeAccount). */
export async function requireRealAdmin() {
  const user = settled(await requireReal());
  if (user.role !== 'ADMIN') throw new ApiError('FORBIDDEN', 'Only Mrs. Elliott can do that.');
  return user;
}

/** For what belongs to the person holding the device (a password, this phone's alerts): not while Vienne is in their account. */
export async function refuseWhileActing() {
  const user = await requireReal();
  if (await actingAs(user)) throw new ApiError('FORBIDDEN', 'You’re in a family’s account. Go back to your own to do this.');
}

/** Vienne is looking at this account, not the person it belongs to: reading for them mustn't mark things as read. */
export async function isActing() {
  return !!(await actingAs(await requireReal()));
}
