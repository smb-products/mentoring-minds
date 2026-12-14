/**
 * The sign-ins Mrs. Elliott makes (src/server/accounts.ts): who can make them, what a child's own sign-in may and may
 * not reach, and opening a family's account (src/lib/acting.ts).
 */
import { readdirSync } from 'node:fs';
import path from 'node:path';
import bcrypt from 'bcryptjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { as, db, fails, freshDemo, ok, valuesOf } from './helpers';
import { findLogin } from '@/lib/auth-rules';
import { usernameFrom } from '@/lib/logins';
import { redirectFor, returnTo } from '@/proxy';
import { sessionEmail } from '@/lib/email';
import { notify } from '@/lib/notify';
import * as scheduling from '@/server/scheduling';
import * as accounts from '@/server/accounts';
import * as assignments from '@/server/assignments';
import * as books from '@/server/books';
import * as content from '@/server/content';
import * as families from '@/server/families';
import * as messages from '@/server/messages';
import * as notifications from '@/server/notifications';

/** The header src/proxy.ts sets while Vienne is in a family's account. */
const request = vi.hoisted(() => ({ actAs: null as string | null }));
vi.mock('next/headers', () => ({
  headers: async () => new Headers(request.actAs ? { 'mm-act-as': request.actAs } : {}),
  cookies: async () => ({ get: () => undefined, set: () => undefined, delete: () => undefined }),
}));

freshDemo();
beforeEach(() => {
  as('u_admin');
  request.actAs = null;
});

const family = (over: Record<string, unknown> = {}) => ({ name: 'Elena Rivera', children: [{ firstName: 'Leo', lastName: 'Rivera', grade: 3 }], ...over });

/** Mateo's own sign-in, made once. */
async function mateo() {
  const s = await db.student.findUniqueOrThrow({ where: { id: 's_mateo' } });
  if (!s.loginId) {
    as('u_admin');
    ok(await accounts.createStudentLogin({ studentId: 's_mateo' }));
  }
  return (await db.student.findUniqueOrThrow({ where: { id: 's_mateo' } })).loginId!;
}

describe('making a family', () => {
  it('makes the parent, the child and both sign-ins, and the passwords work', async () => {
    const r = ok(await accounts.createFamily(family()));
    expect(r.logins.map((l) => [l.kind, l.username])).toEqual([['PARENT', 'elena.rivera'], ['STUDENT', 'leo.rivera']]);
    const parent = await db.user.findUniqueOrThrow({ where: { id: r.parentId }, include: { students: { include: { login: true, subjects: true } }, conversation: true } });
    expect([parent.role, parent.status, parent.email, parent.mustChangePassword]).toEqual(['PARENT', 'ACTIVE', null, true]);
    expect(parent.conversation).not.toBeNull();
    const [leo] = parent.students;
    expect(leo.subjects).toHaveLength(1);
    expect([leo.login?.role, leo.login?.email, leo.login?.mustChangePassword]).toEqual(['STUDENT', null, false]);
    for (const l of r.logins) {
      const user = await findLogin(l.username.toUpperCase());
      expect(await bcrypt.compare(l.password, user!.passwordHash!), l.username).toBe(true);
      expect(user!.passwordHash).not.toContain(l.password);
    }
  });

  it('a second one with the same names gets its own usernames', async () => {
    const r = ok(await accounts.createFamily(family()));
    expect(r.logins.map((l) => l.username)).toEqual(['elena.rivera2', 'leo.rivera2']);
  });

  it('a taken username or email, or a bad username, makes nothing', async () => {
    const before = await db.user.count();
    fails(await accounts.createFamily(family({ username: 'Elena.Rivera' })), 'INVALID', /taken/);
    fails(await accounts.createFamily(family({ email: 'ANA.mendoza@example.com' })), 'INVALID', /already an account/);
    fails(await accounts.createFamily(family({ username: 'a b' })), 'INVALID', /3 to 30/);
    fails(await accounts.createFamily(family({ children: [{ firstName: 'A', grade: 1, username: 'same.one' }, { firstName: 'B', grade: 2, username: 'same.one' }] })), 'INVALID', /taken/);
    expect(await db.user.count()).toBe(before);
  });

  it('a child can be left without a sign-in', async () => {
    const r = ok(await accounts.createFamily(family({ name: 'Solo Parent', children: [{ firstName: 'Kit', grade: 0, signIn: false }] })));
    expect(r.logins).toHaveLength(1);
    expect((await db.student.findFirstOrThrow({ where: { parentId: r.parentId } })).loginId).toBeNull();
  });

  it('names become usernames', () => {
    expect(usernameFrom('Ana María Mendoza')).toBe('ana.mendoza');
    expect(usernameFrom('Zoë')).toBe('zoe');
    expect(usernameFrom('Li')).toBe('li.mm');
  });
});

