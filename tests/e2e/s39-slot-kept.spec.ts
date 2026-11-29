import type { Request, Route } from '@playwright/test';
import { expect, requires, test } from './support/fixtures';

/**
 * S39: in Request a session, the open times reload after a choice of length, how or place (and after
 * any write). A time the parent already chose stays chosen when the new list still offers it. The
 * flake (j2, main run 46302999841): the time was picked while the Video times were still loading, and
 * the reload that landed after the pick cleared it, so Send request stayed off.
 */
requires('families', 'scheduling');

/** The drawer's getOpenSlots read (a server action) for video calls. */
const videoSlotsRead = (r: Request) => {
  if (r.method() !== 'POST' || !r.headers()['next-action']) return false;
  const body = r.postData() ?? '';
  return body.includes('"VIDEO"') && body.includes('durationMin') && body.includes('"from"') && !body.includes('studentId');
};

test('a time picked while the Video times reload stays chosen when they land', async ({ page, as }) => {
  await as('grace');

  // Hold the first Video reload until the time is picked; later ones go straight through.
  let release!: () => void;
  const picked = new Promise<void>((resolve) => (release = resolve));
  let held: Request | null = null;
  await page.route('**/*', async (route: Route) => {
    const r = route.request();
    if (!held && videoSlotsRead(r)) {
      held = r;
      await picked;
    }
    await route.fallback();
  });

  await page.goto('/parent/sessions');
  await page.getByRole('button', { name: 'Request a session' }).first().click();
  const drawer = page.getByRole('dialog', { name: /Request a session/ });
  const days = drawer.getByRole('radiogroup', { name: 'Day' }).getByRole('radio');
  await expect(days.nth(1)).toBeVisible(); // the in-person times are on screen

  await drawer.getByRole('radio', { name: '45 min' }).click();
  await drawer.getByRole('radiogroup', { name: 'How' }).getByRole('radio', { name: 'Video call' }).click();
  await expect.poll(() => held !== null, { message: 'the Video times are reloading' }).toBe(true);

  // Pick the second day and its first time while that reload is held.
  await days.nth(1).click();
  const time = drawer.getByRole('radiogroup', { name: /times$/ }).first().getByRole('radio').first();
  const label = (await time.textContent())!.trim();
  await time.click();
  await expect(time).toHaveAttribute('aria-checked', 'true');

  // Now the reload lands, after the pick, with the same list.
  const landed = page.waitForResponse((res) => res.request() === held);
  release();
  await (await landed).finished();
  await page.waitForLoadState('networkidle');

  const chosen = drawer.getByRole('radio', { name: label, exact: true });
  const send = drawer.getByRole('button', { name: 'Send request' });
  // It stays chosen: checked a few times over a second, not only on the first look.
  for (let i = 0; i < 5; i += 1) {
    await expect(chosen).toHaveAttribute('aria-checked', 'true', { timeout: 1000 });
    await expect(days.nth(1)).toHaveAttribute('aria-checked', 'true');
    await expect(drawer.getByText(`at ${label}`)).toBeVisible();
    await expect(drawer.getByText('Choose a time to continue')).toHaveCount(0);
    await expect(send).toBeEnabled();
    await page.waitForTimeout(200);
  }
});
