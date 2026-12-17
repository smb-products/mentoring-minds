import type { Page } from '@playwright/test';
import { expect, freshData, openAs, test } from '../e2e/support/fixtures';
import type { e2eDb } from '../e2e/support/db';
import { main } from '../e2e/support/ui';

/** S60 holdouts: the page she's already on goes back to whole, and a page that fails to open doesn't keep the zoom. */
freshData();

type Db = ReturnType<typeof e2eDb>;

/** Neither page is one Grace's family has in the demo data. */
async function handedIn(db: Db) {
  const a = await db.assignment.create({ data: { title: 'S60 holdout', kind: 'PHOTO', subjectId: 'sub_math', pages: [{ fileId: 'fa_hundred' }] } });
  const sub = await db.submission.create({
    data: { assignmentId: a.id, studentId: 's_mateo', status: 'SUBMITTED', submittedAt: new Date(), submittedById: 'u_ana', photos: [{ number: 1, fileId: 'fa_lucia_work' }, { number: 2, fileId: 'fa_arjun_work' }] },
  });
  return { a, sub };
}

const canvas = (page: Page) => page.locator('[data-annotation-canvas]');
const ready = (page: Page, id: string) => expect(page.locator(`[data-page="${id}:1"][data-ready]`)).toBeVisible();

async function zoomIn(page: Page) {
  const b = (await canvas(page).boundingBox())!;
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
  await page.keyboard.down('Control');
  await page.mouse.wheel(0, -600);
  await page.keyboard.up('Control');
  await expect.poll(async () => Number(await canvas(page).getAttribute('data-zoom'))).toBeGreaterThan(2);
  await page.mouse.wheel(300, 300);
}

async function whole(page: Page) {
  await expect(canvas(page)).toHaveAttribute('data-zoom', '1.00');
  // With less motion every element still has a 1ms transition, so this waits for the page to settle.
  await expect(async () => {
    const stage = (await canvas(page).boundingBox())!;
    const sheet = (await page.locator('[data-page]').boundingBox())!;
    expect(sheet.x).toBeGreaterThanOrEqual(stage.x);
    expect(sheet.y).toBeGreaterThanOrEqual(stage.y);
    expect(sheet.x + sheet.width).toBeLessThanOrEqual(stage.x + stage.width + 1);
    expect(sheet.y + sheet.height).toBeLessThanOrEqual(stage.y + stage.height + 1);
  }).toPass({ timeout: 4_000 });
}

async function stroke(page: Page) {
  const b = (await page.locator('[data-page][data-ready]').boundingBox())!;
  await page.mouse.move(b.x + b.width * 0.2, b.y + b.height * 0.3);
  await page.mouse.down();
  await page.mouse.move(b.x + b.width * 0.6, b.y + b.height * 0.4, { steps: 6 });
  await page.mouse.up();
}

test('tapping the open page’s own thumbnail shows all of it again and keeps its mark', async ({ page, as, db }) => {
  const { a, sub } = await handedIn(db);
  await as('vienne');
  await page.goto(`/admin/assignments/${a.id}`);
  await main(page).getByRole('button', { name: 'Check', exact: true }).click();
  await ready(page, 'fa_lucia_work');
  await stroke(page);
  const view = page.getByRole('dialog', { name: 'Check Mateo’s work' });
  await expect(view.getByRole('button', { name: 'Page 1, marked' })).toBeVisible();
  for (let i = 0; i < 2; i++) {
    await zoomIn(page);
    await view.getByRole('button', { name: 'Page 1, marked' }).click();
    await whole(page);
    await expect(canvas(page).locator('[data-mark]')).toHaveCount(1);
  }
  await view.getByRole('button', { name: 'Done' }).click();
  await expect(view).toBeHidden();
  expect((await db.photoMarkup.findMany({ where: { submissionId: sub.id } })).map((m) => m.fileId)).toEqual(['fa_lucia_work']);
});

test.describe('a page that fails to open', () => {
  test('doesn’t keep the zoom, takes no mark, and the page before comes back whole', async ({ browser, db }) => {
    const { a, sub } = await handedIn(db);
    // Its own window: the failed image is the point, so its console line isn't a fault.
    const vienne = await openAs(browser, 'vienne', { viewport: { width: 1180, height: 820 } });
    const page = vienne.page;
    await page.route('**/api/files/fa_arjun_work**', (r) => r.abort());
    await page.goto(`/admin/assignments/${a.id}`);
    await main(page).getByRole('button', { name: 'Check', exact: true }).click();
    await ready(page, 'fa_lucia_work');
    await zoomIn(page);
    const view = page.getByRole('dialog', { name: 'Check Mateo’s work' });
    await view.getByRole('button', { name: 'Page 2', exact: true }).click();
    await expect(page.locator('[data-page="fa_lucia_work:1"]')).toHaveCount(0);
    await expect(canvas(page)).toHaveAttribute('data-zoom', '1.00');
    const b = (await canvas(page).boundingBox())!;
    await page.mouse.move(b.x + b.width * 0.3, b.y + b.height * 0.4);
    await page.mouse.down();
    await page.mouse.move(b.x + b.width * 0.6, b.y + b.height * 0.5, { steps: 6 });
    await page.mouse.up();
    await view.getByRole('button', { name: 'Previous page', exact: true }).click();
    await ready(page, 'fa_lucia_work');
    await whole(page);
    await expect(canvas(page).locator('[data-mark]')).toHaveCount(0);
    expect(await db.photoMarkup.findMany({ where: { submissionId: sub.id } })).toEqual([]);
    expect(vienne.errors.filter((e) => e.startsWith('page error'))).toEqual([]);
    await vienne.close();
  });
});
