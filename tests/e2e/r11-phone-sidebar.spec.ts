import type { Browser, Locator, Page } from '@playwright/test';
import { DEMO_PASSWORD } from '../../prisma/data';
import { expect, freshData, openAs, test, watchErrors, type Who } from './support/fixtures';
import { main } from './support/ui';
import type { e2eDb } from './support/db';

/**
 * R11 (docs/DESIGN.md → Kids look → Phone): on a phone there's no bottom bar. 'Open menu' slides the full sidebar in
 * from the left as the dialog 'Menu': the desktop's links, tiles and counts, Settings, Alerts and Account.
 */
freshData();

type Db = ReturnType<typeof e2eDb>;
type Person = { who: Who | 'child'; url: string; labels: string[]; role: string; go: { label: string; url: string } };

const PHONE = { width: 390, height: 844 };
/** The links' own words, in the sidebar's order (src/ui/config/nav.js). */
const PEOPLE: Person[] = [
  { who: 'vienne', url: '/admin/today', labels: ['Today', 'Schedule', 'Families', 'Content', 'Work', 'Messages', 'Settings'], role: 'Admin', go: { label: 'Settings', url: '/admin/settings' } },
  { who: 'ana', url: '/parent/home', labels: ['Home', 'Sessions', 'Learning', 'Progress', 'Messages'], role: 'Parent', go: { label: 'Progress', url: '/parent/progress' } },
  { who: 'child', url: '/student/home', labels: ['Home', 'Homework', 'My book', 'My stars'], role: 'Student', go: { label: 'My stars', url: '/student/stars' } },
];

const openButton = (page: Page) => page.getByRole('button', { name: 'Open menu' });
const menu = (page: Page) => page.getByRole('dialog', { name: 'Menu', exact: true });
const linkNamed = (panel: Locator, label: string) => panel.getByRole('link', { name: new RegExp(`^${label}\\b`) });
const box = async (l: Locator) => (await l.boundingBox())!;

/** Mateo's own sign-in, made by Vienne (here, straight in the database). */
async function childLogin(db: Db, username: string, textSize: 'NORMAL' | 'LARGE' | 'XLARGE' = 'NORMAL') {
  const { passwordHash } = await db.user.findUniqueOrThrow({ where: { id: 'u_ana' } });
  const login = await db.user.create({ data: { name: 'Mateo Mendoza', username, passwordHash, role: 'STUDENT', status: 'ACTIVE', textSize } });
  await db.student.update({ where: { id: 's_mateo' }, data: { loginId: login.id } });
}

async function open(browser: Browser, who: Person['who'], username: string, options: Parameters<Browser['newContext']>[0] = {}) {
  if (who !== 'child') return openAs(browser, who, { viewport: PHONE, ...options });
  const context = await browser.newContext({ viewport: PHONE, timezoneId: 'America/New_York', locale: 'en-US', ...options });
  const page = await context.newPage();
  const errors = watchErrors(page);
  await page.goto('/sign-in');
  await page.getByLabel('Email or username').fill(username);
  await page.getByLabel('Password').fill(DEMO_PASSWORD);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await page.waitForURL('**/student/home');
  return { context, page, errors, close: () => context.close() };
}

async function settle(page: Page, url: string) {
  await page.goto(url);
  await expect(page.locator('[aria-busy="true"]')).toHaveCount(0, { timeout: 15_000 });
  await page.waitForLoadState('networkidle');
  await expect(main(page).getByRole('heading').first()).toBeVisible();
}

async function openMenu(page: Page) {
  await openButton(page).click();
  await expect(menu(page)).toBeVisible();
  return menu(page);
}

/** The links' words in order, without the logo link and the counts. */
const words = (panel: Locator) =>
  panel.locator('a.kid-link').evaluateAll((links) => links.map((a) => [...a.children].find((c) => !/kid-(tile|count)/.test(c.className))?.textContent));

const focusInside = (panel: Locator) => panel.evaluate((el) => el.contains(document.activeElement) && el !== document.activeElement);

