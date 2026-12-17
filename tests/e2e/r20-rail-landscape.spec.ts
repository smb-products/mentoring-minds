import type { Locator, Page } from '@playwright/test';
import { expect, freshData, test } from './support/fixtures';
import { main, openAccount, openAlerts } from './support/ui';
import type { e2eDb } from './support/db';

/**
 * R20: on a phone in landscape every link in the rail is on the screen, at every text size. At 844×390 that's the compact
 * rail, two across and without its labels; at 667×375 (under 768px wide) it's the menu, which keeps them. On a shorter
 * screen still, the links scroll by whole rows, and the edge with more past it fades.
 */
freshData();

type Db = ReturnType<typeof e2eDb>;
type Size = { width: number; height: number };

/** src/ui/config/nav.js */
const PEOPLE = [
  { who: 'ana', id: 'u_ana', url: '/parent/home', labels: ['Home', 'Sessions', 'Learning', 'Progress', 'Messages'] },
  { who: 'vienne', id: 'u_admin', url: '/admin/today', labels: ['Today', 'Schedule', 'Families', 'Content', 'Work', 'Messages', 'Settings'] },
] as const;
const COMPACT = { width: 844, height: 390 };
const MENU = { width: 667, height: 375 };

const rail = (page: Page) => page.getByRole('complementary', { name: 'Main navigation' });
const scroller = (page: Page) => rail(page).locator('.kid-rail-links');
const linkNamed = (page: Page, label: string) => rail(page).getByRole('link', { name: new RegExp(`^${label}\\b`) });
const box = async (l: Locator) => (await l.boundingBox())!;

const textSize = (db: Db, id: string, size: 'NORMAL' | 'LARGE' | 'XLARGE') => db.user.update({ where: { id }, data: { textSize: size } });

/** Opens the page at this size, and the menu where the rail is in it. */
async function open(page: Page, url: string, viewport: Size) {
  await page.setViewportSize(viewport);
  await page.goto(url);
  await expect(main(page).getByRole('heading').first()).toBeVisible();
  if (viewport.width < 768) {
    await page.getByRole('button', { name: 'Open menu' }).click();
    const menu = page.getByRole('dialog', { name: 'Menu', exact: true });
    await expect(menu).toBeVisible();
    await menu.evaluate((el) => Promise.all(el.getAnimations().map((a) => a.finished)));
  } else {
    await expect(rail(page)).toHaveAttribute('data-compact', '');
  }
}

/** The part of the rail its links can be seen in: the scroller, inside the rail, on the screen. */
async function visibleBox(page: Page) {
  const [r, s, view] = [await box(rail(page)), await box(scroller(page)), page.viewportSize()!];
  return { top: Math.max(0, r.y, s.y), bottom: Math.min(view.height, r.y + r.height, s.y + s.height), left: Math.max(0, r.x, s.x), right: Math.min(view.width, r.x + r.width, s.x + s.width) };
}

/** Which links are whole, which are out of sight, and which are cut. */
async function links(page: Page, labels: readonly string[]) {
  const v = await visibleBox(page);
  const whole: string[] = [];
  const cut: string[] = [];
  for (const label of labels) {
    const b = await box(linkNamed(page, label));
    if (b.y >= v.top - 0.5 && b.y + b.height <= v.bottom + 0.5 && b.x >= v.left - 0.5 && b.x + b.width <= v.right + 0.5) whole.push(label);
    else if (b.y < v.bottom - 0.5 && b.y + b.height > v.top + 0.5) cut.push(label);
  }
  return { whole, cut };
}

const fade = (page: Page) => scroller(page).evaluate((el) => ({ more: (el as HTMLElement).dataset.more ?? '', mask: getComputedStyle(el).maskImage }));

async function expectAllFit(page: Page, labels: readonly string[]) {
  expect(await links(page, labels)).toEqual({ whole: labels, cut: [] });
  expect(await scroller(page).evaluate((el) => [el.scrollTop, el.scrollHeight - el.clientHeight]), 'nothing to scroll').toEqual([0, 0]);
  expect(await fade(page), 'no fade: there is no more').toEqual({ more: '', mask: 'none' });
}

