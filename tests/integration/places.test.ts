/** Vienne keeps her own list of places to meet, and can book one that isn't on it. */
import { beforeEach, expect, it } from 'vitest';
import { as, db, fails, freshDemo, ok } from './helpers';
import * as scheduling from '@/server/scheduling';

beforeEach(freshDemo);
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
