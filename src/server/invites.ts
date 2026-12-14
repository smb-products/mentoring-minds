'use server';
/**
 * server/invites — single-use family invites. Since 2026-12-01 each one is a link (/join/<token>) Vienne emails
 * or texts; the typed code still works for invites made before. Only peppered hashes of the code and the link
 * are stored; the plain ones are returned once, to Vienne, when they're made.
 * Contract: tests/contract/mock/server/invites.js (the frozen mock)
 */
import { z } from 'zod';
import { db } from '@/lib/db';
import { requireAdmin, requireUser } from '@/lib/guards';
import { action, ApiError, found, need, query } from '@/lib/result';
import { grade, id, optText, parse, text } from '@/lib/validate';
import { codeHint, hashCode, hashLink, makeCode, makeLinkToken } from '@/lib/codes';
import { emailEnabled, inviteEmail, sendEmail } from '@/lib/email';
import { childrenAdded, claimInTx, claimLinkForUser, inviteStatus, LINK_GONE, type Planned } from '@/lib/join';
import { notifyAdmins } from '@/lib/notify';
import { siteOrigin } from '@/lib/origin';
import { loadSettings } from '@/lib/settings';

const VALID_DAYS = 14;
const MAX_FAILURES = 10;
const LOCK_MS = 60 * 60 * 1000;
/**
 * Codes are short (32^4), so wrong codes are also counted across all accounts: more
 * than this many in the last hour pauses code entry for everyone until it drops.
 */
const GLOBAL_REDEEM_FAILURES_PER_HOUR = 30;
const GLOBAL_WINDOW_MS = 60 * 60 * 1000;
const GLOBAL_LOCKED = 'Too many tries right now. Try again in an hour, or ask Mrs. Elliott to check the code.';
const ACCOUNT_LOCKED = 'Too many tries. Wait an hour, or ask Mrs. Elliott to check the code.';
const REDEEM_LIMIT_ALERT = 'INVITE_GUESSING';
const EMAIL_FAILED = 'The email didn’t send. Try again, or use Text it or Copy link.';

const statusOf = inviteStatus;

const publicInvite = <T extends { codeHash: string; linkHash?: string | null; revokedAt: Date | null; usedAt: Date | null; expiresAt: Date }>({ codeHash: _secret, linkHash: _link, ...inv }: T) => ({
  ...inv,
  status: statusOf({ ...inv }),
});

/** A new link for an invite: the plain token (returned once) and its hash (stored). */
async function newLink() {
  const token = makeLinkToken();
  return { link: `${await siteOrigin()}/join/${token}`, linkHash: hashLink(token) };
}

/** A phone number for "Text it": digits, spaces and + ( ) - . only, 7 to 15 digits. */
const phone = z
  .union([z.string().trim().max(30, 'Check the mobile number'), z.null()])
  .optional()
  .transform((v) => (v ? v : null))
  .refine((v) => v === null || (/^[+\d\s().-]+$/.test(v) && (v.match(/\d/g)?.length ?? 0) >= 7 && (v.match(/\d/g)?.length ?? 0) <= 15), 'Check the mobile number');

export const listInvites = query(async () => {
  await requireAdmin();
  const rows = await db.invite.findMany({ orderBy: { createdAt: 'desc' }, include: { usedBy: { select: { id: true, name: true } } } });
  return rows.map(({ usedBy, ...inv }) => ({ ...publicInvite(inv), usedBy: usedBy ?? null }));
});

const plannedSchema = z
  .array(z.object({ firstName: text(40).min(1, 'Each child needs a first name'), lastName: z.string().trim().max(40).optional(), grade, school: optText(120).optional() }))
  .min(1, 'Add at least one child')
  .max(8);

/**
 * Returns the plain code and the link ONCE. Only their hashes are stored. `canEmail` says whether Email it
 * can send from the app (Resend is set up and the invite has an email); otherwise it opens a mailto.
 */
export const createInvite = action(async (input: { parentName: string; parentEmail?: string | null; parentPhone?: string | null; plannedStudents: Planned[] }) => {
  await requireAdmin();
  const v = parse(
    z.object({
      parentName: text(80).min(1, 'Add the parent’s name'),
      parentEmail: z.union([z.email('Check the email address'), z.literal(''), z.null()]).optional(),
      parentPhone: phone,
      plannedStudents: plannedSchema,
    }),
    input,
  );
  const code = makeCode();
  const { link, linkHash } = await newLink();
  const invite = await db.invite.create({
    data: {
      codeHash: hashCode(code),
      codeHint: codeHint(code),
      linkHash,
      parentName: v.parentName,
      parentEmail: v.parentEmail || null,
      parentPhone: v.parentPhone,
      plannedStudents: v.plannedStudents,
      expiresAt: new Date(Date.now() + VALID_DAYS * 86400000),
    },
  });
  return { invite: publicInvite(invite), code, link, canEmail: emailEnabled() && !!invite.parentEmail };
});

