/**
 * When Mrs. Elliott opens a video call before the family, the parent is told it's time to join
 * (in the app, on the phone and by email). Only once, and never when the family was there first.
 */
import { describe, expect, it } from 'vitest';
import { as, db, freshDemo, ok } from './helpers';
import * as scheduling from '@/server/scheduling';
import { ANY_TIME_MIN } from '@/lib/call-window';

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

  it('with “Any time after booking”, a family joins a call days ahead and sees its link', async () => {
    as('u_admin');
    ok(await scheduling.updateSettings({ joinOpensMin: ANY_TIME_MIN }));
    const s = await videoSessionIn(3 * 24 * 60);
    as('u_grace');
    expect(ok(await scheduling.listSessions({ studentId: 's_noah' })).find((x) => x.id === s.id)?.meetingUrl).toBe('https://us02web.zoom.us/j/12345678901');
    expect(ok(await scheduling.joinCall({ sessionId: s.id })).meetingUrl).toBe('https://us02web.zoom.us/j/12345678901');
    as('u_admin');
    ok(await scheduling.updateSettings({ joinOpensMin: 15 }));
  });

  it('a new link in Settings moves upcoming calls that used the old one, and tells the family; a link set on one session stays', async () => {
    as('u_admin');
    const OLD = 'https://us02web.zoom.us/j/12345678901';
    const NEW = 'https://us06web.zoom.us/j/99999999999?pwd=demo';
    ok(await scheduling.updateSettings({ defaultMeetingUrl: OLD }));
    const follows = await videoSessionIn(3 * 24 * 60);
    await db.session.update({ where: { id: follows.id }, data: { meetingUrl: OLD } });
    const own = await videoSessionIn(4 * 24 * 60);
    await db.session.update({ where: { id: own.id }, data: { meetingUrl: 'https://meet.google.com/own-room' } });
    ok(await scheduling.updateSettings({ defaultMeetingUrl: NEW }));
    expect((await db.session.findUniqueOrThrow({ where: { id: follows.id } })).meetingUrl).toBe(NEW);
    expect((await db.session.findUniqueOrThrow({ where: { id: own.id } })).meetingUrl).toBe('https://meet.google.com/own-room');
    expect(await db.notification.count({ where: { userId: 'u_grace', title: 'New video link for Noah’s session' } })).toBeGreaterThanOrEqual(1);
    ok(await scheduling.updateSettings({ defaultMeetingUrl: OLD }));
  });
});
