/**
 * S50 (Javaris, 2026-12-13): a Zoom Start link carries her own Zoom sign-in (zak). Pasted into Settings or a session,
 * it's saved as its Join link, and one saved before this fix reaches families (Join, /call/<id>, the email's button)
 * only as its Join link. Demo values only: the zak below is a placeholder, not a token.
 */
import { describe, expect, it } from 'vitest';
import { as, db, freshDemo, ok } from './helpers';
import * as scheduling from '@/server/scheduling';
import { joinLink, meetingFor } from '@/lib/validate';

freshDemo();

const MIN = 60000;
const START = 'https://us06web.zoom.us/s/85012345678?pwd=demoPass&zak=demo-not-a-token';
const JOIN = 'https://us06web.zoom.us/j/85012345678?pwd=demoPass';

async function videoSessionIn(minutes: number, meetingUrl: string) {
  const startsAt = new Date(Date.now() + minutes * MIN);
  return db.session.create({
    data: { studentId: 's_noah', subjectId: 'sub_math', mode: 'VIDEO', meetingUrl, requestedById: 'u_admin', startsAt, endsAt: new Date(startsAt.getTime() + 45 * MIN), durationMin: 45, status: 'CONFIRMED', confirmedAt: new Date() },
  });
}

describe('a Zoom Start link becomes its Join link', () => {
  it('joinLink: /s/ and the web client’s start become /j/, zak goes, the passcode stays; anything else is untouched', () => {
    expect(joinLink(START)).toBe(JOIN);
    expect(joinLink('https://zoom.us/s/123456789?zak=demo')).toBe('https://zoom.us/j/123456789');
    expect(joinLink('https://us02web.zoom.us/wc/123456789/start?zak=demo&pwd=p')).toBe('https://us02web.zoom.us/j/123456789?pwd=p');
    expect(joinLink('https://us02web.zoom.us/j/123456789?ZAK=demo&pwd=p')).toBe('https://us02web.zoom.us/j/123456789?pwd=p');
    expect(joinLink('https://zoom.com/s/123456789')).toBe('https://zoom.com/j/123456789');
    for (const same of [JOIN, 'https://us06web.zoom.us/my/mrselliott', 'https://meet.google.com/abc-defg-hij', 'https://example.com/s/123?zak=demo', 'not a link'])
      expect(joinLink(same), same).toBe(same);
  });

  it('Settings and a session’s own link save the Join link', async () => {
    as('u_admin');
    const before = ok(await scheduling.getSettings()).defaultMeetingUrl;
    expect(ok(await scheduling.updateSettings({ defaultMeetingUrl: START })).defaultMeetingUrl).toBe(JOIN);
    expect(JSON.stringify(await db.settings.findUniqueOrThrow({ where: { id: 1 } }))).not.toContain('zak');
    const s = await videoSessionIn(60, 'https://us06web.zoom.us/j/11111111111');
    ok(await scheduling.setMeetingUrl({ sessionId: s.id, meetingUrl: START }));
    expect((await db.session.findUniqueOrThrow({ where: { id: s.id } })).meetingUrl).toBe(JOIN);
    ok(await scheduling.updateSettings({ defaultMeetingUrl: before }));
  });

  it('a Start link saved before the fix reaches the family, the call page and the email only as its Join link', async () => {
    const s = await videoSessionIn(5, START);
    expect(meetingFor(START, { defaultMeetingUrl: null })).toBe(JOIN); // the email's button (lib/notify.ts) and /call/<id>
    expect(meetingFor('https://us06web.zoom.us/chat/invite/demo', { defaultMeetingUrl: START })).toBe(JOIN);
    as('u_grace');
    expect(ok(await scheduling.listSessions({ studentId: 's_noah' })).find((x) => x.id === s.id)?.meetingUrl).toBe(JOIN);
    expect(ok(await scheduling.joinCall({ sessionId: s.id })).meetingUrl).toBe(JOIN);
  });
});
