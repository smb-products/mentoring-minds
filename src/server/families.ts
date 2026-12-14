'use server';
/**
 * server/families — parents, their children, account status.
 * Contract: tests/contract/mock/server/families.js (the frozen mock)
 */
import { randomBytes } from 'node:crypto';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { signIn } from '@/lib/auth';
import { MAX_EMAIL, MAX_PASSWORD } from '@/lib/auth-rules';
import { db, type Tx } from '@/lib/db';
import { dropUnusedFiles, fileIdsOf } from '@/lib/files';
import { removeObject } from '@/lib/storage';
import { refuseWhileActing, requireAdmin, requireAnyone, requireSignedIn, requireStudentAccess, requireUser } from '@/lib/guards';
import { ApiError, action, found, need, query } from '@/lib/result';
import { grade, id, ids, optText, parse, text } from '@/lib/validate';
import { reportDTO, reportInclude, sessionDTO, sessionForParent, sessionInclude, studentDTO, studentInclude, submissionDTOs, submissionInclude, userSummary } from '@/lib/dto';
import { bookResultsFor } from '@/lib/book-results';
import { loadSettings, schoolYearOf } from '@/lib/settings';
import { notify, notifyAdmins } from '@/lib/notify';

const MATH = 'sub_math';
const resultOrder = (r: { schoolYear: string; window: string }) => `${r.schoolYear}${r.window}`;
const newest = <T extends { schoolYear: string; window: string }>(rows: T[]) => [...rows].sort((a, b) => resultOrder(b).localeCompare(resultOrder(a)))[0] ?? null;

export const listFamilies = query(async (input: { status?: 'PREVIEW' | 'ACTIVE' | 'PAUSED' } = {}) => {
  await requireAdmin();
  const { status } = parse(z.object({ status: z.enum(['PREVIEW', 'ACTIVE', 'PAUSED']).optional() }), input);
  const now = new Date();
  const [parents, bookGrades] = await Promise.all([
    db.user.findMany({
      where: { role: 'PARENT', ...(status && { status }) },
      include: {
        students: { where: { status: { not: 'ARCHIVED' } }, include: { ...studentInclude, fastResults: { where: { level: { not: null } }, select: { schoolYear: true, window: true, level: true } } } },
        conversation: { select: { id: true } },
      },
      orderBy: { name: 'asc' },
    }),
    db.book.findMany({ select: { grade: true } }).then((b) => new Set(b.map((x) => x.grade))),
  ]);
  const studentIds = parents.flatMap((p) => p.students.map((s) => s.id));
  const [upcoming, completed] = await Promise.all([
    db.session.findMany({ where: { studentId: { in: studentIds }, status: 'CONFIRMED', startsAt: { gt: now } }, include: sessionInclude, orderBy: { startsAt: 'asc' } }),
    db.session.findMany({ where: { studentId: { in: studentIds }, status: 'COMPLETED' }, select: { studentId: true, startsAt: true }, orderBy: { startsAt: 'desc' } }),
  ]);

  return parents.map((parent) => {
    const kids = new Set(parent.students.map((s) => s.id));
    const done = completed.filter((x) => kids.has(x.studentId));
    const next = upcoming.find((x) => kids.has(x.studentId));
    return {
      ...userSummary(parent)!,
      createdAt: parent.createdAt,
      students: parent.students.map(({ fastResults, ...s }) => ({
        ...studentDTO(s, { admin: true }),
        hasBook: bookGrades.has(s.grade) ? !!s.hasBookAt : null,
        latestLevel: newest(fastResults)?.level ?? null,
      })),
      nextSession: next ? sessionDTO(next) : null,
      lastSessionAt: done[0]?.startsAt ?? null,
      completedSessions: done.length,
      conversationId: parent.conversation?.id ?? null,
    };
  });
});

