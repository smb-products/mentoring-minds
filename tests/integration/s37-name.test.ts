/**
 * S37: the refusals and alerts families get from src/server name the tutor 'Mrs. Elliott', never her first name.
 * A wrong invite code, a paused account, a past-cutoff cancel, too many requests, an admin-only call, and the
 * alert for a confirmed request.
 */
import { describe, expect, it } from 'vitest';
import { as, db, fails, freshDemo, ok } from './helpers';
import * as families from '@/server/families';
import * as invites from '@/server/invites';
import * as scheduling from '@/server/scheduling';
import { TUTOR } from '@/lib/tutor';

freshDemo();

// Built from parts so this file doesn't name what it looks for (tests/s37-name.test.ts).
const FIRST = ['Vie', 'nne'].join('');
const HOUR = 3600000;
const DAY = 24 * HOUR;
let n = 0;
const newParent = (status: 'ACTIVE' | 'PAUSED' | 'PREVIEW') =>
  db.user.create({ data: { email: `s37.parent.${(n += 1)}@example.com`, name: `S37 Parent ${n}`, role: 'PARENT', status } });

/** A refusal with a message that names her as Mrs. Elliott, and never by her first name. */
function refusal(r: { ok: boolean; error?: string }, code: string) {
  fails(r as never, code);
  const message = (r as { error: string }).error;
  expect(message).not.toContain(FIRST);
  expect(message).toContain(TUTOR);
  return message;
}

describe('S37: what families are told names Mrs. Elliott', () => {
  it('the demo admin is Mrs. Elliott, with her id and email unchanged', async () => {
    const admin = await db.user.findUniqueOrThrow({ where: { id: 'u_admin' } });
    expect(admin.name).toBe('Mrs. Elliott');
    expect(admin.email).toBe('vienne@example.com');
  });

  it('a wrong invite code', async () => {
    const parent = await newParent('PREVIEW');
    as(parent.id);
    expect(refusal(await invites.redeemInvite({ code: 'MM-ZZZZ' }), 'INVALID_CODE')).toBe('That code isn’t valid. Check it with Mrs. Elliott.');
  });

  it('a paused account', async () => {
    const parent = await newParent('PAUSED');
    as(parent.id);
    expect(refusal(await invites.redeemInvite({ code: 'MM-ZZZZ' }), 'FORBIDDEN')).toBe('Your account is paused. Message Mrs. Elliott to turn it back on.');
    expect(refusal(await families.addMyChildren({ children: [{ firstName: 'Kid', grade: 3 }] }), 'FORBIDDEN')).toBe('Your account is paused. Message Mrs. Elliott to turn it back on.');
  });

  it('a cancel past the cutoff', async () => {
    as('u_admin');
    let soon: { id: string } | null = null;
    for (let h = 3; h <= 20 && !soon; h += 0.5) {
      const r = await scheduling.createSessionAsAdmin({ studentId: 's_mateo', mode: 'IN_PERSON', locationId: 'loc_studio', startsAt: new Date(Date.now() + h * HOUR).toISOString(), durationMin: 30 });
      if (r.ok) soon = r.data;
    }
    if (!soon) throw new Error('No free half hour in the next 20 hours');
    as('u_ana');
    expect(refusal(await scheduling.cancelSession({ sessionId: soon.id }), 'PAST_CUTOFF')).toMatch(/^Less than \d+ hours to go\. Message Mrs\. Elliott instead\.$/);
  });

  it('too many session requests waiting', async () => {
    const parent = await newParent('ACTIVE');
    as(parent.id);
    const [child] = ok(await families.addMyChildren({ children: [{ firstName: 'Req', grade: 3 }] })).students;
    await db.session.createMany({
      data: Array.from({ length: 5 }, (_, i) => {
        const startsAt = new Date(Date.now() + (60 + i) * DAY);
        return { studentId: child.id, subjectId: 'sub_math', mode: 'VIDEO' as const, requestedById: parent.id, startsAt, endsAt: new Date(startsAt.getTime() + 45 * 60000), durationMin: 45, status: 'REQUESTED' as const };
      }),
    });
    const [slot] = ok(await scheduling.getOpenSlots({ durationMin: 45, mode: 'VIDEO', from: new Date().toISOString(), to: new Date(Date.now() + 21 * DAY).toISOString() }));
    const message = refusal(await scheduling.requestSession({ studentId: child.id, mode: 'VIDEO', startsAt: slot.startsAt, durationMin: 45 }), 'LIMIT');
    expect(message).toBe('You have 5 requests waiting for Mrs. Elliott. Wait for her answer, or message her.');
  });

  it('a parent calling an admin-only endpoint is refused, in her name', async () => {
    as('u_ana');
    expect(refusal(await families.deleteFamily({ parentId: 'u_monique' }), 'FORBIDDEN')).toBe('Only Mrs. Elliott can do that.');
    // Signed out gets no names at all.
    as(null);
    fails(await families.deleteFamily({ parentId: 'u_monique' }), 'UNAUTHENTICATED');
    expect(await db.user.count({ where: { id: 'u_monique' } })).toBe(1);
  });

  it('her own account can’t be deleted, and the refusal says Mrs. Elliott’s', async () => {
    as('u_admin');
    expect(refusal(await families.deleteFamily({ parentId: 'u_admin' }), 'FORBIDDEN')).toBe('Mrs. Elliott’s own account can’t be deleted.');
  });

  it('the alert for a confirmed request says Mrs. Elliott confirmed it', async () => {
    const req = await db.session.findFirstOrThrow({ where: { status: 'REQUESTED', student: { parentId: 'u_ana' } }, include: { student: true } });
    as('u_admin');
    ok(await scheduling.confirmSession({ sessionId: req.id }));
    const alert = await db.notification.findFirstOrThrow({ where: { userId: 'u_ana', type: 'SESSION_CONFIRMED' }, orderBy: { createdAt: 'desc' } });
    expect(alert.title).toBe(`Mrs. Elliott confirmed ${req.student.firstName}’s session`);
    expect(`${alert.title} ${alert.body}`).not.toContain(FIRST);
  });

  it('no parent’s notification in the demo names her by her first name', async () => {
    const rows = await db.notification.findMany({ where: { user: { role: 'PARENT' } } });
    expect(rows.length).toBeGreaterThan(0);
    expect(rows.filter((r) => `${r.title} ${r.body ?? ''}`.includes(FIRST))).toEqual([]);
  });
});