describe('only Mrs. Elliott makes and changes sign-ins', () => {
  it('a parent and a child are refused', async () => {
    const child = await mateo();
    const calls = [
      () => accounts.createFamily(family()),
      () => accounts.listLogins({ parentId: 'u_ana' }),
      () => accounts.createStudentLogin({ studentId: 's_lucia' }),
      () => accounts.newPassword({ userId: 'u_ana' }),
      () => accounts.setUsername({ userId: 'u_ana', username: 'mine' }),
      () => accounts.openAccount({ userId: 'u_grace' }),
      () => accounts.closeAccount(),
    ];
    for (const who of ['u_ana', child]) {
      as(who);
      for (const call of calls) fails(await call(), 'FORBIDDEN');
    }
  });

  it('her own account is never reset, renamed or opened', async () => {
    fails(await accounts.newPassword({ userId: 'u_admin' }), 'NOT_FOUND');
    fails(await accounts.setUsername({ userId: 'u_admin', username: 'boss' }), 'NOT_FOUND');
    fails(await accounts.openAccount({ userId: 'u_admin' }), 'NOT_FOUND');
  });

  it('a new password signs the person out; a parent must then pick their own, a child keeps it', async () => {
    const child = await mateo();
    for (const [userId, picks] of [['u_ana', true], [child, false]] as const) {
      const before = await db.user.findUniqueOrThrow({ where: { id: userId } });
      const { password } = ok(await accounts.newPassword({ userId }));
      const after = await db.user.findUniqueOrThrow({ where: { id: userId } });
      expect(await bcrypt.compare(password, after.passwordHash!)).toBe(true);
      expect([after.mustChangePassword, after.sessionVersion]).toEqual([picks, before.sessionVersion + 1]);
    }
    await db.user.update({ where: { id: 'u_ana' }, data: { mustChangePassword: false } });
  });

  it('no read carries a password', async () => {
    await mateo();
    as('u_admin');
    const all = [ok(await accounts.listLogins({ parentId: 'u_ana' })), ok(await families.getFamily({ parentId: 'u_ana' }))];
    for (const key of ['passwordHash', 'password', 'loginId']) expect(valuesOf(all, key), key).toEqual([]);
  });
});

