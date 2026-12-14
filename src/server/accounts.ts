'use server';
/**
 * server/accounts — the sign-ins Vienne makes (Javaris, 2026-12-09): a parent's and each child's username and
 * password, and opening a family's account to do anything they can (lib/acting.ts).
 *
 * A password is made here, returned ONCE for her to pass on, and only its hash is kept: a forgotten one gets a new
 * one. A parent picks their own the first time they sign in; a child keeps theirs. A child's sign-in holds a username
 * and their name, and an email only when Mrs. Elliott adds one for their video-call invites (setStudentEmail).
 */
import { cookies } from 'next/headers';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { ACT_AS } from '@/lib/act-as';
import { actingAs, forgetAccount } from '@/lib/acting';
import { db, type Tx } from '@/lib/db';
import { requireAdmin, requireLearner, requireRealAdmin } from '@/lib/guards';
import { makePassword, usernameFrom } from '@/lib/logins';
import { action, ApiError, found, need, query } from '@/lib/result';
import { loadSettings, schoolYearOf } from '@/lib/settings';
import { sessionForParent, sessionInclude } from '@/lib/dto';
import { grade, id, optText, parse, text } from '@/lib/validate';

const MATH = 'sub_math';
const USERNAME_RULE = 'Use 3 to 30 letters, numbers, dots or dashes';
const username = z.string().trim().toLowerCase().regex(/^[a-z0-9][a-z0-9._-]{2,29}$/, USERNAME_RULE);
/** Blank means "choose one for me". */
const optUsername = z.union([username, z.literal('')], USERNAME_RULE).nullish();

const login = async (password: string, mustChangePassword: boolean) => ({ passwordHash: await bcrypt.hash(password, 12), mustChangePassword });

/** The username asked for, or a free one made from the name. */
async function claimUsername(tx: Tx, wanted: string | null | undefined, name: string) {
  if (wanted) {
    if (await tx.user.findUnique({ where: { username: wanted }, select: { id: true } })) throw new ApiError('INVALID', `The username “${wanted}” is taken. Try another.`);
    return wanted;
  }
  const base = usernameFrom(name);
  for (let n = 1; n < 500; n += 1) {
    const tryThis = n === 1 ? base : `${base}${n}`;
    if (!(await tx.user.findUnique({ where: { username: tryThis }, select: { id: true } }))) return tryThis;
  }
  throw new ApiError('INVALID', 'Choose a username');
}

const child = z.object({ firstName: text(40).min(1, 'Each child needs a first name'), lastName: optText(40), grade, school: optText(120), username: optUsername, signIn: z.boolean().default(true) });
const familySchema = z.object({
  name: text(80).min(1, 'Add the parent’s name'),
  username: optUsername,
  email: z.union([z.email('Check the email address'), z.literal('')]).nullish(),
  phone: optText(30),
  children: z.array(child).min(1, 'Add at least one child').max(8),
});

