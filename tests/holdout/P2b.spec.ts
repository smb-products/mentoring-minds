/**
 * P2b holdouts: the restyled admin screens stay Vienne's alone; they hold with nothing on them; and the five
 * review fixes hold at the text size Vienne's account really uses (Large in the demo and in a real set-up),
 * in light and dark.
 */
import type { Locator, Page } from '@playwright/test';
import { expect, freshData, openAs, test, USERS } from '../../tests/e2e/support/fixtures';
import { main, openAccount } from '../../tests/e2e/support/ui';

freshData();

const SCREENS = ['/admin/today', '/admin/schedule', '/admin/families', '/admin/assignments', '/admin/content', '/admin/messages', '/admin/settings'];
const BLUE = 'rgb(31, 94, 255)';

async function settle(page: Page, url: string) {
  await page.goto(url);
  await expect(page.locator('[aria-busy="true"]'), url).toHaveCount(0, { timeout: 15_000 });
  await page.waitForLoadState('networkidle');
  await expect(main(page).getByRole('heading', { level: 1 })).toBeVisible();
}

const sideways = (page: Page) =>
  page.evaluate(() => {
    let scroller = document.querySelector('main h1')?.parentElement ?? null;
    while (scroller && getComputedStyle(scroller).overflowY !== 'auto') scroller = scroller.parentElement;
    return [document.documentElement, document.body, scroller].filter((el) => el && el.scrollWidth > el.clientWidth).map((el) => `${el!.tagName} ${el!.scrollWidth} > ${el!.clientWidth}`);
  });

/** Stat sublines that take more than 2 lines, are cut off, or end in an ellipsis. */
const badNotes = (page: Page) =>
  main(page).locator('[data-figure-note]').evaluateAll((notes) =>
    notes.flatMap((el) => {
      const s = getComputedStyle(el);
      const lines = Math.round(el.getBoundingClientRect().height / parseFloat(s.lineHeight));
      const cut = el.scrollWidth > el.clientWidth || s.textOverflow === 'ellipsis' || !['none', ''].includes(s.getPropertyValue('-webkit-line-clamp'));
      return lines > 2 || cut ? [`"${el.textContent}" ${lines} lines${cut ? ', cut off' : ''}`] : [];
    }),
  );

test('a parent, a preview parent and a signed-out visitor get no admin screen and nothing from one', async ({ browser, page, db }) => {
  test.setTimeout(180_000);
  await db.student.updateMany({ data: { adminNotes: 'HOLDOUT-ADMIN-NOTE' } });
  const urls = [...SCREENS, '/admin/families/u_grace'];
  for (const who of ['ana', 'tom'] as const) {
    const s = await openAs(browser, who);
    for (const url of urls) {
      await s.page.goto(url);
      await expect(s.page, `${who} ${url}`).toHaveURL(/\/parent\/home$/);
      await s.page.waitForLoadState('networkidle');
      await expect(s.page.getByRole('region', { name: 'Key numbers' }).getByText(/Active families|Open invite codes|Sessions today/)).toHaveCount(0);
      expect(await s.page.content(), `${who} ${url}`).not.toMatch(/HOLDOUT-ADMIN-NOTE|Grace Kim|Temporary password/);
    }
    await s.close();
  }
  for (const url of urls) {
    await page.goto(url);
    await expect(page, url).toHaveURL(/\/sign-in$/);
    expect(await page.content()).not.toMatch(/HOLDOUT-ADMIN-NOTE|Grace Kim|Mateo/);
  }
});

test('with no sessions, requests or work to check, Today and the other admin screens still read well on a desktop and a phone', async ({ browser, db }) => {
  test.setTimeout(180_000);
  await db.session.deleteMany({});
  await db.submission.updateMany({ where: { status: 'SUBMITTED' }, data: { status: 'GRADED' } });
  await db.message.deleteMany({});
  await db.invite.deleteMany({ where: { usedAt: null } });

  for (const viewport of [{ width: 1280, height: 800 }, { width: 412, height: 839 }]) {
    const s = await openAs(browser, 'vienne', { viewport });
    for (const url of SCREENS) {
      await settle(s.page, url);
      expect.soft(await sideways(s.page), `${url} at ${viewport.width}`).toEqual([]);
      if (viewport.width === 1280) expect.soft(await badNotes(s.page), `${url} sublines`).toEqual([]);
    }
    await settle(s.page, '/admin/today');
    for (const words of ['Nothing waiting', 'All caught up', 'Nothing booked today', 'No requests waiting']) await expect(main(s.page).getByText(words).first()).toBeVisible();
    // Today stays selected in the accent even with nothing booked.
    const week = main(s.page).locator('section', { has: s.page.getByRole('heading', { name: 'This week' }) });
    const fills = await week.locator('li').evaluateAll((lis) => lis.map((li) => getComputedStyle(li).backgroundColor).filter((bg) => bg !== 'rgba(0, 0, 0, 0)'));
    expect(fills).toEqual([BLUE]);
    expect(s.errors).toEqual([]);
    await s.close();
  }
});

