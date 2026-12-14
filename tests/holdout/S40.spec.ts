/**
 * S40 holdouts: Vienne's account opens only her pages, and that changes nothing for anyone else. Checked at the
 * request level (no redirect following), so a parent page that renders before bouncing would be caught.
 */
import { expect, freshData, openAs, test } from '../e2e/support/fixtures';
import { main } from '../e2e/support/ui';

freshData();

const PARENT_PAGES = ['/parent', '/parent/home', '/parent/sessions', '/parent/messages', '/parent/learning', '/parent/learning/sb_mateo_m1', '/parent/progress', '/parent/nope', '/parent/home?child=s_mateo'];
const FAMILY = /Mateo|Lucia|ana\.mendoza/;
const to = (location: string | undefined) => (location ? new URL(location, 'http://x').pathname : null);

test('Vienne asking for any parent page is sent to her Today before anything of a family is sent', async ({ page, as }) => {
  await as('vienne');
  for (const url of PARENT_PAGES) {
    for (const headers of [{}, { RSC: '1' }] as Record<string, string>[]) {
      const r = await page.request.get(url, { maxRedirects: 0, headers });
      expect([302, 303, 307, 308], `${url} answered ${r.status()}`).toContain(r.status());
      expect(to(r.headers().location), url).toBe('/admin/today');
      expect(await r.text(), url).not.toMatch(FAMILY);
    }
  }
  for (const url of ['/parents', '/parentx/home', '/parent-home']) {
    const r = await page.request.get(url, { maxRedirects: 0 });
    expect(to(r.headers().location), `${url} is not a parent page`).not.toBe('/admin/today');
  }
});

test('parents and signed-out visitors are routed as before, and a made-up "opened account" cookie shows a parent nobody else', async ({ browser, page, baseURL }) => {
  for (const url of ['/parent/home', '/parent/learning/sb_mateo_m1']) {
    const r = await page.request.get(url, { maxRedirects: 0 });
    expect(to(r.headers().location), `signed out ${url}`).toBe('/sign-in');
    expect(await r.text()).not.toMatch(FAMILY);
  }
  for (const who of ['grace', 'tom'] as const) {
    const s = await openAs(browser, who);
    for (const url of ['/parent/home', '/parent/sessions', '/parent/learning', '/parent/progress', '/parent/messages']) {
      expect((await s.context.request.get(url, { maxRedirects: 0 })).status(), `${who} ${url}`).toBe(200);
    }
    const admin = await s.context.request.get('/admin/today', { maxRedirects: 0 });
    expect(to(admin.headers().location), who).toBe('/parent/home');
    await s.context.addCookies([{ name: 'mm-act-as', value: 'u_ana', url: baseURL! }]);
    for (const url of ['/parent/home', '/parent/learning', '/parent/messages']) {
      await s.page.goto(url);
      await expect(main(s.page)).toBeVisible();
      await s.page.waitForLoadState('networkidle');
      await expect(s.page.locator('[aria-busy="true"]')).toHaveCount(0, { timeout: 15_000 });
      expect(await s.page.content(), `${who} with the cookie, ${url}`).not.toMatch(FAMILY);
    }
    expect(s.errors).toEqual([]);
    await s.close();
  }
});
