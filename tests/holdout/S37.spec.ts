import type { Page } from '@playwright/test';
import { expect, freshData, openAs, test } from '../e2e/support/fixtures';
import { main } from '../e2e/support/ui';

/**
 * S37 holdout: what the ticket's spec doesn't walk. A PREVIEW parent, the other parent and a parent without the book,
 * plus the words a screen reader, a tab or a home screen shows (labels, placeholders, alt text, title, manifest).
 */
freshData();

/** Her first name as words on a screen. Her sign-in email is lowercase and stays. */
const FIRST = /Vienne|VIENNE/;

/** Visible text, plus the spoken and hover text and the page's title and description. */
async function everyWord(page: Page) {
  await expect(page.locator('[aria-busy="true"]')).toHaveCount(0, { timeout: 15_000 });
  await page.waitForLoadState('networkidle');
  const hidden = await page.evaluate(() =>
    [
      document.title,
      document.querySelector('meta[name=description]')?.getAttribute('content') ?? '',
      ...Array.from(document.querySelectorAll('*')).flatMap((el) => ['aria-label', 'placeholder', 'title', 'alt', 'aria-description'].map((a) => el.getAttribute(a) ?? '')),
    ].join('\n'),
  );
  return `${await page.locator('body').innerText()}\n${hidden}`;
}

test('signed out: labels, titles, the failed Google sign-in and the home-screen manifest', async ({ page, request }) => {
  for (const url of ['/', '/privacy', '/sign-in', '/sign-in?mode=new', '/sign-in?error=OAuthAccountNotLinked']) {
    await page.goto(url);
    expect(await everyWord(page), url).not.toMatch(FIRST);
  }
  await expect(page.locator('body')).toContainText('or ask Mrs. Elliott.');
  const manifest = await (await request.get('/manifest.webmanifest')).text();
  expect(manifest).toContain('Mrs. Elliott');
  expect(manifest).not.toMatch(FIRST);
});

test('a PREVIEW parent, the other parent and a parent without the book never read her first name', async ({ browser }) => {
  test.setTimeout(120_000);
  for (const who of ['tom', 'grace', 'keisha'] as const) {
    const { page, errors, close } = await openAs(browser, who);
    let all = '';
    for (const url of ['/parent/home', '/parent/sessions', '/parent/messages', '/parent/learning', '/parent/progress']) {
      await page.goto(url);
      await page.waitForLoadState('networkidle');
      // Tom has no children: since #212 the full-screen "Add your child" step replaces the app once his family loads.
      const screen = who === 'tom' ? page.getByRole('heading', { name: 'Add your child' }) : main(page).getByRole('heading', { level: 1 });
      await expect(screen).toBeVisible();
      const words = await everyWord(page);
      expect(words, `${who} ${url}`).not.toMatch(FIRST);
      all += words;
    }
    expect(all, who).toContain('Mrs. Elliott');
    if (who === 'tom') expect(all).not.toMatch(/Mateo|Noah|meet\.google|zoom\.us/);
    if (who === 'grace') {
      await page.goto('/parent/home');
      await main(page).getByText(/Join opens|With Mrs\. Elliott\. Tap/).first().click();
      const drawer = page.getByRole('dialog');
      await expect(drawer).toContainText('Noah with Mrs. Elliott');
      expect(await everyWord(page), 'Grace’s session drawer').not.toMatch(FIRST);
      expect(await drawer.innerText()).not.toMatch(/Mateo|Mendoza/);
    }
    expect(errors, who).toEqual([]);
    await close();
  }
});