async function unreadMessage(db: Db, from: 'u_ana' | 'u_admin') {
  const conv = await db.conversation.findUniqueOrThrow({ where: { parentId: 'u_ana' } });
  await db.message.create({ data: { conversationId: conv.id, senderId: from, body: 'R11 menu check: see you Thursday.' } });
  await db.conversation.update({ where: { id: conv.id }, data: { lastMessageAt: new Date() } });
}

for (const person of PEOPLE) {
  test(`${person.who} at 390×844: no bottom bar; the menu has the sidebar's links, counts, Alerts and Account, and closes every way`, async ({ browser, db }) => {
    test.setTimeout(90_000);
    await db.user.updateMany({ where: { id: { in: ['u_admin', 'u_ana'] } }, data: { textSize: 'NORMAL' } });
    if (person.who === 'child') await childLogin(db, 'mateo.r11');
    else await unreadMessage(db, person.who === 'vienne' ? 'u_ana' : 'u_admin');
    const s = await open(browser, person.who, 'mateo.r11');
    const { page } = s;
    await settle(page, person.url);

    // Closed: no bottom bar, the menu button at the top-left, and the bell and the account still at the right.
    await expect(page.getByRole('navigation', { name: 'Main navigation' })).toHaveCount(0);
    await expect(page.getByRole('complementary', { name: 'Main navigation' })).toHaveCount(0);
    await expect(menu(page)).toHaveCount(0);
    const button = await box(openButton(page));
    expect(Math.round(button.width)).toBe(44);
    expect(Math.round(button.height)).toBe(44);
    expect(button.x).toBeLessThanOrEqual(16);
    expect(button.y).toBeLessThanOrEqual(24);
    for (const name of [/^Notifications/, 'Account']) expect((await box(page.getByRole('button', { name }))).x).toBeGreaterThan(PHONE.width / 2);
    // The page has the bar's room: its scroller reaches the bottom of the screen.
    const page_ = await box(main(page));
    expect(Math.round(page_.y + page_.height)).toBe(PHONE.height);

    // Open: the same sidebar, at the left, at most 85% wide.
    const panel = await openMenu(page);
    const p = await box(panel);
    expect(p.x).toBe(0);
    expect(p.width).toBeLessThanOrEqual(PHONE.width * 0.85);
    expect(await words(panel)).toEqual(person.labels);
    await expect(panel.getByRole('link', { name: 'Mentoring Minds home' })).toBeVisible();
    await expect(panel.locator('a.kid-link .kid-tile')).toHaveCount(person.labels.length);
    await expect(panel.locator('a[aria-current="page"]')).toContainText(person.labels[0]);
    await expect(panel.getByRole('button', { name: /^Alerts\b/ })).toBeVisible();
    await expect(panel.getByRole('button', { name: /^Account: / })).toContainText(person.role);
    const counted = person.who === 'child' ? 'Homework' : 'Messages';
    await expect(linkNamed(panel, counted).getByText(/^(\d+|9\+)$/)).toBeVisible();

    // Tab and Shift+Tab stay inside, all the way round.
    const stops = await panel.locator('button, a[href]').count();
    for (const key of ['Tab', 'Shift+Tab']) {
      for (let i = 0; i <= stops; i += 1) {
        await page.keyboard.press(key);
        expect(await focusInside(panel), `${key} ${i + 1}`).toBe(true);
      }
    }

    // Escape, the scrim and Close menu close it, and focus goes back to Open menu.
    const close: [string, () => Promise<void>][] = [
      ['Escape', () => page.keyboard.press('Escape')],
      ['the scrim', () => page.mouse.click(PHONE.width - 20, 400)],
      ['Close menu', () => menu(page).getByRole('button', { name: 'Close menu' }).click()],
    ];
    for (const [how, act] of close) {
      if (!(await menu(page).count())) await openMenu(page);
      await act();
      await expect(menu(page), how).toHaveCount(0);
      await expect(openButton(page), how).toBeFocused();
    }

    // Picking a link goes there and closes it.
    await linkNamed(await openMenu(page), person.go.label).click();
    await page.waitForURL(`**${person.go.url}`);
    await expect(menu(page)).toHaveCount(0);
    await expect(openButton(page)).toBeFocused();
    // So does the link of the page she's already on.
    await linkNamed(await openMenu(page), person.go.label).click();
    await expect(menu(page)).toHaveCount(0);
    await expect(openButton(page)).toBeFocused();

    expect(s.errors).toEqual([]);
    await s.close();
  });
}

