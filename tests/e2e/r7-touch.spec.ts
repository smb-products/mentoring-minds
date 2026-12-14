import type { Browser, Locator, Page } from '@playwright/test';
import { DEMO_PASSWORD } from '../../prisma/data';
import { expect, freshData, openAs, test, watchErrors } from './support/fixtures';
import { chooseChild, main, openAlerts } from './support/ui';

/**
 * R7 (P-ui T3, T6, T7): touch and tablet. 768 wide is always the tablet (the sidebar) for every role and page;
 * on a touch screen the small buttons are 44px tall while a mouse keeps today's sizes; the alerts list and the
 * answer sheet's scroll areas don't drag the page behind them. (T1, the hover rules, is tests/r7-touch.test.ts.)
 */
freshData();

const PORTRAIT = { width: 768, height: 1024 };
const IPAD_AIR = { width: 820, height: 1180 };

const sidebar = (page: Page) => page.getByRole('complementary', { name: 'Main navigation' });
const phoneNav = (page: Page) => page.getByRole('navigation', { name: 'Main navigation' });

async function expectTablet(page: Page, path: string, heading: string | RegExp) {
  await page.goto(path);
  await expect(main(page).getByRole('heading', { name: heading }).first(), path).toBeVisible();
  await expect(sidebar(page), `${path}: the sidebar at 768`).toBeVisible();
  await expect(phoneNav(page), `${path}: no phone nav at 768`).toHaveCount(0);
  // Still the tablet once the page has settled (a late resize used to flip it to the phone layout).
  await page.waitForTimeout(300);
  await expect(sidebar(page), path).toBeVisible();
  await expect(phoneNav(page), path).toHaveCount(0);
}

/** A button's height in CSS px (Vienne's Large text size zooms the app, so the box on screen is 1.125× this). */
async function height(locator: Locator) {
  await expect(locator).toBeVisible();
  return locator.evaluate((el) => Number.parseFloat(getComputedStyle(el).height));
}

const overscrollY = (locator: Locator) => locator.evaluate((el) => getComputedStyle(el).overscrollBehaviorY);

async function signInChild(browser: Browser, username: string) {
  const context = await browser.newContext({ viewport: PORTRAIT, timezoneId: 'America/New_York', locale: 'en-US' });
  const page = await context.newPage();
  const errors = watchErrors(page);
  await page.goto('/sign-in');
  await page.getByLabel('Email or username').fill(username);
  await page.getByLabel('Password').fill(DEMO_PASSWORD);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await page.waitForURL('**/student/home');
  return { page, errors, close: () => context.close() };
}

test('at 768×1024 Vienne, Ana and a child signed in on their own all get the sidebar, on every page', async ({ page, as, browser, db }) => {
  await page.setViewportSize(PORTRAIT);
  await as('vienne');
  await expectTablet(page, '/admin/today', /.+/);
  await expectTablet(page, '/admin/families', /.+/);

  const ana = await openAs(browser, 'ana', { viewport: PORTRAIT });
  await expectTablet(ana.page, '/parent/home', /.+/);
  expect(ana.errors).toEqual([]);
  await ana.close();

  // Mateo's own sign-in, made by Vienne (here, straight in the database).
  const { passwordHash } = await db.user.findUniqueOrThrow({ where: { id: 'u_ana' } });
  const login = await db.user.create({ data: { name: 'Mateo Mendoza', username: 'mateo.r7', passwordHash, role: 'STUDENT', status: 'ACTIVE' } });
  await db.student.update({ where: { id: 's_mateo' }, data: { loginId: login.id } });
  const kid = await signInChild(browser, 'mateo.r7');
  await expectTablet(kid.page, '/student/home', /.+/);
  expect(kid.errors).toEqual([]);
  await kid.close();
});

test('on a touch screen the small buttons are 44px tall; a mouse keeps today’s sizes', async ({ browser, page, as }) => {
  const touch = await openAs(browser, 'vienne', { viewport: IPAD_AIR, hasTouch: true, isMobile: true });
  await touch.page.goto('/admin/families');
  expect(await height(main(touch.page).getByRole('button', { name: 'Message' }).first()), 'a sm Button by touch').toBeGreaterThanOrEqual(44);
  await touch.page.goto('/admin/schedule');
  expect(await height(main(touch.page).getByRole('button', { name: 'Previous week' })), 'an IconButton by touch').toBeGreaterThanOrEqual(44);
  expect(touch.errors).toEqual([]);
  await touch.close();

  // A mouse at 1280: today's compact sizes (sm h-8, IconButton size-9: 2rem and 2.25rem on the 15px root).
  await as('vienne');
  await page.goto('/admin/families');
  expect(await height(main(page).getByRole('button', { name: 'Message' }).first()), 'a sm Button with a mouse').toBe(30);
  await page.goto('/admin/schedule');
  expect(await height(main(page).getByRole('button', { name: 'Previous week' })), 'an IconButton with a mouse').toBe(33.75);
});

test('the alerts list and the answer sheet’s lists don’t drag the page behind them', async ({ browser }) => {
  // Vienne's alerts (the demo has several).
  const vienne = await openAs(browser, 'vienne', { viewport: IPAD_AIR, hasTouch: true, isMobile: true });
  await vienne.page.goto('/admin/today');
  const alerts = await openAlerts(vienne.page);
  await expect(alerts.locator('ul').first()).toBeVisible();
  expect(await overscrollY(alerts.locator('ul').first()), 'the alerts list').toBe('contain');
  expect(vienne.errors).toEqual([]);
  await vienne.close();

  // Lucia's Test 1, #21–40 (demo data, not started), on Ana's tablet.
  const ana = await openAs(browser, 'ana', { viewport: IPAD_AIR, hasTouch: true, isMobile: true });
  const { page } = ana;
  await page.goto('/parent/learning');
  await chooseChild(page, 'Lucia');
  await main(page).getByText('Test 1, #21–40').click();
  await page.getByRole('button', { name: 'Fill in answers' }).click();
  const sheet = page.getByRole('dialog', { name: /answer sheet/ });
  await expect(sheet.getByRole('heading', { name: 'Question 21' })).toBeVisible();
  const scroller = sheet.locator('.overflow-y-auto');
  await expect(scroller).toHaveCount(1);
  expect(await overscrollY(scroller), 'the question').toBe('contain');
  // Skip to the last question, then the check-your-answers list.
  for (let n = 21; n < 40; n++) await sheet.getByRole('button', { name: 'Skip for now' }).click();
  await sheet.getByRole('button', { name: 'Check my answers' }).click();
  await expect(sheet.getByRole('heading', { name: /still empty/ })).toBeVisible();
  await expect(scroller).toHaveCount(1);
  expect(await overscrollY(scroller), 'the check-your-answers list').toBe('contain');
  expect(ana.errors).toEqual([]);
  await ana.close();
});
