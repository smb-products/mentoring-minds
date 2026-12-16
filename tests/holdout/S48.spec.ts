import type { Page } from '@playwright/test';
import { expect, freshData, test, type Who } from '../e2e/support/fixtures';
import type { e2eDb } from '../e2e/support/db';
import { expectToast, main, waitingForApproval } from '../e2e/support/ui';

/** S48 holdouts: wrong input in the Check drawer, nothing carried from one child to the next, and who can open the page. */
freshData();

type Db = ReturnType<typeof e2eDb>;

async function assignment(db: Db, title: string, status: 'SUBMITTED' | 'ASSIGNED') {
  const a = await db.assignment.create({ data: { title, kind: 'PHOTO', subjectId: 'sub_math', pages: [{ fileId: 'fa_hundred' }] } });
  const subs = [];
  for (const [studentId, parentId, fileId] of [['s_mateo', 'u_ana', 'fa_arjun_work'], ['s_noah', 'u_grace', 'fa_lucia_work']]) {
    subs.push(
      await db.submission.create({
        data: { assignmentId: a.id, studentId, status, ...(status === 'SUBMITTED' && { submittedAt: new Date(), submittedById: parentId, photos: [{ number: 1, fileId }] }) },
      }),
    );
  }
  return { a, mateo: subs[0], noah: subs[1] };
}

const drawer = (page: Page, first: string) => page.getByRole('dialog', { name: `Check ${first}’s work` });
const checkFor = (page: Page, name: string) => main(page).getByText(name, { exact: true }).locator('xpath=ancestor::div[.//button][1]').getByRole('button', { name: 'Check' });

test('wrong input is refused and kept; the next child’s drawer starts empty', async ({ page, as, db }) => {
  const { a, mateo, noah } = await assignment(db, 'Holdout wrong input', 'SUBMITTED');
  await as('vienne');
  await page.goto(`/admin/assignments/${a.id}`);
  await checkFor(page, 'Mateo Mendoza').click();
  const d = drawer(page, 'Mateo');
  const note = d.getByLabel('Note for the family (optional)');
  await d.getByRole('radio', { name: '2 stars' }).click();
  await d.getByLabel('Score').fill('11');
  await note.fill('Mateo only note');
  await d.getByRole('button', { name: 'Save' }).click();
  await expectToast(page, 'Give the score and what it’s out of');
  await d.getByLabel('Out of').fill('10');
  await d.getByRole('button', { name: 'Save' }).click();
  await expectToast(page, 'The score can’t be more than what it’s out of');
  await expect(d.getByLabel('Score')).toHaveValue('11');
  await expect(note).toHaveValue('Mateo only note');
  await expect(d.getByRole('radio', { name: '2 stars' })).toBeChecked();
  await note.fill('   ');
  await d.getByRole('button', { name: 'Send back' }).click();
  await expectToast(page, 'Say what to redo');
  await expect(d).toBeVisible();
  expect((await db.submission.findUniqueOrThrow({ where: { id: mateo.id } })).status).toBe('SUBMITTED');

  await note.fill('Mateo only note');
  await page.keyboard.press('Escape');
  await expect(d).toBeHidden();
  await checkFor(page, 'Noah Kim').click();
  const n = drawer(page, 'Noah');
  await expect(n.getByLabel('Score')).toHaveValue('');
  await expect(n.getByLabel('Out of')).toHaveValue('');
  await expect(n.getByLabel('Note for the family (optional)')).toHaveValue('');
  await expect(n.getByRole('button', { name: 'Save' })).toBeDisabled();
  await expect(n.getByRole('img', { name: /’s photo/ })).toHaveCount(1);
  await expect(n.getByRole('link', { name: 'Noah’s photo 1' })).toHaveAttribute('href', '/api/files/fa_lucia_work');
  expect((await db.submission.findUniqueOrThrow({ where: { id: noah.id } })).status).toBe('SUBMITTED');
});

test('before anything is handed in there is nothing to check', async ({ page, as, db }) => {
  const { a } = await assignment(db, 'Holdout not started', 'ASSIGNED');
  await as('vienne');
  await page.goto(`/admin/assignments/${a.id}`);
  await expect(main(page).getByText('Not started', { exact: true }).first()).toBeVisible();
  await expect(main(page).getByRole('img', { name: 'Page 1' })).toBeVisible();
  await expect(main(page).getByRole('button', { name: /^(Check|Photos)$/ })).toHaveCount(0);
});

for (const who of [null, 'ana', 'tom'] as (Who | null)[]) {
  test(`${who ?? 'signed out'} opening Vienne’s assignment pages sees neither child nor the form`, async ({ page, as, db }) => {
    const { a } = await assignment(db, `Holdout private ${who}`, 'SUBMITTED');
    if (who === 'tom') await waitingForApproval(db);
    if (who) await as(who);
    for (const url of [`/admin/assignments/${a.id}`, '/admin/assignments/new']) {
      await page.goto(url);
      await page.waitForLoadState('networkidle');
      await expect(page).not.toHaveURL(/\/admin\//);
      await expect(page.getByText('Noah Kim')).toHaveCount(0);
      await expect(page.getByRole('radio', { name: 'From a photo' })).toHaveCount(0);
      expect(await page.content()).not.toContain('fa_lucia_work');
    }
  });
}
