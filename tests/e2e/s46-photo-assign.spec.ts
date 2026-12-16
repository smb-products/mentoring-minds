import fs from 'node:fs';
import path from 'node:path';
import type { Page } from '@playwright/test';
import { expect, requires, test } from './support/fixtures';
import type { e2eDb } from './support/db';
import { expectToast, main } from './support/ui';

/** S46: New assignment → 'From a photo' (the shared PhotoPicker), and 'Needs hand-in' on a library worksheet. */
requires('assignments', 'content', 'families');

const png = fs.readFileSync(path.join(process.cwd(), 'tests/e2e/files/page.png'));
const page1 = { name: 'first.png', mimeType: 'image/png', buffer: png };
const page2 = { name: 'second.png', mimeType: 'image/png', buffer: png };

type Db = ReturnType<typeof e2eDb>;

/** A family of her own for each test (example.com), so nothing depends on the demo children. */
async function family(db: Db, firstName: string) {
  const tag = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  const parent = await db.user.create({ data: { email: `s46-${tag}@example.com`, name: 'Rosa Benitez', role: 'PARENT', status: 'ACTIVE', emailVerified: new Date() } });
  const child = await db.student.create({ data: { parentId: parent.id, firstName, lastName: 'Benitez', grade: 4, schoolYear: '2026–27', subjects: { create: [{ subjectId: 'sub_math' }] } } });
  return { parent, child };
}

const assign = (page: Page) => page.getByRole('button', { name: /^Assign to/ });
const tiles = (page: Page) => main(page).locator('ol > li');
/** The picker's line above the tiles (the live region below says the same for screen readers). */
const line = (page: Page, text: string) => main(page).locator('p:not([role=status])', { hasText: text });
const announced = (page: Page) => main(page).getByRole('status');
const pick = (page: Page, name: string) => page.locator('label', { hasText: name }).click();

/** Nothing on the page is wider than the screen. */
async function noSidewaysScroll(page: Page) {
  const widths = await page.evaluate(() => {
    const h1 = document.querySelector('main h1');
    let scroller = h1?.parentElement ?? null;
    while (scroller && getComputedStyle(scroller).overflowY !== 'auto') scroller = scroller.parentElement;
    return [document.documentElement, document.body, scroller].filter(Boolean).map((el) => ({ tag: el!.tagName, scroll: el!.scrollWidth, client: el!.clientWidth }));
  });
  for (const w of widths) expect(w.scroll, `scrolls sideways (${w.tag})`).toBeLessThanOrEqual(w.client);
}

