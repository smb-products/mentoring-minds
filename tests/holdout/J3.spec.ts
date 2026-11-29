import { expect, freshData, test } from '../e2e/support/fixtures';

/**
 * J3 holdout: a stranger on a phone. Get started really reaches account creation, the renamed form still refuses
 * empty input and drops a bot's, and neither public page shows anything of a family's.
 */
freshData();

const PRIVATE = /\b(Mateo|Lucia|Noah|Sofia|Jordan|Mendoza|Reyes)\b|Grace Kim|Tom Hughes|MM-[A-Z0-9]{4}\b|meet\.google|zoom\.us/;

test('on a narrow phone, the hero’s Get started opens account creation, and nothing public names a family', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  for (const path of ['/', '/privacy']) {
    await page.goto(path);
    await expect(page.locator('main')).toBeVisible();
    expect(await page.content(), path).not.toMatch(PRIVATE);
    await expect(page.locator('body'), path).not.toContainText(/Request an invite|Have a code\?|Send request/);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth), path).toBe(true);
  }
  await page.goto('/');
  await page.locator('main').getByRole('link', { name: 'Get started' }).click();
  await expect(page).toHaveURL(/\/sign-in\?mode=new$/);
  await expect(page.getByRole('button', { name: 'Create account' })).toBeVisible();
  await expect(page.getByLabel('Your name')).toBeVisible();
  await expect(page.getByLabel('Invite code (optional)')).toHaveValue('');
});

test('Questions? Message Vienne: an empty send says what to fix, and a bot’s filled honeypot stores nothing', async ({ page, db }) => {
  const before = await db.inviteRequest.count();
  await page.goto('/#request-invite');
  const panel = page.locator('section#request-invite');
  const form = panel.getByRole('form', { name: 'Questions? Message Mrs. Elliott' });
  await form.getByRole('button', { name: 'Send message' }).click();
  await expect(form.getByRole('alert')).not.toBeEmpty();
  await expect(panel.getByRole('status')).toHaveCount(0);
  expect(await db.inviteRequest.count()).toBe(before);

  await form.getByLabel('Parent name').fill('Robo Sender');
  await form.getByLabel('Email').fill('robo.sender@example.com');
  await form.getByLabel(/Child.s grade/).selectOption({ label: 'Grade 1' });
  await form.locator('input[name=website]').evaluate((el: HTMLInputElement) => (el.value = 'http://spam.example.com'));
  await form.getByRole('button', { name: 'Send message' }).click();
  await expect(panel.getByRole('status')).toHaveText('Thanks. Mrs. Elliott will email you soon.');
  await expect(panel).not.toContainText(/Robo|robo\.sender/);
  expect(await db.inviteRequest.count()).toBe(before);
});
