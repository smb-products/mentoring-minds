'use server';
/**
 * server/assignments — book homework with the digital answer sheet, plus simple
 * practice links. Book-only: there is no authored question bank.
 *
 *   BOOK      "Test 2, #1–20": the child works in their own book and fills in
 *             numbered answer slots. Checked here against Vienne's key; the key
 *             never reaches a family's device.
 *   PRACTICE  A link or resource. The family taps Done, or, for a worksheet that
 *             needs a hand-in (needsHandIn), hands in photos or a file of it.
 *   PHOTO     Pages Vienne photographed (S45). The child works on paper and the
 *             family hands in photos; she checks them (gradePhotoWork).
 *
 * Contract: tests/contract/mock/server/assignments.js (the frozen mock)
 */
import { Prisma } from '@prisma/client';
import { z } from 'zod';
import { db } from '@/lib/db';
import { requireAdmin, requireLearner, requireLearnerAccess } from '@/lib/guards';
import { action, ApiError, found, need, query } from '@/lib/result';
import { httpsUrl, id, ids, instant, optText, parse, testKey, text } from '@/lib/validate';
import { bookItemDTO, bookSummary, familyResourceInclude, handedInFiles, MARKABLE, markupFor, photoFiles, resourceForFamily, submissionDTO, submissionDTOs, submissionInclude, testsOf, type Photo, type ScoredAnswer } from '@/lib/dto';
import { itemsFor } from '@/lib/book-results';
import { visibleTo } from '@/lib/files';
import { scoreSheet, starsFor, type KeyItem } from '@/lib/grading';
import { markCount, markupPage, marksSchema, type Marks } from '@/lib/markup';
import { notify, notifyAdmins } from '@/lib/notify';
import { HANDIN_TYPES, handedInWithPhotos, MAX_ASSIGNMENT_PAGES, MAX_HANDIN_PHOTOS, MAX_PHOTO_SCORE, PAGE_TYPES, pageFiles, pagesDTO } from '@/lib/photo-work';

const MATH = 'sub_math';
const OPEN_FOR_WORK = ['ASSIGNED', 'RETURNED'] as const;
type Tx = Prisma.TransactionClient;

/* ── Vienne: lists and detail ───────────────────────────── */

export const listAssignments = query(async () => {
  await requireAdmin();
  const rows = await db.assignment.findMany({ include: { book: true, submissions: { include: submissionInclude } } });
  const keyCounts = await db.bookItem.groupBy({ by: ['bookId', 'test'], _count: true });
  const files = await photoFiles(rows.flatMap((a) => a.submissions));
  const pages = await pageFiles(rows);
  return rows
    .sort((a, b) => (b.dueAt?.toISOString() ?? '').localeCompare(a.dueAt?.toISOString() ?? ''))
    .map(({ submissions: subs, book, ...a }) => {
      const graded = subs.filter((s) => s.status === 'GRADED' && s.maxScore);
      const inRange = a.kind === 'BOOK' ? Math.max(0, (a.bookTo ?? 0) - (a.bookFrom ?? 1) + 1) : 0;
      const keyed = keyCounts.find((k) => k.bookId === a.bookId && k.test === a.bookTest)?._count ?? 0;
      return {
        ...a,
        pages: pagesDTO(a, pages),
        book: bookSummary(book),
        questionCount: Math.min(inRange, keyed),
        submissions: subs.map((s) => submissionDTO(s, files)),
        counts: {
          assigned: subs.length,
          done: subs.filter((s) => s.status === 'SUBMITTED' || s.status === 'GRADED').length,
          toGrade: subs.filter((s) => s.status === 'SUBMITTED').length,
        },
        averagePercent: graded.length ? Math.round((graded.reduce((n, s) => n + (s.score ?? 0) / s.maxScore!, 0) / graded.length) * 100) : null,
      };
    });
});

