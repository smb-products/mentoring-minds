import type { Page } from '@playwright/test';
import { expect, freshData, test } from '../e2e/support/fixtures';
import { openAccount, waitingForApproval } from '../e2e/support/ui';

/** R9 holdouts: the exact breakpoints, and a PREVIEW parent and a signed-out visitor on a tablet. */
freshData();

const rail = (page: Page) => page.getByRole('complementary', { name: 'Main navigation' });
const width = async (page: Page) => (await rail(page).boundingBox())!.width;

test('no rail at 767, compact from 768 to 1023, the full sidebar at 1024', async ({ page, as, db }) => {
  await db.user.update({ where: { id: 'u_ana' }, data: { textSize: 'NORMAL' } });
  await page.setViewportSize({ width: 767, height: 1024 });
  await as('ana');
  await page.goto('/parent/home');
  await expect(page.getByRole('button', { name: 'Open menu' })).toBeVisible(); // R11: the phone's menu, no bottom bar
  await expect(rail(page)).toHaveCount(0);
  for (const w of [768, 1023]) {
    await page.setViewportSize({ width: w, height: 700 });
    await expect(rail(page)).toBeVisible();
    await expect.poll(() => width(page), { message: `${w}` }).toBeLessThanOrEqual(100);
    await expect(rail(page).getByText('Mentoring Minds', { exact: true })).toBeHidden();
  }
  await page.setViewportSize({ width: 1024, height: 768 });
  await expect.poll(() => width(page)).toBeGreaterThanOrEqual(230);
  expect(await width(page)).toBeLessThanOrEqual(234);
  await expect(rail(page).getByText('Mentoring Minds', { exact: true })).toBeVisible();
});

test('a PREVIEW parent on a tablet gets the compact rail and can sign out from it', async ({ page, as, db }) => {
  await waitingForApproval(db);
  await page.setViewportSize({ width: 820, height: 1180 });
  await as('tom');
  await page.goto('/parent/home');
  await expect(rail(page)).toBeVisible();
  expect(await width(page)).toBeLessThanOrEqual(110);
  const panel = await openAccount(page);
  await panel.getByRole('button', { name: /sign out/i }).click();
  await page.waitForURL((u) => !u.pathname.startsWith('/parent'));
  await page.goto('/parent/home');
  await expect(page).toHaveURL(/\/sign-in/);
  await expect(rail(page)).toHaveCount(0);
});
