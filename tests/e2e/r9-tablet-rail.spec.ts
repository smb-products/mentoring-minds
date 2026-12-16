import type { Browser, Locator, Page } from '@playwright/test';
import { DEMO_PASSWORD } from '../../prisma/data';
import { expect, freshData, openAs, test, watchErrors, type Who } from './support/fixtures';
import { main, openAccount, openAlerts } from './support/ui';
import type { e2eDb } from './support/db';

/**
 * R9: the compact rail on tablets (768–1023px; docs/DESIGN.md → Kids look → Compact rail). About 88px wide: each
 * link is its tile with its own label under it, the count on the tile's corner, the 56px disc without the name,
 * Alerts and Account as icons that keep their names for screen readers. From 1024px the full 232px sidebar.
 */
freshData();

type Db = ReturnType<typeof e2eDb>;
type Person = { who: Who | 'child'; url: string; labels: string[] };

/** The links' own words (src/ui/config/nav.js), as today. */
const PEOPLE: Person[] = [
  { who: 'vienne', url: '/admin/today', labels: ['Today', 'Schedule', 'Families', 'Content', 'Work', 'Messages', 'Settings'] },
  { who: 'ana', url: '/parent/home', labels: ['Home', 'Sessions', 'Learning', 'Progress', 'Messages'] },
  { who: 'child', url: '/student/home', labels: ['Home', 'Homework', 'My book', 'My stars'] },
];
const TABLETS = [
  { width: 820, height: 1180 },
  { width: 768, height: 1024 },
];

const sidebar = (page: Page) => page.getByRole('complementary', { name: 'Main navigation' });
const linkNamed = (panel: Locator, label: string) => panel.getByRole('link', { name: new RegExp(`^${label}\\b`) });
const box = async (l: Locator) => (await l.boundingBox())!;

/** Mateo's own sign-in, made by Vienne (here, straight in the database). */
async function childLogin(db: Db, username: string) {
  const { passwordHash } = await db.user.findUniqueOrThrow({ where: { id: 'u_ana' } });
  const login = await db.user.create({ data: { name: 'Mateo Mendoza', username, passwordHash, role: 'STUDENT', status: 'ACTIVE' } });
  await db.student.update({ where: { id: 's_mateo' }, data: { loginId: login.id } });
}

async function open(browser: Browser, who: Person['who'], viewport: { width: number; height: number }, username: string) {
  if (who !== 'child') return openAs(browser, who, { viewport });
  const context = await browser.newContext({ viewport, timezoneId: 'America/New_York', locale: 'en-US' });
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
  await expect(main(page).getByRole('heading').first()).toBeVisible();
  await expect(sidebar(page)).toBeVisible();
}

/** Every label sits under its tile, on one line, whole and inside the panel; each link fills the rail's inside. */
async function expectCompactLinks(page: Page, labels: string[], where: string) {
  const panel = sidebar(page);
  const p = await box(panel);
  const inside = await panel.evaluate((el) => {
    const s = getComputedStyle(el);
    return el.clientWidth - Number.parseFloat(s.paddingLeft) - Number.parseFloat(s.paddingRight);
  });
  for (const label of labels) {
    const link = linkNamed(panel, label);
    await expect(link, `${where}: ${label}`).toHaveCount(1);
    const text = link.getByText(label, { exact: true });
    await expect(text, `${where}: ${label}'s label`).toBeVisible();
    const t = await box(text);
    expect(t.x, `${where}: ${label} starts inside the panel`).toBeGreaterThanOrEqual(p.x);
    expect(t.x + t.width, `${where}: ${label} ends inside the panel`).toBeLessThanOrEqual(p.x + p.width);
    expect(await text.evaluate((el) => el.scrollWidth <= el.clientWidth), `${where}: ${label} isn't cut off`).toBe(true);
    expect(await text.evaluate((el) => getComputedStyle(el).fontSize), `${where}: ${label} at caption size`).toBe('12px');
    expect(await text.evaluate((el) => el.getClientRects().length), `${where}: ${label} on one line`).toBe(1);
    const tile = await box(link.locator('.kid-tile'));
    expect(t.y, `${where}: ${label} under its tile`).toBeGreaterThanOrEqual(tile.y + tile.height - 1);
    expect(Math.abs(t.x + t.width / 2 - (tile.x + tile.width / 2)), `${where}: ${label} centred under its tile`).toBeLessThanOrEqual(2);
    const size = await link.evaluate((el) => ({ w: (el as HTMLElement).offsetWidth, h: (el as HTMLElement).offsetHeight }));
    expect(size.h, `${where}: ${label} at least 44px tall`).toBeGreaterThanOrEqual(44);
    expect(Math.abs(size.w - inside), `${where}: ${label} as wide as the rail's inside`).toBeLessThanOrEqual(1);
  }
}

