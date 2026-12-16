/**
 * S53: Vienne's marks on each handed-in page (PhotoMarkup), kept apart from the child's photo or file.
 * She sees them from the hand-in on; the family only once she has checked it or sent it back.
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { as, db, fails, freshDemo, ok } from './helpers';
import * as accounts from '@/server/accounts';
import * as assignments from '@/server/assignments';
import { MARKUP_COLORS, MARKUP_MAX_ITEMS, MARKUP_MAX_PAGES, MARKUP_MAX_POINTS, MARKUP_MAX_TEXT, type Marks } from '@/lib/markup';

freshDemo();

const TOO_MANY = /^That page has too many marks to save\. Undo some and try again\.$/;

const stroke = (points = 2): Marks['strokes'][number] => ({ tool: 'pen', color: 'red', width: 0.004, points: Array.from({ length: points }, (_, i) => [(i % 100) / 100, 0.25, 0.5]) });
const FULL: Marks = {
  strokes: [stroke(), { tool: 'highlighter', color: 'yellow', width: 0.02, points: [[0, 0, 0], [1, 1, 1]] }],
  texts: [{ x: 0.1, y: 0.2, text: 'Show your steps', color: 'blue' }],
  stamps: [{ x: 0.5, y: 0.5, kind: 'check' }, { x: 0.9, y: 0.1, kind: 'great' }],
};
const STAR: Marks = { strokes: [], texts: [], stamps: [{ x: 0.3, y: 0.3, kind: 'star' }] };
const NONE: Marks = { strokes: [], texts: [], stamps: [] };

let n = 0;
async function file(uploadedById: string, mimeType = 'image/jpeg') {
  n += 1;
  return (await db.fileAsset.create({ data: { storageKey: `files/s53-${n}-${Date.now()}`, filename: `page-${n}`, mimeType, sizeBytes: 10, uploadedById, uploadedAt: new Date() } })).id;
}

/** A PHOTO assignment for one child, handed in by the parent: a photo, then a PDF. */
async function handIn(studentId = 's_mateo', parentId = 'u_ana') {
  as('u_admin');
  const a = ok(await assignments.createPhotoAssignment({ title: 'Workbook p. 12', pages: [await file('u_admin')], studentIds: [studentId] }));
  const submissionId = (await db.submission.findFirstOrThrow({ where: { assignmentId: a.id } })).id;
  const photo = await file(parentId);
  const pdf = await file(parentId, 'application/pdf');
  as(parentId);
  ok(await assignments.submitPhotoWork({ submissionId, photos: [photo, pdf] }));
  as('u_admin');
  return { assignmentId: a.id, submissionId, photo, pdf };
}

/** What Vienne, and then a family member, get as this submission's markup. Leaves Vienne signed in. */
async function hers(assignmentId: string) {
  as('u_admin');
  return ok(await assignments.getAssignment({ assignmentId })).submissions[0].markup;
}
async function family(userId: string, submissionId: string, studentId = 's_mateo') {
  as(userId);
  const r = ok(await assignments.listForStudent({ studentId })).find((w) => w.id === submissionId)!.markup;
  as('u_admin');
  return r;
}

async function mateoLogin() {
  const login = async () => (await db.student.findUniqueOrThrow({ where: { id: 's_mateo' } })).loginId;
  if (!(await login())) {
    as('u_admin');
    ok(await accounts.createStudentLogin({ studentId: 's_mateo' }));
  }
  return (await login())!;
}

