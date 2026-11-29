import type { Page } from '@playwright/test';
import { expect, openAs, requires, test } from './support/fixtures';
import { expectToast, main, openAlerts } from './support/ui';

/**
 * S37: every text anyone sees, a family or the tutor herself, says 'Mrs. Elliott' and never her first name
 * (her own request, 2026-11-29). Reads each page's whole visible text, so new wording is caught too. Also the
 * landing hero's new headline and its in-person, online and $50 line, 'Welcome.' on Create account and the
 * Add your child step, and the FAST countdown's '1 day'.
 */
requires('families', 'invites', 'scheduling', 'dashboard', 'notifications', 'messages', 'assignments', 'reports', 'content', 'fast');

// Built from parts so this file doesn't name what it looks for (tests/s37-name.test.ts).
const FIRST = ['Vie', 'nne'].join('');
const TUTOR = 'Mrs. Elliott';
const HERO = 'Math tutoring that closes the gap and builds real confidence'; // S38's wording (lead edit)
const LINE = 'Learn in person and online · $50 an hour';

/** The page's whole visible text, once nothing is loading. */
async function visibleText(page: Page) {
  await expect(page.locator('[aria-busy="true"]')).toHaveCount(0, { timeout: 15_000 });
  await page.waitForLoadState('networkidle');
  return page.locator('body').innerText();
}

/** Opens `url` and checks its text: never her first name, and (when `named`) 'Mrs. Elliott' on it. */
async function check(page: Page, url: string | null, named = true) {
  if (url) await page.goto(url);
  const text = await visibleText(page);
  expect(text, `${url ?? page.url()} never says her first name`).not.toContain(FIRST);
  if (named) expect(text, `${url ?? page.url()} names Mrs. Elliott`).toContain(TUTOR);
  await expect(page.getByText('This page couldn’t load')).toHaveCount(0);
  return text;
}

const noSidewaysScroll = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth);

test.describe('signed out', () => {
  test('the landing page, /privacy, /sign-in and Create account say Mrs. Elliott', async ({ page }) => {
    await check(page, '/');
    await check(page, '/privacy');
    await check(page, '/sign-in');
    await check(page, '/sign-in?mode=new');
  });

  test('the hero: the new headline with its highlight, See rates, and the in-person, online and $50 line', async ({ page }) => {
    await page.goto('/');
    const hero = page.locator('[data-hero]');
    const h1 = hero.getByRole('heading', { level: 1 });
    await expect(h1).toHaveAttribute('id', 'hero-title');
    await expect(h1).toHaveText(HERO);
    const mark = h1.locator('[data-highlight]');
    await expect(mark).toHaveText('real confidence');
    // The full stop is outside the highlight.
    expect(await h1.evaluate((el) => el.textContent!.trim().endsWith('confidence.'))).toBe(true);
    expect(await mark.evaluate((el) => el.textContent!.includes('.'))).toBe(false);

    // J3's first button (main): Get started opens account creation.
    await expect(hero.getByRole('link', { name: 'Get started' })).toHaveAttribute('href', '/sign-in?mode=new');
    const rates = hero.getByRole('link', { name: 'See rates', exact: true });
    await expect(rates).toHaveAttribute('href', '#rates');
    await expect(hero.getByRole('link', { name: /\$50/ })).toHaveCount(0);

    // The line sits below the buttons, at the bottom of the hero, on one line on a desktop.
    const line = hero.getByText(LINE, { exact: true });
    await expect(line).toBeVisible();
    const [l, r, panel] = [(await line.boundingBox())!, (await rates.boundingBox())!, (await hero.boundingBox())!];
    expect(l.y).toBeGreaterThan(r.y + r.height - 1);
    expect(panel.y + panel.height - (l.y + l.height)).toBeLessThan(120);
    const lineHeight = parseFloat(await line.evaluate((el) => getComputedStyle(el).lineHeight));
    expect(l.height).toBeLessThan(lineHeight * 1.5);
    // $50 once in the hero.
    expect(((await hero.innerText()).match(/\$50/g) ?? []).length).toBe(1);
    // The Rates section stays as it is.
    await expect(page.locator('section#rates')).toContainText('$50 per hour');
  });

  test('phone: the hero line may wrap, with no sideways scroll at 390px @phone', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/');
    await expect(page.locator('[data-hero]').getByText(LINE, { exact: true })).toBeVisible();
    expect(await noSidewaysScroll(page)).toBe(true);
  });

  test('the auth panel says Welcome back. only in Sign in mode', async ({ page }) => {
    const h1 = page.getByRole('heading', { level: 1 });
    await page.goto('/sign-in');
    await expect(h1).toHaveText('Welcome back. Your child’s math, all in one place.');
    await expect(h1.locator('span')).toHaveText('all in one place');
    await page.getByRole('button', { name: 'Create an account' }).click();
    await expect(h1).toHaveText('Welcome. Your child’s math, all in one place.');
    await expect(h1.locator('span')).toHaveText('all in one place');
    await page.getByRole('button', { name: 'Sign in', exact: true }).click();
    await expect(h1).toHaveText('Welcome back. Your child’s math, all in one place.');
    await page.goto('/sign-in?mode=new');
    await expect(h1).toHaveText('Welcome. Your child’s math, all in one place.');
  });
});