/** One assignment with per-question results and a summary by FAST area. */
export const getAssignment = query(async (input: { assignmentId: string }) => {
  await requireAdmin();
  const { assignmentId } = parse(z.object({ assignmentId: id }), input);
  const a = found(await db.assignment.findUnique({ where: { id: assignmentId }, include: { book: true, submissions: { include: submissionInclude } } }), 'Assignment');
  const items = await itemsFor(a);
  const finished = a.submissions.filter((s) => s.answers);
  const grade = a.book?.grade ?? 0;
  const perItem = items.map((it) => {
    const results = finished.map((s) => (s.answers as ScoredAnswer[]).find((x) => x.number === it.number)?.correct);
    return {
      ...bookItemDTO(it, { grade, withAnswer: true }),
      right: results.filter((x) => x === true).length,
      wrong: results.filter((x) => x === false).length,
      pending: results.filter((x) => x == null).length,
    };
  });
  const areas = new Map<string, { id: string; name: string; fullName: string; right: number; total: number }>();
  for (const it of perItem) {
    const row = areas.get(it.area.id) ?? { ...it.area, right: 0, total: 0 };
    row.right += it.right;
    row.total += it.right + it.wrong;
    areas.set(it.area.id, row);
  }
  const { submissions, book, ...rest } = a;
  const markup = await markupFor(submissions, { admin: true });
  const subs = (await submissionDTOs(submissions)).map((s) => ({ ...s, markup: markup.get(s.id) ?? [] }));
  return { ...rest, pages: pagesDTO(a, await pageFiles([a])), book: bookSummary(book), items: perItem, areas: [...areas.values()], submissions: subs };
});

async function assignees(studentIds: string[]) {
  const unique = [...new Set(studentIds)];
  const students = await db.student.findMany({ where: { id: { in: unique }, status: { not: 'ARCHIVED' } } });
  need(students.length === unique.length, 'One of those students wasn’t found');
  return students;
}

/** Assign book questions. `from`/`to` default to the whole test; every question needs its key. */
export const createBookAssignment = action(
  async (input: { bookId: string; test: string; from?: number; to?: number; dueAt?: string | null; instructions?: string; studentIds: string[] }) => {
    await requireAdmin();
    const v = parse(
      z.object({
        bookId: id,
        test: testKey,
        from: z.number().int().min(1).default(1),
        to: z.number().int().min(1).optional(),
        dueAt: instant.nullish(),
        instructions: optText(1000),
        studentIds: ids.min(1, 'Choose at least one student'),
      }),
      input,
    );
    const book = found(await db.book.findUnique({ where: { id: v.bookId } }), 'Book');
    const t = found(testsOf(book).find((x) => x.key === v.test), 'Test');
    const last = Math.min(v.to ?? t.count, t.count);
    need(v.from <= last, 'The question range is backwards');
    const keyed = await db.bookItem.count({ where: { bookId: book.id, test: t.key, number: { gte: v.from, lte: last } } });
    if (keyed < last - v.from + 1) throw new ApiError('NO_KEY', `Add the answer key for ${t.name} first (Content → Book).`);
    const students = await assignees(v.studentIds);
    const wrong = students.filter((s) => s.grade !== book.grade);
    need(!wrong.length, `${wrong.map((s) => s.firstName).join(', ')} isn’t in grade ${book.grade}`);

    const range = v.from === 1 && last === t.count ? '' : `, #${v.from}–${last}`;
    const a = await db.assignment.create({
      data: {
        title: `${t.name}${range}`,
        instructions: v.instructions || 'Do these in your book, then fill in your answers here.',
        kind: 'BOOK',
        subjectId: MATH,
        bookId: book.id,
        bookTest: t.key,
        bookFrom: v.from,
        bookTo: last,
        dueAt: v.dueAt ?? null,
        submissions: { create: students.map((s) => ({ studentId: s.id })) },
      },
    });
    const work = await workIds(a.id);
    await Promise.all(students.map((s) => notify({ userId: s.parentId, audience: 'PARENT', type: 'ASSIGNMENT_GIVEN', title: `New book homework for ${s.firstName}`, body: a.title, href: '/parent/learning', about: work.get(s.id), studentId: s.id })));
    return a;
  },
);

const HAND_IN_WORKSHEET = 'Choose a worksheet from your library for a hand-in';

