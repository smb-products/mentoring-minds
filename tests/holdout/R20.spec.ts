import type { Locator, Page } from '@playwright/test';
import { DEMO_PASSWORD } from '../../prisma/data';
import { expect, freshData, test } from '../e2e/support/fixtures';
import { main, openAccount, waitingForApproval } from '../e2e/support/ui';

/** R20 holdouts: a child's and a waiting parent's links on a phone in landscape, and Sign out from the two-across menu. */
freshData();

const SIZES = [{ width: 844, height: 390 }, { width: 667, height: 375 }];
const rail = (page: Page) => page.getByRole('complementary', { name: 'Main navigation' });
const linkNamed = (page: Page, label: string) => rail(page).getByRole('link', { name: new RegExp(`^${label}\\b`) });

async function openRail(page: Page, width: number) {
  await expect(main(page).locator('h1, [role=status]').first()).toBeVisible();
  if (width >= 768) return;
  await page.getByRole('button', { name: 'Open menu' }).click();
  const menu = page.getByRole('dialog', { name: 'Menu', exact: true });
  await expect(menu).toBeVisible();
  await menu.evaluate((el) => Promise.all(el.getAnimations().map((a) => a.finished)));
}

const onScreen = async (l: Locator) => {
  await expect(l).toHaveCount(1);
  await expect(l).toBeInViewport({ ratio: 0.99 });
};

test('a child at Extra large sees every link and Sign out, and no grown-up’s link', async ({ page, db }) => {
  const { passwordHash } = await db.user.findUniqueOrThrow({ where: { id: 'u_ana' } });
  const login = await db.user.create({ data: { name: 'Mateo Mendoza', username: 'mateo.r20h', passwordHash, role: 'STUDENT', status: 'ACTIVE', textSize: 'XLARGE' } });
  await db.student.update({ where: { id: 's_mateo' }, data: { loginId: login.id } });
  await page.setViewportSize(SIZES[0]);
  await page.goto('/sign-in');
  await page.getByLabel('Email or username').fill('mateo.r20h');
  await page.getByLabel('Password').fill(DEMO_PASSWORD);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await page.waitForURL('**/student/home');
  for (const viewport of SIZES) {
    await page.setViewportSize(viewport);
    await page.goto('/student/home');
    await openRail(page, viewport.width);
    for (const label of ['Home', 'Homework', 'My book', 'My stars']) await onScreen(linkNamed(page, label));
    await expect(rail(page).locator('a[href^="/parent"], a[href^="/admin"]')).toHaveCount(0);
    const account = await openAccount(page);
    // The sheet is taller than the screen, so it scrolls to Sign out.
    const signOut = account.getByRole('button', { name: /sign out/i });
    await signOut.scrollIntoViewIfNeeded();
    await expect(signOut).toBeInViewport({ ratio: 1 });
  }
});

test('a parent still waiting sees all five links, and Sign out from the menu signs them out', async ({ page, as, db }) => {
  await waitingForApproval(db);
  await db.user.update({ where: { id: 'u_tom' }, data: { textSize: 'XLARGE' } });
  await page.setViewportSize(SIZES[0]);
  await as('tom');
  for (const viewport of SIZES) {
    await page.setViewportSize(viewport);
    await page.goto('/parent/home');
    await openRail(page, viewport.width);
    for (const label of ['Home', 'Sessions', 'Learning', 'Progress', 'Messages']) await onScreen(linkNamed(page, label));
  }
  const account = await openAccount(page);
  const signOut = account.getByRole('button', { name: /sign out/i });
  await signOut.scrollIntoViewIfNeeded();
  await expect(signOut).toBeInViewport({ ratio: 1 });
  await signOut.click();
  await page.waitForURL((url) => !url.pathname.startsWith('/parent'));
  await page.goto('/parent/home');
  await page.waitForURL('**/sign-in**');
});