/** A new family: the parent's account, their children, and everyone's sign-in. The passwords are returned once. */
export const createFamily = action(async (input: z.input<typeof familySchema>) => {
  await requireAdmin();
  const v = parse(familySchema, input);
  const email = v.email ? v.email.toLowerCase() : null;
  const { timezone } = await loadSettings();
  const now = new Date();
  // Hashed first: bcrypt is slow on purpose, and the transaction shouldn't wait on it.
  const parentPassword = makePassword();
  const parentLogin = await login(parentPassword, true);
  const kids: { v: (typeof v.children)[number]; password: string | null; login: Awaited<ReturnType<typeof login>> | null }[] = [];
  for (const c of v.children) {
    const password = c.signIn ? makePassword() : null;
    kids.push({ v: c, password, login: password ? await login(password, false) : null });
  }
  return db.$transaction(async (tx) => {
    if (email && (await tx.user.findUnique({ where: { email }, select: { id: true } }))) throw new ApiError('INVALID', 'There’s already an account with that email.');
    const parent = await tx.user.create({
      data: { name: v.name, email, phone: v.phone, username: await claimUsername(tx, v.username, v.name), role: 'PARENT', status: 'ACTIVE', ...parentLogin },
    });
    await tx.conversation.create({ data: { parentId: parent.id, lastMessageAt: now, adminLastReadAt: now, parentLastReadAt: now } });
    const logins: { kind: 'PARENT' | 'STUDENT'; name: string; username: string; password: string }[] = [{ kind: 'PARENT', name: parent.name, username: parent.username!, password: parentPassword }];
    for (const k of kids) {
      const name = [k.v.firstName, k.v.lastName].filter(Boolean).join(' ');
      const user = k.login ? await tx.user.create({ data: { name, username: await claimUsername(tx, k.v.username, name), role: 'STUDENT', status: 'ACTIVE', ...k.login } }) : null;
      await tx.student.create({
        data: { parentId: parent.id, loginId: user?.id, firstName: k.v.firstName, lastName: k.v.lastName ?? '', grade: k.v.grade, school: k.v.school, schoolYear: schoolYearOf(now, timezone), subjects: { create: [{ subjectId: MATH }] } },
      });
      if (user) logins.push({ kind: 'STUDENT', name: k.v.firstName, username: user.username!, password: k.password! });
    }
    return { parentId: parent.id, logins };
  });
});

/** A family's sign-ins, for the family page. Never a password. */
export const listLogins = query(async (input: { parentId: string }) => {
  await requireAdmin();
  const { parentId } = parse(z.object({ parentId: id }), input);
  const parent = found(
    await db.user.findFirst({
      where: { id: parentId, role: 'PARENT' },
      select: { id: true, name: true, email: true, username: true, students: { where: { status: { not: 'ARCHIVED' } }, orderBy: { createdAt: 'asc' }, select: { id: true, firstName: true, lastName: true, avatarColor: true, login: { select: { id: true, username: true, email: true } } } } },
    }),
    'Family',
  );
  const { students, ...rest } = parent;
  return { parent: rest, students: students.map(({ login: l, ...s }) => ({ ...s, userId: l?.id ?? null, username: l?.username ?? null, email: l?.email ?? null })) };
});

/** A sign-in for a child who doesn't have one. The password is returned once. */
export const createStudentLogin = action(async (input: { studentId: string; username?: string | null }) => {
  await requireAdmin();
  const v = parse(z.object({ studentId: id, username: optUsername }), input);
  const student = found(await db.student.findUnique({ where: { id: v.studentId } }), 'Student');
  need(!student.loginId, `${student.firstName} already has a sign-in`);
  const password = makePassword();
  const made = await login(password, false);
  const name = [student.firstName, student.lastName].filter(Boolean).join(' ');
  return db.$transaction(async (tx) => {
    const user = await tx.user.create({ data: { name, username: await claimUsername(tx, v.username, name), role: 'STUDENT', status: 'ACTIVE', ...made } });
    const linked = await tx.student.updateMany({ where: { id: student.id, loginId: null }, data: { loginId: user.id } });
    need(linked.count, `${student.firstName} already has a sign-in`);
    return { kind: 'STUDENT' as const, name: student.firstName, username: user.username!, password };
  });
});

/**
 * An email on a child's own sign-in, so their video-call invites and session news reach them too (Javaris,
 * 2026-12-12; the parent still gets theirs). Only Mrs. Elliott adds it, and only if the family wants it. Blank removes it.
 */
export const setStudentEmail = action(async (input: { studentId: string; email: string | null }) => {
  await requireAdmin();
  const v = parse(z.object({ studentId: id, email: z.union([z.email('Check the email address'), z.literal('')]).nullish() }), input);
  const student = found(await db.student.findUnique({ where: { id: v.studentId }, select: { firstName: true, loginId: true } }), 'Student');
  need(student.loginId, `Make ${student.firstName} a sign-in first`);
  const email = v.email ? v.email.toLowerCase() : null;
  if (email && (await db.user.findFirst({ where: { email, id: { not: student.loginId } }, select: { id: true } }))) throw new ApiError('INVALID', 'There’s already an account with that email.');
  await db.user.update({ where: { id: student.loginId }, data: { email } });
  return { studentId: v.studentId, email };
});