export const createPracticeAssignment = action(async (input: { title: string; instructions?: string; resourceId?: string | null; url?: string | null; needsHandIn?: boolean; dueAt?: string | null; studentIds: string[] }) => {
  await requireAdmin();
  const v = parse(
    z.object({
      title: text(120).min(1, 'Give it a title'),
      instructions: optText(1000),
      resourceId: id.nullish(),
      // A link pasted right here (Javaris, 2026-12-12): saved as a link in her library, shared with these students.
      url: z.union([httpsUrl, z.literal(''), z.null()]).optional(),
      // A worksheet the family prints and hands in with photos (Javaris, 2026-12-13).
      needsHandIn: z.boolean().default(false),
      dueAt: instant.nullish(),
      studentIds: ids.min(1, 'Choose at least one student'),
    }),
    input,
  );
  need(!(v.url && v.resourceId), 'Paste a link or choose from your library, not both');
  if (v.needsHandIn) need(!v.url && v.resourceId, HAND_IN_WORKSHEET);
  const students = await assignees(v.studentIds); // checked before anything is saved
  if (v.url) {
    const link = await db.resource.create({
      data: { title: v.title, kind: 'LINK', subjectId: MATH, url: v.url, gradeMin: 0, gradeMax: 7, visibility: 'SELECTED', status: 'PUBLISHED', shares: { create: students.map((st) => ({ studentId: st.id })) } },
    });
    v.resourceId = link.id;
  }
  const resource = v.resourceId ? found(await db.resource.findFirst({ where: { id: v.resourceId, deletedAt: null }, include: { shares: { select: { studentId: true } } } }), 'Resource') : null;
  if (v.needsHandIn) need(resource?.fileId && (resource.kind === 'WORKSHEET' || resource.kind === 'IMAGE'), HAND_IN_WORKSHEET);
  if (resource) {
    // The family opens the resource from the assignment, so every child on it must be able to see it.
    const blocked = students.filter((s) => !visibleTo(resource, s)).map((s) => s.firstName);
    const who = blocked.length > 1 ? `${blocked.slice(0, -1).join(', ')} and ${blocked.at(-1)}` : blocked[0];
    need(resource.status === 'PUBLISHED', `“${resource.title}” is still a draft, so ${who} can’t open it. Publish it in the library first.`);
    need(!blocked.length, `${who} can’t see “${resource.title}”. Share it with them in the library first, or choose other students.`);
  }
  const a = await db.assignment.create({
    data: { title: v.title, instructions: v.instructions, kind: 'PRACTICE', needsHandIn: v.needsHandIn, subjectId: MATH, resourceId: v.resourceId ?? null, dueAt: v.dueAt ?? null, submissions: { create: students.map((s) => ({ studentId: s.id })) } },
  });
  const work = await workIds(a.id);
  await Promise.all(students.map((s) => notify({ userId: s.parentId, audience: 'PARENT', type: 'ASSIGNMENT_GIVEN', title: `New practice for ${s.firstName}`, body: a.title, href: '/parent/learning', about: work.get(s.id), studentId: s.id })));
  return a;
});

/**
 * PHOTO (S45): pages Vienne photographed, in order. She uploads them first (content.createUpload /
 * finishUpload); only the assigned families can open them (lib/files.ts, canReadFile).
 */
