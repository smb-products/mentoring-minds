import type { Page } from '@playwright/test';
import type { e2eDb } from './support/db';
import { expect, freshData, test } from './support/fixtures';
import { main } from './support/ui';

/**
 * R21: Today's To check card names at most two children, the oldest hand-ins first, then "and N more".
 * The fixture fails any test that logs a console error.
 */
freshData();

type Db = ReturnType<typeof e2eDb>;

/** Oldest hand-in first. */
const NAMES = ['Ana', 'Leo', 'Priscilla', 'Dev', 'Rosa', 'Theo', 'Wren'];

/** Only these children wait to be checked, one hand-in each. In grade 2, so the FAST card's count of grades 3–7 stays the demo's. */
async function waiting(db: Db, count: number) {
  await db.submission.updateMany({ where: { status: 'SUBMITTED' }, data: { status: 'GRADED' } });
  const tag = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  const parent = await db.user.create({ data: { email: `r21-${tag}@example.com`, name: 'Robin Vale', role: 'PARENT', status: 'ACTIVE', emailVerified: new Date() } });
  const assignment = await db.assignment.create({
    data: { title: `Hundred chart ${tag}`, kind: 'PRACTICE', subjectId: 'sub_math', needsHandIn: true, resourceId: 'res_hundred_chart', dueAt: new Date(Date.now() + 3 * 86_400_000) },
  });
  // Saved newest first, so the order on the card comes from when each was handed in.
  for (let i = count - 1; i >= 0; i--) {
    const child = await db.student.create({
      data: { parentId: parent.id, firstName: NAMES[i], lastName: 'Vale', grade: 2, schoolYear: '2026–27', subjects: { create: [{ subjectId: 'sub_math' }] } },
    });
    await db.submission.create({
      data: {
        assignmentId: assignment.id, studentId: child.id, status: 'SUBMITTED', submittedById: parent.id,
        submittedAt: new Date(Date.now() - (count - i) * 3_600_000), photos: [{ number: 1, fileId: 'fa_lucia_work' }],
      },
    });
  }
}

const card = (page: Page, label: string) =>
  main(page).getByRole('region', { name: 'Key numbers' }).locator(':scope > *', { has: page.getByText(label, { exact: true }) });
const note = (page: Page) => card(page, 'To check').locator('[data-figure-note]');

const CASES: [count: number, text: string][] = [
  [1, 'Ana'],
  [2, 'Ana, Leo'],
  [3, 'Ana, Leo and 1 more'],
  [7, 'Ana, Leo and 5 more'],
];

for (const [count, text] of CASES) {
  test(`with ${count} waiting, To check reads "${text}"`, async ({ page, as, db }) => {
    await waiting(db, count);
    await as('vienne');
    await page.goto('/admin/today');
    await expect(note(page)).toHaveText(text);
    await expect(card(page, 'To check').locator('.tabular'), 'the figure counts every hand-in').toHaveText(new RegExp(`^${count}(?!\\d)`));
  });
}

test('at 390×844 in Extra large text with 7 waiting, To check is about as tall as Requests, and a tap opens Assignments with everyone on it', async ({ page, as, db }) => {
  await waiting(db, 7);
  // On a phone To check shares a row, and so its height, with the FAST card: keep that one the same on any date.
  const day = 86_400_000;
  await db.settings.update({
    where: { id: 1 },
    data: { fastWindows: [{ window: 'PM2', schoolYear: '2026–27', startsAt: new Date(Date.now() - day).toISOString(), endsAt: new Date(Date.now() + 30 * day).toISOString() }] },
  });
  await db.user.update({ where: { id: 'u_admin' }, data: { textSize: 'XLARGE' } });
  await page.setViewportSize({ width: 390, height: 844 });
  await as('vienne');
  await page.goto('/admin/today');
  await expect(page.locator('#mm-root'), 'the text size reached the page').toHaveAttribute('data-text', 'XLARGE');
  await expect(note(page)).toHaveText('Ana, Leo and 5 more');

  const height = async (label: string) => (await card(page, label).boundingBox())!.height;
  const toCheck = await height('To check');
  const requests = await height('Requests');
  expect(toCheck, `To check is ${toCheck}px tall, Requests ${requests}px`).toBeLessThanOrEqual(requests + 24);

  await card(page, 'To check').click();
  await page.waitForURL('**/admin/assignments');
  for (const name of NAMES) await expect(main(page).getByText(new RegExp(`\\b${name}\\b`)).first()).toBeVisible();
});
