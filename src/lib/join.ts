import 'server-only';
import { hashLink } from './codes';
import { db, type Tx } from './db';
import { notifyAdmins } from './notify';
import { ApiError } from './result';
import { loadSettings, schoolYearOf } from './settings';

/**
 * Invite links (2026-12-01): what /join/<token> and the invite functions share. Deliberately NOT in a
 * 'use server' file: every export of one is a public endpoint, and these take a user id they trust.
 */

export const LINK_GONE = 'This invite link has expired or was already used. Ask Mrs. Elliott for a new one.';
const MATH = 'sub_math';

/** A child on an invite. `studentId` is set on the child the invite created (S23b). */
export type Planned = { firstName: string; lastName?: string; grade: number; school?: string | null; studentId?: string };

type InviteState = { revokedAt: Date | null; usedAt: Date | null; expiresAt: Date };
export const inviteStatus = (inv: InviteState, now = new Date()) =>
  inv.revokedAt ? 'REVOKED' : inv.usedAt ? 'USED' : inv.expiresAt < now ? 'EXPIRED' : 'ACTIVE';

/** A link's token is 32 base64url characters; anything else can't be one, so it isn't looked up. */
const TOKEN = /^[A-Za-z0-9_-]{16,64}$/;

/**
 * What the join page may show about a link: the parent's name and email (to prefill), the children's first
 * names, and whether it still works. Nothing else (no last names, schools, hashes or ids). Null when no
 * invite has this link.
 */
export async function findJoinInvite(token: string) {
  if (!TOKEN.test(token)) return null;
  const inv = await db.invite.findUnique({ where: { linkHash: hashLink(token) } });
  if (!inv) return null;
  return {
    parentName: inv.parentName,
    parentEmail: inv.parentEmail,
    children: (inv.plannedStudents as Planned[]).map((p) => p.firstName),
    status: inviteStatus(inv),
  };
}

/**
 * Claims an invite for a parent inside the caller's transaction, by its link or its code. Atomic: only an
 * unused, uncancelled, unexpired invite is claimed, so two people can't use it at once. Creates the planned
 * children unless the parent already has some (one who signed up without a link and added their own keeps
 * theirs, with no duplicates). The parent becomes ACTIVE and gets a conversation with Mrs. Elliott.
 * Returns the number of children added, or null when the invite couldn't be claimed.
 */
export async function claimInTx(tx: Tx, inv: { id: string; plannedStudents: unknown }, userId: string, now: Date, timezone: string): Promise<number | null> {
  const claimed = await tx.invite.updateMany({ where: { id: inv.id, usedAt: null, revokedAt: null, expiresAt: { gt: now } }, data: { usedAt: now, usedById: userId } });
  if (claimed.count !== 1) return null;
  const planned = inv.plannedStudents as Planned[];
  let added = 0;
  if ((await tx.student.count({ where: { parentId: userId } })) === 0) {
    // Each planned entry keeps the id of the child it became, so deleting that child finds it by id (S23b).
    const made: Planned[] = [];
    for (const p of planned) {
      const child = await tx.student.create({
        data: {
          parentId: userId,
          firstName: p.firstName,
          lastName: p.lastName ?? '',
          grade: p.grade,
          school: p.school || null,
          schoolYear: schoolYearOf(now, timezone),
          subjects: { create: [{ subjectId: MATH }] },
        },
        select: { id: true },
      });
      made.push({ ...p, studentId: child.id });
    }
    await tx.invite.update({ where: { id: inv.id }, data: { plannedStudents: made } });
    added = made.length;
  }
  await tx.user.update({ where: { id: userId }, data: { status: 'ACTIVE', redeemFailures: 0, redeemLockedUntil: null } });
  await tx.conversation.upsert({ where: { parentId: userId }, create: { parentId: userId, lastMessageAt: now, adminLastReadAt: now, parentLastReadAt: now }, update: {} });
  return added;
}

/** S30: the alert is linked only to the family, so it names no child (deleting one leaves it). It counts them. */
export const childrenAdded = (n: number) => (n ? `${n} ${n === 1 ? 'child' : 'children'} added.` : 'Their children were already on the account.');

/**
 * A signed-in parent joins with a link: claims it, then tells Mrs. Elliott. The caller has checked who is
 * signed in; this checks again on the locked row (a parent, not paused). Throws INVALID_CODE (LINK_GONE) for
 * a link that's unknown, used, cancelled, replaced or expired.
 */
export async function claimLinkForUser(token: string, userId: string) {
  if (!TOKEN.test(token)) throw new ApiError('INVALID_CODE', LINK_GONE);
  const inv = await db.invite.findUnique({ where: { linkHash: hashLink(token) } });
  if (!inv || inviteStatus(inv) !== 'ACTIVE') throw new ApiError('INVALID_CODE', LINK_GONE);
  const { timezone } = await loadSettings();
  const now = new Date();
  const { name, added } = await db.$transaction(async (tx) => {
    // The parent's row is locked, so two taps at once (or a link and a child added at once) can't race.
    await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${userId} FOR UPDATE`;
    const user = await tx.user.findUniqueOrThrow({ where: { id: userId }, select: { name: true, role: true, status: true } });
    if (user.role !== 'PARENT') throw new ApiError('FORBIDDEN', 'Invite links are for families.');
    if (user.status === 'PAUSED') throw new ApiError('FORBIDDEN', 'Your account is paused. Message Mrs. Elliott to turn it back on.');
    const n = await claimInTx(tx, inv, userId, now, timezone);
    if (n === null) throw new ApiError('INVALID_CODE', LINK_GONE);
    return { name: user.name, added: n };
  });
  await notifyAdmins({ type: 'INVITE_REDEEMED', title: `${name} joined`, body: `Invite link used. ${childrenAdded(added)}`, href: '/admin/families', about: inv.id, parentId: userId });
  return { status: 'ACTIVE' as const, added };
}