describe('a child’s own sign-in', () => {
  type Fn = (input?: unknown) => Promise<{ ok: boolean; code?: string; error?: string }>;
  /** Everything a child may call. A new export is refused until it's added here, with a reason to be. */
  const MAY = new Set([
    'accounts.me',
    'assignments.listForStudent', 'assignments.saveAnswerDraft', 'assignments.submitAnswerSheet', 'assignments.markPracticeDone', 'assignments.submitPhotoWork', // homework (photo hand-ins: S45)
    'books.bookForGrade', 'books.listRedo', // their book
    'content.createUpload', 'content.finishUpload', 'content.getFileForUser', 'content.listResourcesForStudent', // photos of their work, and what's shared with them
    'families.setTextSize', 'families.changePassword',
    'requests.requestInvite', // public (p-sec)
    'accounts.myVideoCalls', 'scheduling.joinCall', // their own video calls with Mrs. Elliott (2026-12-12)
    'notifications.listForUser', 'notifications.markRead', 'notifications.markAllRead', // their own alerts, in their own feed (2026-12-12)
  ]);
  const PARSED_FIRST: Record<string, unknown> = {
    'books.setHasBook': { studentId: 's_mateo', hasBook: true },
    'dashboard.getParentOverview': { studentId: 's_mateo' },
    'families.updateStudent': { studentId: 's_mateo', goals: 'x' },
    'fast.listResults': { studentId: 's_mateo' },
    'fast.saveResult': { studentId: 's_mateo', schoolYear: '2026–27', window: 'PM2', scaleScore: 300, level: 3 },
    'reports.listForStudent': { studentId: 's_mateo' },
    'scheduling.requestSession': { studentId: 's_mateo', mode: 'VIDEO', startsAt: new Date(Date.now() + 3 * 86400000).toISOString(), durationMin: 45 },
  };

  it('is refused by every server function but the ones for homework, their book and their stars', async () => {
    as(await mateo());
    const dir = path.join(process.cwd(), 'src/server');
    const wrong: string[] = [];
    for (const f of readdirSync(dir).filter((x) => x.endsWith('.ts'))) {
      const mod = (await import(path.join(dir, f))) as Record<string, Fn>;
      for (const [k, fn] of Object.entries(mod)) {
        const name = `${f.slice(0, -3)}.${k}`;
        if (MAY.has(name)) continue;
        const r = await fn(PARSED_FIRST[name] ?? {});
        if (r.ok || r.code !== 'FORBIDDEN') wrong.push(`${name} → ${r.ok ? 'ok' : r.code}`);
      }
    }
    expect(wrong).toEqual([]);
  });

  it('sees their own work, and nobody else’s: not a sister’s, not another family’s', async () => {
    as(await mateo());
    expect(ok(await accounts.me())).toMatchObject({ id: 's_mateo', firstName: 'Mateo' });
    expect(ok(await assignments.listForStudent({ studentId: 's_mateo' })).length).toBeGreaterThan(0);
    ok(await books.listRedo({ studentId: 's_mateo' }));
    ok(await content.listResourcesForStudent({ studentId: 's_mateo' }));
    const others = await db.student.findMany({ where: { id: { not: 's_mateo' } }, select: { id: true } });
    for (const { id: studentId } of others) {
      fails(await assignments.listForStudent({ studentId }), 'FORBIDDEN');
      fails(await books.listRedo({ studentId }), 'FORBIDDEN');
      fails(await content.listResourcesForStudent({ studentId }), 'FORBIDDEN');
    }
    const theirs = await db.submission.findMany({ where: { studentId: { not: 's_mateo' } }, select: { id: true } });
    for (const { id: submissionId } of theirs) {
      fails(await assignments.saveAnswerDraft({ submissionId, answers: [] }), 'FORBIDDEN');
      fails(await assignments.submitAnswerSheet({ submissionId }), 'FORBIDDEN');
      fails(await assignments.markPracticeDone({ submissionId }), 'FORBIDDEN');
      fails(await assignments.submitPhotoWork({ submissionId, photos: ['f_none'] }), 'FORBIDDEN');
    }
  });

  it('gets no answer key, private note or parent’s details', async () => {
    as(await mateo());
    const all = [ok(await accounts.me()), ok(await assignments.listForStudent({ studentId: 's_mateo' })), ok(await books.listRedo({ studentId: 's_mateo' })), ok(await content.listResourcesForStudent({ studentId: 's_mateo' }))];
    for (const key of ['answer', 'accept', 'adminNotes', 'passwordHash', 'email', 'phone', 'meetingUrl', 'shares']) expect(valuesOf(all, key), key).toEqual([]);
  });

  it('saves and hands in their own homework', async () => {
    const child = await mateo();
    as(child);
    const open = ok(await assignments.listForStudent({ studentId: 's_mateo' })).find((w) => w.status === 'ASSIGNED')!;
    ok(await assignments.saveAnswerDraft({ submissionId: open.id, answers: [{ number: 1, value: 'A' }] }));
    expect((await db.submission.findUniqueOrThrow({ where: { id: open.id } })).draft).toEqual([{ number: 1, value: 'A' }]);
  });

  it('stops working while the family is paused or the child is archived', async () => {
    const child = await mateo();
    as(child);
    await db.user.update({ where: { id: 'u_ana' }, data: { status: 'PAUSED' } });
    fails(await accounts.me(), 'NOT_ACTIVE');
    fails(await assignments.listForStudent({ studentId: 's_mateo' }), 'NOT_ACTIVE');
    await db.user.update({ where: { id: 'u_ana' }, data: { status: 'ACTIVE' } });
    await db.student.update({ where: { id: 's_mateo' }, data: { status: 'ARCHIVED' } });
    fails(await accounts.me(), 'NOT_ACTIVE');
    await db.student.update({ where: { id: 's_mateo' }, data: { status: 'ACTIVE' } });
    ok(await accounts.me());
  });

  it('opens only their own pages', () => {
    const CHILD = { role: 'STUDENT' };
    for (const p of ['/', '/sign-in', '/admin/today', '/parent', '/parent/messages']) expect(redirectFor(p, CHILD), p).toBe('/student/home');
    for (const p of ['/student/home', '/student/learning/sb_x']) expect(redirectFor(p, CHILD), p).toBeNull();
    expect(redirectFor('/student/home', { role: 'PARENT' })).toBe('/parent/home');
    expect(redirectFor('/student/home', { role: 'ADMIN' })).toBe('/admin/today');
    expect(redirectFor('/student/home', null)).toBe('/sign-in');
  });

  it('goes with the child when the child is deleted', async () => {
    as('u_admin');
    const r = ok(await accounts.createFamily(family({ name: 'Gone Soon', children: [{ firstName: 'Max', grade: 2 }, { firstName: 'Mia', grade: 1 }] })));
    const kids = await db.student.findMany({ where: { parentId: r.parentId }, orderBy: { firstName: 'asc' } });
    await db.fileAsset.create({ data: { storageKey: 'test/max.png', filename: 'max.png', mimeType: 'image/png', sizeBytes: 1, uploadedById: kids[0].loginId!, uploadedAt: new Date() } });
    ok(await families.deleteStudent({ studentId: kids[0].id }));
    expect(await db.user.findUnique({ where: { id: kids[0].loginId! } })).toBeNull();
    expect(await db.fileAsset.count({ where: { storageKey: 'test/max.png' } })).toBe(0);
    ok(await families.deleteFamily({ parentId: r.parentId }));
    expect(await db.user.count({ where: { id: { in: [r.parentId, kids[1].loginId!] } } })).toBe(0);
  });
});

