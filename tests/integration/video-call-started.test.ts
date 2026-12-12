/**
 * When Mrs. Elliott opens a video call before the family, the parent is told it's time to join
 * (in the app, on the phone and by email). Only once, and never when the family was there first.
 */
import { describe, expect, it } from 'vitest';
import { as, db, freshDemo, ok } from './helpers';
import * as scheduling from '@/server/scheduling';

freshDemo();

const MIN = 60000;

/** A new confirmed video session for Noah (Grace's son) starting `minutes` from now: each test gets its own. */
async function videoSessionIn(minutes: number) {
  const startsAt = new Date(Date.now() + minutes * MIN);
  return db.session.create({
    data: { studentId: 's_noah', subjectId: 'sub_math', mode: 'VIDEO', meetingUrl: 'https://us02web.zoom.us/j/12345678901', requestedById: 'u_admin', startsAt, endsAt: new Date(startsAt.getTime() + 45 * MIN), durationMin: 45, status: 'CONFIRMED', confirmedAt: new Date() },
  });
}

const alerts = () => db.notification.findMany({ where: { userId: 'u_grace', type: 'SESSION_CALL_STARTED' } });

describe('the call is ready', () => {
  it('Mrs. Elliott joins first: the parent gets one alert, however often she presses Join', async () => {
    await db.notification.deleteMany({ where: { type: 'SESSION_CALL_STARTED' } });
    const s = await videoSessionIn(5);
    as('u_admin');
    ok(await scheduling.joinCall({ sessionId: s.id }));
    ok(await scheduling.joinCall({ sessionId: s.id }));
    const rows = await alerts();
    expect(rows).toHaveLength(1);
    expect(rows[0].title).toMatch(/video call is ready/);
    expect(rows[0].body).toMatch(/tap Join call/);
    expect(rows[0].audience).toBe('PARENT');
  });

  it('the family joins first: nobody is alerted, not even when Mrs. Elliott joins after', async () => {
    await db.notification.deleteMany({ where: { type: 'SESSION_CALL_STARTED' } });
    const s = await videoSessionIn(5);
    as('u_grace');
    ok(await scheduling.joinCall({ sessionId: s.id }));
    as('u_admin');
    ok(await scheduling.joinCall({ sessionId: s.id }));
    expect(await db.notification.count({ where: { type: 'SESSION_CALL_STARTED' } })).toBe(0);
  });

  it('a paused family isn’t told to join a call it can’t open', async () => {
    await db.notification.deleteMany({ where: { type: 'SESSION_CALL_STARTED' } });
    const s = await videoSessionIn(5);
    await db.user.update({ where: { id: 'u_grace' }, data: { status: 'PAUSED' } });
    as('u_admin');
    ok(await scheduling.joinCall({ sessionId: s.id }));
    await db.user.update({ where: { id: 'u_grace' }, data: { status: 'ACTIVE' } });
    expect(await db.notification.count({ where: { type: 'SESSION_CALL_STARTED' } })).toBe(0);
  });

  it('a Zoom Start link becomes the Join link: saved that way, and a family never gets her sign-in', async () => {
    const START = 'https://us05web.zoom.us/s/81234567890?zak=her-sign-in&pwd=abc';
    const JOIN = 'https://us05web.zoom.us/j/81234567890?pwd=abc';
    const s = await videoSessionIn(5);
    as('u_admin');
    expect(ok(await scheduling.setMeetingUrl({ sessionId: s.id, meetingUrl: START })).meetingUrl).toBe(JOIN);
    // One saved before 2026-12-12, straight in the database: families still get the Join link.
    await db.session.update({ where: { id: s.id }, data: { meetingUrl: START } });
    as('u_grace');
    expect(ok(await scheduling.listSessions({ studentId: 's_noah' })).find((x) => x.id === s.id)?.meetingUrl).toBe(JOIN);
    expect(ok(await scheduling.joinCall({ sessionId: s.id })).meetingUrl).toBe(JOIN);
    as('u_admin');
    expect(ok(await scheduling.joinCall({ sessionId: s.id })).meetingUrl).toBe(START); // she starts it as the host
  });
});