export const revokeInvite = action(async (input: { inviteId: string }) => {
  await requireAdmin();
  const { inviteId } = parse(z.object({ inviteId: id }), input);
  const inv = found(await db.invite.findUnique({ where: { id: inviteId } }), 'Invite');
  need(!inv.usedAt, 'This code was already used');
  await db.invite.update({ where: { id: inviteId }, data: { revokedAt: new Date() } });
  return null;
});

/** Undo for revokeInvite. */
export const restoreInvite = action(async (input: { inviteId: string }) => {
  await requireAdmin();
  const { inviteId } = parse(z.object({ inviteId: id }), input);
  found(await db.invite.findUnique({ where: { id: inviteId } }), 'Invite');
  await db.invite.update({ where: { id: inviteId }, data: { revokedAt: null } });
  return null;
});

/** Replaces the link and the code (the old ones stop working) and gives them 14 more days. */
export const regenerateInvite = action(async (input: { inviteId: string }) => {
  await requireAdmin();
  const { inviteId } = parse(z.object({ inviteId: id }), input);
  const inv = found(await db.invite.findUnique({ where: { id: inviteId } }), 'Invite');
  need(!inv.usedAt, 'This invite was already used');
  const code = makeCode();
  const { link, linkHash } = await newLink();
  const expiresAt = new Date(Date.now() + VALID_DAYS * 86400000);
  await db.invite.update({ where: { id: inviteId }, data: { codeHash: hashCode(code), codeHint: codeHint(code), linkHash, expiresAt, revokedAt: null } });
  return { code, link, expiresAt, canEmail: emailEnabled() && !!inv.parentEmail };
});

/**
 * Email it, when Resend is set up (docs/DEPLOY.md → 3b): sends the link Vienne was just shown to the invite's
 * email. The link must be this invite's current one (its token hashes to the stored linkHash), so this can't
 * send any other address or text.
 */
export const emailInvite = action(async (input: { inviteId: string; link: string }) => {
  await requireAdmin();
  const v = parse(z.object({ inviteId: id, link: z.string().trim().min(1, 'Something’s missing').max(300) }), input);
  const inv = found(await db.invite.findUnique({ where: { id: v.inviteId } }), 'Invite');
  need(statusOf(inv) === 'ACTIVE', 'This invite can’t be used anymore. Send a new link.');
  need(!!inv.parentEmail, 'This invite has no email. Use Text it or Copy link.');
  const token = v.link.match(/\/join\/([A-Za-z0-9_-]+)$/)?.[1];
  need(!!token && !!inv.linkHash && hashLink(token) === inv.linkHash, 'That isn’t this invite’s link. Send a new link.');
  need(emailEnabled(), 'Email isn’t set up. Use Text it or Copy link.');
  const settings = await loadSettings();
  const planned = inv.plannedStudents as Planned[];
  const mail = inviteEmail({ parentName: inv.parentName, children: planned.map((p) => p.firstName), link: `${await siteOrigin()}/join/${token}`, expiresAt: inv.expiresAt, timeZone: settings.timezone });
  try {
    await sendEmail({ to: inv.parentEmail!, ...mail });
  } catch (e) {
    console.error('emailInvite: the invite email didn’t send', e instanceof Error ? e.message : e);
    throw new ApiError('SERVER', EMAIL_FAILED);
  }
  return { sent: true as const };
});

/** A signed-in parent opens an invite link: the account becomes ACTIVE with the invite's children. */
export const joinWithLink = action(async (input: { token: string }) => {
  const user = await requireUser();
  const { token } = parse(z.object({ token: z.string().trim().min(1, LINK_GONE).max(100, LINK_GONE) }), input);
  need(user.role === 'PARENT', 'Invite links are for families.', 'FORBIDDEN');
  need(user.status !== 'PAUSED', 'Your account is paused. Message Mrs. Elliott to turn it back on.', 'FORBIDDEN');
  return claimLinkForUser(token, user.id);
});

/**
 * A parent enters a code: the account becomes ACTIVE and the planned children are
 * created. 10 wrong codes lock code entry for an hour (codes are short).
 */