const ZOOM = 'https://us02web.zoom.us/j/12345678901';

/** A confirmed video call for Mateo starting `minutes` from now. */
async function mateosCall(minutes: number) {
  const startsAt = new Date(Date.now() + minutes * 60000);
  return db.session.create({
    data: { studentId: 's_mateo', subjectId: 'sub_math', mode: 'VIDEO', meetingUrl: ZOOM, requestedById: 'u_admin', startsAt, endsAt: new Date(startsAt.getTime() + 45 * 60000), durationMin: 45, status: 'CONFIRMED', confirmedAt: new Date() },
  });
}

describe('a child’s video calls (Zoom end to end, 2026-12-12)', () => {
  it('a child sees their own calls on Home, with the link only once the call opens', async () => {
    const child = await mateo();
    const later = await mateosCall(120);
    const soon = await mateosCall(5);
    as(child);
    const calls = ok(await accounts.myVideoCalls());
    expect(calls.map((c) => c.id)).toEqual([soon.id, later.id]);
    expect(calls[0].meetingUrl).toBe(ZOOM);
    expect(calls[1].meetingUrl).toBeNull();
    expect(valuesOf(calls, 'adminNotes')).toEqual([]);
    as('u_ana');
    fails(await accounts.myVideoCalls(), 'FORBIDDEN');
  });

  it('a child joins their own call inside the window, and no one else’s', async () => {
    const child = await mateo();
    const soon = await mateosCall(5);
    const later = await mateosCall(180);
    as(child);
    expect(ok(await scheduling.joinCall({ sessionId: soon.id })).meetingUrl).toBe(ZOOM);
    expect((await db.session.findUniqueOrThrow({ where: { id: soon.id } })).callStartedAt).not.toBeNull();
    fails(await scheduling.joinCall({ sessionId: later.id }), 'INVALID', /opens 15 minutes before/);
    fails(await scheduling.joinCall({ sessionId: 'ses_live' }), 'FORBIDDEN');
    await db.user.update({ where: { id: 'u_ana' }, data: { status: 'PAUSED' } });
    fails(await scheduling.joinCall({ sessionId: soon.id }), 'NOT_ACTIVE');
    await db.user.update({ where: { id: 'u_ana' }, data: { status: 'ACTIVE' } });
  });

  it('only Mrs. Elliott adds an email to a child’s sign-in, and it must be free', async () => {
    const child = await mateo();
    as('u_ana');
    fails(await accounts.setStudentEmail({ studentId: 's_mateo', email: 'mateo@example.com' }), 'FORBIDDEN');
    as(child);
    fails(await accounts.setStudentEmail({ studentId: 's_mateo', email: 'mateo@example.com' }), 'FORBIDDEN');
    as('u_admin');
    expect(ok(await accounts.setStudentEmail({ studentId: 's_mateo', email: 'Mateo@Example.com' })).email).toBe('mateo@example.com');
    expect((await db.user.findUniqueOrThrow({ where: { id: child } })).email).toBe('mateo@example.com');
    expect(ok(await accounts.listLogins({ parentId: 'u_ana' })).students.find((x) => x.id === 's_mateo')?.email).toBe('mateo@example.com');
    const taken = (await db.user.findUniqueOrThrow({ where: { id: 'u_grace' } })).email!;
    fails(await accounts.setStudentEmail({ studentId: 's_mateo', email: taken }), 'INVALID', /already an account/);
    ok(await accounts.setStudentEmail({ studentId: 's_mateo', email: '' }));
    expect((await db.user.findUniqueOrThrow({ where: { id: child } })).email).toBeNull();
    const noLogin = await db.student.findFirstOrThrow({ where: { loginId: null } });
    fails(await accounts.setStudentEmail({ studentId: noLogin.id, email: 'x@example.com' }), 'INVALID', /sign-in first/);
  });

  it('the invite’s link signs them in and comes back, and never leaves the site', () => {
    expect(redirectFor('/call/ses_1', null)).toBe('/sign-in?next=%2Fcall%2Fses_1');
    expect(redirectFor('/call/ses_1', { role: 'STUDENT' })).toBeNull();
    expect(redirectFor('/call/ses_1', { role: 'PARENT' })).toBeNull();
    expect(returnTo('/call/ses_1')).toBe('/call/ses_1');
    for (const bad of ['https://evil.example/call/x', '//evil.example', '/admin/today', '/call/x/../../admin', null, 7]) expect(returnTo(bad), String(bad)).toBeNull();
  });

  it('the invite email’s button is the Zoom link itself, with the app’s /call/<id> underneath (2026-12-12)', () => {
    const base = { startsAt: new Date(), durationMin: 45, mode: 'VIDEO', location: null, address: null, student: { firstName: 'Mateo' } };
    const link = 'https://mentoringmindsacademy.org/call/ses_1';
    const m = sessionEmail({ title: 'New session booked for Mateo', session: { ...base, meetingUrl: ZOOM }, link, timeZone: 'America/New_York', join: true });
    expect(m.text).toContain(`Join on Zoom: ${ZOOM}`);
    expect(m.text).toContain(`Or open it in the app: ${link}`);
    expect(m.html).toContain(`href="${ZOOM}"`);
    expect(m.html).toContain('Join on Zoom');
    // No link saved yet: the app's link, as before.
    const none = sessionEmail({ title: 'New session booked for Mateo', session: base, link, timeZone: 'America/New_York', join: true });
    expect(none.text).toContain(`Join the video call: ${link}`);
    // Not a video invite: no meeting link even if the row has one.
    expect(sessionEmail({ title: 'x', session: { ...base, meetingUrl: ZOOM }, link: 'https://mentoringmindsacademy.org/parent/sessions', timeZone: 'America/New_York' }).html).not.toContain(ZOOM);
  });
});

