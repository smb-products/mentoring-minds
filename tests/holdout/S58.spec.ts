import { mkdir, readFile, writeFile } from 'node:fs/promises';
import type { Page } from '@playwright/test';
import type { e2eDb } from '../e2e/support/db';
import { expect, freshData, openAs, test } from '../e2e/support/fixtures';
import { main } from '../e2e/support/ui';

/**
 * S58 holdouts: a page that can't be drawn is never a silent blank (files that aren't PDFs at all, a broken JBIG2
 * scan, one broken image shared by every page), and the original it links to is still only the family's and Vienne's.
 */
freshData();

type Db = ReturnType<typeof e2eDb>;
const MESSAGE = 'This page can’t be shown here. Open the original.';

async function handIn(db: Db, files: Buffer[]) {
  const tag = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  const parent = await db.user.create({ data: { email: `hs58-${tag}@example.com`, name: 'Rosa Benitez', role: 'PARENT', status: 'ACTIVE', emailVerified: new Date() } });
  const child = await db.student.create({ data: { parentId: parent.id, firstName: 'Pablo', lastName: 'Benitez', grade: 4, schoolYear: '2026–27', subjects: { create: [{ subjectId: 'sub_math' }] } } });
  await mkdir('uploads/files', { recursive: true });
  const ids: string[] = [];
  for (const [i, bytes] of files.entries()) {
    const storageKey = `files/hs58_${tag}_${i}`;
    await writeFile(`uploads/${storageKey}`, bytes);
    const file = await db.fileAsset.create({ data: { storageKey, filename: `scan-${i + 1}.pdf`, mimeType: 'application/pdf', sizeBytes: bytes.length, uploadedById: parent.id, uploadedAt: new Date() } });
    ids.push(file.id);
  }
  const assignment = await db.assignment.create({ data: { title: `Page 14 ${tag}`, kind: 'PHOTO', subjectId: 'sub_math', pages: [{ fileId: 'fa_hundred' }], dueAt: new Date(Date.now() + 3 * 86_400_000) } });
  await db.submission.create({ data: { assignmentId: assignment.id, studentId: child.id, status: 'SUBMITTED', submittedAt: new Date(), submittedById: parent.id, photos: ids.map((fileId, i) => ({ number: i + 1, fileId })) } });
  return { assignment, ids };
}

const scan = async (name: string) => (await readFile(`tests/e2e/files/${name}`)).toString('latin1');
const view = (page: Page) => page.getByRole('dialog', { name: 'Check Pablo’s work' });
const drawing = (page: Page) => page.locator('[data-page] [data-pdf-page] canvas');

async function open(page: Page, assignmentId: string) {
  await page.goto(`/admin/assignments/${assignmentId}`);
  await main(page).getByRole('button', { name: 'Check', exact: true }).click();
  await expect(view(page)).toBeVisible();
}

/** Turns to a page of the hand-in with the strip beside (or under) it. */
const turnTo = (page: Page, number: number) => view(page).getByRole('button', { name: new RegExp(`page ${number}\\b`, 'i') }).first().click();

/** The same one-image scan on `count` pages: every page draws the very same image object. */
function onPages(pdf: string, count: number) {
  const body = pdf.match(/3 0 obj\n(<<[^\n]*>>)\nendobj/)![1];
  const extra = Array.from({ length: count - 1 }, (_, i) => 6 + i);
  const kids = [3, ...extra].map((n) => `${n} 0 R`).join(' ');
  return pdf
    .replace('/Kids [3 0 R] /Count 1', `/Kids [${kids}] /Count ${count}`)
    .replace('trailer', `${extra.map((n) => `${n} 0 obj\n${body}\nendobj\n`).join('')}trailer`)
    .replace('/Size 6', `/Size ${6 + extra.length}`);
}

const middle = (page: Page) =>
  drawing(page).evaluate((c: HTMLCanvasElement) => c.getContext('2d')!.getImageData(Math.floor(c.width / 2), Math.floor(c.height / 2), 1, 1).data[0]);

test('broken hand-ins say the page can’t be shown, and the original stays private', async ({ page, as, db, browser }) => {
  const jbig2 = await scan('scan-jbig2.pdf');
  const broken = jbig2
    .replace('\n0000000030000100000013\n', '\nFFFFFFFFFFFFFFFFFFFFFF\n')
    .replace('\n00000040000000400000000000000000450000\n', '\nFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFF\n');
  expect(broken).not.toBe(jbig2);
  const files = [Buffer.from(broken, 'latin1'), Buffer.from('this is not a PDF at all'), Buffer.alloc(0)];
  const { assignment, ids } = await handIn(db, files);
  await as('vienne');
  await open(page, assignment.id);
  for (const [i, id] of ids.entries()) {
    if (i) await turnTo(page, i + 1);
    await expect(view(page).locator(`[data-page="${id}:1"]`)).toBeAttached();
    const message = view(page).getByText(MESSAGE, { exact: true });
    await expect(message, `file ${i + 1}`).toBeVisible();
    await expect(drawing(page), `file ${i + 1}`).toHaveCount(0);
    await expect(message.getByRole('link', { name: 'Open the original' })).toHaveAttribute('href', `/api/files/${id}`);
  }

  // The link is no way in for anyone else.
  for (const who of ['grace', 'ana', 'tom'] as const) {
    const other = await openAs(browser, who);
    for (const id of ids) expect((await other.page.request.get(`/api/files/${id}`, { maxRedirects: 0 })).status(), `${who} reads ${id}`).toBeGreaterThanOrEqual(300);
    await other.close();
  }
  const signedOut = await browser.newContext();
  for (const id of ids) expect((await signedOut.request.get(`/api/files/${id}`, { maxRedirects: 0 })).status(), `signed out reads ${id}`).toBeGreaterThanOrEqual(300);
  await signedOut.close();
});

for (const good of [true, false]) {
  test(`a ${good ? 'good' : 'broken'} scan repeated on three pages ${good ? 'draws' : 'says it can’t be shown'} on every one`, async ({ page, as, db }) => {
    let pdf = await scan('scan-jpeg2000.pdf');
    if (!good) pdf = pdf.replace('\nFF4F\n', '\n0000\n');
    const { assignment, ids } = await handIn(db, [Buffer.from(onPages(pdf, 3), 'latin1')]);
    await as('vienne');
    await open(page, assignment.id);
    const message = view(page).getByText(MESSAGE, { exact: true });
    // Forward, then back to the first, once pdf.js has seen the image on several pages.
    for (const number of [1, 2, 3, 1]) {
      await turnTo(page, number);
      await expect(view(page).locator(`[data-page="${ids[0]}:${number}"]`)).toBeVisible();
      if (good) {
        await expect(drawing(page), `page ${number}`).toBeVisible();
        await expect.poll(() => middle(page), { message: `page ${number}` }).toBeLessThan(160);
        expect(await middle(page)).toBeGreaterThan(100);
        await expect(message).toHaveCount(0);
      } else {
        await expect(message, `page ${number}`).toBeVisible();
        await expect(drawing(page), `page ${number}`).toHaveCount(0);
      }
    }
  });
}
