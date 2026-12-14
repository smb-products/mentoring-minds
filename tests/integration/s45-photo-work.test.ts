/**
 * S45: homework from a photo. Vienne photographs the pages (a PHOTO assignment) or gives a library
 * worksheet that needs a hand-in; the family hands in photos or a file of the finished pages, and
 * she checks it. The pages are private to the assigned families.
 */
import { afterEach, describe, expect, it } from 'vitest';
import { as, db, fails, freshDemo, ok, valuesOf } from './helpers';
import * as assignments from '@/server/assignments';
import * as accounts from '@/server/accounts';
import * as content from '@/server/content';
import * as dashboard from '@/server/dashboard';
import { GET as download } from '@/app/api/files/[id]/route';
import { canReadFile, dropUnusedFiles } from '@/lib/files';
import { cleanUp, ORPHAN_FILE_DAYS } from '@/lib/jobs';
import { MAX_ASSIGNMENT_PAGES, MAX_HANDIN_PHOTOS, MAX_PHOTO_SCORE } from '@/lib/photo-work';
import { storedSize, writeLocal } from '@/lib/storage';

freshDemo();

const DAY = 86400000;
const JPEG = Uint8Array.from(Buffer.from('/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wgALCAABAAEBAREA/8QAFBABAAAAAAAAAAAAAAAAAAAAAP/aAAgBAQABPxA=', 'base64'));
const PDF = Uint8Array.from(Buffer.from('%PDF-1.4\n%%EOF\n'));

let n = 0;
/** A finished upload with its bytes stored. */
async function stored(uploadedById: string, { mimeType = 'image/jpeg', finished = true, daysAgo = 0 } = {}) {
  const ext = mimeType === 'application/pdf' ? 'pdf' : 'jpg';
  const key = `files/s45-${(n += 1)}-${Date.now()}.${ext}`;
  const bytes = mimeType === 'application/pdf' ? PDF : JPEG;
  await writeLocal(key, bytes);
  const at = new Date(Date.now() - daysAgo * DAY);
  return db.fileAsset.create({ data: { storageKey: key, filename: `page-${n}.${ext}`, mimeType, sizeBytes: bytes.byteLength, uploadedById, uploadedAt: finished ? at : null, createdAt: at } });
}
const pagesBy = async (count: number, by = 'u_admin') => Promise.all(Array.from({ length: count }, () => stored(by))).then((fs) => fs.map((f) => f.id));

async function photoAssignment(studentIds: string[], pageCount = 2, title = 'Workbook p. 12') {
  as('u_admin');
  const pages = await pagesBy(pageCount);
  const a = ok(await assignments.createPhotoAssignment({ title, pages, studentIds }));
  return { a, pages };
}
async function handInWorksheet(studentIds: string[], title = 'Area worksheet') {
  as('u_admin');
  return ok(await assignments.createPracticeAssignment({ title, resourceId: 'res_area', needsHandIn: true, studentIds }));
}
const subOf = async (assignmentId: string, studentId: string) => (await db.submission.findFirstOrThrow({ where: { assignmentId, studentId } })).id;

/** Mateo's own sign-in, made once. */
async function mateoLogin() {
  const s = await db.student.findUniqueOrThrow({ where: { id: 's_mateo' } });
  if (!s.loginId) {
    as('u_admin');
    ok(await accounts.createStudentLogin({ studentId: 's_mateo' }));
  }
  return (await db.student.findUniqueOrThrow({ where: { id: 's_mateo' } })).loginId!;
}

const get = (fileId: string) => download(new Request(`http://localhost/api/files/${fileId}`), { params: Promise.resolve({ id: fileId }) } as never);
const viewer = async (userId: string) => db.user.findUniqueOrThrow({ where: { id: userId } });
/** The answer a caller gets for a file, through getFileForUser and the download route. */
async function answerFor(userId: string | null, fileId: string) {
  as(userId);
  const r = await content.getFileForUser({ fileId });
  return { api: r.ok ? 'ok' : `${r.code}: ${r.error}`, route: (await get(fileId)).status };
}

afterEach(async () => {
  await db.user.updateMany({ where: { id: { in: ['u_keisha', 'u_grace'] } }, data: { status: 'ACTIVE' } });
  await db.student.updateMany({ where: { id: { in: ['s_leo', 's_lucia'] } }, data: { status: 'ACTIVE' } });
});