export const createPhotoAssignment = action(async (input: { title: string; instructions?: string; pages: string[]; dueAt?: string | null; studentIds: string[] }) => {
  const user = await requireAdmin();
  const v = parse(
    z.object({
      title: text(120).min(1, 'Give it a title'),
      instructions: optText(1000),
      pages: z.array(id).max(100, `Up to ${MAX_ASSIGNMENT_PAGES} pages per assignment`).default([]),
      dueAt: instant.nullish(),
      studentIds: ids.min(1, 'Choose at least one student'),
    }),
    input,
  );
  need(v.pages.length, 'Add a photo of the page first');
  need(v.pages.length <= MAX_ASSIGNMENT_PAGES, `Up to ${MAX_ASSIGNMENT_PAGES} pages per assignment`);
  need(new Set(v.pages).size === v.pages.length, 'That page is in twice');
  const files = await db.fileAsset.findMany({ where: { id: { in: v.pages } } });
  v.pages.forEach((fileId, i) => {
    const f = files.find((x) => x.id === fileId);
    need(f?.uploadedAt && f.uploadedById === user.id && PAGE_TYPES.includes(f.mimeType), `Page ${i + 1} didn’t upload. Add it again.`);
  });
  const students = await assignees(v.studentIds);
  const a = await db.assignment.create({
    data: {
      title: v.title,
      instructions: v.instructions,
      kind: 'PHOTO',
      subjectId: MATH,
      pages: v.pages.map((fileId) => ({ fileId })),
      dueAt: v.dueAt ?? null,
      submissions: { create: students.map((s) => ({ studentId: s.id })) },
    },
  });
  const work = await workIds(a.id);
  await Promise.all(students.map((s) => notify({ userId: s.parentId, audience: 'PARENT', type: 'ASSIGNMENT_GIVEN', title: `New homework for ${s.firstName}`, body: a.title, href: '/parent/learning', about: work.get(s.id), studentId: s.id })));
  return a;
});

/** Each child's submission on an assignment, so each child's homework push has its own tag. */
async function workIds(assignmentId: string) {
  const subs = await db.submission.findMany({ where: { assignmentId }, select: { id: true, studentId: true } });
  return new Map(subs.map((s) => [s.studentId, s.id]));
}

/* ── Families: the answer sheet ─────────────────────────── */

/**
 * A student's work. Book questions go out WITHOUT their answers; after checking,
 * each slot's result is in `answers[].correct`, so the child sees what to redo.
 */
export const listForStudent = query(async (input: { studentId: string }) => {
  const { studentId } = parse(z.object({ studentId: id }), input);
  await requireLearnerAccess(studentId);
  const student = found(await db.student.findUnique({ where: { id: studentId } }), 'Student');
  const subs = await db.submission.findMany({ where: { studentId }, include: { ...submissionInclude, assignment: { include: { book: true, resource: { include: familyResourceInclude } } } } });
  const files = await photoFiles(subs);
  const pages = await pageFiles(subs.map((s) => s.assignment));
  const markup = await markupFor(subs, { admin: false });
  const out = await Promise.all(
    subs.map(async (s) => {
      const { book, resource, ...a } = s.assignment;
      const slots = (await itemsFor(a)).map((it) => bookItemDTO(it, { grade: student.grade, withAnswer: false }));
      return { ...submissionDTO(s, files), markup: markup.get(s.id) ?? [], assignment: { ...a, pages: pagesDTO(a, pages), book: bookSummary(book), resource: resource && !resource.deletedAt ? resourceForFamily(resource) : null, slots } };
    }),
  );
  return out.sort((a, b) => (a.assignment.dueAt?.toISOString() ?? '').localeCompare(b.assignment.dueAt?.toISOString() ?? ''));
});

type Caller = { id: string; role: string };

/** A family looks only among its own children's work, so nothing says which other ids exist. */
function workOf(user: Caller, submissionId: string): Prisma.SubmissionWhereInput {
  return user.role === 'ADMIN' ? { id: submissionId } : { id: submissionId, student: user.role === 'STUDENT' ? { loginId: user.id } : { parentId: user.id } };
}

/** Another family's submission and a missing one get the same answer. */
function ownWork<T>(user: Caller, sub: T | null): T {
  if (user.role === 'ADMIN') return found(sub, 'Assignment');
  if (!sub) throw new ApiError('FORBIDDEN', 'You don’t have access to this student.');
  return sub;
}

const answerList = z.array(z.object({ number: z.number().int().min(1).max(200), value: z.string().max(40).nullable() })).max(200);

