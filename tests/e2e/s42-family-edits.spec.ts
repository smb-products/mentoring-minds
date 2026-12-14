import type { Page } from '@playwright/test';
import { expect, requires, test } from './support/fixtures';
import { expectToast, main } from './support/ui';
import type { e2eDb } from './support/db';

/**
 * S42: on her family page Vienne edits the parent's name, email and phone ('Edit details'), and each child's
 * name, grade, school and goals ('Edit' on the card). She can also mark that a child doesn't have the book.
 * Only what she changed is sent; a refusal shows the server's message in the drawer and keeps her typing.
 * The `test` fixture fails on any console error.
 */
requires('families', 'books');

type Db = ReturnType<typeof e2eDb>;
let n = 0;

/** A family made for this test: a parent with a phone, and a grade 3 child who has the book. */
async function makeFamily(db: Db, lastName: string) {
  const tag = `${Date.now()}${(n += 1)}`;
  const parent = await db.user.create({
    data: { email: `s42-${tag}@example.com`, name: `Rosa ${lastName}`, phone: '(305) 555-0101', role: 'PARENT', status: 'ACTIVE', emailVerified: new Date() },
  });
  const child = await db.student.create({
    data: {
      parentId: parent.id,
      firstName: 'Pablo',
      lastName,
      grade: 3,
      school: 'Palm Grove Elementary',
      goals: 'Fractions',
      hasBookAt: new Date(),
      schoolYear: '2026–27',
      subjects: { create: [{ subjectId: 'sub_math' }] },
    },
  });
  return { parent, child, tag };
}

async function typeInto(field: ReturnType<Page['getByLabel']>, text: string) {
  await field.click();
  await field.fill('');
  await field.pressSequentially(text, { delay: 15 });
  await expect(field).toBeFocused();
  await expect(field).toHaveValue(text);
}

test('Vienne edits the parent’s name, email and phone; the page shows them after a reload', async ({ page, as, db }) => {
  const { parent, tag } = await makeFamily(db, 'Navarro');
  await as('vienne');
  await page.goto(`/admin/families/${parent.id}`);

  await main(page).getByRole('button', { name: 'Edit details' }).click();
  const drawer = page.getByRole('dialog', { name: 'Edit family details' });
  await expect(drawer.getByLabel('Name')).toHaveValue('Rosa Navarro');
  await expect(drawer.getByLabel('Email')).toHaveValue(parent.email!);
  await expect(drawer.getByLabel('Phone')).toHaveValue('(305) 555-0101');

  const email = `s42-new-${tag}@example.com`;
  await typeInto(drawer.getByLabel('Name'), 'Rosa Navarro Diaz');
  await typeInto(drawer.getByLabel('Email'), email);
  await typeInto(drawer.getByLabel('Phone'), '(786) 555-0199');
  await drawer.getByRole('button', { name: 'Save' }).click();
  await expectToast(page, 'Details saved');
  await expect(drawer).toHaveCount(0);

  const check = async () => {
    await expect(main(page).getByRole('heading', { name: 'Rosa Navarro Diaz' })).toBeVisible();
    await expect(main(page).getByRole('link', { name: email })).toBeVisible();
    await expect(main(page).getByText('(786) 555-0199')).toBeVisible();
  };
  await check();
  await page.reload();
  await check();
  const saved = await db.user.findUnique({ where: { id: parent.id } });
  expect(saved).toMatchObject({ name: 'Rosa Navarro Diaz', email, phone: '(786) 555-0199' });

  // Emptying Phone clears it; nothing else is sent.
  await main(page).getByRole('button', { name: 'Edit details' }).click();
  await drawer.getByLabel('Phone').fill('');
  await drawer.getByRole('button', { name: 'Save' }).click();
  await expectToast(page, 'Details saved');
  await expect(drawer).toHaveCount(0);
  await expect(main(page).getByText('(786) 555-0199')).toHaveCount(0);
  expect(await db.user.findUnique({ where: { id: parent.id } })).toMatchObject({ name: 'Rosa Navarro Diaz', email, phone: null });
});

test('an email another account has, or a bad address, is refused in the drawer and nothing is saved', async ({ page, as, db }) => {
  const { parent } = await makeFamily(db, 'Herrera');
  await as('vienne');
  await page.goto(`/admin/families/${parent.id}`);

  await main(page).getByRole('button', { name: 'Edit details' }).click();
  const drawer = page.getByRole('dialog', { name: 'Edit family details' });
  await typeInto(drawer.getByLabel('Name'), 'Rosa Herrera Lopez');
  await typeInto(drawer.getByLabel('Email'), 'ana.mendoza@example.com');
  await drawer.getByRole('button', { name: 'Save' }).click();
  await expect(drawer.getByRole('alert')).toHaveText('Another account already uses that email.');
  // Her typing stays, and the drawer stays open.
  await expect(drawer.getByLabel('Email')).toHaveValue('ana.mendoza@example.com');
  await expect(drawer.getByLabel('Name')).toHaveValue('Rosa Herrera Lopez');

  await typeInto(drawer.getByLabel('Email'), 'not-an-email');
  await drawer.getByRole('button', { name: 'Save' }).click();
  await expect(drawer.getByRole('alert')).toHaveText('Check the email address');
  await expect(drawer.getByLabel('Email')).toHaveValue('not-an-email');

  expect(await db.user.findUnique({ where: { id: parent.id } })).toMatchObject({ name: 'Rosa Herrera', email: parent.email, phone: '(305) 555-0101' });
  await page.reload();
  await expect(main(page).getByRole('heading', { name: 'Rosa Herrera' })).toBeVisible();
});

