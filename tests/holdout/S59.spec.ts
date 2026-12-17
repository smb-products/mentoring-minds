import type { Page } from '@playwright/test';
import { expect, freshData, openAs, test } from '../e2e/support/fixtures';
import type { e2eDb } from '../e2e/support/db';
import { main } from '../e2e/support/ui';

/** S59 holdouts: a trackpad's zoom doesn't follow her to the next page, and her mark stays that family's alone. */
freshData();

type Db = ReturnType<typeof e2eDb>;

/** Neither page is one Grace's family has in the demo data (fa_lucia_work is also Noah's). */
async function handedIn(db: Db) {
  const a = await db.assignment.create({ data: { title: 'S59 holdout', kind: 'PHOTO', subjectId: 'sub_math', pages: [{ fileId: 'fa_hundred' }] } });
  const sub = await db.submission.create({
    data: { assignmentId: a.id, studentId: 's_mateo', status: 'SUBMITTED', submittedAt: new Date(), submittedById: 'u_ana', photos: [{ number: 1, fileId: 'fa_lucia_work' }, { number: 2, fileId: 'fa_arjun_work' }] },
  });
  return { a, sub };
}

const canvas = (page: Page) => page.locator('[data-annotation-canvas]');
const ready = (page: Page, id: string) => expect(page.locator(`[data-page="${id}:1"][data-ready]`)).toBeVisible();

/** A trackpad's pinch, then a two-finger scroll: zoomed in and moved off the middle. */
async function zoomAndMove(page: Page) {
  const b = (await canvas(page).boundingBox())!;
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
  await page.keyboard.down('Control');
  await page.mouse.wheel(0, -600);
  await page.keyboard.up('Control');
  await expect.poll(async () => Number(await canvas(page).getAttribute('data-zoom'))).toBeGreaterThan(2);
  await page.mouse.wheel(300, 300);
}

async function stroke(page: Page) {
  const b = (await page.locator('[data-page][data-ready]').boundingBox())!;
  await page.mouse.move(b.x + b.width * 0.2, b.y + b.height * 0.3);
  await page.mouse.down();
  await page.mouse.move(b.x + b.width * 0.6, b.y + b.height * 0.4, { steps: 6 });
  await page.mouse.up();
}

test('a trackpad zoom doesn’t follow to a page still loading; its mark stays on that page and that family', async ({ page, as, db, browser }) => {
  const { a, sub } = await handedIn(db);
  await as('vienne');
  let release = () => {};
  const held = new Promise<void>((ok) => (release = ok));
  await page.route('**/api/files/fa_arjun_work**', async (r) => {
    await held;
    await r.fallback();
  });
  await page.goto(`/admin/assignments/${a.id}`);
  await main(page).getByRole('button', { name: 'Check', exact: true }).click();
  await ready(page, 'fa_lucia_work');
  await zoomAndMove(page);
  const view = page.getByRole('dialog', { name: 'Check Mateo’s work' });
  await view.getByRole('button', { name: 'Page 2', exact: true }).click();
  await expect(canvas(page)).toHaveAttribute('data-zoom', '1.00');
  release();
  await ready(page, 'fa_arjun_work');
  await expect(canvas(page)).toHaveAttribute('data-zoom', '1.00');
  const stage = (await canvas(page).boundingBox())!;
  const sheet = (await page.locator('[data-page]').boundingBox())!;
  expect(sheet.x).toBeGreaterThanOrEqual(stage.x);
  expect(sheet.y).toBeGreaterThanOrEqual(stage.y);
  expect(sheet.x + sheet.width).toBeLessThanOrEqual(stage.x + stage.width + 1);
  expect(sheet.y + sheet.height).toBeLessThanOrEqual(stage.y + stage.height + 1);

  await stroke(page);
  await view.getByRole('button', { name: 'Done' }).click();
  await expect(view).toBeHidden();
  expect((await db.photoMarkup.findMany({ where: { submissionId: sub.id } })).map((m) => m.fileId)).toEqual(['fa_arjun_work']);

  const grace = await openAs(browser, 'grace');
  await grace.page.goto(`/parent/learning/${sub.id}`);
  await expect(main(grace.page).getByText('We couldn’t find that assignment. It may have been removed.')).toBeVisible();
  await expect(grace.page.locator('[data-mark], img[src*="fa_arjun_work"]')).toHaveCount(0);
  expect((await grace.page.request.get('/api/files/fa_arjun_work')).ok()).toBe(false);
  await grace.close();

  const out = await browser.newContext();
  const res = await out.request.get('/api/files/fa_arjun_work');
  expect(res.ok() && (res.headers()['content-type'] ?? '').startsWith('image/')).toBe(false);
  await out.close();
});