/** Progress is saved as the child goes, so closing the app loses nothing. */
export const saveAnswerDraft = action(async (input: { submissionId: string; answers: { number: number; value: string | null }[] }) => {
  const user = await requireLearner();
  const v = parse(z.object({ submissionId: id, answers: answerList }), input);
  const sub = ownWork(user, await db.submission.findFirst({ where: workOf(user, v.submissionId) }));
  const n = await db.submission.updateMany({ where: { id: sub.id, status: { in: [...OPEN_FOR_WORK] } }, data: { draft: v.answers } });
  need(n.count, 'This was already handed in');
  return true;
});

/** Photos must be finished uploads by this family (or Vienne). */
async function checkPhotos(photos: Photo[], userId: string, numbers: number[]) {
  if (!photos.length) return [];
  const kept = photos.filter((p) => numbers.includes(p.number));
  const files = await db.fileAsset.findMany({ where: { id: { in: kept.map((p) => p.fileId) } } });
  for (const p of kept) {
    const f = files.find((x) => x.id === p.fileId);
    need(f?.uploadedAt && f.mimeType.startsWith('image/'), `The photo for #${p.number} didn’t upload. Add it again.`);
    need(f.uploadedById === userId, `The photo for #${p.number} didn’t upload. Add it again.`, 'FORBIDDEN');
  }
  return kept;
}

async function addMissesToRedo(tx: Tx, studentId: string, submissionId: string, items: { id: string; number: number }[], scored: ScoredAnswer[]) {
  for (const s of scored.filter((x) => x.correct === false)) {
    const item = items.find((it) => it.number === s.number);
    if (!item) continue;
    const open = await tx.redoItem.findFirst({ where: { studentId, bookItemId: item.id, clearedAt: null } });
    if (!open) await tx.redoItem.create({ data: { studentId, bookItemId: item.id, source: 'ANSWER_SHEET', submissionId } });
  }
}

/**
 * Hand in an answer sheet. Checked on the server; misses go on the redo list.
 * Waits for Vienne only when there are written (OPEN) answers to look at.
 */
export const submitAnswerSheet = action(async (input: { submissionId: string; answers?: { number: number; value: string | null }[]; photos?: Photo[] }) => {
  const user = await requireLearner();
  const v = parse(z.object({ submissionId: id, answers: answerList.default([]), photos: z.array(z.object({ number: z.number().int(), fileId: id })).max(200).default([]) }), input);
  const sub = ownWork(user, await db.submission.findFirst({ where: workOf(user, v.submissionId), include: { assignment: true, student: true } }));
  need((OPEN_FOR_WORK as readonly string[]).includes(sub.status), 'This was already handed in');
  need(sub.assignment.kind === 'BOOK', 'This isn’t a book assignment');
  const items = await itemsFor(sub.assignment);
  const blank = items.filter((it) => it.format !== 'OPEN' && !String(v.answers.find((a) => a.number === it.number)?.value ?? '').trim());
  need(!blank.length, `Answer every question first. Still empty: #${blank.map((x) => x.number).join(', #')}`);
  const openNumbers = items.filter((it) => it.format === 'OPEN').map((it) => it.number);
  const noPhoto = openNumbers.filter((n) => !v.photos.some((p) => p.number === n && p.fileId));
  need(!noPhoto.length, `Add a photo of your work for #${noPhoto.join(', #')}`);
  const photos = await checkPhotos(v.photos, user.id, openNumbers);

  const r = scoreSheet(items as KeyItem[], v.answers);
  const now = new Date();
  const updated = await db.$transaction(async (tx) => {
    // Guarded update: a double tap can't hand the same sheet in twice.
    const claimed = await tx.submission.updateMany({
      where: { id: sub.id, status: { in: [...OPEN_FOR_WORK] } },
      data: {
        answers: r.scored,
        draft: Prisma.DbNull,
        photos,
        autoScore: r.autoScore,
        maxScore: r.maxScore,
        score: r.waiting ? null : r.autoScore,
        stars: r.stars,
        status: r.waiting ? 'SUBMITTED' : 'GRADED',
        submittedById: user.id,
        submittedAt: now,
        gradedAt: r.waiting ? null : now,
      },
    });
    need(claimed.count, 'This was already handed in');
    await addMissesToRedo(tx, sub.studentId, sub.id, items, r.scored);
    return tx.submission.findUniqueOrThrow({ where: { id: sub.id }, include: submissionInclude });
  });
  const right = r.scored.filter((x) => x.correct).length;
  const checked = r.scored.filter((x) => x.correct !== null).length;
  const written = items.length - checked;
  await notifyAdmins({
    type: 'SUBMISSION_RECEIVED',
    title: `${sub.student.firstName} finished ${sub.assignment.title}`,
    body: `${right} of ${checked} right.${r.waiting ? ` ${written} written ${written === 1 ? 'answer' : 'answers'} to check.` : ''}`,
    href: `/admin/assignments/${sub.assignmentId}`,
    about: sub.id,
    studentId: sub.studentId,
    parentId: sub.student.parentId,
  });
  const [dto] = await submissionDTOs([updated]);
  return { ...dto, slots: items.map((it) => bookItemDTO(it, { grade: sub.student.grade, withAnswer: false })) };
});

