import fs from 'node:fs';
import path from 'node:path';
import type { Browser, Locator, Page } from '@playwright/test';
import { DEMO_PASSWORD } from '../../prisma/data';
import { expect, freshData, openAs, test, watchErrors, type Who } from './support/fixtures';
import { main, openAccount, openAlerts } from './support/ui';
import type { e2eDb } from './support/db';

/**
 * R16: turning a phone (390×844 ↔ 844×390) crosses the 768px breakpoint. The page stays the same one, so what's typed
 * or chosen on it stays too; sideways, the compact rail fits the short screen and every link in it can be reached.
 */
freshData();

type Db = ReturnType<typeof e2eDb>;
type Person = { who: Who | 'child'; url: string; links: [label: string, url: string][] };

const UPRIGHT = { width: 390, height: 844 };
const SIDEWAYS = { width: 844, height: 390 };
const png = fs.readFileSync(path.join(process.cwd(), 'tests/e2e/files/page.png'));
const photo = (name: string) => ({ name, mimeType: 'image/png', buffer: png });

/** src/ui/config/nav.js, with the page each link opens on first last: she's already there. */
const PEOPLE: Person[] = [
  { who: 'vienne', url: '/admin/today', links: [['Schedule', '/admin/schedule'], ['Families', '/admin/families'], ['Content', '/admin/content'], ['Work', '/admin/assignments'], ['Messages', '/admin/messages'], ['Settings', '/admin/settings'], ['Today', '/admin/today']] },
  { who: 'ana', url: '/parent/home', links: [['Sessions', '/parent/sessions'], ['Learning', '/parent/learning'], ['Progress', '/parent/progress'], ['Messages', '/parent/messages'], ['Home', '/parent/home']] },
  { who: 'child', url: '/student/home', links: [['Homework', '/student/learning'], ['My book', '/student/book'], ['My stars', '/student/stars'], ['Home', '/student/home']] },
];

const openMenu = (page: Page) => page.getByRole('button', { name: 'Open menu' });
const rail = (page: Page) => page.getByRole('complementary', { name: 'Main navigation' });
const tiles = (page: Page) => main(page).locator('ol > li');
const box = async (l: Locator) => (await l.boundingBox())!;

/** Turns the phone, and waits until the layout has followed. */
async function turn(page: Page, to: typeof UPRIGHT) {
  await page.setViewportSize(to);
  if (to === SIDEWAYS) {
    await expect(rail(page)).toHaveAttribute('data-compact', '');
    await expect(openMenu(page)).toHaveCount(0);
  } else {
    await expect(openMenu(page)).toBeVisible();
    await expect(rail(page)).toHaveCount(0);
  }
}

/** Mateo's own sign-in, made by Vienne (here, straight in the database). */
async function childLogin(db: Db, username: string) {
  const { passwordHash } = await db.user.findUniqueOrThrow({ where: { id: 'u_ana' } });
  const login = await db.user.create({ data: { name: 'Mateo Mendoza', username, passwordHash, role: 'STUDENT', status: 'ACTIVE' } });
  await db.student.update({ where: { id: 's_mateo' }, data: { loginId: login.id } });
}

async function open(browser: Browser, who: Person['who'], username: string) {
  if (who !== 'child') return openAs(browser, who, { viewport: SIDEWAYS });
  const context = await browser.newContext({ viewport: SIDEWAYS, timezoneId: 'America/New_York', locale: 'en-US', reducedMotion: 'reduce' });
  const page = await context.newPage();
  const errors = watchErrors(page);
  await page.goto('/sign-in');
  await page.getByLabel('Email or username').fill(username);
  await page.getByLabel('Password').fill(DEMO_PASSWORD);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await page.waitForURL('**/student/home');
  return { context, page, errors, close: () => context.close() };
}

