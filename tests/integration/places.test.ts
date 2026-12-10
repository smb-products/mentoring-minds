/** Vienne keeps her own list of places to meet, and can book one that isn't on it. */
import { afterEach, describe, expect, it } from 'vitest';
import { as, db, fails, freshDemo, ok } from './helpers';
import * as scheduling from '@/server/scheduling';

freshDemo();
const at = (days: number) => new Date(Math.ceil((Date.now() + days * 86400000) / 3600000) * 3600000 + 5 * 60000).toISOString();

it('she adds a place, families see it, and taking it off the list leaves booked sessions there', async () => {
  as('u_admin');
  const place = ok(await scheduling.addLocation({ name: '  Pine Street Library ', kind: 'LIBRARY' }));
  expect(place).toMatchObject({ name: 'Pine Street Library', address: null, active: true });
  fails(await scheduling.addLocation({ name: 'pine street library', kind: 'LIBRARY' }), 'INVALID', /already on your list/);
  fails(await scheduling.addLocation({ name: ' ', kind: 'LIBRARY' }), 'INVALID', /name/);
  const s = ok(await scheduling.createSessionAsAdmin({ studentId: 's_mateo', locationId: place.id, startsAt: at(50), durationMin: 30 }));

  as('u_ana');
  expect(ok(await scheduling.listLocations()).map((l) => l.name)).toContain('Pine Street Library');
  fails(await scheduling.addLocation({ name: 'Mine', kind: 'LIBRARY' }), 'FORBIDDEN');
  fails(await scheduling.removeLocation({ locationId: place.id }), 'FORBIDDEN');

  as('u_admin');
  ok(await scheduling.removeLocation({ locationId: place.id }));
  fails(await scheduling.removeLocation({ locationId: place.id }), 'NOT_FOUND');
  expect(ok(await scheduling.listLocations()).map((l) => l.name)).not.toContain('Pine Street Library');
  expect(await db.session.findUniqueOrThrow({ where: { id: s.id } })).toMatchObject({ locationId: place.id });
  // Adding it back is the same place, not a second one.
  expect(ok(await scheduling.addLocation({ name: 'Pine Street Library', kind: 'LIBRARY' })).id).toBe(place.id);
});

it('a family’s home never keeps an address on the list', async () => {
  as('u_admin');
  expect(ok(await scheduling.addLocation({ name: 'In-home', kind: 'HOME', address: 'somewhere' })).address).toBeNull();
});

it('only she can book a place that isn’t on the list, and she has to say where', async () => {
  as('u_admin');
  const s = ok(await scheduling.createSessionAsAdmin({ studentId: 's_mateo', locationId: null, address: 'Riverside Park', startsAt: at(51), durationMin: 30 }));
  expect(s).toMatchObject({ mode: 'IN_PERSON', location: null, address: 'Riverside Park' });
  fails(await scheduling.createSessionAsAdmin({ studentId: 's_mateo', locationId: null, address: ' ', startsAt: at(52), durationMin: 30 }), 'INVALID', /location/i);
  expect((await db.notification.findFirstOrThrow({ where: { userId: 'u_ana', type: 'SESSION_CONFIRMED' }, orderBy: { createdAt: 'desc' } })).body).toContain('Riverside Park');

  as('u_ana');
  fails(await scheduling.requestSession({ studentId: 's_mateo', locationId: null, address: 'Anywhere', startsAt: at(5), durationMin: 45 }), 'INVALID', /location/i);
});

it('a video call needs no place: with an empty list the form sends a blank one', async () => {
  as('u_ana');
  const range = { from: at(1), to: at(20) };
  ok(await scheduling.getOpenSlots({ durationMin: 45, mode: 'VIDEO', locationId: '', ...range }));
  fails(await scheduling.getOpenSlots({ durationMin: 45, mode: 'IN_PERSON', locationId: '', ...range }), 'INVALID', /location/i);
});

it('only an active family sees the list', async () => {
  for (const status of ['PREVIEW', 'PAUSED'] as const) {
    await db.user.update({ where: { id: 'u_ana' }, data: { status } });
    as('u_ana');
    fails(await scheduling.listLocations(), 'NOT_ACTIVE');
  }
  await db.user.update({ where: { id: 'u_ana' }, data: { status: 'ACTIVE' } });
  ok(await scheduling.listLocations());
});

describe('places the app offers before she saves any', () => {
  const names = async () => ok(await scheduling.listLocations()).map((l) => l.name);
  const empty = () => db.$transaction([db.session.updateMany({ data: { locationId: null } }), db.location.deleteMany()]);
  afterEach(() => {
    delete process.env.MEETING_PLACES;
  });

  it('In-home always, and the ones set on the server; booking at one saves it', async () => {
    await empty();
    as('u_admin');
    expect(await names()).toEqual(['In-home']);
    process.env.MEETING_PLACES = ' North Example Library; South Example Library ;;north example library';
    expect(await names()).toEqual(['North Example Library', 'South Example Library', 'In-home']);
    expect(await db.location.count()).toBe(0); // looking saves nothing

    const s = ok(await scheduling.createSessionAsAdmin({ studentId: 's_mateo', locationId: 'place:South Example Library', startsAt: at(53), durationMin: 30 }));
    expect(s.location).toMatchObject({ name: 'South Example Library', kind: 'LIBRARY' });
    // Still one of it, saved or not; a screen that loaded before finds the same one.
    expect((await names()).filter((n) => n === 'South Example Library')).toHaveLength(1);
    const again = ok(await scheduling.createSessionAsAdmin({ studentId: 's_mateo', locationId: 'place:South Example Library', startsAt: at(54), durationMin: 30 }));
    expect(again.location?.id).toBe(s.location?.id);
    fails(await scheduling.createSessionAsAdmin({ studentId: 's_mateo', locationId: 'place:Made Up', startsAt: at(55), durationMin: 30 }), 'INVALID', /location/i);
  });

  it('taken off the list, it stays off, and can come back', async () => {
    await empty();
    as('u_admin');
    process.env.MEETING_PLACES = 'North Example Library';
    ok(await scheduling.removeLocation({ locationId: 'place:North Example Library' }));
    ok(await scheduling.removeLocation({ locationId: 'place:In-home' }));
    expect(await names()).toEqual([]);
    ok(await scheduling.addLocation({ name: 'North Example Library', kind: 'LIBRARY' }));
    expect(await names()).toEqual(['North Example Library']);
  });

  it('a home visit: she can leave off the address, a family can’t', async () => {
    await empty();
    as('u_admin');
    const s = ok(await scheduling.createSessionAsAdmin({ studentId: 's_mateo', locationId: 'place:In-home', startsAt: at(56), durationMin: 30 }));
    expect(s).toMatchObject({ location: { kind: 'HOME' }, address: null });
    as('u_ana');
    fails(await scheduling.requestSession({ studentId: 's_mateo', locationId: s.location!.id, startsAt: at(5), durationMin: 45 }), 'INVALID', /address/);
  });
});