describe('schema and limits', () => {
  it('every existing assignment keeps pages [] and needsHandIn false', async () => {
    const rows = await db.assignment.findMany({ where: { kind: { in: ['BOOK', 'PRACTICE'] } } });
    expect(rows.length).toBeGreaterThan(0);
    for (const a of rows) expect([a.pages, a.needsHandIn], a.id).toEqual([[], false]);
  });

  it('names its limits', () => {
    expect([MAX_ASSIGNMENT_PAGES, MAX_HANDIN_PHOTOS, MAX_PHOTO_SCORE]).toEqual([10, 10, 100]);
  });
});

describe('createPhotoAssignment', () => {
  it('makes a PHOTO assignment with the pages in order and one submission each, then tells each parent', async () => {
    const before = new Date();
    const { a, pages } = await photoAssignment(['s_mateo', 's_noah'], 3, 'Workbook p. 40');
    expect(a).toMatchObject({ kind: 'PHOTO', subjectId: 'sub_math', title: 'Workbook p. 40', needsHandIn: false });
    expect(a.pages).toEqual(pages.map((fileId) => ({ fileId })));
    const subs = await db.submission.findMany({ where: { assignmentId: a.id } });
    expect(subs.map((s) => [s.studentId, s.status]).sort()).toEqual([['s_mateo', 'ASSIGNED'], ['s_noah', 'ASSIGNED']]);
    for (const [parent, student, first] of [['u_ana', 's_mateo', 'Mateo'], ['u_grace', 's_noah', 'Noah']]) {
      const note = await db.notification.findFirstOrThrow({ where: { userId: parent, type: 'ASSIGNMENT_GIVEN', createdAt: { gte: before } } });
      expect(note).toMatchObject({ title: `New homework for ${first}`, body: 'Workbook p. 40', href: '/parent/learning', studentId: student });
    }
  });

  it('a child’s own sign-in gets its copy', async () => {
    const login = await mateoLogin();
    const before = new Date();
    await photoAssignment(['s_mateo'], 1, 'Copy for Mateo');
    expect(await db.notification.findFirst({ where: { userId: login, type: 'ASSIGNMENT_GIVEN', body: 'Copy for Mateo', createdAt: { gte: before } } })).not.toBeNull();
  });

  it('takes exactly MAX_ASSIGNMENT_PAGES pages', async () => {
    const { a } = await photoAssignment(['s_mateo'], MAX_ASSIGNMENT_PAGES);
    expect((a.pages as unknown[]).length).toBe(MAX_ASSIGNMENT_PAGES);
  });

  it('refuses a missing title, no pages, too many, a page twice, and students it can’t give it to; nothing is created', async () => {
    as('u_admin');
    const [p1, p2] = await pagesBy(2);
    const many = await pagesBy(MAX_ASSIGNMENT_PAGES + 1);
    const before = [await db.assignment.count(), await db.submission.count()];
    fails(await assignments.createPhotoAssignment({ title: ' ', pages: [p1], studentIds: ['s_mateo'] }), 'INVALID', /Give it a title/);
    fails(await assignments.createPhotoAssignment({ title: 'x', pages: [], studentIds: ['s_mateo'] }), 'INVALID', /^Add a photo of the page first$/);
    fails(await assignments.createPhotoAssignment({ title: 'x', studentIds: ['s_mateo'] } as never), 'INVALID', /^Add a photo of the page first$/);
    fails(await assignments.createPhotoAssignment({ title: 'x', pages: many, studentIds: ['s_mateo'] }), 'INVALID', /^Up to 10 pages per assignment$/);
    fails(await assignments.createPhotoAssignment({ title: 'x', pages: [p1, p2, p1], studentIds: ['s_mateo'] }), 'INVALID', /^That page is in twice$/);
    fails(await assignments.createPhotoAssignment({ title: 'x', pages: [p1], studentIds: [] }), 'INVALID', /Choose at least one student/);
    fails(await assignments.createPhotoAssignment({ title: 'x', pages: [p1], studentIds: ['s_nobody'] }), 'INVALID', /wasn’t found/);
    await db.student.update({ where: { id: 's_leo' }, data: { status: 'ARCHIVED' } });
    fails(await assignments.createPhotoAssignment({ title: 'x', pages: [p1], studentIds: ['s_leo'] }), 'INVALID', /wasn’t found/);
    expect([await db.assignment.count(), await db.submission.count()]).toEqual(before);
  });

  it('refuses a page that isn’t a finished image upload by her, without naming the file', async () => {
    as('u_admin');
    const good = (await stored('u_admin')).id;
    const half = (await stored('u_admin', { finished: false })).id;
    const pdf = (await stored('u_admin', { mimeType: 'application/pdf' })).id;
    const anas = (await stored('u_ana')).id;
    for (const [bad, at] of [[half, 2], [pdf, 2], [anas, 2], ['f_missing', 2]] as const) {
      const r = await assignments.createPhotoAssignment({ title: 'x', pages: [good, bad], studentIds: ['s_mateo'] });
      fails(r, 'INVALID', new RegExp(`^Page ${at} didn’t upload\\. Add it again\\.$`));
      if (!r.ok) expect(r.error).not.toContain(bad);
    }
    for (const mimeType of ['image/png', 'image/webp']) {
      const f = await stored('u_admin', { mimeType });
      ok(await assignments.createPhotoAssignment({ title: mimeType, pages: [f.id], studentIds: ['s_mateo'] }));
    }
  });

  it('is Vienne’s alone: a parent is refused, and someone signed out', async () => {
    const pages = await pagesBy(1);
    as('u_ana');
    fails(await assignments.createPhotoAssignment({ title: 'x', pages, studentIds: ['s_mateo'] }), 'FORBIDDEN');
    as(null);
    fails(await assignments.createPhotoAssignment({ title: 'x', pages, studentIds: ['s_mateo'] }), 'UNAUTHENTICATED');
  });
});

