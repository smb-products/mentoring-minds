import type { Page } from '@playwright/test';
import { expect, freshData, test } from './support/fixtures';
import { main } from './support/ui';

/**
 * The kids look (docs/DESIGN.md → Kids look): the opening plays once and gets out of the way, the sidebar's white
 * pill stays inside the sidebar, and the logo is in the app.
 */
freshData();

const opening = (page: Page) => page.locator('[data-opening-show]');

test.describe('with motion', () => {
  test.use({ contextOptions: { reducedMotion: 'no-preference' } });

  test('the opening plays on the first page, leaves by itself, and not again on the next page of the same visit', async ({ page }) => {
    await page.goto('/');
    await expect(opening(page)).toBeVisible();
    await expect(opening(page)).toHaveCount(0, { timeout: 10_000 });
    await expect(page.locator('html')).not.toHaveAttribute('data-opening');
    await page.getByRole('link', { name: 'Sign in', exact: true }).first().click();
    await expect(page.getByRole('button', { name: 'Sign in', exact: true })).toBeVisible();
    await page.reload();
    await expect(page.getByRole('button', { name: 'Sign in', exact: true })).toBeVisible();
    await expect(opening(page)).toHaveCount(0);
  });

  test('a tap skips it', async ({ page }) => {
    await page.goto('/sign-in');
    await opening(page).click();
    await expect(opening(page)).toHaveCount(0, { timeout: 1_500 });
    await page.locator('input[name=email]').fill('ana@example.com');
  });

  test('a link straight to a section, and the privacy page, open without it', async ({ page }) => {
    for (const url of ['/privacy', '/#request-invite']) {
      await page.goto(url);
      await page.waitForLoadState('networkidle');
      await expect(opening(page), url).toHaveCount(0);
    }
  });
});

test('no opening for people who ask for less motion', async ({ page }) => {
  await page.goto('/');
  await page.waitForLoadState('networkidle');
  await expect(opening(page)).toHaveCount(0);
});

test('the sidebar shows the logo, and the selected link sits evenly inside it on every page and text size', async ({ page, as, db }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  for (const textSize of ['NORMAL', 'XLARGE'] as const) {
    await db.user.update({ where: { id: 'u_ana' }, data: { textSize } });
    await as('ana');
    for (const url of ['/parent/home', '/parent/learning', '/parent/messages']) {
      await page.goto(url);
      await expect(main(page).getByRole('heading', { level: 1 })).toBeVisible();
      const sidebar = page.getByRole('complementary', { name: 'Main navigation' });
      await expect(sidebar.locator('.kid-badge img').first()).toBeVisible();
      const s = (await sidebar.boundingBox())!;
      const a = (await sidebar.locator('a[aria-current="page"]').boundingBox())!;
      const left = a.x - s.x;
      const right = s.x + s.width - (a.x + a.width);
      expect(left, `${url} left`).toBeGreaterThanOrEqual(6);
      expect(right, `${url} right`).toBeGreaterThanOrEqual(6);
      expect(Math.abs(left - right), `${url} is even on both sides`).toBeLessThanOrEqual(2);
    }
  }
});
