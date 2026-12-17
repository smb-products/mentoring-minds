import { mkdir, readFile, writeFile } from 'node:fs/promises';
import type { Page } from '@playwright/test';
import type { Marks } from '@/lib/markup';
import type { e2eDb } from './support/db';
import { expect, requires, test } from './support/fixtures';
import { main } from './support/ui';

/** S59: in Vienne's check view, every page she moves to opens whole (1x), loaded or not, however far she had zoomed. */
requires('assignments');

type Db = ReturnType<typeof e2eDb>;
type At = [number, number];

/** A family of its own, one child, and a handed-in photo homework with 3 photos. */
async function handIn(db: Db) {
  const tag = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  const parent = await db.user.create({ data: { email: `s59-${tag}@example.com`, name: 'Rosa Benitez', role: 'PARENT', status: 'ACTIVE', emailVerified: new Date() } });
  const child = await db.student.create({ data: { parentId: parent.id, firstName: 'Pablo', lastName: 'Benitez', grade: 4, schoolYear: '2026–27', subjects: { create: [{ subjectId: 'sub_math' }] } } });
  const bytes = await readFile('tests/e2e/files/page.png');
  await mkdir('uploads/files', { recursive: true });
  const ids: string[] = [];
  for (const n of [1, 2, 3]) {
    const storageKey = `files/s59_${tag}_${n}`;
    await writeFile(`uploads/${storageKey}`, bytes);
    ids.push((await db.fileAsset.create({ data: { storageKey, filename: `page-${n}.png`, mimeType: 'image/png', sizeBytes: bytes.length, uploadedById: parent.id, uploadedAt: new Date() } })).id);
  }
  const assignment = await db.assignment.create({ data: { title: `Page 12 ${tag}`, kind: 'PHOTO', subjectId: 'sub_math', pages: [{ fileId: 'fa_hundred' }], dueAt: new Date(Date.now() + 3 * 86_400_000) } });
  const submission = await db.submission.create({
    data: { assignmentId: assignment.id, studentId: child.id, status: 'SUBMITTED', submittedAt: new Date(), submittedById: parent.id, photos: ids.map((fileId, i) => ({ number: i + 1, fileId })) },
  });
  const strokes = async (n: number) => ((await db.photoMarkup.findFirst({ where: { submissionId: submission.id, fileId: ids[n - 1], page: 1 } }))?.marks as Marks | undefined)?.strokes.length ?? 0;
  return { assignment, ids, strokes };
}

const view = (page: Page) => page.getByRole('dialog', { name: 'Check Pablo’s work' });
const canvas = (page: Page) => page.locator('[data-annotation-canvas]');
const button = (page: Page, name: string) => view(page).getByRole('button', { name, exact: true });
const drawn = (page: Page) => canvas(page).locator('[data-mark]');
const ready = (page: Page, id: string) => expect(page.locator(`[data-page="${id}:1"][data-ready]`)).toBeVisible();

async function open(page: Page, assignmentId: string, first: string) {
  await page.goto(`/admin/assignments/${assignmentId}`);
  await main(page).getByRole('button', { name: 'Check', exact: true }).click();
  await ready(page, first);
}

/** Holds a photo's image back until the returned function is called. */
async function hold(page: Page, id: string) {
  let release = () => {};
  const held = new Promise<void>((ok) => (release = ok));
  await page.route(`**/api/files/${id}**`, async (r) => {
    await held;
    await r.fallback();
  });
  return () => release();
}

