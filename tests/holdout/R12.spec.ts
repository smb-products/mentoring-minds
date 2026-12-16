/** R12 holdout: default-size buttons the ticket's spec doesn't open (Families, two drawers), for Vienne and the other parent. */
import type { Page } from '@playwright/test';
import { expect, freshData, openAs, test } from '../e2e/support/fixtures';
import { main } from '../e2e/support/ui';

freshData();

/** Visible default-size buttons under 44px, plus how many there were. */
async function buttons(page: Page) {
  const all = await page.locator('.kid-btn.h-10').evaluateAll((els) =>
    els
      .filter((el) => el.checkVisibility({ visibilityProperty: true }))
      .map((el) => ({ name: el.textContent?.trim() ?? '', height: Number.parseFloat(getComputedStyle(el).height) })),
  );
  return { count: all.length, under: all.filter((b) => b.height < 44) };
}

for (const viewport of [{ width: 390, height: 844 }, { width: 820, height: 1180 }]) {
  test(`by touch at ${viewport.width}×${viewport.height}, buttons on Families and in the drawers are 44px`, async ({ browser }) => {
    const vienne = await openAs(browser, 'vienne', { viewport, hasTouch: true, isMobile: true });
    await vienne.page.goto('/admin/families');
    await expect(main(vienne.page).getByRole('button', { name: 'Add family' })).toBeVisible();
    let r = await buttons(vienne.page);
    expect(r.count).toBeGreaterThan(0);
    expect(r.under, 'Families').toEqual([]);

    await vienne.page.goto('/admin/schedule');
    await main(vienne.page).getByRole('button', { name: 'Add session' }).click();
    await expect(vienne.page.getByRole('dialog')).toBeVisible();
    r = await buttons(vienne.page);
    expect(r.count).toBeGreaterThan(1);
    expect(r.under, 'Add session drawer').toEqual([]);
    expect(vienne.errors).toEqual([]);
    await vienne.close();

    const grace = await openAs(browser, 'grace', { viewport, hasTouch: true, isMobile: true });
    await grace.page.goto('/parent/sessions');
    await main(grace.page).getByRole('button', { name: 'Request a session' }).first().click();
    await expect(grace.page.getByRole('dialog')).toBeVisible();
    r = await buttons(grace.page);
    expect(r.count).toBeGreaterThan(0);
    expect(r.under, 'Request a session drawer').toEqual([]);
    expect(grace.errors).toEqual([]);
    await grace.close();
  });
}
