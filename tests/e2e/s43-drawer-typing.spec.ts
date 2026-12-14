import type { Locator, Page } from '@playwright/test';
import { expect, requires, test } from './support/fixtures';
import { main } from './support/ui';

/**
 * S43: a drawer keeps focus while you type. With an inline onClose (a new function every render),
 * Drawer's focus effect used to rerun on every keystroke and pull focus out of the field.
 * pressSequentially types one key at a time, the way Vienne does; fill() sets the value at once and misses it.
 */
requires('families', 'invites', 'fast');

async function typeInto(field: Locator, text: string) {
  await field.click();
  await field.pressSequentially(text, { delay: 20 });
  await expect(field).toBeFocused();
  await expect(field).toHaveValue(text);
}

async function inviteDrawerKeepsFocus(page: Page) {
  await page.goto('/admin/families');
  const opener = page.getByRole('button', { name: 'Invite family' }).first();
  await opener.click();
  const dialog = page.getByRole('dialog', { name: /Invite a family/ });
  await expect(dialog).toBeVisible();

  await typeInto(dialog.getByLabel('Parent’s name'), 'Rosa Diaz');
  await typeInto(dialog.getByLabel('Email (optional)'), 'rosa@example.com');
  await typeInto(dialog.getByLabel('First name'), 'Pablo');
  // Typing in one field leaves the others as they were.
  await expect(dialog.getByLabel('Parent’s name')).toHaveValue('Rosa Diaz');
  await expect(dialog.getByLabel('Email (optional)')).toHaveValue('rosa@example.com');

  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(opener).toBeFocused();
}

test('Vienne types into Invite a family and every field keeps focus; Escape returns to the button', async ({ page, as }) => {
  await as('vienne');
  await inviteDrawerKeepsFocus(page);
});

test('the FAST result drawer keeps focus in Scale score; Escape returns to Add result', async ({ page, as }) => {
  await as('vienne');
  await page.goto('/admin/families/u_ana');
  const opener = main(page).getByRole('button', { name: 'Add result' }).first();
  await opener.click();
  const dialog = page.getByRole('dialog', { name: /FAST Math result/ });
  await expect(dialog).toBeVisible();

  await typeInto(dialog.getByLabel('Scale score'), '215');

  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(opener).toBeFocused();
});

test.describe('on a phone', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  test('Invite a family keeps focus while typing at 390px @phone', async ({ page, as }) => {
    await as('vienne');
    await inviteDrawerKeepsFocus(page);
  });
});
