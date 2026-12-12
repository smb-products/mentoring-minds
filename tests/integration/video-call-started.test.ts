/**
 * When Mrs. Elliott opens a video call before the family, the parent is told it's time to join
 * (in the app, on the phone and by email). Only once, and never when the family was there first.
 */
import { describe, expect, it } from 'vitest';
import { as, db, freshDemo, ok, upcomingSession } from './helpers';
import * as scheduling from '@/server/scheduling';

freshDemo();

const MIN = 60000;

async function videoSessionIn(minutes: number) {
  const s = await upcomingSession({ parentId: 'u_grace', mode: 'VIDEO', minHoursAway: 30 });
  const startsAt = new Date(Date.now() + minutes * MIN);
  await db.session.update({ where: { id: s.id }, data: { startsAt, endsAt: new Date(startsAt.getTime() + s.durationMin * MIN), callStartedAt: null } });
  return s;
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
});
