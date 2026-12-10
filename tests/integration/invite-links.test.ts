/**
 * Invite links (2026-12-01): Vienne makes an invite, sends its link (/join/<token>) by email or text, and the parent
 * who opens it is in at once with the children she planned. Only a peppered hash of the link is stored. Sign-ups
 * without a link wait for her approval (families.setParentStatus), which tells the parent once. Optional email goes
 * through Resend with a plain fetch, faked here. Real server actions against Postgres.
 */
import { createHash } from 'node:crypto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { as, db, fails, freshDemo, ok } from './helpers';
import { findJoinInvite, LINK_GONE } from '@/lib/join';
import { createAccountFromLink } from '@/app/(auth)/join/[token]/actions';
import * as content from '@/server/content';
import * as families from '@/server/families';
import * as invites from '@/server/invites';

vi.mock('next-auth', () => ({
  default: () => ({ handlers: {}, auth: async () => null, signIn: async () => undefined, signOut: async () => undefined }),
  AuthError: class AuthError extends Error {},
}));
vi.mock('next/navigation', () => ({ redirect: vi.fn(), notFound: vi.fn() }));
vi.mock('web-push', () => ({ sendNotification: vi.fn(async () => ({})), setVapidDetails: vi.fn() }));

freshDemo();

const LINK = /^https:\/\/mentoringmindsacademy\.org\/join\/([A-Za-z0-9_-]{32})$/;
const tokenOf = (link: string) => link.match(LINK)![1];
const GONE = new RegExp(`^${LINK_GONE.replace(/[.?]/g, '\\$&')}$`);

let n = 0;
async function makeInvite(extra: Partial<Parameters<typeof invites.createInvite>[0]> = {}) {
  as('u_admin');
  n += 1;
  return ok(
    await invites.createInvite({
      parentName: `Imani Link${n}`,
      parentEmail: `links.${n}@example.com`,
      plannedStudents: [
        { firstName: 'Zuri', lastName: `Link${n}`, grade: 2, school: 'Palm Grove Elementary' },
        { firstName: 'Kofi', lastName: `Link${n}`, grade: 5 },
      ],
      ...extra,
    }),
  );
}
const newParent = (status: 'PREVIEW' | 'ACTIVE' | 'PAUSED' = 'PREVIEW') =>
  db.user.create({ data: { email: `links.parent.${(n += 1)}@example.com`, name: `Dara Parent${n}`, role: 'PARENT', status } });
const form = (fields: Record<string, string>) => {
  const f = new FormData();
  for (const [k, v] of Object.entries(fields)) f.set(k, v);
  return f;
};

describe('making a link', () => {
  it('createInvite returns the link once; only its hash is stored, and listInvites shows neither hash', async () => {
    const made = await makeInvite({ parentPhone: '(305) 555-0142' });
    expect(made.link).toMatch(LINK);
    expect(made.canEmail).toBe(false); // Resend isn't set up here
    const token = tokenOf(made.link);
    const row = await db.invite.findUniqueOrThrow({ where: { id: made.invite.id } });
    expect(row.linkHash).toBe(createHash('sha256').update(`link:${token}:${process.env.INVITE_PEPPER}`).digest('hex'));
    expect(JSON.stringify(row)).not.toContain(token);
    expect(row.parentPhone).toBe('(305) 555-0142');
    expect(made.invite).not.toHaveProperty('linkHash');
    expect(made.invite).not.toHaveProperty('codeHash');
    const listed = ok(await invites.listInvites()).find((i) => i.id === made.invite.id)!;
    expect(listed).not.toHaveProperty('linkHash');
    expect(listed).not.toHaveProperty('codeHash');
    expect(listed).toMatchObject({ parentPhone: '(305) 555-0142', status: 'ACTIVE' });
  });

  it('two invites never share a link, and a bad mobile number is refused', async () => {
    const a = await makeInvite();
    const b = await makeInvite();
    expect(tokenOf(a.link)).not.toBe(tokenOf(b.link));
    as('u_admin');
    fails(await invites.createInvite({ parentName: 'Bad Phone', parentPhone: 'call me', plannedStudents: [{ firstName: 'Ola', grade: 1 }] }), 'INVALID', /Check the mobile number/);
  });

  it('only Vienne makes or renews links', async () => {
    const made = await makeInvite();
    as('u_ana');
    fails(await invites.createInvite({ parentName: 'X', plannedStudents: [{ firstName: 'Y', grade: 1 }] }), 'FORBIDDEN');
    fails(await invites.regenerateInvite({ inviteId: made.invite.id }), 'FORBIDDEN');
    as(null);
    fails(await invites.createInvite({ parentName: 'X', plannedStudents: [{ firstName: 'Y', grade: 1 }] }), 'UNAUTHENTICATED');
  });
});