for (const viewport of TABLETS) {
  for (const person of PEOPLE) {
    test(`${person.who} at ${viewport.width}×${viewport.height}: the compact rail`, async ({ browser, db }) => {
      const username = `mateo.r9.${viewport.width}`;
      if (person.who === 'child') await childLogin(db, username);
      const s = await open(browser, person.who, viewport, username);
      const { page } = s;
      await settle(page, person.url);
      const panel = sidebar(page);
      const p = await box(panel);
      expect(p.width, 'the panel is about 88px').toBeGreaterThanOrEqual(80);
      expect(p.width).toBeLessThanOrEqual(100);
      expect((await box(main(page).first())).width, 'the page keeps the room').toBeGreaterThanOrEqual(viewport.width - 120);

      await expectCompactLinks(page, person.labels, `${person.who} at ${viewport.width}`);

      // The selected link: the same white pill.
      const selected = panel.locator('a[aria-current="page"]');
      await expect(selected).toHaveCount(1);
      expect(await selected.evaluate((el) => getComputedStyle(el).backgroundColor)).toBe('rgb(255, 255, 255)');

      // The top: the 56px disc, the name hidden, the link's name kept.
      const home = panel.getByRole('link', { name: 'Mentoring Minds home' });
      await expect(home).toBeVisible();
      await expect(home.getByText('Mentoring Minds')).toBeHidden();
      expect(await home.locator('.kid-badge').evaluate((el) => (el as HTMLElement).offsetWidth)).toBe(56);

      // The footer: Alerts and Account are icons that keep their names; Brainy's peek is hidden.
      const alerts = panel.getByRole('button', { name: /^Alerts\b/ });
      await expect(alerts).toBeVisible();
      expect(await alerts.evaluate((el) => (el as HTMLElement).offsetHeight)).toBeGreaterThanOrEqual(44);
      const account = panel.getByRole('button', { name: /^Account: / });
      await expect(account).toBeVisible();
      const a = await box(account);
      expect(a.x + a.width, 'the account avatar inside the panel').toBeLessThanOrEqual(p.x + p.width);
      await expect(panel.locator('.kid-account-peek')).toBeHidden();

      // The popovers still open to the right of the rail.
      const notifications = await openAlerts(page);
      expect((await box(notifications)).x).toBeGreaterThanOrEqual(p.x + p.width);
      await page.keyboard.press('Escape');
      await expect(notifications).toBeHidden();
      const accountPanel = await openAccount(page);
      expect((await box(accountPanel)).x).toBeGreaterThanOrEqual(p.x + p.width);

      expect(s.errors).toEqual([]);
      await s.close();
    });
  }
}

test('the gold count sits on the tile’s top-right corner, inside the link, and the hover nudge is off', async ({ page, as, db }) => {
  await db.notification.createMany({ data: Array.from({ length: 12 }, (_, i) => ({ userId: 'u_ana', audience: 'PARENT' as const, type: 'MESSAGE', title: `R9 alert ${i}` })) });
  const conv = await db.conversation.findUniqueOrThrow({ where: { parentId: 'u_ana' } });
  await db.message.create({ data: { conversationId: conv.id, senderId: 'u_admin', body: 'R9 rail check: see you Thursday.' } });
  await db.conversation.update({ where: { id: conv.id }, data: { lastMessageAt: new Date() } });
  await page.setViewportSize({ width: 820, height: 1180 });
  await as('ana');
  await settle(page, '/parent/home');
  const panel = sidebar(page);

  for (const control of [linkNamed(panel, 'Messages'), panel.getByRole('button', { name: /^Alerts\b/ })]) {
    const count = control.getByText(/^(\d+|9\+)$/);
    await expect(count).toBeVisible();
    const c = await box(count);
    const tile = await box(control.locator('.kid-tile'));
    const l = await box(control);
    expect(c.x + c.width / 2, 'on the tile’s right half').toBeGreaterThan(tile.x + tile.width / 2);
    expect(c.y + c.height / 2, 'on the tile’s top half').toBeLessThan(tile.y + tile.height / 2);
    expect(c.x).toBeGreaterThanOrEqual(l.x);
    expect(c.x + c.width, 'inside the link').toBeLessThanOrEqual(l.x + l.width);
    expect(c.y).toBeGreaterThanOrEqual(l.y);
  }
  await expect(panel.getByRole('button', { name: /^Alerts\b/ }).getByText('9+', { exact: true })).toBeVisible();

  const learning = linkNamed(panel, 'Learning');
  await learning.hover();
  await page.waitForTimeout(500);
  expect(await learning.evaluate((el) => getComputedStyle(el).transform)).toBe('none');
});