test('the phone menu reads the same as the desktop sidebar, plus Close menu @phone', async ({ browser }) => {
  for (const who of ['vienne', 'ana'] as const) {
    const s = await openAs(browser, who, { viewport: { width: 1280, height: 800 } });
    await settle(s.page, who === 'vienne' ? '/admin/today' : '/parent/home');
    const sidebar = s.page.getByRole('complementary', { name: 'Main navigation' });
    const desktop = await sidebar.ariaSnapshot();
    await s.page.setViewportSize(PHONE);
    await openMenu(s.page);
    // Polled: the counts load when the menu opens.
    await expect.poll(async () => (await sidebar.ariaSnapshot()).replace(/\n\s*- button "Close menu"/, ''), who).toBe(desktop);
    expect(s.errors).toEqual([]);
    await s.close();
  }
});

test('Alerts and Account open as sheets over the menu; Escape closes the sheet first; an alert goes to its page @phone', async ({ page, as, db }) => {
  await db.notification.create({ data: { userId: 'u_ana', audience: 'PARENT', type: 'MESSAGE', title: 'R11 alert', href: '/parent/messages' } });
  await page.setViewportSize(PHONE);
  await as('ana');
  await settle(page, '/parent/home');
  const panel = await openMenu(page);

  await panel.getByRole('button', { name: /^Account: / }).click();
  const account = page.getByRole('dialog', { name: 'Account' });
  await expect(account.getByRole('button', { name: 'Sign out' })).toBeVisible();
  const a = await box(account.getByRole('button', { name: 'Sign out' }));
  expect(a.x).toBeGreaterThanOrEqual(0);
  expect(a.x + a.width).toBeLessThanOrEqual(PHONE.width);
  await page.keyboard.press('Escape');
  await expect(account).toHaveCount(0);
  await expect(panel, 'the menu stays').toBeVisible();
  await expect(panel.getByRole('button', { name: /^Account: / })).toBeFocused();

  await panel.getByRole('button', { name: /^Alerts\b/ }).click();
  await page.getByRole('dialog', { name: 'Notifications' }).getByRole('button', { name: /R11 alert/ }).click();
  await page.waitForURL('**/parent/messages');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(openButton(page)).toBeFocused();
});

test('the page behind doesn’t scroll while the menu is open', async ({ page, as }) => {
  await page.setViewportSize({ width: 390, height: 600 });
  await as('ana');
  await settle(page, '/parent/home');
  const top = () => main(page).evaluate((el) => el.scrollTop);
  expect(await main(page).evaluate((el) => el.scrollHeight > el.clientHeight), 'the page is long enough to scroll').toBe(true);
  await openMenu(page);
  for (const x of [100, 370]) {
    await page.mouse.move(x, 300);
    await page.mouse.wheel(0, 400);
  }
  for (const key of ['PageDown', 'End', 'ArrowDown']) await page.keyboard.press(key);
  await page.waitForTimeout(300);
  expect(await top()).toBe(0);
  expect(await page.evaluate(() => window.scrollY)).toBe(0);
});

test('it slides in, and with less motion it just appears', async ({ browser }) => {
  for (const reducedMotion of ['no-preference', 'reduce'] as const) {
    const s = await openAs(browser, 'ana', { viewport: PHONE, reducedMotion });
    await settle(s.page, '/parent/home');
    // The first visit's opening covers the page for a few seconds; any key skips it.
    if (reducedMotion === 'no-preference') await s.page.keyboard.press('Shift');
    const panel = await openMenu(s.page);
    expect(await panel.evaluate((el) => getComputedStyle(el).animationName)).toBe(reducedMotion === 'reduce' ? 'none' : 'kid-menu-in');
    await s.close();
  }
});

