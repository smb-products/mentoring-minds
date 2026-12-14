/** Session news reaches families (and Mrs. Elliott) by email, not only in the app. Resend is a stubbed fetch. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { as, db, fails, freshDemo, ok, upcomingSession } from './helpers';
import * as scheduling from '@/server/scheduling';
import { sendSessionReminders } from '@/lib/jobs';

freshDemo();
const fetchMock = vi.fn();
beforeEach(() => {
  fetchMock.mockReset();
  fetchMock.mockImplementation(async () => new Response('{"id":"e"}', { status: 200 }));
  vi.stubGlobal('fetch', fetchMock);
  process.env.RESEND_API_KEY = 're_test_key';
  process.env.EMAIL_FROM = 'Mrs. Elliott <hello@example.com>';
});
afterEach(() => {
  vi.unstubAllGlobals();
  delete process.env.RESEND_API_KEY;
  delete process.env.EMAIL_FROM;
});

type Mail = { to: string[]; subject: string; text: string; html: string };
const mails = (): Mail[] => fetchMock.mock.calls.map(([, init]) => JSON.parse((init as RequestInit).body as string));
const sent = async (n: number) => {
  await vi.waitFor(() => expect(mails()).toHaveLength(n));
  return mails();
};
/** 3:05 PM in Miami, `days` from now: off the demo's own start times. */
const at = (days: number) => `${new Date(Date.now() + days * 86400000).toISOString().slice(0, 10)}T20:05:00.000Z`;
const book = (days: number, over = {}) => scheduling.createSessionAsAdmin({ studentId: 's_mateo', locationId: 'loc_library', startsAt: at(days), durationMin: 45, ...over });

describe('a parent', () => {
  it('is emailed a new session: who, when in Miami time, where, and a link to it', async () => {
    as('u_admin');
    const s = ok(await book(60));
    const [m] = await sent(1);
    const ana = await db.user.findUniqueOrThrow({ where: { id: 'u_ana' } });
    expect(m.to).toEqual([ana.email]);
    expect(m.subject).toBe('New session booked for Mateo');
    const when = new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', weekday: 'long', month: 'long', day: 'numeric' }).format(new Date(s.startsAt));
    for (const part of [m.text, m.html]) {
      expect(part).toContain(when);
      expect(part).toMatch(/[34]:05.PM/); // 3:05 in winter, 4:05 in summer
      expect(part).toContain('Coral Pines Library');
      expect(part).toContain('45 minutes');
      expect(part).toContain('/parent/sessions');
    }
  });

  it('is emailed when it’s moved, and when it’s cancelled, with the reason', async () => {
    as('u_admin');
    const s = ok(await book(61));
    await sent(1);
    ok(await scheduling.rescheduleSession({ sessionId: s.id, startsAt: at(62) }));
    await sent(2);
    ok(await scheduling.cancelSession({ sessionId: s.id, reason: 'I’m <sick>' }));
    const all = await sent(3);
    expect(all.map((m) => m.subject)).toEqual(['New session booked for Mateo', 'Mrs. Elliott moved Mateo’s session', 'Mrs. Elliott cancelled Mateo’s session']);
    expect(all[2].text).toContain('Note: I’m <sick>');
    expect(all[2].html).toContain('&lt;sick&gt;');
  });

  it('never gets a home address in an email', async () => {
    as('u_admin');
    ok(await book(63, { locationId: 'loc_home', address: '18 Secret Lane' }));
    const [m] = await sent(1);
    expect(m.text + m.html).not.toContain('Secret Lane');
    expect(m.text).toContain('Where: At home');
  });

  it('gets a typed place by name', async () => {
    as('u_admin');
    ok(await book(64, { locationId: null, address: 'Riverside Park' }));
    expect((await sent(1))[0].text).toContain('Where: Riverside Park');
  });

  it('is emailed the reminder, once', async () => {
    const s = await upcomingSession();
    await db.session.updateMany({ data: { reminderSentAt: new Date() } });
    await db.session.update({ where: { id: s.id }, data: { reminderSentAt: null } });
    const now = new Date(s.startsAt.getTime() - 6 * 3600000);
    await sendSessionReminders(now);
    expect((await sent(1))[0].subject).toMatch(/^Reminder: /);
    await sendSessionReminders(now);
    await new Promise((r) => setTimeout(r, 100));
    expect(mails()).toHaveLength(1);
  });
});

it('Mrs. Elliott is emailed a request, and the family her answer', async () => {
  as('u_ana');
  const slots = ok(await scheduling.getOpenSlots({ durationMin: 45, locationId: 'loc_library', from: new Date().toISOString(), to: new Date(Date.now() + 25 * 86400000).toISOString() }));
  const s = ok(await scheduling.requestSession({ studentId: 's_mateo', locationId: 'loc_library', startsAt: slots[slots.length - 1].startsAt, durationMin: 45, parentNote: 'Fractions please' }));
  const [m] = await sent(1);
  const admin = await db.user.findUniqueOrThrow({ where: { id: 'u_admin' } });
  expect(m).toMatchObject({ to: [admin.email], subject: 'New request from Ana Mendoza' });
  expect(m.text).toContain('Fractions please');
  expect(m.text).toContain('/admin/schedule');
  as('u_admin');
  ok(await scheduling.confirmSession({ sessionId: s.id }));
  expect((await sent(2))[1].subject).toBe('Mrs. Elliott confirmed Mateo’s session');
});

it('a refused email never stops the booking; a busy Resend is tried again; off means off', async () => {
  as('u_admin');
  const quiet = vi.spyOn(console, 'error').mockImplementation(() => {});
  fetchMock.mockImplementation(async () => new Response('no', { status: 403 }));
  ok(await book(65));
  await sent(1);
  quiet.mockRestore();

  fetchMock.mockReset();
  fetchMock.mockImplementationOnce(async () => new Response('slow down', { status: 429 })).mockImplementation(async () => new Response('{}', { status: 200 }));
  ok(await book(66));
  await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2), { timeout: 4000 });

  fetchMock.mockReset();
  delete process.env.RESEND_API_KEY;
  ok(await book(67));
  await new Promise((r) => setTimeout(r, 150));
  expect(fetchMock).not.toHaveBeenCalled();
});

it('a booking that fails emails nobody', async () => {
  as('u_admin');
  fails(await book(68, { locationId: 'nowhere' }), 'INVALID');
  await new Promise((r) => setTimeout(r, 100));
  expect(mails()).toHaveLength(0);
});
