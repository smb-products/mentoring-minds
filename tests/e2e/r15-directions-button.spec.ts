import type { Page } from '@playwright/test';
import type { e2eDb } from './support/db';
import { expect, freshData, openAs, test } from './support/fixtures';
import { main } from './support/ui';

/**
 * R15: Directions on Today's Up next card is the shared Button (a link), so it's as tall as Open session beside it:
 * 44px on a touch screen (R12), the compact size with a mouse.
 */
freshData();

const ADDRESS = '18 Banyan Ln';
const MAPS = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(ADDRESS)}`;
type Db = ReturnType<typeof e2eDb>;

/** An in-person session at a family's address, on now, and the only one booked: it's the Up next card. */
async function inPersonNow(db: Db) {
  await db.session.updateMany({ where: { status: 'CONFIRMED' }, data: { status: 'CANCELLED' } });
  const student = await db.student.findFirstOrThrow({ where: { parentId: 'u_ana' }, orderBy: { id: 'asc' } });
  const startsAt = new Date();
  await db.session.create({
    data: { studentId: student.id, subjectId: 'sub_math', mode: 'IN_PERSON', locationId: 'loc_home', address: ADDRESS, requestedById: 'u_ana', startsAt, endsAt: new Date(+startsAt + 3_600_000), durationMin: 60, status: 'CONFIRMED', confirmedAt: startsAt },
  });
}

/** The card's two buttons and their heights on screen. */
async function upNext(page: Page) {
  await page.goto('/admin/today');
  const directions = main(page).getByRole('link', { name: 'Directions', exact: true });
  const open = main(page).getByRole('button', { name: 'Open session', exact: true });
  await expect(directions).toBeVisible();
  await expect(open).toBeVisible();
  const height = async (l: typeof open) => (await l.boundingBox())!.height;
  return { directions, heights: { directions: await height(directions), open: await height(open) } };
}

for (const viewport of [{ width: 820, height: 1180 }, { width: 390, height: 844 }]) {
  test(`by touch at ${viewport.width}×${viewport.height}, Directions is as tall as Open session, at least 44px`, async ({ browser, db }) => {
    await inPersonNow(db);
    const touch = await openAs(browser, 'vienne', { viewport, hasTouch: true, isMobile: true });
    // Normal text size, then Large (Vienne's), which zooms the app.
    for (const textSize of ['NORMAL', 'LARGE'] as const) {
      await db.user.update({ where: { id: 'u_admin' }, data: { textSize } });
      const { heights } = await upNext(touch.page);
      await expect(touch.page.locator('#mm-root'), 'the text size reached the page').toHaveAttribute('data-text', textSize);
      expect(Math.abs(heights.directions - heights.open), `${textSize}: ${JSON.stringify(heights)}`).toBeLessThanOrEqual(1);
      expect(heights.directions, `${textSize}: Directions' height`).toBeGreaterThanOrEqual(textSize === 'LARGE' ? 49 : 44);
    }
    expect(touch.errors).toEqual([]);
    await touch.close();
  });
}

test('with a mouse at 1280×800, Directions is as tall as Open session and opens the map in a new tab', async ({ page, context, as, db }) => {
  await inPersonNow(db);
  await as('vienne');
  const { directions, heights } = await upNext(page);
  expect(Math.abs(heights.directions - heights.open), JSON.stringify(heights)).toBeLessThanOrEqual(1);

  await expect(directions).toHaveAttribute('href', MAPS);
  await expect(directions).toHaveAttribute('target', '_blank');
  await expect(directions).toHaveAttribute('rel', 'noreferrer');
  await expect(directions.locator('svg')).toHaveCount(1);

  // The map itself isn't loaded: the test only needs where the new tab goes.
  await context.route('https://www.google.com/**', (route) => route.fulfill({ contentType: 'text/html', body: '<title>Map</title>' }));
  const [tab] = await Promise.all([context.waitForEvent('page'), directions.click()]);
  await tab.waitForURL(MAPS);
  await expect(page).toHaveURL(/\/admin\/today$/);
});
