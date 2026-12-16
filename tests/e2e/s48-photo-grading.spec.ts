import type { Locator, Page } from '@playwright/test';
import type { e2eDb } from './support/db';
import { expect, requires, test } from './support/fixtures';
import { expectToast, main } from './support/ui';

/** S48: Vienne checks a hand-in (photo homework, or a practice worksheet that needs one): stars, an optional score and a note, or send it back. */
requires('assignments');

type Db = ReturnType<typeof e2eDb>;

// Seeded files (prisma/demo/seed.js), with placeholder bytes in ./uploads.
const PAGE = 'fa_hundred'; // hundred-chart.png
const PHOTOS = ['fa_arjun_work', 'fa_lucia_work']; // jpegs
const PDF = 'fa_regrouping'; // regrouping-practice.pdf

/** A family of its own and one child, with a hand-in assignment: PHOTO (pages) or PRACTICE that needs a hand-in. */
async function handIn(db: Db, opts: { kind: 'PHOTO' | 'PRACTICE'; photos: string[]; first?: string; instructions?: string; needsHandIn?: boolean }) {
  const tag = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  const first = opts.first ?? 'Pablo';
  const parent = await db.user.create({ data: { email: `s48-${tag}@example.com`, name: 'Rosa Benitez', role: 'PARENT', status: 'ACTIVE', emailVerified: new Date() } });
  const child = await db.student.create({ data: { parentId: parent.id, firstName: first, lastName: 'Benitez', grade: 4, schoolYear: '2026–27', subjects: { create: [{ subjectId: 'sub_math' }] } } });
  const title = `${opts.kind === 'PHOTO' ? 'Page 12 photo' : 'Hundred chart hand-in'} ${tag}`;
  const assignment = await db.assignment.create({
    data: {
      title,
      instructions: opts.instructions ?? null,
      kind: opts.kind,
      subjectId: 'sub_math',
      ...(opts.kind === 'PHOTO' ? { pages: [{ fileId: PAGE }, { fileId: PHOTOS[0] }] } : { needsHandIn: opts.needsHandIn ?? true, resourceId: 'res_hundred_chart' }),
      dueAt: new Date(Date.now() + 3 * 86_400_000),
    },
  });
  const submission = await db.submission.create({
    data: {
      assignmentId: assignment.id,
      studentId: child.id,
      status: 'SUBMITTED',
      submittedAt: new Date(),
      submittedById: parent.id,
      photos: opts.photos.map((fileId, i) => ({ number: i + 1, fileId })),
    },
  });
  return { title, first, assignment, submission };
}

const loaded = (img: Locator) => expect.poll(() => img.evaluate((el: HTMLImageElement) => el.complete && el.naturalWidth)).toBeGreaterThan(0);
const drawerFor = (page: Page, first: string) => page.getByRole('dialog', { name: `Check ${first}’s work` });
/** The number on one of the page's figure cards. */
const figure = (page: Page, label: string) => page.getByRole('region', { name: 'Key numbers' }).locator(':scope > *', { has: page.getByText(label, { exact: true }) }).locator('.tabular');
const sub = (db: Db, id: string) => db.submission.findUniqueOrThrow({ where: { id } });

