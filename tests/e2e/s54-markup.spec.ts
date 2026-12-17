import { mkdir, readFile, writeFile } from 'node:fs/promises';
import type { Locator, Page } from '@playwright/test';
import type { Marks } from '@/lib/markup';
import type { e2eDb } from './support/db';
import { expect, requires, test } from './support/fixtures';
import { expectToast, main } from './support/ui';

/** S54: Vienne checks a hand-in in one full-screen view, where she marks up the pages and grades. */
requires('assignments');

type Db = ReturnType<typeof e2eDb>;
type At = [number, number];

const IMAGE = 'fa_arjun_work'; // a seeded jpeg
const UPRIGHT = { width: 820, height: 1180 };
const SIDEWAYS = { width: 1180, height: 820 };

/** A family of its own, one child, and a handed-in photo homework: page 1 a seeded image, page 2 a one-page PDF. */
async function handIn(db: Db, first = 'Pablo') {
  const tag = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  const parent = await db.user.create({ data: { email: `s54-${tag}@example.com`, name: 'Rosa Benitez', role: 'PARENT', status: 'ACTIVE', emailVerified: new Date() } });
  const child = await db.student.create({ data: { parentId: parent.id, firstName: first, lastName: 'Benitez', grade: 4, schoolYear: '2026–27', subjects: { create: [{ subjectId: 'sub_math' }] } } });
  const bytes = await readFile('tests/e2e/files/homework.pdf');
  const storageKey = `files/s54_${tag}`;
  await mkdir('uploads/files', { recursive: true });
  await writeFile(`uploads/${storageKey}`, bytes);
  const pdf = await db.fileAsset.create({ data: { storageKey, filename: 'homework.pdf', mimeType: 'application/pdf', sizeBytes: bytes.length, uploadedById: parent.id, uploadedAt: new Date() } });
  const assignment = await db.assignment.create({ data: { title: `Page 12 ${tag}`, kind: 'PHOTO', subjectId: 'sub_math', pages: [{ fileId: 'fa_hundred' }], dueAt: new Date(Date.now() + 3 * 86_400_000) } });
  const submission = await db.submission.create({
    data: { assignmentId: assignment.id, studentId: child.id, status: 'SUBMITTED', submittedAt: new Date(), submittedById: parent.id, photos: [{ number: 1, fileId: IMAGE }, { number: 2, fileId: pdf.id }] },
  });
  const marks = async (fileId = IMAGE) => ((await db.photoMarkup.findFirst({ where: { submissionId: submission.id, fileId, page: 1 } }))?.marks as Marks | undefined) ?? { strokes: [], texts: [], stamps: [] };
  return { first, assignment, submission, pdf, marks };
}

const view = (page: Page, first = 'Pablo') => page.getByRole('dialog', { name: `Check ${first}’s work` });
const canvas = (page: Page) => page.locator('[data-annotation-canvas]');
const tool = (page: Page, name: string) => page.getByRole('toolbar', { name: 'Marking tools' }).getByRole('button', { name, exact: true });
const saved = (page: Page) => expect(page.getByRole('toolbar').getByRole('status')).toHaveText('Saved');
const button = (page: Page, name: string) => view(page).getByRole('button', { name, exact: true });

async function open(page: Page, assignmentId: string, name = 'Check') {
  await page.goto(`/admin/assignments/${assignmentId}`);
  await main(page).getByRole('button', { name, exact: true }).click();
  await expect(view(page)).toBeVisible();
  await expect(page.locator('[data-page][data-ready]')).toBeVisible();
}

/** A spot on the page (0–1) in screen px. */
async function spot(page: Page, [x, y]: At) {
  const b = (await page.locator('[data-page]').boundingBox())!;
  return { x: b.x + x * b.width, y: b.y + y * b.height };
}

/** An Apple Pencil's stroke (one point: a tap). */
async function pen(page: Page, points: At[]) {
  const at = await Promise.all(points.map((p) => spot(page, p)));
  const send = (type: string, p: { x: number; y: number }, pressure: number) =>
    canvas(page).dispatchEvent(type, { pointerId: 7, pointerType: 'pen', isPrimary: true, button: 0, buttons: pressure ? 1 : 0, clientX: p.x, clientY: p.y, pressure });
  await send('pointerdown', at[0], 0.2);
  for (const [i, p] of at.slice(1).entries()) await send('pointermove', p, 0.3 + (0.6 * i) / at.length);
  await send('pointerup', at.at(-1)!, 0);
}

