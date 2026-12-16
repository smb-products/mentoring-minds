import fs from 'node:fs';
import path from 'node:path';
import type { Page } from '@playwright/test';
import { DEMO_PASSWORD } from '../../prisma/data';
import { expect, requires, test } from './support/fixtures';
import type { e2eDb } from './support/db';
import { expectToast, main } from './support/ui';

/** S47: homework on paper. The family sees the pages (or prints the worksheet) and hands in photos or a file. */
requires('assignments', 'content', 'families');

const png = fs.readFileSync(path.join(process.cwd(), 'tests/e2e/files/page.png'));
const pdf = fs.readFileSync(path.join(process.cwd(), 'tests/e2e/files/worksheet.pdf'));
const photo = (name: string) => ({ name, mimeType: 'image/png', buffer: png });
/** Demo images the seed already has, as Mrs. Elliott's pages. */
const PAGES = ['fa_hundred', 'fa_arjun_work'];

type Db = ReturnType<typeof e2eDb>;
type Work = { kind?: 'PHOTO' | 'PRACTICE'; needsHandIn?: boolean; resourceId?: string; pages?: string[] };

/** A family of its own for each test (example.com), with one assignment to do. The parent signs in with a password. */
async function family(db: Db, firstName: string, { kind = 'PHOTO', needsHandIn = false, resourceId, pages = kind === 'PHOTO' ? PAGES : [] }: Work = {}) {
  const tag = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  const { passwordHash } = await db.user.findUniqueOrThrow({ where: { email: 'ana.mendoza@example.com' } });
  const parent = await db.user.create({ data: { email: `s47-${tag}@example.com`, name: 'Rosa Benitez', role: 'PARENT', status: 'ACTIVE', emailVerified: new Date(), passwordHash } });
  const child = await db.student.create({ data: { parentId: parent.id, firstName, lastName: 'Benitez', grade: 4, schoolYear: '2026–27', subjects: { create: [{ subjectId: 'sub_math' }] } } });
  const title = `Fractions on paper ${firstName}`;
  const assignment = await db.assignment.create({
    data: {
      title,
      instructions: 'Show your work on both pages.',
      kind,
      needsHandIn,
      subjectId: 'sub_math',
      resourceId: resourceId ?? null,
      pages: pages.map((fileId) => ({ fileId })),
      submissions: { create: [{ studentId: child.id }] },
    },
    include: { submissions: true },
  });
  return { parent, child, title, submissionId: assignment.submissions[0].id, passwordHash: passwordHash! };
}

async function signInWith(page: Page, login: string, home: string) {
  await page.goto('/sign-in');
  await page.locator('input[name=email]').fill(login);
  await page.locator('input[name=password]').fill(DEMO_PASSWORD);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await page.waitForURL(`**${home}`);
}

const tiles = (page: Page) => main(page).locator('ol > li');
const choose = (page: Page) => page.getByLabel('Choose photos or files');
const handIn = (page: Page) => main(page).getByRole('button', { name: 'Hand it in' });
const heading = (page: Page, name: string) => main(page).getByRole('heading', { name, exact: true });
const card = (page: Page, name: string) => main(page).locator('section', { has: page.getByRole('heading', { level: 2, name, exact: true }) });
const work = (db: Db, id: string) => db.submission.findUniqueOrThrow({ where: { id } });
const photosOf = async (db: Db, id: string) => (await work(db, id)).photos as { number: number; fileId: string }[];

