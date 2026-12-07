import type { Locator, Page } from '@playwright/test';
import type { e2eDb } from './support/db';
import { expect, freshData, test } from './support/fixtures';
import { chooseChild, main } from './support/ui';

/**
 * R5: spacing pass 2 on the parent screens (look only). At 390×844 a graded homework page's Answers list
 * shows the mark, the number and "Answered …" only (no area tag, nothing overlapping), a child chip has
 * 8px left padding, the request drawer's place cards are 10px apart with 12px top and bottom padding, and
 * no parent screen scrolls sideways. At 1280 the area tags are back. The fixture fails on console errors.
 *
 * The pixel sizes are Tailwind's at a 16px root (pl-2, gap-2.5, py-3). This app's root is 15px
 * (globals.css), so they're checked in rem: 0.5rem, 0.625rem and 0.75rem (7.5px, 9.375px and 11.25px here).
 */
freshData();

type Db = ReturnType<typeof e2eDb>;
const PHONE = { width: 390, height: 844 };

/** The root font size in px, so a rem size can be compared with a computed style. */
const rootPx = (page: Page) => page.evaluate(() => parseFloat(getComputedStyle(document.documentElement).fontSize));

async function gradedBook(db: Db) {
  return db.submission.findFirstOrThrow({
    where: { status: 'GRADED', student: { parentId: 'u_ana' }, assignment: { kind: 'BOOK' } },
    include: { student: true },
    orderBy: { id: 'asc' },
  });
}

async function settle(page: Page, url: string) {
  await page.goto(url);
  await expect(page.locator('[aria-busy="true"]'), `${url} never finished loading`).toHaveCount(0, { timeout: 15_000 });
  await page.waitForLoadState('networkidle');
  await expect(main(page).getByRole('heading', { level: 1 })).toBeVisible();
}

/** The rows of the homework page's Answers list. */
const answerRows = (page: Page): Locator =>
  main(page).locator('section', { has: page.getByRole('heading', { name: 'Answers', exact: true }) }).locator('ol > li');

/** The area tag in an answer row: AreaTag carries the area's full name as its title. */
const areaTags = (page: Page) => answerRows(page).locator('span[title]');

test('phone: the Answers list shows no area tag, and "Answered …" overlaps nothing in its row @phone', async ({ page, as, db }) => {
  await page.setViewportSize(PHONE);
  const graded = await gradedBook(db);
  await as('ana');
  await settle(page, `/parent/learning/${graded.id}`);

  const rows = answerRows(page);
  await expect(rows.first()).toBeVisible();
  expect(await areaTags(page).count(), 'the seeded answers have areas').toBeGreaterThan(0);
  for (const tag of await areaTags(page).all()) await expect(tag).toBeHidden();

  const clashes = await rows.evaluateAll((lis) =>
    lis.flatMap((li, i) => {
      const kids = [...li.children] as HTMLElement[];
      const text = kids.find((k) => /^(Answered|Written answer)/.test(k.textContent?.trim() ?? ''));
      if (!text) return [`row ${i + 1} has no answer text`];
      const range = document.createRange();
      range.selectNodeContents(text);
      const t = range.getBoundingClientRect();
      return kids
        .filter((k) => k !== text)
        .map((k) => k.getBoundingClientRect())
        .filter((b) => b.width > 0 && b.height > 0)
        .filter((b) => t.left < b.right - 0.5 && b.left < t.right - 0.5 && t.top < b.bottom - 0.5 && b.top < t.bottom - 0.5)
        .map(() => `row ${i + 1}: "${text.textContent?.trim()}" overlaps another element`);
    }),
  );
  expect(clashes).toEqual([]);
});

test('at 1280 the area tags are visible again in the Answers list', async ({ page, as, db }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  const graded = await gradedBook(db);
  await as('ana');
  await settle(page, `/parent/learning/${graded.id}`);
  await expect(answerRows(page).first()).toBeVisible();
  expect(await areaTags(page).count()).toBeGreaterThan(0);
  for (const tag of await areaTags(page).all()) await expect(tag).toBeVisible();
});

test('phone: a child chip has 8px left padding @phone', async ({ page, as }) => {
  await page.setViewportSize(PHONE);
  await as('ana');
  await settle(page, '/parent/home');
  const chip = page.getByRole('tablist', { name: 'Choose a child' }).getByRole('tab').first();
  await expect(chip).toBeVisible();
  const left = await chip.evaluate((el) => parseFloat(getComputedStyle(el).paddingLeft));
  expect(left / (await rootPx(page)), 'pl-2 is 0.5rem (8px at a 16px root)').toBeCloseTo(0.5, 3);
});

test('phone: the request drawer’s place cards are 10px apart with 12px top and bottom padding @phone', async ({ page, as }) => {
  await page.setViewportSize(PHONE);
  await as('ana');
  await settle(page, '/parent/sessions');
  await page.getByRole('button', { name: 'Request a session' }).first().click();
  const drawer = page.getByRole('dialog', { name: /Request a session/ });
  const cards = drawer.getByRole('radiogroup', { name: 'Where' }).getByRole('radio');
  await expect(cards.nth(1)).toBeVisible();

  const a = (await cards.nth(0).boundingBox())!;
  const b = (await cards.nth(1).boundingBox())!;
  const rem = await rootPx(page);
  expect((b.x - (a.x + a.width)) / rem, 'gap-2.5 is 0.625rem (10px at a 16px root)').toBeCloseTo(0.625, 1);
  for (const card of await cards.all()) {
    const pad = await card.evaluate((el) => [parseFloat(getComputedStyle(el).paddingTop), parseFloat(getComputedStyle(el).paddingBottom)]);
    for (const p of pad) expect(p / rem, 'py-3 is 0.75rem (12px at a 16px root)').toBeCloseTo(0.75, 3);
  }
});

test('phone: nothing scrolls sideways on Home, Sessions, Learning, a homework page, Progress or Messages @phone', async ({ page, as, db }) => {
  await page.setViewportSize(PHONE);
  const graded = await gradedBook(db);
  await as('ana');
  for (const url of ['/parent/home', '/parent/sessions', '/parent/learning', `/parent/learning/${graded.id}`, '/parent/progress', '/parent/messages']) {
    await settle(page, url);
    if (url === '/parent/progress') await chooseChild(page, graded.student.firstName);
    const widths = await page.evaluate(() => {
      const h1 = document.querySelector('main h1') ?? document.querySelector('h1');
      let scroller = h1?.parentElement ?? null;
      while (scroller && getComputedStyle(scroller).overflowY !== 'auto') scroller = scroller.parentElement;
      return [document.documentElement, document.body, scroller].filter(Boolean).map((el) => ({ scroll: el!.scrollWidth, client: el!.clientWidth }));
    });
    for (const w of widths) expect(w.scroll, `${url} scrolls sideways`).toBeLessThanOrEqual(w.client);
  }
});
