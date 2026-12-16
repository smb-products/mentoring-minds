import { DEMO_PASSWORD } from '../../prisma/data';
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
  // Their own bell (Javaris, 2026-12-12: CHANGES.md): session and homework news.
  await expect(kid.getByRole('button', { name: /^(Alerts|Notifications)/ }).first()).toBeVisible();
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

test('two tabs: what she does in a tab goes to the account that tab shows, never another family’s', async ({ page, as, db, context }) => {
  await as('vienne');
  const open = async (tab: typeof page, id: string, name: string) => {
    await tab.goto(`/admin/families/${id}`);
    await tab.getByRole('button', { name: `Open ${name}’s account` }).click();
    await tab.waitForURL('**/parent/home');
    await expect(tab.locator('[data-acting]')).toContainText(`You’re in ${name}’s account.`);
  };
  await open(page, 'u_ana', 'Ana Mendoza');
  await page.goto('/parent/messages');
  await page.getByRole('textbox').fill('For Ana only');

  const second = await context.newPage();
  await open(second, 'u_grace', 'Grace Kim');

  // The first tab still shows Ana: it reloads as Grace instead of sending Ana's message into Grace's thread.
  await page.evaluate(() => [...document.querySelectorAll('button')].find((b) => /send/i.test(b.getAttribute('aria-label') ?? b.textContent ?? ''))?.click());
  await expect(page.locator('[data-acting]')).toContainText('You’re in Grace Kim’s account.');
  expect(await db.message.count({ where: { body: 'For Ana only' } })).toBe(0);

  // Back to her own account in one tab: the other follows.
  await second.getByRole('button', { name: 'Back to my account' }).click();
  await second.waitForURL('**/admin/families/u_grace');
  await page.bringToFront();
  // bringToFront fires visibilitychange, and the acting bar may already be moving this tab to Today; then the
  // focus event isn't needed and its page is gone (T1: 4 of 30 runs).
  await page.evaluate(() => window.dispatchEvent(new Event('focus'))).catch((e: Error) => {
    if (!/context was destroyed|navigat/i.test(e.message)) throw e;
  });
  await page.waitForURL('**/admin/today');
});

test('a child whose family is paused is told so, and is back in once it isn’t', async ({ page, db }) => {
  const { passwordHash } = await db.user.findUniqueOrThrow({ where: { id: 'u_daniel' } });
  const login = await db.user.create({ data: { name: 'Sofia Reyes', username: 'sofia.reyes', passwordHash, role: 'STUDENT', status: 'ACTIVE' } });
  await db.student.update({ where: { id: 's_sofia' }, data: { loginId: login.id } });
  await db.user.update({ where: { id: 'u_daniel' }, data: { status: 'PAUSED' } });
  await page.goto('/sign-in');
  await page.getByLabel('Email or username').fill('sofia.reyes');
  await page.getByLabel('Password').fill(DEMO_PASSWORD);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await page.waitForURL('**/student/home');
  for (const path of ['/student/home', '/student/learning', '/student/book', '/student/stars']) {
    await page.goto(path);
    await expect(main(page).getByText('Your account is taking a break.'), path).toBeVisible();
  }
  await db.user.update({ where: { id: 'u_daniel' }, data: { status: 'ACTIVE' } });
  await page.goto('/student/home');
  await expect(main(page).getByText('Ready for some math?')).toBeVisible();
  // Paused again while she's in the app.
  await db.user.update({ where: { id: 'u_daniel' }, data: { status: 'PAUSED' } });
  await page.getByRole('link', { name: 'My stars' }).click();
  await expect(main(page).getByText('Your account is taking a break.')).toBeVisible();
});

test('a parent with no children yet: she can open their account, and get back', async ({ page, as, db }) => {
  await db.user.create({ data: { id: 'u_nokids', name: 'Nora Kidless', username: 'nora.kidless', role: 'PARENT', status: 'ACTIVE' } });
  await as('vienne');
  await page.goto('/admin/families/u_nokids');
  await page.getByRole('button', { name: 'Open Nora Kidless’s account' }).click();
  await page.waitForURL('**/parent/home');
  await page.waitForLoadState('networkidle');
  await page.getByRole('button', { name: 'Back to my account' }).click();
  await page.waitForURL('**/admin/families/u_nokids');
});