/** The account of a parent or a child. Never Vienne's own. */
const familyUser = async (userId: string) => found(await db.user.findFirst({ where: { id: userId, role: { not: 'ADMIN' } } }), 'Account');

/** A new password for a parent or a child, returned once. It signs them out everywhere; a parent then picks their own. */
export const newPassword = action(async (input: { userId: string }) => {
  await requireAdmin();
  const { userId } = parse(z.object({ userId: id }), input);
  const user = await familyUser(userId);
  const password = makePassword();
  const data = await login(password, user.role === 'PARENT');
  await db.user.update({ where: { id: user.id }, data: { ...data, failedLogins: 0, lockedUntil: null, sessionVersion: { increment: 1 } } });
  return { kind: user.role as 'PARENT' | 'STUDENT', name: user.name, username: user.username ?? user.email ?? '', password };
});

export const setUsername = action(async (input: { userId: string; username: string }) => {
  await requireAdmin();
  const v = parse(z.object({ userId: id, username }), input);
  const user = await familyUser(v.userId);
  const other = await db.user.findUnique({ where: { username: v.username }, select: { id: true } });
  need(!other || other.id === user.id, `The username “${v.username}” is taken. Try another.`);
  await db.user.update({ where: { id: user.id }, data: { username: v.username } });
  return { username: v.username };
});

/**
 * Vienne opens a family's account. Returns the page to go to. The cookie isn't httpOnly, so each tab can tell whether the
 * account it shows is still the open one (src/ui/lib/acting.js); it means nothing without her session.
 */
export const openAccount = action(async (input: { userId: string }) => {
  await requireAdmin();
  const { userId } = parse(z.object({ userId: id }), input);
  const user = await familyUser(userId);
  (await cookies()).set(ACT_AS, user.id, { httpOnly: false, sameSite: 'lax', secure: process.env.NODE_ENV === 'production', path: '/', maxAge: 2 * 60 * 60 });
  return { home: user.role === 'STUDENT' ? '/student/home' : '/parent/home' };
});

/** …and goes back to her own. Returns the family's page. */
export const closeAccount = action(async () => {
  const admin = await requireRealAdmin();
  const user = await actingAs(admin);
  await forgetAccount();
  const parentId = user?.role === 'STUDENT' ? (await db.student.findUnique({ where: { loginId: user.id }, select: { parentId: true } }))?.parentId : user?.id;
  return { home: parentId ? `/admin/families/${parentId}` : '/admin/families' };
});

/** The signed-in child, for their own screens. Nothing about their parent, their notes or anyone else. */
export const me = query(async () => {
  const user = await requireLearner();
  need(user.role === 'STUDENT', 'That page is for students.', 'FORBIDDEN');
  const s = found(await db.student.findUnique({ where: { loginId: user.id } }), 'Student');
  return { id: s.id, firstName: s.firstName, lastName: s.lastName, grade: s.grade, avatarColor: s.avatarColor, hasBook: !!s.hasBookAt };
});

/**
 * A child's own sign-in: their confirmed video calls that haven't ended, soonest first, for the Join card on their
 * Home. As for parents, the link only inside the join window.
 */
export const myVideoCalls = query(async () => {
  const user = await requireLearner();
  need(user.role === 'STUDENT', 'That page is for students.', 'FORBIDDEN');
  const settings = await loadSettings();
  const rows = await db.session.findMany({
    where: { student: { loginId: user.id }, mode: 'VIDEO', status: 'CONFIRMED', endsAt: { gt: new Date() } },
    include: sessionInclude,
    orderBy: { startsAt: 'asc' },
    take: 5,
  });
  return rows.map((s) => sessionForParent(s, settings));
});
