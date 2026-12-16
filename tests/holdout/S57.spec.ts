import { DEMO_PASSWORD } from '../../prisma/data';
import { expect, freshData, openAs, test } from '../e2e/support/fixtures';
import { chooseChild, main, waitingForApproval } from '../e2e/support/ui';

/**
 * S57 holdouts: Home's new homework names stay with their own child and family (and the empty list still says so),
 * and the hand-in hint's new space doesn't move the page when there's no hint.
 */
freshData();

test('each child’s To do names only their own homework, and no other family sees it', async ({ page, db, browser }) => {
  const { passwordHash } = await db.user.findUniqueOrThrow({ where: { email: 'ana.mendoza@example.com' } });
  const email = 's57-holdout@example.com';
  const parent = await db.user.create({ data: { email, name: 'Dana Ortiz', role: 'PARENT', status: 'ACTIVE', emailVerified: new Date(), passwordHash } });
  const child = (firstName: string) =>
    db.student.create({ data: { parentId: parent.id, firstName, lastName: 'Ortiz', grade: 5, schoolYear: '2026–27', subjects: { create: [{ subjectId: 'sub_math' }] } } });
  const [alma, bruno] = [await child('Alma'), await child('Bruno')];
  await child('Cleo'); // nothing to do
  const give = (studentId: string, title: string, data: { kind: 'PHOTO' | 'PRACTICE'; status?: 'RETURNED' | 'SUBMITTED' }) =>
    db.assignment.create({
      data: {
        title,
        subjectId: 'sub_math',
        kind: data.kind,
        ...(data.kind === 'PHOTO' ? { pages: [{ fileId: 'fa_hundred' }] } : { needsHandIn: true, resourceId: 'res_fraction_strips' }),
        submissions: { create: [{ studentId, status: data.status ?? 'ASSIGNED' }] },
      },
    });
  // Sent back to redo: still on the list, still named for what it is. Handed in: off the list.
  await give(alma.id, 'Holdout Alma pages', { kind: 'PHOTO', status: 'RETURNED' });
  await give(alma.id, 'Holdout Alma handed in', { kind: 'PHOTO', status: 'SUBMITTED' });
  await give(bruno.id, 'Holdout Bruno sheet', { kind: 'PRACTICE' });

  await page.goto('/sign-in');
  await page.locator('input[name=email]').fill(email);
  await page.locator('input[name=password]').fill(DEMO_PASSWORD);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await page.waitForURL('**/parent/home');
  const toDo = main(page).locator('section', { has: page.getByRole('heading', { name: 'To do', exact: true }) });

  await chooseChild(page, 'Alma');
  await expect(toDo.getByText('On paper. No due date', { exact: true })).toBeVisible();
  await expect(toDo).not.toContainText('Holdout Bruno sheet');
  await expect(toDo).not.toContainText('Holdout Alma handed in');
  await chooseChild(page, 'Bruno');
  await expect(toDo.getByText('Practice, hand in. No due date', { exact: true })).toBeVisible();
  await expect(toDo).not.toContainText('Holdout Alma');
  await expect(toDo).not.toContainText('On paper');
  await chooseChild(page, 'Cleo');
  await expect(toDo.getByText('All done', { exact: true })).toBeVisible();
  await expect(toDo).not.toContainText(/Holdout|On paper|Practice/);

  for (const who of ['ana', 'grace'] as const) {
    const other = await openAs(browser, who);
    await other.page.goto('/parent/home');
    await expect(main(other.page).getByRole('heading', { name: 'To do', exact: true })).toBeVisible();
    await expect(other.page.locator('body')).not.toContainText(/Holdout (Alma|Bruno)/);
    expect(other.errors).toEqual([]);
    await other.close();
  }

  await waitingForApproval(db);
  const tom = await openAs(browser, 'tom');
  await tom.page.goto('/parent/home');
  await tom.page.waitForLoadState('networkidle');
  await expect(tom.page.getByRole('heading', { name: 'To do', exact: true })).toHaveCount(0);
  await expect(tom.page.locator('body')).not.toContainText(/Holdout (Alma|Bruno)/);
  expect(tom.errors).toEqual([]);
  await tom.close();

  const out = await browser.newContext();
  const stranger = await out.newPage();
  await stranger.goto('/parent/home');
  await expect(stranger).toHaveURL(/\/sign-in/);
  await expect(stranger.locator('body')).not.toContainText(/Holdout/);
  await out.close();
});

test('the space above the note is the same with no hint, an unticked hint and a ticked one', async ({ page, as }) => {
  await as('vienne');
  for (const [width, height] of [[390, 844], [1024, 768]]) {
    await page.setViewportSize({ width, height });
    await page.goto('/admin/assignments/new');
    await main(page).getByRole('radio', { name: 'A link or resource', exact: true }).click();
    const library = page.getByLabel('Or from your library');
    const link = page.getByLabel('Link (optional)');
    const tick = page.getByRole('checkbox', { name: /^Needs hand-in/ });
    /** From the bottom of the control above to the top of the note's label. */
    const above = async (bottomOf: () => Promise<number>) => {
      const note = await page.locator('label', { hasText: 'Note for the family' }).boundingBox();
      return Math.round(note!.y - (await bottomOf()));
    };
    const bottom = (target: typeof library) => async () => {
      const b = (await target.boundingBox())!;
      return b.y + b.height;
    };
    const hint = main(page).getByText('The family hands in photos or a file', { exact: false });

    // No worksheet, a resource that can't be handed in, then a pasted link: no hint, and no extra space for it.
    await expect(tick).toHaveCount(0);
    const usual = await above(bottom(library));
    expect(usual, `usual gap at ${width}`).toBeGreaterThanOrEqual(12);
    await library.selectOption('res_fldoe_samples');
    await expect(tick).toHaveCount(0);
    expect(await above(bottom(library))).toBe(usual);

    await library.selectOption({ label: 'Fraction strips worksheet' });
    await expect(tick).not.toBeChecked();
    expect(await above(bottom(hint)), `unticked at ${width}`).toBeGreaterThanOrEqual(12);
    const unticked = await above(bottom(hint));
    await page.locator('label', { hasText: 'Needs hand-in' }).click();
    await expect(tick).toBeChecked();
    expect(await above(bottom(hint)), `ticked at ${width}`).toBe(unticked);

    await library.selectOption('');
    await link.fill('https://example.com/worksheet');
    await expect(tick).toHaveCount(0);
    expect(await above(bottom(library)), `after the hint leaves at ${width}`).toBe(usual);
  }
});