describe('createPracticeAssignment with needsHandIn', () => {
  it('saves a worksheet that needs a hand-in, and tells the family as today; the family gets the worksheet', async () => {
    const before = new Date();
    const a = await handInWorksheet(['s_mateo'], 'Area hand-in');
    expect(a).toMatchObject({ kind: 'PRACTICE', needsHandIn: true, resourceId: 'res_area', pages: [] });
    const note = await db.notification.findFirstOrThrow({ where: { userId: 'u_ana', type: 'ASSIGNMENT_GIVEN', createdAt: { gte: before } } });
    expect(note).toMatchObject({ title: 'New practice for Mateo', body: 'Area hand-in', href: '/parent/learning' });
    as('u_ana');
    const mine = ok(await assignments.listForStudent({ studentId: 's_mateo' })).find((w) => w.assignmentId === a.id)!;
    expect(mine.assignment).toMatchObject({ needsHandIn: true, pages: [], resource: { id: 'res_area', file: { id: 'fa_area', url: '/api/files/fa_area' } } });
  });

  it('takes an IMAGE from the library too', async () => {
    as('u_admin');
    const a = ok(await assignments.createPracticeAssignment({ title: 'Hundred chart', resourceId: 'res_hundred_chart', needsHandIn: true, studentIds: ['s_leo'] }));
    expect(a.needsHandIn).toBe(true);
  });

  it('refuses a pasted link, no resource, or a LINK, VIDEO or NOTE; nothing is created', async () => {
    as('u_admin');
    const before = [await db.assignment.count(), await db.resource.count()];
    const msg = /^Choose a worksheet from your library for a hand-in$/;
    fails(await assignments.createPracticeAssignment({ title: 'x', url: 'https://flfast.org/families.html', needsHandIn: true, studentIds: ['s_mateo'] }), 'INVALID', msg);
    fails(await assignments.createPracticeAssignment({ title: 'x', needsHandIn: true, studentIds: ['s_mateo'] }), 'INVALID', msg);
    for (const resourceId of ['res_fldoe_samples', 'res_fraction_video', 'res_test_day']) {
      fails(await assignments.createPracticeAssignment({ title: 'x', resourceId, needsHandIn: true, studentIds: ['s_mateo'] }), 'INVALID', msg);
    }
    expect([await db.assignment.count(), await db.resource.count()]).toEqual(before);
  });

  it('without it, nothing changes: needsHandIn false, and a pasted link still works', async () => {
    as('u_admin');
    const plain = ok(await assignments.createPracticeAssignment({ title: 'Area', resourceId: 'res_area', studentIds: ['s_mateo'] }));
    const link = ok(await assignments.createPracticeAssignment({ title: 'FAST', url: 'https://flfast.org/families.html', studentIds: ['s_mateo'] }));
    expect([plain.needsHandIn, link.needsHandIn, link.kind]).toEqual([false, false, 'PRACTICE']);
  });
});

