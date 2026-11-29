import { expect, freshData, test } from './support/fixtures';

/**
 * S38: the landing copy from Vienne's marked-up screenshots (via Javaris, 2026-11-29), her wording exactly,
 * signed out on a production build.
 */
freshData();

const SERVICES_TITLE = 'Ways to learn with confidence';
const H1 = 'Math tutoring that closes the gap and builds real confidence';
const SUBHEAD = 'One-on-one and small-group sessions using Florida B.E.S.T. standards and F.A.S.T. test prep.';
const PAY = 'Acceptable methods of payment';
const REQUEST_LINE = 'Send a request and we’ll reply within 48 hours.';
const SAMPLE_LABEL = 'From Mrs. Elliott';

test('the six strings read as Vienne marked them, and the highlight is on "real confidence"', async ({ page }) => {
  await page.goto('/');

  await expect(page.locator('#services-title')).toHaveText(SERVICES_TITLE);

  const h1 = page.locator('h1#hero-title');
  await expect(h1).toHaveText(H1);
  const h1Text = (await h1.textContent())!.replace(/\s+/g, ' ').trim();
  expect(h1Text).not.toContain('&');
  expect(h1Text.endsWith('.')).toBe(false);
  const mark = h1.locator('[data-highlight]');
  await expect(mark).toHaveCount(1);
  expect((await mark.textContent())!.trim()).toBe('real confidence');

  const subhead = page.locator('h1#hero-title + p');
  await expect(subhead).toHaveText(SUBHEAD);
  await expect(subhead).not.toContainText(/Vienne|Elliott/);

  const rates = page.locator('section#rates');
  await expect(rates.getByText(PAY, { exact: true })).toBeVisible();
  const ways = rates.getByRole('list', { name: PAY }).getByRole('listitem');
  await expect(ways).toHaveText(['Cash', 'Zelle', 'Cash App', 'Apple Pay', /^Step Up For Students scholarship/]);
  await expect(rates.getByText('Ways to pay', { exact: true })).toHaveCount(0);

  const request = page.getByRole('region', { name: 'Questions? Message Mrs. Elliott' });
  await expect(request.getByText(REQUEST_LINE, { exact: true })).toBeVisible();

  const sample = page.locator('[data-sample-screen]');
  await expect(sample.getByText(SAMPLE_LABEL, { exact: true })).toBeVisible();
  await expect(sample).not.toContainText('From Vienne');

  const body = page.locator('body');
  for (const old of ['Ways to learn with Vienne', 'Vienne will reply personally', 'with Vienne Elliott, with F.A.S.T.']) {
    await expect(body).not.toContainText(old);
  }
});

test('at 390px the new copy fits with no sideways scroll @phone', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await expect(page.locator('h1#hero-title')).toHaveText(H1);
  await expect(page.locator('#services-title')).toHaveText(SERVICES_TITLE);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
});
