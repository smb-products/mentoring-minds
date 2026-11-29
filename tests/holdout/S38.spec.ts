import { expect, freshData, test } from '../e2e/support/fixtures';

/**
 * S38 holdout: what a signed-out request is served, and a narrow phone. The old lines are gone from the whole page
 * (labels and hidden markup too), the new ones are there without scripts, and no family's data rides along.
 */
freshData();

const OLD = [
  /Ways to learn with (Vienne|Mrs\. Elliott)/,
  /Ways to pay/i,
  /closes the gap (&|&amp;) builds/,
  /sessions with (Vienne|Mrs\. Elliott)/,
  /will reply personally/,
  /From Vienne/,
];

test('the served landing page has her new lines, none of the old ones and nothing of a family’s', async ({ request }) => {
  const res = await request.get('/');
  expect(res.status()).toBe(200);
  // Only what's served as markup: the scripts repeat it in pieces.
  const html = (await res.text()).replace(/<script\b[\s\S]*?<\/script>/g, '').replace(/<!-- -->/g, '');
  for (const old of OLD) expect(html, String(old)).not.toMatch(old);
  for (const line of [
    'Ways to learn with confidence',
    'One-on-one and small-group sessions using Florida B.E.S.T. standards and F.A.S.T. test prep.',
    'aria-label="Acceptable methods of payment"',
    'Send a request and we’ll reply within 48 hours.',
    'From Mrs. Elliott',
  ])
    expect(html, line).toContain(line);
  expect(html).not.toMatch(/\b(Mateo|Lucia|Noah|Sofia|Jordan|Mendoza|Reyes)\b|MM-[A-Z0-9]{4}\b|meet\.google|zoom\.us/);
});

test('on a 320px phone the longer headline and payment heading stay on screen', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 700 });
  await page.goto('/');
  for (const target of [
    page.locator('h1#hero-title'),
    page.locator('#services-title'),
    page.locator('section#rates').getByText('Acceptable methods of payment', { exact: true }),
  ]) {
    await target.scrollIntoViewIfNeeded();
    const box = (await target.boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(320);
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
});
