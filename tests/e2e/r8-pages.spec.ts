import type { Locator, Page } from '@playwright/test';
import type { e2eDb } from './support/db';
import { expect, freshData, test } from './support/fixtures';
import { main } from './support/ui';

/**
 * R8 (P-ui D8, D9, P1, P2, P3): page fixes, look only. Content's four stat cards each have their own icon; the
 * Schedule's day strip runs seven across the page column once the tiles fit; Settings keeps a window's
 * "Remove window" on its selects' row at 390; Families' Show filter wraps so every option is on screen at 390;
 * and the request drawer's times stay on one line at Large and Extra large text. The fixture fails on console errors.
 *
 * Vienne's demo account has textSize LARGE (the app is zoomed 1.125), as in production.
 */
freshData();

type Db = ReturnType<typeof e2eDb>;
type TextSize = 'NORMAL' | 'LARGE' | 'XLARGE';
const PHONE = { width: 390, height: 844 };
const IPAD_PORTRAIT = { width: 820, height: 1180 };

async function settle(page: Page, url: string) {
  await page.goto(url);
  await expect(page.locator('[aria-busy="true"]'), `${url} never finished loading`).toHaveCount(0, { timeout: 15_000 });
  await page.waitForLoadState('networkidle');
  await expect(main(page).getByRole('heading', { level: 1 })).toBeVisible();
}

const box = async (locator: Locator) => (await locator.boundingBox())!;

test('Content: the four stat cards show four different icons', async ({ page, as }) => {
  await as('vienne');
  await settle(page, '/admin/content');
  const icons = main(page).getByRole('region', { name: 'Key numbers' }).locator('[data-figure-icon] svg');
  await expect(icons).toHaveCount(4);
  const names = await icons.evaluateAll((svgs) =>
    svgs.map((svg) => [...svg.classList].filter((c) => c.startsWith('lucide-') && c !== 'lucide-icon').sort().join(' ')),
  );
  expect(new Set(names).size, `four different lucide icons: ${names.join(', ')}`).toBe(4);
  expect(names[0]).toContain('lucide-key-round');
  expect(names[1]).toContain('lucide-book-check');
  expect(names[2]).toContain('lucide-library');
  expect(names[3]).toContain('lucide-list-checks');
});

test('Schedule: on a tablet the day strip is seven equal tiles across the page column; a phone keeps the scrolling strip', async ({ page, as }) => {
  await as('vienne');
  await page.setViewportSize(IPAD_PORTRAIT);
  await settle(page, '/admin/schedule');
  const strip = main(page).getByRole('tablist', { name: 'Day' });
  const tabs = strip.getByRole('tab');
  await expect(tabs).toHaveCount(7);
  await expect(strip.getByRole('tab', { selected: true })).toHaveCount(1);

  const { stripWidth, column, display } = await strip.evaluate((el) => {
    const page = el.closest('.kid-page') as HTMLElement;
    const cs = getComputedStyle(page);
    const zoom = (page as HTMLElement & { currentCSSZoom?: number }).currentCSSZoom ?? 1;
    // The page column: the page's content box, on screen (getBoundingClientRect is already zoomed).
    const column = page.getBoundingClientRect().width - (parseFloat(cs.paddingLeft) + parseFloat(cs.paddingRight)) * zoom;
    return { stripWidth: el.getBoundingClientRect().width, column, display: getComputedStyle(el).display };
  });
  expect(display).toBe('grid');
  expect(Math.abs(stripWidth - column), `strip ${stripWidth}px, page column ${column}px`).toBeLessThanOrEqual(2);
  const widths = await tabs.evaluateAll((els) => els.map((t) => t.getBoundingClientRect().width));
  expect(Math.max(...widths) - Math.min(...widths), `tile widths ${widths.join(', ')}`).toBeLessThanOrEqual(1);

  // Picking a day still works.
  await tabs.nth(3).click();
  await expect(tabs.nth(3)).toHaveAttribute('aria-selected', 'true');

  await page.setViewportSize(PHONE);
  await expect(strip).toHaveCSS('display', 'flex');
  await expect(strip).toHaveCSS('overflow-x', 'auto');
  await expect(tabs).toHaveCount(7);
});