/** PRACTICE: the family taps Done. */
export const markPracticeDone = action(async (input: { submissionId: string }) => {
  const user = await requireLearner();
  const { submissionId } = parse(z.object({ submissionId: id }), input);
  const sub = ownWork(user, await db.submission.findFirst({ where: workOf(user, submissionId), include: { assignment: true } }));
  need(!handedInWithPhotos(sub.assignment), 'Take a photo of the finished work and hand it in.');
  need(sub.assignment.kind === 'PRACTICE', 'This one has an answer sheet');
  const now = new Date();
  const n = await db.submission.updateMany({
    where: { id: sub.id, status: { in: [...OPEN_FOR_WORK] } },
    data: { status: 'GRADED', score: 1, maxScore: 1, stars: 3, submittedById: user.id, submittedAt: now, gradedAt: now },
  });
  need(n.count, 'This is already done');
  const [dto] = await submissionDTOs([await db.submission.findUniqueOrThrow({ where: { id: sub.id }, include: submissionInclude })]);
  return dto;
});

/**
 * PHOTO, or a worksheet that needs a hand-in (S45): the family hands in photos or a file of the
 * finished pages, stored as the submission's photos so the photo DTO, file access and clean-up
 * work unchanged. A hand-in after a return replaces the earlier photos.
 */
export const submitPhotoWork = action(async (input: { submissionId: string; photos: string[] }) => {
  const user = await requireLearner();
  const v = parse(z.object({ submissionId: id, photos: z.array(id).max(100, `Up to ${MAX_HANDIN_PHOTOS} photos or files per hand-in`).default([]) }), input);
  const sub = ownWork(user, await db.submission.findFirst({ where: workOf(user, v.submissionId), include: { assignment: true, student: true } }));
  need(handedInWithPhotos(sub.assignment), 'This one isn’t handed in with photos');
  need((OPEN_FOR_WORK as readonly string[]).includes(sub.status), 'This was already handed in');
  need(v.photos.length, 'Add a photo of the finished work first');
  need(v.photos.length <= MAX_HANDIN_PHOTOS, `Up to ${MAX_HANDIN_PHOTOS} photos or files per hand-in`);
  need(new Set(v.photos).size === v.photos.length, 'That photo or file is in twice');
  const files = await db.fileAsset.findMany({ where: { id: { in: v.photos } } });
  v.photos.forEach((fileId, i) => {
    const f = files.find((x) => x.id === fileId);
    const message = `Photo or file ${i + 1} didn’t upload. Add it again.`;
    need(f?.uploadedAt && HANDIN_TYPES.includes(f.mimeType), message);
    need(f.uploadedById === user.id, message, 'FORBIDDEN');
  });

  // Guarded update: two hand-ins at once store one.
  const claimed = await db.submission.updateMany({
    where: { id: sub.id, status: { in: [...OPEN_FOR_WORK] } },
    data: {
      status: 'SUBMITTED',
      photos: v.photos.map((fileId, i) => ({ number: i + 1, fileId })),
      submittedById: user.id,
      submittedAt: new Date(),
      score: null,
      maxScore: null,
      stars: 0,
      gradedAt: null,
    },
  });
  need(claimed.count, 'This was already handed in');
  const n = v.photos.length;
  await notifyAdmins({
    type: 'SUBMISSION_RECEIVED',
    title: `${sub.student.firstName} handed in ${sub.assignment.title}`,
    body: `${n} ${n === 1 ? 'photo' : 'photos'} to check.`,
    href: `/admin/assignments/${sub.assignmentId}`,
    about: sub.id,
    studentId: sub.studentId,
    parentId: sub.student.parentId,
  });
  const [dto] = await submissionDTOs([await db.submission.findUniqueOrThrow({ where: { id: sub.id }, include: submissionInclude })]);
  return dto;
});