test('a parent turns the phone: the photos chosen for a hand-in and a typed reply stay', async ({ page, as, db }) => {
  const assignment = await db.assignment.create({
    data: { title: 'R16 on paper', kind: 'PHOTO', subjectId: 'sub_math', pages: [{ fileId: 'fa_hundred' }], submissions: { create: [{ studentId: 's_mateo' }] } },
    include: { submissions: true },
  });
  await page.setViewportSize(UPRIGHT);
  await as('ana');
  await page.goto(`/parent/learning/${assignment.submissions[0].id}`);
  await page.getByLabel('Choose photos or files').setInputFiles([photo('one.png'), photo('two.png')]);
  await expect(tiles(page)).toHaveCount(2);
  await expect(main(page).getByRole('button', { name: 'Hand it in' })).toBeEnabled();
  for (const to of [SIDEWAYS, UPRIGHT]) {
    await turn(page, to);
    await expect(tiles(page), `${to.width}×${to.height}`).toHaveCount(2);
    await expect(tiles(page).nth(1)).toContainText('Photo 2');
    await expect(main(page).getByRole('button', { name: 'Hand it in' })).toBeEnabled();
  }

  await page.goto('/parent/messages');
  const reply = main(page).getByRole('textbox', { name: 'Message' });
  await reply.fill('Half a reply, not sent');
  for (const to of [SIDEWAYS, UPRIGHT]) {
    await turn(page, to);
    await expect(reply, `${to.width}×${to.height}`).toHaveValue('Half a reply, not sent');
    await expect(reply, 'still typing in it').toBeFocused();
  }
});

test('Vienne turns the phone: the photos and the title on New assignment, and a typed reply, stay', async ({ page, as, db }) => {
  await page.setViewportSize(UPRIGHT);
  await as('vienne');
  await page.goto('/admin/assignments/new');
  await page.getByRole('radio', { name: 'From a photo' }).click();
  await page.getByLabel('Choose photos').setInputFiles([photo('one.png'), photo('two.png')]);
  await expect(tiles(page)).toHaveCount(2);
  await main(page).getByRole('textbox', { name: 'Title' }).fill('Fractions, page 12');
  for (const to of [SIDEWAYS, UPRIGHT]) {
    await turn(page, to);
    await expect(tiles(page), `${to.width}×${to.height}`).toHaveCount(2);
    await expect(main(page).getByRole('radio', { name: 'From a photo' })).toHaveAttribute('aria-checked', 'true');
    await expect(main(page).getByRole('textbox', { name: 'Title' })).toHaveValue('Fractions, page 12');
  }

  const { id } = await db.conversation.findUniqueOrThrow({ where: { parentId: 'u_ana' } });
  await page.goto(`/admin/messages/${id}`);
  const reply = main(page).getByRole('textbox', { name: 'Message' });
  await reply.fill('Half a reply, not sent');
  for (const to of [SIDEWAYS, UPRIGHT]) {
    await turn(page, to);
    await expect(reply, `${to.width}×${to.height}`).toHaveValue('Half a reply, not sent');
    // The thread is fitted to the turned screen too.
    await expect(main(page).getByRole('button', { name: 'Send' })).toBeInViewport({ ratio: 1 });
    expect(await main(page).evaluate((el) => el.scrollHeight - el.clientHeight), 'only the messages scroll').toBeLessThanOrEqual(0);
    await expect(main(page).getByRole('link', { name: 'Messages', exact: true }), 'Back to the inbox, on a phone only').toHaveCount(to === UPRIGHT ? 1 : 0);
  }
});

test('a field keeps the focus on turning back, even after the menu button had it', async ({ page, as }) => {
  await page.setViewportSize(UPRIGHT);
  await as('ana');
  await page.goto('/parent/messages');
  const reply = main(page).getByRole('textbox', { name: 'Message' });
  await expect(reply).toBeVisible();
  await openMenu(page).focus();
  await turn(page, SIDEWAYS);
  await reply.fill('Typed sideways');
  await turn(page, UPRIGHT);
  await expect(reply).toHaveValue('Typed sideways');
  await expect(reply).toBeFocused();
});