/** Real fingers, through the browser: each finger goes from its first spot to its last. Spots are px. */
async function fingers(page: Page, paths: [At, At][]) {
  const cdp = await page.context().newCDPSession(page);
  const at = (t: number) => paths.map(([a, b], id) => ({ id, x: a[0] + (b[0] - a[0]) * t, y: a[1] + (b[1] - a[1]) * t }));
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: at(0).slice(0, 1) });
  if (paths.length > 1) await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: at(0) });
  for (let i = 1; i <= 6; i++) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: at(i / 6) });
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await cdp.detach();
}
async function drag(page: Page, from: At, to: At) {
  const [a, b] = [await spot(page, from), await spot(page, to)];
  await fingers(page, [[[a.x, a.y], [b.x, b.y]]]);
}
async function pinch(page: Page) {
  const c = await spot(page, [0.5, 0.5]);
  await fingers(page, [[[c.x - 40, c.y], [c.x - 130, c.y]], [[c.x + 40, c.y], [c.x + 130, c.y]]]);
}
async function doubleTap(page: Page) {
  const b = (await canvas(page).boundingBox())!;
  const at: At = [b.x + b.width / 2, b.y + b.height / 3];
  await fingers(page, [[at, at]]);
  await fingers(page, [[at, at]]);
}
const zoom = (page: Page) => canvas(page).evaluate((el) => Number((el as HTMLElement).dataset.zoom));
const drawn = (page: Page, kind = '') => canvas(page).locator(kind ? `[data-mark="${kind}"]` : '[data-mark]');

const LINE: At[] = [[0.2, 0.3], [0.3, 0.32], [0.4, 0.3], [0.5, 0.33], [0.6, 0.3]];

/** Nothing scrolls or hangs off sideways, and every tool is at least 44px with a name. */
async function fits(page: Page) {
  const width = page.viewportSize()!.width;
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  const wide = await view(page).evaluate((el) => [el, ...el.querySelectorAll('*')].filter((x) => x.clientWidth && x.scrollWidth > x.clientWidth + 1 && getComputedStyle(x).overflowX !== 'hidden').map((x) => x.className));
  expect(wide).toEqual([]);
  const tools = page.getByRole('toolbar').getByRole('button');
  expect(await tools.count()).toBe(11);
  for (const t of await tools.all()) {
    const b = (await t.boundingBox())!;
    expect(b.width).toBeGreaterThanOrEqual(44);
    expect(b.height).toBeGreaterThanOrEqual(44);
    expect(b.x).toBeGreaterThanOrEqual(0);
    expect(b.x + b.width).toBeLessThanOrEqual(width);
    expect(await t.getAttribute('aria-label')).toBeTruthy();
  }
}
const box = async (l: Locator) => (await l.boundingBox())!;