/** The image has really loaded, not just been put on the page. */
const loaded = (page: Page, alt: string) =>
  expect.poll(() => main(page).getByAltText(alt, { exact: true }).evaluate((img) => (img as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);

/** Nothing on the page is wider than the screen. */
async function noSidewaysScroll(page: Page) {
  const widths = await page.evaluate(() => {
    const h1 = document.querySelector('main h1');
    let scroller = h1?.parentElement ?? null;
    while (scroller && getComputedStyle(scroller).overflowY !== 'auto') scroller = scroller.parentElement;
    return [document.documentElement, document.body, scroller].filter(Boolean).map((el) => ({ tag: el!.tagName, scroll: el!.scrollWidth, client: el!.clientWidth }));
  });
  expect(widths.length, 'found the page’s scroller').toBe(3);
  for (const w of widths) expect(w.scroll, `scrolls sideways (${w.tag})`).toBeLessThanOrEqual(w.client);
}

/** Holds uploads until release() is called, so a test can look at the page while a photo uploads. */
async function holdUploads(page: Page) {
  let release = () => {};
  const held = new Promise<void>((resolve) => (release = resolve));
  await page.route('**/api/files/upload/**', async (route) => {
    await held;
    await route.continue();
  });
  return release;
}

test('a parent sees the pages, hands in a photo, is asked for a redo, hands in again and sees the stars', async ({ page, db, browser }) => {
  const { parent, title, submissionId } = await family(db, 'Pablo');
  await signInWith(page, parent.email!, '/parent/home');

  await page.goto('/parent/learning');
  const row = main(page).getByRole('button', { name: new RegExp(title) });
  await expect(row).toContainText('On paper');
  await expect(row).toContainText('Open');
  await row.click();
  await page.waitForURL(`**/parent/learning/${submissionId}`);

  // Her note, then her pages in order, each opening full size in a new tab.
  const toDo = card(page, 'What to do');
  await expect(toDo).toContainText('Show your work on both pages.');
  await expect(toDo).toContainText('Do the work on paper, then take a photo of each page and hand it in.');
  await expect(toDo.getByText('Page 1 of 2', { exact: true })).toBeVisible();
  await expect(toDo.getByText('Page 2 of 2', { exact: true })).toBeVisible();
  await loaded(page, 'Page 1');
  await loaded(page, 'Page 2');
  for (const [i, id] of PAGES.entries()) {
    const link = toDo.getByRole('link', { name: `Page ${i + 1}`, exact: true });
    await expect(link).toHaveAttribute('href', `/api/files/${id}`);
    await expect(link).toHaveAttribute('target', '_blank');
    // The full width of its column.
    const [img, column] = [(await link.boundingBox())!, (await toDo.getByText('Show your work on both pages.').boundingBox())!];
    expect(Math.abs(img.width - column.width)).toBeLessThan(2);
  }
  await expect(main(page).getByRole('button', { name: 'We’re done' })).toHaveCount(0);

  // Nothing yet, then uploading: disabled. Then two photos, and one taken out.
  await expect(heading(page, 'Hand in your work')).toBeVisible();
  await expect(handIn(page)).toBeDisabled();
  const release = await holdUploads(page);
  await choose(page).setInputFiles([photo('one.png'), photo('two.png')]);
  await expect(tiles(page)).toHaveCount(2);
  await expect(tiles(page).nth(0)).toContainText('Uploading…');
  await expect(handIn(page)).toBeDisabled();
  release();
  await expect(main(page).locator('p:not([role=status])', { hasText: '2 photos ready' })).toBeVisible();
  await expect(tiles(page).nth(0)).toContainText('Photo 1');
  await expect(tiles(page).nth(1)).toContainText('Photo 2');
  await page.getByRole('button', { name: 'Remove photo 2' }).click();
  await expect(tiles(page)).toHaveCount(1);
  await expect(handIn(page)).toBeEnabled();

  // A refusal shows the server's words and keeps the photo.
  const uploaded = { uploadedById: parent.id, uploadedAt: { not: null } };
  await db.fileAsset.updateMany({ where: uploaded, data: { uploadedAt: null } });
  await handIn(page).click();
  await expectToast(page, 'Photo or file 1 didn’t upload. Add it again.');
  await expect(tiles(page)).toHaveCount(1);
  await expect(handIn(page)).toBeEnabled();
  expect((await work(db, submissionId)).status).toBe('ASSIGNED');
  await db.fileAsset.updateMany({ where: { uploadedById: parent.id }, data: { uploadedAt: new Date() } });

  // While it sends it says so.
  let send = () => {};
  const sending = new Promise<void>((resolve) => (send = resolve));
  await page.route('**/parent/learning/**', async (route) => {
    if (route.request().method() === 'POST') await sending;
    await route.continue();
  });
  await handIn(page).click();
  await expect(main(page).getByRole('button', { name: 'Handing in…' })).toBeDisabled();
  send();
  await expectToast(page, 'Handed in');
  await expectToast(page, 'Mrs. Elliott will look at it.');
  await expect(heading(page, 'Handed in')).toBeVisible();
  await expect(heading(page, 'Hand in your work')).toHaveCount(0);
  expect((await work(db, submissionId)).status).toBe('SUBMITTED');
  const first = await photosOf(db, submissionId);
  expect(first).toEqual([{ number: 1, fileId: expect.any(String) }]);

  await page.reload();
  await expect(heading(page, 'Handed in')).toBeVisible();
  await expect(card(page, 'Result')).toContainText(/Handed in \w+ \d+\. Mrs\. Elliott will look at it\./);
  await expect(toDo).not.toContainText('take a photo');
  await loaded(page, 'Your photo 1');

  // Another family can't open the page or the hand-in.
  const other = await family(db, 'Marco', { pages: [] });
  const context = await browser.newContext();
  const stranger = await context.newPage();
  await signInWith(stranger, other.parent.email!, '/parent/home');
  for (const id of [PAGES[1], first[0].fileId]) expect((await stranger.request.get(`/api/files/${id}`)).status()).toBe(403);
  await context.close();

  // Sent back with a note: it shows, and a second hand-in replaces the photo.
  await db.submission.update({ where: { id: submissionId }, data: { status: 'RETURNED', feedback: 'Please do number 4 again.' } });
  await page.reload();
  await expect(main(page).getByText('Mrs. Elliott asked for a redo:')).toBeVisible();
  await expect(main(page).getByText('Please do number 4 again.')).toBeVisible();
  await choose(page).setInputFiles([photo('again-1.png'), photo('again-2.png')]);
  await expect(handIn(page)).toBeEnabled();
  await handIn(page).click();
  await expect(heading(page, 'Handed in')).toBeVisible();
  expect((await work(db, submissionId)).status).toBe('SUBMITTED');
  const second = await photosOf(db, submissionId);
  expect(second.map((p) => p.number)).toEqual([1, 2]);
  expect(second.map((p) => p.fileId)).not.toContain(first[0].fileId);

  // Graded: stars, the score, her note, and the photos they sent.
  await db.submission.update({ where: { id: submissionId }, data: { status: 'GRADED', stars: 2, score: 8, maxScore: 10, feedback: 'Lovely number lines.', gradedAt: new Date() } });
  await page.reload();
  const result = card(page, 'Result');
  await expect(result.getByRole('img', { name: '2 of 3 stars' })).toBeVisible();
  await expect(result.getByText('8 of 10', { exact: true })).toBeVisible();
  await expect(result).toContainText('Lovely number lines.');
  await expect(result).toContainText(/Finished \w+ \d+/);
  await loaded(page, 'Your photo 1');
  await loaded(page, 'Your photo 2');
  await expect(heading(page, 'Hand in your work')).toHaveCount(0);
});

test('a child hands in from their own sign-in', async ({ page, db }) => {
  const { child, title, submissionId, passwordHash } = await family(db, 'Nico');
  const username = `nico.${child.id.slice(-8).toLowerCase()}`;
  const login = await db.user.create({ data: { name: 'Nico Benitez', username, passwordHash, role: 'STUDENT', status: 'ACTIVE' } });
  await db.student.update({ where: { id: child.id }, data: { loginId: login.id } });
  await signInWith(page, username, '/student/home');

  await page.goto('/student/learning');
  const row = main(page).getByRole('button', { name: new RegExp(title) });
  await expect(row).toContainText('On paper');
  await row.click();
  await page.waitForURL(`**/student/learning/${submissionId}`);
  await expect(card(page, 'What to do')).toContainText('Do it on paper, then take a photo of each page and hand it in.');
  await loaded(page, 'Page 1');
  await choose(page).setInputFiles([photo('mine.png')]);
  await handIn(page).click();
  await expect(heading(page, 'Handed in')).toBeVisible();
  const sub = await work(db, submissionId);
  expect([sub.status, sub.submittedById]).toEqual(['SUBMITTED', login.id]);
  await loaded(page, 'Your photo 1');
});

test('a worksheet that needs a hand-in: print it, hand in a PDF and a photo; a plain practice keeps We’re done', async ({ page, db }) => {
  const { parent, child, title, submissionId } = await family(db, 'Elena', { kind: 'PRACTICE', needsHandIn: true, resourceId: 'res_fraction_strips' });
  await signInWith(page, parent.email!, '/parent/home');
  await page.goto('/parent/learning');
  const row = main(page).getByRole('button', { name: new RegExp(title) });
  await expect(row).toContainText('Practice, hand in');
  await row.click();
  await page.waitForURL(`**/parent/learning/${submissionId}`);

  const toDo = card(page, 'What to do');
  await expect(toDo).toContainText('Show your work on both pages.');
  await expect(toDo).toContainText('Print it, do it on paper, then take a photo of each page and hand it in.');
  const open = toDo.getByRole('link', { name: 'Open the worksheet' });
  await expect(open).toHaveAttribute('href', '/api/files/fa_fraction_strips');
  await expect(open).toHaveAttribute('target', '_blank');
  expect((await page.request.get('/api/files/fa_fraction_strips')).status()).toBe(200);
  await expect(main(page).getByRole('button', { name: 'We’re done' })).toHaveCount(0);

  await choose(page).setInputFiles([{ name: 'worksheet.pdf', mimeType: 'application/pdf', buffer: pdf }, photo('page.png')]);
  await expect(handIn(page)).toBeEnabled();
  await handIn(page).click();
  await expect(heading(page, 'Handed in')).toBeVisible();
  expect((await work(db, submissionId)).status).toBe('SUBMITTED');
  const sent = await photosOf(db, submissionId);
  expect(sent).toHaveLength(2);
  await expect(card(page, 'Result').getByRole('link', { name: 'Open worksheet.pdf' })).toHaveAttribute('href', `/api/files/${sent[0].fileId}`);
  await loaded(page, 'Your photo 2');

  // The same worksheet without a hand-in: today's Done button, and nothing to hand in.
  const plain = await db.assignment.create({
    data: { title: 'Fraction strips, just do it', instructions: 'Cut them out.', kind: 'PRACTICE', subjectId: 'sub_math', resourceId: 'res_fraction_strips', submissions: { create: [{ studentId: child.id }] } },
    include: { submissions: true },
  });
  await page.goto('/parent/learning');
  const plainRow = main(page).getByRole('button', { name: /Fraction strips, just do it/ });
  await expect(plainRow).toContainText('Practice');
  await expect(plainRow).not.toContainText('hand in');
  await plainRow.click();
  await expect(main(page).getByRole('button', { name: 'We’re done' })).toBeVisible();
  await expect(heading(page, 'Hand in your work')).toHaveCount(0);
  await main(page).getByRole('button', { name: 'We’re done' }).click();
  await expectToast(page, 'Marked as done');
  expect((await work(db, plain.submissions[0].id)).status).toBe('GRADED');
});

test('on a phone (390×844): the hand-in follows the pages, full width, and nothing scrolls sideways @phone', async ({ page, db }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const { parent, submissionId } = await family(db, 'Marta');
  await signInWith(page, parent.email!, '/parent/home');
  await page.goto(`/parent/learning/${submissionId}`);
  await loaded(page, 'Page 2');
  await noSidewaysScroll(page);
  const [pages, hand] = [(await card(page, 'What to do').boundingBox())!, (await card(page, 'Hand in your work').boundingBox())!];
  expect(hand.y).toBeGreaterThanOrEqual(pages.y + pages.height);
  expect(hand.y - (pages.y + pages.height)).toBeLessThan(40);

  await choose(page).setInputFiles([photo('one.png'), photo('two.png'), photo('three.png')]);
  await expect(handIn(page)).toBeEnabled();
  const button = (await handIn(page).boundingBox())!;
  const picker = (await tiles(page).nth(0).locator('xpath=..').boundingBox())!;
  expect(button.height).toBeGreaterThanOrEqual(56);
  expect(Math.abs(button.width - picker.width)).toBeLessThan(2);
  await noSidewaysScroll(page);
  await handIn(page).click();
  await expect(heading(page, 'Handed in')).toBeVisible();
  await loaded(page, 'Your photo 3');
  await noSidewaysScroll(page);
  expect(await photosOf(db, submissionId)).toHaveLength(3);
});

test('on a tablet: under the pages held upright, beside them on its side', async ({ page, db }) => {
  const { parent, submissionId } = await family(db, 'Tomas');
  await page.setViewportSize({ width: 820, height: 1180 });
  await signInWith(page, parent.email!, '/parent/home');
  await page.goto(`/parent/learning/${submissionId}`);
  await loaded(page, 'Page 2');
  await choose(page).setInputFiles([photo('one.png'), photo('two.png'), photo('three.png')]);
  await expect(handIn(page)).toBeEnabled();
  const boxes = async () => [(await card(page, 'What to do').boundingBox())!, (await card(page, 'Hand in your work').boundingBox())!];

  const [pages, hand] = await boxes();
  expect(hand.y).toBeGreaterThanOrEqual(pages.y + pages.height);
  await noSidewaysScroll(page);

  await page.setViewportSize({ width: 1180, height: 820 });
  await expect.poll(async () => {
    const [left, right] = await boxes();
    return right.x >= left.x + left.width && Math.abs(right.y - left.y) < 2;
  }).toBe(true);
  await noSidewaysScroll(page);
  // Two tiles across in the narrow column, each with its buttons inside it.
  const [a, b, c] = await Promise.all([0, 1, 2].map(async (i) => (await tiles(page).nth(i).boundingBox())!));
  expect(Math.abs(a.y - b.y)).toBeLessThan(2);
  expect(c.y).toBeGreaterThan(a.y + 10);
  const later = (await page.getByRole('button', { name: 'Move photo 2 later' }).boundingBox())!;
  expect(later.x + later.width).toBeLessThanOrEqual(b.x + b.width + 1);

  await handIn(page).click();
  await expect(heading(page, 'Handed in')).toBeVisible();
  await noSidewaysScroll(page);
});
