/**
 * S42 holdouts: the edit drawers send only what Vienne changed, a refused or cancelled edit leaves nothing
 * behind, and another parent gets none of it.
 */
import type { e2eDb } from '../../tests/e2e/support/db';
import { expect, freshData, test } from '../../tests/e2e/support/fixtures';
import { expectToast, main } from '../../tests/e2e/support/ui';

freshData();

type Db = ReturnType<typeof e2eDb>;

async function makeFamily(db: Db, lastName: string) {
  const parent = await db.user.create({
    data: { email: `s42h-${lastName.toLowerCase()}-${Date.now()}@example.com`, name: `Rosa ${lastName}`, phone: '(305) 555-0101', role: 'PARENT', status: 'ACTIVE' },
  });
  const child = await db.student.create({
    data: { parentId: parent.id, firstName: 'Pablo', lastName, grade: 3, school: 'Palm Grove Elementary', goals: 'Fractions', hasBookAt: new Date(), schoolYear: '2026–27', subjects: { create: [{ subjectId: 'sub_math' }] } },
  });
  return { parent, child };
}

// First, so it sees the demo families as seeded (Vienne's account has Large text).
test('on Vienne’s phone (390px) no demo family page scrolls sideways', async ({ page, as, db }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 390, height: 844 });
  await as('vienne');
  const wide: string[] = [];
  for (const p of await db.user.findMany({ where: { role: 'PARENT' }, orderBy: { name: 'asc' } })) {
    await page.goto(`/admin/families/${p.id}`);
    await expect(main(page).getByRole('heading', { level: 1 })).toBeVisible();
    await page.waitForLoadState('networkidle');
    const by = await page.evaluate(() => {
      let scroller = document.querySelector('h1')?.parentElement ?? null;
      while (scroller && getComputedStyle(scroller).overflowY !== 'auto') scroller = scroller.parentElement;
      return Math.max(...[document.documentElement, document.body, scroller].map((el) => (el ? el.scrollWidth - el.clientWidth : 0)));
    });
    if (by > 0) wide.push(`${p.name}: ${by}px`);
  }
  expect(wide, 'family pages that scroll sideways').toEqual([]);
});

test('what changed elsewhere while her drawer was open survives her save, and unsaved private notes aren’t sent', async ({ page, as, db }) => {
  const { parent, child } = await makeFamily(db, 'Salas');
  await as('vienne');
  await page.goto(`/admin/families/${parent.id}`);

  await main(page).getByRole('button', { name: 'Edit details' }).click();
  const family = page.getByRole('dialog', { name: 'Edit family details' });
  await expect(family.getByLabel('Phone')).toHaveValue('(305) 555-0101');
  await db.user.update({ where: { id: parent.id }, data: { phone: '(786) 555-0000' } });
  await family.getByLabel('Name').fill('Rosa Salas Vega');
  await family.getByRole('button', { name: 'Save' }).click();
  await expectToast(page, 'Details saved');
  await expect(family).toHaveCount(0);
  await expect(main(page)).toContainText('(786) 555-0000');
  expect(await db.user.findUnique({ where: { id: parent.id } })).toMatchObject({ name: 'Rosa Salas Vega', phone: '(786) 555-0000', email: parent.email });

  const notes = main(page).getByLabel(/Private notes/);
  await notes.fill('Draft, not saved');
  await main(page).getByRole('button', { name: 'Edit Pablo Salas' }).click();
  const drawer = page.getByRole('dialog', { name: 'Edit Pablo' });
  await expect(drawer.getByLabel('School')).toHaveValue('Palm Grove Elementary');
  await db.student.update({ where: { id: child.id }, data: { goals: 'Long division' } });
  await drawer.getByLabel('School').fill('');
  await drawer.getByRole('button', { name: 'Save' }).click();
  await expectToast(page, 'Saved');
  await expect(drawer).toHaveCount(0);
  await expect(main(page)).toContainText('Long division');
  await expect(main(page)).not.toContainText('Palm Grove Elementary');
  await expect(main(page)).toContainText('Has the grade 3 book');
  await expect(notes).toHaveValue('Draft, not saved');
  const saved = (await db.student.findUnique({ where: { id: child.id } }))!;
  expect(saved).toMatchObject({ school: null, goals: 'Long division', grade: 3, adminNotes: null });
  expect(saved.hasBookAt).not.toBeNull();
});

test('a demo parent’s email in other letter case is refused; Cancel then reopen shows the saved details', async ({ page, as, db }) => {
  const { parent } = await makeFamily(db, 'Pineda');
  await as('vienne');
  await page.goto(`/admin/families/${parent.id}`);
  const open = main(page).getByRole('button', { name: 'Edit details' });
  const drawer = page.getByRole('dialog', { name: 'Edit family details' });

  await open.click();
  await drawer.getByLabel('Email').fill('Grace.Kim@Example.com');
  await drawer.getByRole('button', { name: 'Save' }).click();
  await expect(drawer.getByRole('alert')).toHaveText('Another account already uses that email.');
  await drawer.getByRole('button', { name: 'Cancel' }).click();
  await expect(drawer).toHaveCount(0);

  await open.click();
  await expect(drawer.getByLabel('Email')).toHaveValue(parent.email!);
  await expect(drawer.getByRole('alert')).toHaveCount(0);

  await drawer.getByLabel('Name').fill('');
  await drawer.getByRole('button', { name: 'Save' }).click();
  await expect(drawer.getByRole('alert')).toHaveText('Enter a name');
  expect(await db.user.findUnique({ where: { id: parent.id } })).toMatchObject({ name: 'Rosa Pineda', email: parent.email });
});

test('another parent and a signed-out visitor get no edit buttons or details from the family page', async ({ page, as, browser, db }) => {
  const { parent } = await makeFamily(db, 'Cuevas');
  const out = await browser.newPage();
  await out.goto(`/admin/families/${parent.id}`);
  await expect(out).toHaveURL(/\/sign-in/);
  expect(await out.content()).not.toContain(parent.email!);
  await out.close();

  await as('grace');
  await page.goto(`/admin/families/${parent.id}`);
  await page.waitForLoadState('networkidle');
  await expect(page).not.toHaveURL(/\/admin\//);
  await expect(page.getByRole('button', { name: /^Edit/ })).toHaveCount(0);
  expect(await page.content()).not.toMatch(/Cuevas|555-0101/);
});