export const redeemInvite = action(async (input: { code: string }) => {
  const user = await requireUser();
  const { code } = parse(z.object({ code: z.string().trim().min(4, 'Enter the code from Mrs. Elliott').max(20) }), input);
  need(user.role === 'PARENT', 'Invite codes are for families');
  // A code must not undo Vienne pausing an account.
  need(user.status !== 'PAUSED', 'Your account is paused. Message Mrs. Elliott to turn it back on.', 'FORBIDDEN');
  const now = new Date();
  const hourAgo = new Date(now.getTime() - GLOBAL_WINDOW_MS);
  // Locked refusals add no RedeemFailure row, so a locked account can't keep the global count up.
  if ((await db.redeemFailure.count({ where: { at: { gt: hourAgo } } })) > GLOBAL_REDEEM_FAILURES_PER_HOUR) throw new ApiError('LOCKED', GLOBAL_LOCKED);
  if (user.redeemLockedUntil && user.redeemLockedUntil > now) throw new ApiError('LOCKED', ACCOUNT_LOCKED);

  const inv = await db.invite.findUnique({ where: { codeHash: hashCode(code) } });
  if (!inv || statusOf(inv, now) !== 'ACTIVE') {
    const alert = await db.$transaction(async (tx) => {
      // One redeem at a time, so exactly one of them is the one that reaches a limit.
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(7300530001)`;
      const recent = await tx.redeemFailure.count({ where: { at: { gt: hourAgo } } });
      if (recent > GLOBAL_REDEEM_FAILURES_PER_HOUR) return 'LOCKED' as const;
      // Read the account again under the lock: parallel tries must not count from the same old value.
      const fresh = await tx.user.findUniqueOrThrow({ where: { id: user.id }, select: { redeemFailures: true, redeemLockedUntil: true } });
      if (fresh.redeemLockedUntil && fresh.redeemLockedUntil > now) return 'ACCOUNT_LOCKED' as const;
      const failures = fresh.redeemFailures + 1;
      await tx.redeemFailure.create({ data: { userId: user.id, at: now } });
      await tx.user.update({
        where: { id: user.id },
        data: failures >= MAX_FAILURES ? { redeemFailures: 0, redeemLockedUntil: new Date(now.getTime() + LOCK_MS) } : { redeemFailures: failures },
      });
      if (recent + 1 <= GLOBAL_REDEEM_FAILURES_PER_HOUR) return false;
      // The limit was just reached: tell Vienne, unless she was already told this hour.
      return (await tx.notification.count({ where: { type: REDEEM_LIMIT_ALERT, createdAt: { gt: hourAgo } } })) === 0;
    });
    if (alert === 'LOCKED') throw new ApiError('LOCKED', GLOBAL_LOCKED);
    if (alert === 'ACCOUNT_LOCKED') throw new ApiError('LOCKED', ACCOUNT_LOCKED);
    if (alert) {
      await notifyAdmins({
        type: REDEEM_LIMIT_ALERT,
        title: 'Invite codes paused for an hour',
        body: `More than ${GLOBAL_REDEEM_FAILURES_PER_HOUR} wrong invite codes were tried in the last hour, so code entry is paused for everyone. If a family is waiting, check their code or make a new one.`,
        href: '/admin/families',
      });
    }
    throw new ApiError('INVALID_CODE', 'That code isn’t valid. Check it with Mrs. Elliott.');
  }

  const settings = await loadSettings();
  const added = await db.$transaction(async (tx) => {
    // Same lock as the failure path, so the limits are checked against the latest count before the code is claimed.
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(7300530001)`;
    if ((await tx.redeemFailure.count({ where: { at: { gt: hourAgo } } })) > GLOBAL_REDEEM_FAILURES_PER_HOUR) throw new ApiError('LOCKED', GLOBAL_LOCKED);
    const fresh = await tx.user.findUniqueOrThrow({ where: { id: user.id }, select: { redeemLockedUntil: true } });
    if (fresh.redeemLockedUntil && fresh.redeemLockedUntil > now) throw new ApiError('LOCKED', ACCOUNT_LOCKED);
    // Claim the code atomically (lib/join.ts), so two people can't use it at once.
    const n = await claimInTx(tx, inv, user.id, now, settings.timezone);
    if (n === null) throw new ApiError('INVALID_CODE', 'That code isn’t valid. Check it with Mrs. Elliott.');
    return n;
  });
  // S30: this alert is linked only to the family, so it names no child (deleting one child leaves it). It counts them.
  await notifyAdmins({ type: 'INVITE_REDEEMED', title: `${user.name} joined`, body: `Invite code used. ${childrenAdded(added)}`, href: '/admin/families', about: inv.id, parentId: user.id });
  return { status: 'ACTIVE' as const };
});
