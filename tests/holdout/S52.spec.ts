import { expect, freshData, test } from '../e2e/support/fixtures';
import { main } from '../e2e/support/ui';

/** S52 holdout: with Needs hand-in left ticked, each kind still shows its own placeholder, and a typed note is kept. */
freshData();

const HAND_IN = 'Open the worksheet, do it on paper, then hand in a photo of your work.';
const DONE = 'Open the link, do the work, then tap Mark done.';

test('at 390: the hand-in hint never follows to another choice or to a resource that can’t be handed in', async ({ page, as }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await as('vienne');
  await page.goto('/admin/assignments/new');
  const pick = (name: string) => page.getByRole('radiogroup', { name: 'Assignment type' }).getByRole('radio', { name, exact: true }).click();
  const note = page.getByLabel('Note for the family (optional)');
  const tick = page.getByRole('checkbox', { name: /^Needs hand-in/ });
  const library = page.getByLabel('Or from your library');

  await pick('A link or resource');
  // A printable picture counts like a worksheet.
  await library.selectOption('res_hundred_chart');
  await main(page).locator('label', { hasText: 'Needs hand-in' }).click();
  await expect(note).toHaveAttribute('placeholder', HAND_IN);

  await pick('From a photo');
  await expect(note).toHaveAttribute('placeholder', 'Do these pages on paper, then hand in a photo of your work.');
  await pick('The book');
  await expect(note).toHaveAttribute('placeholder', 'Do these in your book, then fill in your answers here.');
  await note.fill('My own words');
  await pick('A link or resource');
  await expect(note).toHaveValue('My own words');
  await expect(tick).toBeChecked();
  await expect(note).toHaveAttribute('placeholder', HAND_IN);

  await library.selectOption('res_fldoe_samples');
  await expect(tick).toHaveCount(0);
  await expect(note).toHaveAttribute('placeholder', DONE);
  await expect(note).toHaveValue('My own words');
});
