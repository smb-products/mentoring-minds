import type { Page } from '@playwright/test';
import { expect, freshData, openAs, test, type Who } from './support/fixtures';
import { main } from './support/ui';

/**
 * R12: the shared Button's default size (md) is 44px tall on a touch screen too (R7 did xs, sm and IconButton).
 * A mouse keeps today's 37.5px (h-10: 2.5rem on the 15px root).
 */
freshData();

const TOUCH = [
  { width: 390, height: 844 },
  { width: 820, height: 1180 },
];

/** Each page with one of its default-size buttons, so a page that shows none can't pass by accident. */
const PAGES: { who: Who; url: string; button: string }[] = [
  { who: 'vienne', url: '/admin/today', button: 'Add session' },
  { who: 'vienne', url: '/admin/settings', button: 'Add location' },
  { who: 'vienne', url: '/admin/families/u_ana', button: 'Edit details' },
  { who: 'ana', url: '/parent/home', button: 'Request a session' },
  { who: 'ana', url: '/parent/sessions', button: 'Request a session' },
];

/**
 * Every visible default-size button: its name and height in CSS px (Vienne's Large text zooms the app, so the box
 * on her screen is 1.125× this). Only md has a bare h-10: xs and sm have it behind a container query.
 */
const defaultButtons = (page: Page) =>
  page.locator('.kid-btn.h-10').evaluateAll((els) =>
    els
      .filter((el) => el.checkVisibility({ visibilityProperty: true }))
      .map((el) => ({ name: el.textContent?.trim() ?? '', height: Number.parseFloat(getComputedStyle(el).height) })),
  );

async function open(page: Page, url: string, button: string) {
  await page.goto(url);
  await expect(main(page).getByRole('button', { name: button, exact: true }).first(), url).toBeVisible();
  const found = await defaultButtons(page);
  expect(found.map((b) => b.name), `${url}: its default-size buttons`).toContain(button);
  return found;
}

for (const viewport of TOUCH) {
  for (const who of ['vienne', 'ana'] as const) {
    test(`by touch at ${viewport.width}×${viewport.height}, ${who}'s default-size buttons are at least 44px tall`, async ({ browser }) => {
      const touch = await openAs(browser, who, { viewport, hasTouch: true, isMobile: true });
      for (const { url, button } of PAGES.filter((p) => p.who === who)) {
        const found = await open(touch.page, url, button);
        expect(found.filter((b) => b.height < 44), `${url}: shorter than 44px`).toEqual([]);
      }
      expect(touch.errors).toEqual([]);
      await touch.close();
    });
  }

  test(`by touch at ${viewport.width}×${viewport.height}, Save and Send back in the Check drawer are 44px tall`, async ({ browser, db }) => {
    // Homework the demo has waiting to be checked.
    const waiting = await db.submission.findFirstOrThrow({ where: { status: 'SUBMITTED' } });
    const touch = await openAs(browser, 'vienne', { viewport, hasTouch: true, isMobile: true });
    await touch.page.goto(`/admin/assignments/${waiting.assignmentId}`);
    await main(touch.page).getByRole('button', { name: 'Check', exact: true }).first().click();
    const drawer = touch.page.getByRole('dialog', { name: /^Check / });
    for (const name of ['Save', 'Send back']) {
      const button = drawer.getByRole('button', { name });
      await expect(button).toBeVisible();
      await expect(button, name).toHaveCSS('height', '44px');
    }
    expect(touch.errors).toEqual([]);
    await touch.close();
  });
}

for (const who of ['vienne', 'ana'] as const) {
  test(`with a mouse at 1280×800, ${who}'s default-size buttons keep today's height`, async ({ page, as }) => {
    await as(who);
    for (const { url, button } of PAGES.filter((p) => p.who === who)) {
      const found = await open(page, url, button);
      expect(found.filter((b) => b.height !== 37.5), `${url}: not 37.5px (h-10)`).toEqual([]);
    }
  });
}