test('at 820×1180 the compact rail shows and there’s no Open menu; turning back to a phone starts closed', async ({ page, as }) => {
  await page.setViewportSize(PHONE);
  await as('vienne');
  await settle(page, '/admin/today');
  await openMenu(page);
  await page.setViewportSize({ width: 820, height: 1180 });
  const rail = page.getByRole('complementary', { name: 'Main navigation' });
  await expect(rail).toHaveAttribute('data-compact', '');
  await expect(openButton(page)).toHaveCount(0);
  await expect(menu(page)).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Close menu' })).toHaveCount(0);
  await page.setViewportSize(PHONE);
  await expect(openButton(page)).toBeVisible();
  await expect(menu(page)).toHaveCount(0);
});

for (const size of ['LARGE', 'XLARGE'] as const) {
  test(`${size} text: the top row and the menu fit at 390×844, 390×664 and 320×640`, async ({ browser, db }) => {
    test.setTimeout(120_000);
    await db.user.updateMany({ where: { id: { in: ['u_admin', 'u_ana'] } }, data: { textSize: size } });
    await childLogin(db, `mateo.r11.${size.toLowerCase()}`, size);
    for (const person of PEOPLE) {
      const s = await open(browser, person.who, `mateo.r11.${size.toLowerCase()}`);
      const { page } = s;
      for (const viewport of [PHONE, { width: 390, height: 664 }, { width: 320, height: 640 }]) {
        const where = `${person.who} at ${viewport.width}×${viewport.height}`;
        await page.setViewportSize(viewport);
        await settle(page, person.url);
        expect(await page.evaluate(() => document.querySelector('[data-text]')?.getAttribute('data-text'))).toBe(size);
        // The top row: everything on the screen, left to right, nothing over its neighbour.
        const row = openButton(page).locator('..');
        const name = row.getByText('Mentoring Minds', { exact: true });
        // A 320px phone has no room for the name at these sizes: it's in the logo, and kept for screen readers.
        const small = viewport.width === 320;
        const parts = [openButton(page), row.locator('.kid-badge'), ...(small ? [] : [name]), row.getByRole('button', { name: /^Notifications/ }), row.getByRole('button', { name: 'Account' })];
        let right = 0;
        for (const part of parts) {
          const b = await box(part);
          expect(b.x, `${where}: the top row doesn't overlap`).toBeGreaterThanOrEqual(right - 0.5);
          right = b.x + b.width;
        }
        expect(right, `${where}: the top row fits`).toBeLessThanOrEqual(viewport.width);
        // The name may wrap between its words, never spill out of its box.
        if (small) expect((await box(name)).width, `${where}: the name gives way`).toBeLessThanOrEqual(2);
        else expect(await name.evaluate((el) => el.scrollWidth <= el.clientWidth), `${where}: the name is whole`).toBe(true);

        const panel = await openMenu(page);
        const p = await box(panel);
        expect(p.width, `${where}: at most 85%`).toBeLessThanOrEqual(viewport.width * 0.85 + 0.5);
        for (const control of [panel.getByRole('button', { name: 'Close menu' }), panel.getByRole('button', { name: /^Alerts\b/ }), panel.getByRole('button', { name: /^Account: / })]) {
          const b = await box(control);
          expect(b.x, where).toBeGreaterThanOrEqual(0);
          expect(b.x + b.width, where).toBeLessThanOrEqual(p.x + p.width);
          expect(b.y, where).toBeGreaterThanOrEqual(0);
          expect(b.y + b.height, where).toBeLessThanOrEqual(viewport.height);
        }
        // Every link can be reached (they scroll on a short screen) and none is cut off.
        for (const label of person.labels) {
          const text = linkNamed(panel, label).getByText(label, { exact: true });
          await text.scrollIntoViewIfNeeded();
          await expect(text, `${where}: ${label}`).toBeInViewport();
          expect(await text.evaluate((el) => el.scrollWidth <= el.clientWidth), `${where}: ${label} is whole`).toBe(true);
        }
        await page.keyboard.press('Escape');
        await expect(menu(page)).toHaveCount(0);
      }
      expect(s.errors).toEqual([]);
      await s.close();
    }
  });
}