test('a new parent with no children: the Add your child step says Welcome. and Mrs. Elliott', async ({ page, db }) => {
  const email = `s37.${Date.now()}@example.com`;
  await page.goto('/sign-in?mode=new');
  await page.getByLabel('Your name').fill('Marta Ruiz');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password', { exact: true }).fill('family-password-1');
  await page.getByRole('button', { name: 'Create account' }).click();
  await page.waitForURL('**/parent/home');
  await expect(page.getByRole('heading', { name: 'Add your child' })).toBeVisible();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Welcome. Your child’s math, all in one place.');
  await check(page, null);
  expect(await db.user.count({ where: { email } })).toBe(1);
});

test('a parent’s pages, drawers and alerts never say her first name @phone', async ({ page, as, db }) => {
  await as('ana');
  const home = await check(page, '/parent/home');
  expect(home).not.toMatch(/Good (morning|afternoon|evening), Mrs\./);
  await check(page, '/parent/sessions');
  await check(page, '/parent/messages');
  await expect(page.getByRole('textbox', { name: 'Message' })).toHaveAttribute('placeholder', `Message ${TUTOR}`);
  await check(page, '/parent/learning');
  await check(page, '/parent/progress', false);
  const sub = await db.submission.findFirstOrThrow({ where: { student: { parentId: 'u_ana' } } });
  await check(page, `/parent/learning/${sub.id}`, false);
  // The Request a session drawer.
  await page.goto('/parent/home');
  await main(page).getByRole('button', { name: 'Request a session' }).first().click();
  const drawer = page.getByRole('dialog');
  await expect(drawer).toBeVisible();
  expect(await drawer.innerText()).not.toContain(FIRST);
  await expect(drawer).toContainText(TUTOR);
  await page.keyboard.press('Escape');
  const alerts = await openAlerts(page);
  expect(await alerts.innerText()).not.toContain(FIRST);
});

test('the paused and locked views say Mrs. Elliott', async ({ page, as, db }) => {
  await db.user.update({ where: { id: 'u_daniel' }, data: { status: 'PAUSED' } });
  try {
    await as('daniel');
    const text = await check(page, '/parent/sessions');
    expect(text).toContain('Your account is paused. Message Mrs. Elliott to turn it back on.');
    expect(text).toContain('This opens again when Mrs. Elliott turns your account back on.');
  } finally {
    await db.user.update({ where: { id: 'u_daniel' }, data: { status: 'ACTIVE' } });
  }
});