export const getFamily = query(async (input: { parentId: string }) => {
  const user = await requireUser();
  const { parentId } = parse(z.object({ parentId: id }), input);
  const admin = user.role === 'ADMIN';
  if (!admin) need(user.id === parentId, 'That family isn’t on your account.', 'FORBIDDEN');
  const parent = found(await db.user.findFirst({ where: { id: parentId, role: 'PARENT' } }), 'Family');
  const now = new Date();
  const [students, bookGrades, settings] = await Promise.all([
    db.student.findMany({ where: { parentId, status: { not: 'ARCHIVED' } }, include: studentInclude, orderBy: { createdAt: 'asc' } }),
    db.book.findMany({ select: { grade: true } }).then((b) => new Set(b.map((x) => x.grade))),
    loadSettings(),
  ]);
  const ids = students.map((s) => s.id);
  const [sessions, reports, conversation, recent, stars, redo, results] = await Promise.all([
    db.session.findMany({ where: { studentId: { in: ids } }, include: sessionInclude, orderBy: { startsAt: 'desc' } }),
    admin ? db.progressReport.findMany({ where: { studentId: { in: ids } }, include: reportInclude }) : Promise.resolve([]),
    db.conversation.findUnique({ where: { parentId }, select: { id: true } }),
    db.submission.findMany({ where: { studentId: { in: ids }, submittedAt: { not: null } }, include: submissionInclude, orderBy: { submittedAt: 'desc' }, take: 8 }),
    db.submission.groupBy({ by: ['studentId'], where: { studentId: { in: ids } }, _sum: { stars: true } }),
    db.redoItem.groupBy({ by: ['studentId'], where: { studentId: { in: ids }, clearedAt: null }, _count: true }),
    db.fastResult.findMany({ where: { studentId: { in: ids } } }),
  ]);

  const studentDTOs = await Promise.all(
    students.map(async (s) => {
      const mine = sessions.filter((x) => x.studentId === s.id);
      const next = mine.filter((x) => x.status === 'CONFIRMED' && x.startsAt > now).sort((a, b) => +a.startsAt - +b.startsAt)[0];
      return {
        ...studentDTO(s, { admin }),
        stats: {
          completedSessions: mine.filter((x) => x.status === 'COMPLETED').length,
          stars: stars.find((x) => x.studentId === s.id)?._sum.stars ?? 0,
          nextSessionAt: next?.startsAt ?? null,
          redoCount: redo.find((x) => x.studentId === s.id)?._count ?? 0,
        },
        hasBook: bookGrades.has(s.grade) ? !!s.hasBookAt : null,
        latestResult: newest(results.filter((r) => r.studentId === s.id)),
        bookAreas: await bookResultsFor(s),
      };
    }),
  );

  return {
    parent: { ...userSummary(parent)!, createdAt: parent.createdAt },
    students: studentDTOs,
    // A family that isn't ACTIVE (PAUSED, PREVIEW) still sees its sessions, never the video link (as in listSessions).
    sessions: sessions.map((x) => {
      if (admin) return sessionDTO(x);
      const dto = sessionForParent(x, settings, now);
      return user.status === 'ACTIVE' ? dto : { ...dto, meetingUrl: null };
    }),
    reports: reports.map(reportDTO),
    recentWork: await submissionDTOs(recent),
    conversationId: conversation?.id ?? null,
  };
});

const parentRow = async (parentId: string) => found(await db.user.findFirst({ where: { id: parentId, role: 'PARENT' } }), 'Parent');

const EMAIL_TAKEN = 'Another account already uses that email.';
const parentEmail = z
  .string('Check the email address')
  .trim()
  .toLowerCase() // sign-in looks emails up lowercased (findLogin)
  .max(MAX_EMAIL, `Keep the email address under ${MAX_EMAIL} characters`)
  .pipe(z.email('Check the email address'));

/**
 * Vienne edits a parent's name, phone or email (S41). A new email is unproven, so it isn't verified, and the
 * parent's Google sign-ins go with the old address: whoever owns the new one can link Google to it later
 * (secureLinkedAccount). The password and open sessions stay.
 */
export const updateParent = action(async (input: { parentId: string; name?: string; email?: string; phone?: string | null }) => {
  await requireAdmin();
  const v = parse(z.object({ parentId: id, name: text(80).min(1, 'Enter a name').optional(), email: parentEmail.optional(), phone: optText(30).optional() }), input);
  const parent = await parentRow(v.parentId);
  const data = { ...(v.name && { name: v.name }), ...(v.phone !== undefined && { phone: v.phone }) };
  const email = v.email !== undefined && v.email !== parent.email?.toLowerCase() ? v.email : undefined;
  if (!email) return userSummary(await db.user.update({ where: { id: v.parentId }, data }));
  // ILIKE treats _ and % as wildcards: compare the candidates exactly (S41 reopen, 2026-12-13). email is lowercased.
  const lookAlikes = await db.user.findMany({ where: { email: { equals: email, mode: 'insensitive' }, id: { not: v.parentId } }, select: { email: true } });
  if (lookAlikes.some((u) => u.email?.toLowerCase() === email)) {
    throw new ApiError('CONFLICT', EMAIL_TAKEN);
  }
  try {
    const p = await db.$transaction(async (tx) => {
      const updated = await tx.user.update({ where: { id: v.parentId }, data: { ...data, email, emailVerified: null } });
      await tx.account.deleteMany({ where: { userId: v.parentId } });
      return updated;
    });
    return userSummary(p);
  } catch (e) {
    // Two saves at once giving the same new email: the unique index keeps one, the other is told why.
    if ((e as { code?: string } | null)?.code === 'P2002') throw new ApiError('CONFLICT', EMAIL_TAKEN);
    throw e;
  }
});

