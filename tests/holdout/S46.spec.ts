import fs from 'node:fs';
import path from 'node:path';
import type { Page } from '@playwright/test';
import { expect, freshData, test } from '../e2e/support/fixtures';
import { expectToast, main } from '../e2e/support/ui';

/** S46 holdouts: photos the browser can't read, the 10-page limit, and a 'Needs hand-in' tick that mustn't stick. */
freshData();

const png = fs.readFileSync(path.join(process.cwd(), 'tests/e2e/files/page.png'));
const photo = (n: number) => ({ name: `p${n}.png`, mimeType: 'image/png', buffer: png });
const assign = (page: Page) => page.getByRole('button', { name: /^Assign to/ });
const tiles = (page: Page) => main(page).locator('ol > li');
const takes = (page: Page) => main(page).locator('input[type=file][multiple]');

test('a broken photo and a PDF never become pages; ten is the most', async ({ page, as, db }) => {
  await as('vienne');
  await page.goto('/admin/assignments/new');
  await page.getByRole('radio', { name: 'From a photo' }).click();
  await page.getByLabel('Title').fill('Holdout pages');
  await main(page).locator('label', { hasText: 'Mateo Mendoza' }).click();

  await takes(page).setInputFiles({ name: 'notes.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4\n%%EOF\n') });
  await expect(tiles(page)).toHaveCount(0);
  await expect(assign(page)).toBeDisabled();

  await takes(page).setInputFiles({ name: 'broken.png', mimeType: 'image/png', buffer: Buffer.from('not a picture') });
  await expect(tiles(page)).toHaveCount(1);
  await expect(tiles(page).first()).toContainText('Use a JPG or PNG photo');
  await expect(assign(page)).toBeDisabled();
  await page.getByRole('button', { name: 'Remove page 1' }).click();
  await expect(tiles(page)).toHaveCount(0);
  await expect(assign(page)).toBeDisabled();

  await takes(page).setInputFiles(Array.from({ length: 12 }, (_, i) => photo(i + 1)));
  await expect(tiles(page)).toHaveCount(10);
  await expect(main(page).getByText('That’s the most pages (10)')).toBeVisible();
  await expect(takes(page)).toBeDisabled();
  await expect(main(page).locator('input[capture]')).toBeDisabled();
  await expect(assign(page)).toBeEnabled({ timeout: 30_000 });
  await assign(page).click();
  await expectToast(page, 'Assignment sent');
  const a = await db.assignment.findFirstOrThrow({ where: { title: 'Holdout pages' } });
  expect((a.pages as unknown[]).length).toBe(10);
});

test('Needs hand-in unticks when a link is pasted or another choice is made', async ({ page, as, db }) => {
  const sheet = await db.resource.findUniqueOrThrow({ where: { id: 'res_area' } });
  await as('vienne');
  await page.goto('/admin/assignments/new');
  await page.getByRole('radio', { name: 'A link or resource' }).click();
  const library = page.getByLabel('Or from your library');
  const tick = page.getByRole('checkbox', { name: /^Needs hand-in/ });
  await expect(tick).toHaveCount(0); // nothing chosen yet

  await library.selectOption(sheet.id);
  await expect(tick).not.toBeChecked();
  await main(page).locator('label', { hasText: 'Needs hand-in' }).click();
  await expect(tick).toBeChecked();
  await page.getByLabel('Link (optional)').fill('https://example.com/worksheet');
  await expect(tick).toHaveCount(0);
  await page.getByLabel('Link (optional)').fill('');
  await library.selectOption(sheet.id);
  await expect(tick).not.toBeChecked();

  await main(page).locator('label', { hasText: 'Needs hand-in' }).click();
  await library.selectOption('');
  await expect(tick).toHaveCount(0);
  await library.selectOption(sheet.id);
  await expect(tick).not.toBeChecked();

  await page.getByLabel('Title').fill('Holdout no hand-in');
  await main(page).locator('label', { hasText: 'Mateo Mendoza' }).click();
  await assign(page).click();
  await expectToast(page, 'Assignment sent');
  expect((await db.assignment.findFirstOrThrow({ where: { title: 'Holdout no hand-in' } })).needsHandIn).toBe(false);
});
