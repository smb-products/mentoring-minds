import { expect, openAs, requires, test, watchErrors } from './support/fixtures';
import { main } from './support/ui';

/**
 * Invite links (2026-12-01, CHANGES.md): Vienne makes an invite and gets a link to email or text. The parent opens
 * it, creates an account from it, and is in with the children she planned. A spent link says so. A sign-up without
 * a link adds their children, then waits on a card until Vienne approves them.
 */
requires('families', 'invites', 'notifications');

const PASSWORD = 'family-password-1';

test('invite → link → the parent creates an account from it and is in; the spent link then says it doesn’t work', async ({ page, as, db, browser }) => {
  await as('vienne');
  await page.goto('/admin/families');
  await page.getByRole('button', { name: 'Invite family' }).first().click();
  const dialog = page.getByRole('dialog', { name: /Invite a family/ });
  await expect(dialog.getByText('You’ll get a link to email or text the parent. They sign up from it and they’re in.')).toBeVisible();
  await dialog.getByLabel('Parent’s name').fill('Lena Moreau');
  await dialog.getByLabel('Email (optional)').fill('lena.moreau@example.com');
  await dialog.getByLabel('Mobile (optional)').fill('(305) 555-0199');
  await expect(dialog.getByText('Where Text it sends the link.')).toBeVisible();
  await dialog.getByLabel('First name').fill('Odile');
  await dialog.getByLabel('Grade').selectOption('2');
  await dialog.getByRole('button', { name: 'Create invite link' }).click();
  const ready = page.getByRole('dialog', { name: /Invite ready/ });
  const link = (await ready.locator('[data-invite-link]').textContent())!.trim();
  expect(link).toMatch(/^https?:\/\/[^/]+\/join\/[A-Za-z0-9_-]{32}$/);
  await expect(ready.getByText(/MM-[A-Z0-9]{4}/)).toHaveCount(0); // no code is shown
  await ready.getByRole('button', { name: 'Done' }).click();

  // The Invites tab: no code, and the two actions.
  await page.getByRole('tab', { name: /Invites/ }).click();
  await expect(main(page).getByRole('button', { name: 'Send a new link' }).first()).toBeVisible();
  await expect(main(page).getByRole('button', { name: 'Cancel invite' }).first()).toBeVisible();
  await expect(main(page)).not.toContainText(/MM-••/);

  // Lena, in her own browser.
  const context = await browser.newContext({ timezoneId: 'America/New_York' });
  const lena = await context.newPage();
  const errors = watchErrors(lena);
  const path = new URL(link).pathname;
  try {
    await lena.goto(path);
    await expect(lena.getByRole('heading', { name: 'Welcome, Lena' })).toBeVisible();
    await expect(lena.getByText('Mrs. Elliott set up your family for Odile. Create your account and you’re in.')).toBeVisible();
    await expect(lena.locator('meta[name=robots]')).toHaveAttribute('content', /noindex/);
    await expect(lena.getByLabel('Your name')).toHaveValue('Lena Moreau');
    await expect(lena.getByLabel('Email')).toHaveValue('lena.moreau@example.com');
    await lena.getByLabel('Choose a password').fill(PASSWORD);
    await lena.getByRole('button', { name: 'Create account' }).click();
    await lena.waitForURL('**/parent/home');
    await expect(main(lena)).toContainText('Odile');
    await expect(lena.locator('[data-waiting-for-approval]')).toHaveCount(0);
    await expect(lena.getByRole('heading', { name: 'Add your child' })).toHaveCount(0);
    const user = await db.user.findUniqueOrThrow({ where: { email: 'lena.moreau@example.com' }, include: { students: true } });
    expect(user.status).toBe('ACTIVE');
    expect(user.students.map((s) => [s.firstName, s.grade])).toEqual([['Odile', 2]]);
    expect(errors).toEqual([]);
  } finally {
    await context.close();
  }

  // The spent link, signed out.
  const later = await browser.newContext({ timezoneId: 'America/New_York' });
  try {
    const p = await later.newPage();
    await p.goto(path);
    await expect(p.getByRole('heading', { name: 'This link doesn’t work anymore' })).toBeVisible();
    await expect(p.getByText('Invite links work once and expire after 14 days.')).toBeVisible();
    await expect(p.getByRole('link', { name: 'mentoringminds3@gmail.com' })).toHaveAttribute('href', /^mailto:mentoringminds3@gmail\.com\?subject=/);
    await expect(p.getByLabel('Choose a password')).toHaveCount(0);
  } finally {
    await later.close();
  }
});

test('without a link: sign up, add a child, wait on the card; Vienne approves and the card is gone', async ({ page, db, browser }) => {
  const email = `links.wait.${Date.now()}@example.com`;
  await page.goto('/sign-in?mode=new');
  await expect(page.getByText('For families. Mrs. Elliott approves new accounts. Got an invite link from her? Open it instead to skip the wait.')).toBeVisible();
  await page.getByLabel('Your name').fill('Theo Brandt');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
  await page.getByRole('button', { name: 'Create account' }).click();
  await page.waitForURL('**/parent/home');
  await expect(page.getByRole('heading', { name: 'Add your child' })).toBeVisible();
  await expect(page.getByText(/She approves new families herself, then you’re in/)).toBeVisible();
  await page.getByLabel('Child’s first name').first().fill('Ines');
  await page.getByLabel('Grade').first().selectOption('3');
  await page.getByRole('button', { name: 'Continue' }).click();
  await page.waitForURL('**/parent/home');

  const card = page.locator('[data-waiting-for-approval]');
  await expect(card.getByRole('heading', { name: 'Thanks, Theo. You’re almost in.' })).toBeVisible();
  await expect(card.getByRole('link', { name: 'mentoringminds3@gmail.com' })).toBeVisible();
  await expect(card.getByLabel('Invite code')).toBeHidden(); // folded away
  await card.getByText('Have an invite code?').click();
  await expect(card.getByLabel('Invite code')).toBeVisible();
  const parent = await db.user.findUniqueOrThrow({ where: { email } });
  expect(parent.status).toBe('PREVIEW');

  const vienne = await openAs(browser, 'vienne');
  try {
    await vienne.page.goto('/admin/families');
    await expect(main(vienne.page).getByText('Needs approval').first()).toBeVisible();
    await vienne.page.goto(`/admin/families/${parent.id}`);
    await vienne.page.getByRole('button', { name: 'Approve' }).click();
    await expect.poll(async () => (await db.user.findUniqueOrThrow({ where: { id: parent.id } })).status).toBe('ACTIVE');
    await expect(vienne.page.getByRole('button', { name: 'Approve' })).toHaveCount(0);
    expect(vienne.errors).toEqual([]);
  } finally {
    await vienne.close();
  }

  await page.reload();
  await expect(main(page)).toBeVisible();
  await expect(card).toHaveCount(0);
  const notice = await db.notification.findFirstOrThrow({ where: { userId: parent.id, type: 'ACCOUNT_APPROVED' } });
  expect(notice.title).toBe('You’re all set');
});
