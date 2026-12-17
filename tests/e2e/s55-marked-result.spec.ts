import { mkdir, readFile, writeFile } from 'node:fs/promises';
import type { Locator, Page } from '@playwright/test';
import type { Marks } from '@/lib/markup';
import { DEMO_PASSWORD } from '../../prisma/data';
import type { e2eDb } from './support/db';
import { expect, requires, test } from './support/fixtures';
import { main, openAccount } from './support/ui';

/** S55: the family sees Mrs. Elliott's marks on the pages they handed in, and can hide them. */
requires('assignments', 'families');

type Db = ReturnType<typeof e2eDb>;
type Status = 'SUBMITTED' | 'GRADED' | 'RETURNED';

const PHONE = { width: 390, height: 844 };
const TABLET = { width: 820, height: 1180 };

const RED: Marks = {
  strokes: [0.2, 0.22, 0.24].map((y) => ({ tool: 'pen' as const, color: 'red' as const, width: 0.006, points: [[0.2, y, 0.9], [0.4, y, 0.9], [0.6, y, 0.9], [0.8, y, 0.9]] as [number, number, number][] })),
  texts: [{ x: 0.2, y: 0.5, text: 'Show your work', color: 'red' }],
  stamps: [0.2, 0.4, 0.6, 0.8].flatMap((x) => [0.35, 0.7].map((y) => ({ kind: 'x' as const, x, y }))),
};

/** A child's page with no red on it: blue writing on white paper. */
async function homework(page: Page) {
  await page.setContent('<body style="margin:0;background:#fff;color:#1c3f94;font:32px sans-serif"><p style="margin:60px 40px">3/4 + 1/4 = 1</p><p style="margin:60px 40px">1/2 + 1/4 = 2/6</p></body>');
  return page.screenshot();
}