describe('Mrs. Elliott in a family’s account', () => {
  it('acts as the parent: their family, not hers, and nothing she could only do as herself', async () => {
    request.actAs = 'u_ana';
    const f = ok(await families.getFamily({ parentId: 'u_ana' }));
    expect(valuesOf(f, 'adminNotes')).toEqual([]);
    fails(await families.getFamily({ parentId: 'u_grace' }), 'FORBIDDEN');
    fails(await families.listFamilies(), 'FORBIDDEN');
  });

  it('acts as a child too', async () => {
    const child = await mateo();
    request.actAs = child;
    expect(ok(await accounts.me()).id).toBe('s_mateo');
    fails(await families.getFamily({ parentId: 'u_ana' }), 'FORBIDDEN');
  });

  it('can’t change their password or send their alerts to her own phone', async () => {
    request.actAs = 'u_ana';
    fails(await families.changePassword({ newPassword: 'a-brand-new-one' }), 'FORBIDDEN', /your own/);
    fails(await notifications.savePushSubscription({ endpoint: 'https://fcm.googleapis.com/fcm/send/x', keys: { p256dh: 'p', auth: 'a' } }), 'FORBIDDEN');
    expect(await db.pushSubscription.count({ where: { userId: 'u_ana', endpoint: 'https://fcm.googleapis.com/fcm/send/x' } })).toBe(0);
  });

  it('can go back', async () => {
    request.actAs = 'u_ana';
    expect(ok(await accounts.closeAccount())).toEqual({ home: '/admin/families/u_ana' });
  });

  it('means nothing from anyone else: a parent or a child naming another account stays themself', async () => {
    const child = await mateo();
    request.actAs = 'u_grace';
    as('u_ana');
    fails(await families.getFamily({ parentId: 'u_grace' }), 'FORBIDDEN');
    ok(await families.getFamily({ parentId: 'u_ana' }));
    as(child);
    expect(ok(await accounts.me()).id).toBe('s_mateo');
    request.actAs = 'u_admin';
    as('u_ana');
    fails(await families.listFamilies(), 'FORBIDDEN');
  });

  it('only opens family pages, and only while an account is open', () => {
    const VIENNE = { role: 'ADMIN' };
    expect(redirectFor('/parent/home', VIENNE, true)).toBeNull();
    expect(redirectFor('/student/home', VIENNE, true)).toBeNull();
    expect(redirectFor('/admin/today', VIENNE, true)).toBeNull();
    expect(redirectFor('/parent/home', VIENNE)).toBe('/admin/today');
  });
});