describe('findJoinInvite: what the join page may show', () => {
  it('the parent’s name and email, the children’s first names and the status: nothing else', async () => {
    const made = await makeInvite();
    const shown = await findJoinInvite(tokenOf(made.link));
    expect(Object.keys(shown!).sort()).toEqual(['children', 'parentEmail', 'parentName', 'status']);
    expect(shown).toEqual({ parentName: made.invite.parentName, parentEmail: made.invite.parentEmail, children: ['Zuri', 'Kofi'], status: 'ACTIVE' });
    expect(JSON.stringify(shown)).not.toMatch(/Palm Grove|lastName|grade|school|Hash|"id"/);
  });

  it('an unknown or malformed token is null', async () => {
    expect(await findJoinInvite('A'.repeat(32))).toBeNull();
    for (const bad of ['', 'short', 'has space in it okay ok', '../../admin/today/xx', 'x'.repeat(200)]) expect(await findJoinInvite(bad)).toBeNull();
  });
});

describe('joinWithLink', () => {
  it('a signed-in PREVIEW parent joins: ACTIVE, the planned children, a conversation, and one alert per admin', async () => {
    const made = await makeInvite();
    const parent = await newParent();
    as(parent.id);
    expect(ok(await invites.joinWithLink({ token: tokenOf(made.link) }))).toEqual({ status: 'ACTIVE', added: 2 });
    expect((await db.user.findUniqueOrThrow({ where: { id: parent.id } })).status).toBe('ACTIVE');
    const kids = await db.student.findMany({ where: { parentId: parent.id }, include: { subjects: true }, orderBy: { firstName: 'asc' } });
    expect(kids.map((k) => [k.firstName, k.grade, k.subjects.map((s) => s.subjectId)])).toEqual([
      ['Kofi', 5, ['sub_math']],
      ['Zuri', 2, ['sub_math']],
    ]);
    expect(await db.conversation.count({ where: { parentId: parent.id } })).toBe(1);
    const inv = await db.invite.findUniqueOrThrow({ where: { id: made.invite.id } });
    expect(inv.usedById).toBe(parent.id);
    expect((inv.plannedStudents as { studentId?: string }[]).every((p) => p.studentId)).toBe(true);
    const admins = (await db.user.findMany({ where: { role: 'ADMIN' }, select: { id: true } })).map((u) => u.id);
    const alerts = await db.notification.findMany({ where: { type: 'INVITE_REDEEMED', parentId: parent.id } });
    expect(alerts.map((a) => a.userId).sort()).toEqual(admins.sort());
    for (const a of alerts) expect(a).toMatchObject({ title: `${parent.name} joined`, body: 'Invite link used. 2 children added.', studentId: null });
    expect((await findJoinInvite(tokenOf(made.link)))!.status).toBe('USED');
  });

  it('a used link is refused, for the same parent and anyone else, and adds nothing', async () => {
    const made = await makeInvite();
    const first = await newParent();
    as(first.id);
    ok(await invites.joinWithLink({ token: tokenOf(made.link) }));
    fails(await invites.joinWithLink({ token: tokenOf(made.link) }), 'INVALID_CODE', GONE);
    const second = await newParent();
    as(second.id);
    fails(await invites.joinWithLink({ token: tokenOf(made.link) }), 'INVALID_CODE', GONE);
    expect(await db.student.count({ where: { parentId: second.id } })).toBe(0);
    expect((await db.user.findUniqueOrThrow({ where: { id: second.id } })).status).toBe('PREVIEW');
  });

  it('an expired, a cancelled or a made-up link is refused', async () => {
    const expired = await makeInvite();
    await db.invite.update({ where: { id: expired.invite.id }, data: { expiresAt: new Date(Date.now() - 1000) } });
    const cancelled = await makeInvite();
    as('u_admin');
    ok(await invites.revokeInvite({ inviteId: cancelled.invite.id }));
    const parent = await newParent();
    as(parent.id);
    for (const token of [tokenOf(expired.link), tokenOf(cancelled.link), 'B'.repeat(32), 'nope']) fails(await invites.joinWithLink({ token }), 'INVALID_CODE', GONE);
    expect((await findJoinInvite(tokenOf(expired.link)))!.status).toBe('EXPIRED');
    expect((await findJoinInvite(tokenOf(cancelled.link)))!.status).toBe('REVOKED');
  });

  it('Send a new link: the old link and the old code stop working, the new link works', async () => {
    const made = await makeInvite();
    as('u_admin');
    const fresh = ok(await invites.regenerateInvite({ inviteId: made.invite.id }));
    expect(fresh.link).toMatch(LINK);
    expect(fresh.link).not.toBe(made.link);
    expect(new Date(fresh.expiresAt).getTime()).toBeGreaterThan(Date.now() + 13 * 86400000);
    expect(fresh.canEmail).toBe(false);
    const parent = await newParent();
    as(parent.id);
    fails(await invites.joinWithLink({ token: tokenOf(made.link) }), 'INVALID_CODE', GONE);
    fails(await invites.redeemInvite({ code: made.code }), 'INVALID_CODE');
    ok(await invites.joinWithLink({ token: tokenOf(fresh.link) }));
    expect(await db.student.count({ where: { parentId: parent.id } })).toBe(2);
  });

  it('a parent who already added their own children keeps them: none are added twice', async () => {
    const made = await makeInvite();
    const parent = await newParent();
    as(parent.id);
    ok(await families.addMyChildren({ children: [{ firstName: 'Zuri', grade: 2 }] }));
    expect(ok(await invites.joinWithLink({ token: tokenOf(made.link) }))).toEqual({ status: 'ACTIVE', added: 0 });
    expect((await db.student.findMany({ where: { parentId: parent.id } })).map((s) => s.firstName)).toEqual(['Zuri']);
    const alert = await db.notification.findFirstOrThrow({ where: { type: 'INVITE_REDEEMED', parentId: parent.id } });
    expect(alert.body).toBe('Invite link used. Their children were already on the account.');
  });

  it('a paused parent, Vienne and a signed-out visitor are refused, and the link still works afterwards', async () => {
    const made = await makeInvite();
    const token = tokenOf(made.link);
    const paused = await newParent('PAUSED');
    as(paused.id);
    fails(await invites.joinWithLink({ token }), 'FORBIDDEN', /paused/);
    expect((await db.user.findUniqueOrThrow({ where: { id: paused.id } })).status).toBe('PAUSED');
    as('u_admin');
    fails(await invites.joinWithLink({ token }), 'FORBIDDEN', /for families/);
    as(null);
    fails(await invites.joinWithLink({ token }), 'UNAUTHENTICATED');
    expect((await findJoinInvite(token))!.status).toBe('ACTIVE');
  });

  it('the old typed code still works, and then the link is spent', async () => {
    const made = await makeInvite();
    const parent = await newParent();
    as(parent.id);
    expect(ok(await invites.redeemInvite({ code: made.code }))).toEqual({ status: 'ACTIVE' });
    expect(await db.student.count({ where: { parentId: parent.id } })).toBe(2);
    const alert = await db.notification.findFirstOrThrow({ where: { type: 'INVITE_REDEEMED', parentId: parent.id } });
    expect(alert.body).toBe('Invite code used. 2 children added.');
    expect((await findJoinInvite(tokenOf(made.link)))!.status).toBe('USED');
  });
});

