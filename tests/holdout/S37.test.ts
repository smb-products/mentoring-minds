/**
 * S37 holdout: the alerts and reads the ticket's tests don't walk. Everything the tutor does to Ana's family and
 * everything Ana does back names her 'Mrs. Elliott', never her first name, and none of it reaches another family.
 */
import { describe, expect, it } from 'vitest';
import { as, db, fails, freshDemo, ok } from '../integration/helpers';
import * as assignments from '@/server/assignments';
import * as content from '@/server/content';
import * as dashboard from '@/server/dashboard';
import * as messages from '@/server/messages';
import * as notifications from '@/server/notifications';
import * as reports from '@/server/reports';
import * as scheduling from '@/server/scheduling';
import { signInProblem } from '@/app/(auth)/sign-in/errors';

freshDemo();

const FIRST = /Vienne/; // case-sensitive: her sign-in email stays
const HOUR = 3600000;

describe('S37 holdout', () => {
  it('declined, booked, moved, cancelled, assigned, returned and reported: Ana is told by Mrs. Elliott, nobody else is told', async () => {
    const since = new Date();
    const otherBefore = await db.notification.count({ where: { userId: { in: ['u_grace', 'u_tom'] } } });

    as('u_admin');
    const request = await db.session.findFirstOrThrow({ where: { status: 'REQUESTED', student: { parentId: 'u_ana' } } });
    ok(await scheduling.declineSession({ sessionId: request.id }));

    let booked: { id: string } | null = null;
    let at = 0;
    const base = Math.ceil(Date.now() / HOUR) * HOUR;
    for (let h = 72; h < 400 && !booked; h++) {
      at = base + h * HOUR;
      const r = await scheduling.createSessionAsAdmin({ studentId: 's_mateo', mode: 'IN_PERSON', locationId: 'loc_studio', startsAt: new Date(at).toISOString(), durationMin: 30 });
      if (r.ok) booked = r.data;
    }
    expect(booked).not.toBeNull();
    let moved = false;
    for (let h = 1; h < 200 && !moved; h++) moved = (await scheduling.rescheduleSession({ sessionId: booked!.id, startsAt: new Date(at + h * HOUR).toISOString() })).ok;
    expect(moved).toBe(true);
    ok(await scheduling.cancelSession({ sessionId: booked!.id }));

    const practice = ok(await assignments.createPracticeAssignment({ title: 'Holdout practice', studentIds: ['s_mateo'] }));
    const sub = await db.submission.findFirstOrThrow({ where: { assignmentId: practice.id } });
    as('u_ana');
    ok(await assignments.markPracticeDone({ submissionId: sub.id }));
    as('u_admin');
    ok(await assignments.returnSubmission({ submissionId: sub.id, feedback: 'Try the last one again.' }));

    const draft = ok(await reports.createDraft({ studentId: 's_mateo' }));
    ok(await reports.updateReport({ reportId: draft.id, summary: 'Steady work.' }));
    const skill = await db.skill.findFirstOrThrow();
    ok(await reports.setRatings({ reportId: draft.id, ratings: [{ skillId: skill.id, rating: 3 }] }));
    ok(await reports.publishReport({ reportId: draft.id }));

    const told = await db.notification.findMany({ where: { userId: 'u_ana', createdAt: { gte: since } } });
    expect(told.map((n) => n.type).sort()).toEqual(
      ['ASSIGNMENT_GIVEN', 'REPORT_PUBLISHED', 'SESSION_CHANGED', 'SESSION_CHANGED', 'SESSION_CONFIRMED', 'SESSION_DECLINED', 'WORK_RETURNED'],
    );
    for (const n of told) expect(`${n.title} ${n.body}`).not.toMatch(FIRST);
    for (const type of ['SESSION_DECLINED', 'WORK_RETURNED']) expect(told.find((n) => n.type === type)!.title).toContain('Mrs. Elliott');
    expect(told.filter((n) => n.type === 'SESSION_CHANGED').every((n) => n.title.startsWith('Mrs. Elliott '))).toBe(true);
    expect(told.find((n) => n.type === 'REPORT_PUBLISHED')!.body).toBe('Mrs. Elliott shared a new report.');
    expect(await db.notification.count({ where: { userId: { in: ['u_grace', 'u_tom'] } } })).toBe(otherBefore);
  });

  it('what each family reads back, and her own alerts, never carry her first name', async () => {
    as('u_ana');
    const conversation = await db.conversation.findUniqueOrThrow({ where: { parentId: 'u_ana' } });
    ok(await messages.sendMessage({ conversationId: conversation.id, body: 'See you soon.' }));
    for (const [parent, student] of [['u_ana', 's_mateo'], ['u_grace', 's_noah']]) {
      as(parent);
      const reads = {
        alerts: ok(await notifications.listForUser()),
        thread: ok(await messages.getThread()),
        sessions: ok(await scheduling.listSessions({})),
        places: ok(await scheduling.listLocations()),
        settings: ok(await scheduling.getSettings()),
        overview: ok(await dashboard.getParentOverview({ studentId: student })),
        homework: ok(await assignments.listForStudent({ studentId: student })),
        reports: ok(await reports.listForStudent({ studentId: student })),
        library: ok(await content.listResourcesForStudent({ studentId: student })),
      };
      for (const [name, data] of Object.entries(reads)) expect(JSON.stringify(data), `${parent} ${name}`).not.toMatch(FIRST);
    }
    as('u_admin');
    expect(JSON.stringify(ok(await notifications.listForUser()))).not.toMatch(FIRST);
    expect(JSON.stringify(ok(await dashboard.getAdminToday()))).not.toMatch(FIRST);
  });

  it('the other parent, a PREVIEW parent, a stranger and a bad Google sign-in are refused without her first name', async () => {
    const refusals: string[] = [];
    as('u_grace');
    const other = await scheduling.requestSession({ studentId: 's_mateo', mode: 'VIDEO', startsAt: new Date(Date.now() + 72 * HOUR).toISOString(), durationMin: 45 });
    fails(other, 'FORBIDDEN');
    if (!other.ok) expect(other.error).not.toMatch(/Mateo|Mendoza/);
    for (const who of ['u_grace', 'u_tom', null]) {
      as(who);
      for (const r of [
        await dashboard.getParentOverview({ studentId: 's_mateo' }),
        await assignments.listForStudent({ studentId: 's_mateo' }),
        await reports.listForStudent({ studentId: 's_mateo' }),
        await reports.createDraft({ studentId: 's_mateo' }),
        await dashboard.getAdminToday(),
      ]) {
        expect(r.ok, String(who)).toBe(false);
        if (!r.ok) refusals.push(r.error);
      }
    }
    as('u_tom');
    const preview = await messages.sendMessage({ body: 'hello' });
    expect(preview.ok).toBe(false);
    if (!preview.ok) refusals.push(preview.error);
    expect(refusals.join(' | ')).not.toMatch(FIRST);
    expect(signInProblem('OAuthAccountNotLinked')).toContain('ask Mrs. Elliott.');
    expect(signInProblem('OAuthAccountNotLinked')).not.toMatch(FIRST);
  });
});