test('Vienne edits a child’s first name, grade, school and goals; a new grade asks about the book again', async ({ page, as, db }) => {
  const { parent, child } = await makeFamily(db, 'Ortega');
  await as('vienne');
  await page.goto(`/admin/families/${parent.id}`);
  await expect(main(page)).toContainText('Has the grade 3 book');

  await main(page).getByRole('button', { name: 'Edit Pablo Ortega' }).click();
  const drawer = page.getByRole('dialog', { name: 'Edit Pablo' });
  await expect(drawer.getByLabel('First name')).toHaveValue('Pablo');
  await expect(drawer.getByLabel('Last name')).toHaveValue('Ortega');
  await expect(drawer.getByLabel('Grade')).toHaveValue('3');
  await expect(drawer.getByLabel('Grade').locator('option')).toHaveText(['Kindergarten', 'Grade 1', 'Grade 2', 'Grade 3', 'Grade 4', 'Grade 5', 'Grade 6', 'Grade 7']);
  await expect(drawer.getByLabel('School')).toHaveValue('Palm Grove Elementary');
  await expect(drawer.getByLabel('Goals from the family')).toHaveValue('Fractions');

  // An empty first name is refused in the drawer.
  await drawer.getByLabel('First name').fill('');
  await drawer.getByRole('button', { name: 'Save' }).click();
  await expect(drawer.getByRole('alert')).toHaveText('First name is required');
  expect((await db.student.findUnique({ where: { id: child.id } }))!.firstName).toBe('Pablo');

  await typeInto(drawer.getByLabel('First name'), 'Paulo');
  await drawer.getByLabel('Grade').selectOption({ label: 'Grade 4' });
  await typeInto(drawer.getByLabel('School'), 'Coral Way K-8');
  await typeInto(drawer.getByLabel('Goals from the family'), 'Word problems and fractions');
  await drawer.getByRole('button', { name: 'Save' }).click();
  await expectToast(page, 'Saved');
  await expect(drawer).toHaveCount(0);

  const check = async () => {
    await expect(main(page).getByRole('heading', { name: 'Paulo Ortega' })).toBeVisible();
    await expect(main(page)).toContainText('Grade 4, Coral Way K-8');
    await expect(main(page)).toContainText('Word problems and fractions');
    // The server resets the book on a new grade, and the card shows it.
    await expect(main(page)).toContainText('Hasn’t said they have the book yet');
    await expect(main(page).getByRole('button', { name: 'They have it' })).toBeVisible();
  };
  await check();
  await page.reload();
  await check();
  expect(await db.student.findUnique({ where: { id: child.id } })).toMatchObject({ firstName: 'Paulo', lastName: 'Ortega', grade: 4, school: 'Coral Way K-8', goals: 'Word problems and fractions', hasBookAt: null });
});

test('Vienne marks that a child doesn’t have the book, and back', async ({ page, as, db }) => {
  const { parent, child } = await makeFamily(db, 'Mejia');
  await as('vienne');
  await page.goto(`/admin/families/${parent.id}`);
  await expect(main(page)).toContainText('Has the grade 3 book');

  await main(page).getByRole('button', { name: 'They don’t have it' }).click();
  await expectToast(page, 'Marked as not having the book');
  await expect(main(page)).toContainText('Hasn’t said they have the book yet');
  expect((await db.student.findUnique({ where: { id: child.id } }))!.hasBookAt).toBeNull();

  await main(page).getByRole('button', { name: 'They have it' }).click();
  await expectToast(page, 'Marked as having the book');
  await expect(main(page)).toContainText('Has the grade 3 book');
  expect((await db.student.findUnique({ where: { id: child.id } }))!.hasBookAt).not.toBeNull();
});

test.describe('on a phone', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  const noSideScroll = async (page: Page) => {
    const widths = await page.evaluate(() =>
      [document.documentElement, document.body, ...document.querySelectorAll('[role=dialog]')].map((el) => ({ scroll: el.scrollWidth, client: el.clientWidth })),
    );
    for (const w of widths) expect(w.scroll).toBeLessThanOrEqual(w.client);
  };

  test('both edit drawers open at 390px with no sideways scroll @phone', async ({ page, as, db }) => {
    const { parent } = await makeFamily(db, 'Rivera');
    await as('vienne');
    await page.goto(`/admin/families/${parent.id}`);
    await expect(main(page).getByRole('heading', { name: 'Pablo Rivera' })).toBeVisible();
    await noSideScroll(page);

    await main(page).getByRole('button', { name: 'Edit details' }).click();
    const family = page.getByRole('dialog', { name: 'Edit family details' });
    await expect(family.getByLabel('Phone')).toBeVisible();
    await typeInto(family.getByLabel('Email'), 'rosa.rivera@example.com');
    await noSideScroll(page);
    await family.getByRole('button', { name: 'Cancel' }).click();
    await expect(family).toHaveCount(0);

    await main(page).getByRole('button', { name: 'Edit Pablo Rivera' }).click();
    const child = page.getByRole('dialog', { name: 'Edit Pablo' });
    await expect(child.getByLabel('Goals from the family')).toBeVisible();
    await typeInto(child.getByLabel('School'), 'Coral Way K-8');
    await noSideScroll(page);
    await child.getByRole('button', { name: 'Cancel' }).click();
    await expect(child).toHaveCount(0);
  });
});
