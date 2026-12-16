/**
 * R7 holdouts: tablet at the Largest text size (the ticket's spec uses the demo's sizes), a preview parent,
 * phones staying phones, and the extra-small buttons by touch.
 */
import type { Page } from '@playwright/test';
import { expect, freshData, openAs, test } from '../e2e/support/fixtures';
import { main, waitingForApproval } from '../e2e/support/ui';

freshData();

const sidebar = (page: Page) => page.getByRole('complementary', { name: 'Main navigation' });
// R11: below 768 the phone's navigation is the 'Open menu' button (the sidebar slides in from it).
const phoneNav = (page: Page) => page.getByRole('button', { name: 'Open menu' });

async function settle(page: Page, url: string) {
  await page.goto(url);
  await expect(page.locator('[aria-busy="true"]')).toHaveCount(0, { timeout: 15_000 });
  await page.waitForLoadState('networkidle');
  await expect(main(page).getByRole('heading', { level: 1 })).toBeVisible();
}

const sideways = (page: Page) =>
  page.evaluate(() => {
    let scroller = document.querySelector('h1')?.parentElement ?? null;
    while (scroller && getComputedStyle(scroller).overflowY !== 'auto') scroller = scroller.parentElement;
    return [document.documentElement, document.body, scroller].some((el) => !!el && el.scrollWidth > el.clientWidth);
  });

const PAGES = {
  vienne: ['/admin/today', '/admin/families', '/admin/families/u_ana', '/admin/schedule', '/admin/settings'],
  ana: ['/parent/home', '/parent/learning', '/parent/sessions', '/parent/progress'],
  tom: ['/parent/home'],
} as const;

test('at 768 and 1024 wide with Largest text: the sidebar and nothing sideways; below 768 still the phone', async ({ browser, db }) => {
  test.setTimeout(180_000);
  await db.user.updateMany({ where: { id: { in: ['u_admin', 'u_ana', 'u_tom'] } }, data: { textSize: 'XLARGE' } });
  await waitingForApproval(db); // with no child he'd get the full-screen Add your child step, not the app
  const broken: string[] = [];
  for (const who of ['vienne', 'ana', 'tom'] as const) {
    const s = await openAs(browser, who, { viewport: { width: 768, height: 1024 } });
    for (const width of [768, 1024, 767]) {
      await s.page.setViewportSize({ width, height: 1024 });
      for (const url of PAGES[who]) {
        await settle(s.page, url);
        const nav = width >= 768 ? sidebar(s.page) : phoneNav(s.page);
        const none = width >= 768 ? phoneNav(s.page) : sidebar(s.page);
        await expect(nav, `${who} ${url} at ${width}`).toBeVisible();
        await expect(none, `${who} ${url} at ${width}`).toHaveCount(0);
        if (await sideways(s.page)) broken.push(`${who} ${url} at ${width}`);
      }
    }
    expect(s.errors).toEqual([]);
    await s.close();
  }
  expect(broken, 'pages that scroll sideways').toEqual([]);
});

for (const [width, height] of [[390, 844], [1180, 820]]) {
  test(`by touch at ${width} wide the extra-small buttons on a family page are 44px tall`, async ({ browser }) => {
    const s = await openAs(browser, 'vienne', { viewport: { width, height }, hasTouch: true, isMobile: true });
    await settle(s.page, '/admin/families/u_ana');
    for (const name of [/^Edit Mateo/, /^Delete Mateo/, /^New report/]) {
      const b = main(s.page).getByRole('button', { name }).first();
      await expect(b).toBeVisible();
      expect(await b.evaluate((el) => parseFloat(getComputedStyle(el).height)), String(name)).toBeGreaterThanOrEqual(44);
    }
    expect(s.errors).toEqual([]);
    await s.close();
  });
}