/** A spot on the page (0–1) in screen px. */
async function spot(page: Page, [x, y]: At): Promise<At> {
  const b = (await page.locator('[data-page]').boundingBox())!;
  return [b.x + x * b.width, b.y + y * b.height];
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
const drag = async (page: Page, from: At, to: At) => fingers(page, [[await spot(page, from), await spot(page, to)]]);

async function pinch(page: Page) {
  const [x, y] = await spot(page, [0.5, 0.5]);
  await fingers(page, [[[x - 40, y], [x - 130, y]], [[x + 40, y], [x + 130, y]]]);
  expect(Number(await canvas(page).getAttribute('data-zoom'))).toBeGreaterThan(2);
}

/** An Apple Pencil's line. */
async function pen(page: Page, points: At[]) {
  const at = await Promise.all(points.map((p) => spot(page, p)));
  const send = (type: string, [clientX, clientY]: At, pressure: number) =>
    canvas(page).dispatchEvent(type, { pointerId: 7, pointerType: 'pen', isPrimary: true, button: 0, buttons: pressure ? 1 : 0, clientX, clientY, pressure });
  await send('pointerdown', at[0], 0.3);
  for (const p of at.slice(1)) await send('pointermove', p, 0.5);
  await send('pointerup', at.at(-1)!, 0);
}

/** The page is loaded, at 1x, and all of it is inside the stage. */
async function whole(page: Page, id: string) {
  await ready(page, id);
  await expect(canvas(page)).toHaveAttribute('data-zoom', '1.00');
  const stage = (await canvas(page).boundingBox())!;
  const b = (await page.locator('[data-page]').boundingBox())!;
  expect(b.x).toBeGreaterThanOrEqual(stage.x);
  expect(b.y).toBeGreaterThanOrEqual(stage.y);
  expect(b.x + b.width).toBeLessThanOrEqual(stage.x + stage.width + 1);
  expect(b.y + b.height).toBeLessThanOrEqual(stage.y + stage.height + 1);
}

/** The page opened while its image is held back: 1x at once, and still 1x once it loads. */
async function opensWhole(page: Page, id: string, release: () => void) {
  await expect(page.locator(`[data-page="${id}:1"]`)).toHaveCount(1);
  await expect(canvas(page).getByText('Opening the page…')).toBeVisible();
  await expect(canvas(page)).toHaveAttribute('data-zoom', '1.00');
  release();
  await whole(page, id);
}

for (const viewport of [{ width: 820, height: 1180 }, { width: 1180, height: 820 }]) {
  test.describe(`${viewport.width}×${viewport.height}`, () => {
    test.use({ viewport, hasTouch: true });

    test('after a pinch, Next and a page in the strip open whole before and after they load, and page 1 keeps its mark', async ({ page, as, db }) => {
      const { assignment, ids, strokes } = await handIn(db);
      await as('vienne');
      const [release2, release3] = [await hold(page, ids[1]), await hold(page, ids[2])];
      await open(page, assignment.id, ids[0]);
      await drag(page, [0.2, 0.3], [0.6, 0.4]);
      await expect(drawn(page)).toHaveCount(1);

      await pinch(page);
      await button(page, 'Next page').click();
      await opensWhole(page, ids[1], release2);
      await expect(drawn(page)).toHaveCount(0);

      // Back to a page that has loaded before: whole, with its mark, its undo and its dot.
      await pinch(page);
      await button(page, 'Previous page').click();
      await whole(page, ids[0]);
      await expect(drawn(page)).toHaveCount(1);
      await expect(page.getByRole('toolbar').getByRole('button', { name: 'Undo', exact: true })).toBeEnabled();
      await expect(page.getByRole('toolbar').getByRole('status')).toHaveText('Saved');
      await expect(button(page, 'Page 1, marked')).toBeVisible();
      expect(await strokes(1)).toBe(1);

      await pinch(page);
      await button(page, 'Page 3').click();
      await opensWhole(page, ids[2], release3);
      await expect(drawn(page)).toHaveCount(0);
      expect([await strokes(2), await strokes(3)]).toEqual([0, 0]);
      await page.unrouteAll({ behavior: 'wait' });
    });

    test('after a pinch, Back opens a page that hasn’t loaded whole too', async ({ page, as, db }) => {
      const { assignment, ids } = await handIn(db);
      await as('vienne');
      const release = await hold(page, ids[1]);
      await open(page, assignment.id, ids[0]);
      await button(page, 'Page 3').click();
      await ready(page, ids[2]);
      await pinch(page);
      await button(page, 'Previous page').click();
      await opensWhole(page, ids[1], release);
      await page.unrouteAll({ behavior: 'wait' });
    });

    test('once her pen is out, a palm on the next page still draws nothing', async ({ page, as, db }) => {
      const { assignment, ids, strokes } = await handIn(db);
      await as('vienne');
      await open(page, assignment.id, ids[0]);
      await pen(page, [[0.2, 0.3], [0.4, 0.35], [0.6, 0.3]]);
      await expect(drawn(page)).toHaveCount(1);
      await pinch(page);
      await button(page, 'Next page').click();
      await whole(page, ids[1]);
      await drag(page, [0.2, 0.6], [0.6, 0.7]);
      await expect(drawn(page)).toHaveCount(0);
      await pen(page, [[0.2, 0.3], [0.4, 0.35], [0.6, 0.3]]);
      await expect(drawn(page)).toHaveCount(1);
      await expect.poll(() => strokes(2)).toBe(1);
      expect(await strokes(1)).toBe(1);
    });
  });
}
