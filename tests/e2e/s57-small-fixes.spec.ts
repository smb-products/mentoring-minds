import type { Page } from '@playwright/test';
import { DEMO_PASSWORD } from '../../prisma/data';
import { expect, requires, test } from './support/fixtures';
import type { e2eDb } from './support/db';
import { main } from './support/ui';

/** S57: Parent Home names homework as Learning does, and the Needs hand-in hint has room above the note. */
requires('assignments', 'content', 'families', 'dashboard');

type Db = ReturnType<typeof e2eDb>;

/** A family of its own (example.com) with one of each kind of homework to do. */
async function family(db: Db) {
  const tag = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  const { passwordHash } = await db.user.findUniqueOrThrow({ where: { email: 'ana.mendoza@example.com' } });
  const parent = await db.user.create({ data: { email: `s57-${tag}@example.com`, name: 'Rosa Benitez', role: 'PARENT', status: 'ACTIVE', emailVerified: new Date(), passwordHash } });
  const child = await db.student.create({ data: { parentId: parent.id, firstName: 'Pablo', lastName: 'Benitez', grade: 5, schoolYear: '2026–27', subjects: { create: [{ subjectId: 'sub_math' }] } } });
  const common = { subjectId: 'sub_math', submissions: { create: [{ studentId: child.id }] } };
  await db.assignment.create({ data: { ...common, title: 'S57 photo pages', kind: 'PHOTO', pages: [{ fileId: 'fa_hundred' }] } });
  await db.assignment.create({ data: { ...common, title: 'S57 worksheet', kind: 'PRACTICE', needsHandIn: true, resourceId: 'res_fraction_strips' } });
  await db.assignment.create({ data: { ...common, title: 'S57 plain practice', kind: 'PRACTICE', resourceId: 'res_fraction_strips' } });
  await db.assignment.create({ data: { ...common, title: 'S57 book questions', kind: 'BOOK', bookId: 'book_g5', bookTest: 'T1', bookFrom: 1, bookTo: 3 } });
  return parent.email!;
}

async function signInWith(page: Page, email: string) {
  await page.goto('/sign-in');
  await page.locator('input[name=email]').fill(email);
  await page.locator('input[name=password]').fill(DEMO_PASSWORD);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await page.waitForURL('**/parent/home');
}

test('Home’s To do list names each kind of homework as Learning does @phone', async ({ page, db }) => {
  await signInWith(page, await family(db));

  const toDo = main(page).locator('section', { has: page.getByRole('heading', { name: 'To do', exact: true }) });
  const row = (title: string) => toDo.getByRole('button', { name: new RegExp(title) });
  // The whole line, so 'Practice' can't pass for 'Practice, hand in'.
  await expect(row('S57 photo pages').getByText('On paper. No due date', { exact: true })).toBeVisible();
  await expect(row('S57 worksheet').getByText('Practice, hand in. No due date', { exact: true })).toBeVisible();
  await expect(row('S57 plain practice').getByText('Practice. No due date', { exact: true })).toBeVisible();
  await expect(row('S57 book questions').getByText('In the book, 3 questions. No due date', { exact: true })).toBeVisible();

  await page.goto('/parent/learning');
  const learning = (title: string) => main(page).getByRole('button', { name: new RegExp(title) });
  await expect(learning('S57 photo pages').getByText('On paper', { exact: true })).toBeVisible();
  await expect(learning('S57 worksheet').getByText('Practice, hand in', { exact: true })).toBeVisible();
  await expect(learning('S57 plain practice').getByText('Practice', { exact: true })).toBeVisible();
  await expect(learning('S57 book questions').getByText('In the book, 3 questions', { exact: true })).toBeVisible();
});

/** The gaps down the form, in px, with Needs hand-in on the page. */
const gaps = (page: Page) =>
  main(page).evaluate((el) => {
    const label = (text: string) => [...el.querySelectorAll('label')].find((l) => l.textContent!.startsWith(text))!;
    const box = (e: Element) => e.getBoundingClientRect();
    const field = (text: string) => label(text).parentElement!;
    const handIn = label('Needs hand-in');
    const hint = [...handIn.querySelectorAll('span')].find((s) => s.textContent!.startsWith('The family hands in'))!;
    return {
      linkToLibrary: box(label('Or from your library')).top - box(field('Link (optional)')).bottom,
      libraryToHandIn: box(hint.parentElement!).top - box(field('Or from your library')).bottom,
      hintToNote: box(label('Note for the family')).top - box(hint).bottom,
      noteToDue: box(label('Due')).top - box(field('Note for the family')).bottom,
    };
  });

for (const [width, height] of [[390, 844], [820, 1180], [1280, 800]]) {
  test(`at ${width}: the Needs hand-in hint has the form’s usual gap above the note`, async ({ page, as }) => {
    await page.setViewportSize({ width, height });
    await as('vienne');
    await page.goto('/admin/assignments/new');
    await main(page).getByRole('radio', { name: 'A link or resource', exact: true }).click();
    await page.getByLabel('Or from your library').selectOption({ label: 'Fraction strips worksheet' });
    await page.locator('label', { hasText: 'Needs hand-in' }).click();
    await expect(page.getByRole('checkbox', { name: /Needs hand-in/ })).toBeChecked();

    const g = await gaps(page);
    expect(g.hintToNote, 'hint to note').toBeGreaterThanOrEqual(12);
    // Every gap down the form is the same one.
    for (const [name, gap] of Object.entries(g)) expect(Math.abs(gap - g.linkToLibrary), `${name} is ${gap}px, the others ${g.linkToLibrary}px`).toBeLessThanOrEqual(1);
  });
}