describe('the migration and the limits', () => {
  it('only adds the PhotoMarkup table', () => {
    const sql = readFileSync('prisma/migrations/20261216120000_photo_markup/migration.sql', 'utf8');
    expect(sql).not.toMatch(/\b(DROP|RENAME|ALTER COLUMN|UPDATE "|DELETE FROM)/i);
    expect([...sql.matchAll(/ALTER TABLE "(\w+)"/g)].every((m) => m[1] === 'PhotoMarkup')).toBe(true);
  });

  it('names its limits and colours', () => {
    expect(MARKUP_MAX_PAGES).toBe(50);
    expect([...MARKUP_COLORS]).toEqual(['red', 'blue', 'black', 'yellow']);
  });
});

describe('saveMarkup', () => {
  it('saves, updates and clears a photo’s marks, and page 2 of a PDF’s, one row per page', async () => {
    const { assignmentId, submissionId, photo, pdf } = await handIn();
    const files = await db.fileAsset.findMany({ where: { id: { in: [photo, pdf] } }, orderBy: { id: 'asc' } });
    const before = { work: await db.submission.findUniqueOrThrow({ where: { id: submissionId } }), notes: await db.notification.count() };
    expect(await hers(assignmentId)).toEqual([]);

    const p1 = ok(await assignments.saveMarkup({ submissionId, fileId: photo, page: 1, marks: FULL }));
    expect(p1).toEqual({ fileId: photo, page: 1, updatedAt: expect.any(String) });
    const p2 = ok(await assignments.saveMarkup({ submissionId, fileId: pdf, page: 2, marks: STAR }));
    expect(await hers(assignmentId)).toEqual([{ ...p1, marks: FULL }, { ...p2, marks: STAR }]);

    const again = ok(await assignments.saveMarkup({ submissionId, fileId: photo, page: 1, marks: STAR }));
    expect(again.updatedAt >= p1.updatedAt).toBe(true);
    expect(await hers(assignmentId)).toEqual([{ ...again, marks: STAR }, { ...p2, marks: STAR }]);
    expect(await db.photoMarkup.count({ where: { submissionId } })).toBe(2);

    for (const [fileId, page, marks] of [[photo, 1, NONE], [pdf, 2, {}]] as const) {
      expect(ok(await assignments.saveMarkup({ submissionId, fileId, page, marks }))).toEqual({ fileId, page, updatedAt: expect.any(String) });
    }
    ok(await assignments.saveMarkup({ submissionId, fileId: photo, page: 1, marks: NONE })); // nothing left to clear
    expect(await db.photoMarkup.count({ where: { submissionId } })).toBe(0);

    // Her marks are a separate layer, and nobody is told.
    expect(await db.fileAsset.findMany({ where: { id: { in: [photo, pdf] } }, orderBy: { id: 'asc' } })).toEqual(files);
    expect({ work: await db.submission.findUniqueOrThrow({ where: { id: submissionId } }), notes: await db.notification.count() }).toEqual(before);
  });

  it('two first saves of a page at once leave one row', async () => {
    const { submissionId, photo } = await handIn();
    const rs = await Promise.all([FULL, STAR, FULL].map((marks) => assignments.saveMarkup({ submissionId, fileId: photo, page: 1, marks })));
    rs.forEach((r) => ok(r));
    expect(await db.photoMarkup.count({ where: { submissionId } })).toBe(1);
  });

  it('works while SUBMITTED, GRADED or RETURNED, not before the hand-in', async () => {
    const { submissionId, photo } = await handIn();
    const save = () => assignments.saveMarkup({ submissionId, fileId: photo, page: 1, marks: STAR });
    ok(await save());
    ok(await assignments.gradePhotoWork({ submissionId, stars: 2 }));
    ok(await save());
    ok(await assignments.returnSubmission({ submissionId, feedback: 'Try #3 again' }));
    ok(await save());
    await db.submission.update({ where: { id: submissionId }, data: { status: 'ASSIGNED' } });
    fails(await save(), 'INVALID', /hasn’t been handed in yet/);
    fails(await assignments.saveMarkup({ submissionId: 'sb_nobody', fileId: photo, page: 1, marks: STAR }), 'NOT_FOUND');
  });

  it('marks a written answer’s photo on a book answer sheet too', async () => {
    const { assignmentId, submissionId } = await handIn();
    const photo = await file('u_ana');
    await db.assignment.update({ where: { id: assignmentId }, data: { kind: 'BOOK' } });
    await db.submission.update({ where: { id: submissionId }, data: { photos: [{ number: 7, fileId: photo }] } });
    ok(await assignments.saveMarkup({ submissionId, fileId: photo, page: 1, marks: STAR }));
    expect((await db.photoMarkup.findFirstOrThrow({ where: { submissionId } })).fileId).toBe(photo);
  });

  it('is Vienne’s alone: a parent, a child’s own sign-in, a PREVIEW account and someone signed out are refused', async () => {
    const { submissionId, photo } = await handIn();
    const login = await mateoLogin();
    const preview = await db.user.create({ data: { email: 's53.preview@example.com', name: 'Preview', status: 'PREVIEW' } });
    for (const [who, code] of [['u_ana', 'FORBIDDEN'], ['u_grace', 'FORBIDDEN'], [login, 'FORBIDDEN'], [preview.id, 'FORBIDDEN'], [null, 'UNAUTHENTICATED']] as const) {
      as(who);
      fails(await assignments.saveMarkup({ submissionId, fileId: photo, page: 1, marks: STAR }), code);
      fails(await assignments.saveMarkup({} as never), code); // the guard runs before the input is read
    }
    expect(await db.photoMarkup.count({ where: { submissionId } })).toBe(0);
  });

  it('refuses a file that isn’t handed in here, and a page the file doesn’t have', async () => {
    const mine = await handIn();
    const theirs = await handIn('s_noah', 'u_grace');
    const { submissionId, photo, pdf } = mine;
    for (const fileId of [theirs.photo, 'f_missing', await file('u_ana')]) {
      fails(await assignments.saveMarkup({ submissionId, fileId, page: 1, marks: STAR }), 'FORBIDDEN');
    }
    fails(await assignments.saveMarkup({ submissionId, fileId: photo, page: 2, marks: STAR }), 'FORBIDDEN', /only one page/);
    for (const page of [0, -1, 1.5, MARKUP_MAX_PAGES + 1]) {
      fails(await assignments.saveMarkup({ submissionId, fileId: pdf, page, marks: STAR }), 'INVALID', /^You can mark pages 1 to 50$/);
    }
    expect(await db.photoMarkup.count({ where: { submissionId } })).toBe(0);
    ok(await assignments.saveMarkup({ submissionId, fileId: pdf, page: MARKUP_MAX_PAGES, marks: STAR }));
  });

  it('takes each limit exactly; one over is refused with a plain message, and the saved marks stay', async () => {
    const { submissionId, photo } = await handIn();
    const save = (marks: Partial<Marks>) => assignments.saveMarkup({ submissionId, fileId: photo, page: 1, marks });
    const text = (length: number) => ({ x: 0, y: 0, text: 'a'.repeat(length), color: 'black' as const });
    const stamps = (count: number) => Array.from({ length: count }, () => STAR.stamps[0]);

    ok(await save({ strokes: [stroke(MARKUP_MAX_POINTS)] }));
    ok(await save({ texts: [text(MARKUP_MAX_TEXT)] }));
    ok(await save({ strokes: [stroke()], texts: [text(1)], stamps: stamps(MARKUP_MAX_ITEMS - 2) }));

    for (const over of [
      { strokes: [stroke(MARKUP_MAX_POINTS + 1)] },
      { strokes: [stroke(MARKUP_MAX_POINTS), stroke(1)] }, // across strokes
      { stamps: stamps(MARKUP_MAX_ITEMS + 1) },
      { strokes: [stroke()], texts: [text(1)], stamps: stamps(MARKUP_MAX_ITEMS - 1) }, // across kinds
      { texts: [text(MARKUP_MAX_TEXT + 1)] },
    ]) {
      fails(await save(over), 'INVALID', TOO_MANY);
    }
    const kept = (await db.photoMarkup.findFirstOrThrow({ where: { submissionId } })).marks as Marks;
    expect(kept.stamps).toHaveLength(MARKUP_MAX_ITEMS - 2);
  });

  it('refuses marks in another shape, and never reads them as “clear the page”', async () => {
    const { submissionId, photo } = await handIn();
    ok(await assignments.saveMarkup({ submissionId, fileId: photo, page: 1, marks: STAR }));
    const s = stroke();
    for (const marks of [
      undefined,
      null,
      [],
      { stroke: [s] },
      { strokes: [{ ...s, color: '#ff0000' }] },
      { strokes: [{ ...s, tool: 'crayon' }] },
      { strokes: [{ ...s, width: 0 }] },
      { strokes: [{ ...s, points: [[1.2, 0, 0.5]] }] },
      { strokes: [{ ...s, points: [[0.1, -0.1, 0.5]] }] },
      { strokes: [{ ...s, points: [[0.1, 0.1]] }] },
      { texts: [{ x: 0.1, y: 0.1, text: 'hi', color: 'green' }] },
      { stamps: [{ x: 0.1, y: 0.1, kind: 'heart' }] },
    ]) {
      fails(await assignments.saveMarkup({ submissionId, fileId: photo, page: 1, marks } as never), 'INVALID');
    }
    expect((await db.photoMarkup.findFirstOrThrow({ where: { submissionId } })).marks).toEqual(STAR);
  });
});

describe('who sees the marks, and when', () => {
  it('the family and the child’s own sign-in only after gradePhotoWork; Vienne from the hand-in on', async () => {
    const login = await mateoLogin();
    const { assignmentId, submissionId, photo } = await handIn();
    const saved = { ...ok(await assignments.saveMarkup({ submissionId, fileId: photo, page: 1, marks: FULL })), marks: FULL };
    expect(await hers(assignmentId)).toEqual([saved]);
    for (const who of ['u_ana', login]) expect(await family(who, submissionId), who).toEqual([]);
    ok(await assignments.gradePhotoWork({ submissionId, stars: 3 }));
    for (const who of ['u_ana', login]) expect(await family(who, submissionId), who).toEqual([saved]);
    expect(await hers(assignmentId)).toEqual([saved]);
  });

  it('after Send back too; a new hand-in with a new photo leaves the old photo’s marks behind for everyone', async () => {
    const { assignmentId, submissionId, photo, pdf } = await handIn();
    const old = { ...ok(await assignments.saveMarkup({ submissionId, fileId: photo, page: 1, marks: FULL })), marks: FULL };
    const kept = { ...ok(await assignments.saveMarkup({ submissionId, fileId: pdf, page: 2, marks: STAR })), marks: STAR };
    ok(await assignments.returnSubmission({ submissionId, feedback: 'Try #3 again' }));
    expect(await family('u_ana', submissionId)).toEqual([old, kept]);
    expect(await hers(assignmentId)).toEqual([old, kept]);

    // A new photo, and the same PDF again.
    const fresh = await file('u_ana');
    as('u_ana');
    ok(await assignments.submitPhotoWork({ submissionId, photos: [fresh, pdf] }));
    expect(await hers(assignmentId)).toEqual([kept]);
    expect(await family('u_ana', submissionId)).toEqual([]);
    fails(await assignments.saveMarkup({ submissionId, fileId: photo, page: 1, marks: STAR }), 'FORBIDDEN');
    ok(await assignments.gradePhotoWork({ submissionId, stars: 3 }));
    expect(await family('u_ana', submissionId)).toEqual([kept]);
    expect(await hers(assignmentId)).toEqual([kept]);
  });
});

describe('removing the work removes its marks', () => {
  it('with the file, and with the submission', async () => {
    const { submissionId, photo, pdf } = await handIn();
    ok(await assignments.saveMarkup({ submissionId, fileId: photo, page: 1, marks: STAR }));
    ok(await assignments.saveMarkup({ submissionId, fileId: pdf, page: 2, marks: STAR }));
    await db.fileAsset.delete({ where: { id: photo } });
    expect((await db.photoMarkup.findMany({ where: { submissionId } })).map((m) => m.fileId)).toEqual([pdf]);
    await db.submission.delete({ where: { id: submissionId } });
    expect(await db.photoMarkup.count({ where: { fileId: pdf } })).toBe(0);
    expect(await db.fileAsset.count({ where: { id: pdf } })).toBe(1);
  });
});