test.describe('a tablet held upright', () => {
  test.use({ viewport: UPRIGHT, hasTouch: true });

  test('a pen marks the page, fingers then only move it, every tool works, and the marks are there after a reload', async ({ page, as, db }) => {
    const { assignment, submission, pdf, marks } = await handIn(db);
    const workers: string[] = [];
    page.on('request', (r) => r.url().includes('pdf.worker') && workers.push(r.url()));
    await as('vienne');
    await page.goto(`/admin/assignments/${assignment.id}`);
    const original = await (await page.request.get(`/api/files/${IMAGE}`)).body();
    await expect(main(page).getByRole('button', { name: 'Check', exact: true })).toBeVisible();
    await page.waitForLoadState('networkidle');
    expect(workers).toEqual([]);
    await open(page, assignment.id);
    await fits(page);
    await expect(tool(page, 'Pen')).toHaveAttribute('aria-pressed', 'true');
    await expect(tool(page, 'Red')).toHaveAttribute('aria-pressed', 'true');
    await expect(view(page).getByText('Page 1 of 2', { exact: true })).toBeVisible();
    // The bar is at the bottom, under her hand, and off the page.
    const bar = await box(page.getByRole('toolbar'));
    const sheet = await box(page.locator('[data-page]'));
    expect(bar.y).toBeGreaterThanOrEqual(sheet.y + sheet.height);

    // The pen: saved within 3 seconds, with its pressure.
    await pen(page, LINE);
    await expect.poll(async () => (await marks()).strokes.length, { timeout: 3000 }).toBe(1);
    await saved(page);
    const [stroke] = (await marks()).strokes;
    expect(stroke).toMatchObject({ tool: 'pen', color: 'red' });
    expect(new Set(stroke.points.map((p) => p[2])).size).toBeGreaterThan(2);
    expect(stroke.points[0][0]).toBeCloseTo(0.2, 2);
    expect(stroke.points[0][1]).toBeCloseTo(0.3, 2);
    // It's drawn where the pen was (her Large text zooms the app).
    const line = await box(drawn(page, 'pen'));
    const start = await spot(page, LINE[0]);
    expect(Math.abs(line.x - start.x)).toBeLessThan(8);
    expect(line.y).toBeLessThan(start.y + 4);

    // Palm rejection: a finger adds nothing now, and neither does a pinch, which zooms.
    await drag(page, [0.2, 0.6], [0.7, 0.7]);
    await pinch(page);
    expect(await zoom(page)).toBeGreaterThan(1.5);
    expect(await zoom(page)).toBeLessThanOrEqual(4);
    await doubleTap(page);
    expect(await zoom(page)).toBe(1);
    await expect(drawn(page)).toHaveCount(1);

    // A text, in blue.
    await tool(page, 'Text').click();
    await tool(page, 'Blue').click();
    await pen(page, [[0.2, 0.5]]);
    await page.getByRole('textbox', { name: 'Text on the page' }).fill('Show your work');
    await tool(page, 'Stamps').click();
    await expect(drawn(page, 'text')).toHaveText('Show your work');
    // A Check stamp.
    await page.getByRole('group', { name: 'Choose a stamp' }).getByRole('button', { name: 'Check', exact: true }).click();
    await expect(tool(page, 'Stamps')).toHaveAttribute('aria-pressed', 'true');
    await pen(page, [[0.8, 0.5]]);
    await expect(drawn(page, 'stamp-check')).toHaveCount(1);
    // The highlighter: yellow, whatever the pen's colour.
    await tool(page, 'Highlighter').click();
    await pen(page, [[0.2, 0.7], [0.4, 0.7], [0.6, 0.7]]);
    await expect.poll(async () => (await marks()).strokes.map((s) => [s.tool, s.color])).toEqual([['pen', 'red'], ['highlighter', 'yellow']]);
    expect((await marks()).texts).toMatchObject([{ text: 'Show your work', color: 'blue' }]);
    expect((await marks()).stamps).toMatchObject([{ kind: 'check' }]);
    // The eraser takes only what it touches; undo and redo.
    await tool(page, 'Eraser').click();
    await pen(page, [[0.4, 0.25], [0.4, 0.35]]);
    await expect(drawn(page, 'pen')).toHaveCount(0);
    await expect(drawn(page)).toHaveCount(3);
    await tool(page, 'Undo').click();
    await expect(drawn(page, 'pen')).toHaveCount(1);
    await tool(page, 'Redo').click();
    await expect(drawn(page, 'pen')).toHaveCount(0);
    await expect(tool(page, 'Redo')).toBeDisabled();
    await expect.poll(async () => (await marks()).strokes.map((s) => s.tool)).toEqual(['highlighter']);

    // Page 2 is the PDF, drawn by pdf.js. Its marks are its own, and so is its undo.
    await button(page, 'Next page').click();
    await expect(view(page).getByText('Page 2 of 2', { exact: true })).toBeVisible();
    await expect(page.locator('[data-page] [data-pdf-page] canvas')).toBeVisible();
    const ink = await page.locator('[data-page] [data-pdf-page] canvas').evaluate((c: HTMLCanvasElement) => [...c.getContext('2d')!.getImageData(c.width * 0.2, c.height * 0.75, 1, 1).data]);
    expect(ink[2]).toBeGreaterThan(ink[0] + 60); // the blue square
    await expect(drawn(page)).toHaveCount(0);
    await expect(tool(page, 'Undo')).toBeDisabled();
    await tool(page, 'Pen').click();
    await pen(page, LINE);
    await expect.poll(async () => (await marks(pdf.id)).strokes.length, { timeout: 3000 }).toBe(1);
    expect((await db.photoMarkup.findFirstOrThrow({ where: { submissionId: submission.id, fileId: pdf.id } })).page).toBe(1);
    await expect(view(page).getByRole('button', { name: 'Page 1, marked' })).toBeVisible();
    await expect(view(page).getByRole('button', { name: 'Page 2, marked' })).toHaveAttribute('aria-current', 'page');
    await expect(view(page).locator('[data-marked]')).toHaveCount(2);

    // The worker comes from the app's own address, and has no eval for a PDF's font to reach.
    expect(workers.length).toBeGreaterThan(0);
    expect(new URL(workers[0]).origin).toBe(new URL(page.url()).origin);
    expect(await (await page.request.get(workers[0])).text()).not.toMatch(/new Function\(|\beval\(/);

    // Done saves at once. Reload and open it again: everything is back, and her child's page is as it was.
    await pen(page, [[0.3, 0.8], [0.5, 0.8]]);
    await button(page, 'Done').click();
    await expect(view(page)).toBeHidden();
    expect((await marks(pdf.id)).strokes).toHaveLength(2);
    await open(page, assignment.id);
    await expect(drawn(page)).toHaveCount(3);
    await expect(drawn(page, 'text')).toHaveText('Show your work');
    await button(page, 'Next page').click();
    await expect(drawn(page, 'pen')).toHaveCount(2);
    expect((await (await page.request.get(`/api/files/${IMAGE}`)).body()).equals(original)).toBe(true);
  });

  test('with no pen, one finger draws, a pinch leaves no mark, and a double-tap goes back to the whole page', async ({ page, as, db }) => {
    const { assignment, marks } = await handIn(db);
    await as('vienne');
    await open(page, assignment.id);
    await drag(page, [0.2, 0.3], [0.6, 0.4]);
    await expect(drawn(page, 'pen')).toHaveCount(1);
    await pinch(page);
    expect(await zoom(page)).toBeGreaterThan(1.5);
    await expect(drawn(page)).toHaveCount(1);
    await doubleTap(page);
    expect(await zoom(page)).toBe(1);
    await expect(drawn(page)).toHaveCount(1);
    await expect.poll(async () => (await marks()).strokes.length).toBe(1);
    // The pen comes out: from now on fingers don't draw.
    await pen(page, LINE);
    await drag(page, [0.2, 0.6], [0.6, 0.7]);
    await expect(drawn(page)).toHaveCount(2);
  });

  test('the grading sheet lowers and raises, and Send back with a note saves the last mark first', async ({ page, as, db }) => {
    const { assignment, submission, marks } = await handIn(db);
    await as('vienne');
    await open(page, assignment.id);
    const stars = view(page).getByRole('radiogroup', { name: 'Stars' });
    await expect(stars).toBeHidden();
    await button(page, 'Raise the grading sheet').click();
    await expect(stars).toBeVisible();
    await fits(page);
    await button(page, 'Lower the grading sheet').click();
    await expect(stars).toBeHidden();
    const whole = await box(page.locator('[data-page]'));
    expect(whole.y + whole.height).toBeLessThanOrEqual((await box(button(page, 'Raise the grading sheet'))).y);
    await button(page, 'Raise the grading sheet').click();
    await view(page).getByLabel('Note for the family (optional)').fill('Try number 2 again.');
    await pen(page, [[0.3, 0.1], [0.5, 0.1]]);
    await button(page, 'Send back').click();
    await expectToast(page, 'Sent back for a redo');
    await expect(view(page)).toBeHidden();
    expect(await db.submission.findUniqueOrThrow({ where: { id: submission.id } })).toMatchObject({ status: 'RETURNED', feedback: 'Try number 2 again.' });
    expect((await marks()).strokes).toHaveLength(1);
  });

  test('a save that fails says so, keeps her marks, and Done asks before losing them', async ({ page, as, db }) => {
    const { assignment, marks } = await handIn(db);
    await as('vienne');
    await open(page, assignment.id);
    await page.route('**/admin/assignments/**', (r) => (r.request().method() === 'POST' ? r.abort() : r.fallback()));
    await pen(page, LINE);
    const bar = page.getByRole('toolbar');
    await expect(bar.getByText('Not saved yet. Check your connection.')).toBeVisible();
    await expect(drawn(page, 'pen')).toHaveCount(1);
    await button(page, 'Done').click();
    const ask = page.getByRole('alertdialog', { name: 'Leave without your last marks?' });
    await ask.getByRole('button', { name: 'Keep marking' }).click();
    await expect(ask).toBeHidden();
    expect((await marks()).strokes).toHaveLength(0);
    await page.unroute('**/admin/assignments/**');
    await bar.getByRole('button', { name: 'Try again' }).click();
    await saved(page);
    expect((await marks()).strokes).toHaveLength(1);
    // Leaving anyway gives up only what wasn't saved.
    await page.route('**/admin/assignments/**', (r) => (r.request().method() === 'POST' ? r.abort() : r.fallback()));
    await pen(page, [[0.2, 0.7], [0.6, 0.7]]);
    await expect(drawn(page, 'pen')).toHaveCount(2);
    await button(page, 'Done').click();
    await ask.getByRole('button', { name: 'Leave anyway' }).click();
    await expect(view(page)).toBeHidden();
    await page.unroute('**/admin/assignments/**');
    await main(page).getByRole('button', { name: 'Check', exact: true }).click();
    await expect(drawn(page, 'pen')).toHaveCount(1);
    expect((await marks()).strokes).toHaveLength(1);
  });
});

test.describe('a tablet on its side', () => {
  test.use({ viewport: SIDEWAYS, hasTouch: true });

  test('the tools and the grading panel are at the sides; she marks, gives 2 stars, 8 out of 10 and a note, and the row changes at once', async ({ page, as, db }) => {
    const { assignment, submission, marks } = await handIn(db);
    await as('vienne');
    await page.goto(`/admin/assignments/${assignment.id}`);
    await expect(main(page).getByText('Photos to check')).toBeVisible();
    await open(page, assignment.id);
    await fits(page);
    const stage = await box(canvas(page));
    const bar = await box(page.getByRole('toolbar'));
    const panel = await box(view(page).getByRole('region', { name: 'Grading' }));
    expect(bar.height).toBeGreaterThan(bar.width * 3);
    expect(stage.x + stage.width - bar.x - bar.width).toBeLessThan(20);
    expect(Math.round(panel.x + panel.width)).toBe(SIDEWAYS.width);
    expect(panel.height).toBeGreaterThan(600);
    await expect(view(page).getByRole('button', { name: /grading sheet/ })).toHaveCount(0);
    // To the other side, and it stays there.
    await button(page, 'Move the toolbar to the left').click();
    expect((await box(page.getByRole('toolbar'))).x - stage.x).toBeLessThan(20);

    await pen(page, LINE);
    await view(page).getByRole('radio', { name: '2 stars' }).click();
    await view(page).getByLabel('Score').fill('8');
    await view(page).getByLabel('Out of').fill('10');
    await view(page).getByLabel('Note for the family (optional)').fill('Neat work.');
    await saved(page);
    // Everything the page asks for after the grade itself comes back late.
    let posts = 0;
    await page.route('**/admin/assignments/**', async (r) => {
      if (r.request().method() === 'POST' && ++posts > 1) await new Promise((ok) => setTimeout(ok, 1500));
      await r.fallback();
    });
    await button(page, 'Save').click();
    await expect(view(page)).toBeHidden();
    expect(await main(page).getByRole('button', { name: 'Check', exact: true }).count()).toBe(0);
    expect(await main(page).getByRole('button', { name: 'Photos', exact: true }).count()).toBe(1);
    expect(await main(page).getByText('8/10').count()).toBe(1);
    expect(await main(page).getByText('Photos to check').count()).toBe(0);
    await expectToast(page, 'Checked');
    expect(await db.submission.findUniqueOrThrow({ where: { id: submission.id } })).toMatchObject({ status: 'GRADED', stars: 2, score: 8, maxScore: 10, feedback: 'Neat work.' });
    expect((await marks()).strokes).toHaveLength(1);
    // Opened again before the refresh lands, her marks are there.
    await main(page).getByRole('button', { name: 'Photos', exact: true }).click();
    await expect(drawn(page, 'pen')).toHaveCount(1);
    await expect(view(page).getByRole('radio', { name: '2 stars' })).toBeChecked();
    await page.unrouteAll({ behavior: 'wait' });
  });
});

test('a mouse draws and saves on a desktop', async ({ page, as, db }) => {
  const { assignment, marks } = await handIn(db);
  await as('vienne');
  await open(page, assignment.id);
  await fits(page);
  const [a, b] = [await spot(page, [0.2, 0.3]), await spot(page, [0.6, 0.5])];
  await page.mouse.move(a.x, a.y);
  await page.mouse.down();
  await page.mouse.move(b.x, b.y, { steps: 8 });
  await page.mouse.up();
  await expect.poll(async () => (await marks()).strokes.length, { timeout: 3000 }).toBe(1);
  await saved(page);
  await page.keyboard.press('Escape');
  await expect(view(page)).toBeHidden();
});

test.describe('a phone', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });

  test('opens with the grading up, marks and saves, and the tools leave the page’s top-left corner clear', async ({ page, as, db }) => {
    const { assignment, marks } = await handIn(db);
    await as('vienne');
    await open(page, assignment.id);
    await expect(view(page).getByRole('radiogroup', { name: 'Stars' })).toBeVisible();
    await fits(page);
    await button(page, 'Lower the grading sheet').click();
    for (const move of ['Move the toolbar to the left', 'Move the toolbar to the right']) {
      const bar = await box(page.getByRole('toolbar'));
      expect(bar.y).toBeGreaterThan((await spot(page, [0, 0])).y + 60);
      await button(page, move).click();
    }
    await drag(page, [0.2, 0.3], [0.7, 0.5]);
    await expect.poll(async () => (await marks()).strokes.length, { timeout: 3000 }).toBe(1);
    await saved(page);
    await button(page, 'Done').click();
    await expect(view(page)).toBeHidden();
  });
});
