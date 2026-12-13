/**
 * A link pasted on a new practice assignment (Javaris, 2026-12-12): she couldn't add one, only pick from her library.
 * The link is saved as a published LINK resource shared with exactly the chosen students, and each family opens it.
 */
import { describe, expect, it } from 'vitest';
import { as, db, fails, freshDemo, ok } from './helpers';
import * as assignments from '@/server/assignments';

freshDemo();

const LINK = 'https://www.khanacademy.org/math/cc-fourth-grade-math';

describe('a practice assignment with a pasted link', () => {
  it('saves the link for exactly the chosen students, and each family gets it', async () => {
    as('u_admin');
    const a = ok(await assignments.createPracticeAssignment({ title: 'NSO.2.1', url: LINK, studentIds: ['s_mateo', 's_noah'] }));
    const r = await db.resource.findUniqueOrThrow({ where: { id: a.resourceId! }, include: { shares: true } });
    expect(r).toMatchObject({ kind: 'LINK', url: LINK, title: 'NSO.2.1', status: 'PUBLISHED', visibility: 'SELECTED' });
    expect(r.shares.map((s) => s.studentId).sort()).toEqual(['s_mateo', 's_noah']);
    for (const [parent, student] of [['u_ana', 's_mateo'], ['u_grace', 's_noah']]) {
      as(parent);
      const mine = ok(await assignments.listForStudent({ studentId: student })).find((w) => w.assignmentId === a.id)!;
      expect(mine.assignment.resource, student).toMatchObject({ url: LINK });
    }
  });

  it('refuses a link without https://, or a link and a library item together; nothing is created', async () => {
    as('u_admin');
    const before = [await db.assignment.count(), await db.resource.count()];
    fails(await assignments.createPracticeAssignment({ title: 'x', url: 'khanacademy.org', studentIds: ['s_mateo'] }), 'INVALID', /https:\/\//);
    fails(await assignments.createPracticeAssignment({ title: 'x', url: LINK, resourceId: 'res_mult', studentIds: ['s_sofia'] }), 'INVALID', /not both/);
    expect([await db.assignment.count(), await db.resource.count()]).toEqual(before);
  });

  it('a blank link is the same as none', async () => {
    as('u_admin');
    const a = ok(await assignments.createPracticeAssignment({ title: 'Just practice', url: '', studentIds: ['s_leo'] }));
    expect(a.resourceId).toBeNull();
  });
});