describe('reads', () => {
  const PAGE_KEYS = ['filename', 'id', 'mimeType', 'sizeBytes', 'url'];

  it('lists, details and a family’s list carry the pages as file DTOs in order, and needsHandIn', async () => {
    const { a, pages } = await photoAssignment(['s_mateo'], 3, 'Read me');
    const ws = await handInWorksheet(['s_mateo']);
    as('u_admin');
    const listed = ok(await assignments.listAssignments());
    const mine = listed.find((x) => x.id === a.id)!;
    expect(mine.pages.map((p) => p.id)).toEqual(pages);
    expect(mine.needsHandIn).toBe(false);
    for (const p of mine.pages) expect(Object.keys(p).sort()).toEqual(PAGE_KEYS);
    expect(mine.pages[0].url).toBe(`/api/files/${pages[0]}`);
    expect(listed.find((x) => x.id === ws.id)).toMatchObject({ needsHandIn: true, pages: [] });
    for (const other of listed.filter((x) => x.kind !== 'PHOTO')) expect(other.pages, other.id).toEqual([]);

    const detail = ok(await assignments.getAssignment({ assignmentId: a.id }));
    expect([detail.items, detail.areas, detail.pages.map((p) => p.id)]).toEqual([[], [], pages]);
    expect(ok(await assignments.getAssignment({ assignmentId: listed.find((x) => x.kind === 'BOOK')!.id })).pages).toEqual([]);

    as('u_ana');
    const work = ok(await assignments.listForStudent({ studentId: 's_mateo' }));
    const photo = work.find((w) => w.assignmentId === a.id)!;
    expect(photo.assignment.pages.map((p) => p.id)).toEqual(pages);
    expect(photo.assignment.slots).toEqual([]);
    for (const w of work.filter((x) => x.assignment.kind !== 'PHOTO')) expect(w.assignment.pages).toEqual([]);
    for (const key of ['storageKey', 'uploadedById', 'uploadedBy']) expect(valuesOf([listed, detail, work], key), key).toEqual([]);
  });

  it('a family’s list names no other family or child on the same assignment', async () => {
    const { a } = await photoAssignment(['s_mateo', 's_noah']);
    as('u_grace');
    const work = ok(await assignments.listForStudent({ studentId: 's_noah' }));
    expect(work.some((w) => w.assignmentId === a.id)).toBe(true);
    expect(valuesOf(work, 'studentId').filter((x) => x !== 's_noah')).toEqual([]);
    expect(JSON.stringify(work)).not.toMatch(/s_mateo|u_ana|Mateo/);
  });
});

describe('who can open a page', () => {
  it('the assigned family and its child’s own sign-in; not another family, a paused one, a sister’s sign-in or someone signed out', async () => {
    const login = await mateoLogin();
    const { pages } = await photoAssignment(['s_mateo', 's_jordan'], 1);
    const page = pages[0];
    const lucias = (await photoAssignment(['s_lucia'], 1)).pages[0];
    const control = (await stored('u_priya')).id; // a file none of them can open today

    for (const who of ['u_ana', login, 'u_keisha']) {
      expect((await canReadFile(await viewer(who), page)).allowed, who).toBe(true);
      expect(await answerFor(who, page), who).toEqual({ api: 'ok', route: 200 });
    }
    // Mateo's own sign-in opens only his own pages, not his sister's.
    expect((await canReadFile(await viewer(login), lucias)).allowed).toBe(false);
    expect(await answerFor(login, lucias)).toEqual(await answerFor(login, control));
    expect(await answerFor('u_ana', lucias)).toEqual({ api: 'ok', route: 200 });

    // Another family.
    expect((await canReadFile(await viewer('u_grace'), page)).allowed).toBe(false);
    expect(await answerFor('u_grace', page)).toEqual(await answerFor('u_grace', control));
    expect((await answerFor('u_grace', page)).route).toBe(403);

    // A paused family, and a locked (preview) account.
    await db.user.update({ where: { id: 'u_keisha' }, data: { status: 'PAUSED' } });
    expect((await canReadFile(await viewer('u_keisha'), page)).allowed).toBe(false);
    expect(await answerFor('u_keisha', page)).toEqual(await answerFor('u_keisha', control));
    expect(await answerFor('u_tom', page)).toEqual(await answerFor('u_tom', control));

    // Signed out.
    expect(await answerFor(null, page)).toEqual(await answerFor(null, control));
    expect((await answerFor(null, page)).route).toBe(401);
  });

  it('stops once the child is archived', async () => {
    const { pages } = await photoAssignment(['s_lucia'], 1);
    expect((await canReadFile(await viewer('u_ana'), pages[0])).allowed).toBe(true);
    await db.student.update({ where: { id: 's_lucia' }, data: { status: 'ARCHIVED' } });
    expect((await canReadFile(await viewer('u_ana'), pages[0])).allowed).toBe(false);
  });
});

