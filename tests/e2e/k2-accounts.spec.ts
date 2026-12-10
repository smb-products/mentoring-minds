import { expect, freshData, test, watchErrors } from './support/fixtures';
import { main } from './support/ui';

/** K2: Mrs. Elliott makes a family's sign-ins, a child signs in with theirs, and she opens a family's account. */
freshData();

test('she adds a family, and the child signs in with the username and password she was given', async ({ page, as, browser }) => {
  await as('vienne');
  await page.goto('/admin/families');
  await page.getByRole('button', { name: 'Add family' }).click();
  const drawer = page.getByRole('dialog', { name: 'Add a family' });
  await drawer.getByLabel('Parent’s name').fill('Elena Rivera');
  await drawer.getByLabel('First name').fill('Leo');
  await drawer.getByLabel('Last name').fill('Rivera');
  await drawer.getByRole('button', { name: 'Create sign-ins' }).click();

  const cards = page.locator('[data-login-card]');
  await expect(cards).toHaveCount(2);
  const [username, password] = await cards.nth(1).locator('dd').allTextContents();
  expect(username).toBe('leo.rivera');

  const context = await browser.newContext();
  const kid = await context.newPage();
  const errors = watchErrors(kid);
  await kid.goto('/sign-in');
  await kid.getByLabel('Email or username').fill(username);
  await kid.getByLabel('Password').fill(password);
  await kid.getByRole('button', { name: 'Sign in', exact: true }).click();
  await kid.waitForURL('**/student/home');
  await expect(main(kid).getByText('You’re all caught up!')).toBeVisible();
  for (const [link, heading] of [['Homework', 'Homework'], ['My book', 'My book'], ['My stars', 'My stars']]) {
    await kid.getByRole('link', { name: link }).click();
    await expect(main(kid).getByRole('heading', { level: 1, name: heading })).toBeVisible();
  }
  // Nobody else's pages.
  for (const path of ['/admin/today', '/parent/home']) {
    await kid.goto(path);
    await kid.waitForURL('**/student/home');
  }
  await expect(kid.getByRole('button', { name: /Alerts|Notifications/ })).toHaveCount(0);
  expect(errors).toEqual([]);
  await context.close();
});

test('she opens a parent’s account, does something as them, and comes back', async ({ page, as, db }) => {
  await as('vienne');
  await page.goto('/admin/families/u_ana');
  await page.getByRole('button', { name: 'Open Ana Mendoza’s account' }).click();
  await page.waitForURL('**/parent/home');
  await expect(page.locator('[data-acting]')).toContainText('You’re in Ana Mendoza’s account.');

  await page.goto('/parent/messages');
  await page.getByRole('textbox').fill('Running late today');
  await page.getByRole('button', { name: 'Send' }).click();
  await expect.poll(() => db.message.count({ where: { senderId: 'u_ana', body: 'Running late today' } })).toBe(1);

  // Her own pages stay hers meanwhile.
  await page.goto('/admin/families');
  await expect(main(page).getByRole('heading', { level: 1, name: 'Families' })).toBeVisible();
  await expect(page.locator('[data-acting]')).toHaveCount(0);

  await page.goto('/parent/home');
  await page.getByRole('button', { name: 'Back to my account' }).click();
  await page.waitForURL('**/admin/families/u_ana');
  await page.goto('/parent/home');
  await page.waitForURL('**/admin/today');
});
