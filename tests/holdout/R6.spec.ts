/**
 * R6 holdouts: the family-side fields on a phone (join link signed out, a waiting parent's invite code, where the
 * ticket's spec only reads the source), dark mode, and the chips and number fields by touch.
 */
import type { Locator, Page } from '@playwright/test';
import { codeHint, hashCode, hashLink, makeCode, makeLinkToken } from '../../src/lib/codes-core';
import { expect, freshData, openAs, signInNewParent, test } from '../e2e/support/fixtures';
import { main, waitingForApproval } from '../e2e/support/ui';

freshData();

const css = (field: Locator, prop: string, pseudo = '') =>
  field.evaluate((el, [prop, pseudo]) => getComputedStyle(el, pseudo || null).getPropertyValue(prop), [prop, pseudo] as const);

/** One ring: no outline, and a 3px shadow. */
async function oneRing(field: Locator) {
  await field.focus();
  await expect.poll(() => css(field, 'box-shadow')).toMatch(/0px 0px 0px 3px/);
  expect(await css(field, 'outline-style')).toBe('none');
}

const sideways = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

async function insideScreen(locator: Locator) {
  const box = (await locator.boundingBox())!;
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(390);
}

test('on a phone: the join link’s fields (signed out) and a waiting parent’s invite code keep the new field style and still refuse wrong input', async ({ page, db }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const token = makeLinkToken();
  const code = makeCode();
  await db.invite.create({
    data: { codeHash: hashCode(code), codeHint: codeHint(code), linkHash: hashLink(token), parentName: 'Rosa Diaz', plannedStudents: [], expiresAt: new Date(Date.now() + 14 * 86400000) },
  });
  await page.goto(`/join/${token}`);
  for (const label of ['Your name', 'Email', 'Choose a password']) {
    const field = page.getByLabel(label);
    expect(await css(field, 'border-top-left-radius'), label).toBe('10px');
    await oneRing(field);
    await insideScreen(field);
  }
  expect(await page.content(), 'the invite code is not on the join page').not.toContain(code);
  expect(await sideways(page)).toBeLessThanOrEqual(0);

  const email = `r6h-${Date.now()}@example.com`;
  await signInNewParent(page, 'Rosa Ferrer', email);
  const parent = await db.user.update({ where: { email }, data: { textSize: 'XLARGE' } });
  await waitingForApproval(db, parent.id);
  await page.reload();
  await page.getByText('Have an invite code?').click();
  const input = page.getByLabel('Invite code');
  const unlock = page.getByRole('button', { name: 'Unlock' });
  await expect(unlock).toBeDisabled();
  expect(await css(input, 'color', '::placeholder')).toBe('rgb(108, 115, 128)');
  await oneRing(input);
  await input.fill('mm-zzzz');
  await expect(input).toHaveValue('MM-ZZZZ');
  await unlock.click();
  await expect(page.locator('[data-waiting-for-approval] form [role=alert]')).toHaveText(/\S/);
  await expect(input).toHaveValue('MM-ZZZZ');
  await insideScreen(input);
  await insideScreen(unlock);
  expect((await db.user.findUniqueOrThrow({ where: { id: parent.id } })).status).toBe('PREVIEW');
});

/** WCAG contrast between two computed colours, painted on a canvas so any colour syntax reads the same. */
async function contrast(page: Page, fg: string, bg: string) {
  return page.evaluate(
    ([fg, bg]) => {
      const ctx = document.createElement('canvas').getContext('2d', { willReadFrequently: true })!;
      const lum = (layers: string[]) => {
        for (const c of layers) {
          ctx.fillStyle = c;
          ctx.fillRect(0, 0, 1, 1);
        }
        const [r, g, b] = Array.from(ctx.getImageData(0, 0, 1, 1).data.slice(0, 3)).map((v) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4));
        return 0.2126 * r + 0.7152 * g + 0.0722 * b;
      };
      const [a, b] = [lum([bg, fg]), lum([bg])];
      return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
    },
    [fg, bg] as const,
  );
}

test('dark mode: placeholder, typed text and a disabled select stay readable on a dark field', async ({ page, as }) => {
  await page.addInitScript(() => window.localStorage.setItem('mm.demo.theme', JSON.stringify('dark')));
  await as('vienne');
  await page.goto('/admin/assignments/new');
  await expect(page.locator('html')).toHaveClass(/dark/);
  const note = page.getByLabel('Note for the family (optional)');
  await expect(note).toBeVisible();
  const fill = await css(note, 'background-color');
  expect(await contrast(page, 'rgb(255,255,255)', fill), 'the field is dark').toBeGreaterThan(7);
  const placeholder = await contrast(page, await css(note, 'color', '::placeholder'), fill);
  const typed = await contrast(page, await css(note, 'color'), fill);
  expect(placeholder, 'placeholder').toBeGreaterThanOrEqual(4.5);
  expect(typed, 'typed text stands out from the placeholder').toBeGreaterThan(placeholder);

  await page.getByRole('radio', { name: 'A link or resource' }).click();
  await page.getByLabel('Link (optional)').fill('https://example.com/fractions');
  const library = page.getByLabel('Or from your library');
  await expect(library).toBeDisabled();
  await expect.poll(() => css(library, 'cursor')).toBe('not-allowed');
  await expect.poll(async () => contrast(page, await css(library, 'color'), await css(library, 'background-color')), { message: 'disabled text' }).toBeGreaterThanOrEqual(4.5);
});

test('Settings: chips are 44px by touch (not with a mouse), and a booking rule typed in its number field still saves', async ({ browser, page, as }) => {
  const touch = await openAs(browser, 'vienne', { viewport: { width: 1180, height: 820 }, hasTouch: true, isMobile: true });
  await touch.page.goto('/admin/settings');
  const chips = main(touch.page).getByRole('button', { name: /^(In person|Video call)$/ });
  await expect(chips.first()).toBeVisible();
  for (const chip of await chips.all()) expect(Number.parseFloat(await css(chip, 'height'))).toBeGreaterThanOrEqual(44);
  expect(touch.errors).toEqual([]);
  await touch.close();

  await as('vienne');
  await page.goto('/admin/settings');
  const chip = main(page).getByRole('button', { name: 'In person' }).first();
  await expect(chip).toBeVisible();
  expect(Number.parseFloat(await css(chip, 'height'))).toBeLessThan(40);

  const rule = main(page).locator('input[type=number]').first();
  await expect(rule).toHaveAttribute('inputmode', 'numeric');
  const next = String(Number(await rule.inputValue()) + 1);
  await rule.fill('');
  await rule.pressSequentially(next);
  await main(page).getByRole('button', { name: 'Save rules' }).click();
  await expect(page.locator('[aria-live=polite]').getByText('Rules saved')).toBeVisible();
  await page.reload();
  await expect(main(page).locator('input[type=number]').first()).toHaveValue(next);
});
