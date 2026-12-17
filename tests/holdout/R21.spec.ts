/**
 * R21 holdouts: To check names the oldest hand-ins by when they came in, not by name, family or when they were set up,
 * skips work that isn't waiting, stays short with a long queue, and reads "All caught up" with nothing to check.
 * Who may see Today's names is held by R17's holdout.
 */
import type { Page } from '@playwright/test';
import { expect, freshData, test } from '../e2e/support/fixtures';
import { main } from '../e2e/support/ui';

freshData();

const card = (page: Page) =>
  main(page).getByRole('region', { name: 'Key numbers' }).locator(':scope > *', { has: page.getByText('To check', { exact: true }) });

test('with two families and 12 waiting, the two oldest hand-ins are named and graded, returned or unsent work is not counted', async ({ page, as, db }) => {
  await db.submission.updateMany({ where: { status: 'SUBMITTED' }, data: { status: 'GRADED' } });
  const tag = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  const family = (name: string) =>
    db.user.create({ data: { email: `r21h-${name}-${tag}@example.com`, name: `${name} Parent`, role: 'PARENT', status: 'ACTIVE', emailVerified: new Date() } });
  const parents = [await family('first'), await family('second')];
  const assignment = await db.assignment.create({
    data: { title: `Number line ${tag}`, kind: 'PRACTICE', subjectId: 'sub_math', needsHandIn: true, resourceId: 'res_hundred_chart', dueAt: new Date(Date.now() + 3 * 86_400_000) },
  });
  const hand = async (firstName: string, parent: number, hoursAgo: number, status: 'SUBMITTED' | 'GRADED' | 'RETURNED' | 'ASSIGNED') => {
    const child = await db.student.create({
      data: { parentId: parents[parent].id, firstName, lastName: 'Holdout', grade: 2, schoolYear: '2026–27', subjects: { create: [{ subjectId: 'sub_math' }] } },
    });
    await db.submission.create({
      data: { assignmentId: assignment.id, studentId: child.id, status, submittedById: parents[parent].id, submittedAt: new Date(Date.now() - hoursAgo * 3_600_000), photos: [{ number: 1, fileId: 'fa_lucia_work' }] },
    });
  };
  // Older than everything waiting, but none of these is waiting.
  await hand('Gradedkid', 0, 500, 'GRADED');
  await hand('Returnedkid', 1, 400, 'RETURNED');
  await hand('Unsentkid', 0, 300, 'ASSIGNED');
  // Neither alphabetical nor the order they're saved in.
  await hand('Abel', 0, 1, 'SUBMITTED');
  for (let i = 0; i < 9; i++) await hand(`Middle${i}`, i % 2, 10 + i, 'SUBMITTED');
  await hand('Omar', 0, 50, 'SUBMITTED');
  await hand('Zuri', 1, 60, 'SUBMITTED');

  await as('vienne');
  await page.goto('/admin/today');
  await expect(card(page).locator('[data-figure-note]')).toHaveText('Zuri, Omar and 10 more');
  await expect(card(page).locator('.tabular')).toHaveText(/^12(?!\d)/);
});

test('with nothing waiting, To check shows 0 and "All caught up", and a tap still opens Assignments', async ({ page, as, db }) => {
  await db.submission.updateMany({ where: { status: 'SUBMITTED' }, data: { status: 'GRADED' } });
  await as('vienne');
  await page.goto('/admin/today');
  await expect(card(page).locator('[data-figure-note]')).toHaveText('All caught up');
  await expect(card(page).locator('.tabular')).toHaveText(/^0(?!\d)/);
  await card(page).click();
  await page.waitForURL('**/admin/assignments');
});
