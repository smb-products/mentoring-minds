/**
 * S50 holdouts: every family's way to a session link, for the right family and the wrong people; the Join button in
 * the emails; and wrong input. The zak and passcode are placeholders. Demo data only.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { as, db, fails, freshDemo, ok, valuesOf } from '../integration/helpers';
import * as accounts from '@/server/accounts';
import * as dashboard from '@/server/dashboard';
import * as families from '@/server/families';
import * as scheduling from '@/server/scheduling';

freshDemo();

const MIN = 60000;
const DAY = 24 * 60 * MIN;
const START = 'https://us06web.zoom.us/s/85099999999?pwd=holdoutPass&zak=holdout-placeholder';
const JOIN = 'https://us06web.zoom.us/j/85099999999?pwd=holdoutPass';
const HOST_PART = /85099999999|zak|holdout-placeholder/;

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

/** Every session read a family's screens make, with refusals kept: they're sent too. */
async function reads(userId: string | null, studentId: string, parentId: string, sessionId: string) {
  as(userId);
  return {
    listSessions: await scheduling.listSessions({ studentId }),
    ownList: await scheduling.listSessions({}),
    overview: await dashboard.getParentOverview({ studentId }),
    family: await families.getFamily({ parentId }),
    calls: await accounts.myVideoCalls(),
    join: await scheduling.joinCall({ sessionId }),
  };
}

const linksIn = (x: unknown) => [...new Set(valuesOf(x, 'meetingUrl').filter(Boolean))];

/** Catches the mail instead of sending it. */
function mailbox() {
  const sent: { to: string; subject: string; text: string; html: string }[] = [];
  vi.stubEnv('RESEND_API_KEY', 're_holdout_placeholder');
  vi.stubEnv('EMAIL_FROM', 'holdout@example.com');
  vi.stubGlobal('fetch', async (_url: unknown, init: { body: string }) => {
    const m = JSON.parse(init.body);
    sent.push({ ...m, to: m.to[0] });
    return new Response('{}', { status: 200 });
  });
  return sent;
}