async function photoAssignment(page: Page, db: Db, firstName: string) {
  const { child } = await family(db, firstName);
  const title = `Fractions pages ${firstName}`;
  await page.goto('/admin/assignments/new');
  await page.getByRole('radio', { name: 'From a photo' }).click();
  await expect(page.getByRole('radio', { name: 'From a photo' })).toHaveAttribute('aria-checked', 'true');
  await expect(main(page).getByText('Pages', { exact: true })).toBeVisible();
  await expect(page.getByText('Everyone you teach.')).toBeVisible();

  // No page yet: a title and a student aren't enough.
  await page.getByLabel('Title').fill(title);
  await pick(page, `${firstName} Benitez`);
  await expect(assign(page)).toBeDisabled();

  // Two photos from the library, in order.
  await page.getByLabel('Choose photos').setInputFiles([page1, page2]);
  await expect(tiles(page)).toHaveCount(2);
  await expect(line(page, '2 pages ready')).toBeVisible();
  await expect(announced(page)).toHaveText('2 pages ready');
  await expect(tiles(page).nth(0)).toContainText('Page 1');
  await expect(page.getByRole('button', { name: 'Move page 1 earlier' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Move page 2 later' })).toHaveCount(0);

  // Move page 2 earlier: the first tile is now the second file.
  const second = await tiles(page).nth(1).locator('img').getAttribute('src');
  await page.getByRole('button', { name: 'Move page 2 earlier' }).click();
  await expect(tiles(page).nth(0).locator('img')).toHaveAttribute('src', second!);
  await expect(tiles(page).nth(0)).toContainText('Page 1');

  // Remove it and add it again; its upload fails once, and Try again brings it back.
  await page.getByRole('button', { name: 'Remove page 1' }).click();
  await expect(tiles(page)).toHaveCount(1);
  let failNext = true;
  await page.route('**/api/files/upload/**', (route) => {
    if (failNext) {
      failNext = false;
      return route.fulfill({ status: 500, body: '' });
    }
    return route.continue();
  });
  await page.getByLabel('Choose photos').setInputFiles([page2]);
  await expect(tiles(page).nth(1)).toContainText('The upload didn’t finish');
  await expect(line(page, 'Fix or remove the page that didn’t upload')).toBeVisible();
  await expect(announced(page)).toHaveText('Page 2 didn’t upload');
  await expect(assign(page)).toBeDisabled();
  await tiles(page).nth(1).getByRole('button', { name: 'Try again' }).click();
  await expect(line(page, '2 pages ready')).toBeVisible();
  await expect(assign(page)).toBeEnabled();

  // No title: disabled again.
  await page.getByLabel('Title').fill('');
  await expect(assign(page)).toBeDisabled();
  await page.getByLabel('Title').fill(title);
  await page.getByLabel('Note for the family (optional)').fill('Do both pages in pencil.');
  await page.getByLabel('Due').fill('2026-12-20');

  // A refusal shows the server's words and keeps what she entered.
  await db.student.update({ where: { id: child.id }, data: { status: 'ARCHIVED' } });
  await assign(page).click();
  await expectToast(page, 'One of those students wasn’t found');
  await expect(page).toHaveURL(/\/admin\/assignments\/new$/);
  await expect(page.getByLabel('Title')).toHaveValue(title);
  await expect(tiles(page)).toHaveCount(2);
  await db.student.update({ where: { id: child.id }, data: { status: 'ACTIVE' } });

  await assign(page).click();
  await expectToast(page, 'Assignment sent');
  await expect(page).toHaveURL(/\/admin\/assignments\/(?!new)[^/]+$/);
  const id = page.url().split('/').pop()!;
  const a = await db.assignment.findUniqueOrThrow({ where: { id }, include: { submissions: true } });
  expect(a.kind).toBe('PHOTO');
  expect(a.title).toBe(title);
  expect(a.instructions).toBe('Do both pages in pencil.');
  expect(a.dueAt).not.toBeNull();
  const pages = a.pages as { fileId: string }[];
  expect(pages).toHaveLength(2);
  const files = await db.fileAsset.findMany({ where: { id: { in: pages.map((p) => p.fileId) } } });
  expect(pages.map((p) => files.find((f) => f.id === p.fileId)!.filename.replace(/\.\w+$/, ''))).toEqual(['first', 'second']);
  expect(a.submissions.map((s) => [s.studentId, s.status])).toEqual([[child.id, 'ASSIGNED']]);
}

test('Vienne assigns pages she photographed: in order, a failed upload tried again', async ({ page, as, db }) => {
  await as('vienne');
  await photoAssignment(page, db, 'Pablo');
});

test('a library worksheet can need a hand-in; a link can’t', async ({ page, as, db }) => {
  const { child } = await family(db, 'Elena');
  await as('vienne');
  const handIn = page.getByRole('checkbox', { name: /Needs hand-in/ });
  const tick = () => page.locator('label', { hasText: 'Needs hand-in' }).click();

  const send = async (title: string, resource: string, ticked: boolean) => {
    await page.goto('/admin/assignments/new');
    await page.getByRole('radio', { name: 'A link or resource' }).click();
    await page.getByLabel('Title').fill(title);
    await expect(handIn).toHaveCount(0);
    await page.getByLabel('Or from your library').selectOption({ label: resource });
    await expect(handIn).not.toBeChecked();
    await expect(page.getByText('The family hands in photos or a file of the finished pages, and you check them.')).toBeVisible();
    if (ticked) await tick();
    await pick(page, 'Elena Benitez');
    await assign(page).click();
  };

  // A worksheet she hasn't shared with Elena: refused, and nothing she entered is lost.
  await send('Multiplication practice', 'Multiplication facts 6–9', true);
  await expectToast(page, /can’t see “Multiplication facts 6–9”/);
  await expect(page.getByLabel('Title')).toHaveValue('Multiplication practice');
  await expect(handIn).toBeChecked();

  // Ticked: PRACTICE with needsHandIn.
  await send('Fraction strips, hand in', 'Fraction strips worksheet', true);
  await expectToast(page, 'Assignment sent');
  await expect(page).toHaveURL(/\/admin\/assignments\/(?!new)[^/]+$/);
  const ticked = await db.assignment.findFirstOrThrow({ where: { title: 'Fraction strips, hand in' }, include: { submissions: true } });
  expect([ticked.kind, ticked.needsHandIn, ticked.resourceId]).toEqual(['PRACTICE', true, 'res_fraction_strips']);
  expect(ticked.submissions.map((s) => s.studentId)).toEqual([child.id]);

  // Unticked: today's Practice (needsHandIn false).
  await send('Fraction strips, done', 'Fraction strips worksheet', false);
  await expectToast(page, 'Assignment sent');
  await expect(page).toHaveURL(/\/admin\/assignments\/(?!new)[^/]+$/);
  const plain = await db.assignment.findFirstOrThrow({ where: { title: 'Fraction strips, done' } });
  expect([plain.kind, plain.needsHandIn]).toEqual(['PRACTICE', false]);

  // A pasted link: no checkbox, and pasting one unticks it.
  await page.goto('/admin/assignments/new');
  await page.getByRole('radio', { name: 'A link or resource' }).click();
  await page.getByLabel('Or from your library').selectOption({ label: 'Fraction strips worksheet' });
  await tick();
  await expect(handIn).toBeChecked();
  await page.getByLabel('Link (optional)').fill('https://example.com/fractions');
  await expect(handIn).toHaveCount(0);
  await page.getByLabel('Link (optional)').fill('');
  await page.getByLabel('Or from your library').selectOption({ label: 'Fraction strips worksheet' });
  await expect(handIn).not.toBeChecked();
  // Choosing another worksheet unticks it too; a resource with no file (a video) shows no checkbox.
  await tick();
  await expect(handIn).toBeChecked();
  await page.getByLabel('Or from your library').selectOption({ label: 'Area and perimeter practice' });
  await expect(handIn).not.toBeChecked();
  await page.getByLabel('Or from your library').selectOption({ label: 'Comparing fractions (video)' });
  await expect(handIn).toHaveCount(0);
});

test('From a photo on a phone (390×844): nothing scrolls sideways, tiles two across @phone', async ({ page, as, db }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await as('vienne');
  await page.goto('/admin/assignments/new');
  await page.getByRole('radio', { name: 'From a photo' }).click();
  // A phone has a camera: both big buttons, side by side, at least 56px tall.
  const take = page.locator('label', { hasText: 'Take a photo' });
  const choose = page.locator('label', { hasText: 'Choose photos' });
  const isTouch = await page.evaluate(() => !matchMedia('(hover: hover) and (pointer: fine)').matches);
  if (isTouch) {
    await expect(take).toBeVisible();
    const [a, b] = [(await take.boundingBox())!, (await choose.boundingBox())!];
    expect(a.height).toBeGreaterThanOrEqual(56);
    expect(Math.abs(a.y - b.y)).toBeLessThan(2);
  }
  await page.getByLabel('Choose photos').setInputFiles([page1, page2, page1]);
  await expect(line(page, '3 pages ready')).toBeVisible();
  const boxes = await Promise.all([0, 1, 2].map(async (i) => (await tiles(page).nth(i).boundingBox())!));
  expect(Math.abs(boxes[0].y - boxes[1].y)).toBeLessThan(2);
  expect(boxes[2].y).toBeGreaterThan(boxes[0].y + 10);
  await noSidewaysScroll(page);
  await photoAssignment(page, db, 'Marta');
  await noSidewaysScroll(page);
});