test('the FAST countdown says 1 day, not 1 days, on the parent’s Home and on her Today', async ({ page, as, db, browser }) => {
  const row = await db.settings.findUniqueOrThrow({ where: { id: 1 } });
  const starts = new Date(Date.now() + 20 * 3600000);
  await db.settings.update({
    where: { id: 1 },
    data: { fastWindows: [{ window: 'PM2', schoolYear: '2026–27', startsAt: starts.toISOString(), endsAt: new Date(starts.getTime() + 30 * 86400000).toISOString() }] },
  });
  try {
    await as('ana');
    await page.goto('/parent/home');
    await expect(main(page)).toContainText('FAST PM2');
    await expect(main(page).getByText('1 day', { exact: true })).toBeVisible();
    await expect(main(page).getByText('1 days', { exact: true })).toHaveCount(0);

    const her = await openAs(browser, 'vienne');
    await her.page.goto('/admin/today');
    await expect(main(her.page).getByText('1 day', { exact: true })).toBeVisible();
    await expect(main(her.page).getByText('1 days', { exact: true })).toHaveCount(0);
    expect(her.errors).toEqual([]);
    await her.close();
  } finally {
    await db.settings.update({ where: { id: 1 }, data: { fastWindows: row.fastWindows as never } });
  }
});

test('her own screens: every admin page and the sidebar say Mrs. Elliott, Today greets her in full, her avatar reads ME', async ({ page, as, db }) => {
  const admin = await db.user.findUniqueOrThrow({ where: { id: 'u_admin' } });
  expect(admin.name).toBe(TUTOR);
  await as('vienne');
  await check(page, '/admin/today');
  await expect(main(page).getByRole('heading', { level: 1 })).toHaveText(/^Good (morning|afternoon|evening), Mrs\. Elliott$/);
  const sidebar = page.getByRole('complementary', { name: 'Main navigation' });
  await expect(sidebar).toContainText(TUTOR);
  expect(await sidebar.innerText()).not.toContain(FIRST);
  await expect(sidebar.getByText('ME', { exact: true })).toBeVisible();

  const assignment = await db.assignment.findFirstOrThrow();
  const report = await db.progressReport.findFirstOrThrow();
  const conv = await db.conversation.findFirstOrThrow({ where: { parentId: 'u_ana' } });
  for (const url of [
    '/admin/families',
    '/admin/families/u_ana',
    '/admin/schedule',
    '/admin/assignments',
    `/admin/assignments/${assignment.id}`,
    '/admin/content',
    `/admin/reports/${report.id}`,
    '/admin/settings',
    '/admin/messages',
    `/admin/messages/${conv.id}`,
  ])
    await check(page, url);
  // Her own messages show her name whole; the composer still says the parent's first name.
  await expect(page.getByRole('textbox', { name: 'Message' })).toHaveAttribute('placeholder', 'Message Ana');
  const alerts = await openAlerts(page);
  expect(await alerts.innerText()).not.toContain(FIRST);
});

test('a request she confirms: the parent’s alert says Mrs. Elliott confirmed it', async ({ page, as, db, browser }) => {
  const req = await db.session.findFirstOrThrow({ where: { status: 'REQUESTED', requestedById: 'u_ana' }, include: { student: true } });
  const her = await openAs(browser, 'vienne');
  await her.page.goto('/admin/today');
  const card = main(her.page).locator('div').filter({ hasText: /by Ana Mendoza/ }).filter({ has: her.page.getByRole('button', { name: 'Confirm' }) }).last();
  await card.getByRole('button', { name: 'Confirm' }).click();
  await expectToast(her.page, 'Session confirmed');
  await expect.poll(async () => (await db.session.findFirstOrThrow({ where: { requestedById: 'u_ana', status: 'CONFIRMED', confirmedAt: { not: null } }, orderBy: { confirmedAt: 'desc' } })).confirmedAt!.getTime()).toBeGreaterThan(Date.now() - 60_000);
  expect(her.errors).toEqual([]);
  await her.close();

  const alert = await db.notification.findFirstOrThrow({ where: { userId: 'u_ana', type: 'SESSION_CONFIRMED' }, orderBy: { createdAt: 'desc' } });
  expect(alert.title).toMatch(/^Mrs\. Elliott confirmed \w+’s session$/);
  expect(`${alert.title} ${alert.body}`).not.toContain(FIRST);
  expect(req.student.parentId).toBe('u_ana');

  await as('ana');
  await page.goto('/parent/home');
  const alerts = await openAlerts(page);
  await expect(alerts.getByText(alert.title).first()).toBeVisible();
  expect(await alerts.innerText()).not.toContain(FIRST);
});