describe('reading in a family’s account', () => {
  it('leaves their messages and alerts unread for them', async () => {
    await db.conversation.update({ where: { parentId: 'u_ana' }, data: { parentLastReadAt: null } });
    const alert = await db.notification.create({ data: { userId: 'u_ana', type: 'TEST', title: 'Unread', audience: 'PARENT' } });
    const state = async () => [
      (await db.conversation.findUniqueOrThrow({ where: { parentId: 'u_ana' } })).parentLastReadAt,
      (await db.notification.findUniqueOrThrow({ where: { id: alert.id } })).readAt,
    ];
    request.actAs = 'u_ana';
    ok(await messages.markThreadRead({}));
    ok(await notifications.markRead({ notificationId: alert.id }));
    ok(await notifications.markAllRead());
    expect(await state()).toEqual([null, null]);
    // The parent's own reading still counts.
    request.actAs = null;
    as('u_ana');
    ok(await messages.markThreadRead({}));
    ok(await notifications.markAllRead());
    for (const at of await state()) expect(at).not.toBeNull();
  });
});

describe('a child’s own alerts (2026-12-12)', () => {
  it('session and homework news reaches the child’s bell too, opening the child’s page; the rest stays the parent’s', async () => {
    const child = await mateo();
    const before = await db.notification.count({ where: { userId: child } });
    await notify({ userId: 'u_ana', audience: 'PARENT', type: 'SESSION_CONFIRMED', title: 'Mrs. Elliott confirmed Mateo’s session', href: '/parent/sessions', studentId: 's_mateo' });
    await notify({ userId: 'u_ana', audience: 'PARENT', type: 'SESSION_CALL_STARTED', title: 'Mateo’s video call is ready', href: '/parent/home', studentId: 's_mateo' });
    await notify({ userId: 'u_ana', audience: 'PARENT', type: 'ASSIGNMENT_GIVEN', title: 'New homework for Mateo', href: '/parent/learning', studentId: 's_mateo' });
    await notify({ userId: 'u_ana', audience: 'PARENT', type: 'REPORT_PUBLISHED', title: 'A report for Mateo', href: '/parent/progress', studentId: 's_mateo' });
    as(child);
    const mine = ok(await notifications.listForUser()).slice(0, (await db.notification.count({ where: { userId: child } })) - before);
    expect(mine.map((n) => [n.type, n.href])).toEqual([
      ['ASSIGNMENT_GIVEN', '/student/learning'],
      ['SESSION_CALL_STARTED', '/student/home'],
      ['SESSION_CONFIRMED', '/student/home'],
    ]);
    for (const n of mine) expect(n.userId).toBe(child);
    // The parent's own copies keep the parent's pages.
    expect((await db.notification.findFirstOrThrow({ where: { userId: 'u_ana', type: 'SESSION_CALL_STARTED' }, orderBy: { createdAt: 'desc' } })).href).toBe('/parent/home');
    // Reading is the child's own: it doesn't mark the parent's copy.
    ok(await notifications.markRead({ notificationId: mine[0].id }));
    ok(await notifications.markAllRead());
    expect(await db.notification.count({ where: { userId: child, readAt: null } })).toBe(0);
    expect(await db.notification.count({ where: { userId: 'u_ana', type: 'ASSIGNMENT_GIVEN', readAt: null } })).toBeGreaterThan(0);
    // A child can't mark anyone else's alert.
    const anas = await db.notification.findFirstOrThrow({ where: { userId: 'u_ana', readAt: null } });
    ok(await notifications.markRead({ notificationId: anas.id }));
    expect((await db.notification.findUniqueOrThrow({ where: { id: anas.id } })).readAt).toBeNull();
  });

  it('a child with no sign-in of their own: only the parent is told', async () => {
    await db.student.update({ where: { id: 's_noah' }, data: { loginId: null } });
    const count = await db.notification.count();
    await notify({ userId: 'u_grace', audience: 'PARENT', type: 'SESSION_CONFIRMED', title: 'Confirmed', href: '/parent/sessions', studentId: 's_noah' });
    expect(await db.notification.count()).toBe(count + 1);
  });
});

