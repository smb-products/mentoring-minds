import type { Locator, Page } from '@playwright/test';
import { expect, freshData, test, USERS } from './support/fixtures';
import type { e2eDb } from './support/db';
import { main, openAccount } from './support/ui';

/**
 * P2c (OSA's nit from #191's screenshots, and Rigg's finding after the P2b holdouts):
 * - Assignments → All: the Done column's avatars sit side by side (no overlap), and a child who hasn't finished
 *   is a muted avatar, not a faded one, so the initials keep 4.5:1 against the card in dark mode.
 * - Families: no sideways scroll on a 390px phone with Large text, in light or dark.
 * The fixture fails any test that logs a console error.
 */
freshData();

/** An assignment where Mateo (MM) is done and Lucia (LM) hasn't started. Normal text size. */
async function seed(db: ReturnType<typeof e2eDb>, tag: string) {
  const title = `P2c Done column (${tag})`;
  await db.user.updateMany({ where: { email: USERS.vienne }, data: { textSize: 'NORMAL' } });
  await db.assignment.create({
    data: {
      title,
      kind: 'PRACTICE',
      dueAt: new Date(Date.now() + 7 * 86_400_000),
      submissions: { create: [{ studentId: 's_mateo', status: 'GRADED', score: 9, maxScore: 10, submittedAt: new Date(), gradedAt: new Date() }, { studentId: 's_lucia' }] },
    },
  });
  return title;
}

