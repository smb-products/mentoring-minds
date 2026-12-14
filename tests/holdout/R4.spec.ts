/**
 * R4 holdouts: the four places broken on Vienne's phone, on the other records and on a real iPhone's visible
 * height (Safari leaves 390×664 of the screen), not only the tall 390×844 the ticket's spec uses.
 */
import type { Locator, Page } from '@playwright/test';
import { expect, freshData, test } from '../e2e/support/fixtures';
import { main } from '../e2e/support/ui';

freshData();

async function settle(page: Page, url: string) {
  await page.goto(url);
  await expect(page.locator('[aria-busy="true"]')).toHaveCount(0, { timeout: 15_000 });
  await page.waitForLoadState('networkidle');
  await expect(main(page).getByRole('heading', { level: 1 })).toBeVisible();
}

/** The page itself, not the scrollers inside it (the Type options may scroll sideways in their own card). */
const sideways = (page: Page) =>
  page.evaluate(() => {
    let scroller = document.querySelector('h1')?.parentElement ?? null;
    while (scroller && getComputedStyle(scroller).overflowY !== 'auto') scroller = scroller.parentElement;
    return [document.documentElement, document.body, scroller].some((el) => !!el && el.scrollWidth > el.clientWidth);
  });

const lines = (l: Locator) =>
  l.evaluate((el) => {
    const range = document.createRange();
    range.selectNodeContents(el);
    return new Set([...range.getClientRects()].filter((r) => r.width > 0).map((r) => Math.round(r.top))).size;
  });

test('every Resource page and Assignment page fits Vienne’s phone at Large text', async ({ page, as, db }) => {
  test.setTimeout(120_000);
  await db.user.update({ where: { id: 'u_admin' }, data: { textSize: 'LARGE' } });
  await page.setViewportSize({ width: 390, height: 664 });
  await as('vienne');

  for (const r of await db.resource.findMany({ where: { deletedAt: null } })) {
    await settle(page, `/admin/content/${r.id}`);
    expect(await sideways(page), `resource "${r.title}" scrolls sideways`).toBe(false);
  }

  const assignments = await db.assignment.findMany({ include: { submissions: { include: { student: true } } } });
  for (const a of assignments.filter((x) => x.submissions.length)) {
    await settle(page, `/admin/assignments/${a.id}`);
    expect(await sideways(page), `assignment "${a.title}" scrolls sideways`).toBe(false);
    for (const s of a.submissions) {
      const name = main(page).getByText(`${s.student.firstName} ${s.student.lastName}`, { exact: true });
      if (await name.count()) expect(await lines(name.first()), `${s.student.firstName} wraps on "${a.title}"`).toBe(1);
    }
  }
});

test('a long reply typed on a shorter phone (390×750, XLARGE) stays above the navigation, Send too', async ({ page, as, db }) => {
  await db.user.update({ where: { id: 'u_admin' }, data: { textSize: 'XLARGE' } });
  const conversation = await db.conversation.findFirstOrThrow({ where: { parentId: 'u_ana' } });
  await page.setViewportSize({ width: 390, height: 750 });
  await as('vienne');
  await settle(page, `/admin/messages/${conversation.id}`);
  await page.getByRole('textbox', { name: 'Message' }).fill('Please bring the book on Monday.\n'.repeat(12));

  const nav = (await page.getByRole('navigation', { name: 'Main navigation' }).boundingBox())!;
  for (const el of [page.getByRole('textbox', { name: 'Message' }), page.getByRole('button', { name: 'Send' })]) {
    const b = (await el.boundingBox())!;
    expect(b.y + b.height).toBeLessThanOrEqual(nav.y + 1);
  }
});

for (const size of ['NORMAL', 'LARGE', 'XLARGE'] as const) {
  test(`on an iPhone-sized screen (390×664) Vienne’s reply box and Send sit above the bottom navigation (${size})`, async ({ page, as, db }) => {
    await db.user.update({ where: { id: 'u_admin' }, data: { textSize: size } });
    const conversation = await db.conversation.findFirstOrThrow({ where: { parentId: 'u_ana' } });
    await page.setViewportSize({ width: 390, height: 664 });
    await as('vienne');
    await settle(page, `/admin/messages/${conversation.id}`);

    const nav = (await page.getByRole('navigation', { name: 'Main navigation' }).boundingBox())!;
    for (const el of [page.getByRole('textbox', { name: 'Message' }), page.getByRole('button', { name: 'Send' })]) {
      const b = (await el.boundingBox())!;
      expect(Math.round(b.y + b.height), `bottom of ${await el.evaluate((e) => e.tagName)} against the navigation's top ${Math.round(nav.y)}`).toBeLessThanOrEqual(Math.round(nav.y) + 1);
    }
  });
}
