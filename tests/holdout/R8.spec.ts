import type { Page } from '@playwright/test';
import { expect, freshData, test } from '../e2e/support/fixtures';
import { main } from '../e2e/support/ui';

/** R8 holdouts: narrower phones than the spec's 390, and the wrapped Show filter still filtering. */
freshData();

async function settle(page: Page, url: string) {
  await page.goto(url);
  await expect(page.locator('[aria-busy="true"]')).toHaveCount(0, { timeout: 15_000 });
  await page.waitForLoadState('networkidle');
}

/** Time selects and date inputs that are cut: too narrow for their own value, or off the screen. */
const cut = (page: Page) =>
  page.evaluate(() => {
    const ctx = document.createElement('canvas').getContext('2d')!;
    const rem = Number.parseFloat(getComputedStyle(document.documentElement).fontSize);
    const out: string[] = [];
    let seen = 0;
    for (const el of document.querySelectorAll<HTMLInputElement | HTMLSelectElement>('main select[aria-label=Start], main select[aria-label=End], main input[type=date]')) {
      seen += 1;
      const s = getComputedStyle(el);
      ctx.font = `${s.fontWeight} ${s.fontSize} ${s.fontFamily}`;
      const isTime = el instanceof HTMLSelectElement;
      const need = ctx.measureText(isTime ? '12:30 PM' : '00/00/0000').width + Number.parseFloat(s.paddingLeft) + Number.parseFloat(s.paddingRight) + (isTime ? 0 : 1.25 * rem);
      const r = el.getBoundingClientRect();
      const name = el.getAttribute('aria-label') ?? el.value;
      if (el.clientWidth + 0.5 < need) out.push(`${name}: ${el.clientWidth}px, needs ${Math.ceil(need)}`);
      if (r.left < 0 || r.right > document.documentElement.clientWidth + 0.5) out.push(`${name}: off screen (${Math.round(r.left)} to ${Math.round(r.right)})`);
    }
    if (seen < 8) out.push(`only ${seen} fields found`);
    return out;
  });

for (const size of ['NORMAL', 'LARGE', 'XLARGE'] as const) {
  test(`Settings on a 360 and a 375 phone, ${size}: no time or date is cut`, async ({ page, as, db }) => {
    await db.user.update({ where: { id: 'u_admin' }, data: { textSize: size } });
    await db.availability.updateMany({ data: { startMin: 10 * 60, endMin: 12 * 60 + 30 } });
    await page.setViewportSize({ width: 360, height: 780 });
    await as('vienne');
    for (const width of [360, 375]) {
      await page.setViewportSize({ width, height: 780 });
      await settle(page, '/admin/settings');
      await expect(main(page).getByRole('button', { name: 'Remove window' }).first()).toBeVisible();
      expect.soft(await cut(page), `${width}px`).toEqual([]);
    }
  });
}

test('Families on a 360 phone at Extra large text: every Show option is on screen and still filters', async ({ page, as, db }) => {
  await db.user.update({ where: { id: 'u_admin' }, data: { textSize: 'XLARGE' } });
  await page.setViewportSize({ width: 360, height: 780 });
  await as('vienne');
  await settle(page, '/admin/families');
  const group = main(page).getByRole('radiogroup', { name: 'Show' });
  const radios = group.getByRole('radio');
  await expect(radios).toHaveCount(4);
  for (const radio of await radios.all()) {
    await radio.scrollIntoViewIfNeeded(); // it may sit below the fold; what matters is that no option is off the side
    await expect(radio).toBeInViewport({ ratio: 0.99 });
    const b = (await radio.boundingBox())!;
    expect(b.x).toBeGreaterThanOrEqual(0);
    expect(b.x + b.width).toBeLessThanOrEqual(360);
  }
  const needs = group.getByRole('radio', { name: /Needs the book/ });
  await needs.click();
  await expect(needs).toHaveAttribute('aria-checked', 'true');
  await expect(main(page).getByText(/Jordan/).first()).toBeVisible();
  await expect(main(page).getByText(/Mateo/)).toHaveCount(0);
});
