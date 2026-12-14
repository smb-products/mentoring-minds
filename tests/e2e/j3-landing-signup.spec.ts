import { expect, freshData, test } from './support/fixtures';

/**
 * J3: getting started on the landing page, signed out, on a production build. Sign-up closed on 2026-12-09, so the
 * three steps start with messaging Mrs. Elliott, both Get started links go to her form, and the dark panel's
 * form is "Questions? Message Mrs. Elliott": L2's form under a new name, still sending through requestInvite.
 */
freshData();

const GET_STARTED = '#request-invite';
const THANKS = 'Thanks. Mrs. Elliott will email you soon.';
const STEPS: [string, string][] = [
  ['Message Mrs. Elliott', 'Tell her your child’s grade and what they need.'],
  ['Get your sign-in', 'She sets up your family and sends it to you.'],
  ['Book your first session', 'Pick a time, and Mrs. Elliott confirms it.'],
];

test('Getting started takes three steps: message Mrs. Elliott, get your sign-in, book your first session', async ({ page }) => {
  await page.goto('/');
  const steps = page.getByRole('region', { name: 'Getting started takes three steps' }).getByRole('listitem');
  await expect(steps).toHaveCount(3);
  for (let i = 0; i < 3; i++) {
    await expect(steps.nth(i).locator('[data-step-number]')).toHaveText(String(i + 1));
    await expect(steps.nth(i).getByRole('heading', { level: 3 })).toHaveText(STEPS[i][0]);
    await expect(steps.nth(i).getByRole('paragraph')).toHaveText(STEPS[i][1]);
  }
});

test('the header’s and the hero’s Get started go to the message form, and See rates stays', async ({ page }) => {
  await page.goto('/');
  const headerLink = page.locator('header').first().getByRole('navigation').getByRole('link', { name: 'Get started' });
  const hero = page.locator('main section').first();
  const heroLink = hero.getByRole('link', { name: 'Get started' });
  await expect(headerLink).toHaveAttribute('href', GET_STARTED);
  await expect(heroLink).toHaveAttribute('href', GET_STARTED);
  await expect(hero.getByRole('link', { name: 'Request an invite' })).toHaveCount(0);
  await expect(hero.getByRole('link', { name: 'See rates' })).toHaveAttribute('href', '#rates');

  for (const link of [headerLink, heroLink]) {
    await page.goto('/');
    await link.click();
    await expect(page).toHaveURL(/#request-invite$/);
    await expect(page.getByRole('form', { name: 'Questions? Message Mrs. Elliott' })).toBeInViewport();
  }
});

test('the dark panel is “Questions? Message Mrs. Elliott”: it sends, says thanks, and Sign in is there for families who have one', async ({ page, db }) => {
  await page.goto('/#request-invite');
  const panel = page.locator('section#request-invite');
  await expect(panel.getByRole('heading', { level: 2 })).toHaveText('Questions? Message Mrs. Elliott');
  await expect(panel).toContainText('Have a sign-in already? Sign in');
  await expect(panel).not.toContainText('Have a code?');
  await expect(panel.getByRole('link', { name: 'Sign in' })).toHaveAttribute('href', '/sign-in');
  await expect(page.getByRole('form', { name: 'Request an invite' })).toHaveCount(0);

  const form = panel.getByRole('form', { name: 'Questions? Message Mrs. Elliott' });
  await expect(form.locator('input[name=website]')).toHaveAttribute('tabindex', '-1');
  await form.getByLabel('Parent name').fill('Nadia Brooks');
  await form.getByLabel('Email').fill('nadia.brooks@example.com');
  await form.getByLabel('Phone (optional)').fill('305 555 0177');
  await form.getByLabel(/Child.s grade \(K–7\)/).selectOption({ label: 'Grade 4' });
  await form.getByLabel('Message').fill('Do you have Saturday times?');
  await form.getByRole('button', { name: 'Send message' }).click();
  await expect(panel.getByRole('status')).toHaveText(THANKS);
  await expect(form).toHaveCount(0);
  await expect.poll(() => db.inviteRequest.count({ where: { email: 'nadia.brooks@example.com' } })).toBe(1);

  await panel.getByRole('link', { name: 'Sign in' }).click();
  await expect(page).toHaveURL(/\/sign-in$/);
});

test('/privacy: says what an account holds, and the form is Questions? Message Mrs. Elliott', async ({ page }) => {
  await page.goto('/privacy');
  const stores = page.getByRole('listitem');
  await expect(stores.filter({ hasText: /^Your account, / })).toContainText(
    'which Mrs. Elliott makes: your name, a username, and your email and phone number if you give them',
  );
  await expect(stores.filter({ hasText: 'Questions? Message Mrs. Elliott' })).toContainText('deleted after 90 days');
  await expect(page.locator('main')).not.toContainText('when you ask for an invite');
});
