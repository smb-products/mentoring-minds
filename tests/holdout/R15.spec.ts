/**
 * R15 holdouts: Directions carries only the address, only where there is one, and only to Vienne. A family's address
 * on Today reaches no other parent and nobody signed out. Demo data only.
 */
import type { Page } from '@playwright/test';
import type { e2eDb } from '../e2e/support/db';
import { expect, freshData, openAs, test } from '../e2e/support/fixtures';
import { main, waitingForApproval } from '../e2e/support/ui';

freshData();

type Db = ReturnType<typeof e2eDb>;
const maps = (a: string) => `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(a)}`;
const directions = (page: Page) => page.getByRole('link', { name: 'Directions', exact: true });

/** The only confirmed session, on now, for Grace's Noah. */
async function only(db: Db, data: { mode: 'IN_PERSON' | 'VIDEO'; address?: string; locationId?: string }) {
  await db.session.updateMany({ where: { status: 'CONFIRMED' }, data: { status: 'CANCELLED' } });
  const startsAt = new Date(Date.now() - 60_000);
  await db.session.create({
    data: { studentId: 's_noah', subjectId: 'sub_math', requestedById: 'u_grace', startsAt, endsAt: new Date(+startsAt + 3_600_000), durationMin: 60, status: 'CONFIRMED', confirmedAt: startsAt, ...data },
  });
  await db.student.update({ where: { id: 's_noah' }, data: { adminNotes: 'HOLDOUT-PRIVATE' } });
}

test('a long address with & # ? goes to the map whole and nothing else with it; the buttons stay one height', async ({ browser, db }) => {
  const address = '1200 NE Holdout & Palm Ave #4?b=1, Building C, Second floor by the courtyard, Miami, FL 33132';
  await only(db, { mode: 'IN_PERSON', address, locationId: 'loc_home' });
  await db.user.update({ where: { id: 'u_admin' }, data: { textSize: 'LARGE' } });
  const vienne = await openAs(browser, 'vienne', { viewport: { width: 360, height: 740 }, hasTouch: true, isMobile: true });
  await vienne.page.goto('/admin/today');
  await expect(directions(vienne.page)).toHaveAttribute('href', maps(address));
  const a = (await directions(vienne.page).boundingBox())!;
  const b = (await main(vienne.page).getByRole('button', { name: 'Open session', exact: true }).boundingBox())!;
  expect(Math.abs(a.height - b.height)).toBeLessThanOrEqual(1);
  expect(a.height).toBeGreaterThanOrEqual(44);
  expect(a.x >= 0 && a.x + a.width <= 360, 'on screen').toBe(true);
  expect(vienne.errors).toEqual([]);
  await vienne.close();
});

test('no Directions for a video call or with nothing booked', async ({ page, db, as }) => {
  await only(db, { mode: 'VIDEO', address: '18 Holdout Ln' });
  await as('vienne');
  await page.goto('/admin/today');
  await expect(main(page).getByText('Up next', { exact: true })).toBeVisible();
  await expect(main(page).getByRole('button', { name: /^(Join call|Open session)$/ }).first()).toBeVisible();
  await expect(directions(page)).toHaveCount(0);

  await db.session.updateMany({ data: { status: 'CANCELLED' } });
  await page.reload();
  await expect(main(page).getByText('Nothing scheduled')).toBeVisible();
  await expect(directions(page)).toHaveCount(0);
});

test('Today’s card and its address reach no other parent, waiting parent or visitor', async ({ browser, db }) => {
  await only(db, { mode: 'IN_PERSON', address: '77 Holdout Secret Way', locationId: 'loc_home' });
  await waitingForApproval(db);
  for (const who of ['ana', 'tom'] as const) {
    const other = await openAs(browser, who);
    await other.page.goto('/admin/today');
    await other.page.waitForURL('**/parent/home');
    await other.page.waitForLoadState('networkidle');
    await expect(directions(other.page)).toHaveCount(0);
    expect(await other.page.content(), who).not.toMatch(/Holdout.{0,3}Secret|HOLDOUT-PRIVATE/);
    await other.close();
  }
  const out = await browser.newContext();
  const stranger = await out.newPage();
  await stranger.goto('/admin/today');
  await expect(stranger).toHaveURL(/\/sign-in/);
  expect(await stranger.content()).not.toMatch(/Holdout.{0,3}Secret|HOLDOUT-PRIVATE/);
  await out.close();
});