export const setParentStatus = action(async (input: { parentId: string; status: 'ACTIVE' | 'PAUSED' | 'PREVIEW' }) => {
  await requireAdmin();
  const v = parse(z.object({ parentId: id, status: z.enum(['ACTIVE', 'PAUSED', 'PREVIEW'], 'Unknown status') }), input);
  await parentRow(v.parentId);
  const now = new Date();
  // Approving a family (PREVIEW → ACTIVE, 2026-12-01) also opens their conversation and tells them, once: only
  // the update that moves the row out of PREVIEW does it, so a second tap doesn't notify again.
  const approved = v.status === 'ACTIVE' && (await db.user.updateMany({ where: { id: v.parentId, status: 'PREVIEW' }, data: { status: 'ACTIVE' } })).count === 1;
  if (approved) {
    await db.conversation.upsert({ where: { parentId: v.parentId }, create: { parentId: v.parentId, lastMessageAt: now, adminLastReadAt: now, parentLastReadAt: now }, update: {} });
    await notify({
      userId: v.parentId,
      audience: 'PARENT',
      type: 'ACCOUNT_APPROVED',
      title: 'You’re all set',
      body: 'Mrs. Elliott approved your account. Welcome to Mentoring Minds!',
      href: '/parent/home',
      about: v.parentId,
      parentId: v.parentId,
    });
  }
  return userSummary(await db.user.update({ where: { id: v.parentId }, data: { status: v.status } }));
});

/** Returns a one-time temporary password for Vienne to pass on (no email is sent). */
export const resetParentPassword = action(async (input: { parentId: string }) => {
  await requireAdmin();
  const { parentId } = parse(z.object({ parentId: id }), input);
  await parentRow(parentId);
  const temporaryPassword = `mm-${randomBytes(3).toString('hex')}-${randomBytes(3).toString('hex')}`;
  await db.user.update({ where: { id: parentId }, data: { passwordHash: await bcrypt.hash(temporaryPassword, 12), failedLogins: 0, lockedUntil: null, mustChangePassword: true, sessionVersion: { increment: 1 } } });
  return { temporaryPassword };
});

export const addStudent = action(async (input: { parentId: string; firstName: string; lastName?: string; grade: number; school?: string; goals?: string }) => {
  await requireAdmin();
  const v = parse(
    z.object({ parentId: id, firstName: text(40).min(1, 'First name is required'), lastName: optText(40), grade, school: optText(120), goals: optText(1000) }),
    input,
  );
  await parentRow(v.parentId);
  const settings = await loadSettings();
  const student = await db.student.create({
    data: {
      parentId: v.parentId,
      firstName: v.firstName,
      lastName: v.lastName ?? '',
      grade: v.grade,
      school: v.school,
      goals: v.goals,
      schoolYear: schoolYearOf(new Date(), settings.timezone),
      subjects: { create: [{ subjectId: MATH }] },
    },
    include: studentInclude,
  });
  return studentDTO(student, { admin: true });
});

/** S36: children a parent can add at sign-up. More later goes through Vienne (addStudent). */
const MAX_CHILDREN_AT_SIGNUP = 6;
/** Control characters (S32): refused in a child's name. */
const CONTROL = /[\u0000-\u001f\u007f]/;
const childrenSchema = z.object({
  children: z
    .array(
      z.object({
        firstName: z
          .string('Add your child’s first name')
          .refine((v) => !CONTROL.test(v), 'Your child’s first name can’t have line breaks or hidden characters')
          .trim()
          .min(1, 'Add your child’s first name')
          .max(40, 'Keep your child’s first name under 40 characters'),
        grade: z.number('Choose your child’s grade').int('Choose a grade from K to 7').min(0, 'Choose a grade from K to 7').max(7, 'Choose a grade from K to 7'),
      }),
      'Add at least one child',
    )
    .min(1, 'Add at least one child')
    .max(MAX_CHILDREN_AT_SIGNUP, `You can add up to ${MAX_CHILDREN_AT_SIGNUP} children here. Message Mrs. Elliott to add more.`),
});