test('Settings at 390: each hours row keeps "Remove window" on its selects’ row, the chips below', async ({ page, as }) => {
  await as('vienne');
  await page.setViewportSize(PHONE);
  await settle(page, '/admin/settings');
  const removes = main(page).getByRole('button', { name: 'Remove window' });
  const starts = main(page).getByRole('combobox', { name: 'Start' });
  const ends = main(page).getByRole('combobox', { name: 'End' });
  const offers = main(page).getByRole('group', { name: 'Offer' });
  const n = await removes.count();
  expect(n, 'the demo has weekly hours').toBeGreaterThan(0);
  await expect(starts).toHaveCount(n);
  for (let i = 0; i < n; i++) {
    await removes.nth(i).scrollIntoViewIfNeeded();
    const x = await box(removes.nth(i));
    const s = await box(starts.nth(i));
    const e = await box(ends.nth(i));
    expect(Math.abs(x.y - s.y), `row ${i + 1}: Remove window's top ${x.y}, Start's ${s.y}`).toBeLessThanOrEqual(4);
    expect(Math.abs(e.y - s.y), `row ${i + 1}: End beside Start`).toBeLessThanOrEqual(1);
    expect(x.x + x.width, `row ${i + 1}: Remove window on screen`).toBeLessThanOrEqual(PHONE.width);
    expect(e.width, `row ${i + 1}: the selects share the row equally`).toBeCloseTo(s.width, 0);
    const o = await box(offers.nth(i));
    expect(o.y, `row ${i + 1}: In person / Video call on the row below`).toBeGreaterThanOrEqual(s.y + s.height);
  }
});

test('Families at 390: every Show option is on screen; at 1280 they are one row', async ({ page, as }) => {
  await as('vienne');
  await page.setViewportSize(PHONE);
  await settle(page, '/admin/families');
  const show = main(page).getByRole('radiogroup', { name: 'Show' });
  const options = show.getByRole('radio');
  await expect(options).toHaveText(['Everyone', 'K–2', 'Grades 3–7', 'Needs the book']);
  for (const option of await options.all()) {
    const b = await box(option);
    expect(b.x, `${await option.textContent()} starts on screen`).toBeGreaterThanOrEqual(0);
    expect(b.x + b.width, `${await option.textContent()} ends on screen`).toBeLessThanOrEqual(PHONE.width);
    // Not clipped by the filter either.
    expect(await option.evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
  }
  await options.last().click();
  await expect(options.last()).toHaveAttribute('aria-checked', 'true');

  await page.setViewportSize({ width: 1280, height: 800 });
  await expect(show).toHaveCSS('flex-wrap', 'nowrap');
  const tops = await options.evaluateAll((els) => els.map((el) => Math.round(el.getBoundingClientRect().top)));
  expect(new Set(tops).size, `one row at 1280: ${tops.join(', ')}`).toBe(1);
});

async function textSize(db: Db, size: TextSize) {
  await db.user.update({ where: { id: 'u_ana' }, data: { textSize: size } });
}

for (const size of ['LARGE', 'XLARGE'] as const) {
  test(`Request a session at 390, ${size} text: every Video call time is on one line`, async ({ page, as, db }) => {
    await textSize(db, size);
    try {
      await as('ana');
      await page.setViewportSize(PHONE);
      await settle(page, '/parent/sessions');
      await page.getByRole('button', { name: 'Request a session' }).first().click();
      const drawer = page.getByRole('dialog', { name: /Request a session/ });
      await expect(drawer.getByRole('radiogroup', { name: 'Day' }).getByRole('radio').first()).toBeVisible();
      await drawer.getByRole('radiogroup', { name: 'How' }).getByRole('radio', { name: 'Video call' }).click();
      await page.waitForLoadState('networkidle');

      // The first day with open video times.
      const days = drawer.getByRole('radiogroup', { name: 'Day' }).getByRole('radio');
      const times = drawer.getByRole('radiogroup', { name: /times$/ }).getByRole('radio');
      for (let i = 0; i < (await days.count()) && (await times.count()) === 0; i++) {
        await days.nth(i).click();
        await page.waitForLoadState('networkidle');
      }
      await expect(times.first()).toBeVisible();

      const lines = await times.evaluateAll((buttons) =>
        buttons.map((b) => {
          const range = document.createRange();
          range.selectNodeContents(b);
          const rows = new Set([...range.getClientRects()].filter((r) => r.width > 0).map((r) => Math.round(r.top)));
          return { text: b.textContent?.trim(), rows: rows.size, clipped: b.scrollWidth > b.clientWidth + 1 };
        }),
      );
      expect(lines.length).toBeGreaterThan(0);
      for (const l of lines) {
        expect(l.rows, `"${l.text}" is on one line`).toBe(1);
        expect(l.clipped, `"${l.text}" isn't cut off`).toBe(false);
      }
    } finally {
      await textSize(db, 'NORMAL');
    }
  });
}
