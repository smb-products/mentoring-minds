import type { Page } from '@playwright/test';
import { expect, freshData, test } from '../e2e/support/fixtures';
import type { e2eDb } from '../e2e/support/db';
import { expectToast, main } from '../e2e/support/ui';

/** S54 holdouts: nothing carried from one child's page to the next, and wrong input in the view. */
freshData();

type Db = ReturnType<typeof e2eDb>;

async function handedIn(db: Db, title: string) {
  const a = await db.assignment.create({ data: { title, kind: 'PHOTO', subjectId: 'sub_math', pages: [{ fileId: 'fa_hundred' }] } });
  const subs = [];
  for (const [studentId, parentId, fileId] of [['s_mateo', 'u_ana', 'fa_arjun_work'], ['s_noah', 'u_grace', 'fa_lucia_work']]) {
    subs.push(await db.submission.create({ data: { assignmentId: a.id, studentId, status: 'SUBMITTED', submittedAt: new Date(), submittedById: parentId, photos: [{ number: 1, fileId }] } }));
  }
  return { a, mateo: subs[0], noah: subs[1] };
}

const view = (page: Page, first: string) => page.getByRole('dialog', { name: `Check ${first}’s work` });
const checkFor = (page: Page, name: string) => main(page).getByText(name, { exact: true }).locator('xpath=ancestor::div[.//button][1]').getByRole('button', { name: 'Check' });
const tool = (page: Page, name: string) => page.getByRole('toolbar', { name: 'Marking tools' }).getByRole('button', { name, exact: true });
const drawn = (page: Page) => page.locator('[data-annotation-canvas] [data-mark]');
const marksOf = (db: Db, submissionId: string) => db.photoMarkup.findMany({ where: { submissionId } });

async function at(page: Page, x: number, y: number) {
  await expect(page.locator('[data-page][data-ready]')).toBeVisible();
  const b = (await page.locator('[data-page]').boundingBox())!;
  return { x: b.x + x * b.width, y: b.y + y * b.height };
}
async function stroke(page: Page, y: number) {
  const [a, b] = [await at(page, 0.2, y), await at(page, 0.6, y)];
  await page.mouse.move(a.x, a.y);
  await page.mouse.down();
  await page.mouse.move(b.x, b.y, { steps: 6 });
  await page.mouse.up();
}

test('one child’s marks, undo and note don’t turn up on the next child’s page', async ({ page, as, db }) => {
  const { a, mateo, noah } = await handedIn(db, 'Holdout two children');
  await as('vienne');
  await page.goto(`/admin/assignments/${a.id}`);
  await checkFor(page, 'Mateo Mendoza').click();
  await stroke(page, 0.3);
  await view(page, 'Mateo').getByLabel('Note for the family (optional)').fill('Mateo only note');
  // Done straight away, before the quiet second has passed.
  await view(page, 'Mateo').getByRole('button', { name: 'Done' }).click();
  await expect(view(page, 'Mateo')).toBeHidden();

  await checkFor(page, 'Noah Kim').click();
  await expect(page.locator('[data-page][data-ready]')).toBeVisible();
  await expect(drawn(page)).toHaveCount(0);
  await expect(tool(page, 'Undo')).toBeDisabled();
  await expect(view(page, 'Noah').getByLabel('Note for the family (optional)')).toHaveValue('');
  await expect(view(page, 'Noah').getByRole('button', { name: /, marked$/ })).toHaveCount(0);
  await view(page, 'Noah').getByRole('button', { name: 'Done' }).click();

  expect((await marksOf(db, mateo.id)).map((m) => m.fileId)).toEqual(['fa_arjun_work']);
  expect(await marksOf(db, noah.id)).toEqual([]);
});

test('an empty text leaves no mark, and a refused score keeps the view and her mark', async ({ page, as, db }) => {
  const { a, mateo } = await handedIn(db, 'Holdout wrong marks');
  await as('vienne');
  await page.goto(`/admin/assignments/${a.id}`);
  await checkFor(page, 'Mateo Mendoza').click();
  const d = view(page, 'Mateo');

  await tool(page, 'Text').click();
  const p = await at(page, 0.3, 0.4);
  await page.mouse.click(p.x, p.y);
  await page.getByRole('textbox', { name: 'Text on the page' }).fill('    ');
  await tool(page, 'Pen').click();
  await expect(drawn(page)).toHaveCount(0);

  await stroke(page, 0.6);
  await d.getByRole('radio', { name: '2 stars' }).click();
  await d.getByLabel('Score').fill('11');
  await d.getByLabel('Out of').fill('10');
  await d.getByRole('button', { name: 'Save' }).click();
  await expectToast(page, 'The score can’t be more than what it’s out of');
  await expect(d).toBeVisible();
  await expect(drawn(page)).toHaveCount(1);
  expect((await db.submission.findUniqueOrThrow({ where: { id: mateo.id } })).status).toBe('SUBMITTED');
  const saved = await marksOf(db, mateo.id);
  expect(saved).toHaveLength(1);
  expect(saved[0].marks).toMatchObject({ texts: [] });
});