/** WCAG relative luminance of an rgb()/rgba() color. */
const lum = (c: string) => {
  const [r, g, b] = c.match(/\d+(\.\d+)?/g)!.slice(0, 3).map((v) => Number(v) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a: string, b: string) => {
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};

async function settle(page: Page, url: string) {
  await page.goto(url);
  await expect(page.locator('[aria-busy="true"]'), `${url} never finished loading`).toHaveCount(0, { timeout: 15_000 });
  await page.waitForLoadState('networkidle');
  await expect(main(page).getByRole('heading', { level: 1 })).toBeVisible();
}

async function goDark(page: Page) {
  const panel = await openAccount(page);
  await panel.getByRole('radio', { name: 'Dark' }).click();
  await expect(page.locator('html')).toHaveClass(/\bdark\b/);
  await page.keyboard.press('Escape');
  await expect(panel).toBeHidden();
}

/** The avatar's own colors, the card's background behind it, and the lowest opacity from it up to <html>. */
const paint = (avatar: Locator) =>
  avatar.evaluate((el) => {
    const s = getComputedStyle(el);
    let card = 'rgba(0, 0, 0, 0)';
    for (let p = el.parentElement; p; p = p.parentElement) {
      const bg = getComputedStyle(p).backgroundColor;
      if (!/rgba\(0, 0, 0, 0\)|transparent/.test(bg)) { card = bg; break; }
    }
    let opacity = 1;
    for (let p: Element | null = el; p; p = p.parentElement) opacity = Math.min(opacity, Number(getComputedStyle(p).opacity));
    return { fg: s.color, bg: s.backgroundColor, card, opacity, text: el.textContent ?? '' };
  });

test('dark mode: the Done column shows a finished and an unfinished child side by side, both readable', async ({ page, as, db }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  const TITLE = await seed(db, 'dark');
  await as('vienne');
  await settle(page, '/admin/assignments');
  await goDark(page);
  await main(page).getByRole('tab', { name: /^All assignments/ }).click();

  const row = main(page).locator('li', { hasText: TITLE });
  await expect(row).toBeVisible();
  await expect(row).toContainText('1/2');
  await page.mouse.move(0, 0); // no hover tint on the row

  const avatars = row.locator('span[aria-hidden] > span.rounded-full');
  await expect(avatars).toHaveCount(2);
  const [done, waiting] = [avatars.nth(0), avatars.nth(1)];
  await expect(done).toHaveText('MM');
  await expect(waiting).toHaveText('LM');

  // 1. The boxes don't overlap: no negative spacing.
  const [a, b] = [(await done.boundingBox())!, (await waiting.boundingBox())!];
  expect(a.x + a.width, 'the avatars overlap').toBeLessThanOrEqual(b.x);
  expect(await done.evaluate((el) => getComputedStyle(el.parentElement!).columnGap)).not.toMatch(/^-/);
  for (const av of [done, waiting]) expect(await av.evaluate((el) => parseFloat(getComputedStyle(el).marginLeft)), 'negative margin').toBeGreaterThanOrEqual(0);

  // 2. The unfinished child: no opacity, initials at least 4.5:1 against the card (and against its own fill).
  const w = await paint(waiting);
  expect(w.opacity, 'faded with opacity').toBe(1);
  expect(contrast(w.fg, w.card), `"${w.text}" against the card`).toBeGreaterThanOrEqual(4.5);
  expect(contrast(w.fg, w.bg), `"${w.text}" against its own fill`).toBeGreaterThanOrEqual(4.5);

  // The finished child stays the soft avatar, readable, and looks different from the unfinished one.
  const d = await paint(done);
  expect(d.opacity).toBe(1);
  expect(contrast(d.fg, d.bg), 'finished initials').toBeGreaterThanOrEqual(4.5);
  expect(d.bg, 'finished and unfinished look the same').not.toBe(w.bg);

  // Every other column is still there.
  await expect(row).toContainText('Practice');
  await expect(row).toContainText('90%');
});

test('light mode: the unfinished avatar reads too, with no overlap', async ({ page, as, db }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  const TITLE = await seed(db, 'light');
  await as('vienne');
  await settle(page, '/admin/assignments');
  await main(page).getByRole('tab', { name: /^All assignments/ }).click();
  const row = main(page).locator('li', { hasText: TITLE });
  await expect(row).toBeVisible();
  await page.mouse.move(0, 0);
  const avatars = row.locator('span[aria-hidden] > span.rounded-full');
  await expect(avatars).toHaveCount(2);
  const [a, b] = [(await avatars.nth(0).boundingBox())!, (await avatars.nth(1).boundingBox())!];
  expect(a.x + a.width).toBeLessThanOrEqual(b.x);
  const w = await paint(avatars.nth(1));
  expect(w.opacity).toBe(1);
  expect(contrast(w.fg, w.card)).toBeGreaterThanOrEqual(4.5);
});

test('phone: Families has no sideways scroll at 390px with Large text, in light and dark @phone', async ({ page, as, db }) => {
  await db.user.updateMany({ where: { email: USERS.vienne }, data: { textSize: 'LARGE' } });
  // A family with a long name and a long email and no phone: a card line that can't wrap.
  await db.user.create({ data: { name: 'Aaliyah Montgomery-Fitzgerald-Alexandrovna', email: 'aaliyah.montgomery.fitzgerald.alexandrovna.family@example.com', role: 'PARENT', status: 'ACTIVE' } });
  await page.setViewportSize({ width: 390, height: 844 });
  await as('vienne');
  await settle(page, '/admin/families');
  await expect(page.locator('.app-root')).toHaveAttribute('data-text', 'LARGE');
  await expect(main(page).getByText('Aaliyah Montgomery-Fitzgerald-Alexandrovna')).toBeVisible();

  const noSideways = async (mode: string) => {
    // The document, and the app's own scroller around the page (the page scrolls inside it, not the document).
    const widths = await page.evaluate(() => {
      let scroller = document.querySelector('main h1')?.parentElement ?? null;
      while (scroller && getComputedStyle(scroller).overflowY !== 'auto') scroller = scroller.parentElement;
      return [document.documentElement, document.body, scroller].filter(Boolean).map((el) => ({ scroll: el!.scrollWidth, client: el!.clientWidth }));
    });
    expect(widths.length, 'found the page scroller').toBe(3);
    for (const w of widths) expect(w.scroll, `${mode}: /admin/families scrolls sideways`).toBeLessThanOrEqual(w.client);
    // No family card is wider than the page.
    const [card, page_] = await Promise.all([main(page).locator('[role="link"]').first().boundingBox(), main(page).boundingBox()]);
    expect(card!.x + card!.width, `${mode}: a family card runs off the page`).toBeLessThanOrEqual(page_!.x + page_!.width);
    // The family cards' grid is one column on a phone.
    const cols = await main(page).locator('[role="link"]').first().evaluate((el) => getComputedStyle(el.parentElement!).gridTemplateColumns.split(' ').length);
    expect(cols, `${mode}: family card columns`).toBe(1);
  };
  await noSideways('light');
  await goDark(page);
  await noSideways('dark');
  await db.user.updateMany({ where: { email: USERS.vienne }, data: { textSize: 'NORMAL' } });
});