describe('createAccountFromLink (the join page, signed out)', () => {
  it('makes the account and joins: ACTIVE with the planned children', async () => {
    const made = await makeInvite();
    const email = `links.new.${n}@example.com`;
    expect(await createAccountFromLink(undefined, form({ token: tokenOf(made.link), name: 'Nia Fromlink', email, password: 'a-good-password' }))).toBeUndefined();
    const user = await db.user.findUniqueOrThrow({ where: { email } });
    expect(user).toMatchObject({ role: 'PARENT', status: 'ACTIVE', name: 'Nia Fromlink' });
    expect(await db.student.count({ where: { parentId: user.id } })).toBe(2);
    expect(await db.notification.count({ where: { type: 'INVITE_REDEEMED', parentId: user.id } })).toBeGreaterThan(0);
  });

  it('a dead link or a taken email is refused before any account is made', async () => {
    const made = await makeInvite();
    as('u_admin');
    ok(await invites.revokeInvite({ inviteId: made.invite.id }));
    const email = `links.dead.${n}@example.com`;
    expect(await createAccountFromLink(undefined, form({ token: tokenOf(made.link), name: 'Dead Link', email, password: 'a-good-password' }))).toEqual({ error: LINK_GONE });
    expect(await db.user.findUnique({ where: { email } })).toBeNull();

    const live = await makeInvite();
    const taken = (await db.user.findUniqueOrThrow({ where: { id: 'u_ana' } })).email!;
    expect(await createAccountFromLink(undefined, form({ token: tokenOf(live.link), name: 'Taken', email: taken, password: 'a-good-password' }))).toEqual({
      error: 'There’s already an account with that email. Sign in instead.',
    });
    expect((await findJoinInvite(tokenOf(live.link)))!.status).toBe('ACTIVE');
    expect(await createAccountFromLink(undefined, form({ token: tokenOf(live.link), name: 'Short', email: 'x@example.com', password: 'short' }))).toEqual({ error: 'Use at least 8 characters' });
  });
});