test('Vienne checks photo homework from Today: stars, 8 out of 10 and a note; then looks again and keeps stars only', async ({ page, as, db }) => {
  const { title, first, assignment, submission } = await handIn(db, { kind: 'PHOTO', photos: PHOTOS });
  await as('vienne');

  // Today's To grade list shows it and opens the assignment.
  await page.goto('/admin/today');
  await main(page).getByRole('button', { name: new RegExp(title) }).click();
  await page.waitForURL(`**/admin/assignments/${assignment.id}`);

  // The page: subtitle, figures, the Pages card; no book cards.
  await expect(page.getByText(/^Photo homework\. /)).toBeVisible();
  await expect(main(page).getByText('Photos to check')).toBeVisible();
  await expect(figure(page, 'Done')).toHaveText('1'); // SUBMITTED counts as done
  await expect(figure(page, 'To check')).toHaveText(/^1/);
  const pages =main(page).getByRole('img', { name: /^Page \d$/ });
  await expect(pages).toHaveCount(2);
  await expect(pages.nth(0)).toHaveAccessibleName('Page 1');
  await loaded(pages.nth(0));
  await expect(main(page).getByRole('link', { name: 'Page 1', exact: true })).toHaveAttribute('target', '_blank');
  await expect(main(page).getByRole('link', { name: 'Page 1', exact: true })).toHaveAttribute('href', `/api/files/${PAGE}`);
  await expect(main(page).getByText('By area')).toHaveCount(0);
  await expect(main(page).getByText('By question')).toHaveCount(0);

  // Check: both photos load; Save waits for stars.
  await main(page).getByRole('button', { name: 'Check', exact: true }).click();
  const drawer = drawerFor(page, first);
  await expect(drawer).toBeVisible();
  await expect(drawer.getByText(/^Sent .+\. 2 photos\.$/)).toBeVisible();
  for (const n of [1, 2]) {
    const img = drawer.getByRole('img', { name: `${first}’s photo ${n}` });
    await loaded(img);
    const full = drawer.getByRole('link', { name: `${first}’s photo ${n}`, exact: true });
    await expect(full).toHaveAttribute('href', `/api/files/${PHOTOS[n - 1]}`);
    await expect(full).toHaveAttribute('target', '_blank');
  }
  const save = drawer.getByRole('button', { name: 'Save' });
  await expect(save).toBeDisabled();
  const stars = drawer.getByRole('radiogroup', { name: 'Stars' });
  await expect(stars.getByRole('radio')).toHaveCount(3);
  // The CSS height: her Large text zooms what's drawn by 1.125.
  for (const name of ['1 star', '2 stars', '3 stars']) await expect(stars.getByRole('radio', { name, exact: true })).toHaveCSS('height', '48px');
  await stars.getByRole('radio', { name: '2 stars' }).click();
  await expect(save).toBeEnabled();
  await expect(stars.getByRole('radio', { name: '2 stars' })).toHaveAttribute('aria-checked', 'true');
  await expect(stars.getByRole('radio', { name: '3 stars' })).toHaveAttribute('aria-checked', 'false');

  // A refusal shows the server's message and keeps what she entered.
  await drawer.getByLabel('Score').fill('12');
  await drawer.getByLabel('Out of').fill('10');
  await drawer.getByLabel('Note for the family (optional)').fill('Neat work on the hundred chart.');
  await save.click();
  await expectToast(page, 'The score can’t be more than what it’s out of');
  await expect(drawer).toBeVisible();
  await expect(stars.getByRole('radio', { name: '2 stars' })).toHaveAttribute('aria-checked', 'true');
  await expect(drawer.getByLabel('Out of')).toHaveValue('10');
  await expect(drawer.getByLabel('Note for the family (optional)')).toHaveValue('Neat work on the hundred chart.');
  expect((await sub(db, submission.id)).status).toBe('SUBMITTED');

  await drawer.getByLabel('Score').fill('8');
  await save.click();
  await expectToast(page, 'Checked');
  await expect(page.getByText('The family can see the result.')).toBeVisible();
  await expect(drawer).toBeHidden();
  expect(await sub(db, submission.id)).toMatchObject({ status: 'GRADED', stars: 2, score: 8, maxScore: 10, feedback: 'Neat work on the hundred chart.' });

  // The row: score and stars as today, and Photos to look again.
  await expect(main(page).getByText('8/10')).toBeVisible();
  await expect(main(page).getByRole('img', { name: '2 of 3 stars' })).toBeVisible();
  await expect(figure(page, 'Done')).toHaveText('1'); // and so does GRADED
  await expect(figure(page, 'To check')).toHaveText('0');
  await main(page).getByRole('button', { name: 'Photos' }).click();
  await expect(drawer).toBeVisible();
  await expect(stars.getByRole('radio', { name: '2 stars' })).toHaveAttribute('aria-checked', 'true');
  await expect(drawer.getByLabel('Score')).toHaveValue('8');
  await expect(drawer.getByLabel('Out of')).toHaveValue('10');
  await expect(drawer.getByLabel('Note for the family (optional)')).toHaveValue('Neat work on the hundred chart.');
  await loaded(drawer.getByRole('img', { name: `${first}’s photo 1` }));

  // Stars only: the score goes.
  await stars.getByRole('radio', { name: '3 stars' }).click();
  await drawer.getByLabel('Score').fill('');
  await drawer.getByLabel('Out of').fill('');
  await drawer.getByRole('button', { name: 'Save' }).click();
  await expect(drawer).toBeHidden();
  await expect.poll(async () => (await sub(db, submission.id)).stars).toBe(3);
  expect(await sub(db, submission.id)).toMatchObject({ status: 'GRADED', score: null, maxScore: null });
  await expect(main(page).getByText('8/10')).toHaveCount(0);

  // All assignments lists it as Photo.
  await page.goto('/admin/assignments');
  await page.getByRole('tab', { name: 'All assignments' }).click();
  await expect(main(page).getByRole('button', { name: new RegExp(title) }).getByText('Photo', { exact: true })).toBeVisible();
});