async function upload(db: Db, name: string, mimeType: string, uploadedById: string, bytes: Buffer) {
  const storageKey = `files/s55_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  await mkdir('uploads/files', { recursive: true });
  await writeFile(`uploads/${storageKey}`, bytes);
  return db.fileAsset.create({ data: { storageKey, filename: name, mimeType, sizeBytes: bytes.length, uploadedById, uploadedAt: new Date() } });
}

/** A family of its own: one child, and a hand-in of two photos and a one-page PDF. She marked photo 1 and the PDF. */
async function family(page: Page, db: Db,firstName: string, status: Status, { marked = true } = {}) {
  const tag = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  const { passwordHash } = await db.user.findUniqueOrThrow({ where: { email: 'ana.mendoza@example.com' } });
  const parent = await db.user.create({ data: { email: `s55-${tag}@example.com`, name: 'Rosa Benitez', role: 'PARENT', status: 'ACTIVE', emailVerified: new Date(), passwordHash } });
  const child = await db.student.create({ data: { parentId: parent.id, firstName, lastName: 'Benitez', grade: 4, schoolYear: '2026–27', subjects: { create: [{ subjectId: 'sub_math' }] } } });
  const photo = await homework(page);
  const files = [
    await upload(db, 'one.png', 'image/png', parent.id, photo),
    await upload(db, 'two.png', 'image/png', parent.id, photo),
    await upload(db, 'homework.pdf', 'application/pdf', parent.id, await readFile('tests/e2e/files/homework.pdf')),
  ];
  const assignment = await db.assignment.create({ data: { title: `Page 12 ${tag}`, kind: 'PHOTO', subjectId: 'sub_math', pages: [{ fileId: 'fa_hundred' }] } });
  const checked = status === 'GRADED' ? { stars: 2, score: 8, maxScore: 10, feedback: 'Neat number lines.', gradedAt: new Date() } : status === 'RETURNED' ? { feedback: 'Please do number 4 again.' } : {};
  const submission = await db.submission.create({
    data: { assignmentId: assignment.id, studentId: child.id, status, submittedAt: new Date(), submittedById: parent.id, photos: files.map((f, i) => ({ number: i + 1, fileId: f.id })), ...checked },
  });
  if (marked) await db.photoMarkup.createMany({ data: [files[0], files[2]].map((f) => ({ submissionId: submission.id, fileId: f.id, page: 1, marks: RED })) });
  return { parent, child, files, submission, passwordHash: passwordHash! };
}

async function signInWith(page: Page, login: string, home: string) {
  await page.goto('/sign-in');
  await page.locator('input[name=email]').fill(login);
  await page.locator('input[name=password]').fill(DEMO_PASSWORD);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await page.waitForURL(`**${home}`);
}

const card = (page: Page) => main(page).locator('section', { has: page.getByRole('heading', { level: 2, name: 'Result', exact: true }) });
const tile = (page: Page, name: string) => card(page).locator('li', { has: page.getByRole('button', { name, exact: true }) });
const marks = (l: Locator) => l.locator('[data-mark]');
const MARKED = 'Marked by Mrs. Elliott';

/** How many pixels of a page, as it's on the screen, are in her red. */
async function redOn(l: Locator) {
  await expect(l.locator('[data-page][data-ready]')).toBeVisible();
  const png = (await l.locator('[data-page]').screenshot()).toString('base64');
  return l.page().evaluate(async (b64) => {
    const bitmap = await createImageBitmap(new Blob([Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))], { type: 'image/png' }));
    const ctx = new OffscreenCanvas(bitmap.width, bitmap.height).getContext('2d')!;
    ctx.drawImage(bitmap, 0, 0);
    const { data } = ctx.getImageData(0, 0, bitmap.width, bitmap.height);
    let n = 0;
    // #d4212d, closely: smoothed black text has reddish edges too.
    for (let i = 0; i < data.length; i += 4) if ([0xd4, 0x21, 0x2d].every((c, k) => Math.abs(data[i + k] - c) < 20)) n++;
    return n;
  }, png);
}

/** Nothing is wider than the screen, on the page or in the full-screen view. */
async function fits(page: Page, root: Locator) {
  const { width } = page.viewportSize()!;
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  const over = await root.evaluate((el, w) => {
    let scroller: Element | null = el;
    while (scroller && getComputedStyle(scroller).overflowY !== 'auto') scroller = scroller.parentElement;
    const scrolls = [scroller, ...el.querySelectorAll('*')].filter((x) => x && x.scrollWidth > x.clientWidth + 1 && ['auto', 'scroll'].includes(getComputedStyle(x).overflowX));
    const off = [...el.querySelectorAll('button, a, p, h2, h3')].filter((x) => !x.closest('[data-page]') && (x.getBoundingClientRect().right > w || x.getBoundingClientRect().left < 0));
    return [...scrolls, ...off].map((x) => `${x!.tagName} ${x!.className}`);
  }, width);
  expect(over).toEqual([]);
}

/** Two real fingers, from 80px apart to 260px. */
async function pinch(page: Page, canvas: Locator) {
  const b = (await canvas.boundingBox())!;
  const [x, y] = [b.x + b.width / 2, b.y + b.height / 2];
  const at = (apart: number) => [{ id: 0, x: x - apart, y }, { id: 1, x: x + apart, y }];
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: at(40) });
  for (const apart of [60, 80, 100, 130]) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: at(apart) });
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await cdp.detach();
}

/** The whole of checks 1 and 2, for a parent or a child. */
async function looksAtMarks(page: Page, title: string) {
  const result = card(page);
  await expect(result).toContainText('Neat number lines.');
  const [one, two, three] = ['Your photo 1', 'Your photo 2', 'homework.pdf, page 1'].map((name) => tile(page, name));
  await expect(result.locator('li')).toHaveCount(3);
  await expect(one.getByText(MARKED, { exact: true })).toBeVisible();
  await expect(three.getByText(MARKED, { exact: true })).toBeVisible();
  await expect(two.getByText(MARKED)).toHaveCount(0);
  const red = [await redOn(one), await redOn(three)];
  expect(Math.min(...red)).toBeGreaterThan(20);
  expect(await redOn(two)).toBe(0);
  await fits(page, main(page));

  // Off: their own work, on every page at once. On again: her marks are back.
  const toggle = result.getByRole('switch', { name: 'Show her marks' });
  await expect(toggle).toBeChecked();
  await toggle.click();
  await expect(toggle).not.toBeChecked();
  await expect(marks(result)).toHaveCount(0);
  expect([await redOn(one), await redOn(three)]).toEqual([0, 0]);
  await toggle.click();
  await expect(toggle).toBeChecked();
  expect(await redOn(one)).toBeGreaterThan(20);

  // Full screen.
  await one.getByRole('button').click();
  const view = page.getByRole('dialog', { name: title });
  await expect(view).toBeVisible();
  const box = (await view.boundingBox())!;
  expect([Math.round(box.width), Math.round(box.height)]).toEqual([page.viewportSize()!.width, page.viewportSize()!.height]);
  await expect(view.getByText('Page 1 of 3', { exact: true })).toBeVisible();
  await expect(view.getByText(MARKED, { exact: true })).toBeVisible();
  await expect(view.getByRole('button', { name: 'Previous page' })).toBeDisabled();
  await expect(view.getByRole('button', { name: /^Page \d/ })).toHaveCount(3);
  const canvas = view.locator('[data-annotation-canvas]');
  expect(await redOn(canvas)).toBeGreaterThan(200);
  await fits(page, view);

  // A pinch zooms, and nothing is drawn on it.
  const before = await marks(canvas).count();
  await pinch(page, canvas);
  expect(await canvas.evaluate((el) => Number((el as HTMLElement).dataset.zoom))).toBeGreaterThan(1.5);
  expect(await marks(canvas).count()).toBe(before);

  await view.getByRole('button', { name: 'Next page' }).click();
  await expect(view.getByText('Page 2 of 3', { exact: true })).toBeVisible();
  await expect(view.getByText(MARKED)).toHaveCount(0);
  expect(await redOn(canvas)).toBe(0);
  // The next page starts whole, however far the last one was zoomed.
  const [stage, sheet] = [(await canvas.boundingBox())!, (await canvas.locator('[data-page]').boundingBox())!];
  expect(sheet.x).toBeGreaterThanOrEqual(stage.x);
  expect(sheet.x + sheet.width).toBeLessThanOrEqual(stage.x + stage.width);
  expect(sheet.y + sheet.height).toBeLessThanOrEqual(stage.y + stage.height);
  await view.getByRole('button', { name: 'Next page' }).click();
  await expect(view.getByText('Page 3 of 3', { exact: true })).toBeVisible();
  await expect(view.getByRole('button', { name: 'Next page' })).toBeDisabled();
  expect(await redOn(canvas)).toBeGreaterThan(200);

  // The switch here is the same one: it holds from page to page, and back on the card.
  await view.getByRole('switch', { name: 'Show her marks' }).click();
  await expect(marks(canvas)).toHaveCount(0);
  expect(await redOn(canvas)).toBe(0);
  await view.getByRole('button', { name: 'Page 1, marked' }).click();
  await expect(view.getByText('Page 1 of 3', { exact: true })).toBeVisible();
  expect(await redOn(canvas)).toBe(0);
  await page.keyboard.press('Escape');
  await expect(view).toBeHidden();
  await expect(one.getByRole('button')).toBeFocused();
  await expect(toggle).not.toBeChecked();
  await expect(marks(result)).toHaveCount(0);
}

for (const [name, viewport] of [['a phone', PHONE], ['a tablet held upright', TABLET]] as const) {
  test.describe(name, () => {
    test.use({ viewport, hasTouch: true });

    test('a parent sees her marks on the graded pages, full screen too, and hides them with one switch', async ({ page, db }) => {
      const { parent, submission } = await family(page, db,'Pablo', 'GRADED');
      await signInWith(page, parent.email!, '/parent/home');
      await page.goto(`/parent/learning/${submission.id}`);
      await looksAtMarks(page, 'Pablo’s work');
      // Opened again, they're shown.
      await page.goto('/parent/learning');
      await page.goto(`/parent/learning/${submission.id}`);
      await expect(card(page).getByRole('switch', { name: 'Show her marks' })).toBeChecked();
    });

    test('a child’s own sign-in sees the same', async ({ page, db }) => {
      const { child, submission, passwordHash } = await family(page, db,'Nico', 'GRADED');
      const username = `nico.${child.id.slice(-8).toLowerCase()}`;
      const login = await db.user.create({ data: { name: 'Nico Benitez', username, passwordHash, role: 'STUDENT', status: 'ACTIVE' } });
      await db.student.update({ where: { id: child.id }, data: { loginId: login.id } });
      await signInWith(page, username, '/student/home');
      await page.goto(`/student/learning/${submission.id}`);
      await looksAtMarks(page, 'Your work');
    });

    test('sent back, her marks are in the same card as her note, above the new hand-in', async ({ page, db }) => {
      const { parent, submission } = await family(page, db,'Elena', 'RETURNED');
      await signInWith(page, parent.email!, '/parent/home');
      await page.goto(`/parent/learning/${submission.id}`);
      await expect(card(page)).toContainText('Mrs. Elliott asked for a redo: Please do number 4 again.');
      await expect(card(page).getByText(MARKED, { exact: true })).toHaveCount(2);
      expect(await redOn(tile(page, 'Your photo 1'))).toBeGreaterThan(20);
      const hand = main(page).getByRole('heading', { name: 'Hand in your work' });
      expect((await hand.boundingBox())!.y).toBeGreaterThan((await card(page).boundingBox())!.y);
      await fits(page, main(page));
    });
  });
}

test.describe('turning a phone', () => {
  test.use({ viewport: PHONE, hasTouch: true });

  test('keeps the page that’s open and the switch; leaving the page and coming back starts over', async ({ page, db }) => {
    const { parent, submission } = await family(page, db,'Marta', 'GRADED');
    await signInWith(page, parent.email!, '/parent/home');
    await page.goto('/parent/learning');
    const row = main(page).getByRole('button', { name: /Page 12/ });
    const finished = page.getByRole('tab', { name: 'Finished' });
    await finished.click();
    await row.click();
    await page.waitForURL(`**/parent/learning/${submission.id}`);
    await tile(page, 'homework.pdf, page 1').getByRole('button').click();
    const view = page.getByRole('dialog', { name: 'Marta’s work' });
    await view.getByRole('switch', { name: 'Show her marks' }).click();
    await page.setViewportSize({ width: 844, height: 390 });
    await expect(view.getByText('Page 3 of 3', { exact: true })).toBeVisible();
    await expect(view.getByRole('switch', { name: 'Show her marks' })).not.toBeChecked();
    await fits(page, view);
    await page.setViewportSize(PHONE);
    await view.getByRole('button', { name: 'Close' }).click();
    await expect(view).toBeHidden();
    await expect(card(page).getByRole('switch', { name: 'Show her marks' })).not.toBeChecked();
    // Within the app, with no reload.
    await page.getByRole('link', { name: 'Learning', exact: true }).first().click();
    await finished.click();
    await row.click();
    await expect(card(page).getByRole('switch', { name: 'Show her marks' })).toBeChecked();
    await expect(view).toBeHidden();
  });
});

test('dark mode keeps the pages white, and on a desktop nothing scrolls sideways', async ({ page, db }) => {
  const { parent, submission } = await family(page, db,'Tomas', 'GRADED');
  await signInWith(page, parent.email!, '/parent/home');
  await (await openAccount(page)).getByText('Dark', { exact: true }).click();
  await page.goto(`/parent/learning/${submission.id}`);
  await expect(page.locator('.dark').first()).toBeAttached();
  const paper = tile(page, 'Your photo 1').locator('[data-page][data-ready]');
  await expect(paper).toHaveCSS('background-color', 'rgb(255, 255, 255)');
  await fits(page, main(page));
  await tile(page, 'Your photo 1').getByRole('button').click();
  const view = page.getByRole('dialog', { name: 'Tomas’s work' });
  await expect(view.locator('[data-page][data-ready]')).toHaveCSS('background-color', 'rgb(255, 255, 255)');
  await expect(view.getByRole('link', { name: 'Open the original' })).toHaveAttribute('target', '_blank');
  await fits(page, view);
});

test('while it’s handed in there are no marks, and with none on it there’s no switch', async ({ page, db }) => {
  const waiting = await family(page, db,'Sara', 'SUBMITTED');
  await signInWith(page, waiting.parent.email!, '/parent/home');
  await page.goto(`/parent/learning/${waiting.submission.id}`);
  await expect(card(page).getByRole('heading', { name: 'Handed in', exact: true })).toBeVisible();
  await expect(card(page).getByAltText('Your photo 1', { exact: true })).toBeVisible();
  await expect(card(page).getByRole('link', { name: 'Open homework.pdf' })).toBeVisible();
  await expect(main(page).getByText(MARKED)).toHaveCount(0);
  await expect(main(page).getByRole('switch')).toHaveCount(0);
  await expect(page.locator('[data-mark], [data-annotation-canvas]')).toHaveCount(0);

  await db.photoMarkup.deleteMany({ where: { submissionId: waiting.submission.id } });
  await db.submission.update({ where: { id: waiting.submission.id }, data: { status: 'GRADED', stars: 3, gradedAt: new Date() } });
  await page.reload();
  await expect(tile(page, 'Your photo 2')).toBeVisible();
  await expect(main(page).getByText(MARKED)).toHaveCount(0);
  await expect(main(page).getByRole('switch')).toHaveCount(0);
});

test('a parent of another family can’t load the page or its files', async ({ page, db }) => {
  const { submission, files } = await family(page, db,'Leo', 'GRADED');
  const other = await family(page, db,'Marco', 'GRADED', { marked: false });
  await signInWith(page, other.parent.email!, '/parent/home');
  await page.goto(`/parent/learning/${submission.id}`);
  await expect(main(page).getByText('We couldn’t find that assignment.')).toBeVisible();
  await expect(card(page)).toHaveCount(0);
  await expect(page.locator('[data-annotation-canvas]')).toHaveCount(0);
  for (const f of files) expect((await page.request.get(`/api/files/${f.id}`)).status()).toBe(403);
});
