/**
 * S43 holdouts: drawers and popovers the ticket's spec doesn't open. A parent typing into Request a session keeps
 * focus, and the desktop Alerts and Account popovers still close by their button, Escape and a click outside.
 */
import { expect, freshData, test } from '../e2e/support/fixtures';
import { chooseChild, main } from '../e2e/support/ui';

freshData();

test('Ana types a note into Request a session letter by letter; Escape and reopen still work', async ({ page, as }) => {
  await as('ana');
  await page.goto('/parent/sessions');
  await chooseChild(page, 'Lucia');
  const opener = main(page).getByRole('button', { name: 'Request a session' }).first();
  const drawer = page.getByRole('dialog', { name: /Request a session/ });
  for (const text of ['Quiz on Friday, fractions.', 'Please bring the book']) {
    await opener.click();
    const note = drawer.getByLabel('Anything Mrs. Elliott should know? (optional)');
    await note.fill('');
    await note.click();
    await note.pressSequentially(text, { delay: 15 });
    await expect(note).toBeFocused();
    await expect(note).toHaveValue(text);
    await page.keyboard.press('Escape');
    await expect(drawer).toBeHidden();
    await expect(opener).toBeFocused();
  }
});

test('the Alerts and Account popovers close by their own button, Escape and a click outside, on any page', async ({ page, as }) => {
  await as('vienne');
  await page.goto('/admin/today');
  await page.getByRole('link', { name: /^Families/ }).first().click();
  await expect(page).toHaveURL(/\/admin\/families/);

  const popovers = [
    [page.getByRole('button', { name: /^(\d+\s*)?Alerts\b/ }).first(), page.getByRole('dialog', { name: 'Notifications' })],
    [page.getByRole('button', { name: /^Account/ }).first(), page.getByRole('dialog', { name: 'Account' })],
  ] as const;
  for (const [button, panel] of popovers) {
    await button.click();
    await expect(panel).toBeVisible();
    await button.click();
    await expect(panel, 'its own button closes it and it stays closed').toBeHidden();

    await button.click();
    await expect(panel).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(panel).toBeHidden();
    await expect(button).toBeFocused();

    await button.click();
    await expect(panel).toBeVisible();
    await page.mouse.click(900, 40);
    await expect(panel).toBeHidden();
  }
});