test('Vienne sends a photo hand-in back with a note (the server asks for one)', async ({ page, as, db }) => {
  const { first, assignment, submission } = await handIn(db, { kind: 'PHOTO', photos: PHOTOS, first: 'Elena', instructions: 'Do the odd ones' });
  await as('vienne');
  await page.goto(`/admin/assignments/${assignment.id}`);
  await expect(page.getByText(/^Do the odd ones\. /)).toBeVisible();
  await main(page).getByRole('button', { name: 'Check', exact: true }).click();
  const drawer = drawerFor(page, first);
  await drawer.getByRole('button', { name: 'Send back' }).click();
  await expectToast(page, 'Say what to redo');
  await expect(drawer).toBeVisible();
  await drawer.getByLabel('Note for the family (optional)').fill('Number 4 is missing. Show your work.');
  await drawer.getByRole('button', { name: 'Send back' }).click();
  await expectToast(page, 'Sent back for a redo');
  await expect(drawer).toBeHidden();
  expect(await sub(db, submission.id)).toMatchObject({ status: 'RETURNED', feedback: 'Number 4 is missing. Show your work.' });
});

test('a practice worksheet that needs a hand-in: a photo and a PDF, checked with 3 stars', async ({ page, as, db }) => {
  const { title, first, assignment, submission } = await handIn(db, { kind: 'PRACTICE', photos: [PHOTOS[0], PDF], first: 'Mateo' });
  await as('vienne');

  await page.goto('/admin/assignments');
  await page.getByRole('tab', { name: 'All assignments' }).click();
  await expect(main(page).getByRole('button', { name: new RegExp(title) }).getByText('Practice, hand-in')).toBeVisible();
  await main(page).getByRole('button', { name: new RegExp(title) }).click();
  await page.waitForURL(`**/admin/assignments/${assignment.id}`);

  await expect(main(page).getByText('Photos to check')).toBeVisible();
  await expect(figure(page, 'Done')).toHaveText('1');
  await expect(main(page).getByText('Pages', { exact: true })).toHaveCount(0);
  await main(page).getByRole('button', { name: 'Check', exact: true }).click();
  const drawer = drawerFor(page, first);
  await expect(drawer.getByText(/^Sent .+\. 2 photos\.$/)).toBeVisible();
  await loaded(drawer.getByRole('img', { name: `${first}’s photo 1` }));
  const pdf = drawer.getByRole('link', { name: 'Open regrouping-practice.pdf' });
  await expect(pdf).toHaveAttribute('target', '_blank');
  await expect(pdf).toHaveAttribute('href', `/api/files/${PDF}`);
  await drawer.getByRole('radiogroup', { name: 'Stars' }).getByRole('radio', { name: '3 stars' }).click();
  await drawer.getByRole('button', { name: 'Save' }).click();
  await expectToast(page, 'Checked');
  await expect(drawer).toBeHidden();
  expect(await sub(db, submission.id)).toMatchObject({ status: 'GRADED', stars: 3, score: null, maxScore: null });
  await expect(main(page).getByRole('button', { name: 'Photos' })).toBeVisible();
});

test('a practice without a hand-in reads as before: Practice, Written answers, no Pages', async ({ page, as, db }) => {
  const { title, assignment, submission } = await handIn(db, { kind: 'PRACTICE', photos: [], first: 'Lola', needsHandIn: false });
  await db.submission.update({ where: { id: submission.id }, data: { status: 'ASSIGNED', submittedAt: null } });
  await as('vienne');
  await page.goto('/admin/assignments');
  await page.getByRole('tab', { name: 'All assignments' }).click();
  await expect(main(page).getByRole('button', { name: new RegExp(title) }).getByText('Practice', { exact: true })).toBeVisible();
  await expect(main(page).getByRole('button', { name: new RegExp(title) }).getByText('Link or resource')).toBeVisible();
  await page.goto(`/admin/assignments/${assignment.id}`);
  await expect(page.getByText(/^Practice\. /)).toBeVisible();
  await expect(main(page).getByText('Written answers')).toBeVisible();
  await expect(main(page).getByText('Photos to check')).toHaveCount(0);
  await expect(main(page).getByText('Pages', { exact: true })).toHaveCount(0);
});

test('the Check drawer fits a 390px phone with no sideways scroll @phone', async ({ page, as, db }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const { first, assignment } = await handIn(db, { kind: 'PHOTO', photos: PHOTOS, first: 'Valentina' });
  await as('vienne');
  await page.goto(`/admin/assignments/${assignment.id}`);
  await main(page).getByRole('button', { name: 'Check', exact: true }).click();
  const drawer = drawerFor(page, first);
  for (const n of [1, 2]) await loaded(drawer.getByRole('img', { name: `${first}’s photo ${n}` }));
  await expect(drawer.getByRole('radiogroup', { name: 'Stars' })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  const wide = await drawer.evaluate((el) => [el, ...el.querySelectorAll('*')].filter((x) => x.scrollWidth > x.clientWidth + 1 && getComputedStyle(x).overflowX !== 'hidden').length);
  expect(wide).toBe(0);
  for (const n of [1, 2]) {
    const box = await drawer.getByRole('img', { name: `${first}’s photo ${n}` }).boundingBox();
    expect(box!.x).toBeGreaterThanOrEqual(0);
    expect(box!.x + box!.width).toBeLessThanOrEqual(390);
  }
});