/* ── Vienne: checking written answers ───────────────────── */

export const gradingQueue = query(async () => {
  await requireAdmin();
  return submissionDTOs(await db.submission.findMany({ where: { status: 'SUBMITTED' }, include: submissionInclude, orderBy: { submittedAt: 'asc' } }));
});

/** Vienne marks the written answers (and may override any auto-marked one). */
export const gradeSubmission = action(async (input: { submissionId: string; results?: { number: number; correct: boolean }[]; feedback?: string | null }) => {
  await requireAdmin();
  const v = parse(z.object({ submissionId: id, results: z.array(z.object({ number: z.number().int(), correct: z.boolean() })).max(200).default([]), feedback: optText(2000) }), input);
  const sub = found(await db.submission.findUnique({ where: { id: v.submissionId }, include: { assignment: true, student: true } }), 'Assignment');
  need(sub.answers && (sub.status === 'SUBMITTED' || sub.status === 'GRADED'), 'Nothing to grade yet');
  const items = await itemsFor(sub.assignment);
  const answers = (sub.answers as ScoredAnswer[]).map((a) => {
    const r = v.results.find((x) => x.number === a.number);
    return r ? { ...a, correct: r.correct } : a;
  });
  const missing = answers.filter((a) => a.correct === null);
  need(!missing.length, `Mark #${missing.map((x) => x.number).join(', #')} right or wrong`);
  const score = items.reduce((t, it) => t + (answers.find((a) => a.number === it.number)?.correct ? it.points : 0), 0);
  const updated = await db.$transaction(async (tx) => {
    await tx.submission.update({ where: { id: sub.id }, data: { answers, score, stars: starsFor(score, sub.maxScore ?? 0), feedback: v.feedback, status: 'GRADED', gradedAt: new Date() } });
    await addMissesToRedo(tx, sub.studentId, sub.id, items, answers);
    return tx.submission.findUniqueOrThrow({ where: { id: sub.id }, include: submissionInclude });
  });
  await notify({ userId: sub.student.parentId, audience: 'PARENT', type: 'WORK_GRADED', title: `Mrs. Elliott checked ${sub.student.firstName}’s ${sub.assignment.title}`, body: `${score} of ${sub.maxScore} points`, href: '/parent/learning', about: sub.id, studentId: sub.studentId });
  const [dto] = await submissionDTOs([updated]);
  return dto;
});

const STARS = 'Choose 1 to 3 stars';