test('at Vienne’s own Large text size the stat sublines still wrap to 2 lines at most at 1280px, and no phone screen scrolls sideways', async ({ browser, db }) => {
  test.setTimeout(180_000);
  const me = await db.user.findUniqueOrThrow({ where: { email: USERS.vienne } });
  expect(me.textSize, 'the demo account is on Large').toBe('LARGE');
  await db.session.updateMany({ where: { status: 'REQUESTED' }, data: { createdAt: new Date(Date.now() - 2 * 86_400_000 - 3_600_000) } });

  for (const viewport of [{ width: 1280, height: 800 }, { width: 412, height: 839 }]) {
    const s = await openAs(browser, 'vienne', { viewport });
    for (const url of SCREENS) {
      await settle(s.page, url);
      expect.soft(await sideways(s.page), `${url} at ${viewport.width}`).toEqual([]);
      if (viewport.width === 1280) expect.soft(await badNotes(s.page), `${url} sublines`).toEqual([]);
    }
    expect(s.errors).toEqual([]);
    await s.close();
  }
});

/** The text contrast of an element against what is painted behind it. */
const contrast = (el: Locator) =>
  el.evaluate((node) => {
    const ctx = Object.assign(document.createElement('canvas'), { width: 1, height: 1 }).getContext('2d', { willReadFrequently: true })!;
    const lum = (layers: string[]) => {
      for (const c of ['#fff', ...layers]) {
        ctx.fillStyle = c;
        ctx.fillRect(0, 0, 1, 1);
      }
      const [r, g, b] = [...ctx.getImageData(0, 0, 1, 1).data].map((v) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4));
      return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    };
    const layers: string[] = [];
    for (let at: Element | null = node; at; at = at.parentElement) layers.unshift(getComputedStyle(at).backgroundColor);
    const [hi, lo] = [lum(layers), lum([...layers, getComputedStyle(node).color])].sort((a, b) => b - a);
    return (hi + 0.05) / (lo + 0.05);
  });

test('the selected day, the avatars and a reset temporary password read at 4.5:1 in light and dark', async ({ browser }) => {
  test.setTimeout(120_000);
  const s = await openAs(browser, 'vienne');
  for (const theme of ['Dark', 'Light']) {
    await settle(s.page, '/admin/today');
    const panel = await openAccount(s.page);
    await panel.getByRole('radio', { name: theme }).click();
    await s.page.keyboard.press('Escape');
    await settle(s.page, '/admin/today');
    await expect.poll(() => s.page.locator('html').evaluate((el) => el.classList.contains('dark'))).toBe(theme === 'Dark');
    const week = main(s.page).locator('section', { has: s.page.getByRole('heading', { name: 'This week' }) });
    const selected = week.locator('li.bg-primary > span:not([role])');
    await expect(selected).toHaveCount(2);
    for (const part of await selected.all()) expect(await contrast(part), `${theme} selected day`).toBeGreaterThanOrEqual(4.5);

    await settle(s.page, '/admin/families');
    const avatars = main(s.page).locator('span[aria-hidden].rounded-full.place-items-center');
    expect(await avatars.count()).toBeGreaterThan(0);
    for (const a of (await avatars.all()).slice(0, 4)) expect(await contrast(a), `${theme} avatar`).toBeGreaterThanOrEqual(4.5);

    await settle(s.page, '/admin/families/u_daniel');
    await main(s.page).getByRole('button', { name: 'Reset password' }).click();
    const password = main(s.page).locator('p', { hasText: 'Temporary password' }).locator('span');
    await expect(password).toBeVisible();
    await s.page.evaluate(() => Promise.all(document.getAnimations().filter((a) => a.effect?.getTiming().iterations !== Infinity).map((a) => a.finished.catch(() => null))));
    expect(await contrast(password), `${theme} temporary password`).toBeGreaterThanOrEqual(4.5);
  }
  expect(s.errors).toEqual([]);
  await s.close();
});
