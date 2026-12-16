/** S53 holdouts: a text mark as a canary. It reaches only that child's family, only once checked, and goes when the child is deleted. */
import { describe, expect, it } from 'vitest';
import { as, db, fails, freshDemo, ok } from '../integration/helpers';
import * as assignments from '@/server/assignments';
import * as families from '@/server/families';

freshDemo();

let n = 0;
async function file(uploadedById: string) {
  n += 1;
  return (await db.fileAsset.create({ data: { storageKey: `files/h53-${n}-${Date.now()}`, filename: `h53-${n}`, mimeType: 'image/jpeg', sizeBytes: 10, uploadedById, uploadedAt: new Date() } })).id;
}
const marks = (text: string) => ({ texts: [{ x: 0.5, y: 0.5, text, color: 'red' as const }] });

/** One worksheet for Mateo (Ana's) and Noah (Grace's), both handed in. */
async function shared() {
  as('u_admin');
  const page = await file('u_admin');
  const a = ok(await assignments.createPhotoAssignment({ title: 'Holdout p. 3', pages: [page], studentIds: ['s_mateo', 's_noah'] }));
  const hand = async (studentId: string, parentId: string) => {
    as('u_admin');
    const submissionId = (await db.submission.findFirstOrThrow({ where: { assignmentId: a.id, studentId } })).id;
    const photo = await file(parentId);
    as(parentId);
    ok(await assignments.submitPhotoWork({ submissionId, photos: [photo] }));
    return { submissionId, photo };
  };
  const mateo = await hand('s_mateo', 'u_ana');
  const noah = await hand('s_noah', 'u_grace');
  as('u_admin');
  return { assignmentId: a.id, page, mateo, noah };
}

describe('S53: her marks reach only the right family', () => {
  it('two children on one worksheet: each family gets its own marks, never the other’s', async () => {
    const w = await shared();
    for (const [who, s] of [['MATEO', w.mateo], ['NOAH', w.noah]] as const) {
      ok(await assignments.saveMarkup({ submissionId: s.submissionId, fileId: s.photo, page: 1, marks: marks(`CANARY-${who}`) }));
    }
    // A classmate's hand-in photo and her own blank worksheet page are not this child's hand-in.
    for (const fileId of [w.noah.photo, w.page]) {
      fails(await assignments.saveMarkup({ submissionId: w.mateo.submissionId, fileId, page: 1, marks: marks('x') }), 'FORBIDDEN');
    }
    for (const s of [w.mateo, w.noah]) ok(await assignments.gradePhotoWork({ submissionId: s.submissionId, stars: 3 }));

    const vienne = ok(await assignments.getAssignment({ assignmentId: w.assignmentId })).submissions;
    for (const [s, text] of [[w.mateo, 'CANARY-MATEO'], [w.noah, 'CANARY-NOAH']] as const) {
      expect(vienne.find((x) => x.id === s.submissionId)!.markup.map((m) => m.marks.texts[0].text)).toEqual([text]);
    }

    as('u_grace');
    const grace = JSON.stringify(ok(await assignments.listForStudent({ studentId: 's_noah' })));
    expect(grace).toContain('CANARY-NOAH');
    expect(grace).not.toContain('CANARY-MATEO');
    fails(await assignments.listForStudent({ studentId: 's_mateo' }), 'FORBIDDEN');
    fails(await assignments.getAssignment({ assignmentId: w.assignmentId }), 'FORBIDDEN');

    const preview = await db.user.create({ data: { email: 'h53.preview@example.com', name: 'H53', status: 'PREVIEW' } });
    for (const who of [preview.id, null]) {
      as(who);
      for (const r of [await assignments.listForStudent({ studentId: 's_mateo' }), await assignments.getAssignment({ assignmentId: w.assignmentId })]) {
        expect(r.ok).toBe(false);
        expect(JSON.stringify(r)).not.toContain('CANARY');
      }
    }
  });

  it('handing the same photo in again after Send back doesn’t echo marks she’s still drawing', async () => {
    const { mateo } = await shared();
    ok(await assignments.returnSubmission({ submissionId: mateo.submissionId, feedback: 'Once more' }));
    ok(await assignments.saveMarkup({ submissionId: mateo.submissionId, fileId: mateo.photo, page: 1, marks: marks('CANARY-DRAFT') }));
    as('u_ana');
    const handedIn = ok(await assignments.submitPhotoWork({ submissionId: mateo.submissionId, photos: [mateo.photo] }));
    const list = ok(await assignments.listForStudent({ studentId: 's_mateo' }));
    expect(JSON.stringify([handedIn, list])).not.toContain('CANARY-DRAFT');
    expect(JSON.stringify(await db.notification.findMany())).not.toContain('CANARY');
  });

  it('deleting a child whose work is marked works and takes the marks along', async () => {
    const { mateo } = await shared();
    ok(await assignments.saveMarkup({ submissionId: mateo.submissionId, fileId: mateo.photo, page: 1, marks: marks('bye') }));
    ok(await families.deleteStudent({ studentId: 's_mateo' }));
    expect(await db.photoMarkup.count({ where: { submissionId: mateo.submissionId } })).toBe(0);
  });
});
