/**
 * S45 holdouts: two families on one photo assignment, a PREVIEW parent and someone signed out, and a hand-in
 * made through the real upload path (createUpload, PUT, finishUpload). Demo data only.
 */
import { afterEach, describe, expect, it } from 'vitest';
import { as, db, fails, freshDemo, localTarget, ok, valuesOf } from '../integration/helpers';
import * as accounts from '@/server/accounts';
import * as assignments from '@/server/assignments';
import * as content from '@/server/content';
import { GET as download } from '@/app/api/files/[id]/route';
import { PUT as put } from '@/app/api/files/upload/[id]/route';

freshDemo();

const JPEG = Uint8Array.from([0xff, 0xd8, 0xff, 0xe0, 0, 16, 0x4a, 0x46, 0x49, 0x46, 0, 1, 1, 0, 0, 1, 0, 1, 0, 0, 0xff, 0xd9]);
const PDF = new TextEncoder().encode('%PDF-1.4\n1 0 obj<<>>endobj\n%%EOF\n');

/** Upload the way a screen does, as `userId`. */
async function upload(userId: string, mimeType: 'image/jpeg' | 'application/pdf' = 'image/jpeg') {
  as(userId);
  const bytes = mimeType === 'application/pdf' ? PDF : JPEG;
  const r = ok(await content.createUpload({ filename: mimeType === 'application/pdf' ? 'work.pdf' : 'work.jpg', mimeType, sizeBytes: bytes.byteLength }));
  const t = localTarget(r.upload);
  const res = await put(new Request(`http://localhost${t.url}`, { method: 'PUT', headers: t.headers, body: bytes }), { params: Promise.resolve({ id: r.file.id }) } as never);
  expect(res.status).toBe(204);
  ok(await content.finishUpload({ fileId: r.file.id }));
  return r.file.id;
}

async function open(userId: string | null, fileId: string) {
  as(userId);
  return (await download(new Request(`http://localhost/api/files/${fileId}`), { params: Promise.resolve({ id: fileId }) } as never)).status;
}

const subOf = async (assignmentId: string, studentId: string) => (await db.submission.findFirstOrThrow({ where: { assignmentId, studentId } })).id;

async function photoAssignment(studentIds: string[]) {
  const page = await upload('u_admin');
  const a = ok(await assignments.createPhotoAssignment({ title: 'Holdout page', pages: [page], studentIds }));
  return { a, page };
}

afterEach(async () => {
  await db.user.update({ where: { id: 'u_grace' }, data: { status: 'ACTIVE' } });
});

describe('S45 holdouts', () => {
  it('two families on one assignment never reach each other’s hand-in', async () => {
    const { a, page } = await photoAssignment(['s_mateo', 's_noah']);
    const anas = await upload('u_ana');
    const graces = await upload('u_grace');
    const anaSub = await subOf(a.id, 's_mateo');
    const graceSub = await subOf(a.id, 's_noah');
    as('u_ana');
    const a1 = ok(await assignments.submitPhotoWork({ submissionId: anaSub, photos: [anas] }));
    as('u_grace');
    const g1 = ok(await assignments.submitPhotoWork({ submissionId: graceSub, photos: [graces] }));
    as('u_admin');
    ok(await assignments.gradePhotoWork({ submissionId: anaSub, stars: 3, feedback: 'Only for the Mendozas' }));

    expect([await open('u_ana', page), await open('u_grace', page)]).toEqual([200, 200]);
    expect([await open('u_admin', anas), await open('u_ana', anas), await open('u_grace', graces)]).toEqual([200, 200, 200]);
    expect([await open('u_grace', anas), await open('u_ana', graces), await open(null, anas)]).toEqual([403, 403, 401]);

    as('u_grace');
    const list = ok(await assignments.listForStudent({ studentId: 's_noah' }));
    expect(JSON.stringify(list)).not.toContain(anas);
    expect(JSON.stringify(list)).not.toContain('Only for the Mendozas');
    fails(await assignments.listForStudent({ studentId: 's_mateo' }), 'FORBIDDEN');
    fails(await assignments.submitPhotoWork({ submissionId: anaSub, photos: [graces] }), 'FORBIDDEN');
    for (const key of ['adminNotes', 'passwordHash', 'storageKey', 'uploadedById']) expect(valuesOf([a1, g1, list], key), key).toEqual([]);
  });

  it('a PREVIEW parent and someone signed out get neither the pages nor a hand-in', async () => {
    const { a, page } = await photoAssignment(['s_noah']);
    const sub = await subOf(a.id, 's_noah');
    const photo = await upload('u_grace');
    await db.user.update({ where: { id: 'u_grace' }, data: { status: 'PREVIEW' } });
    for (const who of ['u_grace', 'u_tom', null]) {
      expect(await open(who, page), String(who)).toBe(who ? 403 : 401);
      as(who);
      expect((await assignments.listForStudent({ studentId: 's_noah' })).ok, String(who)).toBe(false);
      expect((await assignments.submitPhotoWork({ submissionId: sub, photos: [photo] })).ok, String(who)).toBe(false);
    }
    expect((await db.submission.findUniqueOrThrow({ where: { id: sub } })).status).toBe('ASSIGNED');
  });

  it('a child’s own sign-in uploads a PDF of the finished worksheet and hands it in; Vienne and the parent open it', async () => {
    as('u_admin');
    ok(await accounts.createStudentLogin({ studentId: 's_mateo' }));
    const login = (await db.student.findUniqueOrThrow({ where: { id: 's_mateo' } })).loginId!;
    const a = ok(await assignments.createPracticeAssignment({ title: 'Holdout worksheet', resourceId: 'res_area', needsHandIn: true, studentIds: ['s_mateo'] }));
    const pdf = await upload(login, 'application/pdf');
    as(login);
    const done = ok(await assignments.submitPhotoWork({ submissionId: await subOf(a.id, 's_mateo'), photos: [pdf] }));
    expect(done.status).toBe('SUBMITTED');
    expect([await open('u_admin', pdf), await open('u_ana', pdf), await open(login, pdf), await open('u_grace', pdf)]).toEqual([200, 200, 200, 403]);
  });
});
