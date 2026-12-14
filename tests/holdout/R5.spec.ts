/**
 * R5 holdouts: the spacing pass with the things a parent can bring to it. A long typed answer on a phone, and
 * Grace or a preview parent opening Ana's homework.
 */
import type { Page } from '@playwright/test';
import { expect, freshData, openAs, test } from '../e2e/support/fixtures';
import { main } from '../e2e/support/ui';

freshData();

const PHONE = { width: 390, height: 844 };

async function settle(page: Page, url: string) {
  await page.goto(url);
  await expect(page.locator('[aria-busy="true"]')).toHaveCount(0, { timeout: 15_000 });
  await page.waitForLoadState('networkidle');
  await expect(main(page)).toBeVisible();
}

/** The page itself, not the scrollers inside it (chips and day strips scroll sideways on purpose). */
const sideways = (page: Page) =>
  page.evaluate(() => {
    let scroller = document.querySelector('h1')?.parentElement ?? null;
    while (scroller && getComputedStyle(scroller).overflowY !== 'auto') scroller = scroller.parentElement;
    return [document.documentElement, document.body, scroller].some((el) => !!el && el.scrollWidth > el.clientWidth);
  });

test('a long answer on a phone stays in its row, with no area tag and nothing sideways', async ({ page, as, db }) => {
  const graded = await db.submission.findFirstOrThrow({ where: { status: 'GRADED', student: { parentId: 'u_ana' }, assignment: { kind: 'BOOK' } }, orderBy: { id: 'asc' } });
  const answers = (graded.answers as { number: number; value: string }[]).map((a, i) => (i === 0 ? { ...a, value: '123456789/987654321' } : a));
  await db.submission.update({ where: { id: graded.id }, data: { answers } });
  await page.setViewportSize(PHONE);
  await as('ana');
  await settle(page, `/parent/learning/${graded.id}`);

  const list = main(page).locator('section', { has: page.getByRole('heading', { name: 'Answers', exact: true }) });
  await expect(list.getByText('123456789/987654321')).toBeVisible();
  for (const tag of await list.locator('li span[title]').all()) await expect(tag).toBeHidden();
  expect(await sideways(page)).toBe(false);
});

test('Grace and a preview parent opening Ana’s homework on a phone get no answers and no name', async ({ browser, db }) => {
  const graded = await db.submission.findFirstOrThrow({ where: { status: 'GRADED', student: { parentId: 'u_ana' }, assignment: { kind: 'BOOK' } } });
  for (const who of ['grace', 'tom'] as const) {
    const s = await openAs(browser, who, { viewport: PHONE });
    await s.page.goto(`/parent/learning/${graded.id}`);
    await expect(s.page.getByText(who === 'grace' ? 'We couldn’t find that assignment' : 'invite code').first()).toBeVisible();
    await s.page.waitForLoadState('networkidle');
    await expect(s.page.getByRole('heading', { name: 'Answers', exact: true })).toHaveCount(0);
    expect(await s.page.content()).not.toMatch(/Mateo|Lucia|Mendoza|Answered/);
    expect(s.errors).toEqual([]);
    await s.close();
  }
});