for (const { who, id, url, labels } of PEOPLE) {
  for (const viewport of [COMPACT, MENU]) {
    const at = `${viewport.width}×${viewport.height}`;

    test(`${who} at ${at}, Normal text: every link is on the screen without scrolling, 44px, under its own name`, async ({ page, as, db }) => {
      await textSize(db, id, 'NORMAL');
      await as(who);
      await open(page, url, viewport);
      await expectAllFit(page, labels);

      const boxes = [];
      for (const label of labels) {
        const link = linkNamed(page, label);
        await expect(link, `${label} keeps its name`).toHaveCount(1);
        const b = await box(link);
        expect(b.width, `${label} is wide enough to tap`).toBeGreaterThanOrEqual(43.5);
        expect(b.height, `${label} is tall enough to tap`).toBeGreaterThanOrEqual(43.5);
        boxes.push(b);
        // The compact rail draws the tile alone; the menu has room for the names.
        const text = link.getByText(label, { exact: true });
        expect(await text.evaluate((el) => getComputedStyle(el).clipPath), label).toBe(viewport === COMPACT ? 'inset(50%)' : 'none');
        expect(await text.evaluate((el) => el.scrollWidth <= el.clientWidth), `${label} is whole`).toBe(true);
      }
      for (const [i, a] of boxes.entries()) {
        for (const b of boxes.slice(i + 1)) {
          expect(a.x + a.width <= b.x + 0.5 || b.x + b.width <= a.x + 0.5 || a.y + a.height <= b.y + 0.5 || b.y + b.height <= a.y + 0.5, 'no two links overlap').toBe(true);
        }
      }
      for (const name of [/^(\d+\+?\s*)?Alerts\b/, /^Account: /]) await expect(rail(page).getByRole('button', { name })).toBeInViewport({ ratio: 1 });
      if (viewport === MENU) {
        // Close menu has its own corner: no link is under it.
        const close = await box(rail(page).getByRole('button', { name: 'Close menu' }));
        for (const b of boxes) expect(b.x + b.width <= close.x + 0.5 || b.y >= close.y + close.height - 0.5).toBe(true);
      }

      // The last one works, and is the selected one after.
      const last = labels[labels.length - 1];
      await linkNamed(page, last).click();
      await page.waitForURL(`**/${last.toLowerCase()}`);
      if (viewport === COMPACT) await expect(linkNamed(page, last)).toHaveAttribute('aria-current', 'page');
    });

    for (const size of ['LARGE', 'XLARGE'] as const) {
      test(`${who} at ${at}, ${size} text: every link is on the screen`, async ({ page, as, db }) => {
        await textSize(db, id, size);
        await as(who);
        await open(page, url, viewport);
        expect(await page.evaluate(() => document.querySelector('[data-text]')?.getAttribute('data-text'))).toBe(size);
        await expectAllFit(page, labels);
        for (const name of [/^(\d+\+?\s*)?Alerts\b/, /^Account: /]) await expect(rail(page).getByRole('button', { name })).toBeInViewport({ ratio: 1 });
      });
    }
  }
}

for (const viewport of [{ width: 844, height: 300 }, { width: 667, height: 300 }]) {
  test(`Extra large text at ${viewport.width}×${viewport.height}, too short for Vienne’s links: a fade shows there’s more, and no tile is cut`, async ({ page, as, db }) => {
    const { who, id, url, labels } = PEOPLE[1];
    await textSize(db, id, 'XLARGE');
    await as(who);
    await open(page, url, viewport);
    await expect.poll(async () => (await fade(page)).more).toBe('down');
    expect((await fade(page)).mask).toContain('linear-gradient');
    const atRest = await links(page, labels);
    expect(atRest.cut, 'at rest').toEqual([]);
    expect(atRest.whole).not.toContain('Settings');

    const b = await box(scroller(page));
    await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
    await page.mouse.wheel(0, 2000);
    await expect.poll(async () => (await fade(page)).more, { message: 'scrolled to the end, only the top fades' }).toBe('up');
    const scrolled = await links(page, labels);
    expect(scrolled.cut, 'scrolled to the end').toEqual([]);
    expect(scrolled.whole).toContain('Settings');
    await page.mouse.wheel(0, -2000);
    await expect.poll(async () => (await fade(page)).more).toBe('down');
  });
}

test('at 844×390 a count stays inside its link, and Alerts and Account open beside the rail', async ({ page, as, db }) => {
  await textSize(db, 'u_ana', 'NORMAL');
  await db.notification.createMany({ data: Array.from({ length: 12 }, (_, i) => ({ userId: 'u_ana', audience: 'PARENT' as const, type: 'MESSAGE', title: `R20 alert ${i}` })) });
  const conv = await db.conversation.findUniqueOrThrow({ where: { parentId: 'u_ana' } });
  await db.message.create({ data: { conversationId: conv.id, senderId: 'u_admin', body: 'R20 rail check: see you Thursday.' } });
  await db.conversation.update({ where: { id: conv.id }, data: { lastMessageAt: new Date() } });
  await as('ana');
  await open(page, '/parent/home', COMPACT);
  for (const control of [linkNamed(page, 'Messages'), rail(page).getByRole('button', { name: /Alerts\b/ })]) {
    const count = control.getByText(/^(\d+|9\+)$/);
    await expect(count).toBeVisible();
    const [c, l] = [await box(count), await box(control)];
    expect(c.x).toBeGreaterThanOrEqual(l.x - 0.5);
    expect(c.x + c.width).toBeLessThanOrEqual(l.x + l.width + 0.5);
    expect(c.y).toBeGreaterThanOrEqual(l.y - 0.5);
  }
  const r = await box(rail(page));
  for (const openPanel of [openAlerts, openAccount]) {
    const popover = await openPanel(page);
    expect((await box(popover)).x).toBeGreaterThanOrEqual(r.x + r.width);
    await page.keyboard.press('Escape');
    await expect(popover).toBeHidden();
  }
});

test('tablets and upright phones keep their rail: one column, labels under the tiles or beside them, no fade', async ({ page, as, db }) => {
  const { who, id, url, labels } = PEOPLE[1];
  await textSize(db, id, 'NORMAL');
  await as(who);
  for (const [viewport, width] of [[{ width: 820, height: 1180 }, 82.5], [{ width: 390, height: 844 }, 232]] as const) {
    await open(page, url, viewport);
    expect((await box(rail(page))).width, `${viewport.width}`).toBeCloseTo(width, 0);
    const xs = new Set<number>();
    for (const label of labels) {
      xs.add(Math.round((await box(linkNamed(page, label))).x));
      expect(await linkNamed(page, label).getByText(label, { exact: true }).evaluate((el) => [getComputedStyle(el).clipPath, getComputedStyle(el).position])).toEqual(['none', 'static']);
    }
    expect(xs.size, 'one column').toBe(1);
    expect(await fade(page)).toEqual({ more: '', mask: 'none' });
  }
});