describe('S50 holdouts', () => {
  it('a Start link already saved gives the family and the child only the Join link, and nobody else any link', async () => {
    as('u_admin');
    const login = ok(await accounts.createStudentLogin({ studentId: 's_noah' }));
    const child = (await db.user.findFirstOrThrow({ where: { username: login.username } })).id;
    // Saved the old way: on Settings and on the session, straight in the database.
    await db.settings.update({ where: { id: 1 }, data: { defaultMeetingUrl: START } });
    await db.session.update({ where: { id: 'ses_live' }, data: { meetingUrl: START, startsAt: new Date(Date.now() + 5 * MIN), endsAt: new Date(Date.now() + 50 * MIN), status: 'CONFIRMED' } });

    for (const who of ['u_grace', child]) {
      const got = await reads(who, 's_noah', 'u_grace', 'ses_live');
      const links = linksIn(got);
      expect(links, who).toContain(JOIN);
      expect(JSON.stringify(got), who).not.toMatch(/zak|holdout-placeholder|\/s\/85099999999/);
    }
    expect(ok((await reads('u_grace', 's_noah', 'u_grace', 'ses_live')).join).meetingUrl).toBe(JOIN);
    expect(ok((await reads(child, 's_noah', 'u_grace', 'ses_live')).calls).map((s) => s.meetingUrl)).toContain(JOIN);

    // Another parent, a PREVIEW parent and someone signed out, asking for Noah and Grace's things.
    for (const who of ['u_ana', 'u_tom', null]) {
      const got = await reads(who, 's_noah', 'u_grace', 'ses_live');
      expect(JSON.stringify(got), String(who)).not.toMatch(HOST_PART);
      expect(got.join.ok, String(who)).toBe(false);
      // The list is the caller's own children only: empty, or refused when signed out.
      expect(got.listSessions.ok ? got.listSessions.data : [], String(who)).toEqual([]);
    }
    as(null);
    expect(JSON.stringify(await scheduling.getSettings())).not.toMatch(HOST_PART);
    as('u_grace');
    expect(JSON.stringify(await scheduling.getSettings())).not.toMatch(HOST_PART);

    // A paused family keeps its list, with no link at all.
    await db.user.update({ where: { id: 'u_grace' }, data: { status: 'PAUSED' } });
    const paused = await reads('u_grace', 's_noah', 'u_grace', 'ses_live');
    expect(JSON.stringify(paused)).not.toMatch(HOST_PART);
    await db.user.update({ where: { id: 'u_grace' }, data: { status: 'ACTIVE' } });
  });

  it('a Start link she pastes reaches the family’s email only as the Join link, from Settings and from a new booking', async () => {
    const grace = (await db.user.findUniqueOrThrow({ where: { id: 'u_grace' } })).email!;
    const old = 'https://us06web.zoom.us/j/11111111111';
    await db.settings.update({ where: { id: 1 }, data: { defaultMeetingUrl: old } });
    await db.session.update({ where: { id: 'ses_live' }, data: { meetingUrl: old } });
    const sent = mailbox();

    as('u_admin');
    ok(await scheduling.updateSettings({ defaultMeetingUrl: START }));
    await vi.waitFor(() => expect(sent.filter((m) => m.to === grace && m.subject.includes('New video link')).length).toBeGreaterThan(0), { timeout: 5000 });

    const before = sent.length;
    const startsAt = new Date(Date.now() + 9 * DAY);
    startsAt.setUTCHours(17, 7, 0, 0);
    // The demo sessions move with today's date, so at some times of day this slot overlaps one (T3). The test is about
    // the link, not the time: on SLOT_TAKEN, try the same time a day later.
    let made = await scheduling.createSessionAsAdmin({ studentId: 's_noah', mode: 'VIDEO', meetingUrl: START, startsAt: startsAt.toISOString(), durationMin: 45 });
    for (let day = 1; day < 14 && !made.ok && made.code === 'SLOT_TAKEN'; day++) {
      made = await scheduling.createSessionAsAdmin({ studentId: 's_noah', mode: 'VIDEO', meetingUrl: START, startsAt: new Date(startsAt.getTime() + day * DAY).toISOString(), durationMin: 45 });
    }
    const booked = ok(made);
    expect((await db.session.findUniqueOrThrow({ where: { id: booked.id } })).meetingUrl).toBe(JOIN);
    await vi.waitFor(() => expect(sent.slice(before).some((m) => m.to === grace)).toBe(true), { timeout: 5000 });

    for (const m of sent.filter((x) => x.to === grace)) {
      expect(m.text, m.subject).toContain(`Join on Zoom: ${JOIN}`);
      expect(m.html, m.subject).toContain('/j/85099999999');
      expect(m.text + m.html, m.subject).not.toMatch(/zak|holdout-placeholder|\/s\/85099999999/);
    }
  });

  it('wrong input is refused in plain words and saves nothing; a family can’t set a link', async () => {
    as('u_admin');
    await db.settings.update({ where: { id: 1 }, data: { defaultMeetingUrl: JOIN } });
    const http = START.replace('https:', 'http:');
    const chat = 'https://us06web.zoom.us/chat/invite/holdout?zak=holdout-placeholder';
    const startsAt = new Date(Date.now() + 11 * DAY).toISOString();
    const count = await db.session.count();
    for (const [link, message] of [[http, /should start with https:\/\//], [chat, /chat or account link/]] as const) {
      fails(await scheduling.updateSettings({ defaultMeetingUrl: link }), 'INVALID', message);
      fails(await scheduling.setMeetingUrl({ sessionId: 'ses_live', meetingUrl: link }), 'INVALID', message);
      fails(await scheduling.createSessionAsAdmin({ studentId: 's_noah', mode: 'VIDEO', meetingUrl: link, startsAt, durationMin: 45 }), 'INVALID', message);
    }
    expect((await db.settings.findUniqueOrThrow({ where: { id: 1 } })).defaultMeetingUrl).toBe(JOIN);
    expect(await db.session.count()).toBe(count);

    for (const who of ['u_grace', 'u_ana', 'u_tom', null]) {
      as(who);
      expect((await scheduling.updateSettings({ defaultMeetingUrl: START })).ok, String(who)).toBe(false);
      expect((await scheduling.setMeetingUrl({ sessionId: 'ses_live', meetingUrl: START })).ok, String(who)).toBe(false);
    }
    expect((await db.settings.findUniqueOrThrow({ where: { id: 1 } })).defaultMeetingUrl).toBe(JOIN);
  });
});