describe('emailInvite (Resend, optional)', () => {
  const fetchMock = vi.fn();
  beforeEach(() => {
    fetchMock.mockReset();
    vi.stubGlobal('fetch', fetchMock);
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    delete process.env.RESEND_API_KEY;
    delete process.env.EMAIL_FROM;
    delete process.env.EMAIL_REPLY_TO;
  });
  const setUp = () => {
    process.env.RESEND_API_KEY = 're_test_key';
    process.env.EMAIL_FROM = 'Mrs. Elliott <hello@example.com>';
    process.env.EMAIL_REPLY_TO = 'reply@example.com';
  };

  it('unset: refused, and nothing is sent', async () => {
    const made = await makeInvite();
    as('u_admin');
    fails(await invites.emailInvite({ inviteId: made.invite.id, link: made.link }), 'INVALID', /Email isn’t set up/);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('set: canEmail, and one POST to Resend with the link spelled out and the reply-to', async () => {
    setUp();
    const made = await makeInvite();
    expect(made.canEmail).toBe(true);
    fetchMock.mockResolvedValue(new Response(JSON.stringify({ id: 'email_1' }), { status: 200 }));
    as('u_admin');
    expect(ok(await invites.emailInvite({ inviteId: made.invite.id, link: made.link }))).toEqual({ sent: true });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('https://api.resend.com/emails');
    expect(init.method).toBe('POST');
    expect((init.headers as Record<string, string>).Authorization).toBe('Bearer re_test_key');
    const body = JSON.parse(init.body as string);
    expect(body).toMatchObject({ from: 'Mrs. Elliott <hello@example.com>', to: [made.invite.parentEmail], subject: 'Mrs. Elliott invited you to Mentoring Minds', reply_to: 'reply@example.com' });
    expect(body.text).toContain(made.link);
    expect(body.text).toMatch(/^Hi Imani,/);
    expect(body.text).toContain('for Zuri and Kofi');
    expect(body.html).toContain(made.link);
  });

  it('a link that isn’t this invite’s, or an invite with no email, is refused and nothing is sent', async () => {
    setUp();
    const made = await makeInvite();
    const other = await makeInvite();
    as('u_admin');
    fails(await invites.emailInvite({ inviteId: made.invite.id, link: other.link }), 'INVALID', /isn’t this invite’s link/);
    fails(await invites.emailInvite({ inviteId: made.invite.id, link: 'https://evil.example.com/x' }), 'INVALID', /isn’t this invite’s link/);
    const noEmail = await makeInvite({ parentEmail: null });
    expect(noEmail.canEmail).toBe(false);
    as('u_admin');
    fails(await invites.emailInvite({ inviteId: noEmail.invite.id, link: noEmail.link }), 'INVALID', /has no email/);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('Resend refuses: SERVER with the plain message, and the reason is logged', async () => {
    setUp();
    const made = await makeInvite();
    fetchMock.mockResolvedValue(new Response('{"message":"domain not verified"}', { status: 403 }));
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    as('u_admin');
    fails(await invites.emailInvite({ inviteId: made.invite.id, link: made.link }), 'SERVER', /^The email didn’t send\. Try again, or use Text it or Copy link\.$/);
    expect(log.mock.calls.flat().join(' ')).toMatch(/domain not verified/);
    log.mockRestore();
  });

  it('only Vienne can send', async () => {
    setUp();
    const made = await makeInvite();
    as('u_ana');
    fails(await invites.emailInvite({ inviteId: made.invite.id, link: made.link }), 'FORBIDDEN');
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe('approval (sign-ups without a link)', () => {
  it('Approve: PREVIEW → ACTIVE opens the conversation and tells the parent once', async () => {
    const parent = await newParent();
    as(parent.id);
    ok(await families.addMyChildren({ children: [{ firstName: 'Amara', grade: 1 }] }));
    expect((await db.user.findUniqueOrThrow({ where: { id: parent.id } })).status).toBe('PREVIEW');
    as('u_admin');
    ok(await families.setParentStatus({ parentId: parent.id, status: 'ACTIVE' }));
    ok(await families.setParentStatus({ parentId: parent.id, status: 'ACTIVE' }));
    expect((await db.user.findUniqueOrThrow({ where: { id: parent.id } })).status).toBe('ACTIVE');
    expect(await db.conversation.count({ where: { parentId: parent.id } })).toBe(1);
    const notices = await db.notification.findMany({ where: { userId: parent.id, type: 'ACCOUNT_APPROVED' } });
    expect(notices).toHaveLength(1);
    expect(notices[0]).toMatchObject({ audience: 'PARENT', title: 'You’re all set', body: 'Mrs. Elliott approved your account. Welcome to Mentoring Minds!' });
  });

  it('un-pausing an ACTIVE family is not an approval: no notice', async () => {
    const parent = await newParent('ACTIVE');
    as('u_admin');
    ok(await families.setParentStatus({ parentId: parent.id, status: 'PAUSED' }));
    ok(await families.setParentStatus({ parentId: parent.id, status: 'ACTIVE' }));
    expect(await db.notification.count({ where: { userId: parent.id, type: 'ACCOUNT_APPROVED' } })).toBe(0);
  });

  it('a paused family is told it is paused, not that it waits for approval (lead edit, Zero)', async () => {
    const paused = await newParent('PAUSED');
    as(paused.id);
    fails(await content.createUpload({ filename: 'a.jpg', mimeType: 'image/jpeg', sizeBytes: 100 }), 'NOT_ACTIVE', /^Your account is paused\. Message Mrs\. Elliott to turn it back on\.$/);
    const waiting = await newParent('PREVIEW');
    as(waiting.id);
    fails(await content.createUpload({ filename: 'a.jpg', mimeType: 'image/jpeg', sizeBytes: 100 }), 'NOT_ACTIVE', /^Mrs\. Elliott approves new families first\./);
  });
});