/**
 * S36, open sign-up: a parent with no children yet adds them (one who signed up without an invite link).
 * Each becomes a student on this parent, as an invite does for its planned children. The account stays
 * PREVIEW until Vienne approves it (setParentStatus, 2026-12-01). A parent who already has children is
 * refused: more go through Vienne.
 */
export const addMyChildren = action(async (input: { children: { firstName: string; grade: number }[] }) => {
  const user = await requireUser();
  const v = parse(childrenSchema, input);
  need(user.role === 'PARENT', 'Adding children here is for families.', 'FORBIDDEN');
  need(user.status !== 'PAUSED', 'Your account is paused. Message Mrs. Elliott to turn it back on.', 'FORBIDDEN');
  const settings = await loadSettings();
  const now = new Date();
  const students = await db.$transaction(async (tx) => {
    // The parent's row is locked, so two taps at once can't both find no children.
    await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${user.id} FOR UPDATE`;
    if ((await tx.student.count({ where: { parentId: user.id } })) > 0) throw new ApiError('CONFLICT', 'Your children are already on your account. Message Mrs. Elliott to add another.');
    const made = [];
    for (const c of v.children) {
      made.push(
        await tx.student.create({
          data: { parentId: user.id, firstName: c.firstName, lastName: '', grade: c.grade, schoolYear: schoolYearOf(now, settings.timezone), subjects: { create: [{ subjectId: MATH }] } },
          include: studentInclude,
        }),
      );
    }
    await tx.conversation.upsert({ where: { parentId: user.id }, create: { parentId: user.id, lastMessageAt: now, adminLastReadAt: now, parentLastReadAt: now }, update: {} });
    return made;
  });
  // S30's rule: linked only to the family, so it names no child (deleting one leaves it). It counts them.
  const n = students.length;
  await notifyAdmins({
    type: 'FAMILY_JOINED',
    title: `${user.name} is waiting for your approval`,
    body: `${n} ${n === 1 ? 'child' : 'children'} added. They signed up without an invite link. Approve them on their family page.`,
    href: `/admin/families/${user.id}`,
    about: user.id,
    parentId: user.id,
  });
  return { students: students.map((s) => studentDTO(s, { admin: false })) };
});

const ADMIN_FIELDS = ['firstName', 'lastName', 'grade', 'school', 'goals', 'adminNotes', 'status'] as const;
const PARENT_FIELDS = ['goals', 'school'] as const;

export const updateStudent = action(async (input: { studentId: string; subjectIds?: string[]; [k: string]: unknown }) => {
  const v = parse(
    z
      .object({
        studentId: id,
        subjectIds: ids.optional(),
        firstName: text(40).min(1, 'First name is required').optional(),
        lastName: text(40).optional(),
        grade: grade.optional(),
        school: optText(120).optional(),
        goals: optText(1000).optional(),
        adminNotes: optText(4000).optional(),
        status: z.enum(['ACTIVE', 'PAUSED', 'ARCHIVED']).optional(),
      })
      .strict(),
    input,
  );
  const user = await requireStudentAccess(v.studentId);
  const admin = user.role === 'ADMIN';
  const { studentId, subjectIds, ...patch } = v;
  const allowed: readonly string[] = admin ? ADMIN_FIELDS : PARENT_FIELDS;
  Object.keys(patch).forEach((k) => need(allowed.includes(k), `You can’t change ${k}`, 'FORBIDDEN'));
  if (subjectIds) need(admin, 'You can’t change subjects', 'FORBIDDEN');
  const s = found(await db.student.findUnique({ where: { id: studentId } }), 'Student');
  const updated = await db.student.update({
    where: { id: studentId },
    data: {
      ...patch,
      // Moving up a grade means a new book: ask the family again.
      ...(patch.grade !== undefined && patch.grade !== s.grade && { hasBookAt: null }),
      ...(subjectIds && { subjects: { deleteMany: {}, create: subjectIds.map((subjectId) => ({ subjectId })) } }),
    },
    include: studentInclude,
  });
  return studentDTO(updated, { admin });
});

export const archiveStudent = action(async (input: { studentId: string }) => {
  await requireAdmin();
  const { studentId } = parse(z.object({ studentId: id }), input);
  const n = await db.student.updateMany({ where: { id: studentId }, data: { status: 'ARCHIVED' } });
  need(n.count, 'Student not found', 'NOT_FOUND');
  return null;
});

/* ── Delete on request (S23): admin only, asks twice on the family page ── */

/*
 * S23b: what to remove is found only through ids and foreign keys: the parent's user id, the child's
 * student id, Invite.usedById, the studentId redeemInvite stores on each planned entry, and an alert's
 * studentId / parentId link (set by the code that creates it). Never by a name or an email, so another
 * family whose names or address look alike is never touched. An alert with no link stays.
 */

/**
 * Every record about these children, in an order the foreign keys allow: sessions (notes cascade),
 * homework and answers, assignments only they had, reports
 * (ratings cascade), the alerts linked to them, then the child (FAST results, redo list, shares and
 * subjects cascade). Returns the ids of the files their work used, for dropUnusedFiles.
 */
async function removeChildren(tx: Tx, studentIds: string[]) {
  const subs = await tx.submission.findMany({ where: { studentId: { in: studentIds } }, select: { assignmentId: true, fileId: true, photos: true, draft: true, answers: true } });
  await tx.session.deleteMany({ where: { studentId: { in: studentIds } } });
  await tx.redoItem.deleteMany({ where: { studentId: { in: studentIds } } });
  await tx.submission.deleteMany({ where: { studentId: { in: studentIds } } });
  await tx.assignment.deleteMany({ where: { id: { in: [...new Set(subs.map((s) => s.assignmentId))] }, submissions: { none: {} } } });
  await tx.progressReport.deleteMany({ where: { studentId: { in: studentIds } } });
  await tx.notification.deleteMany({ where: { studentId: { in: studentIds } } });
  // A child's own sign-in goes with them. The files it uploaded become their parent's first, so the caller drops them.
  const files = fileIdsOf(subs);
  const kids = await tx.student.findMany({ where: { id: { in: studentIds }, loginId: { not: null } }, select: { loginId: true, parentId: true } });
  for (const k of kids) {
    const uploads = await tx.fileAsset.findMany({ where: { uploadedById: k.loginId! }, select: { id: true } });
    uploads.forEach((f) => files.add(f.id));
    await tx.fileAsset.updateMany({ where: { uploadedById: k.loginId! }, data: { uploadedById: k.parentId } });
  }
  await tx.student.deleteMany({ where: { id: { in: studentIds } } });
  await tx.user.deleteMany({ where: { id: { in: kids.map((k) => k.loginId!) }, role: 'STUDENT' } });
  return files;
}

const DELETE_TIMEOUT = { timeout: 30000, maxWait: 10000 };

/** Deletes a child and everything about them, and the stored files only they used. Can't be undone. */
export const deleteStudent = action(async (input: { studentId: string }) => {
  await requireAdmin();
  const { studentId } = parse(z.object({ studentId: id }), input);
  const student = found(await db.student.findUnique({ where: { id: studentId } }), 'Student');
  const keys = await db.$transaction(async (tx) => {
    const files = await removeChildren(tx, [student.id]);
    // The code their parent redeemed: the child comes off it by the id stored at redemption; the code
    // stays with its other children. Codes nobody redeemed aren't the family's, so they stay as they are.
    const code = await tx.invite.findUnique({ where: { usedById: student.parentId }, select: { id: true, plannedStudents: true } });
    const planned = Array.isArray(code?.plannedStudents) ? (code.plannedStudents as { studentId?: unknown }[]) : [];
    const rest = planned.filter((p) => p?.studentId !== student.id);
    if (code && rest.length !== planned.length) await tx.invite.update({ where: { id: code.id }, data: { plannedStudents: rest as object[] } });
    return dropUnusedFiles(tx, files);
  }, DELETE_TIMEOUT);
  for (const key of keys) await removeObject(key);
  return { deleted: true, files: keys.length };
});

/**
 * Deletes a parent's account and the whole family: every child (as deleteStudent), their thread
 * and messages, the code they redeemed (usedById), the alerts linked to them by id, push devices,
 * sign-in links, uploads, and the stored files only they used. Codes they never redeemed stay,
 * even ones sent to their email. Vienne's own account can't be deleted. Can't be undone.
 */
export const deleteFamily = action(async (input: { parentId: string }) => {
  const admin = await requireAdmin();
  const { parentId } = parse(z.object({ parentId: id }), input);
  const parent = found(await db.user.findUnique({ where: { id: parentId } }), 'Family');
  need(parent.role !== 'ADMIN', 'Mrs. Elliott’s own account can’t be deleted.', 'FORBIDDEN');
  const keys = await db.$transaction(async (tx) => {
    const students = await tx.student.findMany({ where: { parentId }, select: { id: true } });
    const files = await removeChildren(tx, students.map((s) => s.id));
    const uploads = await tx.fileAsset.findMany({ where: { uploadedById: parentId }, select: { id: true } });
    uploads.forEach((f) => files.add(f.id));

    // Their marks on anyone else's rows (the guards make these rare): kept, without the parent.
    await tx.session.updateMany({ where: { requestedById: parentId }, data: { requestedById: admin.id } });
    await tx.session.updateMany({ where: { cancelledById: parentId }, data: { cancelledById: null } });
    await tx.submission.updateMany({ where: { submittedById: parentId }, data: { submittedById: null } });
    await tx.fastResult.deleteMany({ where: { enteredById: parentId } });

    await tx.conversation.deleteMany({ where: { parentId } }); // messages cascade
    await tx.message.deleteMany({ where: { senderId: parentId } });
    await tx.invite.deleteMany({ where: { usedById: parentId } });
    await tx.notification.deleteMany({ where: { parentId } }); // their own alerts cascade with the account

    const keys = await dropUnusedFiles(tx, files);
    // An upload of theirs something else still uses stays, as Vienne's.
    await tx.fileAsset.updateMany({ where: { uploadedById: parentId }, data: { uploadedById: admin.id } });
    await tx.user.delete({ where: { id: parentId } }); // sign-in links, alerts, push devices and wrong-code rows cascade
    return keys;
  }, DELETE_TIMEOUT);
  for (const key of keys) await removeObject(key);
  return { deleted: true, files: keys.length };
});

/** Bigger text and buttons for the signed-in user (applied app-wide). */
/**
 * The signed-in person sets a new password. Needs the current one when there is one
 * (after a reset, that's the temporary password). Wrong current passwords count toward
 * the same 5-try lockout as sign-in. Google-only accounts can add a password this way.
 * requireSignedIn, not requireUser: this is how an account Vienne reset gets past requireUser's refusal (S21).
 */
export const changePassword = action(async (input: { currentPassword?: string; newPassword: string }) => {
  const user = await requireSignedIn();
  const v = parse(
    z.object({ currentPassword: z.string().max(MAX_PASSWORD).optional(), newPassword: z.string().min(8, 'Use at least 8 characters').max(MAX_PASSWORD, 'That password is too long') }),
    input,
  );
  await refuseWhileActing();
  const row = found(await db.user.findUnique({ where: { id: user.id } }), 'Account');
  if (row.passwordHash) {
    if (row.lockedUntil && row.lockedUntil > new Date()) throw new ApiError('LOCKED', 'Too many wrong passwords. Try again in 15 minutes.');
    if (!v.currentPassword || !(await bcrypt.compare(v.currentPassword, row.passwordHash))) {
      const failures = row.failedLogins + 1;
      await db.user.update({ where: { id: row.id }, data: failures >= 5 ? { failedLogins: 0, lockedUntil: new Date(Date.now() + 15 * 60000) } : { failedLogins: failures } });
      throw new ApiError('INVALID', 'Your current password isn’t right.');
    }
    need(v.currentPassword !== v.newPassword, 'Choose a password that’s different from the current one');
  }
  // Every other session (another phone, someone who knew the old password) is signed out…
  await db.user.update({
    where: { id: row.id },
    data: { passwordHash: await bcrypt.hash(v.newPassword, 12), mustChangePassword: false, failedLogins: 0, lockedUntil: null, sessionVersion: { increment: 1 } },
  });
  // …and this one gets a fresh session, so the person who just changed it stays signed in.
  try {
    await signIn('credentials', { email: row.email ?? row.username, password: v.newPassword, redirect: false });
  } catch {
    return { changed: true, signInAgain: true };
  }
  return { changed: true, signInAgain: false };
});

export const setTextSize = action(async (input: { textSize: 'NORMAL' | 'LARGE' | 'XLARGE' }) => {
  const user = await requireAnyone();
  const { textSize } = parse(z.object({ textSize: z.enum(['NORMAL', 'LARGE', 'XLARGE'], 'Choose a text size') }), input);
  await db.user.update({ where: { id: user.id }, data: { textSize } });
  return { textSize };
});