/** Vienne checks a photo hand-in (S45): stars, and a score if she wants one. She can save again to change it. */
export const gradePhotoWork = action(async (input: { submissionId: string; stars: number; score?: number | null; maxScore?: number | null; feedback?: string | null }) => {
  await requireAdmin();
  const v = parse(
    z.object({
      submissionId: id,
      stars: z.number({ error: STARS }).int(STARS).min(1, STARS).max(3, STARS),
      score: z.number().int().nullish(),
      maxScore: z.number().int().nullish(),
      feedback: optText(2000),
    }),
    input,
  );
  const sub = found(await db.submission.findUnique({ where: { id: v.submissionId }, include: { assignment: true, student: true } }), 'Assignment');
  need(handedInWithPhotos(sub.assignment), 'This one has no hand-in to check');
  need(sub.status === 'SUBMITTED' || sub.status === 'GRADED', 'Nothing to grade yet');
  const score = v.score ?? null;
  const maxScore = v.maxScore ?? null;
  need((score === null) === (maxScore === null), 'Give the score and what it’s out of');
  if (score !== null && maxScore !== null) need(score >= 0 && score <= maxScore && maxScore >= 1 && maxScore <= MAX_PHOTO_SCORE, 'The score can’t be more than what it’s out of');
  const n = await db.submission.updateMany({
    where: { id: sub.id, status: { in: ['SUBMITTED', 'GRADED'] } },
    data: { status: 'GRADED', stars: v.stars, score, maxScore, feedback: v.feedback, gradedAt: new Date() },
  });
  need(n.count, 'Nothing to grade yet');
  await notify({
    userId: sub.student.parentId,
    audience: 'PARENT',
    type: 'WORK_GRADED',
    title: `Mrs. Elliott checked ${sub.student.firstName}’s ${sub.assignment.title}`,
    body: score !== null ? `${score} of ${maxScore} points` : `${v.stars} ${v.stars === 1 ? 'star' : 'stars'}`,
    href: '/parent/learning',
    about: sub.id,
    studentId: sub.studentId,
  });
  const [dto] = await submissionDTOs([await db.submission.findUniqueOrThrow({ where: { id: sub.id }, include: submissionInclude })]);
  return dto;
});

/**
 * Vienne's marks on one handed-in page (S53), saved as she goes and kept apart from the child's photo or file.
 * No marks clears the page. Nobody is notified: the family hears when she saves her check or sends it back.
 */
export const saveMarkup = action(async (input: { submissionId: string; fileId: string; page: number; marks: Partial<Marks> }) => {
  await requireAdmin();
  const v = parse(z.object({ submissionId: id, fileId: id, page: markupPage, marks: marksSchema }), input);
  const sub = found(await db.submission.findUnique({ where: { id: v.submissionId } }), 'Assignment');
  need(MARKABLE.includes(sub.status), 'This hasn’t been handed in yet');
  const file = handedInFiles(sub).includes(v.fileId) ? await db.fileAsset.findUnique({ where: { id: v.fileId } }) : null;
  need(file, 'That page isn’t part of this hand-in. Refresh and try again.', 'FORBIDDEN');
  need(v.page === 1 || file.mimeType === 'application/pdf', 'A photo has only one page', 'FORBIDDEN');
  const key = { submissionId: sub.id, fileId: file.id, page: v.page };
  if (!markCount(v.marks)) {
    await db.photoMarkup.deleteMany({ where: key });
    return { fileId: file.id, page: v.page, updatedAt: new Date() };
  }
  const { updatedAt } = await db.photoMarkup.upsert({ where: { submissionId_fileId_page: key }, create: { ...key, marks: v.marks }, update: { marks: v.marks } });
  return { fileId: file.id, page: v.page, updatedAt };
});

/** Sends work back to redo, keeping the child's answers as the starting point. */
export const returnSubmission = action(async (input: { submissionId: string; feedback: string }) => {
  await requireAdmin();
  const v = parse(z.object({ submissionId: id, feedback: z.string().trim().min(1, 'Say what to redo').max(2000) }), input);
  const sub = found(await db.submission.findUnique({ where: { id: v.submissionId }, include: { student: true } }), 'Assignment');
  need(sub.status === 'SUBMITTED' || sub.status === 'GRADED', 'This hasn’t been handed in yet');
  const draft = (sub.answers as ScoredAnswer[] | null)?.map(({ number, value }) => ({ number, value })) ?? null;
  const updated = await db.submission.update({
    where: { id: sub.id },
    data: { status: 'RETURNED', feedback: v.feedback, draft: draft ?? Prisma.DbNull },
    include: submissionInclude,
  });
  await notify({ userId: sub.student.parentId, audience: 'PARENT', type: 'WORK_RETURNED', title: `Mrs. Elliott returned ${sub.student.firstName}’s work`, body: v.feedback, href: '/parent/learning', about: sub.id, studentId: sub.studentId });
  const [dto] = await submissionDTOs([updated]);
  return dto;
});