test('Vienne’s Settings is a compact link like the others', async ({ page, as, db }) => {
  await db.user.update({ where: { id: 'u_admin' }, data: { textSize: 'NORMAL' } });
  await page.setViewportSize({ width: 768, height: 1024 });
  await as('vienne');
  await settle(page, '/admin/settings');
  const settings = linkNamed(sidebar(page), 'Settings');
  await expect(settings).toHaveAttribute('aria-current', 'page');
  await expectCompactLinks(page, ['Settings'], 'Settings, selected');
});

for (const viewport of [{ width: 1180, height: 820 }, { width: 1280, height: 800 }]) {
  test(`at ${viewport.width}×${viewport.height} the full 232px sidebar, the name under the logo`, async ({ browser, db }) => {
    await db.user.updateMany({ where: { id: { in: ['u_admin', 'u_ana'] } }, data: { textSize: 'NORMAL' } });
    for (const who of ['vienne', 'ana'] as const) {
      const s = await openAs(browser, who, { viewport });
      const { page } = s;
      await settle(page, who === 'vienne' ? '/admin/today' : '/parent/home');
      const panel = sidebar(page);
      const p = await box(panel);
      expect(Math.abs(p.width - 232), `${who}: 232px`).toBeLessThanOrEqual(2);
      const home = panel.getByRole('link', { name: 'Mentoring Minds home' });
      const name = home.getByText('Mentoring Minds', { exact: true });
      await expect(name).toBeVisible();
      expect((await box(name)).y).toBeGreaterThanOrEqual((await box(home.locator('.kid-badge'))).y + (await box(home.locator('.kid-badge'))).height - 1);
      // Account shows the name and role again; the tile and label share a row.
      const account = panel.getByRole('button', { name: /^Account: / });
      await expect(account.getByText(who === 'vienne' ? 'Admin' : 'Parent', { exact: true })).toBeVisible();
      await expect(panel.getByRole('button', { name: /^Alerts\b/ }).getByText('Alerts', { exact: true })).toBeVisible();
      expect(s.errors).toEqual([]);
      await s.close();
    }
  });
}

test('the compact rail reads the same to a screen reader as the full sidebar: every link, count and button', async ({ browser, db }) => {
  await childLogin(db, 'mateo.r9.names');
  for (const person of PEOPLE) {
    const s = await open(browser, person.who, { width: 1280, height: 800 }, 'mateo.r9.names');
    await settle(s.page, person.url);
    const account = sidebar(s.page).getByRole('button', { name: /^Account: .+ (Admin|Parent|Student)$/ });
    await expect(account).toBeVisible();
    // Only the name printed under the logo goes (check 3); the logo link keeps its own name.
    const full = (await sidebar(s.page).ariaSnapshot()).replace(/\n\s*- text: Mentoring Minds(?=\n)/, '');
    await s.page.setViewportSize({ width: 820, height: 1180 });
    await expect(sidebar(s.page)).toHaveAttribute('data-compact', '');
    await expect(account, `${person.who}: the name and the role stay two words`).toBeVisible();
    expect(await sidebar(s.page).ariaSnapshot(), person.who).toBe(full);
    expect(s.errors).toEqual([]);
    await s.close();
  }
});

test('with the Largest text size at 820×1180 no link label overflows the panel', async ({ browser, db }) => {
  await db.user.updateMany({ where: { id: { in: ['u_admin', 'u_ana'] } }, data: { textSize: 'XLARGE' } });
  await childLogin(db, 'mateo.r9.xl');
  const kid = await db.user.findUniqueOrThrow({ where: { username: 'mateo.r9.xl' } });
  await db.user.update({ where: { id: kid.id }, data: { textSize: 'XLARGE' } });
  for (const person of PEOPLE) {
    const s = await open(browser, person.who, { width: 820, height: 1180 }, 'mateo.r9.xl');
    await settle(s.page, person.url);
    expect(await s.page.evaluate(() => document.querySelector('[data-text]')?.getAttribute('data-text'))).toBe('XLARGE');
    await expectCompactLinks(s.page, person.labels, `${person.who}, Largest text`);
    expect(s.errors).toEqual([]);
    await s.close();
  }
});