describe('clean-up', () => {
  it('never removes a page while its assignment exists', async () => {
    as('u_admin');
    const old = await stored('u_admin', { daysAgo: ORPHAN_FILE_DAYS + 2 });
    const a = ok(await assignments.createPhotoAssignment({ title: 'Old page', pages: [old.id], studentIds: ['s_mateo'] }));
    await cleanUp();
    expect(await db.fileAsset.findUnique({ where: { id: old.id } })).not.toBeNull();
    expect(await storedSize(old.storageKey)).toBe(JPEG.byteLength);
    const dropped = await db.$transaction((tx) => dropUnusedFiles(tx, [old.id]));
    expect(dropped).toEqual([]);
    expect(await db.fileAsset.findUnique({ where: { id: old.id } })).not.toBeNull();

    await db.assignment.delete({ where: { id: a.id } });
    await cleanUp();
    expect(await db.fileAsset.findUnique({ where: { id: old.id } })).toBeNull();
  });
});

describe('submitPhotoWork', () => {
  it('hands in photos in order and tells Vienne', async () => {
    const { a } = await photoAssignment(['s_mateo'], 1, 'Workbook p. 7');
    const sub = await subOf(a.id, 's_mateo');
    const photos = await pagesBy(2, 'u_ana');
    const before = new Date();
    as('u_ana');
    const dto = ok(await assignments.submitPhotoWork({ submissionId: sub, photos }));
    expect(dto).toMatchObject({ status: 'SUBMITTED', submittedById: 'u_ana', score: null, maxScore: null, stars: 0 });
    expect(dto.photos.map((p) => [p.number, p.fileId, p.file?.url])).toEqual(photos.map((f, i) => [i + 1, f, `/api/files/${f}`]));
    expect(dto.assignment).toMatchObject({ kind: 'PHOTO', needsHandIn: false });
    const row = await db.submission.findUniqueOrThrow({ where: { id: sub } });
    expect(row.submittedAt!.getTime()).toBeGreaterThanOrEqual(before.getTime() - 1000);
    const note = await db.notification.findFirstOrThrow({ where: { userId: 'u_admin', type: 'SUBMISSION_RECEIVED', createdAt: { gte: before } } });
    expect(note).toMatchObject({ title: 'Mateo handed in Workbook p. 7', body: '2 photos to check.', href: `/admin/assignments/${a.id}`, studentId: 's_mateo' });
    // Vienne and the family can open what was handed in.
    expect(await answerFor('u_admin', photos[0])).toEqual({ api: 'ok', route: 200 });
    expect(await answerFor('u_ana', photos[1])).toEqual({ api: 'ok', route: 200 });
  });

  it('a hand-in worksheet takes a PDF of the finished pages; one photo says “1 photo”', async () => {
    const ws = await handInWorksheet(['s_noah']);
    const sub = await subOf(ws.id, 's_noah');
    const pdf = await stored('u_grace', { mimeType: 'application/pdf' });
    const before = new Date();
    as('u_grace');
    const dto = ok(await assignments.submitPhotoWork({ submissionId: sub, photos: [pdf.id] }));
    expect(dto.photos[0].file).toMatchObject({ mimeType: 'application/pdf' });
    expect(dto.assignment).toMatchObject({ kind: 'PRACTICE', needsHandIn: true });
    expect((await db.notification.findFirstOrThrow({ where: { userId: 'u_admin', type: 'SUBMISSION_RECEIVED', createdAt: { gte: before } } })).body).toBe('1 photo to check.');
  });

  it('takes exactly MAX_HANDIN_PHOTOS', async () => {
    const { a } = await photoAssignment(['s_mateo']);
    const photos = await pagesBy(MAX_HANDIN_PHOTOS, 'u_ana');
    as('u_ana');
    expect(ok(await assignments.submitPhotoWork({ submissionId: await subOf(a.id, 's_mateo'), photos })).photos).toHaveLength(MAX_HANDIN_PHOTOS);
  });

  it('refuses another family’s work and a missing one alike, and work that isn’t handed in with photos', async () => {
    const { a } = await photoAssignment(['s_noah']);
    const noahs = await subOf(a.id, 's_noah');
    const photos = await pagesBy(1, 'u_ana');
    as('u_ana');
    const theirs = await assignments.submitPhotoWork({ submissionId: noahs, photos });
    const missing = await assignments.submitPhotoWork({ submissionId: 'sb_nobody', photos });
    fails(theirs, 'FORBIDDEN');
    expect(missing).toEqual(theirs);

    as('u_admin');
    const plain = ok(await assignments.createPracticeAssignment({ title: 'Plain', resourceId: 'res_area', studentIds: ['s_mateo'] }));
    const book = ok(await assignments.createBookAssignment({ bookId: 'book_g3', test: 'T2', from: 1, to: 2, studentIds: ['s_mateo'] }));
    as('u_ana');
    for (const id of [plain.id, book.id]) {
      fails(await assignments.submitPhotoWork({ submissionId: await subOf(id, 's_mateo'), photos }), 'INVALID', /^This one isn’t handed in with photos$/);
    }
  });

  it('refuses no photos, too many, one twice, and files that aren’t finished uploads of the right kind by the caller', async () => {
    const { a } = await photoAssignment(['s_mateo']);
    const sub = await subOf(a.id, 's_mateo');
    const [p1] = await pagesBy(1, 'u_ana');
    const many = await pagesBy(MAX_HANDIN_PHOTOS + 1, 'u_ana');
    const half = (await stored('u_ana', { finished: false })).id;
    const gif = (await stored('u_ana', { mimeType: 'image/gif' })).id;
    const graces = (await stored('u_grace')).id;
    as('u_ana');
    fails(await assignments.submitPhotoWork({ submissionId: sub, photos: [] }), 'INVALID', /^Add a photo of the finished work first$/);
    fails(await assignments.submitPhotoWork({ submissionId: sub } as never), 'INVALID', /^Add a photo of the finished work first$/);
    fails(await assignments.submitPhotoWork({ submissionId: sub, photos: many }), 'INVALID', /^Up to 10 photos or files per hand-in$/);
    fails(await assignments.submitPhotoWork({ submissionId: sub, photos: [p1, p1] }), 'INVALID', /twice/);
    for (const bad of [half, gif, 'f_missing']) {
      const r = await assignments.submitPhotoWork({ submissionId: sub, photos: [p1, bad] });
      fails(r, 'INVALID', /^Photo or file 2 didn’t upload\. Add it again\.$/);
      if (!r.ok) expect(r.error).not.toContain(bad);
    }
    fails(await assignments.submitPhotoWork({ submissionId: sub, photos: [graces] }), 'FORBIDDEN', /^Photo or file 1 didn’t upload\. Add it again\.$/);
    expect((await db.submission.findUniqueOrThrow({ where: { id: sub } })).status).toBe('ASSIGNED');
  });

  it('two hand-ins at once store one; the other is told it was already handed in', async () => {
    const { a } = await photoAssignment(['s_mateo']);
    const sub = await subOf(a.id, 's_mateo');
    const first = await pagesBy(1, 'u_ana');
    const second = await pagesBy(1, 'u_ana');
    as('u_ana');
    const rs = await Promise.all([assignments.submitPhotoWork({ submissionId: sub, photos: first }), assignments.submitPhotoWork({ submissionId: sub, photos: second })]);
    expect(rs.filter((r) => r.ok)).toHaveLength(1);
    const lost = rs.find((r) => !r.ok)!;
    fails(lost, 'INVALID', /^This was already handed in$/);
    const row = await db.submission.findUniqueOrThrow({ where: { id: sub } });
    expect((row.photos as unknown[]).length).toBe(1);
    fails(await assignments.submitPhotoWork({ submissionId: sub, photos: second }), 'INVALID', /^This was already handed in$/);
  });

  it('after a return, a new hand-in replaces the earlier photos and clears the old score', async () => {
    const ws = await handInWorksheet(['s_mateo']);
    const sub = await subOf(ws.id, 's_mateo');
    const first = await pagesBy(2, 'u_ana');
    as('u_ana');
    ok(await assignments.submitPhotoWork({ submissionId: sub, photos: first }));
    as('u_admin');
    ok(await assignments.gradePhotoWork({ submissionId: sub, stars: 2, score: 5, maxScore: 10 }));
    const before = new Date();
    const returned = ok(await assignments.returnSubmission({ submissionId: sub, feedback: 'Show your steps on #3' }));
    expect(returned.status).toBe('RETURNED');
    expect(await db.notification.findFirst({ where: { userId: 'u_ana', type: 'WORK_RETURNED', createdAt: { gte: before } } })).toMatchObject({ body: 'Show your steps on #3' });
    const again = await pagesBy(1, 'u_ana');
    as('u_ana');
    const dto = ok(await assignments.submitPhotoWork({ submissionId: sub, photos: again }));
    expect(dto).toMatchObject({ status: 'SUBMITTED', score: null, maxScore: null, stars: 0, photos: [{ number: 1, fileId: again[0] }] });
  });

  it('a child’s own sign-in hands in their own work', async () => {
    const login = await mateoLogin();
    const { a } = await photoAssignment(['s_mateo']);
    const sub = await subOf(a.id, 's_mateo');
    const photos = await pagesBy(1, login);
    as(login);
    expect(ok(await assignments.submitPhotoWork({ submissionId: sub, photos }))).toMatchObject({ status: 'SUBMITTED', submittedById: login });
  });

  it('someone signed out is refused', async () => {
    as(null);
    fails(await assignments.submitPhotoWork({ submissionId: 'sb_x', photos: ['f_x'] }), 'UNAUTHENTICATED');
  });
});