for (const person of PEOPLE) {
  test(`${person.who} at 844×390: every link in the rail can be reached and works; Alerts and Account stay on the screen`, async ({ browser, db }) => {
    test.setTimeout(90_000);
    if (person.who === 'child') await childLogin(db, 'mateo.r16');
    const s = await open(browser, person.who, 'mateo.r16');
    const { page } = s;
    await page.goto(person.url);
    await expect(main(page).getByRole('heading').first()).toBeVisible();
    const panel = rail(page);
    await expect(panel).toHaveAttribute('data-compact', '');
    const p = await box(panel);
    expect(p.y).toBeGreaterThanOrEqual(0);
    expect(p.y + p.height, 'the rail ends on the screen').toBeLessThanOrEqual(SIDEWAYS.height);

    // The links scroll inside the rail, with a thin scrollbar, and are never under Alerts.
    const alerts = panel.getByRole('button', { name: /^(\d+\+?\s*)?Alerts\b/ });
    const scroller = panel.locator('.kid-rail-links');
    expect(await scroller.evaluate((el) => [getComputedStyle(el).overflowY, getComputedStyle(el).scrollbarWidth])).toEqual(['auto', 'thin']);
    const view = await box(scroller);
    expect(view.y + view.height).toBeLessThanOrEqual((await box(alerts)).y + 0.5);

    for (const [label, url] of person.links) {
      const link = panel.getByRole('link', { name: new RegExp(`^${label}\\b`) });
      // With the wheel over the rail, as a thumb would: nothing here scrolls it for us.
      await page.mouse.move(view.x + view.width / 2, view.y + view.height / 2);
      await page.mouse.wheel(0, -2000);
      await expect.poll(() => scroller.evaluate((el) => el.scrollTop)).toBe(0);
      for (let i = 0; i < 20; i += 1) {
        const b = await box(link);
        if (b.y + b.height <= view.y + view.height + 0.5) break;
        await page.mouse.wheel(0, 40);
        await page.waitForTimeout(50);
      }
      const b = await box(link);
      expect(b.y, `${label} isn't cut off at the top`).toBeGreaterThanOrEqual(view.y - 0.5);
      expect(b.y + b.height, `${label} isn't cut off at the bottom`).toBeLessThanOrEqual(view.y + view.height + 0.5);
      expect(b.height, `${label} is big enough to tap`).toBeGreaterThanOrEqual(44);
      const text = link.getByText(label, { exact: true });
      expect(await text.evaluate((el) => el.scrollWidth <= el.clientWidth), `${label} is whole`).toBe(true);
      await page.mouse.click(b.x + b.width / 2, b.y + b.height / 2);
      await page.waitForURL(`**${url}`);
      await expect(link).toHaveAttribute('aria-current', 'page');
    }

    // Alerts and Account: on the screen without scrolling, and their panels aren't cut off by the rail.
    for (const control of [alerts, panel.getByRole('button', { name: /^Account: / })]) await expect(control).toBeInViewport({ ratio: 1 });
    for (const openPanel of [openAlerts, openAccount]) {
      const popover = await openPanel(page);
      expect((await box(popover)).x).toBeGreaterThanOrEqual(p.x + p.width);
      await page.keyboard.press('Escape');
      await expect(popover).toBeHidden();
    }
    expect(s.errors).toEqual([]);
    await s.close();
  });
}

test('on a tablet the rail looks as before: nothing in it scrolls', async ({ page, as }) => {
  await as('vienne');
  for (const viewport of [{ width: 820, height: 1180 }, { width: 768, height: 1024 }]) {
    await page.setViewportSize(viewport);
    await page.goto('/admin/today');
    await expect(rail(page)).toHaveAttribute('data-compact', '');
    const links = rail(page).locator('.kid-rail-links');
    expect(await links.evaluate((el) => el.scrollHeight - el.clientHeight), `${viewport.width}×${viewport.height}`).toBe(0);
    expect(await rail(page).locator('.kid-badge').evaluate((el) => (el as HTMLElement).offsetWidth)).toBe(56);
  }
});