describe('markPracticeDone and submitAnswerSheet on a hand-in', () => {
  it('a hand-in is handed in with photos, not marked done; plain practice is marked done as today', async () => {
    const ws = await handInWorksheet(['s_mateo']);
    const { a } = await photoAssignment(['s_mateo']);
    as('u_admin');
    const plain = ok(await assignments.createPracticeAssignment({ title: 'Plain', resourceId: 'res_area', studentIds: ['s_mateo'] }));
    as('u_ana');
    for (const id of [ws.id, a.id]) {
      const sub = await subOf(id, 's_mateo');
      fails(await assignments.markPracticeDone({ submissionId: sub }), 'INVALID', /^Take a photo of the finished work and hand it in\.$/);
      fails(await assignments.submitAnswerSheet({ submissionId: sub, answers: [] }), 'INVALID', /^This isn’t a book assignment$/);
    }
    expect(ok(await assignments.markPracticeDone({ submissionId: await subOf(plain.id, 's_mateo') }))).toMatchObject({ status: 'GRADED', score: 1, maxScore: 1, stars: 3 });
  });
});

describe('gradePhotoWork', () => {
  async function handedIn(kind: 'photo' | 'worksheet', studentId = 's_mateo', parent = 'u_ana') {
    const a = kind === 'photo' ? (await photoAssignment([studentId], 1, 'Workbook p. 9')).a : await handInWorksheet([studentId], 'Area worksheet');
    const sub = await subOf(a.id, studentId);
    const photos = await pagesBy(1, parent);
    as(parent);
    ok(await assignments.submitPhotoWork({ submissionId: sub, photos }));
    as('u_admin');
    return { a, sub };
  }

  it('checks a PHOTO hand-in with a score, tells the family, and she can save again with stars only', async () => {
    const { sub } = await handedIn('photo');
    let before = new Date();
    const dto = ok(await assignments.gradePhotoWork({ submissionId: sub, stars: 3, score: 8, maxScore: 10, feedback: 'Neat work' }));
    expect(dto).toMatchObject({ status: 'GRADED', stars: 3, score: 8, maxScore: 10, feedback: 'Neat work' });
    expect(dto.gradedAt).toBeTruthy();
    expect(await db.notification.findFirst({ where: { userId: 'u_ana', type: 'WORK_GRADED', createdAt: { gte: before } } })).toMatchObject({
      title: 'Mrs. Elliott checked Mateo’s Workbook p. 9', body: '8 of 10 points', href: '/parent/learning', studentId: 's_mateo',
    });
    before = new Date();
    expect(ok(await assignments.gradePhotoWork({ submissionId: sub, stars: 2 }))).toMatchObject({ status: 'GRADED', stars: 2, score: null, maxScore: null });
    expect((await db.notification.findFirstOrThrow({ where: { userId: 'u_ana', type: 'WORK_GRADED', createdAt: { gte: before } } })).body).toBe('2 stars');
    ok(await assignments.gradePhotoWork({ submissionId: sub, stars: 1 }));
    expect((await db.notification.findFirstOrThrow({ where: { userId: 'u_ana', type: 'WORK_GRADED' }, orderBy: { createdAt: 'desc' } })).body).toBe('1 star');
  });

  it('checks a hand-in worksheet, up to MAX_PHOTO_SCORE points', async () => {
    const { sub } = await handedIn('worksheet', 's_noah', 'u_grace');
    expect(ok(await assignments.gradePhotoWork({ submissionId: sub, stars: 3, score: MAX_PHOTO_SCORE, maxScore: MAX_PHOTO_SCORE }))).toMatchObject({ score: 100, maxScore: 100 });
    expect(ok(await assignments.gradePhotoWork({ submissionId: sub, stars: 1, score: 0, maxScore: 1 }))).toMatchObject({ score: 0, maxScore: 1 });
  });

  it('Today’s queue and the grading queue list both kinds of hand-in', async () => {
    const photo = await handedIn('photo');
    const ws = await handedIn('worksheet');
    const queue = ok(await assignments.gradingQueue());
    expect(queue.find((s) => s.id === photo.sub)?.assignment).toMatchObject({ kind: 'PHOTO', needsHandIn: false });
    expect(queue.find((s) => s.id === ws.sub)?.assignment).toMatchObject({ kind: 'PRACTICE', needsHandIn: true });
    const today = ok(await dashboard.getAdminToday());
    expect(today.gradingQueue.map((s) => s.id)).toEqual(expect.arrayContaining([photo.sub, ws.sub]));
    expect(today.gradingQueue.find((s) => s.id === ws.sub)?.assignment).toMatchObject({ needsHandIn: true });
  });

  it('refuses work with no hand-in, nothing handed in yet, and stars or a score out of range', async () => {
    const { sub } = await handedIn('photo');
    const fresh = await subOf((await photoAssignment(['s_mateo'])).a.id, 's_mateo');
    as('u_admin');
    const plain = ok(await assignments.createPracticeAssignment({ title: 'Plain', resourceId: 'res_area', studentIds: ['s_mateo'] }));
    const book = ok(await assignments.createBookAssignment({ bookId: 'book_g3', test: 'T2', from: 1, to: 2, studentIds: ['s_mateo'] }));
    for (const id of [plain.id, book.id]) {
      fails(await assignments.gradePhotoWork({ submissionId: await subOf(id, 's_mateo'), stars: 3 }), 'INVALID', /^This one has no hand-in to check$/);
    }
    fails(await assignments.gradePhotoWork({ submissionId: fresh, stars: 3 }), 'INVALID', /^Nothing to grade yet$/);
    for (const stars of [0, 4, 2.5, undefined]) fails(await assignments.gradePhotoWork({ submissionId: sub, stars } as never), 'INVALID', /^Choose 1 to 3 stars$/);
    for (const half of [{ score: 3 }, { maxScore: 10 }, { score: 3, maxScore: null }]) {
      fails(await assignments.gradePhotoWork({ submissionId: sub, stars: 2, ...half }), 'INVALID', /^Give the score and what it’s out of$/);
    }
    for (const bad of [{ score: 11, maxScore: 10 }, { score: -1, maxScore: 10 }, { score: 0, maxScore: 0 }, { score: 1, maxScore: MAX_PHOTO_SCORE + 1 }]) {
      fails(await assignments.gradePhotoWork({ submissionId: sub, stars: 2, ...bad }), 'INVALID', /^The score can’t be more than what it’s out of$/);
    }
    expect((await db.submission.findUniqueOrThrow({ where: { id: sub } })).status).toBe('SUBMITTED');
  });

  it('is Vienne’s alone: a parent is refused, and someone signed out', async () => {
    const { sub } = await handedIn('photo');
    as('u_ana');
    fails(await assignments.gradePhotoWork({ submissionId: sub, stars: 3 }), 'FORBIDDEN');
    as(null);
    fails(await assignments.gradePhotoWork({ submissionId: sub, stars: 3 }), 'UNAUTHENTICATED');
    expect((await db.submission.findUniqueOrThrow({ where: { id: sub } })).status).toBe('SUBMITTED');
  });
});
